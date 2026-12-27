import tempfile
import json
import time
from types import SimpleNamespace
from pathlib import Path
import unittest
from unittest.mock import Mock
from display_power import DisplayPower, atomic_json


class DisplayPowerTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.backlight = self.root / 'backlights' / 'intel_backlight'
        self.backlight.mkdir(parents=True)
        for name, value in [('brightness', '47'), ('max_brightness', '100'), ('bl_power', '0')]:
            (self.backlight / name).write_text(value)
        self.display = DisplayPower(self.root / 'data', self.root / 'runtime', self.root / 'backlights')

    def test_default_standby_and_saved_mode(self):
        suspend = Mock()
        self.display.act([], suspend)
        suspend.assert_called_once()
        atomic_json(self.root / 'data/power-settings.json', {'mode': 'screen-off'})
        self.display.act([], suspend)
        self.assertTrue(self.display.screen_off)
        suspend.assert_called_once()

    def test_blank_captures_input_and_wake_restores_exact_brightness(self):
        device = Mock()
        self.display.blank([device])
        device.grab.assert_called_once()
        self.assertEqual((self.backlight / 'brightness').read_text().strip(), '1')
        self.assertEqual((self.backlight / 'bl_power').read_text().strip(), '0')
        self.display.wake()
        device.ungrab.assert_called_once()
        self.assertEqual((self.backlight / 'brightness').read_text().strip(), '47')
        self.assertEqual((self.backlight / 'bl_power').read_text().strip(), '0')
        self.assertFalse(self.display.restore_file.exists())

    def test_input_grab_failure_rolls_back(self):
        first, second = Mock(), Mock()
        second.grab.side_effect = OSError('busy')
        with self.assertRaises(OSError):
            self.display.blank([first, second])
        first.ungrab.assert_called_once()
        self.assertFalse(self.display.screen_off)
        self.assertEqual((self.backlight / 'brightness').read_text().strip(), '47')

    def test_crashed_helper_recovers_saved_backlight(self):
        self.display.blank([])
        restarted = DisplayPower(self.root / 'data', self.root / 'runtime', self.root / 'backlights')
        restarted.recover()
        self.assertEqual((self.backlight / 'brightness').read_text().strip(), '47')
        self.assertFalse(restarted.restore_file.exists())

    def test_changing_mode_wakes_dark_display_and_updates_status(self):
        atomic_json(self.root / 'data/power-settings.json', {'mode': 'screen-off'})
        self.display.publish(True)
        self.display.blank([])
        atomic_json(self.root / 'data/power-settings.json', {'mode': 'suspend'})
        self.display.last_status = 0
        self.display.publish(True)
        self.assertFalse(self.display.screen_off)

    def test_unknown_setting_does_not_request_standby(self):
        atomic_json(self.root / 'data/power-settings.json', {'mode': 'invalid'})
        suspend = Mock()
        with self.assertRaises(ValueError):
            self.display.act([], suspend)
        suspend.assert_not_called()

    def event(self, kind, code, value):
        self.display.input("touchscreen", SimpleNamespace(type=kind, code=code, value=value))

    def test_touch_is_consumed_through_release_before_waking(self):
        device = Mock()
        self.display.blank([device])
        self.event(1, 330, 1)  # BTN_TOUCH
        self.event(0, 0, 0)
        self.assertTrue(self.display.screen_off)
        self.event(1, 330, 0)
        self.assertTrue(self.display.screen_off)
        device.ungrab.assert_not_called()
        self.event(0, 0, 0)  # SYN_REPORT: gesture is complete.
        self.assertFalse(self.display.screen_off)
        device.ungrab.assert_called_once()
        self.assertEqual((self.backlight / 'brightness').read_text().strip(), '47')

    def test_multitouch_waits_for_all_contacts_and_ignores_motion(self):
        self.display.blank([Mock()])
        self.event(2, 0, 1)  # Mouse jitter must not wake the screen.
        self.event(0, 0, 0)
        self.assertTrue(self.display.screen_off)
        for slot in [0, 1]:
            self.event(3, 47, slot)
            self.event(3, 57, 100 + slot)
        self.event(3, 57, -1)  # Release slot 1 only.
        self.event(0, 0, 0)
        self.assertTrue(self.display.screen_off)
        self.event(3, 47, 0)
        self.event(3, 57, -1)
        self.event(0, 0, 0)
        self.assertFalse(self.display.screen_off)

    def test_dropped_input_wakes_instead_of_leaving_a_grab(self):
        device = Mock()
        self.display.blank([device])
        self.event(0, 3, 0)
        self.assertFalse(self.display.screen_off)
        device.ungrab.assert_called_once()

    def test_aggregate_touch_release_clears_unknown_initial_slot(self):
        device = Mock()
        self.display.blank([device])
        self.event(1, 330, 1)
        self.event(3, 57, 42)  # Kernel slot was already 1; no slot event sent.
        self.event(0, 0, 0)
        self.event(3, 47, 1)
        self.event(3, 57, -1)
        self.event(1, 330, 0)
        device.ungrab.assert_not_called()
        self.event(0, 0, 0)
        self.assertFalse(self.display.screen_off)
        self.assertFalse(self.display.contacts)
        device.ungrab.assert_called_once()

    def test_selected_slot_survives_blanking_without_aggregate_button(self):
        self.event(3, 47, 2)
        self.display.blank([Mock()])
        self.event(3, 57, 42)
        self.assertIn(('touchscreen', 'slot', 2), self.display.contacts)
        self.event(3, 47, 2)
        self.event(3, 57, -1)
        self.event(0, 0, 0)
        self.assertFalse(self.display.screen_off)

    def test_aggregate_release_does_not_clear_another_device_contact(self):
        self.display.blank([Mock()])
        self.display.input('keyboard', SimpleNamespace(type=1, code=30, value=1))
        self.event(1, 330, 1)
        self.event(1, 330, 0)
        self.event(0, 0, 0)
        self.assertTrue(self.display.screen_off)
        self.display.input('keyboard', SimpleNamespace(type=1, code=30, value=0))
        self.event(0, 0, 0)
        self.assertFalse(self.display.screen_off)

    def test_ui_commands_are_consumed_acknowledged_and_do_not_change_button_mode(self):
        command = self.root / 'runtime/display-command.json'
        device = Mock()
        for off in [True, True, False]:
            atomic_json(command, {'id': 'request', 'off': off, 'deadline': time.time() * 1000 + 2000})
            self.display.command([device])
            self.display.publish(True)
            status = json.loads((self.root / 'runtime/power-state.json').read_text())
            self.assertEqual(status['screenOff'], off)
            self.assertEqual(status['displayCommand'], {'id': 'request', 'ok': True})
            self.assertEqual(status['mode'], 'suspend')
            self.assertFalse(command.exists())
        device.grab.assert_called_once()
        self.assertEqual((self.backlight / 'brightness').read_text().strip(), '47')

    def test_expired_invalid_or_unrecoverable_requests_never_blank(self):
        command = self.root / 'runtime/display-command.json'
        for values in [{'off': True, 'deadline': 0}, {'off': 'yes', 'deadline': time.time() * 1000 + 2000}]:
            atomic_json(command, {'id': 'request', **values})
            self.display.command([Mock()])
            self.assertFalse(self.display.screen_off)
            self.assertFalse(self.display.display_command['ok'])
            self.assertFalse(command.exists())
        atomic_json(command, {'id': 'request', 'off': True, 'deadline': time.time() * 1000 + 2000})
        self.display.command([])
        self.assertFalse(self.display.screen_off)


if __name__ == '__main__':
    unittest.main()

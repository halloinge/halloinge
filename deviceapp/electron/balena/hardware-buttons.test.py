import importlib.util
from pathlib import Path
import unittest
import json
from types import SimpleNamespace
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("buttons", Path(__file__).with_name("hardware-buttons.py"))
buttons = importlib.util.module_from_spec(spec)
spec.loader.exec_module(buttons)


class HardwareButtonsTest(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.now = 10
        self.percent = 50
        self.muted = False
        self.slept = 0
        self.suspends = 0
        self.controls = buttons.Controls(self.command, lambda: self.now, self.suspend,
                                         lambda: self.now + self.slept)

    def suspend(self):
        self.suspends += 1

    def command(self, *args):
        self.calls.append(args)
        if args == ("pactl", "-f", "json", "info"):
            return json.dumps({"default_sink_name": "speakers"})
        if args == ("pactl", "-f", "json", "list", "sinks"):
            return json.dumps([{"name": "speakers", "mute": self.muted,
                                "volume": {"left": {"value": self.percent * 65536 / 100}}}])
        return ""

    def test_volume_boundaries_and_muted_output(self):
        for current, muted, code, expected in [
            (98, False, buttons.KEY_VOLUMEUP, 100),
            (2, False, buttons.KEY_VOLUMEDOWN, 0),
            (90, True, buttons.KEY_VOLUMEUP, 5),
            (90, True, buttons.KEY_VOLUMEDOWN, 0),
        ]:
            with self.subTest(current=current, muted=muted, code=code):
                self.percent, self.muted = current, muted
                self.controls.volume(code)
                self.assertEqual(self.calls[-2], ("pactl", "set-sink-volume", "speakers", f"{expected}%"))
                self.assertEqual(self.calls[-1], ("pactl", "set-sink-mute", "speakers", "1" if expected == 0 else "0"))

    def test_volume_ignores_release_and_limits_repeat_rate(self):
        self.controls.key(buttons.KEY_VOLUMEUP, 1, False)
        count = len(self.calls)
        self.controls.key(buttons.KEY_VOLUMEUP, 0, False)
        self.controls.key(buttons.KEY_VOLUMEUP, 2, False)
        self.assertEqual(len(self.calls), count)
        self.now += 0.2
        self.controls.key(buttons.KEY_VOLUMEUP, 2, False)
        self.assertGreater(len(self.calls), count)

    def test_mute_does_not_toggle_on_repeat(self):
        self.controls.key(buttons.KEY_MUTE, 1, False)
        self.assertEqual(self.calls[-1], ("pactl", "set-sink-mute", "speakers", "1"))
        count = len(self.calls)
        self.now += 1
        self.controls.key(buttons.KEY_MUTE, 2, False)
        self.assertEqual(len(self.calls), count)

    def test_power_waits_for_release_and_does_not_repeat(self):
        self.controls.key(buttons.KEY_POWER, 1, True)
        self.controls.key(buttons.KEY_POWER, 2, True)
        self.controls.tick()
        self.assertEqual(self.suspends, 0)
        self.controls.key(buttons.KEY_POWER, 0, True)
        self.controls.tick()
        self.assertEqual(self.suspends, 0)
        self.now += 0.3
        self.controls.tick()
        self.assertEqual(self.suspends, 1)
        self.assertEqual(self.calls, [])  # No display-only substitute.

    def test_power_needs_inhibitor_and_cancel_drops_pending_action(self):
        self.controls.key(buttons.KEY_POWER, 1, False)
        self.assertFalse(self.controls.power_pressed)
        self.controls.key(buttons.KEY_POWER, 1, True)
        self.controls.key(buttons.KEY_POWER, 0, True)
        self.controls.cancel_power()
        self.now += 1
        self.controls.tick()
        self.assertEqual(self.suspends, 0)

    def test_wake_button_cannot_immediately_resuspend(self):
        self.slept = 30
        self.controls.key(buttons.KEY_POWER, 1, True)
        self.controls.key(buttons.KEY_POWER, 0, True)
        self.now += 0.3
        self.controls.tick()
        self.assertEqual(self.suspends, 0)
        self.now += 2
        self.controls.key(buttons.KEY_POWER, 1, True)
        self.controls.key(buttons.KEY_POWER, 0, True)
        self.now += 0.3
        self.controls.tick()
        self.assertEqual(self.suspends, 1)

    def test_resume_cancels_pending_or_partially_received_press(self):
        self.controls.key(buttons.KEY_POWER, 1, True)
        self.controls.key(buttons.KEY_POWER, 0, True)
        self.slept = 20
        self.now += 0.3
        self.controls.tick()
        self.assertEqual(self.suspends, 0)
        self.assertIsNone(self.controls.pending_suspend)

    def test_duplicate_power_devices_do_not_suspend_twice(self):
        for _ in range(2):
            self.controls.key(buttons.KEY_POWER, 1, True)
            self.controls.key(buttons.KEY_POWER, 0, True)
        self.now += 0.3
        self.controls.tick()
        self.assertEqual(self.suspends, 1)

    def test_failed_volume_read_never_writes(self):
        self.controls.run = lambda *args: "{}" if args[-1] == "info" else "[]"
        with self.assertRaisesRegex(RuntimeError, "No default"):
            self.controls.volume(buttons.KEY_VOLUMEUP)

    def test_failed_suspend_is_not_automatically_retried(self):
        def fail():
            raise RuntimeError("Host standby unavailable")
        self.controls.suspend = fail
        self.controls.key(buttons.KEY_POWER, 1, True)
        self.controls.key(buttons.KEY_POWER, 0, True)
        self.now += 0.3
        with self.assertRaises(RuntimeError):
            self.controls.tick()
        self.assertIsNone(self.controls.pending_suspend)
        self.controls.tick()

    def test_host_suspend_uses_login1_without_overriding_inhibitors(self):
        manager = Mock()
        manager.CanSuspend.return_value = "yes"
        power = buttons.PowerInhibitor()
        power.ready = lambda: True
        power.bus = Mock()
        with patch.dict("sys.modules", {"dbus": SimpleNamespace(Interface=lambda *_: manager)}):
            power.suspend()
        manager.Suspend.assert_called_once_with(False, timeout=10)
        power.bus.get_object.assert_called_once_with("org.freedesktop.login1", "/org/freedesktop/login1")

    def test_unavailable_or_unauthorized_standby_is_not_requested(self):
        for capability in ["no", "na", "challenge"]:
            manager = Mock()
            manager.CanSuspend.return_value = capability
            power = buttons.PowerInhibitor()
            power.ready = lambda: True
            power.bus = Mock()
            with patch.dict("sys.modules", {"dbus": SimpleNamespace(Interface=lambda *_: manager)}):
                with self.assertRaisesRegex(RuntimeError, "unavailable or not authorized"):
                    power.suspend()
            manager.Suspend.assert_not_called()


if __name__ == "__main__":
    unittest.main()

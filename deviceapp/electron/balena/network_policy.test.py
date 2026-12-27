import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('network_policy', Path(__file__).with_name('network_policy.py'))
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)


class PolicyTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.state = patch.object(policy, 'STATE', Path(self.directory.name) / 'policy.json')
        self.state.start()
        self.addCleanup(self.state.stop)
        self.values = {'wifi': True, 'wwan': True}
        self.actions = []
        self.balance = patch.object(policy, 'balance_routes')
        self.balance.start()
        self.addCleanup(self.balance.stop)
        self.radios = patch.object(policy, 'radios', side_effect=lambda: dict(self.values))
        self.radios.start()
        self.addCleanup(self.radios.stop)
        def apply(values):
            self.actions.append(dict(values))
            self.values.update(values)
        self.apply = patch.object(policy, 'apply', side_effect=apply)
        self.apply.start()
        self.addCleanup(self.apply.stop)

    def test_exclusive_mode_enables_replacement_first_and_checks_final_route(self):
        def reachable(kind, deadline):
            self.assertEqual(kind, 'gsm')
            self.assertTrue(self.values['wwan'])
            self.assertFalse(self.values['wifi'])
            self.assertEqual(self.actions[0], {'wwan': True})
            return True
        with patch.object(policy, 'reachable', side_effect=reachable):
            self.assertEqual(policy.switch('sim-only'), {'mode': 'sim-only'})
        self.assertEqual(self.values, {'wifi': False, 'wwan': True})
        self.assertEqual(policy.read(), {'mode': 'sim-only'})
        self.values['wifi'] = True
        policy.maintain()
        self.assertFalse(self.values['wifi'])

    def test_failed_wifi_only_restores_previous_radios_and_mode(self):
        policy.save({'mode': 'sim-only'})
        self.values['wifi'] = False
        with patch.object(policy, 'reachable', return_value=False):
            with self.assertRaises(RuntimeError):
                policy.switch('wifi-only')
        self.assertEqual(self.values, {'wifi': False, 'wwan': True})
        self.assertEqual(policy.read(), {'mode': 'sim-only'})

    def test_worker_recovers_process_crash_from_persistent_journal(self):
        policy.save({'mode': 'wifi-preferred', 'pending': {'wifi': True, 'wwan': True}})
        self.values = {'wifi': False, 'wwan': True}
        policy.maintain()
        self.assertEqual(self.values, {'wifi': True, 'wwan': True})
        self.assertNotIn('pending', policy.read())

    def test_wifi_only_disables_sim_and_preferred_reenables_both(self):
        with patch.object(policy, 'reachable', return_value=True):
            policy.switch('wifi-only')
        self.assertEqual(self.values, {'wifi': True, 'wwan': False})
        policy.switch('wifi-preferred')
        self.assertEqual(self.values, {'wifi': True, 'wwan': True})

    def test_unknown_mode_has_no_side_effects(self):
        with self.assertRaises(ValueError):
            policy.switch('anything')
        self.assertFalse(policy.STATE.exists())
        self.assertEqual(self.actions, [])


if __name__ == '__main__':
    unittest.main()

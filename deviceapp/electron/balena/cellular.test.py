import importlib.util
from pathlib import Path
import unittest
from types import SimpleNamespace
import xml.etree.ElementTree as ET

spec = importlib.util.spec_from_file_location('cellular', Path(__file__).with_name('cellular.py'))
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)


def modem(**updates):
    return {'Device': '/sys/modem', 'Sim': '/sim/1', 'SimSlots': ['/sim/1', '/'],
            'PrimarySimSlot': 1, 'UnlockRequired': 1, 'State': 8, **updates}


class Host:
    def __init__(self):
        self.devices = [('/modem/1', modem())]
        self.connections = []
        self.actions = []
        self.card = {'SimIdentifier': 'test-sim', 'OperatorIdentifier': '26201', 'OperatorName': 'PENNY MOBIL'}

    def modems(self): return self.devices
    def profiles(self): return list(self.connections)
    def sim(self, path): return self.card
    def balance_ipv6(self, profiles): pass
    def radio_on(self): self.actions.append(('radio',))
    def switch(self, path, slot): self.actions.append(('switch', slot))
    def metrics(self, config, metric):
        self.actions.append(('metric', metric))
        for ip in ('ipv4', 'ipv6'):
            config.setdefault(ip, {})['route-metric'] = metric
    def add(self, sim_id, carrier):
        self.actions.append(('add', carrier))
        self.connections.append(('/profile/1', {'connection': {'type': 'gsm'},
                                                'gsm': {'sim-id': sim_id, **carrier}}))


class CellularTest(unittest.TestCase):
    def setUp(self):
        self.host = Host()
        self.controller = c.Cellular(self.host, ET.fromstring('<serviceproviders/>'), lambda text: None)

    def test_no_modem_changes_nothing(self):
        self.host.devices = []
        self.controller.tick()
        self.assertEqual(self.host.actions, [])

    def test_empty_selected_slot_switches_once_then_reenumerates(self):
        self.host.devices = [('/modem/1', modem(PrimarySimSlot=2, State=6))]
        self.controller.tick()
        self.controller.tick()
        self.assertEqual(self.host.actions.count(('switch', 1)), 1)
        self.host.devices = [('/modem/2', modem())]
        self.controller.tick()
        self.assertEqual(sum(a[0] == 'add' for a in self.host.actions), 1)

    def test_does_not_switch_valid_or_ambiguous_sim_slots(self):
        self.assertIsNone(c.populated_slot(modem()))
        self.assertIsNone(c.populated_slot(modem(SimSlots=['/sim/1', '/sim/2'])))
        self.assertIsNone(c.populated_slot(modem(SimSlots=['/', '/sim/2', '/sim/3'])))
        self.assertIsNone(c.populated_slot(modem(SimSlots=[], PrimarySimSlot=0)))

    def test_penny_is_not_inferred_from_telekom_mcc_alone(self):
        self.controller.tick()
        self.assertEqual(self.host.actions[-1][1]['apn'], 'internet.t-mobile')
        self.assertEqual(c.carrier_settings({'OperatorIdentifier': '26201'}, self.controller.database), {'auto-config': True})

    def test_restart_reuses_saved_profile(self):
        self.controller.tick()
        c.Cellular(self.host, self.controller.database, lambda text: None).tick()
        self.assertEqual(sum(a[0] == 'add' for a in self.host.actions), 1)

    def test_sim_replacement_gets_separate_profile(self):
        self.controller.tick()
        self.host.card = {**self.host.card, 'SimIdentifier': 'replacement'}
        self.controller.tick()
        self.assertEqual(sum(a[0] == 'add' for a in self.host.actions), 2)

    def test_pin_and_puk_are_never_attempted(self):
        for lock in (0, 2, 4, 6):
            with self.subTest(lock=lock):
                self.host.devices = [('/modem/1', modem(UnlockRequired=lock))]
                self.controller.tick()
        self.assertFalse(any(a[0] == 'add' for a in self.host.actions))
        self.host.devices = [('/modem/1', modem(UnlockRequired=3))]
        self.controller.tick()
        self.assertEqual(self.host.actions[-1][0], 'add')

    def test_manual_apn_and_disabled_autoconnect_are_preserved(self):
        config = {'connection': {'type': 'gsm', 'autoconnect': False}, 'gsm': {'apn': 'private.example'}}
        self.host.connections = [('/manual', config)]
        self.controller.tick()
        self.assertEqual(config['gsm'], {'apn': 'private.example'})
        self.assertFalse(config['connection']['autoconnect'])
        self.assertFalse(any(a[0] == 'add' for a in self.host.actions))

    def test_wifi_preferred_for_ipv4_and_ipv6_and_hotspots_untouched(self):
        wifi = {'connection': {'type': '802-11-wireless'}}
        self.host.connections = [('/wifi', wifi)]
        self.controller.tick()
        self.assertEqual(wifi['ipv4']['route-metric'], 600)
        self.assertEqual(wifi['ipv6']['route-metric'], 600)
        self.assertEqual(c.route_metric({'connection': {'type': 'gsm'}}), 700)
        self.assertIsNone(c.route_metric({'connection': {'type': '802-11-wireless'}, '802-11-wireless': {'mode': 'ap'}}))
        self.assertIsNone(c.route_metric({'connection': {'type': '802-3-ethernet'}}))

    def test_provider_database_ignores_mms_and_ambiguous_plans(self):
        db = ET.fromstring('''<serviceproviders><country><provider><name>Carrier</name><gsm>
            <network-id mcc="123" mnc="45"/>
            <apn value="mms"><usage type="mms"/></apn>
            <apn value="internet"><usage type="internet"/><username>user</username></apn>
            </gsm></provider></country></serviceproviders>''')
        sim = {'OperatorIdentifier': '12345', 'OperatorName': 'Carrier'}
        self.assertEqual(c.carrier_settings(sim, db), {'apn': 'internet', 'username': 'user'})
        ET.SubElement(db.find('./country/provider/gsm'), 'apn', {'value': 'different-plan'})
        self.assertEqual(c.carrier_settings(sim, db), {'auto-config': True})

    def test_ipv4_only_wifi_suppresses_lte_ipv6_then_restores_on_loss(self):
        host = c.Host.__new__(c.Host)
        host.dbus = SimpleNamespace(UInt32=int, Boolean=bool)
        wifi = {'Type': '802-11-wireless', 'Default': True, 'Default6': False}
        applied = {'ipv6': {'never-default': False}}
        changes = []
        reconnects = []
        def interface(service, path, name):
            return SimpleNamespace(
                GetDevices=lambda **kw: ['/wifi', '/gsm'],
                ActivateConnection=lambda *a, **kw: reconnects.append(a),
                GetAppliedConnection=lambda *a, **kw: (applied, 17),
                Reapply=lambda config, version, flags, **kw: changes.append(
                    (config['ipv6']['never-default'], version)))
        def properties(service, path, name):
            return {'/wifi': {'ActiveConnection': '/wifi-active'},
                    '/gsm': {'ActiveConnection': '/gsm-active'},
                    '/wifi-active': wifi,
                    '/gsm-active': {'Type': 'gsm', 'Uuid': 'cellular'}}[path]
        host.interface, host.properties = interface, properties
        saved = [('/profile', {'connection': {'uuid': 'cellular'}, 'ipv6': {}})]
        host.balance_ipv6(saved)
        self.assertEqual(changes, [(True, 17)])
        host.balance_ipv6(saved)
        self.assertEqual(len(changes), 1)
        wifi['Default'] = False
        host.balance_ipv6(saved)
        self.assertEqual(changes[-1], (False, 17))
        self.assertEqual(reconnects, [('/profile', '/gsm', '/')])
        wifi.update(Default=True, Default6=True)
        host.balance_ipv6(saved)
        self.assertEqual(len(changes), 2)
        saved[0][1]['ipv6']['never-default'] = True
        host.balance_ipv6(saved)
        self.assertEqual(changes[-1], (True, 17))
        wifi['Default'] = False
        host.balance_ipv6(saved)
        self.assertEqual(len(reconnects), 1)
        self.assertEqual(len(changes), 3)  # Preserve administrator's route policy.

    def test_identification_delay_does_not_save_premature_profile(self):
        self.host.card['OperatorIdentifier'] = ''
        self.controller.tick()
        self.assertFalse(any(a[0] == 'add' for a in self.host.actions))


if __name__ == '__main__':
    unittest.main()

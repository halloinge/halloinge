import importlib.util
import json
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('mobile_hardware', Path(__file__).with_name('mobile-hardware.py'))
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)


class HardwareTests(unittest.TestCase):
    def objects(self, **changes):
        return {'/modem/0': {h.MODEM: {'Model': 'DW5821e', 'SimSlots': ['/sim/0', '/'],
                                      'Sim': '/sim/0', 'PrimarySimSlot': 1, **changes}}}

    def test_physical_sim_and_empty_slot_without_exporting_identifiers(self):
        data = h.inventory(self.objects(), lambda _: {'SimType': 1, 'Removability': 1,
            'SimIdentifier': 'private-iccid', 'Imsi': 'private-imsi', 'OperatorName': 'PENNY'})
        self.assertEqual(data[0]['slots'][0], {'index': 1, 'active': True, 'present': True,
            'type': 'physical', 'removable': True, 'readable': True, 'operator': 'PENNY'})
        self.assertFalse(data[0]['slots'][1]['present'])
        self.assertNotIn('private', json.dumps(data))

    def test_esim_is_not_physical_and_old_firmware_stays_unknown(self):
        for values, expected in [({'SimType': 2, 'SimIdentifier': 'id'}, 'esim'), ({}, 'unknown')]:
            slots = h.inventory(self.objects(), lambda _: values)[0]['slots']
            self.assertEqual(slots[0]['type'], expected)
            self.assertIsNone(slots[0]['removable'])
        data = h.inventory(self.objects(SimSlots=[], PrimarySimSlot=0), lambda _: {})[0]
        self.assertFalse(data['slotsKnown'])
        self.assertIsNone(data['slots'][0]['index'])

    def test_empty_inventory_and_missing_slot_enumeration(self):
        self.assertEqual(h.inventory({}, lambda _: {}), [])
        modem = h.inventory(self.objects(SimSlots=[], Sim='/'), lambda _: {})[0]
        self.assertFalse(modem['slotsKnown'])
        self.assertEqual(modem['slots'], [])

    def test_hot_removal_and_multiple_modems(self):
        def fail(_):
            raise RuntimeError('private-identifier')
        objects = self.objects()
        objects['/modem/1'] = {h.MODEM: {'Model': 'USB modem', 'UnlockRequired': 2, 'State': 2}}
        result = h.inventory(objects, fail)
        self.assertEqual(len(result), 2)
        self.assertIsNone(result[0]['slots'][0]['readable'])
        self.assertEqual(result[1]['lock'], 2)
        self.assertNotIn('private-identifier', json.dumps(result))

    def test_selected_sim_connection_details_are_bounded_and_separate_from_home_operator(self):
        objects = self.objects(OwnNumbers=['+491700000000', '+491700000000', ''],
                               SignalQuality=[54, True], AccessTechnologies=(1 << 14) | (1 << 15),
                               EquipmentIdentifier='private-imei')
        objects['/modem/0'][h.MODEM + '.Modem3gpp'] = {
            'OperatorName': 'Visited network', 'OperatorCode': '26201', 'RegistrationState': 5}
        modem = h.inventory(objects, lambda _: {'OperatorName': 'SIM provider'})[0]
        self.assertEqual(modem['connection'], {
            'operatorName': 'Visited network', 'operatorCode': '26201',
            'phoneNumbers': ['+491700000000'], 'signalPercent': 54, 'signalRecent': True,
            'technologies': ['LTE / 4G', '5G NR']})
        self.assertEqual(modem['slots'][0]['operator'], 'SIM provider')
        self.assertEqual(modem['registration'], 5)
        self.assertNotIn('private-imei', json.dumps(modem))
        self.assertNotIn('phoneNumbers', modem['slots'][1])

    def test_missing_signal_and_number_stay_unknown(self):
        details = h.connection_details({}, {})
        self.assertEqual(details['phoneNumbers'], [])
        self.assertIsNone(details['signalPercent'])
        self.assertEqual(details['technologies'], [])
        self.assertEqual(h.connection_details({'SignalQuality': [0, False]}, {})['signalPercent'], 0)
        self.assertIsNone(h.connection_details({'SignalQuality': [101, True]}, {})['signalPercent'])

    def test_dmi_missing_or_non_dell_does_not_invent_service_tag(self):
        def fail(_):
            raise OSError('missing')
        self.assertEqual(h.hardware(fail), {'manufacturer': None, 'product': None, 'serviceTag': None})
        self.assertIsNone(h.hardware(lambda _: 'Raspberry Pi')['serviceTag'])
        values = {'sys_vendor': 'Dell Inc.', 'product_name': 'Latitude 7320 Detachable', 'product_serial': 'ABC1234'}
        self.assertEqual(h.hardware(values.get)['serviceTag'], 'ABC1234')


if __name__ == '__main__':
    unittest.main()

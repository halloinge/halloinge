import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('sms', Path(__file__).with_name('sms.py'))
sms = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sms)


class SmsTest(unittest.TestCase):
    def test_only_complete_received_text_is_exported(self):
        for state in (0, 1, 2, 4, 5):
            self.assertIsNone(sms.message({'State': state, 'Text': 'partial'}, 'modem'))
        self.assertIsNone(sms.message({'State': 3, 'Data': [1, 2]}, 'modem'))
        value = sms.message({'State': 3, 'Number': 'PENNY MOBIL', 'Text': 'Code: 123456\nZweite Zeile'}, 'private-imei')
        self.assertEqual(value['text'], 'Code: 123456\nZweite Zeile')
        self.assertNotIn('private-imei', str(value))

    def test_ids_survive_object_path_changes_and_distinguish_messages(self):
        value = {'State': 3, 'Text': 'Code', 'Timestamp': '2026-11-16T12:00:00Z'}
        first = sms.message(value, 'modem')
        self.assertEqual(first, sms.message(dict(value), 'modem'))
        self.assertNotEqual(first['id'], sms.message({**value, 'Timestamp': 'later'}, 'modem')['id'])
        self.assertNotEqual(first['id'], sms.message(value, 'second modem')['id'])

    def test_modem_hour_only_timezone_is_normalized_for_browser_dates(self):
        value = sms.message({'State': 3, 'Text': 'Testnachricht',
                             'Timestamp': '2026-11-16T21:29:54+01'}, 'modem')
        self.assertEqual(value['receivedAt'], '2026-11-16T21:29:54+01:00')
        invalid = sms.message({'State': 3, 'Text': 'Test', 'Timestamp': 'invalid'}, 'modem')
        self.assertIsNone(invalid['receivedAt'])

    def test_oversized_messages_are_explicitly_marked(self):
        value = sms.message({'State': 3, 'Text': 'x' * 9000}, 'modem')
        self.assertEqual(len(value['text']), 8192)
        self.assertTrue(value['truncated'])


if __name__ == '__main__':
    unittest.main()

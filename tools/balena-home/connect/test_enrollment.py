import os
import tempfile
import unittest
from unittest.mock import patch
from enrollment import NO_EXPIRY, Registry, digest


class TestEnrollment(unittest.TestCase):
    def test_sticker_survives_storage_and_only_works_once(self):
        with tempfile.TemporaryDirectory() as root:
            path = os.path.join(root, 'registry')
            reg = Registry(path)
            code = reg.invite(None).replace('-', '')
            timed = reg.invite().replace('-', '')
            reg.db.close()
            with patch('enrollment.time.time', return_value=10**11):
                reg = Registry(path)
                reg.invite(1)  # triggers expiry cleanup
                device = digest('device:first')[:24]
                self.assertFalse(reg.authorize(device, 'first', timed))
                self.assertTrue(reg.authorize(device, 'first', code))
                self.assertFalse(reg.keep_invite(digest(code)))
                self.assertFalse(reg.cancel_invite(digest(code)))
                self.assertFalse(reg.authorize(digest('device:other')[:24], 'other', code))
                self.assertTrue(reg.authorize(device, 'first', ''))
                reg.db.close()

    def test_keep_only_one_existing_sticker_and_withdraw_lost_sticker(self):
        reg = Registry(':memory:')
        self.addCleanup(reg.db.close)
        with patch('enrollment.time.time', return_value=1000):
            printed, other, lost = [reg.invite().replace('-', '') for _ in range(3)]
            self.assertTrue(reg.keep_invite(digest(printed)))
            self.assertTrue(reg.keep_invite(digest(lost)))
            self.assertTrue(reg.cancel_invite(digest(lost)))
            self.assertFalse(reg.keep_invite(digest(lost)))
            self.assertEqual(dict(reg.db.execute('SELECT hash, expires FROM invites')),
                             {digest(printed): NO_EXPIRY, digest(other): 1000 + 168 * 3600})
        with patch('enrollment.time.time', return_value=1000 + 168 * 3600):
            self.assertFalse(reg.keep_invite(digest(other)))
            device = digest('device:first')[:24]
            self.assertFalse(reg.authorize(device, 'first', lost))
            self.assertFalse(reg.authorize(device, 'first', other))
            self.assertTrue(reg.authorize(device, 'first', printed))

    def test_device_lifecycle(self):
        with tempfile.TemporaryDirectory() as root:
            path = os.path.join(root, 'registry')
            reg = Registry(path)
            token, other = 'a' * 64, 'b' * 64
            device, second = [digest('device:' + t)[:24] for t in (token, other)]
            code = reg.invite(1).replace('-', '')
            self.assertFalse(reg.authorize(device, other, code))
            self.assertFalse(reg.authorize(device, token, ''))
            self.assertTrue(reg.authorize(device, token, code))
            self.assertFalse(reg.authorize(second, other, code))
            self.assertTrue(reg.authorize(device, token, code))
            reg.db.close()
            reg = Registry(path)
            self.assertTrue(reg.authorize(device, token, ''))
            self.assertTrue(reg.active(device))
            self.assertTrue(reg.revoke(device))
            self.assertFalse(reg.active(device))
            fresh = reg.invite(1).replace('-', '')
            self.assertFalse(reg.authorize(device, token, fresh))
            self.assertTrue(reg.authorize(second, other, fresh))
            reg.db.close()

    def test_expired(self):
        reg = Registry(':memory:')
        with patch('enrollment.time.time', return_value=1000):
            code = reg.invite(1).replace('-', '')
        self.assertFalse(reg.authorize(digest('device:token')[:24], 'token', code))
        reg.db.close()

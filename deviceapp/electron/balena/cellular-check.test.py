import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch, MagicMock

sys.modules.setdefault('dbus', types.ModuleType('dbus'))
spec = importlib.util.spec_from_file_location('cellular_check', Path(__file__).with_name('cellular-check.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class CellularCheckTest(unittest.TestCase):
    def test_https_is_bound_to_modem_before_connecting(self):
        events = []
        props = MagicMock()
        props.GetAll.return_value = {'Interface': 'cdc-wdm0', 'DeviceType': 8, 'IpInterface': 'wwan0'}
        nm = MagicMock()
        nm.GetDevices.return_value = ['/modem']
        raw = MagicMock()
        raw.__enter__.return_value = raw
        raw.setsockopt.side_effect = lambda *args: events.append(('bind', args[-1]))
        raw.connect.side_effect = lambda address: events.append(('connect', address))
        response = MagicMock(status=200)
        with patch.object(module.dbus, 'SystemBus', create=True), \
             patch.object(module.dbus, 'Interface', side_effect=[nm, props], create=True), \
             patch.object(module.socket, 'SO_BINDTODEVICE', 25, create=True), \
             patch.object(module.socket, 'getaddrinfo', return_value=[(2, 1, 6, '', ('192.0.2.1', 443))]), \
             patch.object(module.socket, 'socket', return_value=raw), \
             patch.object(module.ssl, 'create_default_context'), \
             patch.object(module.http.client, 'HTTPResponse', return_value=response):
            self.assertIs(module.check('cdc-wdm0', 'https://example.test'), True)
        self.assertEqual(events, [('bind', b'wwan0\0'), ('connect', ('192.0.2.1', 443))])

    def test_missing_modem_does_not_probe_default_network(self):
        nm = MagicMock()
        nm.GetDevices.return_value = []
        with patch.object(module.dbus, 'SystemBus', create=True), \
             patch.object(module.dbus, 'Interface', return_value=nm, create=True), \
             patch.object(module.socket, 'socket') as socket:
            self.assertIsNone(module.check('cdc-wdm0', 'https://example.test'))
            socket.assert_not_called()


if __name__ == '__main__':
    unittest.main()

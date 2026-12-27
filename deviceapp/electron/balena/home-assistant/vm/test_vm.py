import json
import lzma
from pathlib import Path
import socket
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

import vm


class VmTests(unittest.TestCase):
    def test_defaults_and_invalid_config(self):
        config = vm.Config.read({})
        self.assertEqual((config.ram, config.cpus, config.disk, config.bind), (4096, 2, 64, '127.0.0.1'))
        for env in ({'HAOS_VM_RAM_MB': '1024'}, {'HAOS_VM_CPUS': 'x'},
                    {'HAOS_VM_DISK_GB': '0'}, {'HAOS_VM_NETWORK': 'host'},
                    {'HAOS_VM_NETWORK': 'bridge'}, {'HAOS_VM_BRIDGE': 'br0'},
                    {'HAOS_VM_USB_DEVICES': '/dev/bus/usb'},
                    {'HAOS_VM_BIND_ADDRESS': 'example.com'}):
            with self.subTest(env=env), self.assertRaises(ValueError):
                vm.Config.read(env)

    def test_both_architectures_require_kvm_and_uefi(self):
        for machine in ('x86_64', 'aarch64'):
            arch = vm.architecture(machine)
            command = vm.qemu_command(vm.Config.read({}), arch, '/data/haos.qcow2', '/data/vars', '02:11:22:33:44:55')
            self.assertEqual(command[command.index('-accel') + 1], 'kvm')
            self.assertNotIn('tcg', ' '.join(command))
            self.assertIn('user,id=net0,hostfwd=tcp:127.0.0.1:8123-:80', command)
            self.assertIn(f'if=pflash,format=raw,readonly=on,file={arch[2]}', command)
        with self.assertRaises(RuntimeError):
            vm.architecture('armv7l')

    def test_legacy_guest_port_keeps_fixed_kiosk_endpoint(self):
        config = vm.Config.read({'HAOS_VM_GUEST_PORT': '8123'})
        command = vm.qemu_command(config, vm.architecture('x86_64'), '/data/disk', '/data/vars', '02:11:22:33:44:55')
        self.assertIn('user,id=net0,hostfwd=tcp:127.0.0.1:8123-:8123', command)
        for port in ('0', '65536', 'http'):
            with self.assertRaises(ValueError):
                vm.Config.read({'HAOS_VM_GUEST_PORT': port})

    def test_bridge_usb_arguments_do_not_create_host_bridge(self):
        config = vm.Config.read({'HAOS_VM_NETWORK': 'bridge', 'HAOS_VM_BRIDGE': 'br0',
                                 'HAOS_VM_GUEST_IP': '192.168.1.90', 'HAOS_VM_USB_DEVICES': '/dev/bus/usb/001/002'})
        command = vm.qemu_command(config, vm.architecture('x86_64'), '/data/disk', '/data/vars', '02:11:22:33:44:55', 'hatest')
        self.assertIn('tap,id=net0,ifname=hatest,script=no,downscript=no', command)
        self.assertIn('usb-host,bus=xhci.0,hostbus=1,hostaddr=2', command)
        self.assertNotIn('hostfwd', ' '.join(command))

    def test_bridge_setup_failure_cleans_only_own_tap(self):
        config = vm.Config.read({'HAOS_VM_NETWORK': 'bridge', 'HAOS_VM_BRIDGE': 'br0',
                                 'HAOS_VM_GUEST_IP': '192.168.1.90'})
        with patch.object(vm.signal, 'signal'), patch.object(vm.secrets, 'token_hex', return_value='1234567890'), \
             patch.object(vm.Path, 'unlink'), \
             patch.object(vm.subprocess, 'run', side_effect=[None, RuntimeError('bridge unavailable'), None]) as command:
            with self.assertRaisesRegex(RuntimeError, 'bridge unavailable'):
                vm.run_guest(config, vm.architecture('x86_64'), '/data/disk', '/data/vars', '02:11:22:33:44:55')
            self.assertEqual(command.call_args_list[-1].args[0], ['ip', 'link', 'delete', 'ha1234567890'])
            self.assertFalse(any(call.args[0] == ['ip', 'link', 'delete', 'br0'] for call in command.call_args_list))

    def test_no_kvm_fails_before_disk_creation(self):
        with patch('builtins.open', side_effect=FileNotFoundError), self.assertRaisesRegex(RuntimeError, 'KVM unavailable'):
            vm.preflight(vm.Config.read({}), vm.architecture('x86_64'))

    def test_existing_disk_is_never_replaced_or_resized(self):
        with tempfile.TemporaryDirectory() as directory:
            data = Path(directory)
            disk = data / 'haos.qcow2'
            disk.write_bytes(b'user installation')
            with patch.object(vm, 'disk_info', return_value={'virtual-size': 32 * vm.GIB}), \
                 patch.object(vm.shutil, 'disk_usage', return_value=Mock(free=3 * vm.GIB)), \
                 patch.object(vm.subprocess, 'run') as command:
                self.assertEqual(vm.prepare_disk(vm.Config.read({}), data, data), disk)
                self.assertEqual(disk.read_bytes(), b'user installation')
                command.assert_not_called()

    def test_initial_import_is_atomic_and_failed_import_can_retry(self):
        with tempfile.TemporaryDirectory() as directory:
            data = Path(directory)
            with lzma.open(data / 'seed.qcow2.xz', 'wb') as seed:
                seed.write(b'bootstrap')
            with patch.object(vm.shutil, 'disk_usage', return_value=Mock(free=100 * vm.GIB)), \
                 patch.object(vm, 'disk_info', return_value={'virtual-size': 32 * vm.GIB}), \
                 patch.object(vm.subprocess, 'run', side_effect=RuntimeError('resize failed')):
                with self.assertRaises(RuntimeError):
                    vm.prepare_disk(vm.Config.read({}), data, data)
                self.assertFalse((data / 'haos.qcow2').exists())
                self.assertFalse((data / 'haos.qcow2.importing').exists())
            with patch.object(vm.shutil, 'disk_usage', return_value=Mock(free=100 * vm.GIB)), \
                 patch.object(vm, 'disk_info', return_value={'virtual-size': 32 * vm.GIB}), \
                 patch.object(vm.subprocess, 'run'):
                disk = vm.prepare_disk(vm.Config.read({}), data, data)
                self.assertEqual(disk.read_bytes(), b'bootstrap')

    def test_disk_space_failure_does_not_touch_seed(self):
        with tempfile.TemporaryDirectory() as directory, \
             patch.object(vm.shutil, 'disk_usage', return_value=Mock(free=20 * vm.GIB)), \
             self.assertRaisesRegex(RuntimeError, 'free storage'):
            vm.prepare_disk(vm.Config.read({}), Path(directory), Path(directory))

    def test_identity_survives_firmware_image_updates(self):
        with tempfile.TemporaryDirectory() as directory:
            data = Path(directory)
            firmware = data / 'default-vars'
            firmware.write_bytes(b'first')
            arch = ('qemu', 'machine', 'code', str(firmware))
            nvram, mac = vm.persistent_identity(arch, data)
            firmware.write_bytes(b'new seed')
            self.assertEqual(vm.persistent_identity(arch, data), (nvram, mac))
            self.assertEqual(nvram.read_bytes(), b'first')

    def test_qmp_skips_async_events_and_returns_status(self):
        with tempfile.TemporaryDirectory() as directory:
            address = str(Path(directory) / 'qmp')
            with socket.socket(socket.AF_UNIX) as server:
                server.bind(address)
                server.listen()
                requests = []

                def respond():
                    with server.accept()[0] as connection, connection.makefile('rwb') as stream:
                        stream.write(b'{"QMP": {}}\n')
                        stream.flush()
                        for _ in range(2):
                            request = json.loads(stream.readline())
                            requests.append(request['execute'])
                            stream.write(b'{"event": "RESET"}\n')
                            stream.write((json.dumps({'id': request['id'], 'return': {'status': 'running'}}) + '\n').encode())
                            stream.flush()

                thread = threading.Thread(target=respond)
                thread.start()
                self.assertEqual(vm.qmp('query-status', address), {'status': 'running'})
                thread.join(timeout=5)
                self.assertEqual(requests, ['qmp_capabilities', 'query-status'])

    def test_graceful_shutdown_does_not_terminate_guest(self):
        process = Mock()
        process.poll.side_effect = [None, 0, 0]
        with patch.object(vm, 'qmp') as qmp:
            vm.stop_guest(process)
            qmp.assert_called_once_with('system_powerdown')
            process.terminate.assert_not_called()

    def test_hung_guest_shutdown_is_bounded(self):
        process = Mock()
        process.poll.return_value = None
        process.wait.side_effect = [subprocess.TimeoutExpired('qemu', 10), 0]
        vm.stop_guest(process, timeout=0)
        process.terminate.assert_called_once()
        process.kill.assert_called_once()


if __name__ == '__main__':
    unittest.main()

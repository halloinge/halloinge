const assert = require('node:assert/strict');
const { test } = require('node:test');
const { configureHomeAssistantVm, validateOptions } = require('./home-assistant-vm-options.cjs');

test('default VM options do not change Omat or add legacy sidecars', () => {
  const kiosk = { environment: ['BALENA_KIOSK=1'], privileged: true, volumes: ['settings:/data'] };
  const before = JSON.parse(JSON.stringify(kiosk));
  const manifest = { services: { 'next-pwa': kiosk, 'home-assistant-vm': { environment: {} } } };
  configureHomeAssistantVm(manifest, {});
  assert.deepEqual(kiosk, before);
  assert.deepEqual(Object.keys(manifest.services), ['next-pwa', 'home-assistant-vm']);
  const vm = manifest.services['home-assistant-vm'];
  assert.deepEqual(vm.devices, ['/dev/kvm:/dev/kvm:rwm']);
  assert.equal(vm.cap_add, undefined);
  assert.equal(vm.privileged, undefined);
  assert.equal(vm.environment.HAOS_VM_BIND_ADDRESS, '127.0.0.1');
  assert.equal(vm.environment.HAOS_VM_GUEST_PORT, '80');
});

test('bridge and explicit USB passthrough get only requested device access', () => {
  const manifest = { services: { 'home-assistant-vm': {} } };
  configureHomeAssistantVm(manifest, { network: 'bridge', bridge: 'br0', guestIp: '192.168.1.90', usbDevices: ['/dev/bus/usb/001/002'] });
  const vm = manifest.services['home-assistant-vm'];
  assert.deepEqual(vm.cap_add, ['NET_ADMIN']);
  assert.deepEqual(vm.devices, ['/dev/kvm:/dev/kvm:rwm', '/dev/bus/usb/001/002:/dev/bus/usb/001/002:rwm', '/dev/net/tun:/dev/net/tun:rwm']);
  assert.equal(vm.environment.HAOS_VM_GUEST_IP, '192.168.1.90');
});

test('invalid configuration and previous Container options fail before preparation', () => {
  for (const options of [null, [], { mqtt: {} }, { matter: true }, { cpus: 1 }, { memoryMb: 1024 }, { diskGb: 20 },
    { guestPort: 0 }, { guestPort: 65536 }, { guestPort: '80' },
    { network: 'host' }, { network: 'bridge' }, { bridge: 'br0' }, { bindAddress: 'hostname' },
    { network: 'bridge', bridge: 'br0', guestIp: '127.0.0.1' }, { usbDevices: ['/dev/bus/usb'] },
    { usbDevices: ['/dev/bus/usb/001/002', '/dev/bus/usb/001/002'] }]) {
    assert.throws(() => validateOptions(options));
  }
});

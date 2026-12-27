const { isIPv4 } = require('node:net');
const keys = new Set(['memoryMb', 'cpus', 'diskGb', 'network', 'bindAddress', 'bridge', 'guestIp', 'usbDevices', 'guestPort']);

function validateOptions(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('VM options must be an object');
  for (const key of Object.keys(options)) {
    if (!keys.has(key)) throw new Error(`Unknown VM option: ${key}. The former Container/add-on options are no longer supported.`);
  }
  const config = { memoryMb: 4096, cpus: 2, diskGb: 64, network: 'user', bindAddress: '127.0.0.1', bridge: '', guestIp: '', usbDevices: [], guestPort: 80, ...options };
  for (const [key, minimum, maximum] of [['memoryMb', 2048, 32768], ['cpus', 2, 16], ['diskGb', 32, 512], ['guestPort', 1, 65535]]) {
    if (!Number.isInteger(config[key]) || config[key] < minimum || config[key] > maximum) throw new Error(`${key} must be between ${minimum} and ${maximum}`);
  }
  const unicastIPv4 = value => typeof value === 'string' && isIPv4(value) && Number(value.split('.')[0]) < 224;
  if (!unicastIPv4(config.bindAddress)) throw new Error('bindAddress must be an IPv4 listen address');
  if (!['user', 'bridge'].includes(config.network)) throw new Error('network must be user or bridge');
  if (config.network === 'bridge') {
    if (typeof config.bridge !== 'string' || !/^[a-zA-Z0-9_-]{1,15}$/.test(config.bridge)) throw new Error('bridge must name an existing LAN bridge');
    if (!unicastIPv4(config.guestIp) || config.guestIp.startsWith('127.') || config.guestIp === '0.0.0.0') throw new Error('guestIp must be the reserved LAN IPv4 address of HAOS');
  } else if (config.bridge || config.guestIp) throw new Error('bridge and guestIp require bridge networking');
  if (!Array.isArray(config.usbDevices) || config.usbDevices.length > 8 || new Set(config.usbDevices).size !== config.usbDevices.length
      || config.usbDevices.some(value => typeof value !== 'string' || !/^\/dev\/bus\/usb\/\d{3}\/\d{3}$/.test(value))) {
    throw new Error('usbDevices must contain up to 8 distinct /dev/bus/usb/BBB/DDD paths');
  }
  return config;
}

function configureHomeAssistantVm(manifest, options) {
  const config = validateOptions(options);
  const vm = manifest.services['home-assistant-vm'];
  if (!vm) throw new Error('Home Assistant OS VM service is missing');
  vm.environment = { ...vm.environment,
    HAOS_VM_RAM_MB: String(config.memoryMb), HAOS_VM_CPUS: String(config.cpus), HAOS_VM_DISK_GB: String(config.diskGb),
    HAOS_VM_NETWORK: config.network, HAOS_VM_BIND_ADDRESS: config.bindAddress,
    HAOS_VM_GUEST_PORT: String(config.guestPort),
    HAOS_VM_BRIDGE: config.bridge, HAOS_VM_GUEST_IP: config.guestIp, HAOS_VM_USB_DEVICES: config.usbDevices.join(','),
  };
  vm.devices = ['/dev/kvm:/dev/kvm:rwm', ...config.usbDevices.map(device => `${device}:${device}:rwm`)];
  if (config.network === 'bridge') {
    vm.devices.push('/dev/net/tun:/dev/net/tun:rwm');
    vm.cap_add = ['NET_ADMIN'];
  }
  return manifest;
}

module.exports = { configureHomeAssistantVm, validateOptions };

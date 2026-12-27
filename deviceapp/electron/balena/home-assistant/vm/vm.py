"""Run a persistent HAOS guest. Never fall back to software CPU emulation."""
from dataclasses import dataclass
import fcntl
import ipaddress
import json
import lzma
import os
from pathlib import Path
import platform
import re
import secrets
import select
import shutil
import signal
import socket
import socketserver
import stat
import subprocess
import sys
import threading
import time

ROOT = Path(__file__).resolve().parent
DATA = Path('/data')
QMP = '/tmp/haos-qmp.sock'
USB_PATH = re.compile(r'/dev/bus/usb/(\d{3})/(\d{3})')
GIB = 1024 ** 3


def log(message):
    print(f'[haos-vm] {message}', flush=True)


def integer(env, key, default, minimum, maximum):
    value = str(env.get(key, default))
    if not value.isascii() or not value.isdecimal() or not minimum <= int(value) <= maximum:
        raise ValueError(f'{key} must be between {minimum} and {maximum}')
    return int(value)


@dataclass(frozen=True)
class Config:
    ram: int
    cpus: int
    disk: int
    network: str
    bind: str
    bridge: str
    guest_ip: str
    usb: tuple
    guest_port: int = 80

    @classmethod
    def read(cls, env):
        network = env.get('HAOS_VM_NETWORK', 'user')
        if network not in ('user', 'bridge'):
            raise ValueError('HAOS_VM_NETWORK must be user or bridge')
        bind = str(ipaddress.IPv4Address(env.get('HAOS_VM_BIND_ADDRESS', '127.0.0.1')))
        if ipaddress.IPv4Address(bind).is_multicast:
            raise ValueError('Bind address cannot be multicast')
        bridge = env.get('HAOS_VM_BRIDGE', '')
        guest_ip = env.get('HAOS_VM_GUEST_IP', '')
        if network == 'bridge':
            if not re.fullmatch(r'[a-zA-Z0-9_-]{1,15}', bridge):
                raise ValueError('Bridge mode requires HAOS_VM_BRIDGE')
            address = ipaddress.IPv4Address(guest_ip)
            if address.is_loopback or address.is_multicast or address.is_unspecified:
                raise ValueError('Bridge mode requires the reserved LAN IPv4 address of HAOS')
            guest_ip = str(address)
        elif bridge or guest_ip:
            raise ValueError('Bridge and guest IP settings require bridge mode')
        usb = tuple(filter(None, env.get('HAOS_VM_USB_DEVICES', '').split(',')))
        if len(usb) > 8 or len(set(usb)) != len(usb) or any(not USB_PATH.fullmatch(p) for p in usb):
            raise ValueError('USB devices must be distinct /dev/bus/usb/BBB/DDD paths (max 8)')
        return cls(integer(env, 'HAOS_VM_RAM_MB', 4096, 2048, 32768),
                   integer(env, 'HAOS_VM_CPUS', 2, 2, 16),
                   integer(env, 'HAOS_VM_DISK_GB', 64, 32, 512),
                   network, bind, bridge, guest_ip, usb,
                   integer(env, 'HAOS_VM_GUEST_PORT', 80, 1, 65535))


def architecture(machine=None):
    machine = machine or platform.machine()
    if machine == 'x86_64':
        return ('qemu-system-x86_64', 'q35',
                '/usr/share/OVMF/OVMF_CODE_4M.fd', '/usr/share/OVMF/OVMF_VARS_4M.fd')
    if machine == 'aarch64':
        return ('qemu-system-aarch64', 'virt,gic-version=host',
                '/usr/share/AAVMF/AAVMF_CODE.fd', '/usr/share/AAVMF/AAVMF_VARS.fd')
    raise RuntimeError('HAOS VM supports KVM hosts running amd64 or arm64 only')


def preflight(config, arch):
    try:
        with open('/dev/kvm', 'rb') as kvm:
            if fcntl.ioctl(kvm, 0xAE00, 0) != 12:  # KVM_GET_API_VERSION
                raise RuntimeError('Unsupported KVM API')
    except OSError as error:
        raise RuntimeError('KVM unavailable: enable virtualization in firmware and provide /dev/kvm; no software fallback') from error
    memory = dict(re.findall(r'^(MemTotal|MemAvailable):\s+(\d+)', Path('/proc/meminfo').read_text(), re.M))
    if int(memory['MemTotal']) // 1024 < config.ram + 2048:
        raise RuntimeError('Insufficient host RAM: reserve at least 2048 MiB for Omat and Balena')
    if int(memory['MemAvailable']) // 1024 < config.ram + 512:
        raise RuntimeError('Insufficient available RAM to start HAOS without pressuring Omat')
    if config.cpus > (os.cpu_count() or 1):
        raise RuntimeError('Requested vCPUs exceed host CPU count')
    for firmware in arch[2:]:
        if not Path(firmware).is_file():
            raise RuntimeError(f'Missing UEFI firmware: {firmware}')
    if config.network == 'bridge' and not Path(f'/sys/class/net/{config.bridge}/bridge').is_dir():
        raise RuntimeError('Configured LAN bridge does not exist; host networking is never configured automatically')
    for device in config.usb:
        if not stat.S_ISCHR(Path(device).stat().st_mode):
            raise RuntimeError(f'USB passthrough requires a mapped character device: {device}')


def disk_info(disk):
    info = json.loads(subprocess.check_output(['qemu-img', 'info', '--output=json', str(disk)], text=True))
    if info.get('format') != 'qcow2' or info.get('backing-filename'):
        raise RuntimeError('Expected a standalone qcow2 disk')
    return info


def prepare_disk(config, data=DATA, root=ROOT):
    disk = data / 'haos.qcow2'
    if disk.exists():
        disk_info(disk)
        if shutil.disk_usage(data).free < 2 * GIB:
            raise RuntimeError('Keep at least 2 GiB free on the Balena data partition')
        return disk  # Never replace or resize an existing installation.
    if shutil.disk_usage(data).free < (config.disk + 2) * GIB:
        raise RuntimeError(f'Initial installation needs {config.disk + 2} GiB free storage')
    temporary = data / 'haos.qcow2.importing'
    try:
        log('Importing the verified HAOS seed into a new persistent disk')
        with lzma.open(root / 'seed.qcow2.xz', 'rb') as source, temporary.open('wb') as target:
            shutil.copyfileobj(source, target, 1024 * 1024)
            target.flush()
            os.fsync(target.fileno())
        if disk_info(temporary)['virtual-size'] > config.disk * GIB:
            raise RuntimeError('Requested disk is smaller than the bootstrap image')
        subprocess.run(['qemu-img', 'resize', str(temporary), f'{config.disk}G'], check=True)
        temporary.replace(disk)
        return disk
    finally:
        temporary.unlink(missing_ok=True)


def persistent_identity(arch, data=DATA):
    nvram = data / 'uefi-vars.fd'
    if not nvram.exists():
        temporary = data / 'uefi-vars.importing'
        shutil.copyfile(arch[3], temporary)
        temporary.replace(nvram)
    mac_file = data / 'mac-address'
    if not mac_file.exists():
        mac_file.write_text('02:' + ':'.join(f'{byte:02x}' for byte in secrets.token_bytes(5)) + '\n')
    mac = mac_file.read_text().strip()
    if not re.fullmatch(r'02(:[0-9a-f]{2}){5}', mac):
        raise RuntimeError('Invalid persisted VM MAC address')
    return nvram, mac


def qemu_command(config, arch, disk, nvram, mac, tap=None):
    command = [arch[0], '-machine', arch[1], '-accel', 'kvm', '-cpu', 'host',
               '-smp', str(config.cpus), '-m', str(config.ram), '-display', 'none',
               '-serial', 'stdio', '-monitor', 'none', '-qmp', f'unix:{QMP},server=on,wait=off',
               '-drive', f'if=pflash,format=raw,readonly=on,file={arch[2]}',
               '-drive', f'if=pflash,format=raw,file={nvram}',
               '-device', 'virtio-scsi-pci,id=scsi0',
               '-drive', f'file={disk},if=none,id=boot,format=qcow2,cache=none,discard=unmap',
               '-device', 'scsi-hd,drive=boot,bus=scsi0.0,bootindex=1',
               '-device', 'virtio-rng-pci']
    if config.network == 'user':
        net = f'user,id=net0,hostfwd=tcp:{config.bind}:8123-:{config.guest_port}'
    else:
        if not tap:
            raise ValueError('Bridge networking requires an owned TAP interface')
        net = f'tap,id=net0,ifname={tap},script=no,downscript=no'
    command += ['-netdev', net, '-device', f'virtio-net-pci,netdev=net0,mac={mac}']
    if config.usb:
        command += ['-device', 'qemu-xhci,id=xhci']
        for device in config.usb:
            bus, address = USB_PATH.fullmatch(device).groups()
            command += ['-device', f'usb-host,bus=xhci.0,hostbus={int(bus)},hostaddr={int(address)}']
    return command


def qmp(operation, socket_path=QMP):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as connection:
        connection.settimeout(3)
        connection.connect(socket_path)
        with connection.makefile('rwb') as stream:
            if 'QMP' not in json.loads(stream.readline()):
                raise RuntimeError('Invalid QMP greeting')
            for request_id, command in enumerate(('qmp_capabilities', operation)):
                stream.write((json.dumps({'execute': command, 'id': request_id}) + '\n').encode())
                stream.flush()
                while True:
                    response = json.loads(stream.readline())
                    if response.get('id') == request_id:
                        break
                if 'error' in response:
                    raise RuntimeError(f'QMP {command} failed')
            return response['return']


class Forwarder(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


class Relay(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            with socket.create_connection((self.server.guest_ip, self.server.guest_port), timeout=5) as upstream:
                upstream.settimeout(30)
                self.request.settimeout(30)
                peers = (self.request, upstream)
                while True:
                    readable, _, _ = select.select(peers, [], [], 60)
                    if not readable:
                        continue
                    for source in readable:
                        data = source.recv(65536)
                        if not data:
                            return
                        (upstream if source is self.request else self.request).sendall(data)
        except OSError:
            return  # Guest may still be starting; the kiosk offers retry feedback.


def stop_guest(process, timeout=150):
    log('Requesting graceful HAOS shutdown through ACPI')
    deadline = time.monotonic() + timeout
    requested = False
    while process.poll() is None and time.monotonic() < deadline:
        if not requested:
            try:
                qmp('system_powerdown')
                requested = True
            except (OSError, ValueError, RuntimeError):
                pass
        try:
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            pass
    if process.poll() is None:
        log('Graceful shutdown timed out; terminating QEMU')
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def run_guest(config, arch, disk, nvram, mac):
    stopped = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stopped.set())
    signal.signal(signal.SIGINT, lambda *_: stopped.set())
    tap = None
    proxy = None
    process = None
    try:
        if config.network == 'bridge':
            candidate = 'ha' + secrets.token_hex(5)
            subprocess.run(['ip', 'tuntap', 'add', 'dev', candidate, 'mode', 'tap'], check=True)
            tap = candidate  # Cleanup only an interface we successfully created.
            subprocess.run(['ip', 'link', 'set', tap, 'master', config.bridge], check=True)
            subprocess.run(['ip', 'link', 'set', tap, 'up'], check=True)
            proxy = Forwarder((config.bind, 8123), Relay)
            proxy.guest_port = config.guest_port
            proxy.guest_ip = config.guest_ip
            threading.Thread(target=proxy.serve_forever, daemon=True).start()
        Path(QMP).unlink(missing_ok=True)
        log(f'Starting HAOS with KVM: {config.ram} MiB, {config.cpus} vCPUs, MAC {mac}, network {config.network}')
        process = subprocess.Popen(qemu_command(config, arch, disk, nvram, mac, tap))
        while process.poll() is None and not stopped.wait(1):
            pass
        if stopped.is_set():
            stop_guest(process)
            return 0
        return process.returncode
    finally:
        if process is not None and process.poll() is None:
            stop_guest(process)
        if proxy:
            proxy.shutdown()
            proxy.server_close()
        if tap:
            subprocess.run(['ip', 'link', 'delete', tap], check=False)
        Path(QMP).unlink(missing_ok=True)


def main():
    if sys.argv[1:] == ['health']:
        return 0 if qmp('query-status').get('status') == 'running' else 1
    if sys.argv[1:]:
        raise ValueError('Usage: vm.py [health]')
    config = Config.read(os.environ)
    arch = architecture()
    preflight(config, arch)
    DATA.mkdir(parents=True, exist_ok=True)
    with (DATA / 'vm.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        disk = prepare_disk(config)
        nvram, mac = persistent_identity(arch)
        return run_guest(config, arch, disk, nvram, mac)


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:
        log(str(error))
        sys.exit(1)

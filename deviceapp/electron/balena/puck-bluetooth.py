"""BlueZ transport for the local Electron shell; JSON lines over stdio."""
import json
import os
import re
import sys
import time

UART = '6e400001-b5a3-f393-e0a9-e50e24dcca9e'
RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'
TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'


def emit(value):
    print(json.dumps(value), flush=True)


def run():
    import dbus
    from dbus.mainloop.glib import DBusGMainLoop
    from gi.repository import GLib
    DBusGMainLoop(set_as_default=True)
    bus = dbus.SystemBus()
    manager = dbus.Interface(bus.get_object('org.bluez', '/'), 'org.freedesktop.DBus.ObjectManager')
    props_iface = 'org.freedesktop.DBus.Properties'
    objects = manager.GetManagedObjects()
    adapters = [p for p, i in objects.items() if 'org.bluez.Adapter1' in i]
    if not adapters:
        raise RuntimeError('Kein Bluetooth-Adapter gefunden.')
    def discover():
        adapter = bus.get_object('org.bluez', adapters[0])
        dbus.Interface(adapter, props_iface).Set('org.bluez.Adapter1', 'Powered', dbus.Boolean(True))
        discovery = dbus.Interface(adapter, 'org.bluez.Adapter1')
        started = False
        try:
            discovery.StartDiscovery()
            started = True
            time.sleep(8)
        finally:
            if started:
                discovery.StopDiscovery()
        return manager.GetManagedObjects()

    mode = sys.argv[1]
    if mode == 'scan':
        objects = discover()
    if mode in ('list', 'scan'):
        devices = []
        for path, interfaces in objects.items():
            d = interfaces.get('org.bluez.Device1')
            if d is None:
                continue
            name = re.sub(r'[\x00-\x1f\x7f]', '', str(d.get('Alias') or d.get('Name') or ''))[:120]
            uuids = [str(u).lower() for u in d.get('UUIDs', [])]
            devices.append(dict(address=str(d['Address']).upper(), name=name,
                                paired=bool(d.get('Paired')), connected=bool(d.get('Connected')),
                                kind='puck' if name.lower().startswith('puck') or UART in uuids else
                                'audio' if '0000110b-0000-1000-8000-00805f9b34fb' in uuids else 'unknown'))
        emit(dict(available=True, powered=any(bool(objects[a]['org.bluez.Adapter1'].get('Powered')) for a in adapters),
                  devices=sorted(devices, key=lambda d: (not d['paired'], d['name']))[:80]))
        return
    address = sys.argv[2]
    if not re.fullmatch(r'(?:[0-9A-F]{2}:){5}[0-9A-F]{2}', address):
        raise RuntimeError('Ungültige Bluetooth-Adresse.')
    paths = [p for p, i in objects.items() if str(i.get('org.bluez.Device1', {}).get('Address', '')).upper() == address]
    # BlueZ can discard unpaired BLE devices after disconnect. Re-discover a
    # remembered Puck before reconnecting, still selecting only its address.
    if mode == 'connect' and not paths:
        objects = discover()
        paths = [p for p, i in objects.items() if str(i.get('org.bluez.Device1', {}).get('Address', '')).upper() == address]
    if len(paths) != 1:
        raise RuntimeError('Gerät nicht gefunden. Bitte erneut suchen.')
    device_path = paths[0]
    obj = bus.get_object('org.bluez', device_path)
    device = dbus.Interface(obj, 'org.bluez.Device1')
    if mode == 'forget':
        adapter = objects[device_path]['org.bluez.Device1']['Adapter']
        dbus.Interface(bus.get_object('org.bluez', adapter), 'org.bluez.Adapter1').RemoveDevice(device_path)
        emit(dict(ok=True))
        return
    if mode != 'connect':
        raise RuntimeError('Unbekannter Bluetooth-Befehl.')
    adapter_path = objects[device_path]['org.bluez.Device1']['Adapter']
    dbus.Interface(bus.get_object('org.bluez', adapter_path), props_iface).Set('org.bluez.Adapter1', 'Powered', dbus.Boolean(True))
    properties = dbus.Interface(obj, props_iface)
    if not properties.Get('org.bluez.Device1', 'Connected'):
        device.Connect(timeout=25)
    # Wait for discovery on this device only, never select another UART by UUID.
    deadline = time.monotonic() + 15
    while not properties.Get('org.bluez.Device1', 'ServicesResolved'):
        if time.monotonic() >= deadline:
            raise RuntimeError('Puck-Dienste wurden nicht gefunden.')
        time.sleep(.1)
    objects = manager.GetManagedObjects()
    chars = {str(i['org.bluez.GattCharacteristic1']['UUID']).lower(): p
             for p, i in objects.items() if str(p).startswith(str(device_path) + '/')
             and 'org.bluez.GattCharacteristic1' in i}
    if RX not in chars or TX not in chars:
        raise RuntimeError('Dieses Gerät bietet keinen Puck.js-UART-Dienst an.')
    writer = dbus.Interface(bus.get_object('org.bluez', chars[RX]), 'org.bluez.GattCharacteristic1')
    notifier = dbus.Interface(bus.get_object('org.bluez', chars[TX]), 'org.bluez.GattCharacteristic1')
    loop = GLib.MainLoop()
    buffer = ''

    def changed(interface, values, _invalidated, path=None):
        nonlocal buffer
        if path == device_path and interface == 'org.bluez.Device1' and values.get('Connected') is not None and not values['Connected']:
            loop.quit()
        if path != chars[TX] or 'Value' not in values:
            return
        buffer += bytes(values['Value']).decode('utf-8', errors='replace')
        if len(buffer) > 8192:
            buffer = buffer[-4096:]
        while '\n' in buffer:
            line, buffer = buffer.split('\n', 1)
            if 'OMAT:' in line:
                try:
                    emit(json.loads(line.split('OMAT:', 1)[1]))
                except (ValueError, TypeError):
                    pass

    bus.add_signal_receiver(changed, signal_name='PropertiesChanged', dbus_interface=props_iface,
                            bus_name='org.bluez', path_keyword='path')
    notifier.StartNotify()
    # Write in 20-byte packets for default BLE MTU, with flow control via BlueZ.
    def write(source):
        data = source.encode('utf-8')
        for offset in range(0, len(data), 20):
            writer.WriteValue(dbus.Array(data[offset:offset + 20], signature='y'), {'type': dbus.String('command')})
            time.sleep(.02)

    incoming = ''
    def read_stdin(_source, condition):
        nonlocal incoming
        if condition & GLib.IO_HUP:
            loop.quit()
            return False
        try:
            chunk = os.read(sys.stdin.fileno(), 65536).decode('utf-8')
            if not chunk:
                loop.quit()
                return False
            incoming += chunk
            if len(incoming) > 32768:
                raise RuntimeError('Befehl zu groß.')
            while '\n' in incoming:
                line, incoming = incoming.split('\n', 1)
                command = json.loads(line)
                write(command['source'])
        except Exception as error:
            emit(dict(kind='transport-error', message=str(error)[:240]))
            loop.quit()
            return False
        return True
    GLib.io_add_watch(sys.stdin.fileno(), GLib.IO_IN | GLib.IO_HUP, read_stdin)
    emit(dict(kind='transport-ready'))
    try:
        loop.run()
    finally:
        try:
            write('\x10if(global.omatPuck)global.omatPuck.stop();\n')
            notifier.StopNotify()
            device.Disconnect()
        except Exception:
            pass


if __name__ == '__main__':
    try:
        run()
    except Exception as error:
        emit(dict(kind='transport-error', message=str(error)[:240]))
        sys.exit(1)

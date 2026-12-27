"""Host-owned rollback timer for remote WLAN changes; contains no credentials."""
import sys
import dbus

BUS = 'org.freedesktop.NetworkManager'
ROOT = '/org/freedesktop/NetworkManager'
bus = dbus.SystemBus()
nm = dbus.Interface(bus.get_object(BUS, ROOT), BUS)
action = sys.argv[1]
if action == 'create':
    devices = []
    for path in nm.GetDevices():
        props = dbus.Interface(bus.get_object(BUS, path), 'org.freedesktop.DBus.Properties')
        if int(props.Get(BUS + '.Device', 'DeviceType')) == 2:
            devices.append(path)
    if not devices:
        raise RuntimeError('No Wi-Fi device')
    # No overlap and no deletion of unrelated profiles (e.g. a new SIM profile).
    print(nm.CheckpointCreate(dbus.Array(devices, signature='o'), dbus.UInt32(120), dbus.UInt32(0)))
else:
    path = sys.argv[2]
    if not path.startswith(ROOT + '/Checkpoint/') or not path.rsplit('/', 1)[1].isdigit():
        raise ValueError('Invalid checkpoint')
    if action == 'commit':
        nm.CheckpointDestroy(dbus.ObjectPath(path))
    elif action == 'rollback':
        results = nm.CheckpointRollback(dbus.ObjectPath(path))
        if any(int(result) != 0 for result in results.values()):
            raise RuntimeError('Rollback incomplete')
    else:
        raise ValueError('Invalid action')

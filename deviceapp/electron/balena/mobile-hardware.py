"""Read-only ModemManager inventory. Never exports SIM/IMEI identifiers or changes radios."""
import json
from datetime import datetime, timezone
from pathlib import Path

MM = 'org.freedesktop.ModemManager1'
MODEM = MM + '.Modem'
SIM = MM + '.Sim'


def text(value):
    return ' '.join(str(value or '').split())[:160] or None


def connection_details(modem, gpp):
    signal = list(modem.get('SignalQuality', []))
    technologies = [(1, 'GSM'), (2, 'GSM Compact'), (3, 'GPRS'), (4, 'EDGE'),
                    (5, 'UMTS'), (6, 'HSDPA'), (7, 'HSUPA'), (8, 'HSPA'),
                    (9, 'HSPA+'), (10, 'CDMA 1xRTT'), (11, 'EVDO'), (12, 'EVDO-A'),
                    (13, 'EVDO-B'), (14, 'LTE / 4G'), (15, '5G NR'),
                    (16, 'LTE Cat-M'), (17, 'NB-IoT')]
    access = int(modem.get('AccessTechnologies', 0))
    return {
        'operatorName': text(gpp.get('OperatorName')),
        'operatorCode': text(gpp.get('OperatorCode')),
        # OwnNumbers belongs to the currently selected SIM, not every SIM slot.
        'phoneNumbers': list(dict.fromkeys(number for value in modem.get('OwnNumbers', [])
                                          if (number := text(value))))[:8],
        'signalPercent': int(signal[0]) if len(signal) == 2 and 0 <= int(signal[0]) <= 100 else None,
        'signalRecent': bool(signal[1]) if len(signal) == 2 else None,
        'technologies': [name for bit, name in technologies if access != 0xffffffff and access & (1 << bit)],
    }


def hardware(read=lambda name: Path('/sys/class/dmi/id', name).read_text()):
    def optional(name):
        try:
            value = text(read(name))
            return None if value and value.lower() in ('unknown', 'default string', 'to be filled by o.e.m.') else value
        except (OSError, ValueError):
            return None
    vendor = optional('sys_vendor')
    return {'manufacturer': vendor, 'product': optional('product_name'),
            'serviceTag': optional('product_serial') if vendor and 'dell' in vendor.lower() else None}


def inventory(objects, read_sim):
    result = []
    for path, interfaces in sorted(objects.items()):
        if MODEM not in interfaces:
            continue
        if len(result) >= 8:
            break
        modem = interfaces[MODEM]
        slots = list(modem.get('SimSlots', []))
        primary = int(modem.get('PrimarySimSlot', 0))
        selected = str(modem.get('Sim', '/'))
        # Old/single-SIM firmware may not enumerate slots. Preserve the SIM,
        # but do not invent a slot number or an absent slot from an empty list.
        entries = [(i + 1, str(sim)) for i, sim in enumerate(slots)]
        if selected != '/' and selected not in [sim for _, sim in entries]:
            entries.append((None, selected))
        sims = []
        for index, sim_path in entries[:8]:
            values = None
            if sim_path != '/':
                try:
                    values = read_sim(sim_path)
                except Exception:
                    pass  # Hot removal/permissions must not erase other modems.
            values = values if values is not None else {}
            sims.append({
                'index': index,
                'active': sim_path == selected if sim_path != '/' else bool(primary and index == primary),
                'present': sim_path != '/',
                'type': {1: 'physical', 2: 'esim'}.get(int(values.get('SimType', 0)), 'unknown'),
                'removable': {1: True, 2: False}.get(int(values.get('Removability', 0))),
                'readable': True if values.get('SimIdentifier') else None,
                'operator': text(values.get('OperatorName')),
            })
        gpp = interfaces.get(MODEM + '.Modem3gpp', {})
        result.append({
            'manufacturer': text(modem.get('Manufacturer')),
            'model': text(modem.get('Model')),
            'port': text(modem.get('PrimaryPort')),
            'drivers': [text(driver) for driver in modem.get('Drivers', [])][:8],
            'state': int(modem.get('State', 0)),
            'lock': int(modem.get('UnlockRequired', 0)),
            'registration': int(gpp.get('RegistrationState', 4)),
            'connection': connection_details(modem, gpp),
            'slotsKnown': bool(slots),
            'slots': sims,
        })
    return result[:8]


def collect():
    result = {'status': 'error', **hardware(), 'radioEnabled': None, 'modems': []}
    try:
        import dbus
        bus = dbus.SystemBus()
        manager = dbus.Interface(bus.get_object(MM, '/org/freedesktop/ModemManager1'),
                                 'org.freedesktop.DBus.ObjectManager')
        objects = manager.GetManagedObjects(timeout=4)

        def read_sim(path):
            return dbus.Interface(bus.get_object(MM, path), 'org.freedesktop.DBus.Properties').GetAll(SIM, timeout=2)

        result['modems'] = inventory(objects, read_sim)
        result['status'] = 'available'
        try:
            nm = 'org.freedesktop.NetworkManager'
            props = dbus.Interface(bus.get_object(nm, '/org/freedesktop/NetworkManager'),
                                   'org.freedesktop.DBus.Properties')
            result['radioEnabled'] = bool(props.Get(nm, 'WwanEnabled', timeout=2))
        except Exception:
            pass
    except Exception:
        pass  # Do not publish DBus errors containing private identifiers.
    result['checkedAt'] = datetime.now(timezone.utc).isoformat()
    return result


if __name__ == '__main__':
    print(json.dumps(collect()))

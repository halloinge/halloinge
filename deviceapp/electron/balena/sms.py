"""Read received text SMS over host ModemManager; never send/delete messages."""
import hashlib
import json
from datetime import datetime, timezone

MM = 'org.freedesktop.ModemManager1'
MODEM = MM + '.Modem'
MESSAGING = MODEM + '.Messaging'
SMS = MM + '.Sms'


def message(properties, identity):
    # RECEIVING (2) may contain only part of a multipart activation message.
    if int(properties.get('State', 0)) != 3 or not properties.get('Text'):
        return None
    sender = str(properties.get('Number', ''))[:160]
    text = str(properties['Text'])
    timestamp = str(properties.get('Timestamp', ''))[:80]
    try:
        # Some modems use an ISO offset such as +01, which browsers reject.
        timestamp = datetime.fromisoformat(timestamp.replace('Z', '+00:00')).isoformat()
    except ValueError:
        timestamp = ''
    key = json.dumps([identity, sender, timestamp, text], ensure_ascii=False)
    return {'id': hashlib.sha256(key.encode()).hexdigest(), 'sender': sender,
            'text': text[:8192], 'receivedAt': timestamp or None,
            'truncated': len(text) > 8192}


def collect():
    result = {'status': 'unavailable', 'messages': []}
    try:
        import dbus
        bus = dbus.SystemBus()
        objects = dbus.Interface(bus.get_object(MM, '/' + MM.replace('.', '/')),
                                 'org.freedesktop.DBus.ObjectManager').GetManagedObjects(timeout=4)
        supported = [interfaces for interfaces in objects.values() if MESSAGING in interfaces]
        if supported:
            result['status'] = 'available'
        for interfaces in supported:
            modem = interfaces.get(MODEM, {})
            # Used only for a one-way message ID, never exported as an identifier.
            identity = str(modem.get('EquipmentIdentifier', modem.get('DeviceIdentifier', '')))
            for sms_path in interfaces[MESSAGING].get('Messages', []):
                try:
                    properties = objects.get(sms_path, {}).get(SMS)
                    if properties is None:
                        properties = dbus.Interface(bus.get_object(MM, sms_path),
                            'org.freedesktop.DBus.Properties').GetAll(SMS, timeout=2)
                    value = message(properties, identity)
                    if value:
                        result['messages'].append(value)
                except Exception:
                    result['status'] = 'error'
    except Exception:
        result['status'] = 'error'
    result['checkedAt'] = datetime.now(timezone.utc).isoformat()
    return result


if __name__ == '__main__':
    print(json.dumps(collect(), ensure_ascii=False))

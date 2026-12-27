"""Store a CA blob in host NetworkManager; container paths are not host paths."""
import base64
import json
import sys
import dbus

value = json.load(sys.stdin)
bus = dbus.SystemBus()
settings = dbus.Interface(bus.get_object('org.freedesktop.NetworkManager',
    '/org/freedesktop/NetworkManager/Settings'), 'org.freedesktop.NetworkManager.Settings')
connection = dbus.Interface(bus.get_object('org.freedesktop.NetworkManager',
    settings.GetConnectionByUuid(value['uuid'])), 'org.freedesktop.NetworkManager.Settings.Connection')
config = connection.GetSettings()
# GetSettings omits passwords; preserve them when updating a CA-only profile.
if not value.get('clientCertificate'):
    config['802-1x'].update(connection.GetSecrets('802-1x').get('802-1x', {}))
if value.get('certificate'):
    config['802-1x']['ca-cert'] = dbus.ByteArray(base64.b64decode(value['certificate'], validate=True))
if value.get('clientCertificate'):
    eap = config['802-1x']
    eap['eap'] = dbus.Array(['tls'], signature='s')
    eap.pop('phase2-auth', None)
    eap['private-key'] = dbus.ByteArray(base64.b64decode(value['clientCertificate'], validate=True))
    eap['client-cert'] = eap['private-key']
    eap['private-key-password'] = dbus.String(value.get('privateKeyPassword', ''))
    eap['private-key-password-flags'] = dbus.UInt32(0)
connection.Update(config)

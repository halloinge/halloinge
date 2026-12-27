"""Small HTTPS check bound to the modem's data interface, never to Wi-Fi."""
import http.client
import json
import socket
import ssl
import sys
from urllib.parse import urlsplit
import dbus


def check(device, origin, device_type=8):
    bus = dbus.SystemBus()
    service = 'org.freedesktop.NetworkManager'
    nm = dbus.Interface(bus.get_object(service, '/org/freedesktop/NetworkManager'), service)
    interface = None
    for path in nm.GetDevices():
        props = dbus.Interface(bus.get_object(service, path), 'org.freedesktop.DBus.Properties')
        values = props.GetAll(service + '.Device')
        if str(values['Interface']) == device and int(values['DeviceType']) == device_type:
            interface = str(values['IpInterface'])
            break
    if not interface:
        return None
    target = urlsplit(origin)
    if not target.hostname:
        return None
    # TLS verification is mandatory, including for historical HTTP kiosk URLs.
    for family, kind, protocol, _, address in socket.getaddrinfo(target.hostname, 443, type=socket.SOCK_STREAM):
        try:
            with socket.socket(family, kind, protocol) as raw:
                raw.settimeout(4)
                raw.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, interface.encode() + b'\0')
                raw.connect(address)
                with ssl.create_default_context().wrap_socket(raw, server_hostname=target.hostname) as secure:
                    secure.sendall(('GET /healthz HTTP/1.1\r\nHost: ' + target.hostname + '\r\nConnection: close\r\n\r\n').encode())
                    response = http.client.HTTPResponse(secure)
                    response.begin()
                    return response.status == 200
        except OSError:
            continue
    return False


if __name__ == '__main__':
    try:
        result = check(sys.argv[1], sys.argv[2], 2 if len(sys.argv) > 3 and sys.argv[3] == "wifi" else 8)
    except Exception:
        result = None
    print(json.dumps({'internet': result}))

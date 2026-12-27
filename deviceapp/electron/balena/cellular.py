"""Provision SIM data on the host; NetworkManager owns routing and reconnects."""
import hashlib
import os
import re
import subprocess
import time
import uuid
import xml.etree.ElementTree as ET

MM = 'org.freedesktop.ModemManager1'
MODEM = MM + '.Modem'
SIM = MM + '.Sim'
NM = 'org.freedesktop.NetworkManager'
NM_PATH = '/org/freedesktop/NetworkManager'
PROPS = 'org.freedesktop.DBus.Properties'


def populated_slot(modem):
    """Only repair an empty primary slot, never replace a selected valid SIM."""
    slots = modem.get('SimSlots', [])
    primary = int(modem.get('PrimarySimSlot', 0))
    if not 1 <= primary <= len(slots) or slots[primary - 1] != '/':
        return None
    candidates = [i + 1 for i, path in enumerate(slots) if path != '/']
    return candidates[0] if len(candidates) == 1 else None


def normalized(value):
    return re.sub(r'[^a-z0-9]', '', str(value).lower())


def carrier_settings(sim, database):
    operator = str(sim.get('OperatorIdentifier', ''))
    name = normalized(sim.get('OperatorName', ''))
    # Verified on the Dell/PENNY SIM. MCC/MNC alone cannot identify this MVNO.
    if operator == '26201' and name == 'pennymobil':
        return {'apn': 'internet.t-mobile', 'username': 't-mobile', 'password': 'tm'}
    candidates = []
    for provider in database.findall('./country/provider'):
        gsm = provider.find('gsm')
        if gsm is None or not any(n.get('mcc', '') + n.get('mnc', '') == operator
                                  for n in gsm.findall('network-id')):
            continue
        candidates.append(provider)
    exact = [p for p in candidates if name and any(normalized(n.text) == name for n in p.findall('name'))]
    # Never infer a reseller from a shared network code.
    candidates = exact or [p for p in candidates if p.get('primary', 'true') != 'false']
    if len(candidates) != 1:
        return {'auto-config': True}
    choices = []
    for apn in candidates[0].findall('./gsm/apn'):
        usage = apn.find('usage')
        if usage is not None and usage.get('type') != 'internet':
            continue
        if apn.find('mmsc') is not None:
            continue
        settings = {'apn': apn.get('value', '')}
        for key in ('username', 'password'):
            if apn.findtext(key):
                settings[key] = apn.findtext(key)
        if settings['apn'] and settings not in choices:
            choices.append(settings)
    # Ambiguous plans use NM's standard provider auto-configuration.
    return choices[0] if len(choices) == 1 else {'auto-config': True}


def compatible(config, sim_id, operator, device_id):
    gsm = config.get('gsm')
    if gsm is None:
        return False
    return all(not gsm.get(key) or str(gsm[key]) == value for key, value in (
        ('sim-id', sim_id), ('sim-operator-id', operator), ('device-id', device_id)))


def route_metric(config):
    kind = config.get('connection', {}).get('type')
    if kind == '802-11-wireless' and config.get('802-11-wireless', {}).get('mode', 'infrastructure') == 'infrastructure':
        return 600
    if kind == 'gsm':
        return 700
    return None


class Host:
    def __init__(self):
        import dbus
        self.dbus = dbus
        self.bus = dbus.SystemBus()

    def interface(self, service, path, interface):
        return self.dbus.Interface(self.bus.get_object(service, path), interface)

    def properties(self, service, path, interface):
        return self.interface(service, path, PROPS).GetAll(interface, timeout=20)

    def modems(self):
        objects = self.interface(MM, '/' + MM.replace('.', '/'),
                                 'org.freedesktop.DBus.ObjectManager').GetManagedObjects(timeout=20)
        return [(path, interfaces[MODEM]) for path, interfaces in objects.items() if MODEM in interfaces]

    def sim(self, path):
        return self.properties(MM, path, SIM)

    def switch(self, path, slot):
        self.interface(MM, path, MODEM).SetPrimarySimSlot(self.dbus.UInt32(slot), timeout=30)

    def profiles(self):
        settings = self.interface(NM, NM_PATH + '/Settings', NM + '.Settings')
        return [(path, self.interface(NM, path, NM + '.Settings.Connection').GetSettings(timeout=20))
                for path in settings.ListConnections(timeout=20)]

    def radio_on(self):
        self.interface(NM, NM_PATH, PROPS).Set(NM, 'WwanEnabled', self.dbus.Boolean(True), timeout=20)

    def metrics(self, config, metric):
        # nmcli changes only the named properties, preserving passwords and
        # certificates which GetSettings intentionally excludes.
        connection_uuid = str(config['connection']['uuid'])
        subprocess.run(['nmcli', 'connection', 'modify', 'uuid', connection_uuid,
                        'ipv4.route-metric', str(metric), 'ipv6.route-metric', str(metric)],
                       check=True, capture_output=True, timeout=25)
        for path in self.interface(NM, NM_PATH, NM).GetDevices(timeout=20):
            device = self.properties(NM, path, NM + '.Device')
            active = device.get('ActiveConnection', '/')
            if active == '/':
                continue
            props = self.properties(NM, active, NM + '.Connection.Active')
            if str(props.get('Uuid')) == connection_uuid:
                self.interface(NM, path, NM + '.Device').Reapply(
                    self.dbus.Dictionary({}, signature='sa{sv}'),
                    self.dbus.UInt64(0), self.dbus.UInt32(0), timeout=20)

    def balance_ipv6(self, profiles):
        # Route metrics compare routes within one address family only. Without
        # this, IPv6 LTE wins over IPv4-only Wi-Fi for dual-stack websites.
        devices = []
        wifi4 = wifi6 = False
        for path in self.interface(NM, NM_PATH, NM).GetDevices(timeout=20):
            props = self.properties(NM, path, NM + '.Device')
            active = props.get('ActiveConnection', '/')
            if active == '/':
                continue
            connection = self.properties(NM, active, NM + '.Connection.Active')
            if connection.get('Type') == '802-11-wireless':
                wifi4 = wifi4 or bool(connection.get('Default'))
                wifi6 = wifi6 or bool(connection.get('Default6'))
            if connection.get('Type') == 'gsm':
                devices.append((path, connection.get('Uuid')))
        saved = {config.get('connection', {}).get('uuid'): config for _, config in profiles}
        saved_paths = {config.get('connection', {}).get('uuid'): path for path, config in profiles}
        for path, connection_uuid in devices:
            original = saved.get(connection_uuid, {}).get('ipv6', {}).get('never-default', False)
            suppress = bool(original or (wifi4 and not wifi6))
            interface = self.interface(NM, path, NM + '.Device')
            applied, version = interface.GetAppliedConnection(self.dbus.UInt32(0), timeout=20)
            if 'ipv6' in applied and bool(applied['ipv6'].get('never-default', False)) != suppress:
                applied['ipv6']['never-default'] = self.dbus.Boolean(suppress)
                interface.Reapply(applied, version, self.dbus.UInt32(0), timeout=20)
                if not suppress and connection_uuid in saved_paths:
                    # Some WWAN drivers cannot reconstruct a modem-provided
                    # IPv6 gateway through Reapply alone. Reconnect once when
                    # leaving Wi-Fi so IPv6-only cellular plans also recover.
                    self.interface(NM, NM_PATH, NM).ActivateConnection(
                        saved_paths[connection_uuid], path, '/', timeout=25)

    def add(self, sim_id, carrier):
        d = self.dbus
        label = hashlib.sha256(sim_id.encode()).hexdigest()[:12]
        config = {
            'connection': {'id': 'omat-cellular-' + label, 'uuid': str(uuid.uuid4()),
                           'type': 'gsm', 'autoconnect': d.Boolean(True),
                           'autoconnect-retries': d.Int32(0), 'metered': d.UInt32(1)},
            'gsm': {'sim-id': sim_id, **carrier},
            'ipv4': {'method': 'auto', 'route-metric': d.Int64(700)},
            'ipv6': {'method': 'auto', 'route-metric': d.Int64(700)},
        }
        # AddConnection saves on the host's persistent NM storage, not in this
        # container. The same profile is reused after reboot or image updates.
        self.interface(NM, NM_PATH + '/Settings', NM + '.Settings').AddConnection(config, timeout=25)


class Cellular:
    def __init__(self, host, database, log=print):
        self.host, self.database, self.log = host, database, log
        self.radio_enabled = False
        self.switched = set()
        self.messages = set()

    def notice(self, message):
        if message not in self.messages:
            self.log('[cellular] ' + message)
            self.messages.add(message)

    def tick(self):
        modems = self.host.modems()
        if not modems:
            return
        if not self.radio_enabled:
            self.host.radio_on()
            self.radio_enabled = True
        profiles = self.host.profiles()
        for _, config in profiles:
            metric = route_metric(config)
            if metric and any(int(config.get(ip, {}).get('route-metric', -1)) != metric for ip in ('ipv4', 'ipv6')):
                self.host.metrics(config, metric)
        self.host.balance_ipv6(profiles)
        for path, modem in modems:
            try:
                self.provision(path, modem, profiles)
            except Exception:
                # DBus exceptions may contain SIM identifiers or credentials.
                self.notice('Modem setup unavailable; retrying in the background.')

    def provision(self, path, modem, profiles):
        slot = populated_slot(modem)
        device = str(modem.get('Device', path))
        if slot and int(modem.get('State', 0)) < 8 and device not in self.switched:
            self.host.switch(path, slot)
            self.switched.add(device)
            self.notice('Selected the populated SIM slot; waiting for modem detection.')
            return
        # MM lock NONE=1, SIM_PIN2=3, SIM_PUK2=5 do not block packet data.
        # Never submit guessed PINs, PUKs or consume unlock retries.
        if int(modem.get('UnlockRequired', 0)) not in (1, 3, 5):
            self.notice('SIM not ready or locked; unlock it in device provisioning.')
            return
        sim_path = modem.get('Sim', '/')
        if sim_path == '/':
            return
        sim = self.host.sim(sim_path)
        sim_id = str(sim.get('SimIdentifier', ''))
        if not sim_id:
            return
        operator = str(sim.get('OperatorIdentifier', ''))
        device_id = str(modem.get('EquipmentIdentifier', ''))
        if any(compatible(config, sim_id, operator, device_id) for _, config in profiles):
            return
        # Wait for SIM identification; never cache a generic profile too early.
        if not operator:
            return
        carrier = carrier_settings(sim, self.database)
        self.host.add(sim_id, carrier)
        # Avoid duplicates if the same SIM appears through multiple interfaces.
        profiles.append(('', {'gsm': {'sim-id': sim_id}}))
        self.notice('Saved automatic SIM fallback. Wi-Fi is preferred; cellular is metered.')


def main():
    from network_policy import maintain
    enabled = os.environ.get('CELLULAR_FALLBACK', '1').lower() not in ('0', 'false', 'off')
    database = ET.parse('/usr/share/mobile-broadband-provider-info/serviceproviders.xml').getroot()
    controller = Cellular(Host(), database)
    def tick(mode):
        if mode != "wifi-only" and enabled:
            controller.tick()
        else:
            controller.radio_enabled = False

    while True:
        try:
            maintain(tick)
        except Exception:
            controller.notice('Waiting for host NetworkManager and ModemManager.')
        time.sleep(30)


if __name__ == '__main__':
    main()

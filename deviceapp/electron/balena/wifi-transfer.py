"""One temporary write-only BlueZ peripheral for the local Wi-Fi wizard."""
import re
import sys
import time

SERVICE = "d92c171a-bb70-481c-a264-b4673beaf6f3"
WRITE = "d92c171b-bb70-481c-a264-b4673beaf6f3"
ROOT = "/de/wirewire/inge"
GATT = "org.bluez.GattManager1"
ADVERTISING = "org.bluez.LEAdvertisingManager1"
OBJECTS = "org.freedesktop.DBus.ObjectManager"
PROPERTIES = "org.freedesktop.DBus.Properties"
AD = "org.bluez.LEAdvertisement1"


class Frames:
    def __init__(self):
        self.payload = bytearray()
        self.owner = None
        self.number = 0
        self.last = 0

    def append(self, peer, data):
        now = time.monotonic()
        if not peer or not 2 <= len(data) <= 20:
            raise ValueError()
        index = data[0] & 127
        if index == 0:
            self.payload.clear()
            self.owner = peer
            self.number = 0
        if (self.owner != peer or self.number != index or
                (index and now - self.last > 10) or len(self.payload) + len(data) - 1 > 320):
            raise ValueError()
        self.last = now
        self.number += 1
        self.payload.extend(data[1:])
        if data[0] & 128:
            self.owner = None
            return self.payload.hex()
        return None


def run(name):
    import dbus
    import dbus.service
    from dbus.mainloop.glib import DBusGMainLoop
    from gi.repository import GLib

    DBusGMainLoop(set_as_default=True)
    bus = dbus.SystemBus()
    loop = GLib.MainLoop()
    manager = dbus.Interface(bus.get_object("org.bluez", "/"), OBJECTS)
    adapter = next(path for path, obj in manager.GetManagedObjects().items()
                   if GATT in obj and ADVERTISING in obj and obj["org.bluez.Adapter1"]["Powered"])
    radio = bus.get_object("org.bluez", adapter)
    service_path = ROOT + "/service0"
    characteristic = service_path + "/char0"
    ad_path = ROOT + "_ad"
    frames = Frames()

    class Properties(dbus.service.Object):
        def __init__(self, path, interface, properties):
            super().__init__(bus, path)
            self.interface = interface
            self.properties = properties

        @dbus.service.method(PROPERTIES, in_signature="s", out_signature="a{sv}")
        def GetAll(self, interface):
            if interface != self.interface:
                raise dbus.exceptions.DBusException("Unknown interface")
            return self.properties

    class Receiver(Properties):
        @dbus.service.method("org.bluez.GattCharacteristic1", in_signature="aya{sv}", out_signature="")
        def WriteValue(self, value, options):
            try:
                if options.get("offset", 0) or options.get("prepare-authorize"):
                    raise ValueError()
                message = frames.append(options.get("device"), bytes(value))
            except ValueError:
                raise dbus.exceptions.DBusException("Invalid frame", name="org.bluez.Error.Failed")
            if message:
                print(message, flush=True)

    class Application(dbus.service.Object):
        @dbus.service.method(OBJECTS, out_signature="a{oa{sa{sv}}}")
        def GetManagedObjects(self):
            return {path: {obj.interface: obj.properties} for path, obj in services.items()}

    class Advertisement(Properties):
        @dbus.service.method(AD, in_signature="", out_signature="")
        def Release(self):
            loop.quit()

    services = {
        service_path: Properties(service_path, "org.bluez.GattService1",
                                 {"UUID": SERVICE, "Primary": dbus.Boolean(True)}),
        characteristic: Receiver(characteristic, "org.bluez.GattCharacteristic1", {
            "UUID": WRITE, "Service": dbus.ObjectPath(service_path),
            "Flags": dbus.Array(["write"], signature="s")}),
    }
    # Keep exported objects alive for the lifetime of the GLib loop.
    app = Application(bus, ROOT)
    advertisement = Advertisement(ad_path, AD, {
        "Type": "peripheral", "ServiceUUIDs": dbus.Array([SERVICE], signature="s"),
        "LocalName": name, "Timeout": dbus.UInt16(120)})

    def fail(_error):
        loop.quit()

    def advertise():
        dbus.Interface(radio, ADVERTISING).RegisterAdvertisement(
            dbus.ObjectPath(ad_path), {}, reply_handler=lambda: print("ready", flush=True),
            error_handler=fail)

    dbus.Interface(radio, GATT).RegisterApplication(
        dbus.ObjectPath(ROOT), {}, reply_handler=advertise, error_handler=fail)
    GLib.timeout_add_seconds(120, loop.quit)
    loop.run()
    advertisement.remove_from_connection()
    app.remove_from_connection()


if __name__ == "__main__" and re.fullmatch(r"Inge[A-F0-9]{4}", sys.argv[1]):
    run(sys.argv[1])

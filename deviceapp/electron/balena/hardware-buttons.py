#!/usr/bin/env python3
"""Balena-only hardware keys, independent of Electron focus or network access."""
import json
import os
from pathlib import Path
import re
import selectors
import select
import signal
import stat
import subprocess
import time

EV_SYN, EV_KEY, SYN_DROPPED = 0, 1, 3
KEY_MUTE, KEY_VOLUMEDOWN, KEY_VOLUMEUP, KEY_POWER = 113, 114, 115, 116
KEYS = {KEY_MUTE, KEY_VOLUMEDOWN, KEY_VOLUMEUP, KEY_POWER}


def log(message):
    print(f"[hardware-buttons] {message}", flush=True)


def run(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True,
                          timeout=3, env={**os.environ, "LC_ALL": "C"}).stdout


def sync_input_nodes():
    # Privileged containers may expose sysfs without a dynamic host /dev mount.
    # Like the kiosk's audio/camera setup, create only missing kernel nodes.
    directory = Path("/dev/input")
    directory.mkdir(exist_ok=True)
    for entry in Path("/sys/class/input").glob("event[0-9]*"):
        if not re.fullmatch(r"event\d+", entry.name):
            continue
        try:
            major, minor = map(int, (entry / "dev").read_text().strip().split(":"))
            target = directory / entry.name
            if not target.exists():
                os.mknod(target, stat.S_IFCHR | 0o600, os.makedev(major, minor))
        except FileExistsError:
            pass  # udev won the race
        except (OSError, ValueError) as error:
            log(f"Input node {entry.name} unavailable: {error}")


def boot_time():
    # CLOCK_BOOTTIME includes suspend; CLOCK_MONOTONIC deliberately does not.
    return time.clock_gettime(time.CLOCK_BOOTTIME)


class Controls:
    def __init__(self, command=run, clock=time.monotonic, suspend=None, boot_clock=boot_time):
        self.run, self.clock = command, clock
        self.suspend = suspend
        self.boot_clock = boot_clock
        self.sleep_elapsed = boot_clock() - clock()
        self.ignore_power_until = 0
        self.pending_suspend = None
        self.power_pressed = False
        self.last_power = float("-inf")
        self.last_volume = float("-inf")

    def volume(self, code):
        # Resolve once so a simultaneous output switch cannot change the target
        # between reading and writing. All commands use argv, never a shell.
        info = json.loads(self.run("pactl", "-f", "json", "info"))
        sink = next((s for s in json.loads(self.run("pactl", "-f", "json", "list", "sinks"))
                     if s["name"] == info.get("default_sink_name")), None)
        if sink is None or sink["name"].startswith("-"):
            raise RuntimeError("No default audio output available")
        name = sink["name"]
        if code == KEY_MUTE:
            self.run("pactl", "set-sink-mute", name, "0" if sink.get("mute") else "1")
            return
        values = [v["value"] / 65536 * 100 for v in sink.get("volume", {}).values()]
        if not values:
            raise RuntimeError("Audio output has no volume channels")
        current = 0 if sink.get("mute") else sum(values) / len(values)
        percent = max(0, min(100, round(current) + (5 if code == KEY_VOLUMEUP else -5)))
        self.run("pactl", "set-sink-volume", name, f"{percent}%")
        self.run("pactl", "set-sink-mute", name, "1" if percent == 0 else "0")
        log(f"Volume {percent}%")

    def check_resume(self):
        now = self.clock()
        elapsed = self.boot_clock() - now
        resumed = elapsed - self.sleep_elapsed > 0.05
        self.sleep_elapsed = elapsed
        if resumed:
            # The key that wakes the kernel can be queued for userspace. Drop
            # that press/release so waking cannot immediately suspend again.
            self.cancel_power()
            self.ignore_power_until = now + 2
            log("Resumed from standby; ignoring the wake-button event")

    def key(self, code, value, power_allowed):
        self.check_resume()
        now = self.clock()
        if code == KEY_POWER:
            if not power_allowed or now < self.ignore_power_until:
                self.cancel_power()
                return
            if value == 1 and not self.power_pressed and now - self.last_power >= 0.5:
                self.power_pressed = True
                self.last_power = now
            elif value == 0 and self.power_pressed:
                self.power_pressed = False
                # Suspend only after release, not while a physical button is
                # held down. Ignore key-repeat and duplicate ACPI/HID reports.
                self.pending_suspend = now + 0.2
        elif code in KEYS and (value == 1 or (value == 2 and code != KEY_MUTE)):
            if now - self.last_volume >= 0.1:
                self.last_volume = now
                self.volume(code)

    def cancel_power(self):
        self.power_pressed = False
        self.pending_suspend = None

    def tick(self):
        self.check_resume()
        if self.pending_suspend is not None and self.clock() >= self.pending_suspend:
            self.pending_suspend = None
            if self.suspend is None:
                raise RuntimeError("Host standby controller unavailable")
            self.ignore_power_until = self.clock() + 2
            self.suspend()
            log("Power-button action completed")


class PowerInhibitor:
    """Keep logind's returned pipe open, and reacquire after a host bus restart."""
    def __init__(self):
        self.fd = None
        self.bus = None
        self.retry_at = 0

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
            self.fd = None
        if self.bus is not None:
            self.bus.close()
            self.bus = None

    def ready(self):
        if self.fd is not None:
            poll = select.poll()
            poll.register(self.fd, select.POLLHUP | select.POLLERR)
            if not poll.poll(0):
                return True
            self.close()
        if time.monotonic() < self.retry_at:
            return False
        self.retry_at = time.monotonic() + 5
        try:
            import dbus
            self.bus = dbus.SystemBus(private=True)
            manager = dbus.Interface(self.bus.get_object("org.freedesktop.login1", "/org/freedesktop/login1"),
                                     "org.freedesktop.login1.Manager")
            self.fd = manager.Inhibit("handle-power-key", "OMAT hardware buttons",
                                      "Power button requests host standby", "block", timeout=3).take()
            log("Power button controls standby; host shutdown handler inhibited")
            return True
        except Exception as error:
            self.close()
            log(f"Power button left to host (inhibitor unavailable): {error}")
            return False

    def suspend(self):
        if not self.ready():
            raise RuntimeError("Host power-key inhibitor unavailable")
        import dbus
        manager = dbus.Interface(self.bus.get_object("org.freedesktop.login1", "/org/freedesktop/login1"),
                                 "org.freedesktop.login1.Manager")
        if str(manager.CanSuspend(timeout=3)) != "yes":
            raise RuntimeError("Host standby is unavailable or not authorized")
        # Let host systemd coordinate drivers and NetworkManager. Do not write
        # /sys/power/state from the container or bypass sleep inhibitors.
        manager.Suspend(False, timeout=10)


def serve():
    from evdev import InputDevice, list_devices
    from display_power import DisplayPower
    inhibitor = PowerInhibitor()
    display = DisplayPower()
    display.recover()
    devices, dropped = {}, set()
    controls = Controls(suspend=lambda: display.act(list(devices.values()), inhibitor.suspend))
    next_scan = 0
    with selectors.DefaultSelector() as selector:
        try:
            while True:
                allowed = inhibitor.ready()
                if not allowed:
                    controls.cancel_power()
                if time.monotonic() >= next_scan:
                    next_scan = time.monotonic() + 2
                    sync_input_nodes()
                    for path in list_devices():
                        if path in devices:
                            continue
                        device = None
                        try:
                            device = InputDevice(path)
                            # Keep all input fds so dark-screen mode can suppress
                            # invisible touches while still reading power/volume.
                            if display.screen_off:
                                try:
                                    display.grab(device)
                                except OSError:
                                    display.wake()
                            selector.register(device, selectors.EVENT_READ)
                            devices[path] = device
                            log(f"Listening on {path}: {device.name}")
                        except OSError:
                            if device is not None:
                                device.close()
                for key, _ in selector.select(0.05):
                    device = key.fileobj
                    try:
                        for event in device.read():
                            display.input(device.path, event)
                            if event.type == EV_SYN and event.code == SYN_DROPPED:
                                dropped.add(device.path)
                                controls.cancel_power()
                            elif device.path in dropped:
                                if event.type == EV_SYN and event.code == 0:
                                    dropped.discard(device.path)
                            elif event.type == EV_KEY and event.code in KEYS:
                                try:
                                    controls.key(event.code, event.value, allowed)
                                except Exception as error:
                                    log(f"Key action failed: {error}")
                    except BlockingIOError:
                        pass
                    except OSError:
                        if display.screen_off:
                            display.wake()
                        selector.unregister(device)
                        devices.pop(device.path, None)
                        dropped.discard(device.path)
                        device.close()
                        controls.cancel_power()
                try:
                    controls.tick()
                    display.command(list(devices.values()))
                    display.publish(allowed, bool(devices))
                except Exception as error:
                    log(f"Standby control unavailable: {error}")
        finally:
            try:
                display.wake()
            finally:
                inhibitor.close()
                for device in devices.values():
                    device.close()


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(SystemExit(0)))
    while True:
        try:
            serve()
        except Exception as error:
            log(f"Restarting input listener: {error}")
            time.sleep(2)

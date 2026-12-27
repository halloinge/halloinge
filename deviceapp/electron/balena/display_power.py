"""Persistent button mode and recoverable Linux backlight blanking."""
import json
import os
import math
from pathlib import Path
import time

MODES = {"suspend", "screen-off"}


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".{os.getpid()}.tmp")
    try:
        with temporary.open("w", encoding="utf8") as output:
            os.chmod(temporary, 0o600)
            json.dump(value, output)
            output.flush()
            os.fsync(output.fileno())
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


class DisplayPower:
    def __init__(self, data_directory=None, runtime_directory=None, backlights=None):
        self.data = Path(data_directory or os.environ.get("ELECTRON_USER_DATA_DIR", "/data/electron"))
        self.runtime = Path(runtime_directory or os.environ.get("XDG_RUNTIME_DIR", "/tmp/avatarmediki-electron-runtime"))
        self.backlights = Path(backlights or "/sys/class/backlight")
        self.restore_file = self.data / "display-restore.json"
        self.screen_off = False
        self.grabbed = []
        self.display = None
        self.previous = None
        self.last_status = 0
        self.last_mode = self.mode()
        self.display_command = None
        self.contacts = set()
        self.slots = {}
        self.wake_pending = False

    def mode(self):
        try:
            mode = json.loads((self.data / "power-settings.json").read_text())["mode"]
        except FileNotFoundError:
            return "suspend"  # Preserve existing devices until explicitly changed.
        if mode not in MODES:
            raise ValueError("Invalid power-button mode")
        return mode

    def find_display(self):
        for display in sorted(self.backlights.glob("*")):
            try:
                if int((display / "max_brightness").read_text()) > 0:
                    int((display / "brightness").read_text())
                    if os.access(display / "brightness", os.W_OK):
                        return display
            except (OSError, ValueError):
                continue
        raise RuntimeError("No writable built-in backlight")

    def recover(self):
        if self.restore_file.exists():
            self.display = self.find_display()
            self.previous = json.loads(self.restore_file.read_text())
            self.wake()

    def grab(self, device):
        device.grab()
        self.grabbed.append(device)

    def blank(self, devices):
        if self.screen_off:
            return
        self.display = self.find_display()
        maximum = int((self.display / "max_brightness").read_text())
        current = int((self.display / "brightness").read_text())
        # If another brightness control selected zero, wake to a usable level.
        self.previous = {"brightness": current if current > 0 else max(1, maximum // 2)}
        atomic_json(self.restore_file, self.previous)
        try:
            for device in devices:
                self.grab(device)
            # The Dell/Wacom touch path stops reporting at brightness 0 even
            # with bl_power=0. Keep the smallest hardware level under the
            # application's black input shield so a finger can still wake it.
            (self.display / "brightness").write_text("1\n")
            if (self.display / "bl_power").exists():
                # Keep the panel powered for touch wake; only extinguish its
                # backlight. Panel power-down can also suspend its touch path.
                (self.display / "bl_power").write_text("0\n")
            if int((self.display / "brightness").read_text()) != 1:
                raise RuntimeError("Backlight did not confirm touch-safe dimming")
            self.screen_off = True
            self.contacts.clear()
            self.wake_pending = False
        except Exception:
            self.wake()
            raise

    def wake(self):
        try:
            if self.previous is not None:
                maximum = int((self.display / "max_brightness").read_text())
                previous = self.previous.get("brightness")
                if not isinstance(previous, int) or previous <= 0:
                    raise RuntimeError("Invalid saved backlight level")
                (self.display / "brightness").write_text(f"{min(previous, maximum)}\n")
                if (self.display / "bl_power").exists():
                    (self.display / "bl_power").write_text("0\n")
                self.restore_file.unlink(missing_ok=True)
                self.previous = None
            self.screen_off = False
            self.last_status = 0
        finally:
            for device in self.grabbed:
                try:
                    device.ungrab()
                except OSError:
                    pass
            self.grabbed.clear()

    def input(self, device, event):
        """Consume the entire wake gesture, releasing grabs only at SYN_REPORT."""
        # Track the kernel's selected slot even while the screen is on: it is
        # not necessarily reported again when the next gesture begins.
        if event.type == 3 and event.code == 47:
            self.slots[device] = event.value
        if not self.screen_off:
            return
        if event.type == 0 and event.code == 3:  # SYN_DROPPED: fail open.
            self.wake()
            return
        if event.type == 1 and event.code not in {113, 114, 115, 116}:
            contact = (device, "key", event.code)
            if event.value == 1:
                self.contacts.add(contact)
            elif event.value == 0:
                if contact in self.contacts:
                    self.wake_pending = True
                self.contacts.discard(contact)
                if event.code == 330:  # BTN_TOUCH=0: no fingers remain.
                    # EV_ABS suppresses unchanged slot numbers. When capture
                    # starts mid-stream, the first contact may be attributed
                    # to slot 0 although the kernel had selected another slot.
                    # The aggregate release is authoritative for this device.
                    self.contacts = {item for item in self.contacts if item[0] != device}
                    self.wake_pending = True
        elif event.type == 3 and event.code == 47:  # ABS_MT_SLOT
            self.slots[device] = event.value
        elif event.type == 3 and event.code == 57:  # ABS_MT_TRACKING_ID
            contact = (device, "slot", self.slots.get(device, 0))
            if event.value >= 0:
                self.contacts.add(contact)
            else:
                if contact in self.contacts:
                    self.wake_pending = True
                self.contacts.discard(contact)
        if event.type == 0 and event.code == 0 and self.wake_pending and not self.contacts:
            self.wake()

    def command(self, devices):
        target = self.runtime / "display-command.json"
        try:
            request = json.loads(target.read_text())
        except FileNotFoundError:
            return
        except (ValueError, OSError):
            target.unlink(missing_ok=True)
            return
        # Consume before acting: a helper restart must not replay an off request.
        target.unlink(missing_ok=True)
        if not isinstance(request, dict) or not isinstance(request.get("id"), str) or len(request["id"]) > 100:
            return
        self.display_command = {"id": request["id"], "ok": False}
        self.last_status = 0
        deadline = request.get("deadline")
        if (type(request.get("off")) is not bool or type(deadline) not in (int, float)
                or not math.isfinite(deadline) or not time.time() * 1000 <= deadline <= time.time() * 1000 + 10_000):
            return
        try:
            if request["off"]:
                if not devices:
                    raise RuntimeError("No input device available for waking")
                self.blank(devices)
            else:
                self.wake()
            self.display_command["ok"] = True
        except Exception:
            self.wake()

    def act(self, devices, suspend):
        if self.screen_off:
            self.wake()
        elif self.mode() == "screen-off":
            self.blank(devices)
        else:
            suspend()
        self.last_status = 0

    def publish(self, available, touch_available=True):
        if time.monotonic() - self.last_status < 1:
            return
        mode = self.mode()
        if mode != self.last_mode and self.screen_off:
            self.wake()
        self.last_mode = mode
        try:
            self.find_display()
            screen_available = True
        except RuntimeError:
            screen_available = False
        atomic_json(self.runtime / "power-state.json", {
            "available": available, "mode": mode, "screenOff": self.screen_off,
            "screenOffAvailable": screen_available, "updatedAt": time.time() * 1000,
            "touchWakeAvailable": touch_available, "displayCommand": self.display_command,
        })
        self.last_status = time.monotonic()

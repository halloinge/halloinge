# Balena hardware buttons

`hardware-buttons.py` runs alongside Electron after X11 and PulseAudio start.
It discovers evdev devices by capabilities every two seconds, reconnects after
device removal and reads only volume, mute and power actions. Other keys remain
with Xorg; there is no exclusive input grab and no remote-page IPC endpoint.
Missing `/dev/input/event*` nodes are created from the kernel's sysfs device
numbers, because a privileged container's `/dev` may not update dynamically.
The Debian `python3-evdev` and `python3-dbus` packages support amd64 and ARM64.

- Volume up/down changes the current default PulseAudio sink by 5 percentage
  points, bounded to 0–100%. Increasing a muted output starts at 5%. Holding
  volume repeats at most ten times per second. Mute does not auto-repeat.
- A short power press requests real host standby after the button is released.
  The helper calls host login1 `CanSuspend` and `Suspend(false)`; systemd handles
  driver sleep and network disconnect/reconnect. It respects sleep inhibitors
  and never writes `/sys/power/state` from the container.
- After wakeup, the difference between `CLOCK_BOOTTIME` and `CLOCK_MONOTONIC`
  detects time spent asleep. Queued power events are discarded for two seconds,
  preventing the wake-button press from immediately requesting standby again.
- The helper retains logind's `handle-power-key` inhibitor file descriptor for
  its lifetime and reacquires it after a logind/bus restart. It does not inhibit
  explicit shutdown/reboot actions. When it cannot acquire the inhibitor, it
  leaves the power key to the host and logs the reason. It never rewrites host
  configuration. Firmware power-on and forced power-off remain firmware actions.
- Exiting Electron stops the helper and releases the inhibitor. The helper
  retries unexpected input-listener failures.

Automated checks:

```sh
python3 deviceapp/electron/balena/hardware-buttons.test.py
npm test --prefix deviceapp/electron
bash -n deviceapp/electron/start-electron.sh deviceapp/electron/balena/start.sh
```

Physical acceptance on the Dell Latitude 7320 Detachable:

1. Check logs for the input devices and the successful logind inhibitor. Check
   `/proc/bus/input/devices` if no power or volume device is discovered.
2. Press volume up/down in the main app, local menu, offline recovery and
   WhatsApp. Read back the default sink with `pactl get-sink-volume
   @DEFAULT_SINK@`; verify mute, unmute, hold and 0/100% boundaries.
3. Press and release power: the tablet enters standby. Press it again to wake.
   Verify the existing session returns and Wi-Fi reconnects. Balena can report
   the tablet offline while asleep; this is expected for real standby.
4. Restart the kiosk container; repeat the buttons and confirm the inhibitor
   was reacquired. Repeat after a full host reboot when someone is present.

These physical checks require the tablet online and a person pressing the
buttons. Automated policy tests do not establish physical wakeup or visible
application recovery on the actual panel.

## Configurable display-only mode, 2026-09-08

The local device menu now has an **Ein/Aus-Taster** selector. `suspend` keeps
the existing standby behavior; `screen-off` turns off the backlight while the
app, audio and network continue running. The preference is stored atomically
in `$ELECTRON_USER_DATA_DIR/power-settings.json` (default `/data/electron`).
Only these two values are accepted by trusted Electron IPC. The hosted React
System & Widgets page also includes the selector; it requires a web deployment.

The Python helper publishes availability in `$XDG_RUNTIME_DIR/power-state.json`.
The native bridge rejects unavailable/stale helpers and unsupported displays.
No network listener or additional environment variable is introduced. Screen-only
mode uses the Linux backlight interface (`brightness=0`, `bl_power=4` when
available) and captures evdev inputs to prevent invisible actions. Power and
volume events are still processed through the same file descriptors. A second
power press restores brightness and releases input capture; changing the saved
mode also wakes a dark screen. Startup and orderly shutdown recover the saved
backlight level from `display-restore.json`, so a helper restart cannot leave
the panel permanently dark. Display-only mode does not implement new push
subscriptions or automatically turn on the display for notifications.

Checks: six display/persistence Python tests, twelve hardware-button tests and
The Companion remote preference is now under **Apps → Bedienung → Ein/Aus-Taster
am Tablet**. `deviceUi.powerButtonMode` is optional (`screen-off` or `suspend`);
missing values keep local behavior. The web client reconciles the configured mode
with the native helper every 15 seconds and after settings updates, retries helper
restarts, and skips unsupported clients. A Companion preference takes precedence
over the local diagnostic selector. Sleeping/offline devices apply it on reconnect.

## Screen button and touch wake (2026-11-09)

The device app now offers a compact, text-only **Bildschirm ausschalten** button
at the top right of the home screen, beside the voice assistant when enabled.
It blanks the display without suspending the host or changing the
configured physical power-button mode. Medication observation, audio and network
connections keep running. A tap wakes the screen; the wake gesture is consumed
through release and does not activate a button behind the dark surface. Keyboard
release also wakes it. New medication alarms/questions, errors and incoming calls
request wake through the app.

On updated Balena kiosks, the trusted preload exposes `power.setScreenOff(boolean)`.
The Electron controller sends a short-lived, atomic `display-command.json` to the
existing Python listener and waits for the matching acknowledgement in
`power-state.json`. Requests are serialized, expired commands are discarded, and
consumed requests cannot replay after a helper restart. `touchWakeAvailable`
identifies helpers that support this protocol. No server API or new environment
variable is involved.

The input listener restores the saved backlight after a completed touch/mouse/key
gesture. Multi-touch waits for all contacts to release; pointer motion and volume
keys alone do not wake it. Lost input synchronization or a disconnected input
while dark releases the display rather than leaving an invisible input grab.
The previous brightness is restored; a repeated off request does not replace it
with zero. Existing helper startup/shutdown recovery remains in place.

Browsers, older kiosk versions and displays without writable Linux backlights
use a black full-screen touch surface instead. This hides the app but does not
physically power down an LCD backlight. The first tap is consumed in this path as
well. A renderer reload/unmount requests wake; the display state is not persisted
as a new startup preference.

Local verification uses synthetic backlight files, mocked input devices and a
browser fixture under `deviceapp/output/playwright/screen-power/`. Real touchscreen,
backlight and speaker behavior still require a check on the target device after
installing both the hosted device app and the updated Electron kiosk.


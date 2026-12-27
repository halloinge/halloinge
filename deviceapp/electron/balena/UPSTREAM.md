# Avatar Base integration

Source: https://github.com/smarthomeagentur/avatar-base

Source revision: `d03181faa9fcb338785595f9e08b4c08fa4eeae5` (2026-09-07).
Original project attribution: Polyxo Studios GmbH.

`start.sh` adapts `balenaStart.sh`: a single privileged, host-networked Balena
container starts udev, provides sound/camera nodes, increases shared memory,
and runs Electron directly inside X11 without a desktop. The Dockerfile uses
the same Node 24 / Debian Bookworm base and supplies its X11, audio and
NetworkManager runtime for both amd64 and ARM64.

The existing AvatarMediKi Electron main/preload replaces the upstream launcher
so the hosted OMAT page receives the same brightness, audio, battery, network,
controller and WhatsApp bridges as the desktop apps. `KIOSK_URL` selects the
remote page. No device-app frontend, Express backend or YOLO image is built.

`debug/` adapts the upstream toolbar/dashboard features and high-contrast
appearance: menu, power/reboot/reload, cache/data clearing, volume/backlight,
Wi-Fi and keyboard, output/channel tests, microphone meter/recording/gain/boost,
camera preview/snapshot/restart, kiosk URL and version/GPU information. The
standalone maintenance surface cannot reuse React components without building
the device-app bundle; it shares the existing local recovery keyboard/form.
The upstream Node-enabled renderer is replaced by an isolated, sandboxed local
WebContentsView. Native bounds shrink to the menu button or toolbar, so hidden
dashboard content does not intercept touches intended for the hosted app.
Hardware controls enumerate actual devices rather than assuming Dell card IDs.

The upstream fixed-password `testHotspot`, deletion of `deployHotspot`, USB
Wi-Fi unbind/rebind, arbitrary renderer shell commands and kernel compilation
at boot are intentionally not imported. Existing host network profiles are
preserved; offline provisioning uses the bundled local Wi-Fi page and host
NetworkManager instead. No application credentials are needed on the device.

USB/UVC cameras and ALSA/BlueZ audio use the host's installed drivers. The
upstream Dell SoundWire/IPU6 source-build repair scripts are hardware- and
kernel-specific, not a portable driver guarantee. A tablet whose balenaOS
does not expose working ALSA/V4L2 devices still needs its matching host drivers
and firmware; confirm these on the actual test device before rollout.

For the identified Dell test tablet, [AUDIO-MODULES.md](AUDIO-MODULES.md)
describes the optional persistent module bundle and dependency-order repair
verified on the device. This reuses its matching compiled audio modules and
existing firmware without importing the upstream boot-time build scripts.

[CAMERA.md](CAMERA.md) describes the separate, pinned Dell front-camera port,
its upstream sources and provisioning recipe. It builds matching modules
explicitly before deployment and includes the RGB-IR processor in the amd64
image; it does not compile or download drivers at boot.

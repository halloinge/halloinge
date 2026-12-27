# Remote screen access and Electron debugging

The Balena `next-pwa` image includes x11vnc and noVNC. They mirror the **existing
physical X11 display**, including native Electron views, the local debug menu
and recovery dialogs. They do not create a second desktop. All maintenance
listeners bind only to IPv4 loopback; they are not exposed through the device
public URL or the hosted web app. The image supports amd64 and ARM64.

## Enable on one device

Set these **device/service variables for `next-pwa`** in Balena. Avoid fleet-wide
overrides unless access is intended for every device. Applying variables
restarts the kiosk, so finish any call first.

| Variable | Default | Maintenance value |
| --- | --- | --- |
| `KIOSK_REMOTE_MODE` | `off` | `view` to watch, `control` for mouse/keyboard |
| `KIOSK_REMOTE_PASSWORD` | unset | Exactly 8 printable ASCII characters without spaces |
| `CHROMIUM_DEBUG_PORT` | unset | `9222` for renderer DevTools |
| `ELECTRON_DEBUG_PORT` | unset | `9229` for the Electron main process |

VNC authentication uses only eight bytes; the launcher rejects longer passwords
instead of silently truncating them. Generate a separate password, for example
with `openssl rand -hex 4`, and save it only in the Balena variable. Do not put it
in source, a URL, or a command argument. The VNC password is stored in a private
temporary file, removed on shutdown, and excluded from child process environments
and Electron. A Balena/SSH tunnel supplies transport encryption and account/key
authentication; the VNC password is an additional gate.

`view` is enforced by x11vnc on the device, even if the viewer enables input.
Clipboard synchronization and x11vnc remote reconfiguration are disabled in both
modes. Invalid configuration or a failed VNC/websockify process closes remote
screen access without taking down Electron. Restart `next-pwa` to retry after
correcting a failure. Debugging is independent of screen mode: renderer DevTools
can execute JavaScript even when screen sharing is `view`, so leave both debug
variables unset for a strictly read-only session.

## Connect from home

Install the Balena CLI and OpenSSH. Run `balena login` on your own computer;
no account password needs to be shared. Add your **public** SSH key under Balena
**Preferences → SSH Keys**. Keep the private key on your computer or SSH agent.
Standalone SSH with your Balena username requires balenaOS 2.44.0 or later.

The Balena TCP proxy connects to the device's network address, not its loopback
interface. Therefore tunnel the host SSH port first, then use SSH forwarding to
reach the loopback-only maintenance ports. A direct `balena device tunnel … -p
6080:6080` is insufficient for this configuration.

Terminal 1 (leave running):

```bash
balena device tunnel YOUR_DEVICE_UUID -p 22222:127.0.0.1:22223
```

Terminal 2 (replace `YOUR_BALENA_USERNAME`, available from `balena whoami`):

```bash
ssh -N -T -p 22223 \
  -o HostKeyAlias=balena-YOUR_DEVICE_UUID \
  -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -L 127.0.0.1:6080:127.0.0.1:6080 \
  -L 127.0.0.1:9222:127.0.0.1:9222 \
  -L 127.0.0.1:9229:127.0.0.1:9229 \
  YOUR_BALENA_USERNAME@127.0.0.1
```

Use your Balena username rather than `root`: on production devices, `root`
authenticates against keys in the device's `config.json`, while the Balena
username accepts the account's registered SSH keys. Verify the device host key
on first connection. Add `-i /path/to/private-key` if your SSH client does not
automatically select the registered key. No host configuration changes or router
port forwarding are needed. You may omit unused `-L` debug ports.

Open [the remote screen](http://127.0.0.1:6080/vnc.html?resize=scale), click
**Connect**, and enter the VNC password. The view fits the browser window; input
works only in `control` mode. Audio is not transmitted by VNC. A suspended or
offline device must reconnect before you can access it; the tunnel cannot wake
it from sleep. Video frame rate depends on the device and Cloudlink bandwidth.

For a native VNC client, add `-L 127.0.0.1:5900:127.0.0.1:5900` to the SSH command
and connect the viewer to `127.0.0.1:5900` using the same password.

## Electron DevTools

With the corresponding variables enabled and tunnels running, open
`chrome://inspect/#devices` in Chrome on your computer. Under **Configure**, add
`127.0.0.1:9222` and/or `127.0.0.1:9229`, then select **inspect** for the desired
target. Renderer targets include the device app and loaded native web views.
The separate main-process inspector covers native IPC and Electron lifecycle
code. It starts without waiting for a debugger, so it does not pause boot.

Use `/json/list` on either forwarded debug port to check target discovery.
Choose different unreserved ports in the range 1024–65535 if necessary and
adjust the SSH mappings. Ports 3007 (health), 5900 (VNC), 6080 (noVNC), and a
duplicate debug port are rejected. Debug flags are Electron-only configuration;
they must not be added to the hosted server's browser runtime allowlist.

## Disconnect and disable

Close the viewer and stop SSH and the Balena tunnel with Ctrl+C. Then set
`KIOSK_REMOTE_MODE=off` and remove `KIOSK_REMOTE_PASSWORD`, `CHROMIUM_DEBUG_PORT`
and `ELECTRON_DEBUG_PORT` from the device/service variables. Inspect inherited
fleet variables too: removing a device override restores the fleet value.
Wait for the resulting kiosk restart. Closing the local tunnel alone does not
disable the services on the device.

## Device acceptance check

- With defaults, `ss -ltnp` shows no listeners on 5900, 6080, 9222 or 9229.
- With maintenance enabled, all four listeners bind to `127.0.0.1` only.
- Wrong VNC password is rejected; the right password shows the physical screen.
- In `view`, attempted mouse/keyboard input has no effect. In `control`, navigate
  a harmless menu and confirm the physical display follows it.
- Inspect the device app renderer and the main process from Chrome; confirm
  `/healthz` on port 3007 stays responsive while the debuggers are unattached.
- Stop/restart `next-pwa` and verify no orphan listeners survive; disable access
  and confirm all maintenance ports close.

Local regression tests: `npm test --prefix deviceapp/electron`. Hardware and
Balena tunnel acceptance still require an online device and authenticated access.

The container integration test uses Xvfb with a real Electron window, both debug
targets, VNC authentication and framebuffer data, mouse/keyboard input, and the
noVNC HTTP/WebSocket bridge. Run from the repository root on a development
machine (not the live device). Xvfb is installed only in the disposable container:

```bash
docker build -t avatarmediki-kiosk:remote-access deviceapp/electron
docker run --rm --init --entrypoint bash \
  -v "$PWD/deviceapp/electron/balena/remote-access.test.py:/tmp/remote-access.test.py:ro" \
  avatarmediki-kiosk:remote-access -lc \
  'apt-get update && apt-get install -y --no-install-recommends xvfb && python3 /tmp/remote-access.test.py'
```

References: [Balena SSH access](https://docs.balena.io/learn/manage/ssh-access),
[x11vnc](https://github.com/LibVNC/x11vnc), [noVNC](https://github.com/novnc/noVNC),
[Electron debugging](https://www.electronjs.org/docs/latest/tutorial/debugging-main-process/).

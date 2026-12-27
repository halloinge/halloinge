"""Container integration test: requires Xvfb and openssl, no physical device.

Mount into the built kiosk image and run with python3. Never run on a live kiosk:
this test owns display :99 and maintenance ports 5900/6080/9222/9229.
"""
import json
import os
from pathlib import Path
import socket
import struct
import subprocess
import tempfile
import time
from urllib.request import urlopen


def wait_for(check, timeout=15):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            result = check()
            if result:
                return result
        except (OSError, ValueError):
            pass
        time.sleep(0.1)
    raise AssertionError("Timed out waiting for service state")


def targets(port):
    with urlopen(f"http://127.0.0.1:{port}/json/list", timeout=1) as response:
        return json.load(response)


def title():
    return next((target["title"] for target in targets(9222) if target["type"] == "page"), "")


def read(sock, length):
    data = b""
    while len(data) < length:
        chunk = sock.recv(length - len(data))
        assert chunk, "Unexpected end of VNC connection"
        data += chunk
    return data


def vnc(password):
    sock = socket.create_connection(("127.0.0.1", 5900), timeout=3)
    try:
        assert read(sock, 12).startswith(b"RFB ")
        sock.sendall(b"RFB 003.008\n")
        security_types = read(sock, read(sock, 1)[0])
        assert security_types == b"\x02", security_types  # Password required; no None auth.
        sock.sendall(b"\x02")
        challenge = read(sock, 16)
        key = bytes(int(f"{byte:08b}"[::-1], 2) for byte in password.encode())
        response = subprocess.run(
            ["openssl", "enc", "-des-ecb", "-provider", "legacy", "-K", key.hex(), "-nopad"],
            input=challenge, capture_output=True, check=True,
        ).stdout
        sock.sendall(response)
        status = struct.unpack("!I", read(sock, 4))[0]
        if status:
            sock.close()
            return None
        sock.sendall(b"\x01")
        initial = read(sock, 24)
        width, height = struct.unpack("!HH", initial[:4])
        read(sock, struct.unpack("!I", initial[20:24])[0])
        assert (width, height) == (800, 600)
        return sock
    except BaseException:
        sock.close()
        raise


def listener_check(expected):
    output = subprocess.check_output(["ss", "-ltnH"], text=True)
    found = set()
    for line in output.splitlines():
        address = line.split()[3]
        if address.rsplit(":", 1)[-1] in {"5900", "6080", "9222", "9229"}:
            assert address.startswith("127.0.0.1:"), address
            found.add(int(address.rsplit(":", 1)[-1]))
    return found == expected


def stop(process):
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()
        raise AssertionError("Service did not stop cleanly")


def main():
    with tempfile.TemporaryDirectory() as directory:
        env = {**os.environ, "DISPLAY": ":99", "BALENA_KIOSK": "1", "XDG_RUNTIME_DIR": directory,
               "CHROMIUM_DEBUG_PORT": "9222", "ELECTRON_DEBUG_PORT": "9229"}
        processes = []
        with open(Path(directory) / "services.log", "w+") as log:
            def launch(args, launch_env):
                process = subprocess.Popen(args, env=launch_env, stdout=log, stderr=log)
                processes.append(process)
                return process

            try:
                assert listener_check(set()), "Maintenance ports already in use"
                xvfb = launch(["Xvfb", ":99", "-screen", "0", "800x600x24", "-nolisten", "tcp"], env)
                wait_for(lambda: Path("/tmp/.X11-unix/X99").exists())
                fixture = Path(directory) / "fixture.cjs"
                fixture.write_text("""
const { app, BrowserWindow } = require('electron');
require('/app/remoteDebug.cjs').configureRemoteDebugging(app);
app.whenReady().then(() => {
  const window = new BrowserWindow({width: 800, height: 600, frame: false});
  window.loadURL('data:text/html,' + encodeURIComponent(`<title>Ready</title>
    <body style="margin:0;background:#30a060"><button style="width:300px;height:300px"
    onclick="document.title='Clicked'">Remote test</button>
    <script>document.addEventListener('keydown', () => document.title='Key');</script>`));
  window.focus();
});
""")
                electron = launch(["/opt/electron/electron", "--no-sandbox", "--disable-gpu", str(fixture)], env)
                wait_for(lambda: title() == "Ready")
                wait_for(lambda: targets(9229))
                assert listener_check({9222, 9229}), "Debug listener exposed beyond loopback"
                disabled = launch(["node", "/app/remoteDesktop.cjs"], {**env, "KIOSK_REMOTE_MODE": "off"})
                assert disabled.wait(timeout=5) == 0
                assert listener_check({9222, 9229})
                for mode in ("view", "control"):
                    remote = launch(["node", "/app/remoteDesktop.cjs"], {
                        **env, "KIOSK_REMOTE_MODE": mode, "KIOSK_REMOTE_PASSWORD": "test1234",
                    })
                    wait_for(lambda: listener_check({5900, 6080, 9222, 9229}))
                    with urlopen("http://127.0.0.1:6080/vnc.html", timeout=3) as response:
                        assert b"noVNC" in response.read()
                    subprocess.run(["node", "-e", """
const socket = new WebSocket('ws://127.0.0.1:6080/websockify');
socket.binaryType = 'arraybuffer';
socket.addEventListener('message', ({data}) => {
  process.exit(Buffer.from(data).toString().startsWith('RFB ') ? 0 : 1);
});
socket.addEventListener('error', () => process.exit(1));
setTimeout(() => process.exit(1), 3000);
"""], check=True, timeout=5)
                    assert vnc("wrong123") is None, "Wrong password accepted"
                    with vnc("test1234") as client:
                        # Ask for raw pixel data and verify an actual framebuffer arrives.
                        client.sendall(struct.pack("!BBHi", 2, 0, 1, 0))
                        client.sendall(struct.pack("!BBHHHH", 3, 0, 0, 0, 800, 600))
                        assert read(client, 1) == b"\x00"
                        _, count = struct.unpack("!BH", read(client, 3))
                        assert count > 0
                        pixels = b""
                        for _ in range(count):
                            _, _, width, height, encoding = struct.unpack("!HHHHi", read(client, 12))
                            assert encoding == 0
                            pixels += read(client, width * height * 4)
                        assert len(set(pixels)) > 3, "Framebuffer appears blank"
                        client.sendall(struct.pack("!BBHH", 5, 1, 100, 100))
                        client.sendall(struct.pack("!BBHH", 5, 0, 100, 100))
                        if mode == "control":
                            wait_for(lambda: title() == "Clicked")
                        else:
                            time.sleep(0.4)
                            assert title() == "Ready", "View-only mouse input was accepted"
                        client.sendall(struct.pack("!BBHI", 4, 1, 0, ord("x")))
                        client.sendall(struct.pack("!BBHI", 4, 0, 0, ord("x")))
                        if mode == "control":
                            wait_for(lambda: title() == "Key")
                        else:
                            time.sleep(0.4)
                            assert title() == "Ready", "View-only keyboard input was accepted"
                        # Terminate while a viewer is connected, not only when idle.
                        stop(remote)
                    wait_for(lambda: listener_check({9222, 9229}))
                    assert not list(Path(directory).glob("omat-vnc-*")), "Password file survived shutdown"
                    print(f"PASS {mode}: password, framebuffer, mouse/keyboard policy, loopback and cleanup", flush=True)
                stop(electron)
                stop(xvfb)
                assert listener_check(set())
                print("PASS: both Electron debug targets and all maintenance ports close on exit", flush=True)
            except BaseException:
                log.flush()
                log.seek(0)
                print(log.read())
                raise
            finally:
                for process in reversed(processes):
                    if process.poll() is None:
                        stop(process)


if __name__ == "__main__":
    main()

# Local Wi-Fi setup

The recovery page and device menu share the local `recovery/` UI and native
NetworkManager controller. They work without the hosted application or remote
fonts. The flow is network list → credentials, with manual SSID entry and
advanced security/hidden-network settings. Network and internet status refresh
independently of the entered credentials. Opening OMAT reports the actual page
load result.

## Transfer from an Android phone

In the offline Balena recovery screen, choose **Vom Handy**. Scan the code
using an Android phone with a browser that supports
[Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth).
The phone needs internet access to open `/wifi-transfer.html` at the HTTPS
origin of `KIOSK_URL`. Deploy the device web build with this page before
updating the Pi. Check the hostname before entering any credentials. Use the
local form for enterprise networks or if the phone cannot use Bluetooth.

1. Enter a test SSID and password on the phone and select WPA/WPA2 or WPA3.
2. Select the Bluetooth name shown on the kiosk. Verify the received SSID
   on the kiosk. **Verbinden** hands the credentials to NetworkManager.
3. Test cancel, a two-minute timeout, a wrong password and a second transfer.
   Check that the advertisement disappears, no new profile is applied before
   confirmation, and the manual setup still works. Avoid recording the QR
   code or phone screen.

The Balena image includes [qrencode](https://manpages.debian.org/bookworm/qrencode/qrencode.1.en.html),
Python D-Bus and GLib. The host needs a powered BlueZ adapter with a
[GATT manager](https://bluez.readthedocs.io/en/latest/gatt-api/) and support for
[peripheral advertising](https://bluez.readthedocs.io/en/latest/advertising-api/).
Only the trusted local recovery document may start or confirm a transfer.
The temporary peripheral exposes one write-only characteristic. The phone
encrypts the credentials using AES-256-GCM and a fresh IV. A one-use key
is conveyed in the QR URL fragment. Treat it as sensitive, including in
scanner history. The phone removes the fragment from the address bar.
The helper receives only encrypted packets. Electron validates the payload
and returns only the SSID to the recovery page. Closing the page, navigating
away, confirming or timing out invalidates the session.

Run `node --test nativeWifiTransfer.test.cjs` from `deviceapp/electron`
with Python 3 installed. The tests cover the browser encoder, Python framing,
native validation and confirmation with a simulated adapter. Real BlueZ
registration and the actual Wi-Fi association require a hardware test.

## Scanning

Scanning enables Wi-Fi and switches an active AP-mode profile to station use:
the AP profile is retained, its autoconnect is disabled, and it is deactivated.
This prevents legacy provisioning hotspots from occupying the radio and hiding
nearby access points. Existing station profiles and Ethernet are preserved.
Concurrent scans from recovery and the menu are coalesced.

Supported input paths: WPA/WPA2, WPA3 Personal, open Wi-Fi, OWE, WEP and
PEAP/MSCHAPv2 username/password. Other enterprise EAP methods and certificate
provisioning still require administration. Hidden/security-specific connections
use a candidate UUID; failed candidates are deleted without deleting saved
profiles. SSIDs/passwords are passed as process arguments, never shell commands;
raw command errors and credentials are not returned to the renderer.

## QR scanner and completion page, 2026-09-08

Both local views now offer **QR-Code scannen**. The bundled MIT-licensed
[jsQR](https://github.com/cozmo/jsQR) decoder reads camera frames offline. The
[WIFI payload convention](https://github.com/zxing/zxing/wiki/Barcode-Contents)
is parsed with escaped field delimiters, hidden SSIDs and supported security
settings. Non-Wi-Fi codes never navigate anywhere. Decoded credentials populate
the existing review form; joining still uses its **Verbinden** action.

Camera access requests video only. Camera selection supports the available
USB/front/rear devices; streams stop on scan success, cancel, camera changes,
hiding/leaving the view and navigation. The recovery page receives a narrowly
scoped camera permission for its bundled file, without granting arbitrary local
pages or microphones access.

After native connection success, a separate **WLAN verbunden** page displays
a large **OMAT öffnen** button. The completion page omits the SSID and
redundant tap instructions; loading and error messages appear only when needed.
Failed OMAT loading preserves this page and offers another attempt. Automatic recovery navigation pauses
while entering credentials/scanning and on the completion page, so it cannot
replace these views when the network becomes available. The explicit opening
button remains functional while automatic retries are held.

Validation: 107 Electron tests pass, including actual QR image decoding,
escaped credentials, rejecting unsupported payloads, camera release (including
late camera permission completion) and pausing an in-flight automatic retry.
A browser test fed a generated QR video into the real decoder and verified the
full scan → credentials → simulated successful connection → completion path,
including hidden SSID, cleared password, stopped stream and opening failure.
The success screenshot uses the synthetic `OMAT-QR-Test` network.

## Captive portals and eduroam, 2026-09-08

After connecting, the local flow asks NetworkManager to check connectivity. If
its check is unavailable/inconclusive, a bounded HTTP 204 probe detects common
portal redirects. **Im Netzwerk anmelden** opens a separate, temporary browser
session with persistent local back/reload/check controls and a large symbol
keyboard. The remote page has no preload, Node access, device IPC, permissions,
downloads or external protocol handlers. HTTP(S) redirects stay in this view;
TLS certificate errors are not bypassed. Closing it clears its browser storage.
The explicit connectivity check returns to **WLAN verbunden** with **OMAT öffnen**
when internet access is confirmed. An OMAT reachability failure also offers
manual portal access, since connectivity probes are not conclusive on every
network.

The enterprise wizard supports PEAP (MSCHAPv2/GTC), TTLS
(PAP/MSCHAPv2/CHAP/MSCHAP), and TLS with a personal PKCS#12 bundle (.p12/.pfx).
It accepts a full institutional identity, optional anonymous identity, mandatory
server domain suffix, and either system CAs or an uploaded PEM/DER CA certificate.
There is no option to disable server certificate verification. These settings
come from the user's **home institution**, even when roaming elsewhere; there
is no universal eduroam password/profile. See the
[NetworkManager 802.1X reference](https://networkmanager.pages.freedesktop.org/NetworkManager/NetworkManager/settings-802-1x.html).

Certificate data is sent to the host NetworkManager as D-Bus blobs via the
bundled Python helper, avoiding container-only file paths. Private-key passwords
travel over stdin, never command arguments. CA-only updates preserve stored
passwords. Candidate profiles have autoconnect disabled until activation succeeds;
failure deletes only that candidate. Balena already supplies python3-dbus.
The portal uses an isolated
[Electron WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view)
with local controls in a separate view.

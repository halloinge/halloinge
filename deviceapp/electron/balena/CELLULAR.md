# Automatic SIM fallback

The Balena kiosk starts `cellular.py` in the background. It uses the existing
host ModemManager and NetworkManager over D-Bus. No extra network daemon or
WebSocket port is started. This applies to the Balena image on amd64 and ARM64;
the hosted web app and desktop installers do not configure cellular networking.

Every 30 seconds it detects modems, including delayed/hotplug devices. If the
selected SIM slot is empty and exactly one other slot is populated, it switches
to that slot once per modem per process. It preserves a valid selected SIM and
never guesses PINs/PUKs. SIM PIN2 does not prevent normal packet data.

For an identified SIM without a compatible saved GSM profile it creates a
persistent, SIM-bound profile with autoconnect and unlimited NetworkManager
reconnect attempts. Existing compatible profiles retain their APN, secrets and
autoconnect choice. New profiles are marked metered. NetworkManager stores them
on the host, so they survive container/image updates and normal reboots.

PENNY MOBIL (SIM operator name plus 26201) uses the verified `internet.t-mobile`
settings. Other carriers use the bundled Debian mobile-broadband-provider-info
database when it offers an unambiguous internet profile; ambiguous/unknown plans
use NetworkManager's `gsm.auto-config` and its host provider database. A SIM slot
alone is insufficient: the host needs a supported modem, drivers/firmware, an
activated data plan and an unlocked SIM. Private APNs or unrecognized carrier
plans need an administrator-provisioned NetworkManager GSM profile. Carrier
settings cannot be discovered universally. No PIN is read from browser settings.

Station Wi-Fi profiles use route metric 600, GSM profiles 700, for both IPv4 and
IPv6. Active connections are reapplied without disconnecting Wi-Fi. When Wi-Fi has
an IPv4 default route but no IPv6 default route, the worker temporarily
suppresses the active cellular IPv6 default route. This prevents dual-stack
websites preferring LTE over IPv4-only Wi-Fi. It reconciles this runtime policy
every 30 seconds and preserves any administrator-set IPv6 never-default flag.
When Wi-Fi is lost, it reconnects cellular once to recover the modem-provided
IPv6 gateway, which some drivers cannot restore through route reapplication. Ethernet,
VPNs and hotspots are left alone. This gives automatic failover when the Wi-Fi
connection disappears, and failback when Wi-Fi reconnects. Cellular stays
registered/connected in standby and can consume background data; “metered” is
an advisory flag, not a hard data cap. Existing sockets may need to reconnect
when the route changes. Wi-Fi that remains associated but has lost upstream
internet requires NetworkManager connectivity checking; these route metrics
alone do not detect a broken ISP or bypass a captive portal.

`CELLULAR_FALLBACK=1` is enabled in the Balena Dockerfile and Compose service.
Set the device/service variable to `0` to stop automatic management after the
container restarts. This does not remove saved profiles or disconnect the modem.
To disable a saved cellular profile, set its `connection.autoconnect` to `no`
and deactivate it through host NetworkManager. To remove an automatically made
profile, identify its `omat-cellular-` name in `nmcli connection show` first.
Manually saved profiles can also have their route metrics restored by an admin.

Validation: `python3 deviceapp/electron/balena/cellular.test.py`.
References: [NetworkManager GSM settings](https://networkmanager.dev/docs/api/latest/settings-gsm.html),
[balena networking](https://docs.balena.io/reference/os/network),
[ModemManager SIM slots](https://github.com/linux-mobile-broadband/ModemManager/blob/main/introspection/org.freedesktop.ModemManager1.Modem.xml).

For a fresh device with no Wi-Fi/Ethernet bootstrap, preload this kiosk release
into the balenaOS image before first boot. A bare balenaOS image cannot download
the helper over a cellular connection it has not yet configured. Existing
devices need the new kiosk release once; no hosted web-app update is required.

### Remote connection policy

Companion diagnostics list nearby WLANs and offer `wifi-preferred` (default),
`wifi-only`, and `sim-only`. Exclusive modes disable the other radio; Ethernet is
unaffected. WLAN-only requires acknowledgement of the loss-of-remote-access warning.
The policy persists in `/data/network-policy.json` across restarts and updates.
The cellular worker respects it.

`network_policy.py` enables the replacement radio before disabling the old one,
restores the appropriate IPv6 routes and checks HTTPS bound to the selected
interface. Switching can briefly interrupt the connection. Failed checks
restore the previous radios and mode. A persistent journal lets the worker recover
an interrupted switch after the helper exits or the container restarts. A shared
file lock prevents races with cellular provisioning. Remote WLAN scanning and
connection are blocked in SIM-only mode until another mode is selected. Saved
Wi-Fi credentials and SIM profiles are preserved.

## Read-only SIM and slot diagnostics

`mobile-hardware.py` queries the host ModemManager over the existing system D-Bus
and reads optional DMI manufacturer/product/Service Tag fields. It is included
in the Balena context and as an unpacked helper in desktop packages. Linux
desktops additionally need Python 3, python3-dbus, ModemManager and permission to
read the system bus. macOS, Windows, Android and old kiosk versions leave this
optional inventory unavailable; this must never be displayed as “no SIM slot”.

The Electron diagnostics include `network.mobileHardware` in the existing live
state, normalized in the device app and companion app. The normal polling cycle
is about 30 seconds. The helper has a 12-second process timeout; command/DBus
failures become an explicit unavailable result. No PIN submission, slot switch,
radio change or network scan is performed by this inventory. Existing cellular
provisioning and interface-bound internet probes continue independently.

The companion's **Status & Wartung** and **Internet & Verbindungen** sections
show the model, Service Tag, software WWAN enablement, each detected modem,
drivers, registration/lock state and each reported SIM slot. A selector supports
multiple AvatarMediKi devices assigned to one patient. Offline data and snapshots
older than 90 seconds are marked as previous observations.

A removable physical SIM reader is confirmed only for a reported SIM with
`SimType=PHYSICAL`, `Removability=REMOVABLE` and a successfully read ICCID.
The ICCID itself is not transmitted, nor are IMSI, EID, IMEI, PIN or credentials.
Absent type/removability information on older firmware remains unknown. Empty
`SimSlots` means enumeration unavailable, not zero physical slots. An empty slot
entry means no SIM reported, not missing chassis hardware. USB modems can also
appear; the inventory does not claim a modem is internally installed.

Dell's original configuration lookup is a manual external link plus the device
Service Tag, not an automatic API verification. It describes the shipping
configuration and cannot confirm later refurbishments. Physical inspection and
insertion of a known SIM remain manual checks. No generic Dell model-name or
DW5821e-only rule certifies the tablet's chassis slot. The existing internet test
is connection-level evidence, not a separate pass/fail for every SIM slot.

References: [ModemManager SIM properties](https://github.com/linux-mobile-broadband/ModemManager/blob/main/introspection/org.freedesktop.ModemManager1.Sim.xml)
(`SimType`/`Removability` since 1.20),
[Dell 7320 Detachable specifications](https://www.delltechnologies.com/asset/en-us/products/laptops-and-2-in-1s/technical-support/latitude-7320-detachable-spec-sheet.pdf).

Validation: `python3 deviceapp/electron/balena/mobile-hardware.test.py`, native
Electron diagnostics tests, device-app diagnostics tests, and companion unit
checks in `mobileHardware.test.tsx` and `deviceDiagnosticsSelection.test.tsx`.
New helper hardware acceptance on a real Dell remains required: physical SIM,
eSIM (if supported), no SIM, PIN lock, disabled WWAN and unavailable ModemManager.

## SMS inbox and offline Wi-Fi recovery

The local Wi-Fi recovery screen can scan and connect even after the Companion
selected `sim-only`. Only IPC from the bundled recovery page gets this override;
ordinary remote scans still respect the policy. Recovery persistently switches
to `wifi-preferred` before enabling Wi-Fi, so the cellular worker cannot undo it.
The screen explains the change. Both radios remain available after recovery.

`nativeSms.cjs` polls `sms.py` every 15 seconds from the Electron main process,
independent of internet access or a loaded hosted page. The helper reads the
host ModemManager Messaging/Sms interfaces and accepts only completely received
text messages (`MM_SMS_STATE_RECEIVED`). It never sends SMS, deletes modem
messages, unlocks SIMs or changes radios. See the
[ModemManager SMS interface](https://www.freedesktop.org/software/ModemManager/api/latest/gdbus-org.freedesktop.ModemManager1.Sms.html).
New reception requires an SMS-capable modem, an unlocked SIM registered with a
mobile network, and enabled WWAN; `wifi-only` intentionally disables reception.
Mobile data activation and internet access are not prerequisites for reading SMS.

The newest 100 messages are kept in `sms-inbox.json` in Electron's persistent
user-data directory (file mode 0600, atomic replacement). Read failures retain
the archive. Stable content hashes avoid duplicate messages after modem restarts;
modem identifiers are not exported. Modem storage is not cleared automatically;
its capacity remains hardware-dependent. Extremely long messages are limited to
8192 characters and explicitly marked as shortened.

The recovery screen exposes **SMS ansehen**, one message per page, with sender,
received time, and plain text. It suspends automatic navigation while the inbox
is open, so an activation code stays visible. Long SMS may scroll to preserve
their readable font size and complete activation instructions. No SMS links are
automatically opened. Existing native HTML controls are used because this page
must work without React or the hosted device app.

The authenticated, patient-scoped Companion synchronization carries the newest
messages in `network.sms`, refreshed with device diagnostics. Each update is
limited to 20 messages / 24 KB to respect the existing WebSocket envelope. The
Companion's **Internet & Verbindungen → SMS der SIM-Karte** shows these messages
and explicitly labels an offline/stale view; further history is local to the
device. A newly opened Companion cannot fetch an offline device's inbox. Once
connected again, the local archive is automatically included in synchronization.
SMS content is private device data, not a log entry or public runtime setting.

Local checks: native SMS/Wi-Fi/preload/diagnostics tests, `sms.test.py`,
`network_policy.test.py`, device diagnostics tests, Companion `smsInbox.test.tsx`,
and both application builds. Real-device acceptance still requires receiving a
carrier activation SMS with mobile data inactive, a multipart SMS, an offline
reboot, and reconnection/synchronization to the correct patient's Companion.

## SIM connection details in Companion diagnostics

Both **Status & Wartung** and **Internet & Verbindungen** keep the SIM details
visible: SIM provider, currently registered network/operator code, own phone
numbers, radio technology, signal quality, registration/roaming and the separate
cellular internet check. `mobile-hardware.py` reads `OwnNumbers`, `SignalQuality`,
`AccessTechnologies` and the Modem3gpp operator properties without changing radio
state. Only the currently selected SIM receives the modem's phone-number
attribution. Missing numbers are explicitly unknown; modem-provided numbers may
be absent or stale after number portability. ICCID, IMSI, EID and IMEI remain
excluded. The bounded `connection` contract is mirrored in both applications.

Internet confirmation requires a fresh hardware observation, enabled WWAN, a
connected modem and a successful recent interface-bound cellular check. Offline,
stale, unchecked and failed checks have distinct wording. The existing aggregate
cellular check is only attributed to a SIM when exactly one modem is reported;
multiple modems are explicitly labelled as not individually verified. Registration
or a working Wi-Fi connection alone never confirms internet access over the SIM.

On 2026-11-16 the updated read-only helper was run in memory on the Dell SIM
hardware (no deployment). It returned the PENNY MOBIL network, a phone number,
LTE/4G and a recent 54% signal. The interface-bound internet test returned true.
The actual SMS reception test also succeeded;
carrier activation with mobile data inactive still needs a separate acceptance
test.

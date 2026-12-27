OMAT Windows Kiosk Launcher with Device Helper
==============================================

Target: https://omat.wirewire.de/
Version: 4.0.0

Requirements
------------

- Windows 10 or Windows 11
- Google Chrome installed
- Windows camera access enabled for desktop applications
- Windows WLAN AutoConfig service enabled
- On recent Windows 11 versions: Location access enabled so Windows can list
  nearby WLAN networks

Start
-----

Extract the complete ZIP file, then double-click Start-OMAT-Kiosk.cmd.

The launcher:

- starts OMAT-Wifi-Helper.ps1 as a hidden, current-user device-helper process;
- opens OMAT in full-screen Chrome kiosk mode;
- uses a separate Chrome profile under LocalAppData;
- grants only https://omat.wirewire.de camera, microphone, screen-sharing, and
  local-loopback access through current-user Chrome policies;
- enables Chrome remote debugging on 127.0.0.1:9222 only.

The device helper listens only on 127.0.0.1:17837. It accepts browser requests
only from https://omat.wirewire.de. It uses Windows netsh/WLAN APIs to scan and
connect and native Windows WMI to read and change the integrated display's
brightness. WLAN passwords are never written to its log. The helper supports
open, WEP, WPA/WPA2/WPA3 Personal, and PEAP/MSCHAPv2 Enterprise networks.

Brightness control works for integrated laptop and all-in-one displays exposed
by Windows WMI. Some external monitors are not exposed by Windows and require
manufacturer software or DDC/CI tooling; OMAT reports this clearly instead of
simulating brightness in the browser.

Press Alt+F4 to close kiosk Chrome. The small device helper can remain active for
the current Windows session. Double-click Stop-OMAT-Wifi-Helper.cmd to stop it.

Wi-Fi troubleshooting
---------------------

If the WLAN page says that the local helper is unavailable:

1. Close Chrome.
2. Extract the complete ZIP again; do not run only the CMD file from the ZIP.
3. Double-click Start-OMAT-Kiosk.cmd.
4. Check this diagnostic log:

   %LOCALAPPDATA%\AvatarMediKi\OMAT-Wifi-Helper.log

Windows 11 may hide nearby network names when Location access is disabled. Open
Settings > Privacy & security > Location and enable Location services.

Enterprise WLAN uses PEAP with MSCHAPv2, matching the OMAT form. Windows may
show its own certificate confirmation if it cannot validate the RADIUS server.
The helper does not yet accept a custom RADIUS CA or server name from the web
form. Networks requiring certificates, EAP-TLS, TTLS, or a different inner
authentication method must be provisioned in Windows by an administrator.

Camera access
-------------

Chrome cannot override Windows' operating-system camera privacy switch. If the
camera is unavailable, open Settings > Privacy & security > Camera and enable
both Camera access and Let desktop apps access your camera.

Chrome policies
---------------

The launcher writes origin-scoped policy entries below:

  HKEY_CURRENT_USER\Software\Policies\Google\Chrome

Chrome may consequently display Managed by your organization. Inspect the
effective settings at chrome://policy. Double-click Remove-OMAT-Policies.cmd to
remove only the OMAT entries. It does not delete the separate kiosk profile.

Security notes
--------------

Port 17837 and Chrome's remote-debugging port 9222 are bound to localhost. Do
not make them reachable from a LAN or the internet. The automatic camera and
tab-selection switches are intended for dedicated kiosk or test profiles. Do
not use this profile for normal web browsing or personal accounts.

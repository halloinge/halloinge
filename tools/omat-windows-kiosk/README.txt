OMAT Windows Kiosk Launcher
===========================

Target: https://omat.wirewire.de/
Version: 2.0.0

Requirements
------------

- Windows 10 or Windows 11
- Google Chrome installed
- Windows camera access enabled for desktop applications

Start
-----

Double-click Start-OMAT-Kiosk.cmd.

The launcher:

- opens OMAT in full-screen Chrome kiosk mode;
- uses a separate Chrome profile under LocalAppData;
- grants only https://omat.wirewire.de camera and microphone access through
  current-user Chrome policies;
- allows that origin to request same-origin tab sharing without a local user
  gesture;
- automatically chooses the AvatarMediKi tab in Chrome's sharing picker;
- enables Chrome remote debugging on 127.0.0.1:9222 only.

The launcher is self-contained and does not use PowerShell. It does not need
administrator rights.

Press Alt+F4 to close kiosk Chrome.

Camera access
-------------

Chrome cannot override Windows' operating-system camera privacy switch. If the
camera is unavailable, open:

  Settings > Privacy & security > Camera

Enable both "Camera access" and "Let desktop apps access your camera".

Chrome policies
---------------

The launcher writes origin-scoped policy entries below:

  HKEY_CURRENT_USER\Software\Policies\Google\Chrome

Chrome may consequently display "Managed by your organization". Inspect the
effective settings at chrome://policy.

Double-click Remove-OMAT-Policies.cmd to remove only the entries for
https://omat.wirewire.de. It does not delete the separate kiosk profile.

Troubleshooting
---------------

If Chrome cannot be found or does not remain running, the launcher opens this
diagnostic log automatically:

  %TEMP%\OMAT-Kiosk-Launcher.log

The log contains the detected Chrome path and launcher result, but no passwords
or browser data.

Remote control
--------------

Port 9222 is bound to localhost. Do not make it directly reachable from a LAN
or the internet. If an administrator needs Chrome DevTools Protocol access,
use an authenticated tunnel to 127.0.0.1:9222.

AvatarMediKi's call remote-control feature controls only the shared browser
tab. This launcher does not grant arbitrary Windows desktop control.

Security note
-------------

The automatic camera and tab-selection switches are intended for dedicated
kiosk or test profiles. Do not use this profile for normal web browsing or
logged-in personal accounts.

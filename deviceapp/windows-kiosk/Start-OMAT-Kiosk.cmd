@echo off
setlocal EnableExtensions DisableDelayedExpansion

set "TOOL_VERSION=4.0.0"
set "APP_ORIGIN=https://omat.wirewire.de"
set "APP_URL=https://omat.wirewire.de/"
set "PROFILE_DIRECTORY=%LOCALAPPDATA%\AvatarMediKi\OMAT-Kiosk-Chrome-v2"
set "POLICY_ROOT=HKCU\Software\Policies\Google\Chrome"
set "LOG_FILE=%TEMP%\OMAT-Kiosk-Launcher.log"
set "WIFI_HELPER=%~dp0OMAT-Wifi-Helper.ps1"
set "CHROME="
set "POLICY_WARNING="

>"%LOG_FILE%" echo OMAT Windows Kiosk Launcher %TOOL_VERSION%
>>"%LOG_FILE%" echo Started: %DATE% %TIME%
>>"%LOG_FILE%" echo Target: %APP_URL%

if not exist "%WIFI_HELPER%" goto :WifiHelperNotFound

if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
)
if not defined CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
  set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
)
if not defined CHROME if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (
  set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
)
if not defined CHROME if exist "%ProgramFiles%\Google\Chrome Beta\Application\chrome.exe" (
  set "CHROME=%ProgramFiles%\Google\Chrome Beta\Application\chrome.exe"
)
if not defined CHROME if exist "%LOCALAPPDATA%\Google\Chrome SxS\Application\chrome.exe" (
  set "CHROME=%LOCALAPPDATA%\Google\Chrome SxS\Application\chrome.exe"
)
if not defined CHROME (
  for /f "delims=" %%I in ('where chrome.exe 2^>nul') do if not defined CHROME set "CHROME=%%I"
)
if not defined CHROME (
  for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul ^| findstr /i "REG_SZ"') do if not defined CHROME set "CHROME=%%B"
)
if defined CHROME set "CHROME=%CHROME:"=%"

if not defined CHROME goto :ChromeNotFound
if not exist "%CHROME%" goto :ChromeNotFound

>>"%LOG_FILE%" echo Chrome: %CHROME%
>>"%LOG_FILE%" echo Profile: %PROFILE_DIRECTORY%

call :AddPolicy VideoCaptureAllowedUrls || set "POLICY_WARNING=1"
call :AddPolicy AudioCaptureAllowedUrls || set "POLICY_WARNING=1"
call :AddPolicy SameOriginTabCaptureAllowedByOrigins || set "POLICY_WARNING=1"
call :AddPolicy ScreenCaptureWithoutGestureAllowedForOrigins || set "POLICY_WARNING=1"
call :AddPolicy AutomaticFullscreenAllowedForUrls || set "POLICY_WARNING=1"
call :AddPolicy LocalNetworkAccessAllowedForUrls || set "POLICY_WARNING=1"
call :AddPolicy LoopbackNetworkAccessAllowedForUrls || set "POLICY_WARNING=1"
call :AddPolicy LoopbackNetworkAllowedForUrls || set "POLICY_WARNING=1"

if defined POLICY_WARNING (
  >>"%LOG_FILE%" echo Warning: One or more Chrome policies could not be written.
)

echo Starting the local OMAT device helper for Wi-Fi and brightness...
start "OMAT Device Helper" /min powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "%WIFI_HELPER%" -AllowedOrigin "%APP_ORIGIN%"
timeout /t 1 /nobreak >nul

echo Starting OMAT in Google Chrome kiosk mode...
start "" "%CHROME%" ^
  "--user-data-dir=%PROFILE_DIRECTORY%" ^
  --kiosk ^
  --new-window ^
  --no-first-run ^
  --no-default-browser-check ^
  --disable-session-crashed-bubble ^
  --disable-background-mode ^
  --autoplay-policy=no-user-gesture-required ^
  --auto-accept-camera-and-microphone-capture ^
  "--auto-select-tab-capture-source-by-title=AvatarMediKi" ^
  --remote-debugging-address=127.0.0.1 ^
  --remote-debugging-port=9222 ^
  "%APP_URL%"

if errorlevel 1 goto :ChromeStartFailed

>>"%LOG_FILE%" echo Chrome launch command returned successfully.
timeout /t 3 /nobreak >nul
tasklist /fi "imagename eq chrome.exe" /nh 2>nul | findstr /i "chrome.exe" >nul
if errorlevel 1 goto :ChromeStartFailed

>>"%LOG_FILE%" echo Chrome process detected.
exit /b 0

:AddPolicy
set "POLICY_KEY=%POLICY_ROOT%\%~1"
reg add "%POLICY_KEY%" /v 1 /t REG_SZ /d "%APP_ORIGIN%" /f >>"%LOG_FILE%" 2>&1
exit /b %ERRORLEVEL%

:WifiHelperNotFound
>>"%LOG_FILE%" echo Error: OMAT-Wifi-Helper.ps1 was not found.
echo.
echo OMAT-Wifi-Helper.ps1 is missing. Extract the complete ZIP file first.
echo.
echo Diagnostic log: %LOG_FILE%
pause
exit /b 1

:ChromeNotFound
>>"%LOG_FILE%" echo Error: Google Chrome was not found.
echo.
echo Google Chrome was not found.
echo Install Chrome and run this launcher again.
echo.
echo Diagnostic log: %LOG_FILE%
start "" notepad.exe "%LOG_FILE%"
pause
exit /b 1

:ChromeStartFailed
>>"%LOG_FILE%" echo Error: Chrome did not remain running after launch.
echo.
echo Chrome could not be started or closed immediately.
echo Diagnostic log: %LOG_FILE%
start "" notepad.exe "%LOG_FILE%"
pause
exit /b 1

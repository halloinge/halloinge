@echo off
setlocal EnableExtensions

set "POLICY_ROOT=HKCU\Software\Policies\Google\Chrome"

for %%P in (
  VideoCaptureAllowedUrls
  AudioCaptureAllowedUrls
  SameOriginTabCaptureAllowedByOrigins
  ScreenCaptureWithoutGestureAllowedForOrigins
  AutomaticFullscreenAllowedForUrls
  LocalNetworkAccessAllowedForUrls
  LoopbackNetworkAccessAllowedForUrls
  LoopbackNetworkAllowedForUrls
) do reg delete "%POLICY_ROOT%\%%P" /v 1 /f >nul 2>&1

echo The OMAT entries were removed from the current user's Chrome policies.
echo Close and reopen Chrome before checking chrome://policy.
pause

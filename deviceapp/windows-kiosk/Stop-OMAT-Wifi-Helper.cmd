@echo off
setlocal EnableExtensions

powershell.exe -NoLogo -NoProfile -NonInteractive -Command "$ownProcessId=$PID; Get-CimInstance Win32_Process -Filter 'Name = ''powershell.exe''' | Where-Object { $_.ProcessId -ne $ownProcessId -and $_.CommandLine -like '*OMAT-Wifi-Helper.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"

echo The local OMAT device helper was stopped if it was running.
pause

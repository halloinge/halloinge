param(
    [ValidatePattern('^https://[^/]+$')]
    [string]$AllowedOrigin = "https://omat.wirewire.de",
    [ValidateRange(1024, 65535)]
    [int]$Port = 17837
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = "Stop"

$HelperVersion = "4.0.0"
$ListenAddress = "127.0.0.1"
$MaximumRequestBytes = 32768
$LogDirectory = Join-Path $env:LOCALAPPDATA "AvatarMediKi"
$LogFile = Join-Path $LogDirectory "OMAT-Wifi-Helper.log"

New-Item -ItemType Directory -Path $LogDirectory -Force | Out-Null

function Write-HelperLog {
    param([string]$Message)

    $line = "{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
    Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8
}

function Invoke-Netsh {
    param([string[]]$Arguments)

    $netsh = Join-Path $env:SystemRoot "System32\netsh.exe"
    $output = & $netsh @Arguments 2>&1
    $exitCode = $LASTEXITCODE
    $text = ($output | Out-String).Trim()
    if ($exitCode -ne 0) {
        if (-not $text) {
            $text = "netsh wurde mit Code $exitCode beendet."
        }
        throw $text
    }
    return $text
}

function ConvertTo-SafeXmlText {
    param([string]$Value)

    return [System.Security.SecurityElement]::Escape($Value)
}

function Normalize-WifiSecurity {
    param([string]$Authentication)

    if (-not $Authentication) {
        return "none"
    }
    if ($Authentication -match '(?i)enterprise|802\.1x') {
        return "enterprise"
    }
    if ($Authentication -match '(?i)WPA') {
        return "wpa"
    }
    if ($Authentication -match '(?i)WEP') {
        return "wep"
    }
    if ($Authentication -match '(?i)open|offen|OWE') {
        return "none"
    }
    return $Authentication.Trim()
}

function Get-ActiveSsids {
    $active = @{}
    $output = Invoke-Netsh -Arguments @("wlan", "show", "interfaces")
    foreach ($line in ($output -split "`r?`n")) {
        if ($line -match '^\s*SSID\s*:\s*(.+?)\s*$') {
            $ssid = $Matches[1].Trim()
            if ($ssid) {
                $active[$ssid] = $true
            }
        }
    }
    return $active
}

function Get-WifiNetworks {
    $activeSsids = Get-ActiveSsids
    $output = Invoke-Netsh -Arguments @("wlan", "show", "networks", "mode=bssid")
    $networks = @{}
    $current = $null

    foreach ($line in ($output -split "`r?`n")) {
        if ($line -match '^\s*SSID\s+\d+\s*:\s*(.*?)\s*$') {
            $ssid = $Matches[1].Trim()
            if (-not $ssid) {
                $current = $null
                continue
            }
            if (-not $networks.ContainsKey($ssid)) {
                $networks[$ssid] = [ordered]@{
                    ssid = $ssid
                    security = "none"
                    authentication = ""
                    encryption = ""
                    signal = $null
                    active = $activeSsids.ContainsKey($ssid)
                }
            }
            $current = $networks[$ssid]
            continue
        }

        if ($null -eq $current) {
            continue
        }

        if ($line -match '^\s*[^:]+:\s*(\d{1,3})%\s*$') {
            $signal = [Math]::Min(100, [int]$Matches[1])
            if ($null -eq $current.signal -or $signal -gt $current.signal) {
                $current.signal = $signal
            }
            continue
        }

        if ($line -match '^\s*[^:]+:\s*(.+?)\s*$') {
            $value = $Matches[1].Trim()
            if (-not $current.authentication -and $value -match '(?i)WPA3|WPA2|WPA|WEP|802\.1X|Enterprise|Personal|Open|Offen|OWE') {
                $current.authentication = $value
                $current.security = Normalize-WifiSecurity -Authentication $value
                continue
            }
            if (-not $current.encryption -and $value -match '^(?i:AES|CCMP|TKIP|WEP|None|Keine)$') {
                $current.encryption = $value
            }
        }
    }

    $result = @()
    foreach ($network in $networks.Values) {
        $result += [pscustomobject]$network
    }
    return @($result | Sort-Object `
        @{ Expression = { if ($_.active) { 0 } else { 1 } } }, `
        @{ Expression = { if ($null -eq $_.signal) { -1 } else { -$_.signal } } }, `
        @{ Expression = { $_.ssid } })
}

function Get-ProfileEncryption {
    param([string]$Encryption)

    if ($Encryption -match '(?i)TKIP') {
        return "TKIP"
    }
    return "AES"
}

function New-PersonalProfileXml {
    param(
        [string]$Ssid,
        [string]$Security,
        [string]$Authentication,
        [string]$Encryption,
        [string]$Passphrase
    )

    $safeSsid = ConvertTo-SafeXmlText $Ssid
    $safePassphrase = ConvertTo-SafeXmlText $Passphrase
    $profileAuthentication = "WPA2PSK"
    $profileEncryption = Get-ProfileEncryption $Encryption
    $sharedKey = @"
                <sharedKey>
                    <keyType>passPhrase</keyType>
                    <protected>false</protected>
                    <keyMaterial>$safePassphrase</keyMaterial>
                </sharedKey>
"@

    if ($Authentication -match '(?i)WPA3|SAE') {
        $profileAuthentication = "WPA3SAE"
    } elseif ($Authentication -match '(?i)WPA2') {
        $profileAuthentication = "WPA2PSK"
    } elseif ($Authentication -match '(?i)WPA') {
        $profileAuthentication = "WPAPSK"
    }

    if ($Authentication -match '(?i)OWE') {
        $profileAuthentication = "OWE"
        $sharedKey = ""
    } elseif ($Security -eq "none") {
        $profileAuthentication = "open"
        $profileEncryption = "none"
        $sharedKey = ""
    } elseif ($Security -eq "wep") {
        $profileAuthentication = "open"
        $profileEncryption = "WEP"
        $sharedKey = @"
                <sharedKey>
                    <keyType>networkKey</keyType>
                    <protected>false</protected>
                    <keyMaterial>$safePassphrase</keyMaterial>
                </sharedKey>
"@
    }

    return @"
<?xml version="1.0" encoding="UTF-8"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
    <name>$safeSsid</name>
    <SSIDConfig>
        <SSID><name>$safeSsid</name></SSID>
    </SSIDConfig>
    <connectionType>ESS</connectionType>
    <connectionMode>auto</connectionMode>
    <MSM>
        <security>
            <authEncryption>
                <authentication>$profileAuthentication</authentication>
                <encryption>$profileEncryption</encryption>
                <useOneX>false</useOneX>
            </authEncryption>
$sharedKey
        </security>
    </MSM>
</WLANProfile>
"@
}

function New-EnterpriseProfileXml {
    param(
        [string]$Ssid,
        [string]$Authentication,
        [string]$Encryption
    )

    $safeSsid = ConvertTo-SafeXmlText $Ssid
    $profileAuthentication = "WPA2"
    if ($Authentication -match '(?i)WPA3') {
        $profileAuthentication = "WPA3ENT"
    } elseif ($Authentication -match '(?i)^WPA-') {
        $profileAuthentication = "WPA"
    }
    $profileEncryption = Get-ProfileEncryption $Encryption

    return @"
<?xml version="1.0" encoding="UTF-8"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
    <name>$safeSsid</name>
    <SSIDConfig>
        <SSID><name>$safeSsid</name></SSID>
    </SSIDConfig>
    <connectionType>ESS</connectionType>
    <connectionMode>auto</connectionMode>
    <MSM>
        <security>
            <authEncryption>
                <authentication>$profileAuthentication</authentication>
                <encryption>$profileEncryption</encryption>
                <useOneX>true</useOneX>
            </authEncryption>
            <OneX xmlns="http://www.microsoft.com/networking/OneX/v1">
                <cacheUserData>true</cacheUserData>
                <authMode>user</authMode>
                <EAPConfig>
                    <EapHostConfig xmlns="http://www.microsoft.com/provisioning/EapHostConfig" xmlns:eapCommon="http://www.microsoft.com/provisioning/EapCommon" xmlns:baseEap="http://www.microsoft.com/provisioning/BaseEapMethodConfig">
                        <EapMethod>
                            <eapCommon:Type>25</eapCommon:Type>
                            <eapCommon:AuthorId>0</eapCommon:AuthorId>
                        </EapMethod>
                        <Config xmlns:baseEap="http://www.microsoft.com/provisioning/BaseEapConnectionPropertiesV1" xmlns:msPeap="http://www.microsoft.com/provisioning/MsPeapConnectionPropertiesV1" xmlns:msChapV2="http://www.microsoft.com/provisioning/MsChapV2ConnectionPropertiesV1">
                            <baseEap:Eap>
                                <baseEap:Type>25</baseEap:Type>
                                <msPeap:EapType>
                                    <msPeap:ServerValidation>
                                        <msPeap:DisableUserPromptForServerValidation>false</msPeap:DisableUserPromptForServerValidation>
                                        <msPeap:TrustedRootCA />
                                    </msPeap:ServerValidation>
                                    <msPeap:FastReconnect>true</msPeap:FastReconnect>
                                    <msPeap:InnerEapOptional>0</msPeap:InnerEapOptional>
                                    <baseEap:Eap>
                                        <baseEap:Type>26</baseEap:Type>
                                        <msChapV2:EapType>
                                            <msChapV2:UseWinLogonCredentials>false</msChapV2:UseWinLogonCredentials>
                                        </msChapV2:EapType>
                                    </baseEap:Eap>
                                    <msPeap:EnableQuarantineChecks>false</msPeap:EnableQuarantineChecks>
                                    <msPeap:RequireCryptoBinding>false</msPeap:RequireCryptoBinding>
                                    <msPeap:PeapExtensions />
                                </msPeap:EapType>
                            </baseEap:Eap>
                        </Config>
                    </EapHostConfig>
                </EAPConfig>
            </OneX>
        </security>
    </MSM>
</WLANProfile>
"@
}

function Initialize-NativeWifiApi {
    if ("OMAT.NativeWifi" -as [type]) {
        return
    }

    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

namespace OMAT {
    public static class NativeWifi {
        [DllImport("wlanapi.dll")]
        private static extern uint WlanOpenHandle(
            uint clientVersion,
            IntPtr reserved,
            out uint negotiatedVersion,
            out IntPtr clientHandle);

        [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)]
        private static extern uint WlanSetProfileEapXmlUserData(
            IntPtr clientHandle,
            ref Guid interfaceGuid,
            string profileName,
            uint flags,
            string eapXmlUserData,
            IntPtr reserved);

        [DllImport("wlanapi.dll")]
        private static extern uint WlanCloseHandle(
            IntPtr clientHandle,
            IntPtr reserved);

        public static uint SetEapUserData(Guid interfaceGuid, string profileName, string xml) {
            uint negotiatedVersion;
            IntPtr handle;
            uint result = WlanOpenHandle(2, IntPtr.Zero, out negotiatedVersion, out handle);
            if (result != 0) return result;
            try {
                return WlanSetProfileEapXmlUserData(
                    handle, ref interfaceGuid, profileName, 0, xml, IntPtr.Zero);
            } finally {
                WlanCloseHandle(handle, IntPtr.Zero);
            }
        }
    }
}
"@
}

function Get-WlanInterfaceGuids {
    $output = Invoke-Netsh -Arguments @("wlan", "show", "interfaces")
    $guids = @()
    foreach ($match in [regex]::Matches($output, '(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b')) {
        $guid = [Guid]$match.Value
        if ($guids -notcontains $guid) {
            $guids += $guid
        }
    }
    if ($guids.Count -eq 0) {
        throw "Windows hat keinen aktiven WLAN-Adapter gemeldet."
    }
    return $guids
}

function Set-EnterpriseCredentials {
    param(
        [string]$ProfileName,
        [string]$Identity,
        [string]$Passphrase
    )

    Initialize-NativeWifiApi
    $username = $Identity
    $domain = ""
    if ($Identity.Contains("\")) {
        $parts = $Identity.Split(@("\"), 2, [System.StringSplitOptions]::None)
        $domain = $parts[0]
        $username = $parts[1]
    }
    $safeIdentity = ConvertTo-SafeXmlText $Identity
    $safeUsername = ConvertTo-SafeXmlText $username
    $safeDomain = ConvertTo-SafeXmlText $domain
    $safePassphrase = ConvertTo-SafeXmlText $Passphrase
    $credentials = @"
<?xml version="1.0"?>
<EapHostUserCredentials xmlns="http://www.microsoft.com/provisioning/EapHostUserCredentials" xmlns:eapCommon="http://www.microsoft.com/provisioning/EapCommon" xmlns:baseEap="http://www.microsoft.com/provisioning/BaseEapMethodUserCredentials">
    <EapMethod>
        <eapCommon:Type>25</eapCommon:Type>
        <eapCommon:AuthorId>0</eapCommon:AuthorId>
    </EapMethod>
    <Credentials xmlns:eapUser="http://www.microsoft.com/provisioning/EapUserPropertiesV1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:baseEap="http://www.microsoft.com/provisioning/BaseEapUserPropertiesV1" xmlns:MsPeap="http://www.microsoft.com/provisioning/MsPeapUserPropertiesV1" xmlns:MsChapV2="http://www.microsoft.com/provisioning/MsChapV2UserPropertiesV1">
        <baseEap:Eap>
            <baseEap:Type>25</baseEap:Type>
            <MsPeap:EapType>
                <MsPeap:RoutingIdentity>$safeIdentity</MsPeap:RoutingIdentity>
                <baseEap:Eap>
                    <baseEap:Type>26</baseEap:Type>
                    <MsChapV2:EapType>
                        <MsChapV2:Username>$safeUsername</MsChapV2:Username>
                        <MsChapV2:Password>$safePassphrase</MsChapV2:Password>
                        <MsChapV2:LogonDomain>$safeDomain</MsChapV2:LogonDomain>
                    </MsChapV2:EapType>
                </baseEap:Eap>
            </MsPeap:EapType>
        </baseEap:Eap>
    </Credentials>
</EapHostUserCredentials>
"@

    $success = $false
    $lastResult = 0
    foreach ($interfaceGuid in (Get-WlanInterfaceGuids)) {
        $lastResult = [OMAT.NativeWifi]::SetEapUserData(
            $interfaceGuid,
            $ProfileName,
            $credentials
        )
        if ($lastResult -eq 0) {
            $success = $true
        }
    }
    if (-not $success) {
        throw "Windows konnte die Enterprise-Zugangsdaten nicht speichern (Code $lastResult)."
    }
}

function Install-WifiProfile {
    param([string]$ProfileXml)

    $profileFile = Join-Path $env:TEMP ("OMAT-Wifi-{0}.xml" -f [Guid]::NewGuid().ToString("N"))
    try {
        [System.IO.File]::WriteAllText(
            $profileFile,
            $ProfileXml,
            (New-Object System.Text.UTF8Encoding($false))
        )
        Invoke-Netsh -Arguments @("wlan", "add", "profile", "filename=$profileFile", "user=current") | Out-Null
    } finally {
        if (Test-Path -LiteralPath $profileFile) {
            Remove-Item -LiteralPath $profileFile -Force
        }
    }
}

function Connect-WifiNetwork {
    param(
        [string]$Ssid,
        [string]$Identity,
        [string]$Passphrase,
        [string]$Security,
        [string]$Authentication,
        [string]$Encryption
    )

    if (-not $Security) {
        if ($Passphrase) {
            $Security = "wpa"
        } else {
            $Security = "none"
        }
    }

    if ($Security -eq "enterprise") {
        $profile = New-EnterpriseProfileXml -Ssid $Ssid -Authentication $Authentication -Encryption $Encryption
        Install-WifiProfile -ProfileXml $profile
        Set-EnterpriseCredentials -ProfileName $Ssid -Identity $Identity -Passphrase $Passphrase
    } else {
        $profile = New-PersonalProfileXml -Ssid $Ssid -Security $Security -Authentication $Authentication -Encryption $Encryption -Passphrase $Passphrase
        Install-WifiProfile -ProfileXml $profile
    }

    Invoke-Netsh -Arguments @("wlan", "connect", "name=$Ssid", "ssid=$Ssid") | Out-Null
}

function Get-NativeBrightness {
    $displays = @(Get-CimInstance -Namespace "root/WMI" -ClassName "WmiMonitorBrightness" -ErrorAction Stop)
    $activeDisplays = @($displays | Where-Object { $_.Active })
    $display = if ($activeDisplays.Count -gt 0) { $activeDisplays[0] } elseif ($displays.Count -gt 0) { $displays[0] } else { $null }
    if ($null -eq $display) {
        throw "Windows meldet keinen steuerbaren integrierten Bildschirm. Externe Monitore benötigen gegebenenfalls DDC/CI-Unterstützung."
    }

    return [Math]::Min(100, [Math]::Max(0, [int]$display.CurrentBrightness))
}

function Set-NativeBrightness {
    param([ValidateRange(0, 100)][int]$Percent)

    $methods = @(Get-CimInstance -Namespace "root/WMI" -ClassName "WmiMonitorBrightnessMethods" -ErrorAction Stop)
    $activeMethods = @($methods | Where-Object { $_.Active })
    $targets = if ($activeMethods.Count -gt 0) { $activeMethods } else { $methods }
    if ($targets.Count -eq 0) {
        throw "Windows meldet keinen steuerbaren integrierten Bildschirm. Externe Monitore benötigen gegebenenfalls DDC/CI-Unterstützung."
    }

    foreach ($target in $targets) {
        Invoke-CimMethod -InputObject $target -MethodName "WmiSetBrightness" -Arguments @{
            Timeout = [uint32]0
            Brightness = [byte]$Percent
        } -ErrorAction Stop | Out-Null
    }

    return Get-NativeBrightness
}

function Find-HeaderEnd {
    param([byte[]]$Bytes)

    for ($index = 0; $index -le $Bytes.Length - 4; $index += 1) {
        if ($Bytes[$index] -eq 13 -and $Bytes[$index + 1] -eq 10 -and $Bytes[$index + 2] -eq 13 -and $Bytes[$index + 3] -eq 10) {
            return $index
        }
    }
    return -1
}

function Read-HttpRequest {
    param([System.Net.Sockets.NetworkStream]$Stream)

    $memory = New-Object System.IO.MemoryStream
    $buffer = New-Object byte[] 4096
    $headerEnd = -1
    $contentLength = 0

    while ($memory.Length -lt $MaximumRequestBytes) {
        $read = $Stream.Read($buffer, 0, $buffer.Length)
        if ($read -le 0) {
            break
        }
        $memory.Write($buffer, 0, $read)
        $bytes = $memory.ToArray()
        $headerEnd = Find-HeaderEnd -Bytes $bytes
        if ($headerEnd -ge 0) {
            $headerText = [System.Text.Encoding]::ASCII.GetString($bytes, 0, $headerEnd)
            if ($headerText -match '(?im)^Content-Length:\s*(\d+)\s*$') {
                $contentLength = [int]$Matches[1]
            }
            if ($contentLength -gt 16384) {
                throw "Der Anfrageinhalt ist zu groß."
            }
            if ($bytes.Length -ge $headerEnd + 4 + $contentLength) {
                break
            }
        }
    }

    $bytes = $memory.ToArray()
    if ($headerEnd -lt 0 -or $bytes.Length -lt $headerEnd + 4 + $contentLength) {
        throw "Unvollständige HTTP-Anfrage."
    }

    $headerText = [System.Text.Encoding]::ASCII.GetString($bytes, 0, $headerEnd)
    $lines = $headerText -split "`r`n"
    $requestParts = $lines[0].Split(" ")
    if ($requestParts.Length -lt 2) {
        throw "Ungültige HTTP-Anfrage."
    }
    $headers = @{}
    foreach ($line in $lines[1..($lines.Length - 1)]) {
        $separator = $line.IndexOf(":")
        if ($separator -gt 0) {
            $name = $line.Substring(0, $separator).Trim().ToLowerInvariant()
            $headers[$name] = $line.Substring($separator + 1).Trim()
        }
    }
    $body = ""
    if ($contentLength -gt 0) {
        $body = [System.Text.Encoding]::UTF8.GetString($bytes, $headerEnd + 4, $contentLength)
    }
    return [pscustomobject]@{
        Method = $requestParts[0].ToUpperInvariant()
        Path = $requestParts[1].Split("?")[0]
        Headers = $headers
        Body = $body
    }
}

function Write-HttpResponse {
    param(
        [System.Net.Sockets.NetworkStream]$Stream,
        [int]$Status,
        [object]$Payload,
        [string]$Origin = ""
    )

    $statusText = switch ($Status) {
        200 { "OK" }
        400 { "Bad Request" }
        403 { "Forbidden" }
        404 { "Not Found" }
        405 { "Method Not Allowed" }
        413 { "Payload Too Large" }
        503 { "Service Unavailable" }
        default { "Internal Server Error" }
    }
    $json = $Payload | ConvertTo-Json -Depth 6 -Compress
    $body = [System.Text.Encoding]::UTF8.GetBytes($json)
    $headers = @(
        "HTTP/1.1 $Status $statusText",
        "Content-Type: application/json; charset=utf-8",
        "Content-Length: $($body.Length)",
        "Cache-Control: no-store",
        "X-Content-Type-Options: nosniff",
        "Connection: close"
    )
    if ($Origin) {
        $headers += "Access-Control-Allow-Origin: $Origin"
        $headers += "Access-Control-Allow-Methods: GET, POST, OPTIONS"
        $headers += "Access-Control-Allow-Headers: Content-Type"
        $headers += "Access-Control-Allow-Private-Network: true"
        $headers += "Vary: Origin"
    }
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes(($headers -join "`r`n") + "`r`n`r`n")
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    $Stream.Write($body, 0, $body.Length)
    $Stream.Flush()
}

function Get-JsonString {
    param(
        [object]$Object,
        [string]$Name
    )

    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property -or $null -eq $property.Value) {
        return ""
    }
    return [string]$property.Value
}

function Test-InputLength {
    param(
        [string]$Value,
        [int]$Maximum
    )

    return $Value.Length -le $Maximum
}

function Invoke-HttpRequest {
    param(
        [System.Net.Sockets.NetworkStream]$Stream,
        [object]$Request
    )

    $origin = ""
    if ($Request.Headers.ContainsKey("origin")) {
        $origin = $Request.Headers["origin"]
    }
    $hostHeader = ""
    if ($Request.Headers.ContainsKey("host")) {
        $hostHeader = $Request.Headers["host"]
    }
    if (-not [string]::Equals($origin, $AllowedOrigin, [StringComparison]::OrdinalIgnoreCase) -or $hostHeader -ne "${ListenAddress}:$Port") {
        Write-HttpResponse -Stream $Stream -Status 403 -Payload @{ error = "Origin nicht erlaubt" }
        return
    }

    if ($Request.Method -eq "OPTIONS") {
        Write-HttpResponse -Stream $Stream -Status 200 -Payload @{ ok = $true } -Origin $AllowedOrigin
        return
    }

    if ($Request.Method -eq "GET" -and $Request.Path -eq "/v1/health") {
        Write-HttpResponse -Stream $Stream -Status 200 -Payload @{
            ok = $true
            version = $HelperVersion
            platform = "windows"
        } -Origin $AllowedOrigin
        return
    }

    if ($Request.Method -eq "GET" -and $Request.Path -eq "/v1/networks") {
        try {
            $networks = @(Get-WifiNetworks)
            Write-HttpResponse -Stream $Stream -Status 200 -Payload @{
                networks = $networks
                controller = "windows-netsh"
            } -Origin $AllowedOrigin
        } catch {
            Write-HelperLog "WLAN scan failed: $($_.Exception.Message)"
            Write-HttpResponse -Stream $Stream -Status 503 -Payload @{
                error = "Windows-WLAN-Suche fehlgeschlagen"
                message = $_.Exception.Message
            } -Origin $AllowedOrigin
        }
        return
    }

    if ($Request.Method -eq "GET" -and $Request.Path -eq "/v1/brightness") {
        try {
            $percent = Get-NativeBrightness
            Write-HttpResponse -Stream $Stream -Status 200 -Payload @{
                available = $true
                percent = $percent
                controller = "windows-wmi"
            } -Origin $AllowedOrigin
        } catch {
            Write-HelperLog "Brightness read failed: $($_.Exception.Message)"
            Write-HttpResponse -Stream $Stream -Status 503 -Payload @{
                error = "Windows-Bildschirmhelligkeit ist nicht verfügbar"
                message = $_.Exception.Message
            } -Origin $AllowedOrigin
        }
        return
    }

    if ($Request.Method -eq "POST" -and $Request.Path -eq "/v1/brightness") {
        try {
            $inputObject = $Request.Body | ConvertFrom-Json
            $property = $inputObject.PSObject.Properties["percent"]
            if ($null -eq $property -or $null -eq $property.Value) {
                throw "Bitte eine Helligkeit zwischen 0 und 100 angeben."
            }
            $percent = 0
            if (-not [int]::TryParse([string]$property.Value, [ref]$percent) -or $percent -lt 0 -or $percent -gt 100) {
                throw "Bitte eine Helligkeit zwischen 0 und 100 angeben."
            }

            $appliedPercent = Set-NativeBrightness -Percent $percent
            Write-HelperLog "Brightness changed to $appliedPercent percent."
            Write-HttpResponse -Stream $Stream -Status 200 -Payload @{
                available = $true
                percent = $appliedPercent
                controller = "windows-wmi"
            } -Origin $AllowedOrigin
        } catch {
            Write-HelperLog "Brightness update failed: $($_.Exception.Message)"
            Write-HttpResponse -Stream $Stream -Status 503 -Payload @{
                error = "Windows-Bildschirmhelligkeit konnte nicht geändert werden"
                message = $_.Exception.Message
            } -Origin $AllowedOrigin
        }
        return
    }

    if ($Request.Method -eq "POST" -and $Request.Path -eq "/v1/connect") {
        try {
            $inputObject = $Request.Body | ConvertFrom-Json
            $ssid = (Get-JsonString -Object $inputObject -Name "ssid").Trim()
            $identity = (Get-JsonString -Object $inputObject -Name "identity").Trim()
            $passphrase = Get-JsonString -Object $inputObject -Name "passphrase"
            $security = (Get-JsonString -Object $inputObject -Name "security").Trim().ToLowerInvariant()
            $authentication = (Get-JsonString -Object $inputObject -Name "authentication").Trim()
            $encryption = (Get-JsonString -Object $inputObject -Name "encryption").Trim()

            if (-not $ssid -or -not (Test-InputLength $ssid 64)) {
                throw "Bitte eine gültige SSID auswählen."
            }
            if (-not (Test-InputLength $identity 256) -or -not (Test-InputLength $passphrase 256) -or -not (Test-InputLength $authentication 64)) {
                throw "Ein Eingabefeld ist zu lang."
            }
            if ($security -eq "enterprise" -and (-not $identity -or -not $passphrase)) {
                throw "Enterprise-WLAN benötigt Benutzername und Passwort."
            }
            if ($security -ne "none" -and -not $passphrase) {
                throw "Dieses WLAN benötigt ein Passwort."
            }

            Connect-WifiNetwork -Ssid $ssid -Identity $identity -Passphrase $passphrase -Security $security -Authentication $authentication -Encryption $encryption
            Write-HelperLog "Connection request accepted for an SSID."
            Write-HttpResponse -Stream $Stream -Status 200 -Payload @{ ok = $true } -Origin $AllowedOrigin
        } catch {
            Write-HelperLog "WLAN connection failed: $($_.Exception.Message)"
            Write-HttpResponse -Stream $Stream -Status 503 -Payload @{
                error = "Windows-WLAN-Verbindung fehlgeschlagen"
                message = $_.Exception.Message
            } -Origin $AllowedOrigin
        }
        return
    }

    $allowedMethod = ($Request.Path -eq "/v1/health" -or $Request.Path -eq "/v1/networks" -or $Request.Path -eq "/v1/connect" -or $Request.Path -eq "/v1/brightness")
    if ($allowedMethod) {
        Write-HttpResponse -Stream $Stream -Status 405 -Payload @{ error = "Methode nicht erlaubt" } -Origin $AllowedOrigin
    } else {
        Write-HttpResponse -Stream $Stream -Status 404 -Payload @{ error = "Nicht gefunden" } -Origin $AllowedOrigin
    }
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Parse($ListenAddress), $Port)
try {
    $listener.Start()
} catch {
    Write-HelperLog "Helper not started, loopback port $Port is already in use."
    exit 0
}

Write-HelperLog "OMAT device helper $HelperVersion listening on ${ListenAddress}:$Port for $AllowedOrigin"
try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 15000
            $client.SendTimeout = 15000
            $stream = $client.GetStream()
            try {
                $request = Read-HttpRequest -Stream $stream
                Invoke-HttpRequest -Stream $stream -Request $request
            } catch {
                Write-HelperLog "HTTP request failed: $($_.Exception.Message)"
                if ($stream.CanWrite) {
                    try {
                        Write-HttpResponse -Stream $stream -Status 400 -Payload @{ error = "Ungültige Anfrage" }
                    } catch {
                        Write-HelperLog "HTTP error response could not be sent."
                    }
                }
            }
        } finally {
            $client.Close()
        }
    }
} finally {
    $listener.Stop()
    Write-HelperLog "OMAT device helper stopped."
}

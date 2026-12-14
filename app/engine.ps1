# Desktop Test - launcher and local UI server
# Starts the hardware collector, serves the interface on 127.0.0.1 only,
# opens it in an app-style browser window and saves the final report to the USB drive.
# Windows PowerShell 5.1 compatible. Keep this file ASCII-only.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $AppDir
$UiDir = Join-Path $AppDir 'ui'
$TempRoot = Join-Path $env:TEMP 'DesktopTest'
$RunId = Get-Date -Format 'yyyyMMdd-HHmmss'
$Work = Join-Path $TempRoot $RunId
$ProfileDir = Join-Path $TempRoot 'browser'
$StatePath = Join-Path $Work 'state.json'
New-Item -ItemType Directory -Force -Path $Work | Out-Null

# Keep the USB root tidy on Windows: only the launcher and Reports stay visible.
try {
    foreach ($n in @('app', 'autorun.inf', 'README.txt')) {
        $p = Join-Path $Root $n
        if (Test-Path -LiteralPath $p) { $i = Get-Item -LiteralPath $p -Force; $i.Attributes = $i.Attributes -bor [IO.FileAttributes]::Hidden }
    }
} catch { }

# ------------------------------------------------------- start collector ---
$collect = Join-Path $AppDir 'collect.ps1'
$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$cArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$collect`" -StatePath `"$StatePath`""
$Collector = $null
$ElevationGranted = $true
try {
    $Collector = Start-Process -FilePath $psExe -ArgumentList $cArgs -Verb RunAs -WindowStyle Hidden -PassThru
} catch {
    $ElevationGranted = $false
    try { $Collector = Start-Process -FilePath $psExe -ArgumentList $cArgs -WindowStyle Hidden -PassThru } catch { }
}

# ---------------------------------------------------------- HTTP server ----
$Listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
$Listener.Start()
$Port = $Listener.LocalEndpoint.Port
$BaseUrl = "http://127.0.0.1:$Port/"

# --------------------------------------------------------- open browser ----
$candidates = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$Browser = $null
foreach ($c in $candidates) { if ($c -and (Test-Path -LiteralPath $c)) { $Browser = $c; break } }
$common = @(
    "--user-data-dir=`"$ProfileDir`"", '--no-first-run', '--no-default-browser-check',
    '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
    '--disable-features=Translate,msEdgeSidebarV2,msHubApps', '--disable-sync', '--hide-crash-restore-bubble',
    '--disable-session-crashed-bubble', '--no-pings', '--disable-pinch', '--overscroll-history-navigation=0'
)
# Full-screen kiosk window: no address bar, tabs or browser chrome.
if ($Browser -and $Browser -match 'msedge') { $bArgs = (@("--kiosk", $BaseUrl, '--edge-kiosk-type=fullscreen') + $common) -join ' ' }
elseif ($Browser) { $bArgs = (@("--kiosk", "--app=$BaseUrl", '--start-fullscreen') + $common) -join ' ' }
if ($Browser) { Start-Process -FilePath $Browser -ArgumentList $bArgs | Out-Null }
else { Start-Process $BaseUrl | Out-Null }

# ------------------------------------------- system volume (Core Audio) ----
# Lets the volume test see the Windows master volume and mute state change.
$VolumeReady = $false
try {
    Add-Type -IgnoreWarnings -Language CSharp -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface IDTAudioEndpointVolume
{
    int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p);
    int GetChannelCount(out uint c);
    int SetMasterVolumeLevel(float l, ref Guid g); int SetMasterVolumeLevelScalar(float l, ref Guid g);
    int GetMasterVolumeLevel(out float l); int GetMasterVolumeLevelScalar(out float l);
    int SetChannelVolumeLevel(uint c, float l, ref Guid g); int SetChannelVolumeLevelScalar(uint c, float l, ref Guid g);
    int GetChannelVolumeLevel(uint c, out float l); int GetChannelVolumeLevelScalar(uint c, out float l);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface IDTMMDevice { int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface IDTMMDeviceEnumerator { int EnumAudioEndpoints(int f, int m, out IntPtr d); int GetDefaultAudioEndpoint(int flow, int role, out IDTMMDevice dev); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DTMMDeviceEnumerator { }
public static class DTVolume
{
    // Returns [levelPercent, muted(0/1)] for the default playback device, or null.
    public static double[] Get()
    {
        IDTMMDeviceEnumerator en = (IDTMMDeviceEnumerator)(new DTMMDeviceEnumerator());
        IDTMMDevice dev;
        if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0 || dev == null) return null;
        Guid iid = typeof(IDTAudioEndpointVolume).GUID; object o;
        if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return null;
        IDTAudioEndpointVolume v = (IDTAudioEndpointVolume)o;
        float l; bool m;
        v.GetMasterVolumeLevelScalar(out l); v.GetMute(out m);
        Marshal.ReleaseComObject(v); Marshal.ReleaseComObject(dev); Marshal.ReleaseComObject(en);
        return new double[] { Math.Round(l * 100), m ? 1 : 0 };
    }
}
'@
    $VolumeReady = $true
} catch { }

# ------------------------------------------------ live telemetry (fast) ----
# Native calls only (no WMI) so the HTTP loop never blocks on a slow query.
$TeleReady = $false
try {
    Add-Type -IgnoreWarnings -Language CSharp -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Net.NetworkInformation;
public static class DTTele
{
    [StructLayout(LayoutKind.Sequential)] struct FT { public uint lo; public uint hi; }
    [StructLayout(LayoutKind.Sequential)] class MEMX { public uint len = 64; public uint load; public ulong total; public ulong avail; public ulong tpf; public ulong apf; public ulong tv; public ulong av; public ulong aev; }
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out FT idle, out FT kernel, out FT user);
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx([In, Out] MEMX m);
    [DllImport("powrprof.dll")] static extern uint CallNtPowerInformation(int level, IntPtr inb, uint inl, IntPtr outb, uint outl);
    static ulong U(FT f) { return ((ulong)f.hi << 32) | f.lo; }
    static ulong pi, pk, pu; static long pr, pt; static DateTime pn = DateTime.MinValue;
    // [cpuLoad%, memUsed%, memUsedGB, memTotalGB, netRxBytes/s, netTxBytes/s, curMHz, maxMHz]
    public static double[] Sample()
    {
        double[] r = new double[] { -1, -1, -1, -1, -1, -1, -1, -1 };
        try {
            FT i, k, u;
            if (GetSystemTimes(out i, out k, out u)) {
                ulong ci = U(i), ck = U(k), cu = U(u);
                if (pk + pu > 0) {
                    double tot = (double)((ck - pk) + (cu - pu)), idl = (double)(ci - pi);
                    if (tot > 0) r[0] = Math.Max(0, Math.Min(100, Math.Round((tot - idl) * 100.0 / tot, 1)));
                }
                pi = ci; pk = ck; pu = cu;
            }
        } catch { }
        try {
            MEMX m = new MEMX();
            if (GlobalMemoryStatusEx(m)) {
                r[1] = m.load; r[3] = Math.Round(m.total / 1073741824.0, 1);
                r[2] = Math.Round((m.total - m.avail) / 1073741824.0, 1);
            }
        } catch { }
        try {
            long rx = 0, tx = 0;
            foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces()) {
                if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                IPv4InterfaceStatistics st = n.GetIPv4Statistics(); rx += st.BytesReceived; tx += st.BytesSent;
            }
            DateTime now = DateTime.UtcNow; double sec = (now - pn).TotalSeconds;
            if (pn != DateTime.MinValue && sec > 0.2) { r[4] = Math.Max(0, (rx - pr) / sec); r[5] = Math.Max(0, (tx - pt) / sec); }
            pr = rx; pt = tx; pn = now;
        } catch { }
        try {
            int n = Environment.ProcessorCount, sz = 24 * n; IntPtr b = Marshal.AllocHGlobal(sz);
            try {
                if (CallNtPowerInformation(11, IntPtr.Zero, 0, b, (uint)sz) == 0) {
                    double cur = 0, mx = 0;
                    for (int c = 0; c < n; c++) { cur = Math.Max(cur, Marshal.ReadInt32(b, c * 24 + 8)); mx = Math.Max(mx, Marshal.ReadInt32(b, c * 24 + 4)); }
                    r[6] = cur; r[7] = mx;
                }
            } finally { Marshal.FreeHGlobal(b); }
        } catch { }
        return r;
    }
}
'@
    $TeleReady = $true
    [void][DTTele]::Sample()
} catch { }
$script:TeleCache = $null
$script:TeleAt = [DateTime]::MinValue

# ---------------------------------------------------------- reports dir ----
function Get-ReportsDir {
    $dirs = @((Join-Path $Root 'Reports'), (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Desktop Test Reports'), (Join-Path $env:USERPROFILE 'Desktop Test Reports'))
    foreach ($d in $dirs) {
        try {
            New-Item -ItemType Directory -Force -Path $d | Out-Null
            $probe = Join-Path $d '.write-test'
            [IO.File]::WriteAllText($probe, 'ok'); Remove-Item -LiteralPath $probe -Force
            return $d
        } catch { }
    }
    return $Work
}

$Utf8 = New-Object System.Text.UTF8Encoding($false)
$Mime = @{ '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'application/javascript; charset=utf-8'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.ico' = 'image/x-icon'; '.json' = 'application/json' }

function Send-Response($Stream, [int]$Code, [string]$Type, [byte[]]$Body) {
    $reason = @{ 200 = 'OK'; 400 = 'Bad Request'; 404 = 'Not Found'; 500 = 'Server Error' }[$Code]
    if (-not $Body) { $Body = New-Object byte[] 0 }
    $hdr = "HTTP/1.1 $Code $reason`r`nContent-Type: $Type`r`nContent-Length: $($Body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
    $h = [Text.Encoding]::ASCII.GetBytes($hdr)
    $Stream.Write($h, 0, $h.Length)
    if ($Body.Length -gt 0) { $Stream.Write($Body, 0, $Body.Length) }
    $Stream.Flush()
}
function Send-Json($Stream, [string]$Json, [int]$Code = 200) { Send-Response $Stream $Code 'application/json; charset=utf-8' ($Utf8.GetBytes($Json)) }
function Js([string]$s) { if ($null -eq $s) { return 'null' }; return '"' + ($s -replace '\\', '\\' -replace '"', '\"' -replace "`r", '' -replace "`n", '\n') + '"' }

function Test-CollectorAlive {
    $Collector = $script:Collector
    if (-not $Collector) { return $false }
    # HasExited is not readable for an elevated child; check by process id instead.
    try { return [bool](Get-Process -Id $Collector.Id -ErrorAction Stop) } catch { return $false }
}

$script:Running = $true
$script:LastSeen = Get-Date
$script:ReportsDir = $null

function Invoke-Request($Client) {
    $Client.ReceiveTimeout = 4000
    $Client.SendTimeout = 4000
    # Browsers open speculative idle sockets; drop them instead of blocking.
    $wait = [Diagnostics.Stopwatch]::StartNew()
    while ($Client.Available -eq 0 -and $wait.ElapsedMilliseconds -lt 1500) { Start-Sleep -Milliseconds 5 }
    if ($Client.Available -eq 0) { return }

    $stream = $Client.GetStream()
    $buf = New-Object byte[] 65536
    $ms = New-Object IO.MemoryStream
    $headerEnd = -1
    while ($headerEnd -lt 0) {
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { return }
        $ms.Write($buf, 0, $n)
        $headerEnd = [Text.Encoding]::ASCII.GetString($ms.ToArray()).IndexOf("`r`n`r`n")
        if ($ms.Length -gt 1MB -and $headerEnd -lt 0) { return }
    }
    $all = $ms.ToArray()
    $head = [Text.Encoding]::ASCII.GetString($all, 0, $headerEnd)
    $lines = $head -split "`r`n"
    $parts = $lines[0] -split ' '
    $method = $parts[0]; $path = ($parts[1] -split '\?')[0]
    $len = 0
    foreach ($l in $lines) { if ($l -match '^Content-Length:\s*(\d+)') { $len = [int]$Matches[1] } }
    $bodyStart = $headerEnd + 4
    $have = $all.Length - $bodyStart
    $body = New-Object IO.MemoryStream
    if ($have -gt 0) { $body.Write($all, $bodyStart, $have) }
    while ($body.Length -lt $len) {
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { break }
        $body.Write($buf, 0, $n)
    }
    $bodyText = $Utf8.GetString($body.ToArray())
    $script:LastSeen = Get-Date

    try {
        if ($method -eq 'GET' -and $path -eq '/api/state') {
            $raw = 'null'
            if (Test-Path -LiteralPath $StatePath) {
                try {
                    # Share everything so the collector can always replace the file while we read it.
                    $fs = New-Object IO.FileStream($StatePath, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
                    try { $sr = New-Object IO.StreamReader($fs, $Utf8); $raw = $sr.ReadToEnd() } finally { $fs.Dispose() }
                } catch { $raw = 'null' }
            }
            if (-not $raw.Trim()) { $raw = 'null' }
            $alive = if (Test-CollectorAlive) { 'true' } else { 'false' }
            $eg = if ($ElevationGranted) { 'true' } else { 'false' }
            $started = if ($Collector) { 'true' } else { 'false' }
            Send-Json $stream ('{"alive":' + $alive + ',"started":' + $started + ',"elevationGranted":' + $eg + ',"state":' + $raw + '}')
            return
        }
        if ($method -eq 'POST' -and $path -eq '/api/ping') { Send-Json $stream '{"ok":true}'; return }
        if ($method -eq 'POST' -and $path -eq '/api/resume') {
            # The collector stopped before finishing: start it again; it keeps completed steps.
            $ok = $false
            if (-not (Test-CollectorAlive)) {
                $rArgs = $cArgs + ' -Resume'
                try {
                    if ($ElevationGranted) { $script:Collector = Start-Process -FilePath $psExe -ArgumentList $rArgs -Verb RunAs -WindowStyle Hidden -PassThru }
                    else { $script:Collector = Start-Process -FilePath $psExe -ArgumentList $rArgs -WindowStyle Hidden -PassThru }
                    $ok = $true
                } catch {
                    try { $script:Collector = Start-Process -FilePath $psExe -ArgumentList $rArgs -WindowStyle Hidden -PassThru; $ok = $true } catch { }
                }
            } else { $ok = $true }
            Send-Json $stream ('{"ok":' + ($(if ($ok) { 'true' } else { 'false' })) + '}')
            return
        }
        if ($method -eq 'POST' -and $path -eq '/api/skip') {
            try { [IO.File]::WriteAllText("$StatePath.skip", 'skip') } catch { }
            Send-Json $stream '{"ok":true}'
            return
        }
        if ($method -eq 'GET' -and $path -eq '/api/telemetry') {
            if (((Get-Date) - $script:TeleAt).TotalMilliseconds -gt 900 -or -not $script:TeleCache) {
                $t = $null
                if ($TeleReady) { try { $t = [DTTele]::Sample() } catch { } }
                if ($t) {
                    $inv = [Globalization.CultureInfo]::InvariantCulture
                    $f = @($t | ForEach-Object { ([double]$_).ToString('0.##', $inv) })
                    $script:TeleCache = '{"ok":true,"cpu":' + $f[0] + ',"memPct":' + $f[1] + ',"memUsedGB":' + $f[2] + ',"memTotalGB":' + $f[3] + ',"rxBps":' + $f[4] + ',"txBps":' + $f[5] + ',"mhz":' + $f[6] + ',"maxMhz":' + $f[7] + '}'
                } else { $script:TeleCache = '{"ok":false}' }
                $script:TeleAt = Get-Date
            }
            Send-Json $stream $script:TeleCache
            return
        }
        if ($method -eq 'GET' -and $path -eq '/api/volume') {
            $v = $null
            if ($VolumeReady) { try { $v = [DTVolume]::Get() } catch { } }
            if ($v) { Send-Json $stream ('{"ok":true,"level":' + [int]$v[0] + ',"muted":' + ($(if ($v[1] -gt 0) { 'true' } else { 'false' })) + '}') }
            else { Send-Json $stream '{"ok":false}' }
            return
        }
        if ($method -eq 'GET' -and $path -eq '/api/usb') {
            $items = @()
            try {
                $items = @(Get-CimInstance -ClassName Win32_PnPEntity -Filter "PNPDeviceID LIKE 'USB%' OR PNPDeviceID LIKE 'USBSTOR%' OR PNPDeviceID LIKE 'HID%'" -OperationTimeoutSec 5 -ErrorAction Stop |
                    Where-Object { $_.Present -ne $false } | ForEach-Object { '{"id":' + (Js ([string]$_.PNPDeviceID)) + ',"name":' + (Js ([string]$_.Name)) + '}' })
            } catch { }
            Send-Json $stream ('{"devices":[' + ($items -join ',') + ']}')
            return
        }
        if ($method -eq 'POST' -and $path -eq '/api/report') {
            $req = $bodyText | ConvertFrom-Json
            if (-not $script:ReportsDir) { $script:ReportsDir = Get-ReportsDir }
            $name = ([string]$req.name) -replace '[^A-Za-z0-9_\-\.]+', '_'
            if (-not $name) { $name = "DesktopTest_$RunId" }
            $htmlPath = Join-Path $script:ReportsDir "$name.html"
            $jsonPath = Join-Path $script:ReportsDir "$name.json"
            [IO.File]::WriteAllText($htmlPath, [string]$req.html, $Utf8)
            [IO.File]::WriteAllText($jsonPath, [string]$req.json, $Utf8)
            try { if (Test-Path -LiteralPath "$StatePath.log") { Copy-Item -LiteralPath "$StatePath.log" -Destination (Join-Path $script:ReportsDir "$name.log") -Force } } catch { }
            Send-Json $stream ('{"ok":true,"path":' + (Js $htmlPath) + ',"folder":' + (Js $script:ReportsDir) + '}')
            return
        }
        if ($method -eq 'POST' -and $path -eq '/api/open-folder') {
            if (-not $script:ReportsDir) { $script:ReportsDir = Get-ReportsDir }
            Start-Process explorer.exe -ArgumentList "`"$($script:ReportsDir)`"" | Out-Null
            Send-Json $stream '{"ok":true}'
            return
        }
        if ($method -eq 'POST' -and $path -eq '/api/exit') {
            Send-Json $stream '{"ok":true}'
            $script:Running = $false
            return
        }
        if ($method -eq 'GET') {
            $file = if ($path -eq '/') { 'index.html' } else { $path.TrimStart('/') }
            if ($file -match '^[A-Za-z0-9_\-]+\.[a-z]+$') {
                $full = Join-Path $UiDir $file
                if (Test-Path -LiteralPath $full) {
                    $ext = [IO.Path]::GetExtension($full).ToLower()
                    $type = $Mime[$ext]; if (-not $type) { $type = 'application/octet-stream' }
                    Send-Response $stream 200 $type ([IO.File]::ReadAllBytes($full))
                    return
                }
            }
        }
        Send-Response $stream 404 'text/plain' ($Utf8.GetBytes('Not found'))
    } catch {
        try { Send-Json $stream ('{"ok":false,"error":' + (Js $_.Exception.Message) + '}') 500 } catch { }
    }
}

# ------------------------------------------------------------ main loop ----
# Exit when the UI asks to, or when the window has been closed for a while.
$IdleLimitSec = 240
while ($script:Running) {
    if (-not $Listener.Pending()) {
        Start-Sleep -Milliseconds 25
        if (((Get-Date) - $script:LastSeen).TotalSeconds -gt $IdleLimitSec) { break }
        continue
    }
    $client = $Listener.AcceptTcpClient()
    try { Invoke-Request $client } catch { } finally { try { $client.Close() } catch { } }
}

# -------------------------------------------------------------- cleanup ----
try { $Listener.Stop() } catch { }
try { if (Test-CollectorAlive) { Stop-Process -Id $Collector.Id -Force -ErrorAction SilentlyContinue } } catch { }
try {
    Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction Stop |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($ProfileDir) } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch { }
Start-Sleep -Milliseconds 1200
try { Remove-Item -LiteralPath $TempRoot -Recurse -Force -ErrorAction SilentlyContinue } catch { }

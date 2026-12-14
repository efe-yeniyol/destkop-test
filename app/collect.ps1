# Desktop Test - hardware collector and benchmarks
# Runs in the background (elevated when the user allows it) and writes
# progress + results to a JSON state file that the UI server reads.
# Windows PowerShell 5.1 compatible. Keep this file ASCII-only.

param([Parameter(Mandatory = $true)][string]$StatePath, [switch]$Resume)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls11 -bor [Net.SecurityProtocolType]::Tls } catch { }
$SkipPath = "$StatePath.skip"

$isAdmin = $false
try {
    $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
} catch { }

# ---------------------------------------------------------------- state ----
$StepList = @(
    @('system',    'System information'),
    @('cpu',       'Processor'),
    @('memory',    'Memory'),
    @('storage',   'Storage health'),
    @('graphics',  'Graphics and displays'),
    @('audio',     'Audio and camera devices'),
    @('network',   'Network and internet'),
    @('devices',   'USB and connected devices'),
    @('thermals',  'Thermals and power'),
    @('health',    'System stability logs'),
    @('integrity', 'Windows integrity'),
    @('security',  'Security features'),
    @('cpusuite',  'Processor workload suite'),
    @('cpubench',  'Processor stress test'),
    @('memsuite',  'Memory bandwidth and latency'),
    @('membench',  'Memory integrity test'),
    @('diskbench', 'Storage speed test'),
    @('netbench',  'Internet speed test')
)

$State = [ordered]@{
    version  = 1
    started  = (Get-Date).ToString('o')
    finished = $null
    elevated = $isAdmin
    done     = $false
    current  = 'Starting'
    progress = 0
    live     = $null
    steps    = @()
    results  = [ordered]@{}
    attempts = [ordered]@{}
    log      = @()
    sensors  = $null
    benchError = $null
}
$LogLines = New-Object System.Collections.Generic.List[string]
$LogFile = "$StatePath.log"
function Write-Log([string]$Message) {
    $line = (Get-Date).ToString('HH:mm:ss') + '  ' + $Message
    $LogLines.Add($line)
    while ($LogLines.Count -gt 300) { $LogLines.RemoveAt(0) }
    $State.log = @($LogLines | Select-Object -Last 80)
    try { [IO.File]::AppendAllText($LogFile, $line + "`r`n") } catch { }
}
Write-Log ("Diagnostics engine started (PowerShell {0}, {1}, administrator: {2})" -f $PSVersionTable.PSVersion, $(if ([Environment]::Is64BitProcess) { '64-bit' } else { '32-bit' }), $isAdmin)
foreach ($s in $StepList) {
    $State.steps += [ordered]@{ id = $s[0]; name = $s[1]; status = 'pending'; ms = 0 }
}
# Resume after an interrupted run: keep every step that already finished.
if ($Resume -and (Test-Path -LiteralPath $StatePath)) {
    try {
        $old = [IO.File]::ReadAllText($StatePath) | ConvertFrom-Json
        if ($old.started) { $State.started = $old.started }
        $State.resumed = $true
        if ($old.log) { foreach ($l in @($old.log)) { $LogLines.Add([string]$l) } }
        if ($old.attempts) { foreach ($pp in $old.attempts.PSObject.Properties) { $State.attempts[$pp.Name] = [int]$pp.Value } }
        Write-Log 'Diagnostics engine restarted; continuing with the remaining steps'
        foreach ($os in @($old.steps)) {
            if ($os.status -ne 'done') {
                # A step that already stopped the engine twice is not run a third time.
                $n = 0; if ($State.attempts.Contains([string]$os.id)) { $n = [int]$State.attempts[[string]$os.id] }
                if ($n -ge 2) {
                    foreach ($ns in $State.steps) { if ($ns.id -eq $os.id) { $ns.status = 'error' } }
                    $State.results[[string]$os.id] = [ordered]@{ error = 'This test stopped the diagnostics engine twice (possibly blocked by security software) and was not repeated' }
                    Write-Log ("Step '{0}' stopped the engine twice; marked as failed and moving on" -f $os.id)
                }
                continue
            }
            foreach ($ns in $State.steps) {
                if ($ns.id -eq $os.id) {
                    $ns.status = 'done'; $ns.ms = $os.ms
                    $v = $old.results.($os.id)
                    if ($null -ne $v) { $State.results[$os.id] = $v }
                }
            }
        }
    } catch { }
}

$Utf8 = New-Object System.Text.UTF8Encoding($false)
function Save-State {
    $json = $State | ConvertTo-Json -Depth 12 -Compress
    $tmp = "$StatePath.tmp"
    for ($i = 0; $i -lt 20; $i++) {
        try {
            [IO.File]::WriteAllText($tmp, $json, $Utf8)
            if (Test-Path -LiteralPath $StatePath) { [IO.File]::Delete($StatePath) }
            [IO.File]::Move($tmp, $StatePath)
            return
        } catch { Start-Sleep -Milliseconds 50 }
    }
}

function Invoke-Step([string]$Id, [scriptblock]$Block) {
    $step = $null
    foreach ($s in $State.steps) { if ($s.id -eq $Id) { $step = $s } }
    if ($step.status -eq 'done' -or $step.status -eq 'error') { return }
    $step.status = 'running'
    $State.current = $step.name
    $n = 0; if ($State.attempts.Contains($Id)) { $n = [int]$State.attempts[$Id] }
    $State.attempts[$Id] = $n + 1
    Write-Log ("> {0}{1}" -f $step.name, $(if ($n -gt 0) { " (attempt $($n + 1))" } else { '' }))
    Update-Sensors
    Save-State
    $sw = [Diagnostics.Stopwatch]::StartNew()
    try {
        $r = & $Block
        if ($r -is [array]) { $r = $r[-1] }
        $State.results[$Id] = $r
        $step.status = 'done'
        $txt = ''
        try { $txt = ($r | ConvertTo-Json -Depth 3 -Compress) -replace '[{}"\[\]]', '' -replace ',', ', ' } catch { }
        if ($txt.Length -gt 180) { $txt = $txt.Substring(0, 177) + '...' }
        Write-Log ("  done in {0:n1} s  {1}" -f $sw.Elapsed.TotalSeconds, $txt)
    } catch {
        $State.results[$Id] = [ordered]@{ error = $_.Exception.Message }
        $step.status = 'error'
        Write-Log ("  ERROR after {0:n1} s: {1}" -f $sw.Elapsed.TotalSeconds, $_.Exception.Message)
    }
    $step.ms = $sw.ElapsedMilliseconds
    $State.live = $null
    $finished = 0
    foreach ($s in $State.steps) { if ($s.status -eq 'done' -or $s.status -eq 'error') { $finished++ } }
    $State.progress = [math]::Round(100 * $finished / $State.steps.Count)
    Save-State
}

# --------------------------------------------------------------- helpers ---
function Get-Cim([string]$Class, [string]$Namespace = 'root/cimv2', [string]$Filter = $null) {
    try {
        if ($Filter) { return @(Get-CimInstance -ClassName $Class -Namespace $Namespace -Filter $Filter -OperationTimeoutSec 25 -ErrorAction Stop) }
        return @(Get-CimInstance -ClassName $Class -Namespace $Namespace -OperationTimeoutSec 25 -ErrorAction Stop)
    } catch { return @() }
}
function Txt($v) { if ($null -eq $v) { return $null }; $t = ([string]$v).Trim(); if ($t -eq '') { return $null }; return $t }
function GB($bytes) { if ($null -eq $bytes) { return $null }; return [math]::Round([double]$bytes / 1GB, 1) }
function DateStr($d) { if ($null -eq $d) { return $null }; try { return ([datetime]$d).ToString('yyyy-MM-dd') } catch { return $null } }
function Count-Events([hashtable]$Filter) {
    try { return @(Get-WinEvent -FilterHashtable $Filter -MaxEvents 999 -ErrorAction Stop).Count } catch { return 0 }
}
function Last-Event([hashtable]$Filter) {
    try { $e = Get-WinEvent -FilterHashtable $Filter -MaxEvents 1 -ErrorAction Stop; return $e.TimeCreated.ToString('yyyy-MM-dd HH:mm') } catch { return $null }
}

# Runs a self-contained script block in its own runspace and gives up after N seconds,
# so a hanging driver or WMI provider can never freeze the whole test.
function Invoke-Timeout([scriptblock]$Block, [int]$Seconds = 25) {
    $ps = [powershell]::Create()
    [void]$ps.AddScript($Block.ToString())
    $h = $ps.BeginInvoke()
    if ($h.AsyncWaitHandle.WaitOne($Seconds * 1000)) {
        try { return @($ps.EndInvoke($h)) } finally { $ps.Dispose() }
    }
    try { [void]$ps.BeginStop($null, $null) } catch { }
    throw "Timed out after $Seconds seconds"
}

# ------------------------------------------------------ native benchmarks --
$BenchSource = @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Runtime.InteropServices;
using System.Threading;

public static class DTBench
{
    static volatile bool _stop;
    public static ulong Sink;

    // Live telemetry read by PowerShell while a background test runs.
    public static volatile string Phase = "";
    public static double Progress;
    public static double Live;
    public static volatile string Unit = "";
    public static double[] Result;
    public static string Error;
    public static volatile bool Cancel;
    static void CheckCancel() { if (Cancel) throw new Exception("Skipped"); }
    static Thread _worker;
    public static bool Busy { get { return _worker != null && _worker.IsAlive; } }
    static void Run(Func<double[]> f)
    {
        Result = null; Error = null; Progress = 0; Live = 0; Phase = ""; Unit = ""; Cancel = false;
        _worker = new Thread(() => { try { Result = f(); } catch (Exception e) { Error = e.Message; } });
        _worker.IsBackground = true;
        _worker.Start();
    }
    public static void StartMem(int mb) { Run(() => Mem(mb)); }
    public static void StartDisk(string path, int mb, int phaseMs, int randomMs) { Run(() => Disk(path, mb, phaseMs, randomMs)); }
    public static void StartNet(string url, int maxMs) { Run(() => Net(url, maxMs)); }
    public static void StartCpuSuite(int threads, int ms) { Run(() => CpuSuite(threads, ms)); }
    public static void StartMemSuite(int threads) { Run(() => MemSuite(threads)); }

    // Runs body(i) for i in [0, count) on all cores; returns when every item is done.
    static void ParFor(int count, Action<int> body)
    {
        int next = -1; Exception err = null;
        int n = Math.Max(1, Math.Min(Environment.ProcessorCount, count));
        Thread[] ts = new Thread[n];
        for (int t = 0; t < n; t++)
        {
            ts[t] = new Thread(() =>
            {
                try { int i; while ((i = Interlocked.Increment(ref next)) < count && !Cancel) body(i); }
                catch (Exception e) { err = e; }
            });
            ts[t].IsBackground = true; ts[t].Start();
        }
        foreach (Thread th in ts) th.Join();
        if (err != null) throw err;
        CheckCancel();
    }

    // ---- Processor workload suite: each kernel on one core, then on all cores.
    public static readonly string[] SuiteNames = { "Integer math", "Floating point", "Prime numbers", "Matrix multiply", "Data hashing", "Data compression", "Sorting" };
    static readonly string[] SuiteUnits = { "Mops/s", "Miter/s", "K/s", "GFLOPS", "MB/s", "MB/s", "M/s" };
    static readonly double[] SuiteDiv = { 1e6, 1e6, 1e3, 1e9, 1048576.0, 1048576.0, 1e6 };
    static Func<long> SuiteKernel(int k, int seed)
    {
        Random rnd = new Random(seed);
        switch (k)
        {
            case 0: { ulong x = (ulong)seed * 2654435761UL + 1; return () => { x = Work(x, 50000); Sink ^= x; return 50000; }; }
            case 1:
            {
                double jit = rnd.NextDouble() * 0.001;
                return () =>
                {
                    long it = 0;
                    for (int py = 0; py < 16; py++)
                        for (int px = 0; px < 64; px++)
                        {
                            double cr = -2.0 + px * 0.04 + jit, ci = -1.0 + py * 0.125, zr = 0, zi = 0; int n = 0;
                            while (n < 64 && zr * zr + zi * zi < 4.0) { double t = zr * zr - zi * zi + cr; zi = 2 * zr * zi + ci; zr = t; n++; }
                            it += n;
                        }
                    return it;
                };
            }
            case 2:
            {
                long start = 10000001 + (seed % 8) * 2000;
                return () =>
                {
                    long c = 0;
                    for (long n = start; n < start + 2000; n += 2)
                    {
                        bool p = true;
                        for (long d = 3; d * d <= n; d += 2) if (n % d == 0) { p = false; break; }
                        if (p) c++;
                    }
                    Sink ^= (ulong)c; return 1000;
                };
            }
            case 3:
            {
                const int N = 96;
                double[] ma = new double[N * N], mb = new double[N * N], mc = new double[N * N];
                for (int i = 0; i < ma.Length; i++) { ma[i] = rnd.NextDouble(); mb[i] = rnd.NextDouble(); }
                return () =>
                {
                    for (int i = 0; i < N; i++)
                        for (int k2 = 0; k2 < N; k2++)
                        {
                            double v = ma[i * N + k2]; int bo = k2 * N, co = i * N;
                            for (int j = 0; j < N; j++) mc[co + j] += v * mb[bo + j];
                        }
                    Sink ^= (ulong)mc[7];
                    return 2L * N * N * N;
                };
            }
            case 4:
            {
                byte[] b = new byte[1 << 20]; rnd.NextBytes(b);
                return () =>
                {
                    ulong h = 1469598103934665603UL;
                    for (int i = 0; i < b.Length; i += 8)
                    {
                        ulong w = BitConverter.ToUInt64(b, i);
                        h = (h ^ w) * 1099511628211UL;
                        h ^= h >> 29;
                    }
                    Sink ^= h;
                    return b.Length;
                };
            }
            case 5:
            {
                const string S = "the quick brown fox jumps over the lazy dog 0123456789 ";
                byte[] b = new byte[1 << 19];
                for (int i = 0; i < b.Length; i++) b[i] = (byte)S[(i * 7 + rnd.Next(4)) % S.Length];
                MemoryStream ms = new MemoryStream(1 << 20);
                return () => { ms.SetLength(0); using (DeflateStream d = new DeflateStream(ms, CompressionMode.Compress, true)) d.Write(b, 0, b.Length); return b.Length; };
            }
            default:
            {
                int[] src = new int[100000]; for (int i = 0; i < src.Length; i++) src[i] = rnd.Next();
                int[] w = new int[src.Length];
                return () => { Array.Copy(src, w, src.Length); Array.Sort(w); return src.Length; };
            }
        }
    }
    static double SuiteRun(int k, int threads, int ms)
    {
        long[] counters = new long[threads * 16];
        Func<long>[] kern = new Func<long>[threads];
        for (int t = 0; t < threads; t++) { kern[t] = SuiteKernel(k, t + 1); kern[t](); }
        _stop = false;
        Thread[] ts = new Thread[threads];
        Stopwatch sw = Stopwatch.StartNew();
        for (int t = 0; t < threads; t++)
        {
            int idx = t * 16; Func<long> f = kern[t];
            ts[t] = new Thread(() => { try { while (!_stop) { long u = f(); Interlocked.Add(ref counters[idx], u); } } catch { } });
            ts[t].IsBackground = true; ts[t].Priority = ThreadPriority.BelowNormal; ts[t].Start();
        }
        double rate = 0;
        while (sw.ElapsedMilliseconds < ms && !Cancel)
        {
            Thread.Sleep(50);
            long sum = 0; for (int t = 0; t < threads; t++) sum += Interlocked.Read(ref counters[t * 16]);
            rate = sum / sw.Elapsed.TotalSeconds;
            Live = rate / SuiteDiv[k];
        }
        _stop = true;
        foreach (Thread th in ts) th.Join(3000);
        CheckCancel();
        return rate / SuiteDiv[k];
    }
    // Returns [single0, multi0, single1, multi1, ...] in each kernel's display unit.
    public static double[] CpuSuite(int threads, int ms)
    {
        int n = SuiteNames.Length; double[] r = new double[n * 2];
        for (int k = 0; k < n; k++)
        {
            Unit = SuiteUnits[k];
            Phase = SuiteNames[k] + " - single core"; Progress = (2.0 * k) / (2 * n);
            try { r[2 * k] = SuiteRun(k, 1, ms); } catch (Exception) { if (Cancel) throw; r[2 * k] = -1; }
            Phase = SuiteNames[k] + " - all " + threads + " threads"; Progress = (2.0 * k + 1) / (2 * n);
            try { r[2 * k + 1] = SuiteRun(k, threads, ms); } catch (Exception) { if (Cancel) throw; r[2 * k + 1] = -1; }
        }
        Progress = 1;
        return r;
    }

    // ---- Memory bandwidth (GB/s, all cores) and latency (ns, pointer chasing)
    static double Bandwidth(int threads, int ms, long[] a, long[] b, int mode)
    {
        int per = a.Length / threads; long[] cnt = new long[threads * 16];
        _stop = false;
        Thread[] ts = new Thread[threads];
        Stopwatch sw = Stopwatch.StartNew();
        for (int t = 0; t < threads; t++)
        {
            int idx = t * 16, off = t * per;
            ts[t] = new Thread(() =>
            {
                long s = 0;
                try {
                while (!_stop)
                {
                    if (mode == 0) { for (int i = off; i < off + per; i++) s += a[i]; }
                    else if (mode == 1) { for (int i = off; i < off + per; i++) a[i] = i; }
                    else Array.Copy(a, off, b, off, per);
                    Interlocked.Add(ref cnt[idx], (long)per * 8);
                }
                } catch { }
                Sink ^= (ulong)s;
            });
            ts[t].IsBackground = true; ts[t].Start();
        }
        double res = 0;
        while (sw.ElapsedMilliseconds < ms && !Cancel)
        {
            Thread.Sleep(60);
            long sum = 0; for (int t = 0; t < threads; t++) sum += Interlocked.Read(ref cnt[t * 16]);
            res = sum / sw.Elapsed.TotalSeconds / 1073741824.0;
            Live = res;
        }
        _stop = true;
        foreach (Thread th in ts) th.Join(3000);
        CheckCancel();
        return res;
    }
    static double Latency(int bytes, int steps)
    {
        int n = bytes / 4, lines = Math.Max(2, n / 16);
        int[] next = new int[n];
        int[] order = new int[lines];
        for (int i = 0; i < lines; i++) order[i] = i;
        Random r = new Random(5);
        for (int i = lines - 1; i > 0; i--) { int j = r.Next(i + 1); int t = order[i]; order[i] = order[j]; order[j] = t; }
        for (int i = 0; i < lines; i++) next[order[i] * 16] = order[(i + 1) % lines] * 16;
        int p = order[0] * 16;
        for (int i = 0; i < lines; i++) p = next[p];
        CheckCancel();
        Stopwatch sw = Stopwatch.StartNew();
        for (int i = 0; i < steps; i++) p = next[p];
        double ns = sw.Elapsed.TotalMilliseconds * 1e6 / steps;
        Sink ^= (ulong)p;
        return ns;
    }
    // Returns [readGBs, writeGBs, copyGBs, latL1ns, latL2ns, latL3ns, latRAMns].
    public static double[] MemSuite(int threads)
    {
        int len = 16 * 1024 * 1024; long[] a = null, b = null;
        try { a = new long[len]; b = new long[len]; }
        catch (OutOfMemoryException) { len = 4 * 1024 * 1024; a = new long[len]; b = new long[len]; }
        for (int i = 0; i < len; i++) { a[i] = i; b[i] = 0; }
        double[] r = new double[7];
        Unit = "GB/s";
        Phase = "Read bandwidth"; Progress = 0.05; r[0] = Bandwidth(threads, 1500, a, b, 0);
        Phase = "Write bandwidth"; Progress = 0.25; r[1] = Bandwidth(threads, 1500, a, b, 1);
        Phase = "Copy bandwidth"; Progress = 0.45; r[2] = Bandwidth(threads, 1500, a, b, 2);
        a = null; b = null; GC.Collect();
        Unit = "ns";
        int[] sizes = { 16 * 1024, 128 * 1024, 2 * 1024 * 1024, 128 * 1024 * 1024 };
        string[] names = { "L1 cache latency", "L2 cache latency", "L3 cache latency", "Memory latency" };
        int[] steps = { 20000000, 20000000, 10000000, 3000000 };
        for (int i = 0; i < 4; i++)
        {
            Phase = names[i]; Progress = 0.65 + i * 0.08;
            try { r[3 + i] = Latency(sizes[i], steps[i]); } catch (OutOfMemoryException) { r[3 + i] = 0; }
            Live = r[3 + i];
        }
        GC.Collect();
        Progress = 1;
        return r;
    }

    // ---- RAM test patterns (8): solid, inverted, address, inverse address,
    // walking ones, walking zeros, checkerboard, pseudo-random.
    static long Pat(int p, long a)
    {
        switch (p)
        {
            case 0: return 0x5555555555555555L;
            case 1: return unchecked((long)0xAAAAAAAAAAAAAAAAUL);
            case 2: return a ^ 0x0F0F0F0F0F0F0F0FL;
            case 3: return ~a;
            case 4: return 1L << (int)(a & 63);
            case 5: return ~(1L << (int)(a & 63));
            case 6: return (a & 1) == 0 ? 0x5555555555555555L : unchecked((long)0xAAAAAAAAAAAAAAAAUL);
            default:
            {
                ulong z = (ulong)a + 0x9E3779B97F4A7C15UL;
                z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
                z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
                return (long)(z ^ (z >> 31));
            }
        }
    }
    public static readonly string[] PatNames = { "solid 01", "solid 10", "address", "inverse address", "walking ones", "walking zeros", "checkerboard", "random" };

    // Incremental CPU load: start workers, sample throughput, stop.
    static long[] _cc; static Thread[] _ct; static int _cn; static long _clast; static Stopwatch _csw; static double _clastT;
    public static void CpuStart(int threads)
    {
        _cn = threads; _cc = new long[threads * 16]; _stop = false; _ct = new Thread[threads];
        for (int t = 0; t < threads; t++)
        {
            int idx = t * 16;
            _ct[t] = new Thread(() =>
            {
                ulong x = (ulong)(idx + 88172645463325252L);
                while (!_stop) { x = Work(x, 100000); Interlocked.Increment(ref _cc[idx]); }
                Sink ^= x;
            });
            _ct[t].IsBackground = true; _ct[t].Priority = ThreadPriority.BelowNormal; _ct[t].Start();
        }
        _clast = 0; _clastT = 0; _csw = Stopwatch.StartNew();
    }
    public static double CpuSample()
    {
        long sum = 0;
        for (int t = 0; t < _cn; t++) sum += Interlocked.Read(ref _cc[t * 16]);
        double now = _csw.Elapsed.TotalSeconds;
        double r = (sum - _clast) * 0.1 / Math.Max(0.001, now - _clastT);
        _clast = sum; _clastT = now;
        return r;
    }
    public static void CpuStop() { _stop = true; if (_ct != null) foreach (Thread th in _ct) th.Join(2000); }

    static ulong Work(ulong x, int n)
    {
        for (int i = 0; i < n; i++)
        {
            x ^= x << 13; x ^= x >> 7; x ^= x << 17;
            x = x * 0x9E3779B97F4A7C15UL + (ulong)i;
        }
        return x;
    }

    // Runs `threads` busy workers for durationMs and returns throughput samples
    // (million iterations per second, all threads combined) every sampleMs.
    public static double[] Cpu(int threads, int durationMs, int sampleMs)
    {
        long[] counters = new long[threads * 16];
        _stop = false;
        Thread[] ts = new Thread[threads];
        for (int t = 0; t < threads; t++)
        {
            int idx = t * 16;
            ts[t] = new Thread(() =>
            {
                ulong x = (ulong)(idx + 88172645463325252L);
                while (!_stop)
                {
                    x = Work(x, 100000);
                    Interlocked.Increment(ref counters[idx]);
                }
                Sink ^= x;
            });
            ts[t].IsBackground = true;
            ts[t].Priority = ThreadPriority.BelowNormal;
            ts[t].Start();
        }
        List<double> samples = new List<double>();
        Stopwatch sw = Stopwatch.StartNew();
        long last = 0; double lastT = 0;
        while (sw.ElapsedMilliseconds < durationMs)
        {
            Thread.Sleep(sampleMs);
            long sum = 0;
            for (int t = 0; t < threads; t++) sum += Interlocked.Read(ref counters[t * 16]);
            double now = sw.Elapsed.TotalSeconds;
            samples.Add((sum - last) * 0.1 / (now - lastT));
            last = sum; lastT = now;
        }
        _stop = true;
        foreach (Thread th in ts) th.Join(2000);
        return samples.ToArray();
    }

    // Parallel pattern write/verify over `megabytes` of RAM with 8 patterns.
    // Returns [errors, testedMB, writeMBps, readMBps, patterns].
    public static double[] Mem(int megabytes)
    {
        const int ChunkLongs = 4 * 1024 * 1024; // 32 MB per chunk
        int chunks = Math.Max(1, megabytes / 32);
        List<long[]> arrs = new List<long[]>();
        try { for (int i = 0; i < chunks; i++) arrs.Add(new long[ChunkLongs]); }
        catch (OutOfMemoryException) { }
        if (arrs.Count == 0) throw new Exception("Unable to allocate test memory");
        int np = PatNames.Length;
        long errors = 0; int doneUnits = 0, total = arrs.Count * np * 2;
        double writeSec = 0, readSec = 0;
        Stopwatch sw = new Stopwatch();
        for (int p = 0; p < np; p++)
        {
            int pp = p;
            Phase = "Writing pattern " + (p + 1) + " of " + np + " (" + PatNames[p] + ")";
            sw.Restart();
            ParFor(arrs.Count, c =>
            {
                long[] a = arrs[c]; long baseAddr = (long)c * ChunkLongs;
                for (int i = 0; i < a.Length; i++) a[i] = Pat(pp, baseAddr + i);
                Progress = (double)Interlocked.Increment(ref doneUnits) / total;
            });
            writeSec += sw.Elapsed.TotalSeconds;
            Live = (double)arrs.Count * 32 / Math.Max(0.001, sw.Elapsed.TotalSeconds);
            Phase = "Verifying pattern " + (p + 1) + " of " + np + " (" + PatNames[p] + ")";
            sw.Restart();
            ParFor(arrs.Count, c =>
            {
                long[] a = arrs[c]; long baseAddr = (long)c * ChunkLongs; long e = 0;
                for (int i = 0; i < a.Length; i++) if (a[i] != Pat(pp, baseAddr + i)) e++;
                if (e > 0) Interlocked.Add(ref errors, e);
                Progress = (double)Interlocked.Increment(ref doneUnits) / total;
            });
            readSec += sw.Elapsed.TotalSeconds;
            Live = (double)arrs.Count * 32 / Math.Max(0.001, sw.Elapsed.TotalSeconds);
        }
        double mb = (double)arrs.Count * 32;
        arrs.Clear();
        GC.Collect();
        return new double[] { errors, mb, mb * np / writeSec, mb * np / readSec, np };
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateFileW(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool WriteFile(IntPtr h, IntPtr buf, uint n, out uint done, IntPtr ov);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool ReadFile(IntPtr h, IntPtr buf, uint n, out uint done, IntPtr ov);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetFilePointerEx(IntPtr h, long dist, out long newPos, uint method);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr h);

    // Unbuffered, write-through, time-boxed disk test on a single handle.
    // One handle (no close/reopen) avoids antivirus scanning the file between phases;
    // DELETE_ON_CLOSE removes it even if the process is interrupted.
    // Returns [seqWriteMBps, seqReadMBps, random4kIops, testedMB].
    public static double[] Disk(string path, int maxMB, int phaseMs, int randomMs)
    {
        const int Block = 4 * 1024 * 1024;
        const uint GR = 0x80000000, GW = 0x40000000, DEL = 0x00010000;
        const uint NO_BUFFERING = 0x20000000, WRITE_THROUGH = 0x80000000, DELETE_ON_CLOSE = 0x04000000;
        int maxBlocks = Math.Max(4, maxMB / 4);
        // Unbuffered I/O needs a sector-aligned buffer: over-allocate and align to 4 KB.
        IntPtr raw = Marshal.AllocHGlobal(Block + 4096);
        IntPtr buf = new IntPtr((raw.ToInt64() + 4095) & ~4095L);
        IntPtr h = new IntPtr(-1);
        try
        {
            byte[] rnd = new byte[Block];
            new Random(42).NextBytes(rnd);
            Marshal.Copy(rnd, 0, buf, Block);
            uint n; long pos;
            h = CreateFileW(path, GR | GW | DEL, 0, IntPtr.Zero, 2u, NO_BUFFERING | WRITE_THROUGH | DELETE_ON_CLOSE, IntPtr.Zero);
            if (h == new IntPtr(-1)) throw new Win32Exception(Marshal.GetLastWin32Error());

            Phase = "Sequential write"; Unit = "MB/s";
            Stopwatch sw = Stopwatch.StartNew();
            int written = 0;
            while (written < maxBlocks && (written < 4 || sw.ElapsedMilliseconds < phaseMs))
            {
                CheckCancel();
                if (!WriteFile(h, buf, Block, out n, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
                written++;
                Progress = Math.Min(1.0, Math.Max(written / (double)maxBlocks, sw.ElapsedMilliseconds / (double)phaseMs)) / 3;
                Live = written * 4.0 / Math.Max(0.001, sw.Elapsed.TotalSeconds);
            }
            double wSec = sw.Elapsed.TotalSeconds;

            Phase = "Sequential read";
            SetFilePointerEx(h, 0, out pos, 0);
            sw.Restart();
            int read = 0;
            while (read < written && (read < 4 || sw.ElapsedMilliseconds < phaseMs))
            {
                CheckCancel();
                if (!ReadFile(h, buf, Block, out n, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
                read++;
                Progress = 1.0 / 3 + Math.Min(1.0, Math.Max(read / (double)written, sw.ElapsedMilliseconds / (double)phaseMs)) / 3;
                Live = read * 4.0 / Math.Max(0.001, sw.Elapsed.TotalSeconds);
            }
            double rSec = sw.Elapsed.TotalSeconds;

            Phase = "Random 4K reads"; Unit = "IOPS";
            Random r = new Random(7);
            int slots = (int)((long)written * Block / 4096);
            long ops = 0;
            sw.Restart();
            while (sw.ElapsedMilliseconds < randomMs)
            {
                if (Cancel) break;
                SetFilePointerEx(h, (long)r.Next(0, slots) * 4096, out pos, 0);
                if (!ReadFile(h, buf, 4096, out n, IntPtr.Zero)) break;
                ops++;
                if ((ops & 127) == 0) { Progress = 2.0 / 3 + 0.233 * Math.Min(1.0, sw.ElapsedMilliseconds / (double)randomMs); Live = ops / Math.Max(0.001, sw.Elapsed.TotalSeconds); }
            }
            double iops = ops / Math.Max(0.001, sw.Elapsed.TotalSeconds);

            Phase = "Random 4K writes";
            long wops = 0; int wMs = Math.Max(1000, randomMs / 2);
            sw.Restart();
            while (sw.ElapsedMilliseconds < wMs)
            {
                if (Cancel) break;
                SetFilePointerEx(h, (long)r.Next(0, slots) * 4096, out pos, 0);
                if (!WriteFile(h, buf, 4096, out n, IntPtr.Zero)) break;
                wops++;
                if ((wops & 63) == 0) { Progress = 0.9 + 0.1 * Math.Min(1.0, sw.ElapsedMilliseconds / (double)wMs); Live = wops / Math.Max(0.001, sw.Elapsed.TotalSeconds); }
            }
            double wiops = wops / Math.Max(0.001, sw.Elapsed.TotalSeconds);
            return new double[] { written * 4.0 / wSec, read * 4.0 / rSec, iops, written * 4.0, wiops };
        }
        finally
        {
            if (h != new IntPtr(-1)) CloseHandle(h);
            Marshal.FreeHGlobal(raw);
            try { if (File.Exists(path)) File.Delete(path); } catch { }
        }
    }

    // Time-boxed HTTP download. Returns [Mbps, megabytes, seconds].
    public static double[] Net(string url, int maxMs)
    {
        Phase = "Connecting";
        HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
        req.Timeout = 8000; req.ReadWriteTimeout = 8000; req.UserAgent = "DesktopTest";
        using (WebResponse resp = req.GetResponse())
        using (Stream st = resp.GetResponseStream())
        {
            byte[] b = new byte[131072];
            long total = 0;
            Stopwatch sw = Stopwatch.StartNew();
            Phase = "Downloading";
            int k;
            while (sw.ElapsedMilliseconds < maxMs && (k = st.Read(b, 0, b.Length)) > 0)
            {
                CheckCancel();
                total += k;
                Live = total * 8.0 / 1e6 / Math.Max(0.001, sw.Elapsed.TotalSeconds);
                Progress = Math.Min(1.0, sw.ElapsedMilliseconds / (double)maxMs);
            }
            double sec = Math.Max(0.001, sw.Elapsed.TotalSeconds);
            if (total < 100000) throw new Exception("Download too small to measure");
            return new double[] { total * 8.0 / 1e6 / sec, total / 1e6, sec };
        }
    }
}
'@

$BenchReady = $false
$BenchError = $null
try { Add-Type -TypeDefinition $BenchSource -Language CSharp -IgnoreWarnings; $BenchReady = $true; Write-Log 'Benchmark engine ready' }
catch { $BenchError = $_.Exception.Message; $State.benchError = $BenchError; Write-Log ("Benchmark engine failed to load: " + $BenchError) }

function Set-Live([string]$Phase, $Value, [string]$Unit, $Progress, $Extra) {
    $o = [ordered]@{ phase = $Phase; value = $Value; unit = $Unit; progress = $Progress }
    if ($Extra) { foreach ($k in $Extra.Keys) { $o[$k] = $Extra[$k] } }
    $State.live = $o
    Save-State
}

function Test-Skip {
    if (Test-Path -LiteralPath $SkipPath) { try { Remove-Item -LiteralPath $SkipPath -Force } catch { }; return $true }
    return $false
}

function Watch-Bench([string]$Unit, [int]$TimeoutSec = 90) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $lastPhase = ''
    while ([DTBench]::Busy) {
        $ph = [string][DTBench]::Phase
        if ($ph -and $ph -ne $lastPhase) { Write-Log ("  " + $ph); $lastPhase = $ph }
        Update-Sensors
        $live = [double][DTBench]::Live
        if ([double]::IsNaN($live) -or [double]::IsInfinity($live)) { $live = 0 }
        $u = [string][DTBench]::Unit; if (-not $u) { $u = $Unit }
        $shown = if ([math]::Abs($live) -lt 100) { [math]::Round($live, 1) } else { [math]::Round($live) }
        Set-Live ([DTBench]::Phase) $shown $u ([math]::Round([double][DTBench]::Progress, 3)) $null
        if ((Test-Skip) -or $sw.Elapsed.TotalSeconds -gt $TimeoutSec) { [DTBench]::Cancel = $true }
        if ([DTBench]::Cancel -and $sw.Elapsed.TotalSeconds -gt $TimeoutSec + 15) { throw 'Test did not respond and was skipped' }
        Start-Sleep -Milliseconds 250
    }
    if ([DTBench]::Error) { throw [DTBench]::Error }
    return ,([DTBench]::Result)
}

function Get-Median([double[]]$v) {
    if (-not $v -or $v.Count -eq 0) { return 0 }
    $s = $v | Sort-Object
    return [double]$s[[int][math]::Floor(($s.Count - 1) / 2)]
}

function Get-ThermalC {
    $z = Get-Cim 'MSAcpi_ThermalZoneTemperature' 'root/wmi'
    $vals = @()
    foreach ($t in $z) {
        $c = [math]::Round($t.CurrentTemperature / 10 - 273.15, 1)
        if ($c -gt 5 -and $c -lt 120) { $vals += $c }
    }
    if ($vals.Count -eq 0) { return $null }
    return ($vals | Measure-Object -Maximum).Maximum
}

# Live sensor snapshot for the interface's telemetry bar (throttled to every 3 s).
$script:SensorsAt = [datetime]::MinValue
function Update-Sensors {
    if (((Get-Date) - $script:SensorsAt).TotalSeconds -lt 3) { return }
    $script:SensorsAt = Get-Date
    try { $State.sensors = [ordered]@{ tempC = (Get-ThermalC); clockMHz = (Get-CpuClock); at = (Get-Date).ToString('HH:mm:ss') } } catch { }
}

# Effective CPU clock in MHz (nominal frequency x current performance %).
function Get-CpuClock {
    $p = Get-Cim 'Win32_PerfFormattedData_Counters_ProcessorInformation' 'root/cimv2' "Name='_Total'" | Select-Object -First 1
    if (-not $p) { return $null }
    $f = [double]$p.ProcessorFrequency; $pct = [double]$p.PercentProcessorPerformance
    if ($f -le 0 -or $pct -le 0) { return $null }
    return [math]::Round($f * $pct / 100)
}

Save-State

# =============================================================== STEPS =====

Invoke-Step 'system' {
    $cs = (Get-Cim 'Win32_ComputerSystem') | Select-Object -First 1
    $os = (Get-Cim 'Win32_OperatingSystem') | Select-Object -First 1
    $bios = (Get-Cim 'Win32_BIOS') | Select-Object -First 1
    $bb = (Get-Cim 'Win32_BaseBoard') | Select-Object -First 1
    $enc = (Get-Cim 'Win32_SystemEnclosure') | Select-Object -First 1
    $cv = $null
    try { $cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction Stop } catch { }
    $uptime = $null
    if ($os -and $os.LastBootUpTime) { $uptime = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalHours, 1) }
    $osName = Txt $os.Caption
    $build = $null
    if ($cv) {
        $build = Txt $cv.DisplayVersion
        if (-not $build) { $build = Txt $cv.ReleaseId }
        if ($cv.CurrentBuild) { $osVer = "$($cv.CurrentBuild).$($cv.UBR)" }
    }
    # Windows 11 still reports "Windows 10" in some registry fields; Caption is reliable.
    $serial = Txt $bios.SerialNumber
    if ($serial -match '^(To be filled|Default string|System Serial Number|0+|None)') { $serial = $null }
    [ordered]@{
        computerName = $env:COMPUTERNAME
        manufacturer = Txt $cs.Manufacturer
        model        = Txt $cs.Model
        family       = Txt $cs.SystemFamily
        serial       = $serial
        motherboard  = Txt ("{0} {1}" -f $bb.Manufacturer, $bb.Product)
        biosVendor   = Txt $bios.Manufacturer
        biosVersion  = Txt $bios.SMBIOSBIOSVersion
        biosDate     = DateStr $bios.ReleaseDate
        os           = $osName
        osRelease    = $build
        osBuild      = $osVer
        architecture = Txt $os.OSArchitecture
        installDate  = DateStr $os.InstallDate
        uptimeHours  = $uptime
        chassis      = if ($enc -and $enc.ChassisTypes) { [int]$enc.ChassisTypes[0] } else { $null }
        domain       = Txt $cs.Domain
    }
}

Invoke-Step 'cpu' {
    $p = Get-Cim 'Win32_Processor'
    if ($p.Count -eq 0) { throw 'No processor information available' }
    $f = $p[0]
    [ordered]@{
        name           = (Txt $f.Name) -replace '\s+', ' '
        manufacturer   = Txt $f.Manufacturer
        sockets        = $p.Count
        cores          = [int](($p | Measure-Object NumberOfCores -Sum).Sum)
        threads        = [int](($p | Measure-Object NumberOfLogicalProcessors -Sum).Sum)
        maxClockMHz    = [int]$f.MaxClockSpeed
        currentClockMHz = [int]$f.CurrentClockSpeed
        l2KB           = [int]$f.L2CacheSize
        l3KB           = [int]$f.L3CacheSize
        socket         = Txt $f.SocketDesignation
        virtualization = $f.VirtualizationFirmwareEnabled
        loadPercent    = $f.LoadPercentage
        status         = Txt $f.Status
        temperatureC   = Get-ThermalC
    }
}

Invoke-Step 'memory' {
    $cs = (Get-Cim 'Win32_ComputerSystem') | Select-Object -First 1
    $os = (Get-Cim 'Win32_OperatingSystem') | Select-Object -First 1
    $mods = Get-Cim 'Win32_PhysicalMemory'
    $arr = Get-Cim 'Win32_PhysicalMemoryArray'
    $typeMap = @{ 20 = 'DDR'; 21 = 'DDR2'; 24 = 'DDR3'; 26 = 'DDR4'; 27 = 'LPDDR'; 28 = 'LPDDR2'; 29 = 'LPDDR3'; 30 = 'LPDDR4'; 34 = 'DDR5'; 35 = 'LPDDR5' }
    $modules = @($mods | ForEach-Object {
        $speed = $_.ConfiguredClockSpeed
        if (-not $speed) { $speed = $_.Speed }
        $type = $typeMap[[int]$_.SMBIOSMemoryType]
        [ordered]@{
            slot         = Txt $_.DeviceLocator
            capacityGB   = GB $_.Capacity
            speedMHz     = [int]$speed
            ratedMHz     = [int]$_.Speed
            type         = $type
            manufacturer = Txt $_.Manufacturer
            partNumber   = Txt $_.PartNumber
        }
    })
    $slots = 0
    foreach ($a in $arr) { $slots += [int]$a.MemoryDevices }
    $maxGB = $null
    foreach ($a in $arr) { if ($a.MaxCapacityEx) { $maxGB = [math]::Round($a.MaxCapacityEx / 1MB) } elseif ($a.MaxCapacity) { $maxGB = [math]::Round($a.MaxCapacity / 1MB) } }
    [ordered]@{
        totalGB     = GB $cs.TotalPhysicalMemory
        installedGB = [math]::Round((($mods | Measure-Object Capacity -Sum).Sum) / 1GB, 1)
        availableGB = if ($os) { [math]::Round($os.FreePhysicalMemory / 1MB, 1) } else { $null }
        slotsTotal  = $slots
        slotsUsed   = $modules.Count
        maxGB       = $maxGB
        modules     = $modules
    }
}

Invoke-Step 'storage' {
    $disks = @()
    $pairs = @()
    try {
        $pairs = Invoke-Timeout -Seconds 30 -Block {
            foreach ($d in @(Get-PhysicalDisk -ErrorAction Stop)) {
                $rel = $null
                try { $rel = $d | Get-StorageReliabilityCounter -ErrorAction Stop } catch { }
                [pscustomobject]@{ d = $d; rel = $rel }
            }
        }
    } catch { }
    $smart = Get-Cim 'MSStorageDriver_FailurePredictStatus' 'root/wmi'
    $predictFail = $false
    foreach ($s in $smart) { if ($s.PredictFailure) { $predictFail = $true } }
    foreach ($pair in $pairs) {
        $d = $pair.d; $rel = $pair.rel
        $disks += [ordered]@{
            name        = Txt $d.FriendlyName
            mediaType   = [string]$d.MediaType
            busType     = [string]$d.BusType
            sizeGB      = GB $d.Size
            health      = [string]$d.HealthStatus
            operational = (@($d.OperationalStatus) | ForEach-Object { [string]$_ }) -join ', '
            firmware    = Txt $d.FirmwareVersion
            serial      = Txt $d.SerialNumber
            temperatureC = if ($rel -and $rel.Temperature) { [int]$rel.Temperature } else { $null }
            wearPercent = if ($rel -and $null -ne $rel.Wear) { [int]$rel.Wear } else { $null }
            powerOnHours = if ($rel -and $rel.PowerOnHours) { [int]$rel.PowerOnHours } else { $null }
            readErrors  = if ($rel -and $null -ne $rel.ReadErrorsTotal) { [int64]$rel.ReadErrorsTotal } else { $null }
            writeErrors = if ($rel -and $null -ne $rel.WriteErrorsTotal) { [int64]$rel.WriteErrorsTotal } else { $null }
        }
    }
    if ($disks.Count -eq 0) {
        foreach ($d in (Get-Cim 'Win32_DiskDrive')) {
            $disks += [ordered]@{ name = Txt $d.Model; mediaType = Txt $d.MediaType; busType = Txt $d.InterfaceType; sizeGB = GB $d.Size; health = Txt $d.Status; operational = Txt $d.Status }
        }
    }
    $vols = @()
    try {
        foreach ($v in @(Invoke-Timeout -Seconds 20 -Block { Get-Volume -ErrorAction Stop } | Where-Object { $_.DriveLetter -and $_.DriveType -eq 'Fixed' } | Sort-Object DriveLetter)) {
            $vols += [ordered]@{
                letter     = [string]$v.DriveLetter
                label      = Txt $v.FileSystemLabel
                fileSystem = Txt $v.FileSystem
                sizeGB     = GB $v.Size
                freeGB     = GB $v.SizeRemaining
                health     = [string]$v.HealthStatus
                system     = ("$($v.DriveLetter):" -eq $env:SystemDrive)
            }
        }
    } catch { }
    $since = (Get-Date).AddDays(-30)
    [ordered]@{
        disks         = $disks
        volumes       = $vols
        smartPredictFailure = $predictFail
        diskErrors30d = Count-Events @{ LogName = 'System'; ProviderName = 'disk'; Id = 7, 51, 153; StartTime = $since }
        ntfsErrors30d = Count-Events @{ LogName = 'System'; ProviderName = 'Ntfs', 'Microsoft-Windows-Ntfs'; Level = 1, 2; StartTime = $since }
    }
}

Invoke-Step 'graphics' {
    $vram = @{}
    try {
        $base = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
        foreach ($k in (Get-ChildItem $base -ErrorAction Stop | Where-Object { $_.PSChildName -match '^\d{4}$' })) {
            $p = Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
            if ($p -and $p.DriverDesc) {
                $q = $p.'HardwareInformation.qwMemorySize'
                if ($q) { $vram[[string]$p.DriverDesc] = [double]$q }
            }
        }
    } catch { }
    $gpus = @((Get-Cim 'Win32_VideoController') | ForEach-Object {
        $mem = $vram[[string]$_.Name]
        if (-not $mem -and $_.AdapterRAM) { $mem = [double][uint32]$_.AdapterRAM }
        [ordered]@{
            name          = Txt $_.Name
            driverVersion = Txt $_.DriverVersion
            driverDate    = DateStr $_.DriverDate
            vramGB        = if ($mem) { [math]::Round($mem / 1GB, 1) } else { $null }
            resolution    = if ($_.CurrentHorizontalResolution) { "$($_.CurrentHorizontalResolution) x $($_.CurrentVerticalResolution)" } else { $null }
            refreshHz     = $_.CurrentRefreshRate
            status        = Txt $_.Status
            errorCode     = [int]$_.ConfigManagerErrorCode
        }
    })
    $monitors = @()
    $ids = Get-Cim 'WmiMonitorID' 'root/wmi'
    $params = Get-Cim 'WmiMonitorBasicDisplayParams' 'root/wmi'
    foreach ($m in $ids) {
        $dec = { param($a) if (-not $a) { return $null }; (($a | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) -join '').Trim() }
        $size = $null
        foreach ($p in $params) {
            if ($p.InstanceName -eq $m.InstanceName -and $p.MaxHorizontalImageSize -gt 0) {
                $size = [math]::Round([math]::Sqrt([math]::Pow($p.MaxHorizontalImageSize, 2) + [math]::Pow($p.MaxVerticalImageSize, 2)) / 2.54, 1)
            }
        }
        $monitors += [ordered]@{
            name         = & $dec $m.UserFriendlyName
            manufacturer = & $dec $m.ManufacturerName
            year         = $m.YearOfManufacture
            sizeInches   = $size
        }
    }
    [ordered]@{ gpus = $gpus; monitors = $monitors }
}

Invoke-Step 'audio' {
    $nameKey = '{a45c254e-df1c-4efd-8020-67d146a850e0},2'
    $adapterKey = '{b3f8fa53-0004-438e-9003-51a46e139bfc},6'
    function Get-Endpoints($flow) {
        $out = @()
        $root = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\$flow"
        try {
            foreach ($k in (Get-ChildItem $root -ErrorAction Stop)) {
                $state = (Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue).DeviceState
                $props = Get-ItemProperty (Join-Path $k.PSPath 'Properties') -ErrorAction SilentlyContinue
                if (-not $props) { continue }
                $n = $props.$nameKey; $a = $props.$adapterKey
                # DeviceState carries flag bits in the high word (e.g. 0x10000001); only the low nibble is the state.
                $st = switch ([int]([int64]$state -band 0xF)) { 1 { 'Active' } 2 { 'Disabled' } 4 { 'Not present' } 8 { 'Unplugged' } default { 'Unknown' } }
                if ($st -eq 'Not present') { continue }
                $out += [ordered]@{ name = Txt $n; adapter = Txt $a; state = $st }
            }
        } catch { }
        return ,$out
    }
    $cams = @()
    try {
        $cams = @(Get-PnpDevice -PresentOnly -ErrorAction Stop | Where-Object { $_.Class -eq 'Camera' -or $_.Class -eq 'Image' } | ForEach-Object { [ordered]@{ name = Txt $_.FriendlyName; status = [string]$_.Status } })
    } catch { }
    [ordered]@{
        controllers = @((Get-Cim 'Win32_SoundDevice') | ForEach-Object { [ordered]@{ name = Txt $_.Name; manufacturer = Txt $_.Manufacturer; status = Txt $_.Status } })
        outputs     = Get-Endpoints 'Render'
        inputs      = Get-Endpoints 'Capture'
        cameras     = $cams
    }
}

Invoke-Step 'network' {
    $adapters = @()
    try {
        foreach ($a in @(Get-NetAdapter -Physical -ErrorAction Stop)) {
            $kind = 'Ethernet'
            if ($a.NdisPhysicalMedium -eq 9 -or $a.InterfaceDescription -match 'Wi-?Fi|Wireless|802\.11|WLAN') { $kind = 'Wi-Fi' }
            elseif ($a.InterfaceDescription -match 'Bluetooth') { $kind = 'Bluetooth' }
            $ip = $null
            try { $ip = (Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction Stop | Select-Object -First 1).IPAddress } catch { }
            $adapters += [ordered]@{
                name        = Txt $a.Name
                description = Txt $a.InterfaceDescription
                kind        = $kind
                status      = [string]$a.Status
                linkSpeed   = Txt $a.LinkSpeed
                mac         = Txt $a.MacAddress
                ipv4        = $ip
            }
        }
    } catch {
        foreach ($a in (Get-Cim 'Win32_NetworkAdapter' -Filter 'PhysicalAdapter = TRUE')) {
            $adapters += [ordered]@{ name = Txt $a.NetConnectionID; description = Txt $a.Name; kind = 'Network'; status = if ($a.NetEnabled) { 'Up' } else { 'Down' }; linkSpeed = $null; mac = Txt $a.MACAddress }
        }
    }
    $wifi = $null
    try {
        $raw = (netsh wlan show interfaces) 2>$null
        if ($raw) {
            $sig = ($raw | Select-String '^\s*Signal\s*:\s*(\d+)%' | Select-Object -First 1)
            $radio = ($raw | Select-String '^\s*Radio type\s*:\s*(.+)$' | Select-Object -First 1)
            $rate = ($raw | Select-String '^\s*Receive rate \(Mbps\)\s*:\s*(.+)$' | Select-Object -First 1)
            if ($sig) {
                $wifi = [ordered]@{
                    signalPercent = [int]$sig.Matches[0].Groups[1].Value
                    radio         = if ($radio) { $radio.Matches[0].Groups[1].Value.Trim() } else { $null }
                    rateMbps      = if ($rate) { $rate.Matches[0].Groups[1].Value.Trim() } else { $null }
                }
            }
        }
    } catch { }
    $dnsOk = $false; $dnsMs = $null
    try {
        $sw = [Diagnostics.Stopwatch]::StartNew()
        [void][Net.Dns]::GetHostAddresses('www.microsoft.com')
        $dnsMs = $sw.ElapsedMilliseconds; $dnsOk = $true
    } catch { }
    $ping = New-Object Net.NetworkInformation.Ping
    $times = @(); $sent = 0
    foreach ($target in @('1.1.1.1', '8.8.8.8')) {
        for ($i = 0; $i -lt 4; $i++) {
            $sent++
            try { $r = $ping.Send($target, 1500); if ($r.Status -eq 'Success') { $times += [int]$r.RoundtripTime } } catch { }
        }
    }
    $httpOk = $false
    try {
        $c = New-Object Net.Sockets.TcpClient
        $ar = $c.BeginConnect('www.microsoft.com', 443, $null, $null)
        if ($ar.AsyncWaitHandle.WaitOne(3000) -and $c.Connected) { $httpOk = $true }
        $c.Close()
    } catch { }
    $clockDriftSec = $null
    try {
        $req = [Net.HttpWebRequest]::Create('https://www.microsoft.com/')
        $req.Method = 'HEAD'; $req.Timeout = 5000; $req.AllowAutoRedirect = $false
        $resp = $req.GetResponse()
        $dh = $resp.Headers['Date']; $resp.Close()
        if ($dh) {
            $server = [datetime]::ParseExact($dh, 'r', [Globalization.CultureInfo]::InvariantCulture)
            $clockDriftSec = [math]::Round(((Get-Date).ToUniversalTime() - $server).TotalSeconds)
        }
    } catch [Net.WebException] {
        try { $dh = $_.Exception.Response.Headers['Date']; if ($dh) { $server = [datetime]::ParseExact($dh, 'r', [Globalization.CultureInfo]::InvariantCulture); $clockDriftSec = [math]::Round(((Get-Date).ToUniversalTime() - $server).TotalSeconds) } } catch { }
    } catch { }
    $bt = $false
    try { $bt = @(Get-PnpDevice -Class Bluetooth -PresentOnly -ErrorAction Stop | Where-Object { $_.Status -eq 'OK' }).Count -gt 0 } catch { }
    [ordered]@{
        adapters      = $adapters
        wifi          = $wifi
        bluetooth     = $bt
        dnsOk         = $dnsOk
        dnsMs         = $dnsMs
        internet      = ($httpOk -or $times.Count -gt 0)
        latencyMs     = if ($times.Count) { [math]::Round(($times | Measure-Object -Average).Average) } else { $null }
        packetLossPct = [math]::Round(100 * ($sent - $times.Count) / $sent)
        clockDriftSec = $clockDriftSec
    }
}

Invoke-Step 'devices' {
    $codeMap = @{ 1 = 'Not configured correctly'; 3 = 'Driver may be corrupted'; 10 = 'Device cannot start'; 12 = 'Not enough free resources'; 14 = 'Restart required'; 18 = 'Drivers need reinstalling'; 19 = 'Registry configuration damaged'; 21 = 'Being removed'; 22 = 'Device is disabled'; 24 = 'Not present or not working'; 28 = 'Driver not installed'; 29 = 'Disabled by firmware'; 31 = 'Driver failed to load'; 32 = 'Driver service disabled'; 37 = 'Driver failed to initialize'; 39 = 'Driver corrupted or missing'; 43 = 'Stopped after reporting problems'; 45 = 'Not currently connected'; 52 = 'Driver signature not verified' }
    $problems = @((Get-Cim 'Win32_PnPEntity' -Filter 'ConfigManagerErrorCode <> 0') | Where-Object { [int]$_.ConfigManagerErrorCode -ne 45 } | ForEach-Object {
        $code = [int]$_.ConfigManagerErrorCode
        $desc = $codeMap[$code]; if (-not $desc) { $desc = "Error code $code" }
        [ordered]@{ name = if (Txt $_.Name) { Txt $_.Name } else { Txt $_.DeviceID }; class = Txt $_.PNPClass; code = $code; problem = $desc }
    })
    $usbCtl = @((Get-Cim 'Win32_USBController') | ForEach-Object { Txt $_.Name })
    $usbDev = @((Get-Cim 'Win32_PnPEntity' -Filter "PNPDeviceID LIKE 'USB\\VID%'") | Where-Object {
        $_.Name -and $_.Name -notmatch 'Hub|Composite|Root|Generic USB|USB Input Device'
    } | ForEach-Object { Txt $_.Name } | Sort-Object -Unique)
    $kb = @(); $mice = @()
    try {
        $kb = @(Get-PnpDevice -Class Keyboard -PresentOnly -ErrorAction Stop | Where-Object { $_.Status -eq 'OK' } | ForEach-Object { Txt $_.FriendlyName } | Sort-Object -Unique)
        $mice = @(Get-PnpDevice -Class Mouse -PresentOnly -ErrorAction Stop | Where-Object { $_.Status -eq 'OK' } | ForEach-Object { Txt $_.FriendlyName } | Sort-Object -Unique)
    } catch { }
    [ordered]@{
        problemDevices = $problems
        usbControllers = $usbCtl
        usbDevices     = $usbDev
        keyboards      = $kb
        mice           = $mice
    }
}

Invoke-Step 'thermals' {
    $zones = @()
    foreach ($t in (Get-Cim 'MSAcpi_ThermalZoneTemperature' 'root/wmi')) {
        $c = [math]::Round($t.CurrentTemperature / 10 - 273.15, 1)
        if ($c -gt 5 -and $c -lt 120) { $zones += [ordered]@{ name = ((Txt $t.InstanceName) -replace '^.*\\', '' -replace '_0$', ''); celsius = $c } }
    }
    $fans = @()
    foreach ($f in (Get-Cim 'Win32_Fan')) { $fans += [ordered]@{ name = (Txt $f.Name); status = (Txt $f.Status) } }
    $bats = @()
    foreach ($b in (Get-Cim 'Win32_Battery')) { $bats += [ordered]@{ name = (Txt $b.Name); chargePct = $b.EstimatedChargeRemaining; status = [int]$b.BatteryStatus } }
    $wear = $null; $designWh = $null; $fullWh = $null
    $ds = Get-Cim 'BatteryStaticData' 'root/wmi' | Select-Object -First 1
    $fc = Get-Cim 'BatteryFullChargedCapacity' 'root/wmi' | Select-Object -First 1
    if ($ds -and $fc -and $ds.DesignedCapacity -gt 0) {
        $designWh = [math]::Round($ds.DesignedCapacity / 1000, 1); $fullWh = [math]::Round($fc.FullChargedCapacity / 1000, 1)
        $wear = [math]::Max(0, [math]::Round(100 - 100 * $fc.FullChargedCapacity / $ds.DesignedCapacity))
    }
    $plan = $null
    try { $o = (& powercfg.exe /getactivescheme 2>$null) -join ' '; if ($o -match '\(([^)]+)\)\s*$') { $plan = $Matches[1] } } catch { }
    $cpu = (Get-Cim 'Win32_Processor') | Select-Object -First 1
    $idle = Get-CpuClock
    Start-Sleep -Milliseconds 600
    $idle2 = Get-CpuClock
    if ($idle2 -and (-not $idle -or $idle2 -lt $idle)) { $idle = $idle2 }
    $maxC = $null
    if ($zones.Count) { $maxC = ($zones | ForEach-Object { $_.celsius } | Measure-Object -Maximum).Maximum }
    [ordered]@{
        zones           = @($zones)
        maxC            = $maxC
        fans            = @($fans)
        batteries       = @($bats)
        batteryWearPct  = $wear
        batteryDesignWh = $designWh
        batteryFullWh   = $fullWh
        powerPlan       = $plan
        clockNominalMHz = if ($cpu) { $cpu.MaxClockSpeed } else { $null }
        clockIdleMHz    = $idle
    }
}

Invoke-Step 'health' {
    $since = (Get-Date).AddDays(-30)
    $kp = @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 41; StartTime = $since }
    $bc = @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WER-SystemErrorReporting'; Id = 1001; StartTime = $since }
    $wh = @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WHEA-Logger'; StartTime = $since }
    $whFatal = @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WHEA-Logger'; Level = 1, 2; StartTime = $since }
    $app = @{ LogName = 'Application'; ProviderName = 'Application Error'; Id = 1000; StartTime = $since }
    $lastUpdate = $null
    try {
        $lastUpdate = Last-Event @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WindowsUpdateClient'; Id = 19 }
        if ($lastUpdate) { $lastUpdate = $lastUpdate.Substring(0, 10) }
    } catch { }
    $os = (Get-Cim 'Win32_OperatingSystem') | Select-Object -First 1
    $bootSec = $null
    try {
        $be = Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Diagnostics-Performance/Operational'; Id = 100 } -MaxEvents 1 -ErrorAction Stop
        $bt = ([xml]$be.ToXml()).Event.EventData.Data | Where-Object { $_.Name -eq 'BootTime' } | Select-Object -First 1
        if ($bt) { $bootSec = [math]::Round([double]$bt.'#text' / 1000, 1) }
    } catch { }
    [ordered]@{
        bootTimeSec         = $bootSec
        periodDays          = 30
        unexpectedShutdowns = Count-Events $kp
        lastUnexpectedShutdown = Last-Event $kp
        blueScreens         = Count-Events $bc
        lastBlueScreen      = Last-Event $bc
        hardwareErrors      = Count-Events $wh
        hardwareErrorsFatal = Count-Events $whFatal
        appCrashes          = Count-Events $app
        lastUpdate          = $lastUpdate
        uptimeHours         = if ($os -and $os.LastBootUpTime) { [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalHours, 1) } else { $null }
    }
}

Invoke-Step 'integrity' {
    $dism = $null; $dismNote = $null
    if ($isAdmin) {
        try {
            $out = (Invoke-Timeout { (& dism.exe /English /Online /Cleanup-Image /CheckHealth 2>&1 | Out-String) } 90) -join "`n"
            if ($out -match 'No component store corruption detected') { $dism = 'Healthy' }
            elseif ($out -match 'not repairable') { $dism = 'Corrupted' }
            elseif ($out -match 'repairable') { $dism = 'Repairable' }
            else { $dism = 'Unknown'; $dismNote = (($out -split "`n" | Where-Object { $_.Trim() }) | Select-Object -Last 1) }
        } catch { $dism = 'Unknown'; $dismNote = $_.Exception.Message }
    }
    $reboot = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired')
    $memDiag = $null; $memDiagDate = $null
    try {
        $e = Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-MemoryDiagnostics-Results' } -MaxEvents 1 -ErrorAction Stop
        $memDiagDate = $e.TimeCreated.ToString('yyyy-MM-dd')
        if ($e.Id -eq 1101 -or $e.Id -eq 1201) { $memDiag = 'No errors' } elseif ($e.Id -eq 1102 -or $e.Id -eq 1202) { $memDiag = 'Errors found' } else { $memDiag = 'Completed' }
    } catch { }
    $trim = $null
    try { $o = (& fsutil.exe behavior query DisableDeleteNotify 2>$null) -join ' '; if ($o -match 'NTFS DisableDeleteNotify\s*=\s*(\d)') { $trim = ($Matches[1] -eq '0') } } catch { }
    $dirty = $null
    if ($isAdmin) { try { $o = (& fsutil.exe dirty query $env:SystemDrive 2>$null) -join ' '; if ($o -match 'NOT Dirty') { $dirty = $false } elseif ($o -match 'Dirty') { $dirty = $true } } catch { } }
    $pf = Get-Cim 'Win32_PageFileUsage' | Select-Object -First 1
    $startup = @(Get-Cim 'Win32_StartupCommand').Count
    $ws = Get-Cim 'Win32_WinSAT' | Select-Object -First 1
    $winsat = $null
    if ($ws -and $ws.WinSATAssessmentState -eq 1 -and $ws.CPUScore -gt 0) {
        $winsat = [ordered]@{ cpu = $ws.CPUScore; memory = $ws.MemoryScore; graphics = $ws.GraphicsScore; gaming = $ws.D3DScore; disk = $ws.DiskScore; base = $ws.WinSPRLevel }
    }
    $drv = @(Get-Cim 'Win32_PnPSignedDriver' 'root/cimv2' "DeviceClass='DISPLAY' OR DeviceClass='NET' OR DeviceClass='MEDIA' OR DeviceClass='SCSIADAPTER' OR DeviceClass='HDC'")
    $oldDrivers = 0
    foreach ($d in $drv) { try { if ($d.DriverDate -and ((Get-Date) - $d.DriverDate).TotalDays -gt 365 * 5) { $oldDrivers++ } } catch { } }
    [ordered]@{
        componentStore  = $dism
        componentNote   = $dismNote
        pendingReboot   = [bool]$reboot
        memoryDiagnostic = $memDiag
        memoryDiagnosticDate = $memDiagDate
        trimEnabled     = $trim
        volumeDirty     = $dirty
        pageFileMB      = if ($pf) { $pf.AllocatedBaseSize } else { $null }
        pageFilePeakMB  = if ($pf) { $pf.PeakUsage } else { $null }
        startupPrograms = $startup
        winsat          = $winsat
        driversChecked  = $drv.Count
        driversOlder5y  = $oldDrivers
    }
}

Invoke-Step 'security' {
    $tpm = $null
    $t = (Get-Cim 'Win32_Tpm' 'root/cimv2/Security/MicrosoftTpm') | Select-Object -First 1
    if ($t) {
        $ver = $null
        if ($t.SpecVersion) { $ver = ([string]$t.SpecVersion).Split(',')[0].Trim() }
        $tpm = [ordered]@{ present = $true; enabled = [bool]$t.IsEnabled_InitialValue; version = $ver }
    } elseif ($isAdmin) {
        $tpm = [ordered]@{ present = $false; enabled = $false; version = $null }
    }
    $secureBoot = $null; $firmware = $null
    try { $secureBoot = [bool](Confirm-SecureBootUEFI -ErrorAction Stop); $firmware = 'UEFI' }
    catch {
        if ($_.Exception.Message -match 'not supported') { $firmware = 'Legacy BIOS'; $secureBoot = $false }
    }
    if (-not $firmware) {
        try {
            $pe = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control' -ErrorAction Stop).PEFirmwareType
            if ($pe -eq 2) { $firmware = 'UEFI' } elseif ($pe -eq 1) { $firmware = 'Legacy BIOS' }
        } catch { }
    }
    $def = $null
    try {
        $m = Get-MpComputerStatus -ErrorAction Stop
        $def = [ordered]@{ antivirus = [bool]$m.AntivirusEnabled; realtime = [bool]$m.RealTimeProtectionEnabled; signatureAgeDays = [int]$m.AntivirusSignatureAge }
    } catch { }
    $av = @((Get-Cim 'AntiVirusProduct' 'root/SecurityCenter2') | ForEach-Object { Txt $_.displayName })
    $fw = $null
    try { $fw = @(Get-NetFirewallProfile -ErrorAction Stop | Where-Object { -not $_.Enabled }).Count -eq 0 } catch { }
    $bl = $null
    try { $b = Get-BitLockerVolume -MountPoint $env:SystemDrive -ErrorAction Stop; $bl = [string]$b.ProtectionStatus } catch { }
    $act = $null
    $lic = (Get-Cim 'SoftwareLicensingProduct' 'root/cimv2' "ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL") | Select-Object -First 1
    if ($lic) { $act = switch ([int]$lic.LicenseStatus) { 1 { 'Activated' } 0 { 'Unlicensed' } 2 { 'Grace period' } 3 { 'Grace period' } 5 { 'Notification mode' } default { 'Not activated' } } }
    [ordered]@{
        tpm        = $tpm
        secureBoot = $secureBoot
        firmware   = $firmware
        defender   = $def
        antivirus  = $av
        firewall   = $fw
        bitlocker  = $bl
        activation = $act
    }
}

Invoke-Step 'cpusuite' {
    if (-not $BenchReady) { throw "Benchmark engine unavailable: $BenchError" }
    $threads = [Environment]::ProcessorCount
    [DTBench]::StartCpuSuite($threads, 1200)
    $r = Watch-Bench 'score' 300
    $names = [DTBench]::SuiteNames
    $units = @('Mops/s', 'Miter/s', 'K/s', 'GFLOPS', 'MB/s', 'MB/s', 'M/s')
    $ref = @(1500, 700, 5000, 4, 3000, 120, 60)
    $tests = @(); $logSum = 0; $nOk = 0
    for ($k = 0; $k -lt $names.Count; $k++) {
        $one = [double]$r[2 * $k]; $all = [double]$r[2 * $k + 1]
        if ($one -lt 0 -or $all -lt 0) { $tests += [ordered]@{ name = $names[$k]; unit = $units[$k]; single = $null; multi = $null; scaling = $null; unavailable = $true }; continue }
        $tests += [ordered]@{ name = $names[$k]; unit = $units[$k]; single = [math]::Round($one, 1); multi = [math]::Round($all, 1); scaling = if ($one -gt 0) { [math]::Round($all / $one, 1) } else { $null } }
        if ($all -gt 0) { $logSum += [math]::Log($all / $ref[$k]); $nOk++ }
    }
    $score = if ($nOk) { [math]::Round(1000 * [math]::Exp($logSum / $nOk)) } else { $null }
    $sc = @($tests | Where-Object { $_.scaling } | ForEach-Object { $_.scaling })
    [ordered]@{
        threads    = $threads
        score      = $score
        avgScaling = if ($sc.Count) { [math]::Round(($sc | Measure-Object -Average).Average, 1) } else { $null }
        tests      = @($tests)
    }
}

Invoke-Step 'cpubench' {
    if (-not $BenchReady) { throw "Benchmark engine unavailable: $BenchError" }
    $threads = [Environment]::ProcessorCount
    $tempBefore = Get-ThermalC
    $Dur = 30
    $clockIdle = Get-CpuClock
    $boost = $null
    $singles = @()
    Write-Log '  Single-core performance'
    [DTBench]::CpuStart(1)
    try {
        for ($i = 0; $i -lt 6; $i++) {
            Start-Sleep -Milliseconds 500
            $v = [DTBench]::CpuSample(); $singles += $v
            if ($i -eq 3) { $boost = Get-CpuClock }
            Set-Live 'Single-core performance' ([math]::Round($v)) 'Mops/s' ([math]::Round(($i + 1) / ($Dur + 6), 3)) @{ threads = 1; total = $Dur }
        }
    } finally { [DTBench]::CpuStop() }
    $single = Get-Median (@($singles | Select-Object -Skip 1))
    $samples = @(); $clocks = @(); $temps = @()
    $temp = $tempBefore
    Write-Log "  Full load on $threads threads for $Dur seconds"
    [DTBench]::CpuStart($threads)
    try {
        for ($i = 0; $i -lt $Dur; $i++) {
            Update-Sensors
            if (Test-Skip) { break }
            Start-Sleep -Milliseconds 1000
            $v = [DTBench]::CpuSample(); $samples += $v
            if ($i % 2 -eq 1) { $ck = Get-CpuClock; if ($ck) { $clocks += $ck } }
            if ($i % 5 -eq 4) { $t = Get-ThermalC; if ($null -ne $t) { $temp = $t; $temps += $t } }
            Set-Live "Full load on $threads threads" ([math]::Round($v)) 'Mops/s' ([math]::Round((6 + $i + 1) / ($Dur + 6), 3)) @{ threads = $threads; total = $Dur; samples = @($samples | ForEach-Object { [math]::Round($_) }); temperatureC = $temp; clockMHz = if ($clocks.Count) { $clocks[-1] } else { $null } }
        }
    } finally { [DTBench]::CpuStop() }
    if ($samples.Count -lt 3) { throw 'Skipped' }
    $tempAfter = Get-ThermalC
    if ($null -eq $tempAfter) { $tempAfter = $temp }
    $first = Get-Median (@($samples | Select-Object -First 3))
    $last = Get-Median (@($samples | Select-Object -Last 3))
    $min = ($samples | Measure-Object -Minimum).Minimum
    $sustain = if ($first -gt 0) { [math]::Round(100 * $last / $first) } else { $null }
    $clkLoad = $null; $clkMin = $null; $clkDrop = $null
    if ($clocks.Count -ge 3) {
        $clkLoad = Get-Median $clocks
        $clkMin = ($clocks | Measure-Object -Minimum).Minimum
        $third = [math]::Max(1, [math]::Floor($clocks.Count / 3))
        $c1 = Get-Median (@($clocks | Select-Object -First $third)); $c3 = Get-Median (@($clocks | Select-Object -Last $third))
        if ($c1 -gt 0) { $clkDrop = [math]::Round(100 - 100 * $c3 / $c1) }
    }
    [ordered]@{
        clockIdleMHz   = $clockIdle
        clockBoostMHz  = $boost
        clockLoadMHz   = $clkLoad
        clockMinMHz    = $clkMin
        clockDropPct   = $clkDrop
        clockSamples   = @($clocks)
        tempMaxC       = if ($temps.Count) { ($temps | Measure-Object -Maximum).Maximum } else { $tempAfter }
        threads        = $threads
        singleScore    = [math]::Round($single)
        multiScore     = [math]::Round($first)
        sustainedScore = [math]::Round($last)
        sustainedPct   = $sustain
        scaling        = if ($single -gt 0) { [math]::Round($first / $single, 1) } else { $null }
        durationSec    = $samples.Count
        stable         = ($min -gt 0)
        tempBeforeC    = $tempBefore
        tempAfterC     = $tempAfter
        samples        = @($samples | ForEach-Object { [math]::Round($_) })
    }
}

Invoke-Step 'memsuite' {
    if (-not $BenchReady) { throw "Benchmark engine unavailable: $BenchError" }
    [DTBench]::StartMemSuite([Environment]::ProcessorCount)
    $r = Watch-Bench 'GB/s' 240
    [ordered]@{
        readGBs  = [math]::Round($r[0], 1)
        writeGBs = [math]::Round($r[1], 1)
        copyGBs  = [math]::Round($r[2], 1)
        latL1ns  = [math]::Round($r[3], 1)
        latL2ns  = [math]::Round($r[4], 1)
        latL3ns  = [math]::Round($r[5], 1)
        latRamNs = [math]::Round($r[6], 1)
    }
}

Invoke-Step 'membench' {
    if (-not $BenchReady) { throw "Benchmark engine unavailable: $BenchError" }
    $os = (Get-Cim 'Win32_OperatingSystem') | Select-Object -First 1
    $freeMB = if ($os) { [math]::Floor($os.FreePhysicalMemory / 1024) } else { 2048 }
    # Stay well inside free RAM so Windows never has to page during the test.
    $mb = [int][math]::Max(128, [math]::Min(4096, [math]::Floor($freeMB * 0.40)))
    [DTBench]::StartMem($mb)
    $r = Watch-Bench 'MB/s' 900
    [ordered]@{
        errors    = [int64]$r[0]
        testedMB  = [int]$r[1]
        writeMBps = [int]$r[2]
        readMBps  = [int]$r[3]
        patterns  = [int]$r[4]
        patternNames = @([DTBench]::PatNames)
    }
}

Invoke-Step 'diskbench' {
    if (-not $BenchReady) { throw "Benchmark engine unavailable: $BenchError" }
    $sysDrive = if ($env:SystemDrive) { $env:SystemDrive } else { 'C:' }
    $drive = Get-PSDrive -Name $sysDrive.TrimEnd(':') -ErrorAction SilentlyContinue
    $freeGB = if ($drive -and $drive.Free) { $drive.Free / 1GB } else { 5 }
    if ($freeGB -lt 1.5) { throw 'Not enough free space on the system drive for a speed test' }
    $mb = if ($freeGB -gt 8) { 1024 } else { 256 }
    # Several candidate folders on the system drive: security software can block one of them.
    $dirs = @($env:TEMP, [IO.Path]::GetTempPath(), $env:LOCALAPPDATA, $env:ProgramData, (Join-Path $sysDrive '')) | Where-Object { $_ } | Select-Object -Unique
    $r = $null; $err = $null; $used = $null
    foreach ($d in $dirs) {
        if (-not (Test-Path -LiteralPath $d)) { continue }
        $target = Join-Path $d ("dt_speed_{0}.bin" -f ([guid]::NewGuid().ToString('N').Substring(0, 8)))
        Write-Log "  Test file: $target ($mb MB max)"
        try { [DTBench]::StartDisk($target, $mb, 6000, 4000); $r = Watch-Bench 'MB/s' 240; $used = $d; break }
        catch { $err = $_.Exception.Message; Write-Log "  Location failed: $err" }
    }
    if (-not $r) { throw "Storage test could not write a test file: $err" }
    [ordered]@{
        drive        = $sysDrive
        location     = $used
        seqWriteMBps = [int]$r[0]
        seqReadMBps  = [int]$r[1]
        random4kIops = [int]$r[2]
        random4kWriteIops = [int]$r[4]
        random4kReadMBps  = [math]::Round($r[2] * 4 / 1024, 1)
        random4kWriteMBps = [math]::Round($r[4] * 4 / 1024, 1)
        testedMB     = [int]$r[3]
    }
}

Invoke-Step 'netbench' {
    $net = $State.results['network']
    if (-not $net -or -not $net.internet) { return [ordered]@{ skipped = 'No internet connection' } }
    if (-not $BenchReady) { throw "Benchmark engine unavailable: $BenchError" }
    $urls = @('https://speed.cloudflare.com/__down?bytes=200000000', 'https://proof.ovh.net/files/100Mb.dat', 'https://ash-speed.hetzner.com/100MB.bin', 'http://speedtest.tele2.net/100MB.zip')
    $r = $null; $err = $null
    foreach ($u in $urls) {
        try { [DTBench]::StartNet($u, 8000); $r = Watch-Bench 'Mbps' 60; break } catch { $err = $_.Exception.Message }
    }
    if (-not $r) { throw "Speed test server unreachable: $err" }
    [ordered]@{
        downloadMbps = [math]::Round($r[0], 1)
        megabytes    = [math]::Round($r[1], 1)
        seconds      = [math]::Round($r[2], 1)
    }
}

$State.done = $true
$State.finished = (Get-Date).ToString('o')
$State.current = 'Complete'
$State.progress = 100
$State.live = $null
Save-State
Start-Sleep -Milliseconds 400
Save-State

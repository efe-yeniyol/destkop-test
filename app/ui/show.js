/* Desktop Test - full-screen show: intro, live system scan, visual + guided tests, finale */
(() => {
'use strict';
const { App, api, sleep, esc, arr, has, fmt, gb, plural, deviceName, prepareReport, saveReport, show } = window.DT;
const $ = (s, el = document) => el.querySelector(s);
const root = document.documentElement;
const DPR = Math.min(2, window.devicePixelRatio || 1);

// ---------------------------------------------------------------- basics
const accent = (c) => root.style.setProperty('--accent', c);
const hud = (label, step) => { $('#hud-label').textContent = label; $('#hud-step').textContent = step || ''; };
function scene(id) { document.querySelectorAll('.scene').forEach(s => s.classList.toggle('on', s.id === id)); }
function retrigger(el, cls = 'anim-in') { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const until = (t) => sleep(Math.max(0, t - Date.now()));
const finite = (v) => (typeof v === 'number' && isFinite(v)) ? v : 0;

// Exit button (click twice)
$('#hud-exit').addEventListener('click', (e) => {
  const b = e.currentTarget;
  if (!b.classList.contains('confirm')) {
    b.classList.add('confirm'); b.textContent = 'Click again to exit';
    clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove('confirm'); b.textContent = '✕'; }, 3000);
    return;
  }
  document.body.innerHTML = '<div style="position:fixed;inset:0;background:#000"></div>';
  api('/api/exit', {}).catch(() => {});
});

// Skippable waits (Space / click = next, Esc = jump ahead)
let skipOne = false, skipAll = false;
async function swait(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (skipOne || skipAll) { skipOne = false; return; } await sleep(40); }
}

// ------------------------------------------------------------ server poll
// Never awaits forever: api() aborts after 4 s and the loop always reschedules.
let S = null, polling = true, lastPollOk = Date.now();
async function poll() {
  try { const r = await api('/api/state'); if (r) { S = r; lastPollOk = Date.now(); } } catch (e) { }
  if (polling) setTimeout(poll, 350);
}

// ------------------------------------------------------------------ audio
let actx = null, master = null, outAnalyser = null;
function ctx() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = 1;
    outAnalyser = actx.createAnalyser(); outAnalyser.fftSize = 512; outAnalyser.smoothingTimeConstant = 0.75;
    master.connect(outAnalyser); outAnalyser.connect(actx.destination);
  }
  return actx;
}
function tone(pan, kind) {
  const c = ctx(); c.resume();
  const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
  if (out.pan) out.pan.value = pan;
  out.connect(master);
  const now = c.currentTime;
  if (kind === 'sweep') {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, now); o.frequency.exponentialRampToValueAtTime(6000, now + 3.2);
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.35, now + 0.1); g.gain.setValueAtTime(0.35, now + 3.0); g.gain.linearRampToValueAtTime(0, now + 3.3);
    o.connect(g).connect(out); o.start(now); o.stop(now + 3.4);
    return;
  }
  const notes = kind === 'blip' ? [880, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => {
    const o = c.createOscillator(), g = c.createGain(), t = now + i * (kind === 'blip' ? 0.09 : 0.16);
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(kind === 'blip' ? 0.2 : 0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(g).connect(out); o.start(t); o.stop(t + 1);
  });
}

// ------------------------------------------------------------- ask overlay
function ask({ title, sub, opts, extra = [], center = false, keys = true }) {
  return new Promise(res => {
    const el = $('#ask');
    el.className = 'ask' + (center ? ' center' : '');
    el.hidden = false;
    $('#ask-title').textContent = title;
    $('#ask-sub').textContent = sub || '';
    $('#ask-opts').innerHTML = opts.map(([v, label], i) => `<button class="ask-opt ${v}" data-v="${v}"><span>${esc(label)}</span>${keys ? `<kbd>PRESS ${i + 1}</kbd>` : ''}</button>`).join('');
    $('#ask-extra').innerHTML = extra.map(([v, label]) => `<button class="ask-link" data-v="${v}">${esc(label)}</button>`).join('');
    const done = (v) => {
      el.hidden = true; window.removeEventListener('keydown', key, true);
      const o = opts.find(x => x[0] === v);
      res({ v, label: o ? o[1] : v });
    };
    const key = (e) => { if (!keys) return; const n = parseInt(e.key, 10); if (n >= 1 && n <= opts.length) { e.preventDefault(); e.stopPropagation(); done(opts[n - 1][0]); } };
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => done(b.dataset.v)));
    window.addEventListener('keydown', key, true);
  });
}

// ================================================================= INTRO ==
function gpuName() {
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    let n = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    n = String(n || '').replace(/^ANGLE \((.*)\)$/, '$1').split(',').map(x => x.trim()).filter(x => x && !/^(Direct3D|D3D|vs_|ps_|0x)/i.test(x))[1] || String(n || '');
    return n.replace(/\s*\(0x[0-9a-f]+\)/ig, '').replace(/Direct3D.*$/i, '').trim();
  } catch (e) { return ''; }
}
async function intro() {
  const sc = $('#sc-intro');
  scene('sc-intro'); $('#hud').classList.add('hidden');
  const con = $('#ix-console');
  const line = (k, v, cls = 'v') => {
    const d = document.createElement('div');
    d.innerHTML = `<span class="k">${esc(new Date().toTimeString().slice(0, 8))}</span>  ${esc(k)}${v != null ? ` <span class="${cls}">${esc(v)}</span>` : ''}`;
    con.appendChild(d); while (con.children.length > 7) con.removeChild(con.firstChild);
  };
  const ring = (p, t) => { $('#ix-ring').style.strokeDashoffset = String(119.4 * (1 - p)); if (t) $('#ix-ready-t').textContent = t; };

  await sleep(500);
  $('#intro-dot').classList.add('on');                       // the dot, top-left
  await sleep(1500);
  $('#ix-line').classList.add('draw');                        // a line of light out of the dot
  await sleep(1050);
  $('#ix-line').classList.add('sweep'); sc.classList.add('lit');   // ...sweeps down and lights the scene
  $('#intro-dot').style.opacity = 0;
  await sleep(700);
  $('#ix-eyebrow').classList.add('on');
  const title = $('#ix-title');
  title.innerHTML = [...'Desktop Test'].map(c => c === ' ' ? '<span class="sp"></span>' : `<span class="ch">${esc(c)}</span>`).join('');
  const chars = [...title.querySelectorAll('.ch')];
  for (const c of chars) { c.classList.add('on'); await sleep(70); }
  await sleep(500);
  title.classList.add('shine');
  $('#ix-sub').classList.add('on');
  await sleep(500);
  const st = $('#ix-stats'); st.classList.add('on');
  st.querySelectorAll('b').forEach(b => {
    const n = +b.dataset.n, t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 1100); b.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  $('#ix-ready').classList.add('on');

  // Boot console: what the browser can see right away, then the engine status.
  const lines = [
    ['Display', `${screen.width} × ${screen.height} @ ${Math.round((window.devicePixelRatio || 1) * 100)}%`],
    ['Logical processors', String(navigator.hardwareConcurrency || '?')],
    ['Graphics', gpuName() || 'detecting'],
    ['Diagnostics engine', null],
  ];
  for (let i = 0; i < lines.length; i++) {
    const [k, v] = lines[i];
    if (v === null) {
      const t0 = Date.now();
      while (!(S && S.state) && Date.now() - t0 < 2500) await sleep(100);
      if (S && S.state) line(k, S.state.elevated ? 'online · full hardware access' : 'online · standard access', 'ok');
      else line(k, 'starting · waiting for permission', 'v');
    } else line(k, v);
    ring((i + 1) / (lines.length + 1), 'Initializing');
    await sleep(420);
  }
  const sys = S && S.state && S.state.results && S.state.results.system;
  if (sys && (sys.model || sys.manufacturer)) { line('System', [sys.manufacturer, sys.model].filter(Boolean).join(' ')); await sleep(380); }
  line('Test plan', '18 automated · 12 guided', 'ok');
  ring(1, 'Ready');
  await sleep(1500);
  sc.classList.add('out');
  await sleep(1000);
  $('#hud').classList.remove('hidden');
}

// ====================================================== LIVE TELEMETRY ==
// Top strip on the scan: CPU load, clock, temperature, memory, network, elapsed,
// each with a sparkline, plus the engine log streaming in the side panel.
const TL = { on: false, t0: 0, hist: { cpu: [], clk: [], tmp: [], mem: [], net: [] }, last: null, logKey: '', timer: null, logTimer: null };
function spark(cell, data, max, color) {
  const cv = cell.querySelector('.spark'); if (!cv) return;
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  if (cv.width !== Math.round(w * DPR)) { cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR); }
  const g = cv.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, w, h);
  const pts = data.filter(v => v != null); if (pts.length < 2) return;
  const mx = Math.max(max || 0, ...pts) || 1, n = 40;
  const xy = data.slice(-n).map((v, i, a) => [w * (i + n - a.length) / (n - 1), v == null ? null : h - 2 - (h - 6) * Math.min(1, v / mx)]).filter(p => p[1] != null);
  const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, color + '55'); grad.addColorStop(1, color + '00');
  g.beginPath(); xy.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.lineTo(xy[xy.length - 1][0], h); g.lineTo(xy[0][0], h); g.closePath(); g.fillStyle = grad; g.fill();
  g.beginPath(); xy.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.strokeStyle = color; g.lineWidth = 1.5; g.stroke();
}
function setCell(id, val, unit, cls) {
  const c = $('#' + id); if (!c) return c;
  c.querySelector('.tv b').textContent = val; if (unit != null) c.querySelector('.tv em').textContent = unit;
  c.classList.remove('hot', 'crit', 'na'); if (cls) c.classList.add(cls);
  return c;
}
function push(a, v) { a.push(v); while (a.length > 40) a.shift(); }
async function teleTick() {
  if (!TL.on) return;
  let t = null;
  try { t = await api('/api/telemetry', undefined, 2500); } catch (e) { }
  const sen = (S && S.state && S.state.sensors) || {};
  const H = TL.hist;
  if (t && t.ok) TL.last = t;
  t = TL.last || {};
  const cpu = t.cpu >= 0 ? t.cpu : null;
  const clk = sen.clockMHz > 0 ? sen.clockMHz : (t.mhz > 0 ? t.mhz : null);
  const tmp = sen.tempC > 0 ? sen.tempC : null;
  const net = t.rxBps >= 0 ? (t.rxBps * 8 / 1e6) : null;
  push(H.cpu, cpu); push(H.clk, clk); push(H.tmp, tmp); push(H.mem, t.memPct >= 0 ? t.memPct : null); push(H.net, net);
  spark(setCell('tc-cpu', cpu == null ? '--' : Math.round(cpu), '%', cpu == null ? 'na' : ''), H.cpu, 100, '#0a84ff');
  spark(setCell('tc-clk', clk == null ? '--' : (clk / 1000).toFixed(2), 'GHz', clk == null ? 'na' : ''), H.clk, t.maxMhz > 0 ? t.maxMhz * 1.3 : 0, '#bf5af2');
  spark(setCell('tc-tmp', tmp == null ? 'n/a' : Math.round(tmp), tmp == null ? '' : '°C', tmp == null ? 'na' : (tmp >= 95 ? 'crit' : tmp >= 85 ? 'hot' : '')), H.tmp, 100, '#ff9f0a');
  spark(setCell('tc-mem', t.memUsedGB >= 0 ? fmt(t.memUsedGB, 1) : '--', t.memTotalGB > 0 ? `/ ${fmt(t.memTotalGB, 0)} GB` : 'GB', t.memUsedGB >= 0 ? (t.memPct >= 92 ? 'hot' : '') : 'na'), H.mem, 100, '#30d158');
  spark(setCell('tc-net', net == null ? '--' : (net >= 100 ? Math.round(net) : net.toFixed(1)), 'Mbps', net == null ? 'na' : ''), H.net, 5, '#64d2ff');
  TL.timer = setTimeout(teleTick, 1000);
}
function clockTick() {
  if (!TL.on) return;
  const s = Math.floor((Date.now() - TL.t0) / 1000);
  const st = S && S.state ? arr(S.state.steps) : [];
  setCell('tc-time', `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, st.length ? `${st.filter(x => x.status === 'done' || x.status === 'error').length}/${st.length} done` : '');
  renderLog();
  TL.logTimer = setTimeout(clockTick, 300);
}
function renderLog() {
  const log = S && S.state ? arr(S.state.log) : [];
  if (!log.length) return;
  const key = log.length + '|' + log[log.length - 1];
  if (key === TL.logKey) return;
  const body = $('#lt-body');
  let from = log.lastIndexOf(TL.lastLine);
  if (TL.lastLine == null || from < 0) { body.innerHTML = ''; from = Math.max(-1, log.length - 15); }
  for (let i = from + 1; i < log.length; i++) {
    const raw = String(log[i]); const m = raw.match(/^(\d\d:\d\d:\d\d)\s+(.*)$/);
    const time = m ? m[1] : '', text = m ? m[2] : raw;
    const cls = /^ERROR|\bERROR\b|Location failed|unavailable:/.test(text) ? 'e' : /^>/.test(text) ? 's' : /^done/.test(text) ? 'd' : '';
    const d = document.createElement('div');
    d.innerHTML = `<span class="t">${esc(time)}</span><span class="${cls}">${esc(text)}</span>`;
    body.appendChild(d);
  }
  while (body.children.length > 1 && body.scrollHeight > body.clientHeight + 1) body.removeChild(body.firstChild);
  TL.lastLine = log[log.length - 1]; TL.logKey = key;
  $('#lt-count').textContent = `${log.length >= 80 ? '80+' : log.length} EVENTS`;
}
function startTele() { if (TL.on) return; TL.on = true; TL.t0 = Date.now(); teleTick(); clockTick(); }
function stopTele() { TL.on = false; clearTimeout(TL.timer); clearTimeout(TL.logTimer); }

// ============================================================ SYSTEM SCAN ==
const STEP_INFO = {
  system:    ['#a1a1ff', 'Identifying this computer', 'Reading manufacturer, model, firmware and operating system.'],
  cpu:       ['#ff6b4a', 'Processor', 'Reading cores, threads, clock speeds and cache.'],
  memory:    ['#ffd60a', 'Memory', 'Inspecting installed modules, capacity and speed.'],
  storage:   ['#30d158', 'Storage health', 'Reading SMART health, wear level, temperature and error history.'],
  graphics:  ['#64d2ff', 'Graphics', 'Detecting graphics adapters, drivers and connected displays.'],
  audio:     ['#bf5af2', 'Audio and camera', 'Finding speakers, microphones and cameras.'],
  network:   ['#0a84ff', 'Network', 'Testing adapters, DNS, latency, clock accuracy and internet access.'],
  devices:   ['#ff9f0a', 'Drivers and USB', 'Scanning Device Manager for driver errors and connected USB devices.'],
  thermals:  ['#ff9f0a', 'Thermals and power', 'Reading temperature sensors, fans, idle clock speed, power plan and battery health.'],
  integrity: ['#64d2ff', 'Windows integrity', 'Checking system files, pending restarts, memory diagnostics, TRIM and driver age.'],
  cpusuite:  ['#ff6b4a', 'Processor workload suite', 'Integer math, floating point, prime numbers, matrix multiply, data hashing, compression and sorting: first on one core, then on every core.'],
  memsuite:  ['#ffd60a', 'Memory bandwidth and latency', 'Measuring read, write and copy bandwidth, then L1, L2, L3 cache and RAM latency.'],
  health:    ['#ff375f', 'Stability history', 'Reviewing crashes, unexpected shutdowns, hardware errors and startup time.'],
  security:  ['#30d158', 'Security', 'Checking TPM, Secure Boot, antivirus, firewall and activation.'],
  cpubench:  ['#ff453a', 'Processor stress test', '30 seconds at full load on every thread while tracking clock speed, temperature and throttling.'],
  membench:  ['#ffd60a', 'Memory integrity test', 'Writing and verifying 8 test patterns across free memory on every core.'],
  diskbench: ['#32d74b', 'Storage speed test', 'Measuring sequential read and write plus random 4K reads and writes on the system drive.'],
  netbench:  ['#5e5ce6', 'Internet speed test', 'Downloading test data to measure the real download speed.'],
};
const VIZ_MODE = { cpusuite: 'cpu', memsuite: 'disk', cpubench: 'cpu', membench: 'mem', diskbench: 'disk', netbench: 'disk', network: 'net', cpu: 'chip', memory: 'mem0', storage: 'disk0' };
const isBench = (id) => /bench$/.test(id);

function summarize(id, r, status) {
  if (status === 'skipped') return { t: 'Skipped by the operator', l: 'warn' };
  if (r && r.error && /skipped/i.test(r.error)) return { t: 'Skipped', l: 'warn' };
  if (!r || r.error || status === 'error') return { t: 'Could not be fully read', l: 'warn' };
  const ok = (t) => ({ t, l: 'pass' }), warn = (t) => ({ t, l: 'warn' }), fail = (t) => ({ t, l: 'fail' });
  switch (id) {
    case 'system': return ok([deviceName(r), [r.os, r.osRelease].filter(Boolean).join(' ').replace('Microsoft ', '')].filter(Boolean).join(' · '));
    case 'cpu': return ok(`${(r.name || 'Processor').replace(/\((R|TM)\)/g, '').replace(/\s+@.*$/, '').replace(/\s+/g, ' ')} · ${r.cores}C / ${r.threads}T`);
    case 'memory': {
      const m = arr(r.modules), sp = m.length ? Math.max(...m.map(x => x.speedMHz || 0)) : 0, ty = m.map(x => x.type).find(Boolean);
      const t = [gb(r.installedGB || r.totalGB), ty, sp ? sp + ' MT/s' : null].filter(Boolean).join(' · ');
      return (r.totalGB && r.totalGB < 7.5) ? warn(t + ' · below 8 GB') : ok(t);
    }
    case 'storage': {
      const d = arr(r.disks).filter(x => !/usb/i.test(x.busType || ''));
      if (r.smartPredictFailure || d.some(x => /unhealthy/i.test(x.health))) return fail('Drive failure indicators found');
      if (d.some(x => /warning/i.test(x.health)) || r.diskErrors30d > 0) return warn(`${plural(d.length, 'drive')} · errors logged`);
      return ok(`${plural(d.length, 'drive')} · all healthy`);
    }
    case 'graphics': { const g = arr(r.gpus).sort((a, b) => (b.vramGB || 0) - (a.vramGB || 0))[0] || {}; return /basic display/i.test(g.name || '') ? warn('No graphics driver installed') : ok([g.name, g.resolution].filter(Boolean).join(' · ')); }
    case 'audio': {
      const o = arr(r.outputs).filter(x => x.state === 'Active').length, i = arr(r.inputs).filter(x => x.state === 'Active').length, c = arr(r.cameras).length;
      const t = `${plural(o, 'output')} · ${plural(i, 'microphone')} · ${c ? plural(c, 'camera') : 'no camera'}`;
      return o ? ok(t) : warn(`${t} · output verified in the sound test`);
    }
    case 'network': return r.internet ? ok(`Online · ${has(r.latencyMs) ? r.latencyMs + ' ms latency' : 'connected'}`) : warn(arr(r.adapters).some(a => a.status === 'Up') ? 'Connected · no internet' : 'No active connection');
    case 'devices': { const p = arr(r.problemDevices).filter(x => x.code !== 22); return p.length ? warn(`${plural(p.length, 'device')} with driver problems`) : ok(`No driver issues · ${plural(arr(r.usbDevices).length, 'USB device')}`); }
    case 'health': {
      if (r.hardwareErrorsFatal > 0) return fail(`${plural(r.hardwareErrorsFatal, 'hardware error')} in 30 days`);
      const n = (r.blueScreens || 0) + (r.unexpectedShutdowns || 0);
      return n ? warn(`${r.blueScreens || 0} crash${r.blueScreens === 1 ? '' : 'es'} · ${plural(r.unexpectedShutdowns || 0, 'unexpected shutdown')}`) : ok('No crashes in the last 30 days');
    }
    case 'security': {
      const p = [];
      if (r.tpm) p.push(r.tpm.present ? 'TPM ' + (r.tpm.version || '') : 'No TPM');
      if (has(r.secureBoot)) p.push('Secure Boot ' + (r.secureBoot ? 'on' : 'off'));
      if (r.activation) p.push(r.activation);
      const bad = (r.tpm && !r.tpm.present) || r.secureBoot === false || (r.activation && r.activation !== 'Activated');
      return (bad ? warn : ok)(p.join(' · ') || 'Checked');
    }
    case 'thermals': {
      const p = [];
      if (has(r.maxC)) p.push(`${fmt(r.maxC)} °C`);
      if (r.clockIdleMHz) p.push(`${fmt(r.clockIdleMHz / 1000, 2)} GHz idle`);
      if (r.powerPlan) p.push(r.powerPlan);
      if (has(r.batteryWearPct)) p.push(`battery wear ${r.batteryWearPct}%`);
      return ((has(r.maxC) && r.maxC >= 85) || r.batteryWearPct >= 40 ? warn : ok)(p.join(' · ') || 'Sensors not exposed by the firmware');
    }
    case 'integrity': {
      if (r.componentStore === 'Corrupted') return fail('Windows system files are corrupted');
      if (r.memoryDiagnostic === 'Errors found') return fail('Windows Memory Diagnostic reported errors');
      const iss = [];
      if (r.componentStore === 'Repairable') iss.push('Repairable system file damage');
      if (r.pendingReboot) iss.push('Restart pending');
      if (r.volumeDirty) iss.push('File system needs repair');
      if (r.trimEnabled === false) iss.push('TRIM disabled');
      return iss.length ? warn(iss.join(' · ')) : ok(r.componentStore === 'Healthy' ? 'System files healthy · no restart pending' : 'No pending restart · no issues found');
    }
    case 'cpusuite': return ok(`Suite score ${fmt(r.score)} · ${fmt(r.avgScaling, 1)}× multi-core scaling`);
    case 'memsuite': return ok(`${fmt(r.readGBs, 1)} GB/s read · ${fmt(r.latRamNs)} ns RAM latency`);
    case 'cpubench': return (r.sustainedPct < 75 || r.clockDropPct >= 20 ? warn : ok)(`${fmt(r.multiScore)} Mops/s · ${r.sustainedPct}% sustained${r.clockLoadMHz ? ' · ' + fmt(r.clockLoadMHz / 1000, 2) + ' GHz' : ''}`);
    case 'membench': return r.errors > 0 ? fail(`${fmt(r.errors)} memory errors found`) : ok(`${fmt(r.testedMB)} MB · ${r.patterns || 4} patterns · 0 errors`);
    case 'diskbench': return ok(`${fmt(r.seqReadMBps)} MB/s read · ${fmt(r.seqWriteMBps)} MB/s write`);
    case 'netbench': return r.skipped ? warn('Not measured · offline') : ok(`${fmt(r.downloadMbps, 1)} Mbps download`);
  }
  return ok('Done');
}

// ---- live visualization canvas, drawn inside the #viz-box layout column
const V = { mode: 'scan', live: null, unit: 'MB/s', threads: 8, gauge: 0, gaugeMax: 500, blips: [], on: false };
function startViz() {
  const cv = $('#viz'), g = cv.getContext('2d'), box = $('#viz-box');
  let W = 0, H = 0;
  const resize = () => { W = cv.width = innerWidth * DPR; H = cv.height = innerHeight * DPR; };
  resize(); addEventListener('resize', resize);
  V.on = true;
  const hex2rgb = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0xffffff; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const font = (px, w = 400) => `${w} ${px * DPR}px -apple-system, "Segoe UI Variable Display", "Segoe UI", sans-serif`;
  const frame = (now) => {
    if (!V.on) return;
    requestAnimationFrame(frame);
    const t = now / 1000;
    const A = hex2rgb(getComputedStyle(root).getPropertyValue('--accent').trim() || '#ffffff');
    const ac = (a) => `rgba(${A[0]},${A[1]},${A[2]},${a})`;
    g.clearRect(0, 0, W, H);
    const sp = 36 * DPR;
    g.fillStyle = 'rgba(255,255,255,0.045)';
    for (let x = sp / 2; x < W; x += sp) for (let y = sp / 2; y < H; y += sp) g.fillRect(x, y, 1.3 * DPR, 1.3 * DPR);
    const b = box.getBoundingClientRect();
    if (b.width < 60 || b.height < 60) return;
    const cx = (b.left + b.width / 2) * DPR, cy = (b.top + b.height / 2) * DPR, R = Math.min(b.width, b.height) * 0.4 * DPR;
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R * 2.2);
    glow.addColorStop(0, ac(0.16)); glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);

    const L = V.live || {};
    g.lineCap = 'round';
    if (V.mode === 'cpu' || V.mode === 'chip') {
      const n = V.mode === 'chip' ? 16 : Math.max(1, Math.min(64, V.threads));
      const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      const size = (R * 1.45) / Math.max(cols, rows), gap = size * 0.14;
      const ox = cx - (cols * size) / 2, oy = cy - R * 0.25 - (rows * size) / 2;
      const full = V.mode === 'cpu' && /full load|all \d+ threads/i.test(L.phase || '');
      for (let i = 0; i < n; i++) {
        const x = ox + (i % cols) * size, y = oy + Math.floor(i / cols) * size;
        const a = V.mode === 'chip' ? 0.15 + 0.25 * (0.5 + 0.5 * Math.sin(t * 2 + i)) : (full || i === 0) ? 0.55 + 0.45 * Math.abs(Math.sin(t * 9 + i * 1.7)) : 0.08;
        g.fillStyle = ac(a);
        roundRect(g, x + gap / 2, y + gap / 2, size - gap, size - gap, size * 0.18); g.fill();
      }
      const s = arr(L.samples).map(finite);
      const tot = Math.max(2, L.total || 20) - 1;
      if (V.mode === 'cpu' && s.length > 1) {
        const top = cy + R * 0.66, h = R * 0.36, x0 = cx - R, w = R * 2;
        const mx = Math.max(...s) * 1.04, mn = Math.min(...s) * 0.8;
        g.beginPath();
        s.forEach((v, i) => { const x = x0 + (i / tot) * w, y = top + h - ((v - mn) / Math.max(1, mx - mn)) * h; i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.strokeStyle = ac(1); g.lineWidth = 3 * DPR; g.stroke();
        g.lineTo(x0 + ((s.length - 1) / tot) * w, top + h); g.lineTo(x0, top + h); g.closePath();
        const fg = g.createLinearGradient(0, top, 0, top + h); fg.addColorStop(0, ac(0.35)); fg.addColorStop(1, ac(0));
        g.fillStyle = fg; g.fill();
      }
    } else if (V.mode === 'mem' || V.mode === 'mem0') {
      const n = 16, size = (R * 1.8) / n, ox = cx - (n * size) / 2, oy = cy - (n * size) / 2;
      const p = V.mode === 'mem0' ? ((t * 0.35) % 1) : finite(L.progress);
      const filled = Math.floor(Math.min(1, p) * n * n);
      const verify = /verify/i.test(L.phase || '');
      for (let i = 0; i < n * n; i++) {
        const x = ox + (i % n) * size, y = oy + Math.floor(i / n) * size;
        if (i < filled) g.fillStyle = ac(verify ? 0.9 : 0.35 + 0.35 * ((i * 7) % 3) / 2);
        else if (i === filled) g.fillStyle = '#fff';
        else g.fillStyle = 'rgba(255,255,255,0.05)';
        g.fillRect(x + 1.5 * DPR, y + 1.5 * DPR, size - 3 * DPR, size - 3 * DPR);
      }
    } else if (V.mode === 'disk' || V.mode === 'disk0') {
      const target = V.mode === 'disk0' ? 0 : finite(L.value);
      V.gauge = finite(V.gauge + (target - V.gauge) * 0.08);
      for (let k = 0; k < 30 && V.gauge > V.gaugeMax * 0.92; k++) V.gaugeMax *= 2;
      const a0 = Math.PI * 0.75, span = Math.PI * 1.5;
      g.lineWidth = Math.max(8, R * 0.07);
      g.strokeStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.arc(cx, cy, R, a0, a0 + span); g.stroke();
      const frac = V.mode === 'disk0' ? 0.5 + 0.5 * Math.sin(t * 2) : Math.min(1, V.gauge / V.gaugeMax);
      g.strokeStyle = ac(1); g.shadowColor = ac(0.8); g.shadowBlur = 24 * DPR;
      g.beginPath(); g.arc(cx, cy, R, a0, a0 + span * frac); g.stroke(); g.shadowBlur = 0;
      g.lineWidth = 2 * DPR;
      for (let i = 0; i <= 40; i++) {
        const a = a0 + span * i / 40, r1 = R * 0.78, r2 = R * (i % 5 ? 0.82 : 0.86);
        g.strokeStyle = i / 40 <= frac ? ac(0.9) : 'rgba(255,255,255,0.15)';
        g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); g.stroke();
      }
      if (V.mode === 'disk') {
        g.textAlign = 'center';
        g.fillStyle = 'rgba(255,255,255,0.45)'; g.font = font(12);
        g.fillText('0', cx + Math.cos(a0) * R * 0.62, cy + Math.sin(a0) * R * 0.62);
        g.fillText(fmt(V.gaugeMax), cx + Math.cos(a0 + span) * R * 0.62, cy + Math.sin(a0 + span) * R * 0.62);
        g.fillStyle = '#fff'; g.font = font(Math.max(22, R / DPR * 0.3), 600);
        g.fillText(fmt(V.gauge), cx, cy + R * 0.06);
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = font(14);
        g.fillText(V.unit, cx, cy + R * 0.06 + 26 * DPR);
      }
    } else if (V.mode === 'net') {
      for (let k = 0; k < 5; k++) {
        const p = ((t * 0.5 + k / 5) % 1);
        g.strokeStyle = ac((1 - p) * 0.7); g.lineWidth = 2 * DPR;
        g.beginPath(); g.arc(cx, cy, R * 0.15 + p * R * 0.95, 0, Math.PI * 2); g.stroke();
      }
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * Math.PI * 2 + t * 0.2, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
        g.strokeStyle = ac(0.15); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
        g.fillStyle = ac(0.5 + 0.5 * Math.sin(t * 3 + k)); g.beginPath(); g.arc(x, y, 5 * DPR, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 8 * DPR, 0, Math.PI * 2); g.fill();
    } else {
      g.lineWidth = 1.5 * DPR;
      [1, 0.72, 0.44].forEach((k, i) => { g.strokeStyle = `rgba(255,255,255,${0.1 + i * 0.03})`; g.beginPath(); g.arc(cx, cy, R * k, 0, Math.PI * 2); g.stroke(); });
      const rot = t * 0.4;
      for (let i = 0; i < 72; i++) {
        const a = rot + i / 72 * Math.PI * 2, r1 = R * 1.04, r2 = R * (i % 6 ? 1.08 : 1.13);
        g.strokeStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); g.stroke();
      }
      const sw = t * 1.8;
      for (let i = 0; i < 40; i++) {
        const a = sw - i * 0.025;
        g.strokeStyle = ac(0.5 * (1 - i / 40)); g.lineWidth = 3 * DPR;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
      }
      if (Math.random() < 0.06) { const a = sw - 0.05, r = R * (0.2 + Math.random() * 0.75); V.blips.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, b: t }); }
      V.blips = V.blips.filter(p => t - p.b < 2.5);
      V.blips.forEach(p => { const k = 1 - (t - p.b) / 2.5; g.fillStyle = ac(k); g.beginPath(); g.arc(p.x, p.y, (3 + 6 * (1 - k)) * DPR, 0, Math.PI * 2); g.fill(); });
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 4 * DPR, 0, Math.PI * 2); g.fill();
    }
  };
  requestAnimationFrame(frame);
}
function roundRect(g, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// ---- live big number with smooth counting
let liveTarget = 0, liveShown = 0, liveTimer = null;
function setLive(value, unit, phase) {
  const box = $('#scan-live');
  if (value === null) { box.classList.remove('on'); return; }
  box.classList.add('on');
  liveTarget = finite(value);
  $('#live-unit').textContent = unit || ''; $('#live-phase').textContent = phase || '';
  if (!liveTimer) liveTimer = setInterval(() => { liveShown += (liveTarget - liveShown) * 0.18; $('#live-num').textContent = fmt(liveShown, Math.abs(liveTarget) < 100 && liveTarget % 1 ? 1 : 0); }, 40);
}

async function scan() {
  scene('sc-scan'); hud('System scan'); accent('#ffffff');
  startViz(); startTele();
  const t0 = Date.now();
  let resumes = 0, lastResume = 0;
  while (!(S && S.state)) {
    const el = Date.now() - t0;
    if (el > 4000) $('#scan-sub').textContent = 'Waiting for permission. Choose “Yes” on the Windows prompt to allow full hardware access.';
    if (S && S.alive === false && el > 15000 && resumes < 3 && Date.now() - lastResume > 20000) {
      resumes++; lastResume = Date.now();
      $('#scan-sub').textContent = 'Starting the diagnostics engine again…';
      await api('/api/resume', {}).catch(() => {});
    }
    if (el > 240000) break;
    await sleep(200);
  }
  if (!(S && S.state)) {
    App.data = { results: {}, steps: [], elevated: false };
    $('#scan-title').textContent = 'Diagnostics unavailable';
    $('#scan-sub').textContent = 'The hardware tests could not start. Continuing with the visual and guided tests.';
    await sleep(3500);
    V.on = false; stopTele();
    return;
  }
  if (!S.state.elevated) { const n = $('#scan-notice'); n.hidden = false; n.textContent = 'Standard permissions: some health details (SMART, TPM, Secure Boot) may be unavailable.'; }
  if (S.state.benchError) { const n = $('#scan-notice'); n.hidden = false; n.textContent = 'The measurement engine could not start (' + String(S.state.benchError).slice(0, 120) + '). Speed tests will be reported as unavailable.'; }

  // No check is ever skipped automatically: the scan waits for every step. If the
  // collector process stops, it is restarted and continues from the next step.
  const local = {};                      // steps the operator chose to skip
  let deadSince = null, engineLost = false;
  const notice = (t) => { const n = $('#scan-notice'); n.hidden = false; n.textContent = t; };
  const restartIfDead = async () => {
    const dead = S && S.alive === false && !(S.state && S.state.done) && Date.now() - lastPollOk < 3000;
    if (!dead) { deadSince = null; return false; }
    deadSince = deadSince || Date.now();
    if (Date.now() - deadSince < 4000 || Date.now() - lastResume < 12000) return false;
    if (resumes >= 40) return true;
    resumes++; lastResume = Date.now(); deadSince = null;
    notice('The diagnostics engine stopped unexpectedly and was restarted. Completed checks are kept.');
    await api('/api/resume', {}).catch(() => {});
    return false;
  };
  const skipBtn = $('#scan-skip');
  let userSkip = false;
  skipBtn.onclick = () => { userSkip = true; skipBtn.hidden = true; };
  const feed = $('#scan-feed');

  for (let i = 0; ; i++) {
    const steps = arr(S.state.steps);
    if (i >= steps.length) break;
    const step = steps[i], N = steps.length, id = step.id;
    const info = STEP_INFO[id] || ['#ffffff', step.name, ''];
    accent(info[0]);
    hud('System scan', `${String(i + 1).padStart(2, '0')} / ${N}`);
    $('#scan-count').textContent = `STEP ${String(i + 1).padStart(2, '0')} OF ${N}`;
    const title = $('#scan-title'); title.textContent = info[1]; retrigger(title);
    const sub = $('#scan-sub'); sub.textContent = info[2]; retrigger(sub);
    $('#scan-result').className = 'scan-result';
    setLive(null);
    liveShown = 0; liveTarget = 0; $('#live-num').textContent = '0';
    V.mode = VIZ_MODE[id] || 'scan'; V.live = null; V.gauge = 0; V.gaugeMax = ({ netbench: 100, memsuite: 20 })[id] || 500; V.unit = id === 'netbench' ? 'Mbps' : 'MB/s';
    if (S.state.results && S.state.results.cpu && S.state.results.cpu.threads) V.threads = S.state.results.cpu.threads;
    skipBtn.hidden = true; userSkip = false;
    const shownAt = Date.now();
    const behind = () => { const nx = arr(S.state.steps)[i + 1]; return !!(nx && nx.status !== 'pending'); };
    let outcome = null;
    for (;;) {
      const cur = arr(S.state.steps)[i];
      if (cur && (cur.status === 'done' || cur.status === 'error')) { outcome = cur.status; break; }
      if (await restartIfDead()) { engineLost = true; break; }
      const el = (Date.now() - shownAt) / 1000;
      if (el > 150 && skipBtn.hidden && !userSkip) skipBtn.hidden = false;
      if (userSkip) {
        if (isBench(id)) {
          api('/api/skip', {}).catch(() => {});
          const w0 = Date.now();
          while (Date.now() - w0 < 15000) { const c = arr(S.state.steps)[i]; if (c && (c.status === 'done' || c.status === 'error')) break; await sleep(150); }
        }
        const c = arr(S.state.steps)[i];
        outcome = (c && (c.status === 'done' || c.status === 'error')) ? c.status : 'skipped';
        if (outcome !== 'done') local[id] = true;
        break;
      }
      const L = S.state.live;
      if (L && cur && cur.status === 'running' && isBench(id)) {
        V.live = L; if (L.threads) V.threads = L.threads; if (L.unit && V.mode === 'disk') V.unit = L.unit;
        if (id === 'membench') setLive(Math.round(finite(L.progress) * 100), '%', L.phase);
        else setLive(finite(L.value), L.unit, L.phase);
      }
      await sleep(100);
    }
    skipBtn.hidden = true;
    if (engineLost) break;
    await until(shownAt + (behind() ? 500 : 900));
    const res = S.state.results ? S.state.results[id] : null;
    const sum = summarize(id, res, outcome);
    if (outcome !== 'timeout' && res && !res.error) {
      if (id === 'cpubench') setLive(res.multiScore, 'Mops/s', `Sustained ${res.sustainedPct}% of peak`);
      else if (id === 'diskbench') { setLive(res.seqReadMBps, 'MB/s', 'Sequential read'); V.live = { value: res.seqReadMBps }; V.unit = 'MB/s'; }
      else if (id === 'cpusuite') setLive(res.score, 'points', 'Workload suite score');
      else if (id === 'memsuite') { setLive(res.readGBs, 'GB/s', `Read bandwidth · ${fmt(res.latRamNs)} ns RAM latency`); V.live = { value: res.readGBs }; V.unit = 'GB/s'; }
      else if (id === 'membench') setLive(res.errors, 'errors', `${fmt(res.testedMB)} MB verified`);
      else if (id === 'netbench' && has(res.downloadMbps)) { setLive(res.downloadMbps, 'Mbps', 'Download speed'); V.live = { value: res.downloadMbps }; }
      else if (!isBench(id)) setLive(null);
    } else setLive(null);
    const r = $('#scan-result');
    r.className = 'scan-result ' + sum.l;
    r.innerHTML = `<span class="ck">${sum.l === 'pass' ? '✓' : '!'}</span><span>${esc(sum.t)}</span>`;
    void r.offsetWidth; r.classList.add('on');
    const li = document.createElement('li');
    li.innerHTML = `<div class="fn"><i class="${sum.l}"></i>${esc(info[1])}</div><div class="fv">${esc(sum.t)}</div>`;
    feed.appendChild(li);
    while (feed.children.length > 4) feed.removeChild(feed.firstChild);
    $('#scan-bar').style.width = Math.round(100 * (i + 1) / N) + '%';
    await sleep(behind() ? (isBench(id) ? 1500 : 1000) : (isBench(id) ? 2200 : 1500));
  }

  // Snapshot what we have; anything unfinished is recorded as such in the report.
  App.data = JSON.parse(JSON.stringify(S.state));
  App.data.results = App.data.results || {};
  arr(App.data.steps).forEach(x => {
    if (local[x.id] && x.status !== 'done') { x.status = 'error'; x.skipped = true; App.data.results[x.id] = { error: 'Skipped by the operator' }; }
    else if (x.status !== 'done' && !App.data.results[x.id]) App.data.results[x.id] = { error: 'Not completed: the diagnostics engine stopped' };
  });
  const partial = engineLost || Object.keys(local).length > 0;
  const nErr = arr(App.data.steps).filter(x => x.status !== 'done').length;
  setLive(null);
  accent(partial || nErr ? '#ff9f0a' : '#30d158');
  $('#scan-count').textContent = partial ? 'PARTIALLY COMPLETE' : nErr ? `${arr(App.data.steps).length} CHECKS RUN · ${nErr} COULD NOT COMPLETE` : `ALL ${arr(App.data.steps).length} CHECKS COMPLETE`;
  const title = $('#scan-title'); title.textContent = partial ? 'Automated checks finished with gaps' : 'Automated checks complete'; retrigger(title);
  const sub = $('#scan-sub'); sub.textContent = partial ? 'Some checks could not be completed; they are listed in the report. Next: the visual and guided tests.' : 'Next: visual tests for the screen and graphics, then sound, volume, microphone, camera, keyboard, touch and USB ports.'; retrigger(sub);
  $('#scan-result').className = 'scan-result';
  V.mode = 'scan';
  await sleep(3200);
  V.on = false; stopTele();
}

// ================================================================ DISPLAY ==
const DCOLORS = [
  ['#ff0000', 'Red', 'Look for dark or bright dots', '#fff'],
  ['#00ff00', 'Green', 'Look for dark or bright dots', '#000'],
  ['#0000ff', 'Blue', 'Look for dark or bright dots', '#fff'],
  ['#ffffff', 'White', 'Look for stuck pixels, stains and tint', '#000'],
  ['#000000', 'Black', 'Look for bright pixels and backlight bleed', '#fff'],
  ['#808080', 'Gray', 'Look for uneven brightness or color shifts', '#fff'],
  [levelBars(0, 27), 'Black level', 'You should be able to tell 10 dark bars apart', '#fff'],
  [levelBars(228, 255), 'White level', 'You should be able to tell 10 light bars apart', '#000'],
];
function levelBars(from, to) {
  const stops = [];
  for (let i = 0; i < 10; i++) { const v = Math.round(from + i * (to - from) / 9); stops.push(`rgb(${v},${v},${v}) ${i * 10}% ${(i + 1) * 10}%`); }
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
async function colorCard(bg, title, sub, fg, count) {
  const f = $('#color-field'), l = $('#color-label');
  f.style.background = bg;
  l.style.color = fg;
  $('b', l).textContent = title; $('span', l).textContent = sub;
  $('#color-count').textContent = count || '';
  l.classList.add('on');
  await swait(1400);
  l.classList.remove('on');
}

// Motion test: blocks moving at three speeds while the frame interval is measured.
async function motionTest(count) {
  const cv = $('#motion'), g = cv.getContext('2d');
  cv.hidden = false;
  const l = $('#color-label');
  $('b', l).textContent = 'Motion'; $('span', l).textContent = 'Moving blocks should look sharp, without stutter or heavy trails';
  l.style.color = '#fff'; l.classList.add('small', 'on');
  $('#color-field').style.background = '#000'; $('#color-count').textContent = count;
  const deltas = [];
  let last = null, start = null, stop = false;
  const rows = [['#ff375f', 480], ['#30d158', 960], ['#0a84ff', 1920]];
  await new Promise(res => {
    const step = (ts) => {
      if (start === null) start = ts;
      if (last !== null) deltas.push(ts - last);
      last = ts;
      const W = cv.width = innerWidth, H = cv.height = innerHeight;
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      const el = (ts - start) / 1000;
      if (el > 1.4) l.classList.remove('on');
      rows.forEach(([c, speed], i) => {
        const y = H * (0.25 + i * 0.25) - 30, bw = 60;
        const x = ((el * speed) % (W + bw)) - bw;
        g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, y + 28, W, 4);
        g.fillStyle = c; g.fillRect(x, y, bw, 60);
        g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '13px -apple-system, "Segoe UI", sans-serif'; g.fillText(speed + ' px/s', 24, y - 10);
      });
      if (el > 5.5 || skipAll || stop) return res();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    const k = () => { if (skipOne) { stop = true; skipOne = false; } }; const iv = setInterval(k, 50); setTimeout(() => clearInterval(iv), 7000);
  });
  l.classList.remove('small', 'on');
  const d = deltas.slice(10).sort((a, b) => a - b);
  if (d.length > 20) {
    const med = d[Math.floor(d.length / 2)];
    const hz = 1000 / med;
    const dropped = deltas.slice(10).filter(x => x > med * 1.6).length / deltas.slice(10).length * 100;
    App.inter.refresh = { hz: Math.round(hz * 10) / 10, droppedPct: Math.round(dropped * 10) / 10 };
    $('b', l).textContent = `${fmt(hz, hz % 1 > 0.05 && hz < 100 ? 1 : 0)} Hz`; $('span', l).textContent = `Measured refresh rate · ${fmt(dropped, 1)}% dropped frames`;
    l.classList.add('on');
    await swait(2400);
    l.classList.remove('on');
  }
  cv.hidden = true;
}

async function displayTest() {
  scene('sc-display'); hud('Display test'); accent('#ffffff');
  const sc = $('#sc-display');
  // Every screen is shown for its full time: clicks and keys never skip a test card.
  const onKey = () => {};
  const onClick = () => {};
  for (;;) {
    skipOne = skipAll = false;
    window.addEventListener('keydown', onKey, true); sc.addEventListener('click', onClick);
    await colorCard('#000', 'Display', 'The screen will fill with solid colors. Watch every corner closely.', '#fff', '');
    await swait(600);
    $('#hud').classList.add('hidden');
    const total = DCOLORS.length + 3;
    for (let k = 0; k < DCOLORS.length && !skipAll; k++) {
      const [bg, name, tip, fg] = DCOLORS[k];
      await colorCard(bg, name, tip, fg, `${k + 1} / ${total}`);
      await swait(2600);
    }
    if (!skipAll) {
      const grad = 'linear-gradient(90deg,#000,#fff) 0 0/100% 25% no-repeat, linear-gradient(90deg,#000,#f00) 0 33.33%/100% 25% no-repeat, linear-gradient(90deg,#000,#0f0) 0 66.66%/100% 25% no-repeat, linear-gradient(90deg,#000,#00f) 0 100%/100% 25% no-repeat, #000';
      await colorCard(grad, 'Gradients', 'Transitions should be smooth, without visible bands', '#fff', `${DCOLORS.length + 1} / ${total}`);
      await swait(3000);
    }
    if (!skipAll) {
      await colorCard('#000', 'Sweep', 'Follow the line and look for flicker or dead lines', '#fff', `${DCOLORS.length + 2} / ${total}`);
      const s = $('#sweep');
      s.style.cssText = 'display:block;top:0;bottom:0;width:3px;left:0;transition:none';
      void s.offsetWidth;
      s.style.transition = 'left 2.6s linear'; s.style.left = 'calc(100vw - 3px)';
      await swait(2700);
      s.style.cssText = 'display:block;left:0;right:0;height:3px;top:0;transition:none';
      void s.offsetWidth;
      s.style.transition = 'top 2s linear'; s.style.top = 'calc(100vh - 3px)';
      await swait(2100);
      s.style.display = 'none';
    }
    if (!skipAll) await motionTest(`${total} / ${total}`);
    window.removeEventListener('keydown', onKey, true); sc.removeEventListener('click', onClick);
    $('#sweep').style.display = 'none';
    $('#color-field').style.background = '#000'; $('#color-count').textContent = '';
    $('#hud').classList.remove('hidden');
    const a = await ask({ title: 'How did the screen look?', sub: 'Dead or stuck pixels, lines, stains, uneven backlight or stuttering motion count as defects.', opts: [['pass', 'Perfect, no defects'], ['warn', 'Minor defects'], ['fail', 'Dead pixels or lines']], extra: [['repeat', 'Repeat test'], ['skip', 'Skip']], center: true });
    if (a.v === 'repeat') continue;
    App.inter.display = { status: a.v, note: a.v === 'skip' ? 'Skipped by the operator.' : a.label };
    return;
  }
}

// ============================================================ GPU STRESS ==
const GPU_VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const GPU_FS = `precision highp float;
uniform vec2 r;uniform float t;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float map(vec3 p){
  p.z+=t*3.;
  p.xy*=rot(p.z*.08+t*.15);
  vec3 q=mod(p,4.)-2.;
  float s=length(q)-.55-.12*sin(p.z*1.7+t*2.);
  float tor=length(vec2(length(q.xz)-1.15,q.y))-.07;
  float bars=length(q.xy)-.04;
  return min(min(s,tor),bars);
}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*r)/r.y;
  vec3 rd=normalize(vec3(uv,1.1));
  rd.xy*=rot(t*.12);
  float d,tot=0.;vec3 col=vec3(0.);
  for(int i=0;i<110;i++){
    vec3 p=rd*tot;
    d=map(p);
    vec3 c=.5+.5*cos(vec3(0.,2.1,4.2)+p.z*.25+t*.6);
    col+=c*.016/(.02+d*d*30.);
    if(d<.001||tot>48.)break;
    tot+=max(d*.75,.02);
  }
  col*=exp(-tot*.02);
  col=col/(1.+col);
  gl_FragColor=vec4(pow(col,vec3(.85)),1.);
}`;
async function gpuTest() {
  scene('sc-gpu'); hud('Graphics stress test'); accent('#bf5af2');
  const cv = $('#gpu-canvas');
  const center = $('#gpu-center');
  const say = (b, s) => { $('b', center).textContent = b; $('span', center).textContent = s; center.classList.add('on'); };
  let gl = null;
  try { gl = cv.getContext('webgl', { antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }) || cv.getContext('experimental-webgl'); } catch (e) { }
  if (!gl) {
    say('Graphics acceleration unavailable', 'WebGL could not start. The graphics driver may be missing or disabled.');
    App.inter.gpu = { status: 'fail', note: 'WebGL could not start; GPU acceleration may be disabled or the graphics driver is missing.' };
    await sleep(3500);
    return;
  }
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  let renderer = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const rawRenderer = renderer;
  renderer = renderer.replace(/^ANGLE \((.*)\)$/, '$1').replace(/\s*(Direct3D|D3D|OpenGL|Vulkan).*$/i, '').replace(/\s*\(0x[0-9a-f]+\)/gi, '').replace(/,\s*$/, '').trim();
  { const m = renderer.match(/^([^,]+),\s*(.+)$/); if (m && m[2].toLowerCase().indexOf(m[1].toLowerCase().split(' ')[0]) >= 0) renderer = m[2]; }
  if (!renderer) renderer = 'Unknown graphics adapter';
  const software = /swiftshader|basic render|llvmpipe|software/i.test(rawRenderer);
  if (/swiftshader/i.test(rawRenderer)) renderer = 'SwiftShader (software)';
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, mk(gl.VERTEX_SHADER, GPU_VS)); gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, GPU_FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) {
    say('Graphics test could not start', 'The shader failed to compile on this graphics driver.');
    App.inter.gpu = { status: 'fail', note: 'The graphics driver failed to compile the test shader.', renderer };
    await sleep(3500);
    return;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uR = gl.getUniformLocation(prog, 'r'), uT = gl.getUniformLocation(prog, 't');
  let lost = false;
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; }, { once: true });
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const W = cv.width = Math.round(innerWidth * scale), H = cv.height = Math.round(innerHeight * scale);
  gl.viewport(0, 0, W, H);
  $('#gpu-meta').textContent = `${renderer} · ${W} × ${H}`;
  say('Graphics stress test', 'Rendering a demanding 3D scene at full resolution');
  const DURATION = 15000, WARM = 1500;
  const deltas = [];
  let start = null, last = null, frames = 0, shownFps = 0, lastUi = 0;
  await new Promise(res => {
    const step = (ts) => {
      if (lost) return res();
      if (start === null) start = ts;
      const el = ts - start;
      if (last !== null && el > WARM) { deltas.push(ts - last); frames++; }
      last = ts;
      gl.uniform2f(uR, W, H); gl.uniform1f(uT, el / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (el > 2600) center.classList.remove('on');
      if (ts - lastUi > 250 && deltas.length > 5) {
        const recent = deltas.slice(-30), avg = recent.reduce((a, b) => a + b, 0) / recent.length;
        shownFps = 1000 / avg; lastUi = ts;
        $('#gpu-fps').textContent = fmt(shownFps, shownFps < 20 ? 1 : 0);
      }
      $('#gpu-bar').style.width = Math.min(100, el / DURATION * 100) + '%';
      if (el >= DURATION) return res();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const total = deltas.reduce((a, b) => a + b, 0);
  const avgFps = deltas.length ? 1000 * deltas.length / total : 0;
  const sorted = deltas.slice().sort((a, b) => b - a);
  const p99 = sorted.length ? sorted[Math.max(0, Math.floor(sorted.length * 0.01))] : 0;
  const lowFps = p99 ? 1000 / p99 : 0;
  const score = Math.round(avgFps * W * H / 1e6 * 10);
  App.inter.gpu = {
    status: lost ? 'fail' : 'pass', note: lost ? 'The graphics driver reset during the test.' : 'Completed',
    avgFps: Math.round(avgFps * 10) / 10, lowFps: Math.round(lowFps * 10) / 10, frames, seconds: Math.round((DURATION - WARM) / 100) / 10,
    renderer, size: `${W} × ${H}`, score, software, contextLost: lost,
  };
  if (lost) say('Graphics driver reset', 'The GPU stopped responding during the stress test.');
  else say(`${fmt(avgFps, avgFps < 20 ? 1 : 0)} fps average`, `GPU score ${fmt(score)} · 1% low ${fmt(lowFps, 1)} fps · ${fmt(frames)} frames`);
  await sleep(3200);
  center.classList.remove('on');
  try { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { }
}

// ================================================================== SOUND ==
function spectrumLoop(cv, getAnalyser, isOn) {
  const g = cv.getContext('2d');
  const draw = () => {
    if (!isOn()) return;
    requestAnimationFrame(draw);
    const W = cv.width = cv.clientWidth * DPR, H = cv.height = cv.clientHeight * DPR;
    const an = getAnalyser(); if (!an) return;
    const data = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(data);
    const n = 96, bw = W / n;
    const grad = g.createLinearGradient(0, H, 0, 0); grad.addColorStop(0, '#0a84ff'); grad.addColorStop(0.6, '#bf5af2'); grad.addColorStop(1, '#ff375f');
    g.fillStyle = grad; g.shadowColor = 'rgba(10,132,255,.6)'; g.shadowBlur = 20 * DPR;
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(Math.pow(i / n, 1.6) * data.length * 0.9);
      const v = data[idx] / 255, h = Math.max(3 * DPR, v * H * 0.95);
      roundRect(g, i * bw + bw * 0.18, H - h, bw * 0.64, h, Math.min(bw * 0.3, h / 2)); g.fill();
    }
  };
  draw();
}
async function soundTest() {
  scene('sc-sound'); hud('Sound test'); accent('#0a84ff');
  const sc = $('#sc-sound');
  const c = ctx(); try { await c.resume(); } catch (e) { }
  if (c.state !== 'running') { await ask({ title: 'Ready for the sound test?', sub: 'Turn the volume up to a comfortable level.', opts: [['go', 'Start sound test']], center: true }); await c.resume(); }
  let spOn = true;
  spectrumLoop($('#spectrum'), () => outAnalyser, () => spOn);
  const center = $('#sound-center');
  for (;;) {
    sc.classList.add('intro');
    $('#freq').textContent = 'Sound'; $('#freq-cap').textContent = 'Listen to the left channel, the right channel, then a frequency sweep.';
    center.classList.add('on');
    await sleep(2600);
    center.classList.remove('on');
    await sleep(500);
    sc.classList.remove('intro');
    for (const [side, pan] of [['l', -1], ['r', 1]]) {
      const h = $('#half-' + side);
      h.classList.add('on'); tone(pan, 'chime');
      await sleep(1700);
      h.classList.remove('on');
      await sleep(500);
    }
    sc.classList.add('sweeping');
    $('#spectrum').classList.add('on');
    $('#freq-cap').textContent = 'Frequency sweep · both channels';
    center.classList.add('on');
    tone(0, 'sweep');
    const s0 = performance.now();
    while (performance.now() - s0 < 3300) {
      const k = Math.min(1, (performance.now() - s0) / 3200);
      const f = 120 * Math.pow(6000 / 120, k);
      $('#freq').textContent = f >= 1000 ? fmt(f / 1000, 1) + ' kHz' : fmt(f) + ' Hz';
      await sleep(40);
    }
    await sleep(500);
    center.classList.remove('on');
    $('#spectrum').classList.remove('on');
    sc.classList.remove('sweeping');
    const a = await ask({ title: 'Did you hear everything clearly?', sub: 'Left chime, right chime and the rising sweep, without crackling or distortion.', opts: [['pass', 'Clear on both sides'], ['warn', 'Distorted or one side missing'], ['fail', 'No sound']], extra: [['replay', 'Play again'], ['skip', 'Skip']], center: true });
    if (a.v === 'replay') continue;
    spOn = false;
    App.inter.speakers = { status: a.v, note: a.v === 'skip' ? 'Skipped by the operator.' : a.label };
    return;
  }
}

// ============================================================= MICROPHONE ==
async function micTest() {
  scene('sc-mic'); hud('Microphone test'); accent('#64d2ff');
  const big = $('#mic-big'), small = $('#mic-small'), orb = $('#orb');
  big.textContent = 'Microphone'; small.textContent = 'Opening the microphone…';
  let stream;
  try {
    stream = await Promise.race([
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }),
      sleep(10000).then(() => { throw Object.assign(new Error('timeout'), { name: 'Timeout' }); }),
    ]);
  } catch (e) {
    orb.style.filter = 'grayscale(1) brightness(.4)';
    big.textContent = 'No microphone found'; small.textContent = 'No audio input is available. This is recorded in the report.';
    App.inter.microphone = { status: 'fail', note: 'No microphone signal could be opened (' + (e.name || 'error') + ').', auto: true };
    await sleep(3200);
    return;
  }
  const c = ctx(); c.resume();
  const label = stream.getAudioTracks()[0].label || 'Default microphone';
  const micAn = c.createAnalyser(); micAn.fftSize = 1024;
  const micSrc = c.createMediaStreamSource(stream); micSrc.connect(micAn);
  let an = micAn, on = true, level = 0, peak = 0;
  const cv = $('#mic-ring'), g = cv.getContext('2d');
  const buf = new Float32Array(1024);
  const draw = () => {
    if (!on) return;
    requestAnimationFrame(draw);
    const W = cv.width = innerWidth * DPR, H = cv.height = innerHeight * DPR;
    an.getFloatTimeDomainData(buf);
    let m = 0; for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
    level += (m - level) * 0.3;
    if (an === micAn) peak = Math.max(peak, m);
    orb.style.transform = `scale(${1 + Math.min(0.7, level * 2.2)})`;
    const os = orb.offsetWidth * DPR;
    const cx = W / 2, cy = H * 0.40, R = os * 0.72 + level * os * 0.9;
    for (let ring = 0; ring < 3; ring++) {
      g.beginPath();
      for (let i = 0; i <= 256; i++) {
        const a = i / 256 * Math.PI * 2, v = buf[(i * 4 + ring * 37) % buf.length];
        const r = R + ring * os * 0.12 + v * os * 0.6;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.strokeStyle = ['rgba(100,210,255,.7)', 'rgba(94,92,230,.45)', 'rgba(191,90,242,.3)'][ring];
      g.lineWidth = (2.5 - ring * 0.6) * DPR; g.stroke();
    }
  };
  draw();
  // Background noise floor
  big.textContent = 'Stay quiet for a moment'; small.textContent = 'Measuring background noise…';
  let noiseDb = null;
  {
    const td = new Float32Array(micAn.fftSize); let sq = 0, n = 0; const t1 = Date.now();
    while (Date.now() - t1 < 1600) { micAn.getFloatTimeDomainData(td); for (let i = 0; i < td.length; i++) sq += td[i] * td[i]; n += td.length; await sleep(60); }
    if (n) noiseDb = Math.round(20 * Math.log10(Math.sqrt(sq / n) + 1e-9));
  }
  // Automatic speaker -> microphone loopback with test tones
  big.textContent = 'Speaker → microphone'; small.textContent = 'Playing test tones through the speakers…';
  let loop = null;
  try {
    const fa = c.createAnalyser(); fa.fftSize = 8192; fa.smoothingTimeConstant = 0; micSrc.connect(fa);
    const spec = new Float32Array(fa.frequencyBinCount);
    const lvl = (f) => { fa.getFloatFrequencyData(spec); const b = Math.round(f / (c.sampleRate / fa.fftSize)); return Math.max(spec[b - 1], spec[b], spec[b + 1]); };
    const measure = async (f, ms) => { let best = -200; const t = Date.now(); while (Date.now() - t < ms) { const v = lvl(f); if (isFinite(v)) best = Math.max(best, v); await sleep(50); } return best; };
    const deltas = [];
    for (const f of [1000, 2500]) {
      const base = await measure(f, 500);
      const o = c.createOscillator(), g2 = c.createGain(); o.frequency.value = f; g2.gain.value = 0.4; o.connect(g2).connect(master); o.start();
      await sleep(250); const on = await measure(f, 900); o.stop();
      deltas.push(on - base); await sleep(250);
    }
    const d = Math.round(Math.max(...deltas));
    loop = { detected: d >= 12, deltaDb: d };
  } catch (e) { }
  if (loop) {
    big.textContent = loop.detected ? 'Speakers and microphone verified' : 'Test tone not picked up';
    small.textContent = loop.detected ? `The microphone heard the speaker tone ${loop.deltaDb} dB above the background` : 'This is normal with headphones or when the speakers are far from the microphone';
    await sleep(2400);
  }
  for (;;) {
    orb.className = 'orb';
    big.textContent = 'Say something'; small.textContent = label;
    const t0 = Date.now(); let heard = 0;
    while (Date.now() - t0 < 8000) {
      if (level > 0.05) heard += 100; else heard = Math.max(0, heard - 50);
      if (heard > 600) break;
      await sleep(100);
    }
    big.textContent = heard > 600 ? 'We can hear you' : 'Very quiet signal';
    small.textContent = heard > 600 ? 'Now recording a short sample…' : 'Recording anyway, keep talking…';
    await sleep(1400);
    let rec;
    try { rec = new MediaRecorder(stream); } catch (e) { rec = null; }
    if (rec) {
      const chunks = [];
      rec.ondataavailable = e => chunks.push(e.data);
      const stopped = new Promise(r => { rec.onstop = r; setTimeout(r, 7000); });
      orb.className = 'orb rec'; big.textContent = 'Recording';
      rec.start();
      for (let s = 4; s > 0; s--) { small.textContent = `Keep talking · ${s}`; await sleep(1000); }
      try { rec.stop(); } catch (e) { }
      await stopped;
      const audio = new Audio(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })));
      const playAn = c.createAnalyser(); playAn.fftSize = 1024;
      try { c.createMediaElementSource(audio).connect(playAn); playAn.connect(master); an = playAn; } catch (e) { }
      orb.className = 'orb play'; big.textContent = 'Playing back'; small.textContent = 'This is how the microphone sounds';
      const ended = new Promise(r => { audio.onended = r; audio.onerror = r; setTimeout(r, 6000); });
      audio.play().catch(() => {});
      await ended;
      an = micAn; orb.className = 'orb';
    }
    big.textContent = ''; small.textContent = '';
    const a = await ask({ title: 'Was the recording clear?', sub: `Peak input level ${Math.round(peak * 100)} of 100.`, opts: [['pass', 'Recording is clear'], ['warn', 'Low or noisy'], ['fail', 'No input']], extra: [['again', 'Record again'], ['skip', 'Skip']] });
    if (a.v === 'again') continue;
    App.inter.microphone = { status: a.v, note: a.v === 'skip' ? 'Skipped by the operator.' : a.label, peak: Math.round(peak * 100), noiseDb, loopback: loop };
    break;
  }
  on = false;
  stream.getTracks().forEach(t => t.stop());
}

// ================================================================= CAMERA ==
async function cameraTest() {
  scene('sc-camera'); hud('Camera test'); accent('#30d158');
  const big = $('#cam-big'), small = $('#cam-small'), video = $('#cam-video');
  big.textContent = 'Camera'; small.textContent = 'Looking for a camera…';
  let devs = [];
  try { devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch (e) { }
  const pnp = arr(App.data && App.data.results && App.data.results.audio && App.data.results.audio.cameras);
  if (!devs.length && !pnp.length) {
    big.textContent = 'No camera detected'; small.textContent = 'Recorded as not present. This does not affect the result.';
    App.inter.camera = { status: 'na', note: 'No camera is connected to this computer.' };
    await sleep(3000);
    return;
  }
  let stream;
  try {
    stream = await Promise.race([
      navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } }),
      sleep(10000).then(() => { throw Object.assign(new Error('timeout'), { name: 'Timeout' }); }),
    ]);
  } catch (e) {
    big.textContent = 'Camera could not be opened'; small.textContent = 'It may be in use by another app or its driver may be faulty.';
    App.inter.camera = { status: 'fail', note: 'A camera is installed but no video stream could be opened (' + (e.name || 'error') + ').', auto: true };
    await sleep(3200);
    return;
  }
  const tr = stream.getVideoTracks()[0], set = tr.getSettings ? tr.getSettings() : {};
  video.srcObject = stream;
  const res = set.width ? `${set.width} × ${set.height}` : null;
  big.textContent = 'Camera'; small.textContent = [tr.label, res].filter(Boolean).join(' · ') + ' · analyzing image…';
  const old = $('.cam-metrics'); if (old) old.remove();
  let met = null;
  try { met = await camMetrics(video, tr); } catch (e) { }
  small.textContent = [tr.label, res].filter(Boolean).join(' · ');
  if (met) {
    const box = document.createElement('div'); box.className = 'cam-metrics';
    const chips = [];
    if (has(met.fps)) chips.push([`${fmt(met.fps, 0)} fps`, met.fps < 15]);
    chips.push([`Brightness ${met.brightness}%`, met.brightness < 12 || met.brightness > 92]);
    chips.push([`Detail ${fmt(met.sharpness)}`, met.sharpness < 12]);
    if (met.brightness < 4) chips.push(['Image is black: lens covered or privacy shutter closed?', true]);
    box.innerHTML = chips.map(([t, bad]) => `<span class="${bad ? 'bad' : ''}">${esc(t)}</span>`).join('');
    $('.cam-text').appendChild(box);
  }
  await sleep(1800);
  const a = await ask({ title: 'Does the image look right?', sub: 'Check sharpness, color and brightness.', opts: [['pass', 'Image looks good'], ['warn', 'Blurry or discolored'], ['fail', 'No image']], extra: [['skip', 'Skip']] });
  App.inter.camera = { status: a.v, note: a.v === 'skip' ? 'Skipped by the operator.' : a.label, label: tr.label, res, fps: met && met.fps, brightness: met && met.brightness, sharpness: met && met.sharpness };
  const mb = $('.cam-metrics'); if (mb) mb.remove();
  stream.getTracks().forEach(t => t.stop()); video.srcObject = null;
}

async function camMetrics(video, tr) {
  await new Promise(r => { if (video.readyState >= 2) r(); else { video.onloadeddata = r; setTimeout(r, 3000); } });
  let frames = 0; const t0 = performance.now();
  const rvfc = !!video.requestVideoFrameCallback;
  if (rvfc) { const cb = () => { frames++; if (performance.now() - t0 < 2000) video.requestVideoFrameCallback(cb); }; video.requestVideoFrameCallback(cb); }
  await sleep(2050);
  const set = tr.getSettings ? tr.getSettings() : {};
  const fps = rvfc ? frames / ((performance.now() - t0) / 1000) : (set.frameRate || null);
  const w = 160, h = 90, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(video, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, gray = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0; i < w * h; i++) { const y = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; gray[i] = y; sum += y; }
  let l1 = 0, l2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, L = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]; l1 += L; l2 += L * L; n++; }
  return { fps: fps ? Math.round(fps * 10) / 10 : null, brightness: Math.round(sum / (w * h) / 255 * 100), sharpness: Math.round(l2 / n - (l1 / n) * (l1 / n)) };
}

// =============================================================== KEYBOARD ==
const KEYROWS = (() => {
  const L = (s) => s.split(' ').map(c => ['Key' + c, c]);
  const D = '1234567890'.split('').map(d => ['Digit' + d, d]);
  return [
    [['Escape', 'Esc'], '_', ...Array.from({ length: 12 }, (_, i) => ['F' + (i + 1), 'F' + (i + 1)])],
    [['Backquote', '`'], ...D, ['Minus', '-'], ['Equal', '='], ['Backspace', '⌫', 2]],
    [['Tab', 'Tab', 1.5], ...L('Q W E R T Y U I O P'), ['BracketLeft', '['], ['BracketRight', ']'], ['Backslash', '\\', 1.5]],
    [['CapsLock', 'Caps', 1.8], ...L('A S D F G H J K L'), ['Semicolon', ';'], ['Quote', "'"], ['Enter', 'Enter', 2.2]],
    [['ShiftLeft', 'Shift', 1.3], ['IntlBackslash', '<'], ...L('Z X C V B N M'), ['Comma', ','], ['Period', '.'], ['Slash', '/'], ['ShiftRight', 'Shift', 2.7]],
    [['ControlLeft', 'Ctrl', 1.4], ['MetaLeft', 'Win', 1.2], ['AltLeft', 'Alt', 1.2], ['Space', '', 6], ['AltRight', 'Alt Gr', 1.2], ['ContextMenu', 'Menu', 1.2], ['ControlRight', 'Ctrl', 1.4], '_', ['ArrowLeft', '←'], ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['ArrowRight', '→']],
  ];
})();
function keysTest() {
  scene('sc-keys'); hud('Keyboard and mouse'); accent('#64d2ff');
  const kbd = $('#kbd');
  kbd.innerHTML = KEYROWS.map(r => `<div class="r">${r.map(k => k === '_' ? '<span class="gap"></span>' : `<span class="k" data-code="${k[0]}" style="flex-grow:${k[2] || 1}">${esc(k[1])}</span>`).join('')}</div>`).join('');
  const hit = new Set(), mouse = new Set(), held = new Set();
  let maxHeld = 0;
  const onUp = (e) => { held.delete(e.code); };
  const onBlur = () => held.clear();
  const wrap = $('.keys-wrap');
  let actions = $('.keys-actions', wrap);
  if (!actions) { actions = document.createElement('div'); actions.className = 'ask-opts keys-actions'; wrap.appendChild(actions); }
  actions.innerHTML = `<button class="ask-opt pass" data-v="pass">All inputs respond</button><button class="ask-opt fail" data-v="fail">Some keys or buttons fail</button><button class="ask-opt" data-v="skip">Skip</button>`;
  return new Promise(res => {
    const onKey = (e) => {
      e.preventDefault();
      hit.add(e.code);
      held.add(e.code); if (held.size > maxHeld) { maxHeld = held.size; $('#kb-roll').textContent = maxHeld; }
      const el = kbd.querySelector(`.k[data-code="${e.code}"]`);
      kbd.querySelectorAll('.k.now').forEach(k => k.classList.remove('now'));
      if (el) { el.classList.add('hit', 'now'); if (e.key && e.key.length === 1 && e.key !== ' ') el.textContent = e.key.toUpperCase(); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('now'), 260); }
      $('#kb-count').textContent = hit.size;
      $('#kb-last').textContent = (e.key === ' ' ? 'Space' : e.key || e.code).slice(0, 8);
    };
    const pad = $('#mouse-pad');
    const mark = (k, sel) => { mouse.add(k); const el = pad.querySelector(sel); if (el) el.classList.add('hit'); $('#ms-count').textContent = mouse.size + '/4'; };
    const md = e => { e.preventDefault(); if (e.button === 0) mark('left', '.mb.l'); if (e.button === 1) mark('middle', '.wheel'); if (e.button === 2) mark('right', '.mb.r'); };
    const cm = e => e.preventDefault();
    const wh = e => { e.preventDefault(); mark('wheel', '.wheel'); };
    pad.addEventListener('mousedown', md); pad.addEventListener('contextmenu', cm); pad.addEventListener('wheel', wh, { passive: false });
    window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onUp, true); window.addEventListener('blur', onBlur);
    actions.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onUp, true); window.removeEventListener('blur', onBlur);
      pad.removeEventListener('mousedown', md); pad.removeEventListener('contextmenu', cm); pad.removeEventListener('wheel', wh);
      const v = b.dataset.v;
      App.inter.input = { status: v, note: v === 'skip' ? 'Skipped by the operator.' : b.textContent, keys: hit.size, mouse: [...mouse], rollover: maxHeld };
      res();
    }));
  });
}

// ================================================================ GUIDED ==
function gSet(count, title, sub) {
  $('#g-count').textContent = count || '';
  const t = $('#g-title'); t.textContent = title; retrigger(t);
  $('#g-sub').textContent = sub || '';
}
function gChoose(opts, extra = []) {
  return new Promise(res => {
    const o = $('#g-opts'), x = $('#g-extra');
    o.innerHTML = opts.map(([v, l], i) => `<button class="ask-opt ${v}" data-v="${v}"><span>${esc(l)}</span><kbd>PRESS ${i + 1}</kbd></button>`).join('');
    x.innerHTML = extra.map(([v, l]) => `<button class="ask-link" data-v="${v}">${esc(l)}</button>`).join('');
    let open = true;
    const done = (v) => { if (!open) return; open = false; window.removeEventListener('keydown', key, true); o.innerHTML = ''; x.innerHTML = ''; res(v); };
    const key = (e) => { const n = parseInt(e.key, 10); if (n >= 1 && n <= opts.length) { e.preventDefault(); e.stopPropagation(); done(opts[n - 1][0]); } };
    [...o.querySelectorAll('button'), ...x.querySelectorAll('button')].forEach(b => b.addEventListener('click', () => done(b.dataset.v)));
    window.addEventListener('keydown', key, true);
    gChoose.cancel = () => done(null);
  });
}

// ========================================================= VOLUME CONTROL ==
async function volumeTest() {
  scene('sc-guided'); hud('Volume control'); accent('#0a84ff');
  $('#g-visual').innerHTML = `<div class="vol" id="vol"><div class="vol-row"><b class="vol-num" id="vol-num">—</b><span class="vol-unit">%</span></div><div class="vol-bar"><i id="vol-bar"></i></div><div class="vol-steps"><span class="vol-step" id="vs-down">Volume down</span><span class="vol-step" id="vs-up">Volume up</span><span class="vol-step" id="vs-mute">Mute and unmute</span></div></div>`;
  gSet('VOLUME CONTROL', 'Volume control', 'Checking that the volume controls change the system volume.');
  let cur = null, sys = false, active = true, sawMute = false;
  const read = async () => { try { const r = await api('/api/volume', undefined, 3000); if (r && r.ok) { sys = true; cur = r; if (r.muted) sawMute = true; } } catch (e) { } };
  const render = () => {
    if (!cur) { $('#vol-num').textContent = '—'; return; }
    $('#vol-num').textContent = cur.muted ? 'Muted' : cur.level;
    $('.vol-unit').style.display = cur.muted ? 'none' : '';
    $('#vol-bar').style.width = (cur.muted ? 0 : cur.level) + '%';
    $('#vol').classList.toggle('muted', !!cur.muted);
  };
  await read(); render();
  if (!sys) { $('.vol-row').style.display = 'none'; $('.vol-bar').style.display = 'none'; }
  const c = ctx(); try { await c.resume(); } catch (e) { }
  (async () => { while (active) { tone(0, 'blip'); await sleep(900); } })();
  (async () => { while (active && sys) { await read(); render(); await sleep(220); } })();
  const keys = { AudioVolumeDown: 0, AudioVolumeUp: 0, AudioVolumeMute: 0 };
  const onKey = (e) => { if (e.key in keys) keys[e.key]++; };
  window.addEventListener('keydown', onKey, true);
  const how = 'Use the volume keys on the keyboard, or the volume knob on the speakers or monitor.';
  const step = async (id, title, sub, check, manualYes) => {
    const el = $('#' + id); el.classList.add('now');
    gSet('VOLUME CONTROL', title, sub);
    let won = false;
    const auto = (async () => { while (!won) { if (check()) return 'yes'; await sleep(120); } return null; })();
    const opts = sys ? [['no', 'Nothing changes']] : [['yes', manualYes], ['no', 'Nothing changes']];
    const v = await Promise.race([gChoose(opts, [['skip', 'Skip this step']]), auto]);
    won = true; if (gChoose.cancel) gChoose.cancel();
    el.classList.remove('now'); el.classList.add(v === 'yes' ? 'ok' : 'no');
    if (v === 'yes') { $('#g-title').textContent = title.replace(/^.*$/, '✓ Detected'); await sleep(900); }
    return v || 'skip';
  };
  const R = { method: sys ? 'system' : 'manual', start: cur ? cur.level : null };
  let base = cur ? cur.level : 0, k0 = keys.AudioVolumeDown;
  R.down = await step('vs-down', 'Turn the volume down', how,
    () => (cur && (cur.level <= base - 6 || (base <= 6 && cur.level === 0))) || keys.AudioVolumeDown > k0, 'It got quieter');
  base = cur ? cur.level : 0; k0 = keys.AudioVolumeUp;
  R.up = await step('vs-up', 'Now turn it up', 'Leave it at a comfortable listening level for the next tests.',
    () => (cur && !cur.muted && cur.level >= Math.min(100, base + 6)) || keys.AudioVolumeUp > k0, 'It got louder');
  sawMute = !!(cur && cur.muted); k0 = keys.AudioVolumeMute;
  R.mute = await step('vs-mute', 'Mute, then unmute', 'Press the mute key twice, or use the mute button on the speakers.',
    () => (sawMute && cur && !cur.muted) || keys.AudioVolumeMute - k0 >= 2, 'Sound stopped and came back');
  if (sys && cur && (cur.muted || cur.level < 15)) {
    gSet('VOLUME CONTROL', 'Turn the volume back up', 'The next tests play sound. Set the volume to at least 20%.');
    let won = false;
    const auto = (async () => { while (!won) { if (cur && !cur.muted && cur.level >= 20) return 'ok'; await sleep(150); } return null; })();
    await Promise.race([gChoose([['go', 'Continue anyway']]), auto]);
    won = true; if (gChoose.cancel) gChoose.cancel();
  }
  active = false;
  window.removeEventListener('keydown', onKey, true);
  R.end = cur ? cur.level : null;
  const list = [R.down, R.up];
  R.status = list.every(x => x === 'skip') ? 'skip' : list.some(x => x === 'no') ? 'warn' : list.every(x => x === 'yes') ? 'pass' : 'warn';
  App.inter.volume = R;
  $('#g-visual').innerHTML = '';
}

// ===================================================== FREQUENCY RESPONSE ==
const TONES = [[60, 'Deep bass'], [125, 'Bass'], [250, 'Low mids'], [500, 'Mids'], [1000, 'Mids'], [4000, 'Presence'], [8000, 'Treble'], [12000, 'High treble'], [15000, 'Air']];
const fLabel = (f) => f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`;
async function toneTest() {
  scene('sc-guided'); hud('Frequency response'); accent('#bf5af2');
  $('#g-visual').innerHTML = `<div class="tones">${TONES.map(([f, l], i) => `<div class="tone" id="tn-${i}">${fLabel(f)}<small>${esc(l)}</small></div>`).join('')}</div>`;
  const c = ctx(); try { await c.resume(); } catch (e) { }
  const heard = [], missed = [];
  let osc = null, gain = null;
  const stop = () => { try { if (gain) gain.gain.setTargetAtTime(0, c.currentTime, 0.02); if (osc) osc.stop(c.currentTime + 0.1); } catch (e) { } osc = gain = null; };
  let skipped = false;
  for (let i = 0; i < TONES.length; i++) {
    const [f, l] = TONES[i], el = $('#tn-' + i);
    el.classList.add('now');
    gSet(`TONE ${i + 1} OF ${TONES.length} · ${l.toUpperCase()}`, fLabel(f), i === 0 ? 'Can you hear this tone? Very low and very high tones are naturally quieter, especially on small speakers.' : 'Can you hear this tone?');
    let playing = true;
    (async () => {
      while (playing) {
        osc = c.createOscillator(); gain = c.createGain();
        osc.type = 'sine'; osc.frequency.value = f;
        const peak = f <= 125 ? 0.6 : f >= 12000 ? 0.45 : 0.3, t = c.currentTime;
        gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(peak, t + 0.05); gain.gain.setValueAtTime(peak, t + 1.1); gain.gain.linearRampToValueAtTime(0, t + 1.2);
        osc.connect(gain).connect(master); osc.start(t); osc.stop(t + 1.25);
        await sleep(1600);
      }
    })();
    const v = await gChoose([['pass', 'I hear it'], ['fail', 'I hear nothing']], i === 0 ? [['skipall', 'Skip this test']] : []);
    playing = false; stop();
    el.classList.remove('now');
    if (v === 'skipall') { skipped = true; break; }
    (v === 'pass' ? heard : missed).push(f);
    el.classList.add(v === 'pass' ? 'ok' : 'no');
    await sleep(250);
  }
  $('#g-visual').innerHTML = '';
  if (skipped) { App.inter.tones = { status: 'skip' }; return; }
  const mids = [250, 500, 1000, 4000], midMiss = mids.filter(f => missed.includes(f)).length;
  const status = midMiss >= 3 ? 'fail' : midMiss > 0 || (missed.includes(125) && missed.includes(8000)) ? 'warn' : 'pass';
  App.inter.tones = { status, heard, missed, low: heard.length ? Math.min(...heard) : null, high: heard.length ? Math.max(...heard) : null };
}

// ================================================================== TOUCH ==
async function touchTest() {
  scene('sc-touch'); hud('Touch and pointer'); accent('#30d158');
  $('#hud').classList.add('hidden');
  const touchCapable = (navigator.maxTouchPoints || 0) > 0;
  const cv = $('#touch-canvas'), g = cv.getContext('2d'), panel = $('#touch-panel');
  panel.classList.remove('top');
  const W = innerWidth, H = innerHeight;
  const size = Math.max(48, Math.round(Math.min(W, H) / 12));
  const cols = Math.ceil(W / size), rows = Math.ceil(H / size), N = cols * rows, cw = W / cols, ch = H / rows;
  const hit = new Uint8Array(N), litAt = new Float64Array(N);
  let count = 0, showMissing = false, finished = false, kind = null, maxPointers = 0, lastFlip = 0;
  cv.width = W * DPR; cv.height = H * DPR;
  $('#touch-title').textContent = touchCapable ? 'Touch every part of the screen' : 'Paint every part of the screen';
  $('#touch-sub').textContent = touchCapable ? 'Swipe until every square is green. Try several fingers at once to test multi-touch.' : 'No touch screen detected. Hold the left mouse button and drag over every square.';
  const acts = $('#touch-actions');
  acts.innerHTML = `<button class="ask-opt pass" data-v="pass">Done</button><button class="ask-opt fail" data-v="fail">Some areas don't respond</button><button class="ask-opt" data-v="skip">Skip</button>`;
  const update = () => { $('#touch-pct').textContent = count === N ? 100 : Math.floor(100 * count / N); };
  update();
  const mark = (x, y) => {
    const cx = Math.floor(x / cw), cy = Math.floor(y / ch);
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return;
    const i = cy * cols + cx;
    if (!hit[i]) { hit[i] = 1; litAt[i] = performance.now(); count++; update(); }
  };
  const active = new Map();
  const onDown = (e) => {
    if (panel.contains(e.target)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    kind = kind || e.pointerType;
    active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    maxPointers = Math.max(maxPointers, active.size);
    mark(e.clientX, e.clientY);
  };
  const onMove = (e) => {
    const p = active.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y, steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (Math.min(cw, ch) / 3)));
    for (let k = 1; k <= steps; k++) mark(p.x + dx * k / steps, p.y + dy * k / steps);
    p.x = e.clientX; p.y = e.clientY;
    const r = panel.getBoundingClientRect();
    if (e.clientX > r.left - 20 && e.clientX < r.right + 20 && e.clientY > r.top - 20 && e.clientY < r.bottom + 20 && performance.now() - lastFlip > 700) { panel.classList.toggle('top'); lastFlip = performance.now(); }
  };
  const onUp = (e) => active.delete(e.pointerId);
  window.addEventListener('pointerdown', onDown, true); window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true); window.addEventListener('pointercancel', onUp, true);
  const draw = (now) => {
    if (finished) return;
    requestAnimationFrame(draw);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < N; i++) {
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      if (hit[i]) {
        const k = Math.min(1, (now - litAt[i]) / 500);
        g.fillStyle = k < 1 ? `rgba(${Math.round(255 - 207 * k)},${Math.round(255 - 46 * k)},${Math.round(255 - 167 * k)},0.95)` : 'rgba(48,209,88,0.82)';
        g.fillRect(x + 1.5, y + 1.5, cw - 3, ch - 3);
      } else {
        g.fillStyle = showMissing ? 'rgba(255,69,58,0.75)' : 'rgba(255,255,255,0.035)';
        g.fillRect(x + 1.5, y + 1.5, cw - 3, ch - 3);
        g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1; g.strokeRect(x + 1.5, y + 1.5, cw - 3, ch - 3);
      }
    }
    active.forEach(p => { g.beginPath(); g.arc(p.x, p.y, 22, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); });
  };
  requestAnimationFrame(draw);
  const v = await new Promise(res => {
    acts.querySelectorAll('button').forEach(b => b.addEventListener('click', () => res(b.dataset.v)));
    const iv = setInterval(() => { if (count === N) { clearInterval(iv); setTimeout(() => res('auto'), 900); } }, 100);
  });
  if (v === 'fail' && count < N) { showMissing = true; $('#touch-title').textContent = 'Red squares did not respond'; await sleep(1800); }
  finished = true;
  window.removeEventListener('pointerdown', onDown, true); window.removeEventListener('pointermove', onMove, true);
  window.removeEventListener('pointerup', onUp, true); window.removeEventListener('pointercancel', onUp, true);
  const pct = Math.round(1000 * count / N) / 10;
  const status = v === 'skip' ? 'skip' : v === 'fail' ? 'fail' : (v === 'auto' || pct >= 97) ? 'pass' : 'warn';
  App.inter.touch = { status, coveragePct: pct, cells: N, missed: N - count, maxPointers, input: kind || (touchCapable ? 'touch' : 'mouse'), touchscreen: touchCapable };
  $('#hud').classList.remove('hidden');
}

// ============================================================== USB PORTS ==
const GENERIC_USB = /hub|composite|root|generic|mass storage|input device|hid-compliant|usb device$|consumer control|system controller|vendor-defined|keyboard device$|mouse$/i;
async function usbTest() {
  scene('sc-usb'); hud('USB ports'); accent('#30d158');
  const ports = $('#ports'), log = $('#usb-log'), actions = $('#usb-actions');
  const slots = Math.max(4, Math.min(8, arr(App.data && App.data.results && App.data.results.devices && App.data.results.devices.usbControllers).length * 4 || 6));
  const found = [];
  const render = () => {
    const n = Math.max(slots, found.length + (found.length >= slots ? 1 : 0));
    ports.innerHTML = Array.from({ length: n }, (_, i) => found[i]
      ? `<div class="port ok"><span class="pn">Port ${i + 1} ✓</span><span class="pd">${esc(found[i])}</span></div>`
      : `<div class="port"><span class="pn">Port ${i + 1}</span><span class="pd">Not tested</span></div>`).join('');
    $('[data-v="pass"]', actions).disabled = !found.length;
    $('[data-v="pass"] span', actions).textContent = found.length ? `Done · ${plural(found.length, 'port')} work` : 'Plug in a device first';
  };
  actions.innerHTML = `<button class="ask-opt pass" data-v="pass"><span></span></button><button class="ask-opt fail" data-v="fail"><span>A port did not respond</span></button><button class="ask-opt" data-v="skip"><span>Skip</span></button>`;
  render();
  let known = null, active = true, available = true;
  const tick = async () => {
    if (!active) return;
    try {
      const r = await api('/api/usb', undefined, 8000);
      const devs = arr(r && r.devices);
      const ids = new Set(devs.map(d => d.id));
      if (known === null) known = ids;
      else {
        const added = devs.filter(d => !known.has(d.id));
        const removed = [...known].filter(id => !ids.has(id));
        if (added.length) {
          const best = added.map(d => d.name).find(n => n && !GENERIC_USB.test(n)) || added.map(d => d.name).find(Boolean) || 'USB device';
          found.push(best); render(); tone(0, 'blip');
          log.textContent = `Detected: ${best}. Unplug it and try the next port.`;
        } else if (removed.length) log.textContent = 'Device removed. Plug it into the next port.';
        known = ids;
      }
    } catch (e) {
      if (available) { available = false; log.textContent = 'Live USB detection is not available on this computer. Check the ports manually and choose a result.'; }
    }
    if (active) setTimeout(tick, 1200);
  };
  tick();
  await new Promise(res => actions.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    active = false;
    const v = b.dataset.v;
    App.inter.usb = { status: v, note: v === 'skip' ? 'Skipped by the operator.' : b.textContent, ports: found.slice() };
    res();
  })));
}

// ================================================================= FINALE ==
async function finale() {
  scene('sc-finale'); hud('Results'); accent('#30d158');
  $('#hud-dot').classList.add('done');
  const cats = prepareReport();
  const graded = cats.filter(c => ['pass', 'warn', 'fail'].includes(c.status));
  const n = (s) => cats.filter(c => c.status === s).length;
  const score = graded.length ? Math.round(graded.reduce((a, c) => a + (c.status === 'pass' ? 100 : c.status === 'warn' ? 65 : 0), 0) / graded.length) : 0;
  const overall = n('fail') ? 'fail' : n('warn') ? 'warn' : 'pass';
  const color = { pass: '#30d158', warn: '#ff9f0a', fail: '#ff453a' }[overall];
  const saving = saveReport().catch(() => {});
  const title = $('#finale-title'), sub = $('#finale-sub');
  title.textContent = 'Analyzing results'; sub.textContent = `${cats.length} components evaluated`;
  await sleep(1200);
  const fg = $('#ring-fg');
  fg.style.stroke = color; fg.style.color = color;
  fg.style.strokeDashoffset = String(603.2 * (1 - score / 100));
  const t0 = performance.now();
  while (performance.now() - t0 < 2200) {
    const k = 1 - Math.pow(1 - (performance.now() - t0) / 2200, 3);
    $('#ring-num').textContent = Math.round(score * k);
    await sleep(30);
  }
  $('#ring-num').textContent = score;
  title.textContent = { pass: 'This computer is in excellent condition.', warn: 'This computer works, with a few points to review.', fail: 'This computer has issues that need attention.' }[overall];
  retrigger(title);
  sub.textContent = `${n('pass')} passed · ${n('warn')} attention · ${n('fail')} failed`;
  retrigger(sub);
  const chips = $('#chips'); chips.innerHTML = '';
  for (const c of cats) {
    const el = document.createElement('span'); el.className = 'chip';
    el.innerHTML = `<i class="${c.status}"></i>${esc(c.name)}`;
    chips.appendChild(el);
    await sleep(100);
  }
  await Promise.race([saving, sleep(8000)]);
  const btn = $('#btn-report'); btn.hidden = false; retrigger(btn);
  await new Promise(r => { btn.onclick = r; setTimeout(r, 9000); });
  await revealReport();
}
async function revealReport() {
  const rv = $('#reveal');
  rv.classList.add('open');
  await sleep(1150);
  document.body.className = 'report';
  show('screen-report');
  rv.classList.add('gone');
  await sleep(600);
  rv.style.display = 'none';
}

// =================================================================== MAIN ==
// Each stage is isolated: if one throws, the show logs it and moves on.
async function stage(fn, name) {
  try { await fn(); } catch (e) { console.error('Stage failed:', name, e); }
}
(async () => {
  poll();
  await stage(intro, 'intro');
  await stage(scan, 'scan');
  polling = false;
  if (!App.data) App.data = { results: {}, steps: [], elevated: false };
  await stage(displayTest, 'display');
  await stage(gpuTest, 'gpu');
  await stage(soundTest, 'sound');
  await stage(volumeTest, 'volume');
  await stage(toneTest, 'tones');
  await stage(micTest, 'microphone');
  await stage(cameraTest, 'camera');
  await stage(keysTest, 'keyboard');
  await stage(touchTest, 'touch');
  await stage(usbTest, 'usb');
  await stage(finale, 'finale');
})();
})();

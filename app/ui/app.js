/* Desktop Test - interface */
(() => {
'use strict';

// ------------------------------------------------------------------ utils
const $ = (s, el = document) => el.querySelector(s);
const arr = (x) => Array.isArray(x) ? x : (x == null ? [] : [x]);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const has = (v) => v !== null && v !== undefined && v !== '';
const fmt = (n, d = 0) => has(n) && !isNaN(n) ? Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const gb = (v) => has(v) ? (v >= 1000 ? fmt(v / 1000, 1) + ' TB' : fmt(v, v < 10 ? 1 : 0) + ' GB') : '—';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

async function api(path, body, timeoutMs) {
  // Every request has a timeout so a stalled connection can never freeze the interface.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs || (body === undefined ? 4000 : 15000));
  const opt = body === undefined ? { signal: ctl.signal } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal };
  try { const r = await fetch(path, opt); return await r.json(); }
  finally { clearTimeout(timer); }
}

function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  window.scrollTo({ top: 0 });
}

setInterval(() => api('/api/ping', {}).catch(() => {}), 5000);

// ------------------------------------------------------------------ icons
const I = {
  check: '<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="9" fill="#0b0b0c"/><path d="M6 10.2l2.6 2.6L14 7.4" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn: '<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="9" fill="#c27c0e"/><path d="M10 5.5v5.5M10 14v.2" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>',
  system: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  cpu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></svg>',
  memory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="19" height="9" rx="1.5"/><path d="M6 10v3M10 10v3M14 10v3M18 10v3M5 16v2M19 16v2"/></svg>',
  storage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 14h18"/><circle cx="17" cy="16.5" r=".6" fill="currentColor"/></svg>',
  graphics: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="17" height="11" rx="1.5"/><circle cx="11" cy="11.5" r="3"/><path d="M19.5 9h2M19.5 14h2M6 17v2"/></svg>',
  display: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="3.5" width="19" height="13" rx="2"/><path d="M9 20.5h6M12 16.5v4"/><path d="M6.5 7.5l3 3M6.5 10.5l1-1" opacity=".5"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M9 21h6"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6.5" width="13" height="11" rx="2"/><path d="M15.5 10.5l6-3.5v10l-6-3.5"/></svg>',
  keyboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M6 14h.01M18 14h.01M9 14h6"/></svg>',
  network: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 9a14 14 0 0119 0M5.5 12.5a9.5 9.5 0 0113 0M8.5 16a5 5 0 017 0"/><circle cx="12" cy="19" r=".8" fill="currentColor"/></svg>',
  usb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5v15M12 17.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM12 13l-4.5-3V7.5M12 11l4.5-3V5.5"/><rect x="6" y="5.5" width="3" height="2" rx=".5"/><circle cx="16.5" cy="4.5" r="1"/></svg>',
  health: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2.5-6 4 12 2.5-6h5"/></svg>',
  thermo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4.5a2 2 0 014 0v9.3a4 4 0 11-4 0z"/><path d="M12 9v7"/></svg>',
  touch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V5.5a1.5 1.5 0 013 0V11m0-1.5a1.5 1.5 0 013 0V12m0-1a1.5 1.5 0 013 0v4a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L4.6 15a1.5 1.5 0 012.5-1.7L9 15.5"/></svg>',
  wave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12h2M6.5 8v8M10.5 5v14M14.5 9v6M18.5 7v10M21.5 12h0"/></svg>',
  security: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8l7.5 3v5.7c0 4.6-3.2 8.3-7.5 9.7-4.3-1.4-7.5-5.1-7.5-9.7V5.8z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>',
};

const App = { data: null, server: {}, inter: {}, startedAt: new Date(), cats: null };

// ============================================================ EVALUATE ===
function deviceName(sys) {
  if (!sys) return null;
  const junk = /^(To be filled|System Product Name|Default string|System manufacturer|O\.E\.M\.)/i;
  const m = sys.manufacturer && !junk.test(sys.manufacturer) ? sys.manufacturer : null;
  const mo = sys.model && !junk.test(sys.model) ? sys.model : null;
  if (m && mo) return mo.toLowerCase().startsWith(m.toLowerCase().split(' ')[0]) ? mo : `${m} ${mo}`;
  return mo || m || (sys.motherboard ? `Custom PC (${sys.motherboard})` : 'Desktop computer');
}

function worst(list) {
  const rank = { fail: 3, warn: 2, pass: 1, na: 0, skip: 0 };
  return list.reduce((a, b) => (rank[b] || 0) > (rank[a] || 0) ? b : a, 'pass');
}

function evaluate() {
  const R = (App.data && App.data.results) || {};
  const I2 = App.inter;
  const cats = [];
  const add = (c) => { c.findings = c.findings || []; c.kv = c.kv || []; cats.push(c); return c; };
  const errNote = (x, what) => x && x.error ? [{ l: 'warn', t: `${what} could not be read: ${x.error}` }] : [];

  // ---- Processor
  {
    const c = R.cpu || {}, b = R.cpubench || {};
    const f = [...errNote(R.cpu, 'Processor details'), ...errNote(R.cpubench, 'Stress test')];
    let st = R.cpu && !R.cpu.error ? 'pass' : 'warn';
    if (b && !b.error && has(b.multiScore)) {
      if (b.stable === false) { st = 'fail'; f.push({ l: 'fail', t: 'A processor thread stalled during the stress test.' }); }
      if (has(b.sustainedPct) && b.sustainedPct < 75) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `Performance dropped to ${b.sustainedPct}% under sustained load, which indicates thermal or power throttling. Check the CPU cooler, thermal paste and case airflow.` }); }
      else f.push({ l: 'pass', t: `Completed a ${b.durationSec}-second full-load stress test on all ${b.threads} threads with ${b.sustainedPct}% sustained performance.` });
    }
    const su = R.cpusuite || {};
    f.push(...errNote(R.cpusuite, 'Workload suite'));
    if (has(b.clockDropPct) && b.clockDropPct >= 20) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `Clock speed fell ${b.clockDropPct}% during the stress test (to ${fmt(b.clockMinMHz / 1000, 2)} GHz), a sign of thermal or power throttling.` }); }
    else if (has(b.clockLoadMHz)) f.push({ l: 'pass', t: `Held ${fmt(b.clockLoadMHz / 1000, 2)} GHz under full load${has(b.clockBoostMHz) ? ` and boosted to ${fmt(b.clockBoostMHz / 1000, 2)} GHz on a single core` : ''}.` });
    if (has(su.score)) f.push({ l: 'pass', t: `Completed ${arr(su.tests).length} real-world workloads (integer math, floating point, prime numbers, matrix multiply, data hashing, compression, sorting) with a suite score of ${fmt(su.score)} and ${fmt(su.avgScaling, 1)}× average multi-core scaling.` });
    const temp = has(b.tempMaxC) ? b.tempMaxC : has(b.tempAfterC) ? b.tempAfterC : c.temperatureC;
    if (has(temp) && temp >= 90) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `High thermal-zone temperature measured (${fmt(temp)} °C).` }); }
    if (c.status && c.status !== 'OK') { st = 'fail'; f.push({ l: 'fail', t: `Processor reports status “${c.status}”.` }); }
    add({
      id: 'cpu', name: 'Processor', icon: 'cpu', status: st,
      head: c.name || 'Processor', sub: has(c.cores) ? `${c.cores} cores · ${c.threads} threads · ${fmt((c.maxClockMHz || 0) / 1000, 2)} GHz` : '',
      findings: f,
      kv: [['Cores / threads', has(c.cores) ? `${c.cores} / ${c.threads}` : '—'], ['Base clock', has(c.maxClockMHz) ? fmt(c.maxClockMHz / 1000, 2) + ' GHz' : '—'], ['Cache L2 / L3', has(c.l3KB) ? `${fmt(c.l2KB / 1024, 1)} / ${fmt(c.l3KB / 1024, 0)} MB` : '—'],
        ['Single-core score', has(b.singleScore) ? fmt(b.singleScore) : '—'], ['Multi-core score', has(b.multiScore) ? fmt(b.multiScore) : '—'], ['Sustained under load', has(b.sustainedPct) ? b.sustainedPct + '%' : '—'],
        ['Multi-core scaling', has(b.scaling) ? b.scaling + '×' : '—'], ['Virtualization', c.virtualization === true ? 'Enabled' : c.virtualization === false ? 'Disabled' : '—'], ['Temperature (max)', has(temp) ? fmt(temp) + ' °C' : 'Not exposed'],
        ['Suite score', has(su.score) ? fmt(su.score) : '—'], ['Clock idle / boost', has(b.clockIdleMHz) || has(b.clockBoostMHz) ? `${has(b.clockIdleMHz) ? fmt(b.clockIdleMHz / 1000, 2) : '—'} / ${has(b.clockBoostMHz) ? fmt(b.clockBoostMHz / 1000, 2) : '—'} GHz` : '—'], ['Clock under full load', has(b.clockLoadMHz) ? `${fmt(b.clockLoadMHz / 1000, 2)} GHz (min ${fmt(b.clockMinMHz / 1000, 2)})` : '—']],
      extra: (arr(b.samples).length ? spark(b.samples, `Throughput over the ${arr(b.samples).length}-second stress test`) : '')
        + (arr(su.tests).length ? table(['Workload', 'Single core', 'All cores', 'Scaling'], arr(su.tests).map(t => [t.name, `${fmt(t.single, t.single < 100 ? 1 : 0)} ${t.unit}`, `${fmt(t.multi, t.multi < 100 ? 1 : 0)} ${t.unit}`, has(t.scaling) ? t.scaling + '×' : '—'])) : ''),
    });
  }

  // ---- Memory
  {
    const m = R.memory || {}, b = R.membench || {};
    const f = [...errNote(R.memory, 'Memory details'), ...errNote(R.membench, 'Memory test')];
    let st = R.memory && !R.memory.error ? 'pass' : 'warn';
    if (has(b.errors)) {
      if (b.errors > 0) { st = 'fail'; f.push({ l: 'fail', t: `${fmt(b.errors)} memory errors detected during pattern verification. Faulty RAM modules can cause crashes and data corruption; run an extended memory test and replace defective modules.` }); }
      else f.push({ l: 'pass', t: `${fmt(b.testedMB)} MB verified with ${b.patterns} write/verify patterns${arr(b.patternNames).length ? ' (' + arr(b.patternNames).join(', ') + ')' : ''} on every core with zero errors.` });
    }
    const ms = R.memsuite || {};
    f.push(...errNote(R.memsuite, 'Bandwidth test'));
    if (has(ms.readGBs)) {
      f.push({ l: 'pass', t: `Bandwidth ${fmt(ms.readGBs, 1)} GB/s read, ${fmt(ms.writeGBs, 1)} GB/s write, ${fmt(ms.copyGBs, 1)} GB/s copy; RAM latency ${fmt(ms.latRamNs)} ns.` });
      if (ms.latRamNs > 160) f.push({ l: 'info', t: 'Memory latency is high; single-channel memory or a low memory clock is a common cause.' });
    }
    const it = R.integrity || {};
    if (it.memoryDiagnostic === 'Errors found') { st = 'fail'; f.push({ l: 'fail', t: `Windows Memory Diagnostic reported memory errors${it.memoryDiagnosticDate ? ' on ' + it.memoryDiagnosticDate : ''}.` }); }
    if (has(m.totalGB) && m.totalGB < 7.5) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `${gb(m.totalGB)} installed. At least 8 GB is recommended for current Windows versions.` }); }
    const mods = arr(m.modules);
    const types = [...new Set(mods.map(x => x.type).filter(Boolean))].join(', ');
    const speed = mods.length ? Math.max(...mods.map(x => x.speedMHz || 0)) : null;
    if (mods.length === 1 && m.slotsTotal > 1) f.push({ l: 'info', t: 'A single memory module is installed; adding a matching module would enable dual-channel mode and improve performance.' });
    add({
      id: 'memory', name: 'Memory', icon: 'memory', status: st,
      head: has(m.installedGB || m.totalGB) ? `${gb(m.installedGB || m.totalGB)} ${types}`.trim() : 'Memory',
      sub: [speed ? `${speed} MT/s` : null, m.slotsTotal ? `${m.slotsUsed} of ${m.slotsTotal} slots used` : null].filter(Boolean).join(' · '),
      findings: f,
      kv: [['Installed', gb(m.installedGB || m.totalGB)], ['Available now', gb(m.availableGB)], ['Slots used', m.slotsTotal ? `${m.slotsUsed} / ${m.slotsTotal}` : '—'],
        ['Type', types || '—'], ['Speed', speed ? `${speed} MT/s` : '—'], ['Maximum supported', has(m.maxGB) ? gb(m.maxGB) : '—'],
        ['Read bandwidth', has(ms.readGBs) ? fmt(ms.readGBs, 1) + ' GB/s' : '—'], ['Write bandwidth', has(ms.writeGBs) ? fmt(ms.writeGBs, 1) + ' GB/s' : '—'], ['Copy bandwidth', has(ms.copyGBs) ? fmt(ms.copyGBs, 1) + ' GB/s' : '—'],
        ['Latency L1 / L2', has(ms.latL1ns) ? `${fmt(ms.latL1ns, 1)} / ${fmt(ms.latL2ns, 1)} ns` : '—'], ['Latency L3 / RAM', has(ms.latL3ns) ? `${fmt(ms.latL3ns, 1)} / ${fmt(ms.latRamNs)} ns` : '—'], ['Pattern test errors', has(b.errors) ? `${fmt(b.errors)} in ${fmt(b.testedMB)} MB` : '—']],
      extra: mods.length ? table(['Slot', 'Size', 'Type', 'Speed', 'Manufacturer', 'Part number'], mods.map(x => [x.slot, gb(x.capacityGB), x.type, x.speedMHz ? x.speedMHz + ' MT/s' : '—', x.manufacturer, x.partNumber])) : '',
    });
  }

  // ---- Storage
  {
    const s = R.storage || {}, b = R.diskbench || {};
    const f = [...errNote(R.storage, 'Storage details'), ...errNote(R.diskbench, 'Speed test')];
    const disks = arr(s.disks).filter(d => !/usb/i.test(d.busType || ''));
    let st = disks.length ? 'pass' : 'warn';
    if (!disks.length && !s.error) f.push({ l: 'warn', t: 'No internal storage device was reported.' });
    disks.forEach(d => {
      const n = d.name || 'Disk';
      if (/unhealthy/i.test(d.health)) { st = 'fail'; f.push({ l: 'fail', t: `${n} reports an Unhealthy status. Back up data and replace the drive.` }); }
      else if (/warning/i.test(d.health)) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `${n} reports a Warning health status.` }); }
      if (has(d.wearPercent) && d.wearPercent >= 90) { st = 'fail'; f.push({ l: 'fail', t: `${n} has used ${d.wearPercent}% of its rated write endurance.` }); }
      else if (has(d.wearPercent) && d.wearPercent >= 70) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `${n} has used ${d.wearPercent}% of its rated write endurance.` }); }
      if (has(d.temperatureC) && d.temperatureC >= 70) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `${n} is running hot at ${d.temperatureC} °C.` }); }
      if (has(d.readErrors) && d.readErrors > 0) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `${n} has recorded ${fmt(d.readErrors)} uncorrected read errors.` }); }
    });
    if (s.smartPredictFailure) { st = 'fail'; f.push({ l: 'fail', t: 'SMART predicts an imminent drive failure. Back up data immediately.' }); }
    if (s.diskErrors30d > 0) { st = worst([st, s.diskErrors30d >= 5 ? 'fail' : 'warn']); f.push({ l: s.diskErrors30d >= 5 ? 'fail' : 'warn', t: `${plural(s.diskErrors30d, 'disk error')} (bad blocks or I/O failures) logged by Windows in the last 30 days.` }); }
    const sysVol = arr(s.volumes).find(v => v.system);
    if (sysVol && sysVol.sizeGB && sysVol.freeGB / sysVol.sizeGB < 0.1) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `The system drive ${sysVol.letter}: has only ${gb(sysVol.freeGB)} free (${Math.round(100 * sysVol.freeGB / sysVol.sizeGB)}%).` }); }
    const sysDisk = disks[0];
    if (has(b.seqReadMBps)) {
      if (b.seqReadMBps < 60) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `Sequential read speed of ${fmt(b.seqReadMBps)} MB/s is unusually low for the system drive.` }); }
      else f.push({ l: 'pass', t: `System drive delivers ${fmt(b.seqReadMBps)} MB/s read, ${fmt(b.seqWriteMBps)} MB/s write and ${fmt(b.random4kIops)} random 4K read operations per second.` });
    }
    if (disks.some(d => /hdd/i.test(d.mediaType)) && has(b.random4kIops) && b.random4kIops < 300) f.push({ l: 'info', t: 'The system runs on a mechanical hard drive. Upgrading to an SSD would greatly improve responsiveness.' });
    if (st === 'pass' && disks.length && !f.some(x => x.l !== 'info' && x.l !== 'pass')) f.unshift({ l: 'pass', t: `${plural(disks.length, 'drive')} report a healthy status.` });
    add({
      id: 'storage', name: 'Storage', icon: 'storage', status: st,
      head: sysDisk ? `${sysDisk.name || 'Drive'}` : 'Storage',
      sub: sysDisk ? [gb(sysDisk.sizeGB), sysDisk.mediaType && sysDisk.mediaType !== 'Unspecified' ? sysDisk.mediaType : null, sysDisk.busType].filter(Boolean).join(' · ') : '',
      findings: f,
      kv: [['Sequential read', has(b.seqReadMBps) ? fmt(b.seqReadMBps) + ' MB/s' : '—'], ['Sequential write', has(b.seqWriteMBps) ? fmt(b.seqWriteMBps) + ' MB/s' : '—'], ['Random 4K read / write', has(b.random4kIops) ? `${fmt(b.random4kIops)} / ${has(b.random4kWriteIops) ? fmt(b.random4kWriteIops) : '—'} IOPS` : '—'],
        ['Random 4K throughput', has(b.random4kReadMBps) ? `${fmt(b.random4kReadMBps, 1)} MB/s read · ${has(b.random4kWriteMBps) ? fmt(b.random4kWriteMBps, 1) : '—'} MB/s write` : '—'],
        ['Speed test size', has(b.testedMB) ? fmt(b.testedMB) + ' MB, unbuffered' : '—'],
        ['Disk errors (30 days)', has(s.diskErrors30d) ? s.diskErrors30d : '—'], ['File system errors (30 days)', has(s.ntfsErrors30d) ? s.ntfsErrors30d : '—'], ['SMART prediction', s.smartPredictFailure ? 'Failure predicted' : (has(s.smartPredictFailure) ? 'OK' : '—')]],
      extra: (has(b.seqReadMBps) ? table(['Speed test', 'Result', 'What it means'], [
          ['Sequential read', fmt(b.seqReadMBps) + ' MB/s', 'Opening large files, loading games and applications'],
          ['Sequential write', fmt(b.seqWriteMBps) + ' MB/s', 'Copying and saving large files'],
          ['Random 4K read', fmt(b.random4kIops) + ' IOPS' + (has(b.random4kReadMBps) ? ` · ${fmt(b.random4kReadMBps, 1)} MB/s` : ''), 'Boot time and everyday responsiveness'],
          ['Random 4K write', has(b.random4kWriteIops) ? fmt(b.random4kWriteIops) + ' IOPS' + (has(b.random4kWriteMBps) ? ` · ${fmt(b.random4kWriteMBps, 1)} MB/s` : '') : '—', 'Installing software, updates and small-file work']]) : '')
        + (disks.length ? table(['Drive', 'Type', 'Interface', 'Capacity', 'Health', 'Temp', 'Wear', 'Power-on'], disks.map(d => [d.name, d.mediaType, d.busType, gb(d.sizeGB), d.health, has(d.temperatureC) ? d.temperatureC + ' °C' : '—', has(d.wearPercent) ? d.wearPercent + '%' : '—', has(d.powerOnHours) ? fmt(d.powerOnHours) + ' h' : '—'])) : '')
        + (arr(s.volumes).length ? table(['Volume', 'Label', 'File system', 'Size', 'Free', 'Health'], arr(s.volumes).map(v => [v.letter + ':', v.label, v.fileSystem, gb(v.sizeGB), gb(v.freeGB) + (v.sizeGB ? ` (${Math.round(100 * v.freeGB / v.sizeGB)}%)` : ''), v.health])) : ''),
    });
  }

  // ---- Graphics
  {
    const g = R.graphics || {};
    const gpus = arr(g.gpus).filter(x => !/remote|virtual|indirect|parsec|meta|citrix/i.test(x.name || ''));
    const f = [...errNote(R.graphics, 'Graphics details')];
    let st = gpus.length ? 'pass' : 'warn';
    gpus.forEach(x => {
      if (x.errorCode && x.errorCode !== 0) { st = 'fail'; f.push({ l: 'fail', t: `${x.name} has a device error (code ${x.errorCode}).` }); }
      if (/basic display|basic render/i.test(x.name || '')) { st = worst([st, 'warn']); f.push({ l: 'warn', t: 'No graphics driver is installed; Windows is using the Basic Display Adapter. Install the manufacturer driver.' }); }
    });
    if (st === 'pass') f.push({ l: 'pass', t: `${plural(gpus.length, 'graphics adapter')} detected and operating normally.` });
    const main = gpus.slice().sort((a, b) => (b.vramGB || 0) - (a.vramGB || 0))[0] || {};
    add({
      id: 'graphics', name: 'Graphics', icon: 'graphics', status: st,
      head: main.name || 'Graphics adapter', sub: [main.vramGB ? gb(main.vramGB) + ' memory' : null, main.driverVersion ? 'Driver ' + main.driverVersion : null].filter(Boolean).join(' · '),
      findings: f,
      kv: [['Resolution', main.resolution || '—'], ['Refresh rate', main.refreshHz ? main.refreshHz + ' Hz' : '—'], ['Driver date', main.driverDate || '—']],
      extra: gpus.length > 1 ? table(['Adapter', 'Memory', 'Driver', 'Status'], gpus.map(x => [x.name, x.vramGB ? gb(x.vramGB) : '—', x.driverVersion, x.status])) : '',
    });
  }

  // ---- Graphics performance (WebGL stress test, run in the interface)
  {
    const p = I2.gpu || {};
    const f = [];
    let st = p.status || 'skip';
    if (p.status === 'fail') f.push({ l: 'fail', t: p.note || 'The graphics stress test could not run.' });
    if (p.software) { st = worst([st, 'warn']); f.push({ l: 'warn', t: 'Graphics are rendered in software; hardware acceleration is not active. Check the graphics driver.' }); }
    if (p.contextLost) { st = 'fail'; f.push({ l: 'fail', t: 'The graphics driver reset during the stress test (context lost). This can indicate an unstable GPU or driver.' }); }
    if (has(p.avgFps) && !p.contextLost) f.push({ l: st === 'pass' ? 'pass' : 'info', t: `Rendered a full-screen 3D scene for ${p.seconds} seconds at ${fmt(p.avgFps, 1)} fps on average (1% low ${fmt(p.lowFps, 1)} fps) without errors.` });
    if (p.status === 'skip') f.push({ l: 'info', t: 'The graphics stress test was skipped.' });
    add({
      id: 'gpuperf', name: 'Graphics performance', icon: 'graphics', status: st,
      head: has(p.score) ? `Score ${fmt(p.score)}` : 'Graphics stress test', sub: p.renderer || '',
      findings: f,
      kv: [['Average', has(p.avgFps) ? fmt(p.avgFps, 1) + ' fps' : '—'], ['1% low', has(p.lowFps) ? fmt(p.lowFps, 1) + ' fps' : '—'], ['Render size', p.size || '—'],
        ['Frames rendered', has(p.frames) ? fmt(p.frames) : '—'], ['Duration', has(p.seconds) ? p.seconds + ' s' : '—'], ['GPU score', has(p.score) ? fmt(p.score) : '—']],
    });
  }

  // ---- Display (interactive)
  {
    const d = I2.display || {}, g = R.graphics || {}, rf = I2.refresh || {};
    const mons = arr(g.monitors);
    const f = [];
    if (d.status === 'pass') f.push({ l: 'pass', t: 'Full-screen color test showed no dead pixels, lines or backlight defects.' });
    if (d.status === 'warn') f.push({ l: 'warn', t: 'Minor visual defects were observed during the full-screen color test.' });
    if (d.status === 'fail') f.push({ l: 'fail', t: 'Dead or stuck pixels, lines or major defects were observed on the display.' });
    if (d.status === 'skip') f.push({ l: 'info', t: 'The display check was skipped.' });
    if (has(rf.hz)) f.push({ l: 'info', t: `Measured refresh rate ${fmt(rf.hz, 1)} Hz with ${fmt(rf.droppedPct, 1)}% dropped frames during the motion test.` });
    add({
      id: 'display', name: 'Display', icon: 'display', status: d.status || 'skip', kv: [['Measured refresh rate', has(rf.hz) ? fmt(rf.hz, 1) + ' Hz' : '—'], ['Dropped frames', has(rf.droppedPct) ? fmt(rf.droppedPct, 1) + '%' : '—'], ['Resolution', (arr(g.gpus).find(x => x.resolution) || {}).resolution || '—']],
      head: mons[0] && mons[0].name ? mons[0].name : 'Connected display',
      sub: [mons[0] && mons[0].sizeInches ? mons[0].sizeInches + '″' : null, arr(g.gpus)[0] && arr(g.gpus)[0].resolution].filter(Boolean).join(' · '),
      findings: f,
      extra: mons.length ? table(['Monitor', 'Manufacturer', 'Size', 'Year'], mons.map(m => [m.name, m.manufacturer, m.sizeInches ? m.sizeInches + '″' : '—', m.year])) : '',
    });
  }

  // ---- Speakers
  {
    const a = R.audio || {}, t = I2.speakers || {};
    const outs = arr(a.outputs), active = outs.filter(o => o.state === 'Active');
    const f = [];
    let st = t.status || 'skip';
    const mic = I2.microphone || {}, loopOk = !!(mic.loopback && mic.loopback.detected);
    const heard = t.status === 'pass' || t.status === 'warn' || loopOk;
    if (!active.length && !a.error) {
      // Sound confirmed by the operator or the loopback test outranks the device list.
      if (heard) f.push({ l: 'info', t: 'Windows did not list an active output endpoint, but sound output was confirmed during testing.' });
      else { st = outs.length ? 'warn' : 'fail'; f.push({ l: st, t: outs.length ? 'Audio outputs exist but none are active (unplugged or disabled).' : 'No audio output device was found.' }); }
    }
    if (t.status === 'pass') f.push({ l: 'pass', t: 'Left channel, right channel and the full frequency sweep were heard clearly.' });
    if (loopOk) f.push({ l: 'pass', t: `Speaker output was also verified automatically: the microphone picked up the test tone ${mic.loopback.deltaDb} dB above the background.` });
    if (st === 'skip' && loopOk) st = 'pass';
    if (t.status === 'warn') f.push({ l: 'warn', t: 'Audio output is distorted or one channel is missing.' });
    if (t.status === 'fail') f.push({ l: 'fail', t: 'No sound was heard from the speakers.' });
    if (t.status === 'skip') f.push({ l: 'info', t: 'The speaker check was skipped.' });
    add({
      id: 'speakers', name: 'Audio output', icon: 'speaker', status: st,
      head: active[0] ? active[0].name : (outs[0] ? outs[0].name : (heard ? 'Audio output' : 'No output found')), sub: (active[0] || outs[0] || {}).adapter || '',
      findings: f,
      kv: [['Active outputs', `${active.length} of ${outs.length}`], ['Channel test', t.status ? LABEL[t.status] : '—'], ['Loopback check', mic.loopback ? (loopOk ? 'Tone detected' : 'Not detected') : '—']],
      extra: outs.length ? table(['Output', 'Device', 'State'], outs.map(o => [o.name, o.adapter, o.state])) : '',
    });
  }

  // ---- Volume control
  {
    const v = I2.volume || {};
    const f = [];
    const lab = { yes: 'works', no: 'did not respond', skip: 'not tested' };
    if (v.status && v.status !== 'skip') {
      f.push({ l: v.down === 'yes' ? 'pass' : v.down === 'no' ? 'warn' : 'info', t: `Volume down ${lab[v.down] || 'not tested'}.` });
      f.push({ l: v.up === 'yes' ? 'pass' : v.up === 'no' ? 'warn' : 'info', t: `Volume up ${lab[v.up] || 'not tested'}.` });
      f.push({ l: v.mute === 'yes' ? 'pass' : 'info', t: `Mute ${v.mute === 'yes' ? 'and unmute work' : v.mute === 'no' ? 'did not respond' : 'was not tested'}.` });
      if (v.method === 'system') f.push({ l: 'info', t: 'Changes were verified by reading the Windows master volume directly.' });
    } else f.push({ l: 'info', t: 'The volume control check was skipped.' });
    add({ id: 'volume', name: 'Volume control', icon: 'speaker', status: v.status || 'skip', head: v.status === 'pass' ? 'Volume controls work' : v.status === 'warn' ? 'Some controls did not respond' : 'Volume control', sub: has(v.start) ? `System volume ${v.start}% → ${has(v.end) ? v.end : '—'}%` : '', findings: f });
  }

  // ---- Frequency response
  {
    const t = I2.tones || {};
    const f = [];
    const fl = (x) => x >= 1000 ? `${x / 1000} kHz` : `${x} Hz`;
    if (arr(t.heard).length) f.push({ l: t.status === 'pass' ? 'pass' : 'info', t: `Audible range from ${fl(t.low)} to ${fl(t.high)}.` });
    if (arr(t.missed).length) f.push({ l: t.status === 'pass' ? 'info' : t.status, t: `Not heard: ${arr(t.missed).map(fl).join(', ')}. ${t.status === 'pass' ? 'Very low and very high tones are often inaudible on small speakers.' : 'Missing mid-range tones point to a damaged speaker or a wiring problem.'}` });
    if (t.status === 'skip' || !t.status) f.push({ l: 'info', t: 'The frequency response check was skipped.' });
    add({ id: 'tones', name: 'Frequency response', icon: 'wave', status: t.status || 'skip', head: arr(t.heard).length ? `${fl(t.low)} – ${fl(t.high)}` : 'Frequency response', sub: arr(t.heard).length ? `${t.heard.length} of ${t.heard.length + arr(t.missed).length} test tones heard` : '', findings: f });
  }

  // ---- Microphone
  {
    const a = R.audio || {}, t = I2.microphone || {};
    const ins = arr(a.inputs), active = ins.filter(o => o.state === 'Active');
    const f = [];
    let st = t.status || 'skip';
    if (t.status === 'pass') f.push({ l: 'pass', t: `Microphone captured a clear signal${has(t.peak) ? ` (peak level ${t.peak})` : ''} and played back correctly.` });
    if (t.status === 'warn') f.push({ l: 'warn', t: `Microphone signal is weak or noisy${has(t.peak) ? ` (peak level ${t.peak})` : ''}.` });
    if (t.status === 'fail') f.push({ l: 'fail', t: t.auto ? t.note : 'No usable signal was captured from the microphone.' });
    if (t.status === 'skip') f.push({ l: 'info', t: 'The microphone check was skipped.' });
    if (t.loopback) f.push(t.loopback.detected ? { l: 'pass', t: `Automatic loopback: the microphone picked up the speaker test tone ${t.loopback.deltaDb} dB above the background, confirming both work.` } : { l: 'info', t: 'Automatic loopback: the speaker test tone was not picked up (normal with headphones or distant speakers).' });
    if (has(t.noiseDb) && t.noiseDb > -35) f.push({ l: 'info', t: `Background noise is high (${t.noiseDb} dBFS); recordings may sound noisy.` });
    add({
      id: 'microphone', kv: [['Background noise', has(t.noiseDb) ? t.noiseDb + ' dBFS' : '—'], ['Peak level', has(t.peak) ? t.peak + ' / 100' : '—'], ['Speaker loopback', t.loopback ? (t.loopback.detected ? `Detected (+${t.loopback.deltaDb} dB)` : 'Not detected') : '—']], name: 'Microphone', icon: 'mic', status: st,
      head: active[0] ? active[0].name : (ins[0] ? ins[0].name : (t.status === 'pass' ? 'Microphone' : 'No microphone')), sub: (active[0] || ins[0] || {}).adapter || '',
      findings: f,
      extra: ins.length ? table(['Input', 'Device', 'State'], ins.map(o => [o.name, o.adapter, o.state])) : '',
    });
  }

  // ---- Camera
  {
    const t = I2.camera || {};
    const f = [];
    if (t.status === 'pass') f.push({ l: 'pass', t: `Camera delivered a clear live image${t.res ? ' at ' + t.res : ''}.` });
    if (t.status === 'warn') f.push({ l: 'warn', t: 'Camera image is blurry, dark or discolored.' });
    if (t.status === 'fail') f.push({ l: 'fail', t: t.note || 'Camera returned no image.' });
    if (t.status === 'na') f.push({ l: 'info', t: 'No camera is connected. This does not affect the overall result.' });
    if (t.status === 'skip') f.push({ l: 'info', t: 'The camera check was skipped.' });
    if (has(t.fps) && t.fps < 15) f.push({ l: 'warn', t: `Low camera frame rate (${fmt(t.fps, 0)} fps).` });
    if (has(t.brightness) && t.brightness < 4) f.push({ l: 'warn', t: 'The camera image was completely dark; the lens may be covered or a privacy shutter closed.' });
    const kv = has(t.fps) || has(t.brightness) ? [['Resolution', t.res || '—'], ['Frame rate', has(t.fps) ? fmt(t.fps, 0) + ' fps' : '—'], ['Brightness', has(t.brightness) ? t.brightness + '%' : '—'], ['Detail (sharpness)', has(t.sharpness) ? fmt(t.sharpness) : '—']] : [];
    add({ id: 'camera', name: 'Camera', icon: 'camera', status: t.status || 'skip', head: t.label || (t.status === 'na' ? 'Not present' : 'Camera'), sub: t.res || '', findings: f, kv });
  }

  // ---- Keyboard & mouse
  {
    const t = I2.input || {}, d = R.devices || {};
    const f = [];
    if (has(t.keys)) f.push({ l: t.status === 'fail' ? 'fail' : 'pass', t: `${t.keys} distinct keys and ${arr(t.mouse).length} of 4 mouse inputs (left, right, middle, wheel) were detected.` });
    if (has(t.rollover) && t.rollover > 1) f.push({ l: 'info', t: `Up to ${t.rollover} keys were registered while held down at the same time.` });
    if (t.status === 'fail') f.push({ l: 'fail', t: 'The operator reported unresponsive keys or mouse buttons.' });
    if (t.status === 'skip') f.push({ l: 'info', t: 'The input check was skipped.' });
    add({
      id: 'input', name: 'Keyboard and mouse', icon: 'keyboard', status: t.status || 'skip',
      head: has(t.keys) ? `${t.keys} keys · ${arr(t.mouse).length}/4 mouse inputs` : 'Input devices', sub: [arr(d.keyboards)[0], arr(d.mice)[0]].filter(Boolean).join(' · '),
      findings: f,
    });
  }

  // ---- Touch / pointer coverage
  {
    const t = I2.touch || {};
    const f = [];
    const what = t.touchscreen ? 'touch screen' : 'pointer';
    if (has(t.coveragePct)) {
      if (t.status === 'pass') f.push({ l: 'pass', t: `${t.coveragePct}% of the screen (${t.cells} zones) responded to ${t.input || 'input'} without dead zones.` });
      else f.push({ l: t.status === 'fail' ? 'fail' : 'warn', t: `${t.missed} of ${t.cells} screen zones did not respond (${t.coveragePct}% coverage).` });
      if (t.touchscreen && t.maxPointers > 1) f.push({ l: 'pass', t: `Multi-touch: ${t.maxPointers} simultaneous touch points detected.` });
      if (!t.touchscreen) f.push({ l: 'info', t: 'No touch screen is present; the test verified pointer tracking across the whole display.' });
    } else f.push({ l: 'info', t: 'The screen coverage check was skipped.' });
    add({ id: 'touch', name: t.touchscreen ? 'Touch screen' : 'Screen coverage', icon: 'touch', status: t.status || 'skip', head: has(t.coveragePct) ? `${t.coveragePct}% coverage` : 'Screen coverage', sub: has(t.coveragePct) ? `${t.cells} zones · ${what}${t.touchscreen ? ` · ${t.maxPointers} touch points` : ''}` : '', findings: f });
  }

  // ---- Thermals and power
  {
    const t = R.thermals || {}, b = R.cpubench || {};
    const f = [...errNote(R.thermals, 'Sensors')];
    let st = R.thermals && !R.thermals.error ? 'pass' : 'warn';
    const peak = Math.max(has(t.maxC) ? t.maxC : -1, has(b.tempMaxC) ? b.tempMaxC : -1);
    const staticSensor = has(t.maxC) && has(b.tempMaxC) && Math.abs(t.maxC - b.tempMaxC) < 0.5;
    if (staticSensor) f.push({ l: 'info', t: 'The motherboard thermal sensor reported the same value at idle and under full load, so it does not reflect the real CPU temperature.' });
    if (peak >= 90) { st = 'warn'; f.push({ l: 'warn', t: `A thermal sensor reached ${fmt(peak)} °C. Clean the dust filters and fans and check the CPU cooler.` }); }
    else if (peak > 0 && !staticSensor) f.push({ l: 'pass', t: `Highest sensor temperature ${fmt(peak)} °C under full load (idle ${has(t.maxC) ? fmt(t.maxC) + ' °C' : '—'}).` });
    else f.push({ l: 'info', t: 'This motherboard does not expose temperature sensors to Windows.' });
    arr(t.fans).forEach(x => { if (x.status && x.status !== 'OK') { st = 'warn'; f.push({ l: 'warn', t: `${x.name || 'Fan'} reports status “${x.status}”.` }); } });
    if (has(t.batteryWearPct)) {
      if (t.batteryWearPct >= 40) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `Battery has lost ${t.batteryWearPct}% of its design capacity (${fmt(t.batteryFullWh, 1)} of ${fmt(t.batteryDesignWh, 1)} Wh).` }); }
      else f.push({ l: 'pass', t: `Battery holds ${100 - t.batteryWearPct}% of its design capacity.` });
    }
    if (t.powerPlan && /power saver|energy/i.test(t.powerPlan)) f.push({ l: 'info', t: `The “${t.powerPlan}” power plan limits performance.` });
    add({
      id: 'thermals', name: 'Thermals and power', icon: 'thermo', status: st,
      head: peak > 0 ? `${fmt(peak)} °C peak` : 'Sensors not exposed', sub: [t.powerPlan ? t.powerPlan + ' power plan' : null, arr(t.batteries).length ? 'Battery present' : 'Mains powered'].filter(Boolean).join(' · '),
      findings: f,
      kv: [['Temperature (idle)', has(t.maxC) ? fmt(t.maxC) + ' °C' : '—'], ['Temperature (full load)', has(b.tempMaxC) ? fmt(b.tempMaxC) + ' °C' : '—'], ['Thermal sensors', arr(t.zones).length || '—'],
        ['Fans reported', arr(t.fans).length || '—'], ['CPU clock idle', has(t.clockIdleMHz) ? fmt(t.clockIdleMHz / 1000, 2) + ' GHz' : '—'], ['Power plan', t.powerPlan || '—'],
        ['Battery', arr(t.batteries).length ? `${arr(t.batteries)[0].chargePct}% charged` : 'None'], ['Battery wear', has(t.batteryWearPct) ? t.batteryWearPct + '%' : '—'], ['Nominal clock', has(t.clockNominalMHz) ? fmt(t.clockNominalMHz / 1000, 2) + ' GHz' : '—']],
    });
  }

  // ---- Windows integrity
  {
    const t = R.integrity || {};
    const f = [...errNote(R.integrity, 'Integrity checks')];
    let st = R.integrity && !R.integrity.error ? 'pass' : 'warn';
    if (t.componentStore === 'Corrupted') { st = 'fail'; f.push({ l: 'fail', t: 'The Windows component store is corrupted and cannot be repaired automatically. A repair install of Windows is recommended.' }); }
    else if (t.componentStore === 'Repairable') { st = 'warn'; f.push({ l: 'warn', t: 'Windows system files are damaged but repairable (run DISM /RestoreHealth, then sfc /scannow).' }); }
    else if (t.componentStore === 'Healthy') f.push({ l: 'pass', t: 'Windows system files (component store) are healthy.' });
    if (t.pendingReboot) { st = worst([st, 'warn']); f.push({ l: 'warn', t: 'Windows is waiting for a restart to finish installing updates.' }); }
    if (t.volumeDirty) { st = worst([st, 'warn']); f.push({ l: 'warn', t: 'The system drive is flagged for a file system check (chkdsk) at the next startup.' }); }
    if (t.trimEnabled === false) { st = worst([st, 'warn']); f.push({ l: 'warn', t: 'TRIM is disabled, which slows SSDs down over time.' }); }
    if (t.memoryDiagnostic === 'No errors') f.push({ l: 'pass', t: `The last Windows Memory Diagnostic${t.memoryDiagnosticDate ? ' (' + t.memoryDiagnosticDate + ')' : ''} found no errors.` });
    if (t.driversOlder5y > 0) f.push({ l: 'info', t: `${plural(t.driversOlder5y, 'core driver')} (graphics, network, audio or storage) ${t.driversOlder5y === 1 ? 'is' : 'are'} more than five years old.` });
    if (t.startupPrograms > 15) f.push({ l: 'info', t: `${t.startupPrograms} programs start automatically with Windows, which slows startup.` });
    if (st === 'pass' && !f.some(x => x.l === 'pass')) f.push({ l: 'pass', t: 'No integrity problems were found.' });
    const w = t.winsat;
    add({
      id: 'integrity', name: 'Windows integrity', icon: 'system', status: st,
      head: t.componentStore === 'Healthy' ? 'System files healthy' : st === 'pass' ? 'No issues found' : 'Needs attention', sub: t.pendingReboot ? 'Restart pending' : 'No restart pending',
      findings: f,
      kv: [['System files', t.componentStore || (App.data.elevated ? '—' : 'Needs administrator')], ['Pending restart', has(t.pendingReboot) ? (t.pendingReboot ? 'Yes' : 'No') : '—'], ['TRIM', t.trimEnabled === true ? 'Enabled' : t.trimEnabled === false ? 'Disabled' : '—'],
        ['File system flag', t.volumeDirty === true ? 'Needs check' : t.volumeDirty === false ? 'Clean' : '—'], ['Memory diagnostic', t.memoryDiagnostic ? `${t.memoryDiagnostic}${t.memoryDiagnosticDate ? ' (' + t.memoryDiagnosticDate + ')' : ''}` : 'Never run'], ['Startup programs', has(t.startupPrograms) ? t.startupPrograms : '—'],
        ['Page file', has(t.pageFileMB) ? `${fmt(t.pageFileMB / 1024, 1)} GB (peak ${fmt(t.pageFilePeakMB / 1024, 1)})` : '—'], ['Old core drivers', has(t.driversOlder5y) ? `${t.driversOlder5y} of ${t.driversChecked}` : '—'], ['WinSAT CPU / RAM / disk', w ? `${w.cpu} / ${w.memory} / ${w.disk}` : '—']],
    });
  }

  // ---- Network
  {
    const n = R.network || {};
    const ads = arr(n.adapters).filter(a => a.kind !== 'Bluetooth');
    const up = ads.filter(a => a.status === 'Up');
    const f = [...errNote(R.network, 'Network details')];
    let st = 'pass';
    if (!ads.length) { st = 'fail'; f.push({ l: 'fail', t: 'No physical network adapter was found.' }); }
    else if (!up.length) { st = 'warn'; f.push({ l: 'warn', t: 'Network adapters are present but none has an active connection. Connect a cable or Wi-Fi network to verify.' }); }
    if (up.length && n.internet === false) { st = worst([st, 'warn']); f.push({ l: 'warn', t: 'A local connection exists but the internet could not be reached.' }); }
    if (n.internet) f.push({ l: 'pass', t: `Internet reachable${has(n.latencyMs) ? ` with ${n.latencyMs} ms average latency` : ''}${has(n.packetLossPct) ? ` and ${n.packetLossPct}% packet loss` : ''}.` });
    if (has(n.packetLossPct) && n.internet && n.packetLossPct >= 25) { st = worst([st, 'warn']); f.push({ l: 'warn', t: 'Significant packet loss detected.' }); }
    if (n.wifi && n.wifi.signalPercent < 40) f.push({ l: 'info', t: `Wi-Fi signal is weak (${n.wifi.signalPercent}%).` });
    const nb = R.netbench || {};
    if (has(nb.downloadMbps)) f.push({ l: nb.downloadMbps < 5 ? 'info' : 'pass', t: `Download speed measured at ${fmt(nb.downloadMbps, 1)} Mbps${nb.downloadMbps < 5 ? ', which is slow; this usually depends on the connection rather than the computer' : ''}.` });
    else if (nb.error && n.internet) f.push({ l: 'info', t: 'The internet speed test server could not be reached.' });
    const primary = up[0] || ads[0] || {};
    add({
      id: 'network', name: 'Network', icon: 'network', status: st,
      head: n.internet ? 'Connected to the internet' : (up.length ? 'Connected, no internet' : 'Not connected'),
      sub: primary.description ? `${primary.kind}: ${primary.description}` : '',
      findings: f,
      kv: [['Download speed', has(nb.downloadMbps) ? fmt(nb.downloadMbps, 1) + ' Mbps' : '—'], ['Latency', has(n.latencyMs) ? n.latencyMs + ' ms' : '—'], ['Packet loss', has(n.packetLossPct) ? n.packetLossPct + '%' : '—'], ['DNS lookup', n.dnsOk ? n.dnsMs + ' ms' : 'Failed'],
        ['Wi-Fi signal', n.wifi ? n.wifi.signalPercent + '%' : '—'], ['Bluetooth', n.bluetooth ? 'Available' : 'Not detected']],
      extra: ads.length ? table(['Adapter', 'Type', 'Status', 'Link speed', 'MAC address'], ads.map(a => [a.description || a.name, a.kind, a.status, a.linkSpeed, a.mac])) : '',
    });
  }

  // ---- Devices
  {
    const d = R.devices || {};
    const probs = arr(d.problemDevices);
    const f = [...errNote(R.devices, 'Device list')];
    let st = 'pass';
    const serious = probs.filter(p => p.code !== 22);
    if (serious.length) { st = serious.length >= 3 ? 'fail' : 'warn'; f.push({ l: st, t: `${plural(serious.length, 'device')} in Device Manager report a problem. Missing or faulty drivers can disable hardware features.` }); }
    if (probs.length - serious.length) f.push({ l: 'info', t: `${plural(probs.length - serious.length, 'device')} disabled by the user or administrator.` });
    if (!probs.length && !d.error) f.push({ l: 'pass', t: 'All devices in Device Manager are working properly, with no driver errors.' });
    add({
      id: 'devices', name: 'Drivers', icon: 'usb', status: st,
      head: probs.length ? `${plural(probs.length, 'device issue')}` : 'All drivers working',
      sub: `${plural(arr(d.usbControllers).length, 'USB controller')} · ${plural(arr(d.usbDevices).length, 'USB device')} connected`,
      findings: f,
      extra: (probs.length ? table(['Device', 'Class', 'Problem'], probs.map(p => [p.name, p.class, p.problem])) : '')
        + (arr(d.usbDevices).length ? table(['Connected USB devices'], arr(d.usbDevices).map(x => [x])) : ''),
    });
  }

  // ---- USB ports (guided)
  {
    const u = I2.usb || {};
    const f = [];
    const n = arr(u.ports).length;
    if (u.status === 'pass') f.push({ l: 'pass', t: `${plural(n, 'USB port')} tested; every connected device was detected immediately.` });
    if (u.status === 'fail') f.push({ l: 'fail', t: `The operator reported a USB port that did not detect a device${n ? ` (${plural(n, 'port')} worked)` : ''}.` });
    if (u.status === 'skip') f.push({ l: 'info', t: 'The USB port check was skipped.' });
    add({
      id: 'usbports', name: 'USB ports', icon: 'usb', status: u.status || 'skip',
      head: n ? `${plural(n, 'port')} verified` : 'USB ports', sub: n ? arr(u.ports).slice(0, 3).join(' · ') : '',
      findings: f,
      extra: n ? table(['Port test', 'Detected device'], arr(u.ports).map((x, i) => [`Port ${i + 1}`, x])) : '',
    });
  }

  // ---- Stability
  {
    const h = R.health || {};
    const f = [...errNote(R.health, 'Event logs')];
    let st = 'pass';
    if (h.hardwareErrorsFatal > 0) { st = 'fail'; f.push({ l: 'fail', t: `${plural(h.hardwareErrorsFatal, 'serious hardware error')} (WHEA) reported by the processor, memory or PCIe devices. This often points to failing hardware, overheating or unstable overclocking.` }); }
    else if (h.hardwareErrors > 0) { st = 'warn'; f.push({ l: 'warn', t: `${plural(h.hardwareErrors, 'corrected hardware error')} (WHEA) logged.` }); }
    if (h.blueScreens > 0) { st = worst([st, h.blueScreens >= 3 ? 'fail' : 'warn']); f.push({ l: h.blueScreens >= 3 ? 'fail' : 'warn', t: `${plural(h.blueScreens, 'system crash')} (blue screen) recorded${h.lastBlueScreen ? ', most recently on ' + h.lastBlueScreen : ''}.` }); }
    if (h.unexpectedShutdowns > 0) { st = worst([st, h.unexpectedShutdowns >= 5 ? 'fail' : 'warn']); f.push({ l: h.unexpectedShutdowns >= 5 ? 'fail' : 'warn', t: `${plural(h.unexpectedShutdowns, 'unexpected shutdown')} or power loss${h.lastUnexpectedShutdown ? ', most recently on ' + h.lastUnexpectedShutdown : ''}. Check the power supply and power connection.` }); }
    if (st === 'pass' && !h.error) f.push({ l: 'pass', t: 'No crashes, unexpected shutdowns or hardware errors in the last 30 days.' });
    const drift = (R.network || {}).clockDriftSec;
    if (has(drift) && Math.abs(drift) > 120) { st = worst([st, 'warn']); f.push({ l: 'warn', t: `The system clock is off by ${Math.abs(drift) >= 3600 ? fmt(Math.abs(drift) / 3600, 1) + ' hours' : fmt(Math.abs(drift) / 60, 0) + ' minutes'}. A weak motherboard (CMOS) battery or disabled time sync can cause this.` }); }
    if (has(h.bootTimeSec) && h.bootTimeSec > 90) f.push({ l: 'info', t: `The last startup took ${fmt(h.bootTimeSec)} seconds, which is slow. Startup programs or a mechanical drive are common causes.` });
    if (h.appCrashes >= 20) f.push({ l: 'info', t: `${h.appCrashes} application crashes were logged; this usually relates to software rather than hardware.` });
    add({
      id: 'health', name: 'System stability', icon: 'health', status: st,
      head: st === 'pass' ? 'Stable' : st === 'warn' ? 'Minor instability' : 'Unstable', sub: 'Windows event logs, last 30 days',
      findings: f,
      kv: [['Blue screens', has(h.blueScreens) ? h.blueScreens : '—'], ['Unexpected shutdowns', has(h.unexpectedShutdowns) ? h.unexpectedShutdowns : '—'], ['Hardware errors (WHEA)', has(h.hardwareErrors) ? h.hardwareErrors : '—'],
        ['Application crashes', has(h.appCrashes) ? h.appCrashes : '—'], ['Last update installed', h.lastUpdate || '—'], ['Uptime', has(h.uptimeHours) ? fmt(h.uptimeHours, 1) + ' h' : '—'],
        ['Last startup time', has(h.bootTimeSec) ? fmt(h.bootTimeSec, 1) + ' s' : '—'], ['Clock accuracy', has((R.network || {}).clockDriftSec) ? (Math.abs(R.network.clockDriftSec) <= 120 ? 'In sync' : `Off by ${fmt(Math.abs(R.network.clockDriftSec))} s`) : '—']],
    });
  }

  // ---- Security
  {
    const s = R.security || {};
    const f = [...errNote(R.security, 'Security details')];
    let st = 'pass';
    if (s.tpm && !s.tpm.present) { st = 'warn'; f.push({ l: 'warn', t: 'No TPM security chip detected. A TPM 2.0 is required for Windows 11.' }); }
    else if (s.tpm && !s.tpm.enabled) { st = 'warn'; f.push({ l: 'warn', t: 'TPM is present but disabled in firmware.' }); }
    else if (s.tpm && s.tpm.version && parseFloat(s.tpm.version) < 2) { st = 'warn'; f.push({ l: 'warn', t: `TPM version ${s.tpm.version} is older than the 2.0 required by Windows 11.` }); }
    if (s.firmware === 'Legacy BIOS') { st = 'warn'; f.push({ l: 'warn', t: 'The system boots in Legacy BIOS mode. UEFI with Secure Boot is recommended.' }); }
    else if (s.secureBoot === false) { st = 'warn'; f.push({ l: 'warn', t: 'Secure Boot is turned off.' }); }
    if (s.defender && !s.defender.realtime && !arr(s.antivirus).some(a => !/defender/i.test(a))) { st = 'warn'; f.push({ l: 'warn', t: 'Real-time antivirus protection is turned off.' }); }
    if (s.activation && s.activation !== 'Activated') { st = 'warn'; f.push({ l: 'warn', t: `Windows is not activated (${s.activation}).` }); }
    if (s.firewall === false) { st = 'warn'; f.push({ l: 'warn', t: 'One or more firewall profiles are disabled.' }); }
    if (!App.data.elevated) f.push({ l: 'info', t: 'Tested without administrator rights; TPM, Secure Boot and BitLocker could not be fully verified.' });
    if (st === 'pass' && !s.error) f.push({ l: 'pass', t: 'Core platform security features are enabled.' });
    add({
      id: 'security', name: 'Security', icon: 'security', status: st,
      head: s.activation === 'Activated' ? 'Windows activated' : (s.activation || 'Security features'), sub: [s.firmware, s.tpm && s.tpm.present ? 'TPM ' + (s.tpm.version || '') : null].filter(Boolean).join(' · '),
      findings: f,
      kv: [['TPM', s.tpm ? (s.tpm.present ? `${s.tpm.version || 'Present'}${s.tpm.enabled ? '' : ' (disabled)'}` : 'Not present') : 'Unknown'], ['Secure Boot', s.secureBoot === true ? 'On' : s.secureBoot === false ? 'Off' : 'Unknown'], ['Firmware', s.firmware || '—'],
        ['Antivirus', arr(s.antivirus).join(', ') || (s.defender ? 'Microsoft Defender' : '—')], ['Real-time protection', s.defender ? (s.defender.realtime ? 'On' : 'Off') : '—'], ['Firewall', s.firewall === true ? 'On' : s.firewall === false ? 'Partly off' : '—'],
        ['BitLocker (system)', s.bitlocker || '—'], ['Activation', s.activation || '—'], ['Definitions age', s.defender ? plural(s.defender.signatureAgeDays, 'day') : '—']],
    });
  }

  return cats;
}

function table(head, rows) {
  return `<table class="subtable"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(has(c) ? c : '—')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function spark(samples, cap) {
  const max = Math.max(...samples, 1);
  return `<div class="spark">${samples.map(v => `<i style="height:${Math.max(4, 100 * v / max)}%"></i>`).join('')}</div><div class="spark-cap"><span>0 s</span><span>${esc(cap)}</span><span>${samples.length} s</span></div>`;
}

// ---- Key measurements, specification and test coverage blocks
function metricsBlock(R, I2) {
  const m = [];
  const add = (label, v, unit, d = 0) => { if (has(v) && !isNaN(v) && v > 0) m.push([label, fmt(v, d), unit]); };
  add('Processor suite score', (R.cpusuite || {}).score, 'pts');
  add('Single-core speed', (R.cpubench || {}).singleScore, 'Mops/s');
  add('Multi-core speed', (R.cpubench || {}).multiScore, 'Mops/s');
  add('Memory read', (R.memsuite || {}).readGBs, 'GB/s', 1);
  add('Memory latency', (R.memsuite || {}).latRamNs, 'ns');
  add('Storage read', (R.diskbench || {}).seqReadMBps, 'MB/s');
  add('Storage write', (R.diskbench || {}).seqWriteMBps, 'MB/s');
  add('Random 4K read', (R.diskbench || {}).random4kIops, 'IOPS');
  add('Graphics', (I2.gpu || {}).avgFps, 'fps', 1);
  add('Display refresh', (I2.refresh || {}).hz, 'Hz', 0);
  add('Internet download', (R.netbench || {}).downloadMbps, 'Mbps', 0);
  add('Network latency', (R.network || {}).latencyMs, 'ms');
  if (!m.length) return '';
  return `<h2 class="section-title">Key measurements</h2><div class="metrics">${m.map(([l, v, u]) => `<div class="card metric"><div class="m-val">${esc(v)}<span>${esc(u)}</span></div><div class="m-lab">${esc(l)}</div></div>`).join('')}</div>`;
}
function specBlock(R) {
  const sys = R.system || {}, c = R.cpu || {}, m = R.memory || {}, st = R.storage || {}, g = R.graphics || {}, n = R.network || {}, a = R.audio || {};
  const mods = arr(m.modules), sp = mods.length ? Math.max(...mods.map(x => x.speedMHz || 0)) : 0;
  const rows = [
    ['Computer', deviceName(sys)],
    ['Processor', c.name ? `${c.name.replace(/\s+/g, ' ')}${has(c.cores) ? ` · ${c.cores} cores / ${c.threads} threads` : ''}` : null],
    ['Memory', has(m.installedGB || m.totalGB) ? [gb(m.installedGB || m.totalGB), mods.map(x => x.type).find(Boolean), sp ? sp + ' MT/s' : null, m.slotsTotal ? `${m.slotsUsed} of ${m.slotsTotal} slots` : null].filter(Boolean).join(' · ') : null],
    ...arr(st.disks).map((d, i) => [i ? '' : 'Storage', [d.name, gb(d.sizeGB), d.mediaType && d.mediaType !== 'Unspecified' ? d.mediaType : null, d.busType].filter(Boolean).join(' · ')]),
    ...arr(g.gpus).map((x, i) => [i ? '' : 'Graphics', [x.name, has(x.vramGB) && x.vramGB >= 0.5 ? gb(x.vramGB) : null, x.resolution, x.refreshHz ? x.refreshHz + ' Hz' : null].filter(Boolean).join(' · ')]),
    ...arr(g.monitors).map((x, i) => [i ? '' : 'Display', [x.name, x.sizeInches ? fmt(x.sizeInches, 1) + '″' : null, x.year ? 'made ' + x.year : null].filter(Boolean).join(' · ')]),
    ['Motherboard', sys.motherboard], ['BIOS', [sys.biosVersion, sys.biosDate].filter(Boolean).join(' · ')],
    ['Operating system', [sys.os, sys.osRelease, sys.osBuild ? 'build ' + sys.osBuild : null, sys.architecture].filter(Boolean).join(' · ')],
    ...arr(n.adapters).filter(x => x.kind !== 'Bluetooth').map((x, i) => [i ? '' : 'Network', [x.description || x.name, x.status === 'Up' ? x.linkSpeed : x.status].filter(Boolean).join(' · ')]),
    ...arr(a.controllers).map((x, i) => [i ? '' : 'Audio', x.name]),
  ].filter(r => has(r[1]));
  return `<h2 class="section-title">System specification</h2><div class="card spec"><table class="subtable spec-table"><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>`;
}
function logBlock() {
  const log = arr(App.data && App.data.log);
  if (!log.length) return '';
  return `<section class="coverage logblock"><details><summary>Diagnostics engine log <span>${log.length} most recent events</span></summary><pre>${esc(log.join('\n'))}</pre></details></section>`;
}
function coverageBlock(R, I2) {
  const steps = arr(App.data && App.data.steps);
  const rows = steps.map(x => {
    const r = R[x.id] || {};
    let res = 'Completed', cls = 'pass';
    if (x.skipped) { res = 'Skipped by the operator'; cls = 'warn'; }
    else if (x.status !== 'done') { res = r.error ? 'Incomplete: ' + r.error : 'Incomplete'; cls = 'warn'; }
    else if (r.skipped) { res = 'Not measured: ' + r.skipped; cls = 'warn'; }
    return ['Automated', x.name, res, cls, x.ms ? fmt(x.ms / 1000, 1) + ' s' : '—'];
  });
  const gl = (t, name, done) => {
    const o = t || {};
    const st = o.status;
    let res = st ? (st === 'skip' ? 'Skipped by the operator' : LABEL[st] || st) : (done ? 'Completed' : 'Not run');
    const cls = st === 'fail' ? 'fail' : (st === 'skip' || (!st && !done)) ? 'warn' : st === 'warn' ? 'warn' : 'pass';
    rows.push(['Guided', name, res, cls, '—']);
  };
  gl(I2.display, 'Display colors, levels, gradients and sweep');
  gl(null, 'Motion and refresh rate', has((I2.refresh || {}).hz));
  gl(I2.gpu, 'Graphics stress test');
  gl(I2.speakers, 'Left and right speakers, frequency sweep');
  gl(I2.volume, 'Volume down, up and mute');
  gl(I2.tones, 'Frequency response (9 tones)');
  gl(null, 'Speaker to microphone loopback', !!(I2.microphone || {}).loopback);
  gl(I2.microphone, 'Microphone recording and playback');
  gl(I2.camera, 'Camera image, frame rate and sharpness');
  gl(I2.input, 'Keyboard, mouse and key rollover');
  gl(I2.touch, 'Touch / screen coverage');
  gl(I2.usb, 'USB ports');
  const done = rows.filter(r => r[3] !== 'warn' || /^Not measured/.test(r[2])).length;
  return `<h2 class="section-title">Test coverage</h2><p class="section-sub">${done} of ${rows.length} tests completed. Every test that ran is listed with its outcome.</p>
  <div class="card spec"><table class="subtable coverage"><thead><tr><th>Type</th><th>Test</th><th>Outcome</th><th>Duration</th></tr></thead><tbody>${rows.map(([t, n, r, c, d]) => `<tr><td>${esc(t)}</td><td>${esc(n)}</td><td><span class="dot-s ${c}"></span>${esc(r)}</td><td>${esc(d)}</td></tr>`).join('')}</tbody></table></div>`;
}

// ============================================================== REPORT ===
const LABEL = { pass: 'Passed', warn: 'Attention', fail: 'Failed', na: 'Not present', skip: 'Skipped' };

function renderReport(cats) {
  const R = (App.data && App.data.results) || {};
  const sys = R.system || {};
  const graded = cats.filter(c => ['pass', 'warn', 'fail'].includes(c.status));
  const n = (s) => cats.filter(c => c.status === s).length;
  const score = graded.length ? Math.round(graded.reduce((a, c) => a + (c.status === 'pass' ? 100 : c.status === 'warn' ? 65 : 0), 0) / graded.length) : 0;
  const overall = n('fail') ? 'fail' : n('warn') ? 'warn' : 'pass';
  const vTitle = { pass: 'This computer is in excellent condition.', warn: 'This computer works, with a few points to review.', fail: 'This computer has issues that need attention.' }[overall];
  const vText = {
    pass: 'Every tested component met its expected criteria. No hardware faults, instability or performance problems were found.',
    warn: 'No critical faults were found, but some components are outside their recommended range. The recommendations below explain what to check.',
    fail: 'One or more components failed a test or reported serious errors. Review the recommendations before the computer is used, sold or deployed.',
  }[overall];
  const ended = new Date();
  const dur = Math.max(1, Math.round((ended - App.startedAt) / 60000));
  const recs = cats.flatMap(c => c.findings.filter(f => f.l === 'fail' || f.l === 'warn').map(f => ({ c, f }))).sort((a, b) => (a.f.l === 'fail' ? 0 : 1) - (b.f.l === 'fail' ? 0 : 1));

  const metaItems = [
    ['Device', deviceName(sys)], ['Serial number', sys.serial || '—'],
    ['Operating system', [sys.os, sys.osRelease].filter(Boolean).join(' ') || '—'], ['Tested', ended.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })],
    ['Computer name', sys.computerName || '—'], ['Motherboard', sys.motherboard || '—'], ['BIOS', [sys.biosVersion, sys.biosDate ? `(${sys.biosDate})` : ''].filter(Boolean).join(' ') || '—'], ['Test duration', `${dur} min · ${App.data.elevated ? 'Full access' : 'Standard access'}`],
  ];

  return `
  <div class="rp-header">
    <p class="eyebrow">Desktop Test</p>
    <h1>Desktop Diagnostic Report</h1>
    <p class="lede">This report presents the results of a comprehensive hardware and system health assessment performed on this desktop computer. Automated diagnostics ran processor workloads and a sustained stress test, memory bandwidth, latency and integrity tests, storage and internet speed tests, and reviewed thermals, system files, drivers, security and 30 days of stability records. Guided checks then verified the display, graphics, speakers, volume controls, microphone, camera, keyboard, mouse, screen coverage and USB ports. Each component is rated Passed, Attention or Failed based on measured performance and reported health indicators at the time of testing.</p>
    <dl class="meta">${metaItems.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
  </div>

  <div class="card verdict">
    <div class="verdict-main">
      <span class="verdict-badge s-${overall}">${overall === 'pass' ? 'All tests passed' : overall === 'warn' ? 'Passed with notes' : 'Issues found'}</span>
      <h2>${esc(vTitle)}</h2>
      <p>${esc(vText)}</p>
    </div>
    <div class="verdict-score">
      <div class="score-num">${score}<span>/100</span></div>
      <div class="score-cap">Overall health score</div>
      <div class="counts"><span><b>${n('pass')}</b>Passed</span><span><b>${n('warn')}</b>Attention</span><span><b>${n('fail')}</b>Failed</span>${n('skip') + n('na') ? `<span><b>${n('skip') + n('na')}</b>Not rated</span>` : ''}</div>
    </div>
  </div>

  ${metricsBlock(R, App.inter)}

  <h2 class="section-title">Summary</h2>
  <div class="tiles">${cats.map(c => `
    <a class="card tile" href="#d-${c.id}">
      <div class="tile-top"><span class="tile-name">${I[c.icon]}${esc(c.name)}</span><span class="pill s-${c.status}">${LABEL[c.status]}</span></div>
      <div class="tile-head">${esc(c.head)}</div>
      <div class="tile-sub">${esc(c.sub || '')}</div>
    </a>`).join('')}
  </div>

  ${recs.length ? `
  <h2 class="section-title">Recommendations</h2>
  <p class="section-sub">Items that need attention, most important first.</p>
  <div class="card recs">${recs.map(({ c, f }) => `<div class="rec"><span class="dot ${f.l}"></span><span class="cat">${esc(c.name)}</span><span class="msg">${esc(f.t)}</span></div>`).join('')}</div>` : ''}

  <h2 class="section-title">Detailed results</h2>
  ${cats.map(c => `
    <div class="card detail" id="d-${c.id}">
      <div class="detail-head">
        <div class="di">${I[c.icon]}</div>
        <div><h3>${esc(c.name)}</h3><div class="sub">${esc([c.head, c.sub].filter(Boolean).join(' · '))}</div></div>
        <span class="pill s-${c.status}">${LABEL[c.status]}</span>
      </div>
      ${c.findings.length ? `<ul class="findings">${c.findings.map(f => `<li class="f-${f.l}">${esc(f.t)}</li>`).join('')}</ul>` : ''}
      ${c.kv.length ? `<dl class="kv">${c.kv.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(has(v) ? v : '—')}</dd></div>`).join('')}</dl>` : ''}
      ${c.extra || ''}
    </div>`).join('')}

  ${specBlock(R)}
  ${coverageBlock(R, App.inter)}
  ${logBlock()}

  <div class="rp-footer"><span>Desktop Diagnostic Report · ${esc(deviceName(sys))}</span><span>${esc(ended.toISOString().replace('T', ' ').slice(0, 16))} UTC</span></div>`;
}

function prepareReport() {
  const cats = evaluate();
  App.cats = cats;
  $('#report').innerHTML = renderReport(cats);
  return cats;
}

async function saveReport() {
  const st = $('#save-status');
  st.className = 'save-status'; st.textContent = 'Saving report…';
  try {
    const css = await (await fetch('app.css')).text();
    const sys = (App.data.results && App.data.results.system) || {};
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const name = ['DesktopTest', (deviceName(sys) || 'PC').replace(/\s+/g, '-'), sys.serial || sys.computerName, stamp].filter(Boolean).join('_');
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Desktop Diagnostic Report - ${esc(deviceName(sys))}</title><style>${css}</style></head><body class="standalone"><main><section class="screen active" id="screen-report">${$('#report').innerHTML}</section></main></body></html>`;
    const json = JSON.stringify({ generated: new Date().toISOString(), automated: App.data, interactive: App.inter, evaluation: App.cats.map(c => ({ id: c.id, name: c.name, status: c.status, headline: c.head, findings: c.findings })) }, (k, v) => (v instanceof Set ? [...v] : v), 2);
    const r = await api('/api/report', { name, html, json });
    if (!r.ok) throw new Error(r.error || 'unknown error');
    st.className = 'save-status ok';
    st.textContent = 'Report saved to ' + (r.folder || r.path); st.title = r.path;
  } catch (e) {
    st.textContent = 'The report could not be saved automatically (' + e.message + '). Use “Save as PDF”.';
  }
}

$('#btn-pdf').addEventListener('click', () => window.print());
$('#btn-folder').addEventListener('click', () => api('/api/open-folder', {}).catch(() => {}));
$('#btn-finish').addEventListener('click', async () => {
  show('screen-bye');
  await sleep(2500);
  api('/api/exit', {}).catch(() => {});
  setTimeout(() => window.close(), 400);
});

window.DT = { App, api, sleep, esc, arr, has, fmt, gb, plural, toast, show, deviceName, evaluate, renderReport, prepareReport, saveReport, I, LABEL };
})();

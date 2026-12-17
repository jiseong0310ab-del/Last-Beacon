/* Last Beacon — a lighthouse defense game. Made for OpenGame Game Jam #1. No external assets. */
(function () {
'use strict';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const ui = document.getElementById('ui');
const dark = document.createElement('canvas');
const dctx = dark.getContext('2d');
const seaC = document.createElement('canvas');
const sctx = seaC.getContext('2d');

let W = 800, H = 600, DPR = 1, S = 1;
const DS = 0.5;               // darkness buffer scale
const ISLAND = 50;            // island radius (world units)
const CAMPAIGN_NIGHTS = 7;

let rocks = [], waves = [], islandShape = [];

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = Math.max(320, window.innerWidth || 800);
  H = Math.max(240, window.innerHeight || 600);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  dark.width = Math.max(1, Math.round(W * DS)); dark.height = Math.max(1, Math.round(H * DS));
  S = Math.min(W, H) / 900;
  buildWorld();
}

function viewRadius() { return Math.hypot(W, H) / 2 / S; }
function toScreen(x, y) { return [W / 2 + x * S + cam.x, H / 2 + y * S + cam.y]; }

function buildWorld() {
  const r = mulberry(7);
  const vr = viewRadius() + 60;
  rocks = [];
  for (let i = 0; i < 26; i++) {
    const a = r() * TAU, d = 110 + r() * (vr - 110);
    const pts = [], n = 7 + (r() * 4 | 0), rad = 6 + r() * 16;
    for (let k = 0; k < n; k++) pts.push(rad * (0.7 + r() * 0.5));
    rocks.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, pts, rot: r() * TAU });
  }
  waves = [];
  const count = Math.round(W * H / 5200);
  for (let i = 0; i < count; i++) {
    waves.push({ x: (r() - 0.5) * 2 * vr, y: (r() - 0.5) * 2 * vr, len: 8 + r() * 22, ph: r() * TAU, sp: 0.6 + r() * 0.8 });
  }
  islandShape = [];
  for (let k = 0; k < 28; k++) islandShape.push(ISLAND * (0.9 + r() * 0.18));
  // static sea texture
  seaC.width = Math.max(1, Math.round(W)); seaC.height = Math.max(1, Math.round(H));
  const g = sctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
  g.addColorStop(0, '#1d4a5c'); g.addColorStop(0.45, '#123444'); g.addColorStop(1, '#08202d');
  sctx.fillStyle = g; sctx.fillRect(0, 0, W, H);
  for (let i = 0; i < W * H / 260; i++) {
    sctx.fillStyle = r() < 0.5 ? 'rgba(160,210,230,0.035)' : 'rgba(0,10,20,0.07)';
    sctx.fillRect(r() * W, r() * H, 1 + r() * 3, 1);
  }
}

/* ---------------- audio ---------------- */
const AU = {
  ac: null, master: null, muted: false, hum: null, humGain: null, last: {},
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ac = new AC(); } catch (e) { return; }
    const ac = this.ac;
    this.master = ac.createGain(); this.master.gain.value = this.muted ? 0 : 0.55; this.master.connect(ac.destination);
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    // ocean
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const og = ac.createGain(); og.gain.value = 0.12;
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.11; const lg = ac.createGain(); lg.gain.value = 0.07;
    lfo.connect(lg); lg.connect(og.gain); lfo.start();
    src.connect(lp); lp.connect(og); og.connect(this.master); src.start();
    // drone
    [55, 82.4, 110.3].forEach((f, i) => { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = ac.createGain(); g.gain.value = [0.05, 0.03, 0.012][i]; o.connect(g); g.connect(this.master); o.start(); });
    // beam hum
    this.hum = ac.createOscillator(); this.hum.type = 'sawtooth'; this.hum.frequency.value = 96;
    const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 520;
    this.humGain = ac.createGain(); this.humGain.gain.value = 0;
    this.hum.connect(hf); hf.connect(this.humGain); this.humGain.connect(this.master); this.hum.start();
  },
  setMute(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.55; },
  ok(name, gap) { const t = performance.now(); if (this.last[name] && t - this.last[name] < gap) return false; this.last[name] = t; return !!this.ac; },
  tone(f, dur, type, vol, slide) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime;
    const o = ac.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol, freq, type) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq || 1200;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  },
  sizzle() { if (this.ok('sz', 70)) this.noise(0.08, 0.05, 3200, 'highpass'); },
  die() { if (this.ok('die', 40)) { this.tone(rand(300, 380), 0.35, 'triangle', 0.12, 60); this.noise(0.25, 0.08, 700); } },
  hurt() { if (this.ok('hurt', 90)) { this.tone(90, 0.4, 'sine', 0.35, 40); this.noise(0.3, 0.2, 300, 'lowpass'); } },
  flare() { this.noise(0.9, 0.25, 900); this.tone(220, 0.9, 'sine', 0.2, 880); this.tone(60, 0.6, 'sine', 0.3, 30); },
  pick() { if (this.ok('pk', 35)) this.tone(rand(880, 1320), 0.09, 'sine', 0.05); },
  buy() { this.tone(660, 0.18, 'triangle', 0.15); setTimeout(() => this.tone(990, 0.25, 'triangle', 0.12), 90); },
  deny() { this.tone(160, 0.2, 'square', 0.06, 110); },
  bell() { [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, 1.6, 'sine', 0.12), i * 180)); },
  roar() { this.tone(70, 1.6, 'sawtooth', 0.22, 35); this.noise(1.4, 0.2, 250, 'lowpass'); },
  setHum(v) { if (this.humGain) this.humGain.gain.setTargetAtTime(v, this.ac.currentTime, 0.08); }
};

/* ---------------- data ---------------- */
const UPG = [
  { id: 'lens', name: 'Ground Lens', desc: '+25% beam damage', max: 5, cost: [12, 20, 30, 44, 60] },
  { id: 'wide', name: 'Wide Prism', desc: '+18% beam width', max: 4, cost: [10, 18, 28, 40] },
  { id: 'tank', name: 'Oil Reservoir', desc: '+35 max oil for the focused beam', max: 4, cost: [10, 16, 26, 38] },
  { id: 'wick', name: 'Trimmed Wick', desc: '+35% oil refill speed', max: 4, cost: [10, 16, 26, 38] },
  { id: 'gear', name: 'Clockwork Gears', desc: 'The lamp turns faster', max: 3, cost: [8, 16, 28] },
  { id: 'flare', name: 'Signal Flares', desc: 'Flares recharge faster and hit harder', max: 4, cost: [12, 20, 30, 44] },
  { id: 'twin', name: 'Second Lamp', desc: 'A rotating lamp burns on its own', max: 3, cost: [30, 45, 65] },
  { id: 'wall', name: 'Stone Seawall', desc: '+30 max hull and a full repair', max: 3, cost: [16, 28, 42] },
];
const REPAIR_COST = 6, REPAIR_AMT = 35;

const ET = {
  drifter:  { hp: 30,  spd: 28, r: 15, dmg: 8,  ember: 1, eye: '#ff4d3d', wideRes: 1 },
  skitter:  { hp: 11,  spd: 76, r: 8,  dmg: 4,  ember: 1, eye: '#ffa23d', wideRes: 1 },
  splitter: { hp: 70,  spd: 25, r: 19, dmg: 10, ember: 3, eye: '#c46bff', wideRes: 1, split: 3 },
  hulk:     { hp: 200, spd: 16, r: 29, dmg: 24, ember: 6, eye: '#ff2a6a', wideRes: 0.3 },
  veiled:   { hp: 50,  spd: 38, r: 14, dmg: 12, ember: 3, eye: '#6be3ff', wideRes: 0 },
};

const TIPS = {
  1: [[0.5, 'Move the mouse to aim the lamp. Light burns the shadows.'], [7, 'Hold LEFT CLICK to focus: a narrow, searing beam that burns oil.'], [15, 'SPACE or RIGHT CLICK fires a flare. Save it for when they get close.']],
  2: [[0.5, 'Skitters are fast. Sweep the wide beam to catch them.']],
  3: [[0.5, 'Splitters break into skitters when they fall.']],
  4: [[0.5, 'Hulks shrug off the wide beam. Focus on them.']],
  5: [[0.5, 'Veiled shades (blue eyes) only fear focused light and flares.']],
  6: [[0.5, 'The tide is high tonight. Stay sharp.']],
  7: [[0.5, 'Something huge is circling the island...']],
};

/* ---------------- state ---------------- */
const cam = { x: 0, y: 0 };
const input = { mx: 0, my: 0, down: false, keyFocus: false, rotL: false, rotR: false, moved: false };
const G = {
  mode: 'title', night: 1, endless: false, t: 0, nightT: 0, nightLen: 60, nightDone: false,
  hull: 100, maxHull: 100, oil: 100, embers: 0, earned: 0, kills: 0, nightKills: 0,
  beamA: -Math.PI / 2, focus: false, focusLock: 0, flareCD: 0, twinA: 0,
  enemies: [], parts: [], embersFx: [], shots: [], rings: [], texts: [], warns: [],
  shake: 0, spawnAcc: 0, surgeT: 10, boss: null, bossDue: false, darkA: 0.94, dawnT: 0,
  tip: null, tipT: 0, tipQueue: [], hitFlash: 0, ringId: 0,
  up: { lens: 0, wide: 0, tank: 0, wick: 0, gear: 0, flare: 0, twin: 0, wall: 0 },
  best: loadBest(),
};

function loadBest() { try { return JSON.parse(localStorage.getItem('lastbeacon') || '{}') || {}; } catch (e) { return {}; } }
function saveBest() { try { localStorage.setItem('lastbeacon', JSON.stringify(G.best)); } catch (e) { /* storage unavailable */ } }

function st() {
  const u = G.up;
  return {
    dmgW: 14 * (1 + 0.25 * u.lens), dmgF: 62 * (1 + 0.25 * u.lens),
    halfW: 0.34 * (1 + 0.18 * u.wide), halfF: 0.105 * (1 + 0.1 * u.wide),
    rangeW: 360, rangeF: 560,
    maxOil: 100 + 35 * u.tank, regen: 10 * (1 + 0.35 * u.wick), drain: 21,
    turn: 2.8 + 1.4 * u.gear,
    flareCD: 12 - 1.8 * u.flare, flareDmg: 70 + 30 * u.flare,
    twinDps: u.twin ? 12 + 11 * (u.twin - 1) : 0, twinHalf: 0.2, twinRange: 330,
  };
}

function hpScale(n) { return 1 + 0.09 * (n - 1) + (n > CAMPAIGN_NIGHTS ? 0.14 * (n - CAMPAIGN_NIGHTS) : 0); }
function isBossNight(n) { return n % CAMPAIGN_NIGHTS === 0; }

/* ---------------- game flow ---------------- */
function newRun(endless) {
  G.endless = endless; G.night = 1; G.hull = G.maxHull = 100; G.embers = 0; G.earned = 0; G.kills = 0;
  for (const k in G.up) G.up[k] = 0;
  G.oil = st().maxOil;
  startNight();
}

function startNight() {
  const n = G.night;
  G.mode = 'play'; G.t = 0; G.nightT = 0; G.nightDone = false; G.nightKills = 0;
  G.nightLen = isBossNight(n) ? 999 : 48 + Math.min(n, 10) * 4;
  G.enemies.length = 0; G.shots.length = 0; G.rings.length = 0; G.warns.length = 0; G.embersFx.length = 0;
  G.spawnAcc = 0; G.surgeT = n >= 2 ? 12 : 999; G.boss = null; G.bossDue = isBossNight(n);
  G.darkA = 0.94; G.dawnT = 0; G.flareCD = 0; G.oil = st().maxOil;
  G.tipQueue = (TIPS[n] || []).map(x => x.slice());
  if (n > CAMPAIGN_NIGHTS && !isBossNight(n)) G.tipQueue = [[0.5, 'Night ' + n + '. The shadows grow bolder.']];
  if (n > CAMPAIGN_NIGHTS && isBossNight(n)) G.tipQueue = [[0.5, 'The Leviathan returns, angrier than before.']];
  showUI('');
  AU.bell();
}

function endNightToDawn() {
  G.mode = 'dawn'; G.dawnT = 0;
  AU.bell();
}

function openShop() {
  G.mode = 'shop';
  if (G.endless || G.night > CAMPAIGN_NIGHTS) { G.best.endless = Math.max(G.best.endless || 0, G.night); saveBest(); }
  renderShop();
}

function gameOver() {
  G.mode = 'over';
  const survived = G.night - 1;
  if (G.endless || G.night > CAMPAIGN_NIGHTS) { G.best.endless = Math.max(G.best.endless || 0, survived); saveBest(); }
  AU.roar();
  showUI(`<div class="panel"><h2>The light has gone out</h2>
    <p class="tag">The shadows took the island on night ${G.night}.</p>
    <div class="stats"><div><span>${survived}</span>nights survived</div><div><span>${G.kills}</span>shades burned</div><div><span>${G.earned}</span>embers gathered</div></div>
    <button data-act="retry">Try again</button><button class="ghost" data-act="title">Title</button></div>`);
}

function victory() {
  G.mode = 'win';
  G.best.wins = (G.best.wins || 0) + 1; saveBest();
  AU.bell();
  showUI(`<div class="panel"><h2>Dawn breaks over a quiet sea</h2>
    <p class="tag">The Leviathan sinks into the deep. Seven nights, and the beacon never went out.</p>
    <div class="stats"><div><span>${G.kills}</span>shades burned</div><div><span>${G.earned}</span>embers gathered</div><div><span>${Math.round(G.hull)}</span>hull left</div></div>
    <button data-act="continue">Keep the light burning (Endless)</button><button class="ghost" data-act="title">Title</button></div>`);
}

/* ---------------- UI ---------------- */
function showUI(html) { ui.innerHTML = html; ui.classList.toggle('on', !!html); }

function titleScreen() {
  G.mode = 'title';
  G.enemies.length = 0; G.boss = null; G.darkA = 0.94;
  const b = G.best;
  const best = [b.wins ? `Campaigns won: ${b.wins}` : '', b.endless ? `Best night: ${b.endless}` : ''].filter(Boolean).join(' · ');
  showUI(`<div class="panel clear"><h1>LAST BEACON</h1>
    <p class="tag">Every night the sea goes black, and something climbs out of it. You are the keeper. Keep the light burning for seven nights.</p>
    <button data-act="campaign">Begin the Watch</button><button class="ghost" data-act="endless">Endless Watch</button>
    <div class="controls"><b>Mouse</b> aim &nbsp; <b>Hold Left Click</b> focus beam &nbsp; <b>Space</b> / <b>Right Click</b> flare<br><b>A</b> <b>D</b> turn lamp &nbsp; <b>Shift</b> focus &nbsp; <b>P</b> pause &nbsp; <b>M</b> sound</div>
    ${best ? `<div class="best">${best}</div>` : ''}</div>`);
}

function renderShop() {
  const s = G.night;
  const cards = UPG.map((u, i) => {
    const lv = G.up[u.id], maxed = lv >= u.max, cost = maxed ? 0 : u.cost[lv];
    const dots = '●'.repeat(lv) + '○'.repeat(u.max - lv);
    return `<button class="card${maxed ? ' max' : ''}" data-buy="${u.id}" ${maxed || G.embers < cost ? 'disabled' : ''}>
      <b>${i + 1} · ${u.name}</b><span class="d">${u.desc}</span><span class="l">${dots}</span>
      <span class="c">${maxed ? 'Complete' : cost + ' embers'}</span></button>`;
  }).join('');
  const rep = `<button class="card" data-buy="repair" ${G.embers < REPAIR_COST || G.hull >= G.maxHull ? 'disabled' : ''}>
      <b>9 · Patch the Walls</b><span class="d">Restore ${REPAIR_AMT} hull (${Math.round(G.hull)} / ${G.maxHull})</span><span class="l">&nbsp;</span>
      <span class="c">${REPAIR_COST} embers</span></button>`;
  const next = s + 1;
  const nextLabel = isBossNight(next) ? `Night ${next}: the Leviathan` : `Night ${next}`;
  showUI(`<div class="panel"><h2>Dawn · Night ${s} survived</h2>
    <p class="sub">Spend your embers before the sun sets again. You have <span class="ember">${G.embers} embers</span>.</p>
    <div class="grid">${cards}${rep}</div>
    <button data-act="next">Light the lamp · ${nextLabel} (Enter)</button></div>`);
}

function buy(id) {
  if (G.mode !== 'shop') return;
  if (id === 'repair') {
    if (G.embers >= REPAIR_COST && G.hull < G.maxHull) { G.embers -= REPAIR_COST; G.hull = Math.min(G.maxHull, G.hull + REPAIR_AMT); AU.buy(); } else AU.deny();
    renderShop(); return;
  }
  const u = UPG.find(x => x.id === id); if (!u) return;
  const lv = G.up[id];
  if (lv >= u.max || G.embers < u.cost[lv]) { AU.deny(); return; }
  G.embers -= u.cost[lv]; G.up[id]++;
  if (id === 'wall') { G.maxHull += 30; G.hull = G.maxHull; }
  AU.buy(); renderShop();
}

ui.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  AU.init();
  if (b.dataset.buy) { buy(b.dataset.buy); return; }
  const a = b.dataset.act;
  if (a === 'campaign') newRun(false);
  else if (a === 'endless') newRun(true);
  else if (a === 'next') { G.night++; startNight(); }
  else if (a === 'retry') newRun(G.endless);
  else if (a === 'title') titleScreen();
  else if (a === 'resume') togglePause();
  else if (a === 'continue') { G.endless = true; openShop(); }
});

function togglePause() {
  if (G.mode === 'play') {
    G.mode = 'pause';
    showUI(`<div class="panel"><h2>Paused</h2><p class="sub">Night ${G.night}</p><button data-act="resume">Resume (P)</button><button class="ghost" data-act="title">Quit to title</button></div>`);
  } else if (G.mode === 'pause') { G.mode = 'play'; showUI(''); }
}

/* ---------------- input ---------------- */
cv.addEventListener('mousemove', e => { input.mx = e.clientX; input.my = e.clientY; input.moved = true; });
window.addEventListener('mousemove', e => { input.mx = e.clientX; input.my = e.clientY; });
cv.addEventListener('mousedown', e => {
  AU.init();
  if (e.button === 0) input.down = true;
  if (e.button === 2) fireFlare();
});
window.addEventListener('mouseup', e => { if (e.button === 0) input.down = false; });
window.addEventListener('blur', () => { input.down = false; input.keyFocus = input.rotL = input.rotR = false; if (G.mode === 'play') togglePause(); });
cv.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  AU.init();
  const k = e.key;
  if (k === ' ' || k === 'Spacebar') { e.preventDefault(); fireFlare(); }
  else if (k === 'Shift') input.keyFocus = true;
  else if (k === 'a' || k === 'A' || k === 'ArrowLeft') input.rotL = true;
  else if (k === 'd' || k === 'D' || k === 'ArrowRight') input.rotR = true;
  else if (k === 'p' || k === 'P' || k === 'Escape') togglePause();
  else if (k === 'm' || k === 'M') AU.setMute(!AU.muted);
  else if (G.mode === 'shop') {
    if (k === 'Enter') { G.night++; startNight(); }
    else if (k >= '1' && k <= '8') buy(UPG[+k - 1].id);
    else if (k === '9') buy('repair');
  } else if (G.mode === 'title' && k === 'Enter') newRun(false);
});
window.addEventListener('keyup', e => {
  const k = e.key;
  if (k === 'Shift') input.keyFocus = false;
  else if (k === 'a' || k === 'A' || k === 'ArrowLeft') input.rotL = false;
  else if (k === 'd' || k === 'D' || k === 'ArrowRight') input.rotR = false;
});
window.addEventListener('resize', resize);

/* ---------------- spawning ---------------- */
function spawnEnemy(type, ang, distExtra) {
  const def = ET[type], sc = hpScale(G.night);
  const a = ang === undefined ? rand(0, TAU) : ang;
  const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
  const edge = Math.min(ca > 1e-3 ? W / 2 / ca : Infinity, sa > 1e-3 ? H / 2 / sa : Infinity) / S;
  const d = edge + 40 + (distExtra || 0);
  G.enemies.push({
    type, def, x: Math.cos(a) * d, y: Math.sin(a) * d, hp: def.hp * sc, maxHp: def.hp * sc,
    r: def.r, spd: def.spd * rand(0.9, 1.12), t: rand(0, 10), lit: 0, flash: 0, ring: -1, kx: 0, ky: 0,
    pts: Array.from({ length: 9 }, () => rand(0.8, 1.15)),
  });
}

function pickType(n) {
  const w = [['drifter', 10]];
  if (n >= 2) w.push(['skitter', 6 + n * 0.5]);
  if (n >= 3) w.push(['splitter', 2 + n * 0.4]);
  if (n >= 4) w.push(['hulk', 1 + n * 0.3]);
  if (n >= 5) w.push(['veiled', 2 + n * 0.4]);
  let tot = 0; for (const x of w) tot += x[1];
  let r = Math.random() * tot;
  for (const x of w) { r -= x[1]; if (r <= 0) return x[0]; }
  return 'drifter';
}

function updateSpawns(dt) {
  const n = G.night;
  if (G.bossDue && G.t > 6) { spawnBoss(); G.bossDue = false; }
  if (G.nightT >= G.nightLen) return;
  const interval = Math.max(0.32, (n === 1 ? 2.8 : 2.3 - 0.2 * Math.min(n, 9)) * (G.boss ? 1.7 : 1));
  G.spawnAcc += dt;
  while (G.spawnAcc >= interval) { G.spawnAcc -= interval; spawnEnemy(pickType(n)); }
  G.surgeT -= dt;
  if (G.surgeT <= 0) {
    G.surgeT = Math.max(9, 16 - n * 0.6);
    const a = rand(0, TAU), count = 3 + Math.min(n, 12);
    G.warns.push({ a, t: 2.2 });
    setTimeout(() => {
      if (G.mode !== 'play' && G.mode !== 'pause') return;
      for (let i = 0; i < count; i++) spawnEnemy(i % 4 === 3 && n >= 3 ? pickType(n) : (n >= 2 ? 'skitter' : 'drifter'), a + rand(-0.18, 0.18), rand(0, 90));
    }, 2000);
  }
}

function spawnBoss() {
  const lvl = Math.floor(G.night / CAMPAIGN_NIGHTS);
  const hp = 2600 * (1 + 0.8 * (lvl - 1)) * (1 + 0.05 * (G.night - CAMPAIGN_NIGHTS * lvl));
  const a = rand(0, TAU), d = viewRadius() + 120;
  const segs = [];
  for (let i = 0; i < 22; i++) segs.push({ x: Math.cos(a) * (d + i * 22), y: Math.sin(a) * (d + i * 22) });
  G.boss = { hp, maxHp: hp, a, rad: d, state: 'circle', t: 0, spitT: 4, diveT: 14, segs, lit: 0, flash: 0, mouth: 0, summoned: 0, x: segs[0].x, y: segs[0].y, ring: -1, dir: Math.random() < 0.5 ? 1 : -1 };
  AU.roar(); G.shake = 14;
  showTip('THE LEVIATHAN RISES. Burn its head.');
}

function showTip(text) { G.tip = text; G.tipT = 5.5; }

/* ---------------- combat ---------------- */
function beamFactor(x, y, r, a, half, range) {
  const d = Math.hypot(x, y);
  if (d > range + r) return 0;
  const da = Math.abs(angDiff(Math.atan2(y, x), a));
  if (da > half + Math.atan2(r, Math.max(d, 1))) return 0;
  return 1 - 0.4 * clamp(d / range, 0, 1);
}

function fireFlare() {
  if (G.mode !== 'play' || G.flareCD > 0) return;
  const s = st();
  G.flareCD = s.flareCD;
  G.ringId++;
  G.rings.push({ r: 20, t: 0, id: G.ringId, dmg: s.flareDmg });
  G.shake = Math.max(G.shake, 6);
  AU.flare();
  for (let i = 0; i < 40; i++) { const a = rand(0, TAU), v = rand(80, 260); G.parts.push({ x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.5, 1), max: 1, kind: 'spark', c: '255,200,120' }); }
}

function damageEnemy(e, amt) {
  e.hp -= amt; e.flash = 0.08;
  if (Math.random() < 0.25) G.parts.push({ x: e.x + rand(-e.r, e.r) * 0.6, y: e.y + rand(-e.r, e.r) * 0.6, vx: rand(-20, 20), vy: rand(-40, -10), life: rand(0.3, 0.6), max: 0.6, kind: 'spark', c: '255,170,80' });
}

function killEnemy(e, i) {
  G.enemies.splice(i, 1);
  G.kills++; G.nightKills++;
  AU.die();
  for (let k = 0; k < 14; k++) { const a = rand(0, TAU), v = rand(20, 120); G.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.6, 1.2), max: 1.2, kind: 'smoke', s: rand(4, 9) * (e.r / 15) }); }
  for (let k = 0; k < 8; k++) { const a = rand(0, TAU), v = rand(40, 160); G.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.3, 0.7), max: 0.7, kind: 'spark', c: '255,190,110' }); }
  for (let k = 0; k < e.def.ember; k++) { const a = rand(0, TAU), v = rand(30, 90); G.embersFx.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0 }); }
  if (e.def.split) {
    for (let k = 0; k < e.def.split; k++) {
      const def = ET.skitter, sc = hpScale(G.night);
      G.enemies.push({ type: 'skitter', def, x: e.x + rand(-12, 12), y: e.y + rand(-12, 12), hp: def.hp * sc, maxHp: def.hp * sc, r: def.r, spd: def.spd * rand(0.9, 1.1), t: rand(0, 10), lit: 0, flash: 0, ring: -1, kx: rand(-60, 60), ky: rand(-60, 60), pts: Array.from({ length: 9 }, () => rand(0.8, 1.15)) });
    }
  }
}

function hitIsland(dmg) {
  G.hull -= dmg; G.shake = Math.max(G.shake, 8 + dmg * 0.4); G.hitFlash = 0.35;
  AU.hurt();
  G.texts.push({ x: rand(-20, 20), y: -ISLAND - 10, txt: '-' + Math.round(dmg), t: 1.2, c: '255,90,80' });
  if (G.hull <= 0) { G.hull = 0; gameOver(); }
}

/* ---------------- update ---------------- */
function update(dt) {
  if (G.mode === 'cover') { for (const e of G.enemies) e.t += dt; if (G.boss) G.boss.t += dt; return; }
  if (G.mode === 'play') updatePlay(dt);
  else if (G.mode === 'dawn') {
    G.dawnT += dt; G.darkA = lerp(0.94, 0.35, clamp(G.dawnT / 2.5, 0, 1));
    updateFx(dt);
    if (G.dawnT > 3) {
      if (isBossNight(G.night) && G.night === CAMPAIGN_NIGHTS && !G.endless) victory();
      else openShop();
    }
  } else if (G.mode === 'title') updateAttract(dt);
  else if (G.mode === 'shop' || G.mode === 'win' || G.mode === 'over') { G.darkA = lerp(G.darkA, G.mode === 'over' ? 0.97 : 0.4, dt * 2); G.beamA += dt * 0.25; updateFx(dt); }
  cam.x = G.shake > 0 ? rand(-G.shake, G.shake) : 0; cam.y = G.shake > 0 ? rand(-G.shake, G.shake) : 0;
  G.shake = Math.max(0, G.shake - dt * 30);
  G.hitFlash = Math.max(0, G.hitFlash - dt);
}

function updateAttract(dt) {
  G.t += dt; G.darkA = 0.94;
  G.beamA += dt * 0.5;
  if (G.enemies.length < 10 && Math.random() < dt * 1.5) spawnEnemy(Math.random() < 0.7 ? 'drifter' : 'skitter');
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i]; e.t += dt;
    const d = Math.hypot(e.x, e.y) || 1;
    const f = beamFactor(e.x, e.y, e.r, G.beamA, 0.34, 360);
    e.lit = f > 0 ? 1 : Math.max(0, e.lit - dt * 3);
    if (f > 0) { e.hp -= 30 * dt; if (e.hp <= 0) { G.enemies.splice(i, 1); for (let k = 0; k < 10; k++) { const a = rand(0, TAU), v = rand(20, 100); G.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, max: 1, kind: 'smoke', s: 6 }); } continue; } }
    e.x -= e.x / d * e.spd * 0.6 * dt; e.y -= e.y / d * e.spd * 0.6 * dt;
    if (d < ISLAND + e.r + 40) G.enemies.splice(i, 1);
  }
  updateFx(dt);
}

function updatePlay(dt) {
  const s = st();
  G.t += dt; G.nightT += dt;
  // tips
  while (G.tipQueue.length && G.t >= G.tipQueue[0][0]) showTip(G.tipQueue.shift()[1]);
  if (G.tipT > 0) G.tipT -= dt;
  // aim
  let target = Math.atan2(input.my - H / 2, input.mx - W / 2);
  const wantFocus = (input.down || input.keyFocus);
  if (input.rotL || input.rotR) { target = G.beamA + (input.rotR ? 1 : -1) * 0.6; input.moved = false; }
  else if (!input.moved) target = G.beamA;
  const turn = s.turn * (G.focus ? 0.7 : 1);
  const diff = angDiff(target, G.beamA);
  G.beamA += clamp(diff, -turn * dt, turn * dt);
  // oil / focus
  if (G.focusLock > 0) G.focusLock -= dt;
  G.focus = wantFocus && G.oil > 0 && G.focusLock <= 0;
  if (G.focus) { G.oil -= s.drain * dt; if (G.oil <= 0) { G.oil = 0; G.focusLock = 1.2; G.focus = false; } }
  else G.oil = Math.min(s.maxOil, G.oil + s.regen * dt);
  if (AU.ac) AU.setHum(G.focus ? 0.05 : 0.0);
  G.flareCD = Math.max(0, G.flareCD - dt);
  G.twinA += dt * 0.75;

  updateSpawns(dt);

  const half = G.focus ? s.halfF : s.halfW, range = G.focus ? s.rangeF : s.rangeW, dmg = G.focus ? s.dmgF : s.dmgW;
  let anyHit = false;
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    e.t += dt; e.flash = Math.max(0, e.flash - dt);
    let f = beamFactor(e.x, e.y, e.r, G.beamA, half, range);
    let lit = f > 0;
    if (f > 0) {
      const mult = G.focus ? 1 : e.def.wideRes;
      if (mult > 0) { damageEnemy(e, dmg * f * mult * dt); anyHit = true; }
    }
    if (s.twinDps) {
      const f2 = beamFactor(e.x, e.y, e.r, G.twinA, s.twinHalf, s.twinRange);
      if (f2 > 0) { lit = true; if (e.def.wideRes > 0) damageEnemy(e, s.twinDps * f2 * e.def.wideRes * dt); }
    }
    e.lit = lit ? 1 : Math.max(0, e.lit - dt * 3);
    // flare rings
    const d = Math.hypot(e.x, e.y) || 1;
    for (const rg of G.rings) {
      if (e.ring !== rg.id && Math.abs(d - rg.r) < e.r + 14) { e.ring = rg.id; damageEnemy(e, rg.dmg); e.kx += e.x / d * 160; e.ky += e.y / d * 160; }
    }
    if (e.hp <= 0) { killEnemy(e, i); continue; }
    // movement
    const slow = e.lit > 0.5 ? (e.def.wideRes === 0 && !G.focus ? 1 : 0.55) : 1;
    const nx = -e.x / d, ny = -e.y / d;
    let px = -ny, py = nx, wob = 0;
    if (e.type === 'skitter') wob = Math.sin(e.t * 6) * 0.9;
    else if (e.type === 'veiled') wob = Math.sin(e.t * 1.3) * 0.7;
    else wob = Math.sin(e.t * 1.7) * 0.25;
    const v = e.spd * slow;
    e.x += (nx + px * wob) * v * dt + e.kx * dt; e.y += (ny + py * wob) * v * dt + e.ky * dt;
    e.kx *= Math.pow(0.03, dt); e.ky *= Math.pow(0.03, dt);
    if (d < ISLAND + e.r * 0.5) {
      G.enemies.splice(i, 1);
      for (let k = 0; k < 10; k++) { const a = rand(0, TAU), vv = rand(30, 100); G.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * vv, vy: Math.sin(a) * vv, life: 0.8, max: 0.8, kind: 'foam' }); }
      hitIsland(e.def.dmg);
      if (G.mode !== 'play') return;
    }
  }
  if (anyHit) AU.sizzle();

  updateBoss(dt, s, half, range, dmg);
  if (G.mode !== 'play') return;

  // shots (boss ink)
  for (let i = G.shots.length - 1; i >= 0; i--) {
    const p = G.shots[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.t += dt;
    const f = beamFactor(p.x, p.y, p.r, G.beamA, half, range);
    if (f > 0) p.hp -= dmg * dt;
    if (s.twinDps && beamFactor(p.x, p.y, p.r, G.twinA, s.twinHalf, s.twinRange) > 0) p.hp -= s.twinDps * dt;
    const d = Math.hypot(p.x, p.y);
    for (const rg of G.rings) if (Math.abs(d - rg.r) < 20) p.hp = 0;
    if (p.hp <= 0) { G.shots.splice(i, 1); for (let k = 0; k < 6; k++) G.parts.push({ x: p.x, y: p.y, vx: rand(-60, 60), vy: rand(-60, 60), life: 0.5, max: 0.5, kind: 'spark', c: '200,120,255' }); continue; }
    if (d < ISLAND) { G.shots.splice(i, 1); hitIsland(p.dmg); if (G.mode !== 'play') return; }
  }

  // rings
  for (let i = G.rings.length - 1; i >= 0; i--) { const rg = G.rings[i]; rg.t += dt; rg.r += dt * 700; if (rg.r > viewRadius() + 60) G.rings.splice(i, 1); }
  for (let i = G.warns.length - 1; i >= 0; i--) { G.warns[i].t -= dt; if (G.warns[i].t <= 0) G.warns.splice(i, 1); }

  updateFx(dt);

  // end of night
  if (!isBossNight(G.night) && G.nightT >= G.nightLen) {
    G.nightDone = true;
    if (G.enemies.length === 0) endNightToDawn();
  }
}

function updateBoss(dt, s, half, range, dmg) {
  const b = G.boss; if (!b) return;
  b.t += dt; b.flash = Math.max(0, b.flash - dt); b.mouth = Math.max(0, b.mouth - dt);
  const h = b.segs[0];
  if (b.state === 'circle') {
    b.rad = lerp(b.rad, 290 + Math.sin(b.t * 0.4) * 40, dt * 0.6);
    b.a += b.dir * dt * (52 / b.rad) * (b.hp < b.maxHp * 0.4 ? 1.5 : 1);
    const tx = Math.cos(b.a) * b.rad, ty = Math.sin(b.a) * b.rad;
    h.x = lerp(h.x, tx, dt * 2.2); h.y = lerp(h.y, ty, dt * 2.2);
    b.diveT -= dt; b.spitT -= dt;
    if (b.spitT <= 0) {
      b.spitT = b.hp < b.maxHp * 0.5 ? rand(1.6, 2.4) : rand(2.6, 3.6); b.mouth = 0.6;
      const n = b.hp < b.maxHp * 0.5 ? 3 : 1;
      for (let k = 0; k < n; k++) {
        const a = Math.atan2(-h.y, -h.x) + (k - (n - 1) / 2) * 0.22;
        G.shots.push({ x: h.x, y: h.y, vx: Math.cos(a) * 85, vy: Math.sin(a) * 85, hp: 9, r: 8, dmg: 6, t: 0 });
      }
    }
    if (b.diveT <= 0) { b.state = 'dive'; AU.roar(); b.mouth = 1.5; }
  } else if (b.state === 'dive') {
    const d = Math.hypot(h.x, h.y) || 1;
    const sp = 150 * (b.lit > 0.5 && G.focus ? 0.55 : 1);
    h.x -= h.x / d * sp * dt; h.y -= h.y / d * sp * dt;
    if (d < ISLAND + 26) { hitIsland(18); b.state = 'retreat'; G.shake = 18; if (G.mode !== 'play') return; }
  } else if (b.state === 'retreat') {
    const d = Math.hypot(h.x, h.y) || 1;
    h.x += h.x / d * 120 * dt; h.y += h.y / d * 120 * dt;
    if (d > 300) { b.state = 'circle'; b.a = Math.atan2(h.y, h.x); b.rad = d; b.diveT = rand(11, 15); }
  }
  for (let i = 1; i < b.segs.length; i++) {
    const p = b.segs[i - 1], c = b.segs[i];
    const dx = c.x - p.x, dy = c.y - p.y, dd = Math.hypot(dx, dy) || 1, sp = 20 - i * 0.35;
    if (dd > sp) { c.x = p.x + dx / dd * sp; c.y = p.y + dy / dd * sp; }
  }
  b.x = h.x; b.y = h.y;
  // damage
  let f = beamFactor(h.x, h.y, 30, G.beamA, half, range);
  let lit = f > 0;
  if (f > 0) { b.hp -= dmg * f * (G.focus ? 1 : 0.5) * (b.mouth > 0 ? 1.5 : 1) * dt; b.flash = 0.06; AU.sizzle(); if (Math.random() < 0.4) G.parts.push({ x: h.x + rand(-20, 20), y: h.y + rand(-20, 20), vx: rand(-30, 30), vy: rand(-50, -10), life: 0.6, max: 0.6, kind: 'spark', c: '255,160,90' }); }
  if (s.twinDps && beamFactor(h.x, h.y, 30, G.twinA, s.twinHalf, s.twinRange) > 0) { lit = true; b.hp -= s.twinDps * 0.5 * dt; }
  b.lit = lit ? 1 : Math.max(0, b.lit - dt * 3);
  const dh = Math.hypot(h.x, h.y);
  for (const rg of G.rings) if (b.ring !== rg.id && Math.abs(dh - rg.r) < 40) { b.ring = rg.id; b.hp -= rg.dmg * 1.5; b.flash = 0.2; if (b.state === 'dive') { b.state = 'retreat'; } }
  // summons
  const frac = b.hp / b.maxHp;
  if ((b.summoned === 0 && frac < 0.66) || (b.summoned === 1 && frac < 0.33)) {
    b.summoned++; AU.roar(); G.shake = 12; showTip(b.summoned === 1 ? 'It calls its brood from the deep!' : 'The Leviathan is enraged!');
    for (let k = 0; k < 10; k++) spawnEnemy(k % 2 ? 'skitter' : 'drifter', (k / 10) * TAU, rand(0, 60));
  }
  if (b.hp <= 0) {
    G.boss = null; G.kills++;
    AU.roar(); G.shake = 22;
    for (const sg of b.segs) {
      for (let k = 0; k < 6; k++) { const a = rand(0, TAU), v = rand(20, 120); G.parts.push({ x: sg.x, y: sg.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.8, 1.6), max: 1.6, kind: 'smoke', s: rand(8, 14) }); }
      for (let k = 0; k < 2; k++) G.embersFx.push({ x: sg.x, y: sg.y, vx: rand(-60, 60), vy: rand(-60, 60), t: 0 });
    }
    for (let i = G.enemies.length - 1; i >= 0; i--) killEnemy(G.enemies[i], i);
    G.shots.length = 0; G.nightT = G.nightLen = 0;
    showTip('The Leviathan sinks beneath the waves.');
    setTimeout(() => { if (G.mode === 'play') endNightToDawn(); }, 2200);
  }
}

function updateFx(dt) {
  for (let i = G.parts.length - 1; i >= 0; i--) {
    const p = G.parts[i]; p.life -= dt;
    if (p.life <= 0) { G.parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.2, dt); p.vy *= Math.pow(0.2, dt);
  }
  if (G.parts.length > 900) G.parts.splice(0, G.parts.length - 900);
  for (let i = G.embersFx.length - 1; i >= 0; i--) {
    const e = G.embersFx[i]; e.t += dt;
    const d = Math.hypot(e.x, e.y) || 1;
    const pull = e.t > 0.45 ? 260 + e.t * 400 : 0;
    e.vx += -e.x / d * pull * dt; e.vy += -e.y / d * pull * dt;
    e.vx *= Math.pow(0.15, dt); e.vy *= Math.pow(0.15, dt);
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (d < 26 && e.t > 0.45) { G.embersFx.splice(i, 1); if (G.mode !== 'title') { G.embers++; G.earned++; AU.pick(); } }
  }
  for (let i = G.texts.length - 1; i >= 0; i--) { const t = G.texts[i]; t.t -= dt; t.y -= dt * 30; if (t.t <= 0) G.texts.splice(i, 1); }
}

/* ---------------- render ---------------- */
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  const now = performance.now() / 1000;
  ctx.fillStyle = '#0a2230'; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(seaC, cam.x, cam.y, W, H);
  drawWaves(now);
  drawRocks();
  drawIsland(now);
  drawShadowsOfEnemies(now);
  drawBossBody(now);
  drawShots(now);
  drawParts(false);
  drawDarkness(now);
  drawBeamGlow();
  drawParts(true);
  drawEmbers(now);
  drawEyes(now);
  drawLamp(now);
  drawRings();
  if (G.mode === 'play' || G.mode === 'pause' || G.mode === 'dawn') { drawWarnings(now); drawHUD(now); }
  if (G.mode === 'dawn') drawDawn();
  if (G.mode === 'cover') drawCoverTitle();
  drawCursor(now);
  if (G.hitFlash > 0) { ctx.fillStyle = `rgba(160,20,20,${G.hitFlash * 0.5})`; ctx.fillRect(0, 0, W, H); }
}

function drawWaves(now) {
  ctx.strokeStyle = 'rgba(150,200,225,0.22)'; ctx.lineWidth = Math.max(1, 1.4 * S);
  ctx.beginPath();
  for (const w of waves) {
    const a = Math.sin(now * w.sp + w.ph);
    if (a < 0.2) continue;
    const [x, y] = toScreen(w.x + Math.sin(now * 0.3 + w.ph) * 6, w.y);
    const L = w.len * S * a;
    ctx.moveTo(x - L, y); ctx.quadraticCurveTo(x, y - 3 * S * a, x + L, y);
  }
  ctx.stroke();
}

function drawRocks() {
  for (const r of rocks) {
    const [x, y] = toScreen(r.x, r.y);
    ctx.beginPath();
    for (let k = 0; k < r.pts.length; k++) { const a = r.rot + k / r.pts.length * TAU; const px = x + Math.cos(a) * r.pts[k] * S, py = y + Math.sin(a) * r.pts[k] * S; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.closePath();
    ctx.fillStyle = '#26302f'; ctx.fill();
    ctx.strokeStyle = 'rgba(190,230,240,0.25)'; ctx.lineWidth = 1.5 * S; ctx.stroke();
  }
}

function drawIsland(now) {
  const [cx, cy] = toScreen(0, 0);
  // foam ring
  ctx.strokeStyle = 'rgba(210,240,250,0.35)'; ctx.lineWidth = 2 * S;
  for (let k = 0; k < 2; k++) {
    ctx.beginPath(); ctx.arc(cx, cy, (ISLAND + 6 + k * 7 + Math.sin(now * 1.3 + k) * 2.5) * S, 0, TAU); ctx.stroke();
  }
  // island
  ctx.beginPath();
  for (let k = 0; k < islandShape.length; k++) { const a = k / islandShape.length * TAU; const px = cx + Math.cos(a) * islandShape[k] * S, py = cy + Math.sin(a) * islandShape[k] * S; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.closePath();
  ctx.fillStyle = '#5b4d39'; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = '#2f3b26'; ctx.beginPath(); ctx.arc(cx - 6 * S, cy - 4 * S, ISLAND * 0.72 * S, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3a4a2d'; ctx.beginPath(); ctx.arc(cx + 10 * S, cy + 8 * S, ISLAND * 0.4 * S, 0, TAU); ctx.fill();
  ctx.restore();
  // dock
  ctx.fillStyle = '#4a3624'; ctx.fillRect(cx + ISLAND * 0.75 * S, cy - 3 * S, 24 * S, 6 * S);
  // tower shadow (opposite the beam)
  const sa = G.beamA + Math.PI;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(sa);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(28 * S, 0, 34 * S, 15 * S, 0, 0, TAU); ctx.fill();
  ctx.restore();
  // tower top-down: base, stripes, gallery
  const base = 22 * S;
  ctx.fillStyle = '#d9d3c4'; ctx.beginPath(); ctx.arc(cx, cy, base, 0, TAU); ctx.fill();
  ctx.fillStyle = '#9b2c2c';
  for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, base, k / 6 * TAU + now * 0.02, (k + 0.5) / 6 * TAU + now * 0.02); ctx.closePath(); ctx.fill(); }
  ctx.strokeStyle = '#1a1a1e'; ctx.lineWidth = 2.5 * S; ctx.beginPath(); ctx.arc(cx, cy, 17 * S, 0, TAU); ctx.stroke();
  for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 13 * S, cy + Math.sin(a) * 13 * S); ctx.lineTo(cx + Math.cos(a) * 17 * S, cy + Math.sin(a) * 17 * S); ctx.stroke(); }
  ctx.fillStyle = '#2a2622'; ctx.beginPath(); ctx.arc(cx, cy, 12.5 * S, 0, TAU); ctx.fill();
}

function enemyScreen(e) { return toScreen(e.x, e.y); }

function drawBlob(x, y, r, pts, t, lit, flash, faceA) {
  ctx.beginPath();
  const n = pts.length;
  for (let k = 0; k <= n; k++) {
    const i = k % n, a = faceA + i / n * TAU;
    const rr = r * pts[i] * (1 + 0.12 * Math.sin(t * 4 + i * 1.7));
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = flash > 0 ? '#7a3420' : (lit > 0 ? '#2a0f14' : '#0d0716'); ctx.fill();
  ctx.lineWidth = (lit > 0 ? 3 : 2) * S;
  ctx.strokeStyle = lit > 0 ? `rgba(255,${140 + 60 * lit | 0},80,${0.6 + 0.4 * lit})` : 'rgba(80,50,120,0.6)';
  ctx.stroke();
}

function drawShadowsOfEnemies(now) {
  for (const e of G.enemies) {
    const [x, y] = enemyScreen(e), r = e.r * S;
    const fa = Math.atan2(-e.y, -e.x);
    // tendrils trailing outward
    ctx.strokeStyle = e.lit > 0 ? 'rgba(60,25,30,0.9)' : 'rgba(12,6,20,0.9)';
    ctx.lineWidth = Math.max(1.5, r * 0.22);
    for (let k = -1; k <= 1; k++) {
      const ba = fa + Math.PI + k * 0.5;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(ba) * r * 0.6, y + Math.sin(ba) * r * 0.6);
      const w = Math.sin(e.t * 5 + k * 2) * r * 0.5;
      ctx.quadraticCurveTo(x + Math.cos(ba) * r * 1.4 + Math.cos(ba + 1.57) * w, y + Math.sin(ba) * r * 1.4 + Math.sin(ba + 1.57) * w, x + Math.cos(ba) * r * 2.1, y + Math.sin(ba) * r * 2.1);
      ctx.stroke();
    }
    drawBlob(x, y, r, e.pts, e.t, e.lit, e.flash, fa);
    if (e.type === 'hulk') { ctx.strokeStyle = e.lit ? 'rgba(255,120,80,0.6)' : 'rgba(70,40,90,0.6)'; ctx.lineWidth = 3 * S; ctx.beginPath(); ctx.arc(x, y, r * 0.65, 0, TAU); ctx.stroke(); }
    if (e.type === 'veiled') { ctx.strokeStyle = `rgba(107,227,255,${0.25 + 0.2 * Math.sin(e.t * 3)})`; ctx.lineWidth = 2 * S; ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, TAU); ctx.stroke(); }
    if (e.hp < e.maxHp && e.lit > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - r, y - r - 8 * S, r * 2, 3 * S);
      ctx.fillStyle = '#ffb347'; ctx.fillRect(x - r, y - r - 8 * S, r * 2 * clamp(e.hp / e.maxHp, 0, 1), 3 * S);
    }
  }
}

function drawBossBody(now) {
  const b = G.boss; if (!b) return;
  for (let i = b.segs.length - 1; i >= 0; i--) {
    const sg = b.segs[i], [x, y] = toScreen(sg.x, sg.y);
    const r = (i === 0 ? 32 : Math.max(8, 26 - i * 0.85)) * S;
    // spines
    if (i > 0 && i % 2 === 0) {
      const p = b.segs[i - 1], a = Math.atan2(p.y - sg.y, p.x - sg.x);
      ctx.fillStyle = '#140a1c';
      for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + Math.cos(a + sgn * 1.57) * r * 0.7, y + Math.sin(a + sgn * 1.57) * r * 0.7); ctx.lineTo(x + Math.cos(a + sgn * 2.0) * r * 1.8, y + Math.sin(a + sgn * 2.0) * r * 1.8); ctx.lineTo(x + Math.cos(a + sgn * 2.4) * r * 0.6, y + Math.sin(a + sgn * 2.4) * r * 0.6); ctx.fill(); }
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = i === 0 && b.flash > 0 ? '#5a2318' : (i % 2 ? '#0e0818' : '#140b20'); ctx.fill();
    ctx.lineWidth = 2.2 * S;
    ctx.strokeStyle = i === 0 && b.lit > 0 ? 'rgba(255,170,90,0.95)' : 'rgba(90,60,140,0.55)'; ctx.stroke();
  }
  // mouth
  const h = b.segs[0], [hx, hy] = toScreen(h.x, h.y), fa = Math.atan2(-h.y, -h.x);
  if (b.mouth > 0) {
    ctx.fillStyle = '#3a0a1a';
    ctx.beginPath(); ctx.moveTo(hx + Math.cos(fa) * 10 * S, hy + Math.sin(fa) * 10 * S);
    ctx.arc(hx, hy, 34 * S, fa - 0.5, fa + 0.5); ctx.closePath(); ctx.fill();
  }
}

function drawShots(now) {
  for (const p of G.shots) {
    const [x, y] = toScreen(p.x, p.y);
    ctx.fillStyle = '#1a0a26'; ctx.beginPath(); ctx.arc(x, y, p.r * S * (1 + 0.15 * Math.sin(now * 12 + p.t)), 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(190,110,255,0.8)'; ctx.lineWidth = 1.5 * S; ctx.stroke();
  }
}

function drawParts(additive) {
  if (additive) ctx.globalCompositeOperation = 'lighter';
  for (const p of G.parts) {
    const isAdd = p.kind === 'spark';
    if (isAdd !== additive) continue;
    const [x, y] = toScreen(p.x, p.y), a = clamp(p.life / p.max, 0, 1);
    if (p.kind === 'spark') { ctx.fillStyle = `rgba(${p.c},${a})`; ctx.fillRect(x - 1.5 * S, y - 1.5 * S, 3 * S, 3 * S); }
    else if (p.kind === 'smoke') { ctx.fillStyle = `rgba(10,5,18,${a * 0.7})`; ctx.beginPath(); ctx.arc(x, y, p.s * S * (1.6 - a * 0.6), 0, TAU); ctx.fill(); }
    else if (p.kind === 'foam') { ctx.fillStyle = `rgba(220,245,255,${a * 0.7})`; ctx.beginPath(); ctx.arc(x, y, 2.5 * S, 0, TAU); ctx.fill(); }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function conePath(c, cx, cy, a, half, R) { c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, a - half, a + half); c.closePath(); }

function coneCut(c, cx, cy, a, half, R, alpha) {
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`); g.addColorStop(0.72, `rgba(0,0,0,${alpha * 0.85})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; conePath(c, cx, cy, a, half, R); c.fill();
}

function liveMode() { return G.mode === 'play' || G.mode === 'pause' || G.mode === 'dawn' || G.mode === 'cover'; }
function beamParams() {
  const s = st();
  if (!liveMode()) return { half: 0.34, range: 360, focus: false, s };
  return { half: G.focus ? s.halfF : s.halfW, range: G.focus ? s.rangeF : s.rangeW, focus: G.focus, s };
}

function drawDarkness(now) {
  const d = dctx;
  d.setTransform(1, 0, 0, 1, 0, 0);
  d.globalCompositeOperation = 'source-over';
  d.clearRect(0, 0, dark.width, dark.height);
  d.fillStyle = `rgba(1,3,10,${G.darkA})`;
  d.fillRect(0, 0, dark.width, dark.height);
  d.globalCompositeOperation = 'destination-out';
  d.setTransform(DS, 0, 0, DS, 0, 0);
  const [cx, cy] = toScreen(0, 0);
  // island glow
  let g = d.createRadialGradient(cx, cy, 0, cx, cy, 95 * S);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.6, 'rgba(0,0,0,0.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  d.fillStyle = g; d.fillRect(cx - 100 * S, cy - 100 * S, 200 * S, 200 * S);
  const bp = beamParams();
  const flick = G.focusLock > 0 ? 0.4 + 0.3 * Math.sin(now * 40) : 1;
  coneCut(d, cx, cy, G.beamA, bp.half * 1.35, bp.range * S * 1.05, 0.45 * flick);
  coneCut(d, cx, cy, G.beamA, bp.half, bp.range * S, 1 * flick);
  if (bp.s.twinDps && liveMode()) coneCut(d, cx, cy, G.twinA, bp.s.twinHalf, bp.s.twinRange * S, 0.75);
  // flare rings
  for (const rg of G.rings) {
    const a = clamp(1 - rg.t / 0.9, 0, 1);
    const R = rg.r * S;
    g = d.createRadialGradient(cx, cy, Math.max(0, R - 70 * S), cx, cy, R + 10 * S);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.8, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g; d.beginPath(); d.arc(cx, cy, R + 10 * S, 0, TAU); d.fill();
  }
  // burning things glow
  for (const e of G.enemies) if (e.lit > 0) {
    const [x, y] = enemyScreen(e);
    g = d.createRadialGradient(x, y, 0, x, y, e.r * 2.2 * S);
    g.addColorStop(0, `rgba(0,0,0,${0.5 * e.lit})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g; d.beginPath(); d.arc(x, y, e.r * 2.2 * S, 0, TAU); d.fill();
  }
  for (const em of G.embersFx) {
    const [x, y] = toScreen(em.x, em.y);
    g = d.createRadialGradient(x, y, 0, x, y, 16 * S);
    g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g; d.beginPath(); d.arc(x, y, 16 * S, 0, TAU); d.fill();
  }
  d.globalCompositeOperation = 'source-over';
  d.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(dark, 0, 0, W, H);
}

function drawBeamGlow() {
  const [cx, cy] = toScreen(0, 0);
  const bp = beamParams();
  const flick = G.focusLock > 0 ? 0.35 : 1;
  ctx.globalCompositeOperation = 'lighter';
  const R = bp.range * S;
  let g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
  const warm = bp.focus ? '255,236,190' : '255,200,120';
  g.addColorStop(0, `rgba(${warm},${(bp.focus ? 0.5 : 0.32) * flick})`); g.addColorStop(0.6, `rgba(${warm},${(bp.focus ? 0.2 : 0.12) * flick})`); g.addColorStop(1, `rgba(${warm},0)`);
  ctx.fillStyle = g; conePath(ctx, cx, cy, G.beamA, bp.half, R); ctx.fill();
  if (bp.focus) {
    g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, 'rgba(255,250,230,0.35)'); g.addColorStop(1, 'rgba(255,250,230,0)');
    ctx.fillStyle = g; conePath(ctx, cx, cy, G.beamA, bp.half * 0.35, R); ctx.fill();
  }
  if (bp.s.twinDps && liveMode()) {
    const R2 = bp.s.twinRange * S;
    g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R2);
    g.addColorStop(0, 'rgba(160,220,255,0.16)'); g.addColorStop(1, 'rgba(160,220,255,0)');
    ctx.fillStyle = g; conePath(ctx, cx, cy, G.twinA, bp.s.twinHalf, R2); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawRings() {
  const [cx, cy] = toScreen(0, 0);
  ctx.globalCompositeOperation = 'lighter';
  for (const rg of G.rings) {
    const a = clamp(1 - rg.t / 0.9, 0, 1);
    ctx.strokeStyle = `rgba(255,190,110,${a * 0.8})`; ctx.lineWidth = 6 * S * a + 1;
    ctx.beginPath(); ctx.arc(cx, cy, rg.r * S, 0, TAU); ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawEmbers(now) {
  ctx.globalCompositeOperation = 'lighter';
  for (const e of G.embersFx) {
    const [x, y] = toScreen(e.x, e.y);
    const r = (3 + Math.sin(now * 10 + e.t * 7) * 0.8) * S;
    ctx.fillStyle = 'rgba(255,170,70,0.35)'; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,150,0.95)'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawEyePair(x, y, fa, r, col, t, scale) {
  const ex = Math.cos(fa) * r * 0.35, ey = Math.sin(fa) * r * 0.35;
  const px = -Math.sin(fa) * r * 0.32, py = Math.cos(fa) * r * 0.32;
  const blink = (Math.sin(t * 0.9) > 0.97) ? 0.2 : 1;
  const er = Math.max(1.8, r * 0.17) * scale;
  ctx.fillStyle = col; ctx.globalAlpha = 0.28;
  ctx.beginPath(); ctx.arc(x + ex + px, y + ey + py, er * 3, 0, TAU); ctx.arc(x + ex - px, y + ey - py, er * 3, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.ellipse(x + ex + px, y + ey + py, er, er * blink, fa, 0, TAU); ctx.ellipse(x + ex - px, y + ey - py, er, er * blink, fa, 0, TAU); ctx.fill();
}

function drawEyes(now) {
  ctx.globalCompositeOperation = 'lighter';
  for (const e of G.enemies) {
    const [x, y] = enemyScreen(e);
    drawEyePair(x, y, Math.atan2(-e.y, -e.x), e.r * S, e.def.eye, e.t, 1);
  }
  const b = G.boss;
  if (b) {
    const h = b.segs[0], [x, y] = toScreen(h.x, h.y), fa = Math.atan2(-h.y, -h.x);
    drawEyePair(x, y, fa, 34 * S, '#ff3355', b.t, 1.2);
    drawEyePair(x - Math.cos(fa) * 10 * S, y - Math.sin(fa) * 10 * S, fa, 46 * S, '#ff6644', b.t + 3, 0.8);
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawLamp(now) {
  const [cx, cy] = toScreen(0, 0);
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 1 + 0.05 * Math.sin(now * 3);
  let g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 60 * S * pulse);
  g.addColorStop(0, 'rgba(255,240,200,0.9)'); g.addColorStop(0.15, 'rgba(255,210,130,0.55)'); g.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 60 * S * pulse, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(cx, cy, 7 * S, 0, TAU); ctx.fill();
  // lens housing pointing along the beam
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(G.beamA);
  ctx.fillStyle = '#3b3128'; ctx.fillRect(-9 * S, -6 * S, 6 * S, 12 * S);
  ctx.restore();
  // roof cap
  ctx.strokeStyle = 'rgba(120,30,30,0.9)'; ctx.lineWidth = 2 * S; ctx.beginPath(); ctx.arc(cx, cy, 10 * S, 0, TAU); ctx.stroke();
}

function edgePoint(a, pad) {
  const dx = Math.cos(a), dy = Math.sin(a);
  const tx = dx ? ((dx > 0 ? W - pad : pad) - W / 2) / dx : Infinity;
  const ty = dy ? ((dy > 0 ? H - pad : pad) - H / 2) / dy : Infinity;
  const t = Math.min(Math.abs(tx), Math.abs(ty));
  return [W / 2 + dx * t, H / 2 + dy * t];
}

function drawWarnings(now) {
  for (const w of G.warns) {
    const [x, y] = edgePoint(w.a, 34 * Math.max(0.8, S));
    const a = 0.5 + 0.5 * Math.sin(now * 14);
    ctx.save(); ctx.translate(x, y); ctx.rotate(w.a);
    ctx.fillStyle = `rgba(255,80,60,${a})`;
    const z = 16 * Math.max(0.8, S);
    ctx.beginPath(); ctx.moveTo(z, 0); ctx.lineTo(-z * 0.6, -z * 0.8); ctx.lineTo(-z * 0.2, 0); ctx.lineTo(-z * 0.6, z * 0.8); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // off-screen enemy ticks
  ctx.fillStyle = 'rgba(255,100,80,0.55)';
  for (const e of G.enemies) {
    const [x, y] = enemyScreen(e);
    if (x > -10 && x < W + 10 && y > -10 && y < H + 10) continue;
    const [ex, ey] = edgePoint(Math.atan2(e.y, e.x), 8);
    ctx.beginPath(); ctx.arc(ex, ey, 3, 0, TAU); ctx.fill();
  }
}

function bar(x, y, w, h, frac, col, back) {
  ctx.fillStyle = back || 'rgba(0,0,0,0.5)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col; ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  ctx.strokeStyle = 'rgba(255,226,160,0.3)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

function drawHUD(now) {
  const u = Math.max(0.75, Math.min(1.4, Math.min(W, H) / 800));
  const s = st();
  ctx.textBaseline = 'top';
  // top-left: night
  ctx.font = `${Math.round(26 * u)}px Georgia, serif`; ctx.fillStyle = '#ffe2a6'; ctx.textAlign = 'left';
  const nightLabel = G.endless || G.night > CAMPAIGN_NIGHTS ? `Night ${G.night}` : `Night ${G.night} / ${CAMPAIGN_NIGHTS}`;
  ctx.fillText(nightLabel, 20 * u, 16 * u);
  ctx.font = `${Math.round(14 * u)}px Georgia, serif`; ctx.fillStyle = '#9fb0c8';
  let sub;
  if (G.boss) sub = 'Burn the Leviathan';
  else if (isBossNight(G.night)) sub = 'It is coming...';
  else if (G.nightDone) sub = `Clear the last ${G.enemies.length} shade${G.enemies.length === 1 ? '' : 's'}`;
  else { const left = Math.max(0, Math.ceil(G.nightLen - G.nightT)); sub = `Dawn in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; }
  ctx.fillText(sub, 20 * u, 48 * u);
  if (!isBossNight(G.night)) bar(20 * u, 70 * u, 160 * u, 4 * u, G.nightT / G.nightLen, '#ffd27a');
  // top-right: embers
  ctx.textAlign = 'right'; ctx.font = `${Math.round(24 * u)}px Georgia, serif`; ctx.fillStyle = '#ffb347';
  ctx.fillText(`${G.embers}`, W - 46 * u, 18 * u);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgba(255,170,70,0.5)'; ctx.beginPath(); ctx.arc(W - 30 * u, 31 * u, 9 * u, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe0a0'; ctx.beginPath(); ctx.arc(W - 30 * u, 31 * u, 4 * u, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.font = `${Math.round(13 * u)}px Georgia, serif`; ctx.fillStyle = '#9fb0c8';
  ctx.fillText(`${G.kills} shade${G.kills === 1 ? '' : 's'} burned`, W - 20 * u, 50 * u);
  // bottom: hull & oil
  const bw = Math.min(360 * u, W * 0.4), bx = W / 2 - bw / 2, by = H - 58 * u;
  ctx.textAlign = 'left'; ctx.font = `${Math.round(12 * u)}px Georgia, serif`;
  ctx.fillStyle = '#e9b0a0'; ctx.fillText(`HULL ${Math.ceil(G.hull)}/${G.maxHull}`, bx, by - 16 * u);
  bar(bx, by, bw, 10 * u, G.hull / G.maxHull, G.hull / G.maxHull < 0.3 ? `rgba(255,60,50,${0.7 + 0.3 * Math.sin(now * 8)})` : '#d9534f');
  ctx.fillStyle = G.focusLock > 0 ? '#ff8060' : '#f0c870'; ctx.fillText(G.focusLock > 0 ? 'OIL EMPTY' : 'OIL', bx, by + 16 * u);
  bar(bx, by + 30 * u, bw, 8 * u, G.oil / s.maxOil, G.focus ? '#fff0b8' : '#f0b85a');
  // flare
  const fx = bx + bw + 34 * u, fy = by + 18 * u, fr = 18 * u;
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(fx, fy, fr, 0, TAU); ctx.fill();
  const ready = G.flareCD <= 0;
  ctx.strokeStyle = ready ? '#ffd27a' : 'rgba(255,210,122,0.6)'; ctx.lineWidth = 3 * u;
  ctx.beginPath(); ctx.arc(fx, fy, fr, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - G.flareCD / s.flareCD)); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ready ? '#ffe2a6' : '#8d9ab0'; ctx.font = `${Math.round(9 * u)}px Georgia, serif`;
  ctx.fillText(ready ? 'FLARE' : Math.ceil(G.flareCD) + 's', fx, fy);
  ctx.textBaseline = 'top';
  // boss bar
  if (G.boss) {
    const w = Math.min(520 * u, W * 0.6);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ff9a8a'; ctx.font = `${Math.round(15 * u)}px Georgia, serif`;
    ctx.fillText('THE LEVIATHAN', W / 2, 16 * u);
    bar(W / 2 - w / 2, 38 * u, w, 10 * u, G.boss.hp / G.boss.maxHp, '#b0304a');
  }
  // floating texts
  ctx.textAlign = 'center'; ctx.font = `${Math.round(16 * u)}px Georgia, serif`;
  for (const t of G.texts) { const [x, y] = toScreen(t.x, t.y); ctx.fillStyle = `rgba(${t.c},${clamp(t.t, 0, 1)})`; ctx.fillText(t.txt, x, y); }
  // tip
  if (G.tipT > 0 && G.tip) {
    const a = clamp(G.tipT, 0, 1) * clamp((5.5 - G.tipT) * 3, 0, 1);
    ctx.font = `italic ${Math.round(18 * u)}px Georgia, serif`; ctx.textAlign = 'center';
    const tw = ctx.measureText(G.tip).width + 40 * u;
    ctx.fillStyle = `rgba(5,8,18,${0.65 * a})`; ctx.fillRect(W / 2 - tw / 2, H * 0.17 - 8 * u, tw, 36 * u);
    ctx.fillStyle = `rgba(255,232,180,${a})`; ctx.fillText(G.tip, W / 2, H * 0.17);
  }
  if (G.mode === 'play' && G.t < 3) {
    const a = clamp(1 - Math.abs(G.t - 1.5) / 1.5, 0, 1);
    ctx.font = `${Math.round(54 * u)}px Georgia, serif`; ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(255,226,160,${a})`;
    ctx.fillText(isBossNight(G.night) ? `Night ${G.night} · The Leviathan` : `Night ${G.night}`, W / 2, H * 0.3);
  }
}

function drawDawn() {
  const a = clamp(G.dawnT / 2.5, 0, 1);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(255,150,90,${0.25 * a})`); g.addColorStop(1, `rgba(255,200,140,${0.05 * a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const u = Math.max(0.75, Math.min(1.4, Math.min(W, H) / 800));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${Math.round(56 * u)}px Georgia, serif`;
  ctx.fillStyle = `rgba(255,236,190,${a})`; ctx.fillText('Dawn', W / 2, H * 0.3);
  ctx.font = `italic ${Math.round(18 * u)}px Georgia, serif`; ctx.fillStyle = `rgba(220,210,190,${a})`;
  ctx.fillText(`Night ${G.night} survived · ${G.nightKills} shade${G.nightKills === 1 ? '' : 's'} burned`, W / 2, H * 0.3 + 46 * u);
  ctx.textBaseline = 'top';
}

function drawCursor(now) {
  if (ui.classList.contains('on') || G.mode === 'cover') return;
  const x = input.mx, y = input.my;
  const r = (G.focus ? 7 : 12) * Math.max(0.8, S);
  ctx.strokeStyle = G.focus ? 'rgba(255,245,210,0.95)' : 'rgba(255,214,140,0.8)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + now * 0.8; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3); ctx.lineTo(x + Math.cos(a) * r * 1.9, y + Math.sin(a) * r * 1.9); ctx.stroke(); }
  ctx.fillStyle = '#fff2cc'; ctx.fillRect(x - 1, y - 1, 2, 2);
}


/* ---------------- cover image scene (?cover) ---------------- */
function coverScene() {
  G.mode = 'cover'; G.night = 7; G.up.twin = 2; G.up.wide = 1; G.focus = false; G.darkA = 0.93;
  cam.x = W * 0.2; cam.y = 0;
  const spots = [[-150, -210, 'drifter'], [-250, -60, 'skitter'], [-210, 150, 'splitter'], [-60, 260, 'drifter'], [120, 240, 'veiled'], [260, 120, 'hulk'], [300, -150, 'drifter'], [90, -300, 'skitter'], [-330, -250, 'drifter'], [-380, 60, 'skitter'], [180, 330, 'drifter'], [-120, 90, 'skitter']];
  for (const [x, y, t] of spots) { spawnEnemy(t); const e = G.enemies[G.enemies.length - 1]; e.x = x; e.y = y; }
  const segs = [];
  for (let i = 0; i < 22; i++) { const a = -0.95 + i * 0.075; const r = 300 + i * 4; segs.push({ x: Math.cos(a) * r, y: Math.sin(a) * r }); }
  G.boss = { hp: 1, maxHp: 1, segs, t: 0, lit: 1, flash: 0, mouth: 1, x: segs[0].x, y: segs[0].y };
  G.beamA = Math.atan2(segs[0].y, segs[0].x) + 0.02;
  G.twinA = Math.atan2(150, -210);
  G.rings = [];
  for (let k = 0; k < 14; k++) { const a = rand(0, TAU), d = rand(60, 200); G.embersFx.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, vx: 0, vy: 0, t: rand(0, 1) }); }
  for (const e of G.enemies) { if (beamFactor(e.x, e.y, e.r, G.beamA, 0.4, 380) > 0 || beamFactor(e.x, e.y, e.r, G.twinA, 0.2, 330) > 0) e.lit = 1; }
  showUI('');
}
function drawCoverTitle() {
  const u = Math.min(W, H) / 630;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(255,170,70,0.8)'; ctx.shadowBlur = 30 * u;
  ctx.fillStyle = '#ffe7b0'; ctx.font = `${Math.round(78 * u)}px Georgia, serif`;
  ctx.fillText('LAST', 48 * u, H * 0.42); ctx.fillText('BEACON', 48 * u, H * 0.42 + 80 * u);
  ctx.shadowBlur = 0;
  ctx.font = `italic ${Math.round(22 * u)}px Georgia, serif`; ctx.fillStyle = '#c9d2e3';
  ctx.fillText('Keep the light burning for seven nights.', 50 * u, H * 0.42 + 130 * u);
}

/* ---------------- loop ---------------- */
let last = 0;
function frame(ts) {
  const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000 || 0));
  last = ts;
  if (G.mode !== 'pause') update(dt);
  render();
  requestAnimationFrame(frame);
}

resize();
input.mx = W / 2; input.my = H / 2 - 100;
if (/[?&]cover/.test(location.search)) coverScene(); else titleScreen();
requestAnimationFrame(frame);

window.__lastBeacon = { G, st, newRun, startNight, spawnEnemy, fireFlare, buy, update, render, input, togglePause };
})();

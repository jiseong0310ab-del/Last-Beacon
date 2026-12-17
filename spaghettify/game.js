// Spaghettify — a tiny black hole eats the universe.
// Pure Canvas 2D + Web Audio. No libraries, no assets, no network.
(() => {
'use strict';
const TAU = Math.PI * 2;
const cv = document.getElementById('game');
const cx = cv.getContext('2d');
const COVER = /(^|[?&])cover/.test(location.search || '');
let W = 1280, H = 720, DPR = 1, D = 720;

const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const pick = a => a[(Math.random() * a.length) | 0];

// ---------------------------------------------------------------- tiers
const R0 = 10, TR = 3, WIN_T = 7, GAIN = 0.48;
const floorOf = t => R0 * Math.pow(TR, t);
const TIERS = ['Pebble Eater', 'Asteroid Hunter', 'Moon Muncher', 'Planet Crusher',
  'Star Swallower', 'Cluster Devourer', 'Galaxy Eater', 'Universe Eater'];
const TIER_SUB = ['Eat the little rocks.', 'Asteroids are on the menu.', 'Moons are bite-sized now.',
  'Planets. Go on.', 'Stars! Mind the heat.', 'Whole star clusters.', 'Galaxies. Seriously.', 'There is nothing left. Keep going.'];

function fmtSize(r) {
  const m = 2 * Math.pow(10, Math.log(Math.max(r, 1) / R0) / Math.log(TR) * 3.2);
  const f = (v, u) => (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString('en-US')) + ' ' + u;
  if (m < 1000) return f(m, 'm');
  if (m < 1e9) return f(m / 1000, 'km');
  if (m < 2e15) return f(m / 1.496e11, 'AU');
  return f(m / 9.461e15, 'ly');
}

// ---------------------------------------------------------------- audio
const AU = {
  ctx: null, on: true, lastTick: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    const comp = c.createDynamicsCompressor(); comp.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.75 : 0; this.master.connect(comp);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.nb = nb;
    // drone
    this.dg = c.createGain(); this.dg.gain.value = 0.0;
    this.df = c.createBiquadFilter(); this.df.type = 'lowpass'; this.df.frequency.value = 260;
    this.dg.connect(this.df); this.df.connect(this.master);
    this.o1 = c.createOscillator(); this.o1.type = 'sine'; this.o1.frequency.value = 55;
    this.o2 = c.createOscillator(); this.o2.type = 'triangle'; this.o2.frequency.value = 82.5; this.o2.detune.value = 7;
    this.o1.connect(this.dg); this.o2.connect(this.dg); this.o1.start(); this.o2.start();
    const ns = c.createBufferSource(); ns.buffer = nb; ns.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 180;
    const ng = c.createGain(); ng.gain.value = 0.06; ns.connect(nf); nf.connect(ng); ng.connect(this.master); ns.start();
    this.dg.gain.setTargetAtTime(0.11, c.currentTime, 1.5);
  },
  mute() { this.on = !this.on; if (this.master) this.master.gain.setTargetAtTime(this.on ? 0.75 : 0, this.ctx.currentTime, 0.05); },
  tone(f, dur, type, vol, f2, delay = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, vol, freq, q, f2, type = 'bandpass', delay = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.nb; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  eat(combo, rel) {
    const sc = [0, 2, 4, 7, 9], n = Math.min(combo - 1, 14);
    const semi = sc[n % 5] + 12 * Math.floor(n / 5);
    const f = (rel > 0.45 ? 196 : 392) * Math.pow(2, semi / 12);
    this.tone(f, 0.22, 'sine', 0.22); this.tone(f * 2, 0.12, 'triangle', 0.06);
    if (rel > 0.35) { this.tone(120, 0.25, 'sine', 0.3, 45); this.noise(0.25, 0.25, 400, 0.8, 80, 'lowpass'); }
  },
  tick() {
    const c = this.ctx; if (!c || c.currentTime - this.lastTick < 0.05) return;
    this.lastTick = c.currentTime; this.tone(rand(1800, 2600), 0.04, 'sine', 0.025);
  },
  hurt() { this.tone(220, 0.35, 'sawtooth', 0.18, 55); this.noise(0.3, 0.35, 900, 1, 120); },
  dash() { this.noise(0.28, 0.22, 300, 2, 2400); },
  tier() { [0, 4, 7, 12, 16].forEach((s, i) => this.tone(262 * Math.pow(2, s / 12), 1.2, 'triangle', 0.12, 0, i * 0.07)); this.noise(1.2, 0.18, 200, 0.7, 3000); },
  boom() { this.tone(90, 0.9, 'sine', 0.5, 25); this.noise(0.8, 0.4, 600, 0.7, 60, 'lowpass'); },
  death() { this.tone(330, 1.6, 'triangle', 0.2, 40); this.noise(1.4, 0.25, 3000, 0.5, 200); },
  win() { [0, 4, 7, 11, 14, 19, 24].forEach((s, i) => this.tone(220 * Math.pow(2, s / 12), 2.4, 'sine', 0.12, 0, i * 0.11)); },
  drone(tier, surge) {
    if (!this.ctx) return; const t = this.ctx.currentTime, b = 55 * Math.pow(0.9, tier);
    this.o1.frequency.setTargetAtTime(b, t, 0.8); this.o2.frequency.setTargetAtTime(b * 1.5, t, 0.8);
    this.df.frequency.setTargetAtTime(surge ? 700 : 260, t, 0.15);
    this.dg.gain.setTargetAtTime(surge ? 0.2 : 0.11, t, 0.2);
  }
};

// ---------------------------------------------------------------- sprites
function mkC(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
const SPR = {}; const NV = 6;
const PAL = {
  rock: ['#8a7f73', '#6f6a66', '#9b8268', '#7c6f8a', '#857563', '#6a7480'],
  ice: ['#bfe6ff', '#9fd2e8', '#c8b6ff', '#a7623f', '#7ad6a8', '#e0c48c'],
  moon: ['#cfcac0', '#b9b2a6', '#d8c7a3', '#a9b6c2', '#c9a9a0', '#bfc9b0'],
  star: ['#9fc3ff', '#fff3dd', '#ffd36b', '#ff9a4a', '#ff5a3c', '#c9e0ff'],
  gal: [['120,170,255', '255,230,190'], ['200,140,255', '255,200,240'], ['255,190,120', '255,240,200'], ['120,240,220', '220,255,250'], ['255,120,170', '255,220,230'], ['170,200,255', '255,255,255']]
};
const TYPE_COL = ['#b8a99a', '#bfe6ff', '#e8e2d6', '#7fd0ff', '#f0c890', '#ffe7a8', '#c8b8ff'];

function lumpy(g, c, R, base, n, ice) {
  const pts = []; const k = 9 + (Math.random() * 5 | 0);
  for (let i = 0; i < k; i++) { const a = i / k * TAU, r = R * rand(0.72, 1); pts.push([c + Math.cos(a) * r, c + Math.sin(a) * r]); }
  g.save(); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.clip();
  g.fillStyle = base; g.fillRect(0, 0, c * 2, c * 2);
  craters(g, c, R, n, 0.7);
  if (ice) { g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(255,255,255,' + rand(0.2, 0.6) + ')'; g.fillRect(c + rand(-R, R), c + rand(-R, R), 2, 2); } g.globalCompositeOperation = 'source-over'; }
  shade(g, c, R);
  g.restore();
}
function craters(g, c, R, n, depth) {
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), d = Math.sqrt(Math.random()) * R * 0.85, s = R * rand(0.05, 0.2), x = c + Math.cos(a) * d, y = c + Math.sin(a) * d;
    g.fillStyle = 'rgba(0,0,0,' + 0.28 * depth + ')'; g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,' + 0.14 * depth + ')'; g.beginPath(); g.arc(x - s * 0.25, y - s * 0.25, s * 0.75, 0, TAU); g.fill();
    g.fillStyle = 'rgba(0,0,0,' + 0.18 * depth + ')'; g.beginPath(); g.arc(x + s * 0.1, y + s * 0.1, s * 0.7, 0, TAU); g.fill();
  }
}
function shade(g, c, R) {
  const gr = g.createRadialGradient(c - R * 0.42, c - R * 0.45, R * 0.05, c, c, R * 1.08);
  gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(0.35, 'rgba(255,255,255,0)');
  gr.addColorStop(0.72, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0.85)');
  g.fillStyle = gr; g.fillRect(0, 0, c * 2, c * 2);
}
function sphere(g, c, R, base, detail, rim) {
  g.save(); g.beginPath(); g.arc(c, c, R, 0, TAU); g.clip();
  g.fillStyle = base; g.fillRect(0, 0, c * 2, c * 2);
  detail && detail();
  shade(g, c, R); g.restore();
  if (rim) {
    g.save(); g.globalCompositeOperation = 'lighter';
    const r2 = g.createRadialGradient(c, c, R * 0.82, c, c, R * 1.16);
    r2.addColorStop(0, 'rgba(0,0,0,0)'); r2.addColorStop(0.7, rim); r2.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r2; g.beginPath(); g.arc(c, c, R * 1.16, 0, TAU); g.fill(); g.restore();
  }
}
function blobs(g, c, R, cols, n, smin, smax) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = pick(cols); const x = c + rand(-R, R), y = c + rand(-R, R), s = R * rand(smin, smax);
    g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU, r = s * rand(0.6, 1.1); k ? g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    g.closePath(); g.fill();
  }
}
function makeSprite(type, v) {
  const N = type >= 5 ? 192 : 128, c = N / 2; const can = mkC(N), g = can.getContext('2d');
  let R = c * 0.9;
  if (type === 0) lumpy(g, c, R, PAL.rock[v], 5, false);
  else if (type === 1) lumpy(g, c, R, PAL.ice[v], 4, v < 3 || v === 4);
  else if (type === 2) sphere(g, c, R, PAL.moon[v], () => craters(g, c, R, 22, 1), 'rgba(210,225,255,0.18)');
  else if (type === 3) {
    const kind = v % 5;
    if (kind === 0) sphere(g, c, R, '#1f5fa8', () => { blobs(g, c, R, ['#3f9a4b', '#4fae5a', '#a88a52'], 9, 0.18, 0.4); g.globalAlpha = 0.55; blobs(g, c, R, ['#ffffff'], 10, 0.1, 0.28); g.globalAlpha = 1; }, 'rgba(110,180,255,0.75)');
    else if (kind === 1) sphere(g, c, R, '#b5532f', () => { blobs(g, c, R, ['#8e3b22', '#c96d43'], 12, 0.1, 0.3); g.fillStyle = '#f3e6dc'; g.beginPath(); g.ellipse(c, c - R * 0.95, R * 0.45, R * 0.18, 0, 0, TAU); g.fill(); }, 'rgba(255,150,110,0.5)');
    else if (kind === 2) sphere(g, c, R, '#2a1410', () => { blobs(g, c, R, ['#3a1d16', '#1d0d0a'], 10, 0.15, 0.35); g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,120,30,0.9)'; g.lineWidth = 2.2; for (let i = 0; i < 9; i++) { g.beginPath(); let x = c + rand(-R, R), y = c + rand(-R, R); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rand(-14, 14); y += rand(-14, 14); g.lineTo(x, y); } g.stroke(); } g.globalCompositeOperation = 'source-over'; }, 'rgba(255,90,30,0.6)');
    else if (kind === 3) sphere(g, c, R, '#6b3fa0', () => blobs(g, c, R, ['#c06bd6', '#8f55c9', '#3c2470'], 14, 0.12, 0.32), 'rgba(220,140,255,0.65)');
    else sphere(g, c, R, '#cfefff', () => { g.strokeStyle = 'rgba(60,170,210,0.7)'; g.lineWidth = 1.5; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(c + rand(-R, R), c + rand(-R, R)); g.lineTo(c + rand(-R, R), c + rand(-R, R)); g.stroke(); } }, 'rgba(180,240,255,0.7)');
  } else if (type === 4) {
    const pals = [['#d9b38c', '#b5835a', '#f0dcc0', '#a0663f'], ['#3b6fd6', '#5d8ff0', '#2a4fa8', '#8fb5ff'], ['#e58fb3', '#c76a97', '#f5c3d8', '#a24f7a'], ['#5fd1c2', '#3ea89c', '#a8f0e6', '#2d7f76'], ['#e8d27a', '#c9a947', '#f7eab5', '#9d7d2e'], ['#9aa6ff', '#7280e0', '#c8cfff', '#525fbf']];
    const p = pals[v], ringed = v % 2 === 0; if (ringed) R = c * 0.56;
    const ringBack = () => { g.save(); g.translate(c, c); g.rotate(-0.35); g.scale(1, 0.3); g.globalCompositeOperation = 'lighter';
      [[1.35, 0.1, 0.5], [1.6, 0.14, 0.35], [1.85, 0.06, 0.25]].forEach(([rr, w, a]) => { g.strokeStyle = 'rgba(240,225,200,' + a + ')'; g.lineWidth = R * w / 0.3 * 0.3; g.beginPath(); g.arc(0, 0, R * rr, Math.PI, TAU); g.stroke(); }); g.restore(); };
    const ringFront = () => { g.save(); g.translate(c, c); g.rotate(-0.35); g.scale(1, 0.3); g.globalCompositeOperation = 'lighter';
      [[1.35, 0.1, 0.5], [1.6, 0.14, 0.35], [1.85, 0.06, 0.25]].forEach(([rr, w, a]) => { g.strokeStyle = 'rgba(240,225,200,' + a + ')'; g.lineWidth = R * w; g.beginPath(); g.arc(0, 0, R * rr, 0, Math.PI); g.stroke(); }); g.restore(); };
    if (ringed) ringBack();
    sphere(g, c, R, p[0], () => {
      const bands = 9 + (Math.random() * 5 | 0); const ph = rand(TAU);
      for (let i = 0; i < bands; i++) {
        const y0 = c - R + i * (2 * R / bands), h = 2 * R / bands * rand(0.6, 1.2);
        g.fillStyle = p[i % p.length]; g.beginPath(); g.moveTo(c - R, y0);
        for (let x = -R; x <= R; x += 4) g.lineTo(c + x, y0 + Math.sin(x * 0.12 + ph + i) * R * 0.03);
        for (let x = R; x >= -R; x -= 4) g.lineTo(c + x, y0 + h + Math.sin(x * 0.1 + ph * 2 + i) * R * 0.03);
        g.closePath(); g.fill();
      }
      g.fillStyle = 'rgba(160,60,40,0.55)'; g.beginPath(); g.ellipse(c + R * rand(-0.3, 0.3), c + R * rand(0.1, 0.4), R * 0.2, R * 0.1, 0, 0, TAU); g.fill();
    }, 'rgba(255,240,220,0.3)');
    if (ringed) ringFront();
    can.k = c / R; // sprite half-size divided by body radius
  } else if (type === 5) {
    R = c * 0.5; const col = PAL.star[v];
    const gr = g.createRadialGradient(c, c, 0, c, c, R);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, col); gr.addColorStop(1, col);
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, R, 0, TAU); g.fill();
    g.save(); g.beginPath(); g.arc(c, c, R, 0, TAU); g.clip(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(255,255,255,' + rand(0.02, 0.07) + ')'; g.beginPath(); g.arc(c + rand(-R, R), c + rand(-R, R), rand(1.5, 4), 0, TAU); g.fill(); }
    g.restore();
    can.k = c / R;
  } else {
    const [arm, core] = PAL.gal[v]; R = c * 0.95; g.globalCompositeOperation = 'lighter';
    const arms = 2 + (v % 2), twist = rand(2.2, 3.2);
    for (let i = 0; i < 900; i++) {
      const t = Math.pow(Math.random(), 0.7), a = (i % arms) / arms * TAU + t * twist * Math.PI + rand(-0.35, 0.35) * (1 - t * 0.5);
      const r = t * R * 0.95, x = c + Math.cos(a) * r, y = c + Math.sin(a) * r;
      g.fillStyle = 'rgba(' + (Math.random() < 0.15 ? core : arm) + ',' + rand(0.15, 0.6) * (1 - t * 0.6) + ')';
      g.beginPath(); g.arc(x, y, rand(0.6, 2.2), 0, TAU); g.fill();
    }
    const cg = g.createRadialGradient(c, c, 0, c, c, R * 0.38);
    cg.addColorStop(0, 'rgba(255,255,255,0.95)'); cg.addColorStop(0.3, 'rgba(' + core + ',0.6)'); cg.addColorStop(1, 'rgba(' + core + ',0)');
    g.fillStyle = cg; g.beginPath(); g.arc(c, c, R * 0.38, 0, TAU); g.fill();
    can.k = c / (R * 0.8);
  }
  if (!can.k) can.k = c / R;
  return can;
}
function sprite(type, v) { const k = type * 10 + v; return SPR[k] || (SPR[k] = makeSprite(type, v)); }
const typeOf = r => clamp(Math.floor(Math.log(r / 3) / Math.log(3)), 0, 6);

// ---------------------------------------------------------------- background
let bg = null, vign = null; const stars = [];
function buildBg() {
  bg = mkC(1); bg.width = Math.max(1, W | 0); bg.height = Math.max(1, H | 0);
  const g = bg.getContext('2d');
  g.fillStyle = '#04030c'; g.fillRect(0, 0, W, H);
  const neb = [['90,40,160', 0.22], ['20,90,140', 0.18], ['160,40,90', 0.14], ['40,30,120', 0.2], ['10,120,110', 0.1]];
  for (let i = 0; i < 9; i++) {
    const [col, a] = pick(neb), x = rand(W), y = rand(H), r = rand(0.25, 0.65) * Math.max(W, H);
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  vign = mkC(1); vign.width = Math.max(1, W | 0); vign.height = Math.max(1, H | 0);
  const v = vign.getContext('2d'); const vg = v.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.65)'); v.fillStyle = vg; v.fillRect(0, 0, W, H);
  if (!stars.length) for (let i = 0; i < 260; i++) stars.push({ u: Math.random(), v: Math.random(), d: [0.15, 0.35, 0.7][i % 3], b: rand(0.25, 1), s: rand(0.6, 1.8), tw: rand(TAU) });
}

// ---------------------------------------------------------------- state
const G = {
  mode: 'title', t: 0, runT: 0, tier: 0, peakR: R0, eaten: 0, combo: 0, comboT: 0, won: false,
  shake: 0, flash: 0, flashCol: '255,255,255', redFlash: 0, slow: 0, banner: null, rivalT: 12, hintT: 0, panX: 0, panY: 0,
  best: { peak: 0, win: 0 }
};
try { const b = JSON.parse(localStorage.getItem('spaghettify') || 'null'); if (b) G.best = b; } catch (e) {}
const p = { x: 0, y: 0, vx: 0, vy: 0, r: R0, m: R0 * R0, inv: 0, dashCd: 0, dashT: 0 };
const cam = { x: 0, y: 0, zoom: 1, ox: 0, oy: 0 };
let objs = [], dust = [], rivals = [], parts = [], rings = [], eating = [], floats = [];
const mouse = { x: 640, y: 360, down: false, moved: false };
const keys = {};

function setMass(m) { p.m = Math.max(1, m); p.r = Math.sqrt(p.m); }
function targetZoom(r) { const f = floorOf(G.tier); return D * 0.045 / (Math.pow(f, 0.4) * Math.pow(r, 0.6)); }
function viewR() { return Math.hypot(W, H) / 2 / cam.zoom; }

function spawnObj(dmin, dmax, f) {
  const a = rand(TAU), d = rand(dmin, dmax);
  if (f === undefined) { const u = Math.random(); const big = G.tier === 0 ? 0.86 : 0.76; f = u < 0.55 ? rand(0.12, 0.6) : u < big ? rand(0.6, 0.95) : rand(1.1, 3.0); }
  const r = p.r * f, type = typeOf(r), v = (Math.random() * NV) | 0, va = rand(TAU), sp = p.r * rand(0.1, 0.8);
  const o = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, vx: Math.cos(va) * sp, vy: Math.sin(va) * sp, r, type, v, rot: rand(TAU), vr: rand(-0.6, 0.6) * (type === 6 ? 0.3 : 1) };
  objs.push(o); return o;
}
const DUSTC = ['170,255,255', '255,210,255', '255,215,150', '180,180,255', '255,255,255'];
function spawnDust(dmin, dmax) {
  const a = rand(TAU), d = rand(dmin, dmax), va = rand(TAU), sp = p.r * rand(0.05, 0.4);
  dust.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, vx: Math.cos(va) * sp, vy: Math.sin(va) * sp, r: p.r * rand(0.03, 0.09), c: pick(DUSTC), tw: rand(TAU) });
}
function fillWorld(inner) {
  const vr = viewR();
  for (let i = 0; i < 46; i++) spawnObj(vr * inner, vr * 1.25);
  for (let i = 0; i < 150; i++) spawnDust(vr * Math.min(inner, 0.2), vr * 1.25);
}
function resetWorld() {
  objs = []; dust = []; rivals = []; parts = []; rings = []; eating = []; floats = [];
  p.x = p.y = p.vx = p.vy = 0; setMass(R0 * R0); p.inv = 0; p.dashCd = 0; p.dashT = 0;
  G.tier = 0; G.peakR = R0; G.eaten = 0; G.combo = 0; G.comboT = 0; G.won = false; G.rivalT = 14; G.banner = null; G.runT = 0;
  cam.x = cam.y = 0; cam.zoom = targetZoom(p.r);
  fillWorld(0.35);
}
function startRun(fresh) {
  AU.init();
  if (fresh) resetWorld();
  setMass(R0 * R0); G.tier = 0; G.peakR = R0; G.eaten = 0; G.runT = 0; G.won = false; G.rivalT = 14;
  G.mode = 'play'; G.hintT = 9;
  const skip = /[?&]skip=(\d)/.exec(location.search || ''); // testing shortcut: start at a later tier
  if (skip && fresh !== 'x') { G.tier = +skip[1]; setMass(Math.pow(floorOf(G.tier) * 1.2, 2)); cam.zoom = targetZoom(p.r); objs = []; dust = []; fillWorld(0.3); G.banner = { title: TIERS[G.tier].toUpperCase(), sub: TIER_SUB[G.tier], t: 0 }; }
  // clear a safe pocket around the start and put some snacks in it
  for (const o of objs) if (o.r >= p.r * 0.9 && Math.hypot(o.x - p.x, o.y - p.y) < o.r + p.r * 8) o.dead = true;
  for (let i = 0; i < 7; i++) spawnObj(p.r * 2.2, p.r * 6, rand(0.15, 0.5));
  G.banner = { title: 'PEBBLE EATER', sub: 'Eat what is smaller. Dodge what is bigger.', t: 0 };
}

// ---------------------------------------------------------------- effects
function burst(x, y, n, col, spd, spiral, size = 1) {
  for (let i = 0; i < n && parts.length < 900; i++) {
    const a = rand(TAU), s = spd * rand(0.3, 1);
    parts.push({ x: x + rand(-1, 1) * spd * 0.05, y: y + rand(-1, 1) * spd * 0.05, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: spiral ? rand(1.2, 2.2) : rand(0.4, 0.9), col, sp: spiral, s: rand(0.6, 1.6) * size });
  }
}
function shock(x, y, max, col, w = 1) { rings.push({ x, y, r: 0, max, t: 0, col, w }); }
function floatText(txt, col, size) { floats.push({ txt, col, size, t: 0 }); }

function eat(o, isDust) {
  o.dead = true;
  const rel = o.r / p.r;
  if (isDust) {
    if (G.mode === 'play') setMass(p.m + o.r * o.r * GAIN);
    burst(o.x, o.y, 2, o.c, p.r * 0.8, true, 0.7); AU.tick(); return;
  }
  G.combo = G.comboT > 0 ? G.combo + 1 : 1; G.comboT = 0.85;
  if (G.mode === 'play') setMass(p.m + Math.min(o.r * o.r * GAIN * (1 + Math.min(G.combo, 20) * 0.025), p.m * 0.2));
  G.eaten++;
  eating.push({ type: o.type, v: o.v, r: o.r, dx: o.x - p.x, dy: o.y - p.y, t: 0, T: 0.32 + 0.35 * Math.min(1, rel), rot: o.rot });
  const col = o.type === 5 ? '255,220,160' : o.type === 6 ? PAL.gal[o.v][0] : hexRgb(TYPE_COL[o.type]);
  burst(o.x, o.y, 6 + (rel * 26 | 0), col, p.r * 1.2, true, 0.6 + rel);
  if (rel > 0.4) { G.shake = Math.max(G.shake, 5 + rel * 8); shock(p.x, p.y, p.r * 3, '255,200,140', 0.6); }
  if (o.type === 5) { G.flash = Math.max(G.flash, 0.25 * rel); G.flashCol = '255,230,180'; }
  AU.eat(G.combo, rel);
  if (G.combo >= 3) floatText('x' + G.combo, G.combo >= 10 ? '255,120,200' : G.combo >= 6 ? '255,200,90' : '170,240,255', 1 + Math.min(G.combo, 15) * 0.04);
}
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255); }

function hurt(ox, oy, frac, power) {
  if (p.inv > 0 || p.dashT > 0 || G.mode !== 'play') return;
  setMass(p.m * frac);
  const dx = p.x - ox, dy = p.y - oy, d = Math.hypot(dx, dy) || 1;
  p.vx = dx / d * p.r * power; p.vy = dy / d * p.r * power;
  p.inv = 1.0; G.shake = 16; G.redFlash = 0.45; G.combo = 0; G.comboT = 0;
  burst(p.x, p.y, 30, '255,90,90', p.r * 5, false, 1.2);
  AU.hurt();
}
function dash() {
  if (G.mode !== 'play' || p.dashCd > 0) return;
  const w = screenToWorld(mouse.x, mouse.y); let dx = w.x - p.x, dy = w.y - p.y;
  const kx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), ky = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
  if (kx || ky) { dx = kx; dy = ky; }
  const d = Math.hypot(dx, dy) || 1;
  p.vx += dx / d * p.r * 20; p.vy += dy / d * p.r * 20;
  setMass(p.m * 0.95); p.dashCd = 1.1; p.dashT = 0.3;
  burst(p.x, p.y, 18, '255,190,120', p.r * 4, false, 1); shock(p.x, p.y, p.r * 2.5, '255,200,150', 0.8);
  AU.dash();
}
function tierUp() {
  G.tier++;
  const name = TIERS[Math.min(G.tier, TIERS.length - 1)];
  G.banner = { title: name.toUpperCase(), sub: TIER_SUB[Math.min(G.tier, TIER_SUB.length - 1)], t: 0 };
  G.flash = 0.7; G.flashCol = '255,240,220'; G.shake = 12;
  shock(p.x, p.y, p.r * 14, '255,220,180', 2); shock(p.x, p.y, p.r * 9, '180,220,255', 1.2);
  AU.tier();
  const vr = Math.hypot(W, H) / 2 / targetZoom(p.r);
  for (let i = 0; i < 14; i++) spawnObj(vr * 0.7, vr * 1.4);
  for (let i = 0; i < 50; i++) spawnDust(vr * 0.5, vr * 1.4);
  if (G.tier >= WIN_T && !G.won) { G.won = true; G.mode = 'win'; G.winT = G.runT; AU.win(); saveBest(); }
}
function die() {
  G.mode = 'dead'; G.deadT = 0;
  burst(p.x, p.y, 120, '200,230,255', p.r * 8, false, 1.4); shock(p.x, p.y, p.r * 10, '200,230,255', 2);
  G.flash = 0.8; G.flashCol = '200,230,255'; G.shake = 20; AU.death(); saveBest();
}
function saveBest() {
  if (G.peakR > G.best.peak) G.best.peak = G.peakR;
  if (G.won && (!G.best.win || G.winT < G.best.win)) G.best.win = G.winT;
  try { localStorage.setItem('spaghettify', JSON.stringify(G.best)); } catch (e) {}
}
function togglePause() {
  if (G.mode === 'play') G.mode = 'pause'; else if (G.mode === 'pause') G.mode = 'play';
}

// ---------------------------------------------------------------- input
function screenToWorld(sx, sy) { return { x: (sx - W / 2 - cam.ox) / cam.zoom + cam.x, y: (sy - H / 2 - cam.oy) / cam.zoom + cam.y }; }
cv.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true; });
cv.addEventListener('mousedown', e => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  AU.init();
  if (e.button === 2) { dash(); return; }
  if (G.mode === 'title') { startRun(false); return; }
  if (G.mode === 'dead' && G.deadT > 0.8) { startRun(true); return; }
  if (G.mode === 'win') { G.mode = 'play'; return; }
  if (G.mode === 'pause') { G.mode = 'play'; return; }
  mouse.down = true;
});
window.addEventListener('mouseup', () => { mouse.down = false; });
cv.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  const k = (e.key || '').toLowerCase(); keys[k] = true;
  if (k === ' ' || k.startsWith('arrow')) e.preventDefault && e.preventDefault();
  AU.init();
  if (k === ' ') { if (G.mode === 'title') startRun(false); else dash(); }
  if (k === 'enter') { if (G.mode === 'title') startRun(false); else if (G.mode === 'win' || G.mode === 'pause') G.mode = 'play'; else if (G.mode === 'dead' && G.deadT > 0.8) startRun(true); }
  if (k === 'r' && (G.mode === 'dead' || G.mode === 'pause')) startRun(true);
  if (k === 'p' || k === 'escape') togglePause();
  if (k === 'm') AU.mute();
});
window.addEventListener('keyup', e => { keys[(e.key || '').toLowerCase()] = false; });
window.addEventListener('blur', () => { mouse.down = false; for (const k in keys) keys[k] = false; if (G.mode === 'play') G.mode = 'pause'; });
window.addEventListener('resize', resize);
function resize() {
  DPR = Math.min(1.5, window.devicePixelRatio || 1); W = window.innerWidth || 1280; H = window.innerHeight || 720; D = Math.min(W, H);
  cv.width = (W * DPR) | 0; cv.height = (H * DPR) | 0; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  buildBg();
}

// ---------------------------------------------------------------- update
function update(dt) {
  G.t += dt;
  const play = G.mode === 'play', title = G.mode === 'title';
  const live = play || title || G.mode === 'win';
  if (G.mode === 'dead') G.deadT += dt;
  if (play) G.runT += dt;
  if (G.hintT > 0 && play) G.hintT -= dt;
  G.comboT -= dt; if (G.comboT <= 0) G.combo = 0;
  p.inv = Math.max(0, p.inv - dt); p.dashCd = Math.max(0, p.dashCd - dt); p.dashT = Math.max(0, p.dashT - dt);
  const surge = live && (mouse.down || keys.shift) && G.mode !== 'title';

  // --- player steering
  if (live && G.mode !== 'win') {
    const maxSp = p.r * (surge ? 4.8 : 6.6);
    const kx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), ky = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    let tx, ty;
    if (kx || ky) { const l = Math.hypot(kx, ky); tx = kx / l * maxSp; ty = ky / l * maxSp; mouse.moved = false; }
    else if (!COVER) {
      const w = screenToWorld(mouse.x, mouse.y); tx = (w.x - p.x) * 3.2; ty = (w.y - p.y) * 3.2;
      const l = Math.hypot(tx, ty); if (l > maxSp) { tx = tx / l * maxSp; ty = ty / l * maxSp; }
    } else { tx = ty = 0; }
    const k = Math.min(1, dt * (p.dashT > 0 ? 1 : 5));
    p.vx += (tx - p.vx) * k; p.vy += (ty - p.vy) * k;
  } else { p.vx *= 1 - Math.min(1, dt * 3); p.vy *= 1 - Math.min(1, dt * 3); }

  // --- evaporation (Hawking radiation)
  if (play) {
    const rate = 0.017 * (surge ? 2.4 : 1) * (G.tier === 0 ? 0.5 : 1 + G.tier * 0.05);
    setMass(p.m * (1 - rate * dt));
    if (Math.random() < dt * 8) burst(p.x, p.y, 1, '220,240,255', p.r * 3, false, 0.6);
  }
  if (title) setMass(R0 * R0);

  const pullR = p.r * (surge ? 9.5 : 5.5), pullA = surge ? 80 : 46;

  // --- objects
  for (const o of objs) {
    o.x += o.vx * dt; o.y += o.vy * dt; o.rot += o.vr * dt;
    if (!live) continue;
    const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1e-6;
    if (o.r < p.r * 0.98) {
      if (d < pullR) {
        const f = 1 - d / pullR, a = p.r * (pullA * f * f + 5 * f);
        o.vx += (dx / d * a - dy / d * a * 0.3) * dt; o.vy += (dy / d * a + dx / d * a * 0.3) * dt;
        const damp = 1 - Math.min(1, dt * 1.6 * f); o.vx *= damp; o.vy *= damp;
      }
      if (d < p.r * 0.9 + o.r * 0.25) eat(o, false);
    } else if (!title) {
      if (d < p.r * 0.85 + o.r * 0.9) {
        hurt(o.x, o.y, 0.8, 15);
        o.vx -= dx / d * p.r * 2; o.vy -= dy / d * p.r * 2;
      }
      const gr = o.r * 3.2;
      if (d < gr && p.dashT <= 0) { const a = p.r * 6 * Math.min(2.5, o.r / p.r) * (1 - d / gr); p.vx -= dx / d * a * dt; p.vy -= dy / d * a * dt; }
    }
  }
  for (const o of dust) {
    o.x += o.vx * dt; o.y += o.vy * dt;
    if (!live) continue;
    const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1e-6;
    if (d < pullR * 1.1) {
      const f = 1 - d / (pullR * 1.1), a = p.r * (pullA * 1.2 * f * f + 8 * f);
      o.vx += (dx / d * a - dy / d * a * 0.35) * dt; o.vy += (dy / d * a + dx / d * a * 0.35) * dt;
      const damp = 1 - Math.min(1, dt * 1.6 * f); o.vx *= damp; o.vy *= damp;
    }
    if (d < p.r * 0.95) eat(o, true);
  }

  // --- rivals
  if (play && G.tier >= 1) {
    G.rivalT -= dt;
    const maxRiv = G.tier >= 3 ? 2 : 1;
    if (G.rivalT <= 0 && rivals.length < maxRiv) {
      G.rivalT = rand(16, 26);
      const a = rand(TAU), d = viewR() * 1.15, rr = p.r * rand(0.5, 1.6);
      rivals.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, vx: 0, vy: 0, r: rr, m: rr * rr, wa: rand(TAU), age: 0 });
    }
  }
  for (const rv of rivals) {
    rv.age += dt;
    let best = null, bd = rv.r * 14;
    for (const o of objs) { if (o.dead || o.r > rv.r * 0.9) continue; const d = Math.hypot(o.x - rv.x, o.y - rv.y); if (d < bd) { bd = d; best = o; } }
    let tx, ty; const sp = rv.r * 3.1;
    const pdx = p.x - rv.x, pdy = p.y - rv.y, pd = Math.hypot(pdx, pdy) || 1e-6;
    if (rv.r > p.r * 1.1 && pd < rv.r * 10 && play) { tx = pdx / pd * sp * 0.8; ty = pdy / pd * sp * 0.8; } // hunts you
    else if (rv.r < p.r * 0.9 && pd < p.r * 7) { tx = -pdx / pd * sp; ty = -pdy / pd * sp; } // flees you
    else if (best) { tx = (best.x - rv.x) / bd * sp; ty = (best.y - rv.y) / bd * sp; }
    else { rv.wa += rand(-1, 1) * dt; tx = Math.cos(rv.wa) * sp * 0.6; ty = Math.sin(rv.wa) * sp * 0.6; }
    const k = Math.min(1, dt * 2.5); rv.vx += (tx - rv.vx) * k; rv.vy += (ty - rv.vy) * k;
    rv.x += rv.vx * dt; rv.y += rv.vy * dt;
    for (const o of objs) {
      if (o.dead || o.r > rv.r * 0.95) continue;
      if (Math.hypot(o.x - rv.x, o.y - rv.y) < rv.r * 0.9 + o.r * 0.25) { o.dead = true; rv.m = Math.min(rv.m + o.r * o.r * 0.7, Math.pow(Math.max(rv.r, p.r * 1.7), 2)); rv.r = Math.sqrt(rv.m); burst(o.x, o.y, 8, '200,160,255', rv.r, false, 0.8); }
    }
    rv.m *= 1 - 0.012 * dt; rv.r = Math.sqrt(rv.m);
    if (!live) continue;
    if (p.r > rv.r * 1.05) {
      if (pd < pullR) { const f = 1 - pd / pullR, a = p.r * pullA * 0.5 * f; rv.vx += pdx / pd * a * dt; rv.vy += pdy / pd * a * dt; }
      if (pd < p.r * 0.9 + rv.r * 0.3) {
        rv.dead = true; setMass(p.m + rv.m * 0.45); G.eaten++;
        G.slow = 0.55; G.shake = 22; G.flash = 0.6; G.flashCol = '220,190,255';
        burst(rv.x, rv.y, 90, '200,160,255', p.r * 2.5, true, 1.4); shock(p.x, p.y, p.r * 8, '200,160,255', 2);
        floatText('BLACK HOLE EATEN', '220,190,255', 1.1); AU.boom();
      }
    } else if (rv.r > p.r * 1.05) {
      if (pd < rv.r * 6 && p.dashT <= 0) { const a = p.r * 13 * (1 - pd / (rv.r * 6)); p.vx -= pdx / pd * a * dt; p.vy -= pdy / pd * a * dt; }
      if (pd < rv.r * 0.9 + p.r * 0.5) hurt(rv.x, rv.y, 0.62, 22);
    } else if (pd < (p.r + rv.r) * 0.95) {
      const push = p.r * 8; p.vx -= pdx / pd * push * dt * 10; p.vy -= pdy / pd * push * dt * 10; rv.vx += pdx / pd * push; rv.vy += pdy / pd * push;
    }
    if (pd > viewR() * 3) rv.dead = true;
  }

  p.x += p.vx * dt; p.y += p.vy * dt;

  // --- growth / tiers / death
  if (play) {
    G.peakR = Math.max(G.peakR, p.r);
    if (p.r >= floorOf(G.tier + 1)) tierUp();
    else if (p.r < floorOf(G.tier) * 0.55) die();
  }

  // --- cleanup & respawn
  const vr = viewR();
  const keep = o => !o.dead && Math.hypot(o.x - p.x, o.y - p.y) < vr * 1.9 && o.r * cam.zoom > 0.35;
  objs = objs.filter(keep); dust = dust.filter(keep); rivals = rivals.filter(o => !o.dead);
  if (!COVER) {
    for (let i = 0; i < 3 && objs.length < 48; i++) spawnObj(vr * 1.0, vr * 1.25);
    for (let i = 0; i < 6 && dust.length < 150; i++) spawnDust(vr * 1.0, vr * 1.25);
  }

  // --- particles
  for (const q of parts) {
    q.life += dt;
    if (q.sp) {
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1e-6, a = p.r * 26;
      q.vx += (dx / d * a - dy / d * a * 0.6) * dt; q.vy += (dy / d * a + dx / d * a * 0.6) * dt;
      q.vx *= 1 - dt * 1.2; q.vy *= 1 - dt * 1.2;
      if (d < p.r * 0.7) q.life = q.max;
    } else { q.vx *= 1 - dt * 2; q.vy *= 1 - dt * 2; }
    q.x += q.vx * dt; q.y += q.vy * dt;
  }
  parts = parts.filter(q => q.life < q.max);
  for (const r of rings) { r.t += dt; r.r = r.max * (1 - Math.pow(1 - Math.min(1, r.t / 0.7), 3)); }
  rings = rings.filter(r => r.t < 0.7);
  for (const e of eating) e.t += dt;
  eating = eating.filter(e => e.t < e.T);
  for (const f of floats) f.t += dt;
  floats = floats.filter(f => f.t < 1.1);
  if (G.banner) { G.banner.t += dt; if (G.banner.t > 3.2) G.banner = null; }

  // --- camera
  const k = Math.min(1, dt * 6);
  cam.x += (p.x - cam.x) * k; cam.y += (p.y - cam.y) * k;
  cam.zoom += (targetZoom(p.r) - cam.zoom) * Math.min(1, dt * 1.6);
  G.panX += p.vx * cam.zoom * dt; G.panY += p.vy * cam.zoom * dt;
  G.shake = Math.max(0, G.shake - dt * 40); G.flash = Math.max(0, G.flash - dt * 1.6); G.redFlash = Math.max(0, G.redFlash - dt * 1.5);
  AU.drone(G.tier, surge);
}

// ---------------------------------------------------------------- render
function toS(x, y) { return [(x - cam.x) * cam.zoom + W / 2 + cam.ox + G.sx, (y - cam.y) * cam.zoom + H / 2 + cam.oy + G.sy]; }

function drawDisk(R, pal, t, back) {
  cx.save(); cx.globalCompositeOperation = 'lighter'; cx.scale(1, 0.27);
  const a0 = back ? Math.PI : 0, a1 = back ? TAU : Math.PI;
  for (let i = 0; i < 5; i++) {
    cx.strokeStyle = 'rgba(' + pal.disk[i] + ',' + (0.8 - i * 0.12) + ')'; cx.lineWidth = R * (0.55 - i * 0.07);
    cx.beginPath(); cx.arc(0, 0, R * (1.38 + i * 0.42), a0, a1); cx.stroke();
  }
  cx.lineCap = 'round';
  for (let k = 0; k < 16; k++) {
    const rr = R * (1.3 + ((k * 0.618) % 1) * 2.1), ang = (t * 3.2 / (rr / R) + k * 1.7) % TAU;
    const a = ang, b = ang + 0.55;
    const s = Math.max(a, a0), e = Math.min(b, a1);
    if (e > s) { cx.strokeStyle = 'rgba(' + pal.ring + ',0.45)'; cx.lineWidth = R * 0.08; cx.beginPath(); cx.arc(0, 0, rr, s, e); cx.stroke(); }
  }
  cx.restore();
}
function drawHole(x, y, R, pal, t, surge, alpha) {
  if (R < 0.5) return;
  cx.save(); cx.globalAlpha = alpha;
  const g = cx.createRadialGradient(x, y, R * 0.9, x, y, R * 3.6);
  g.addColorStop(0, 'rgba(0,0,0,0.9)'); g.addColorStop(0.3, 'rgba(0,0,0,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, R * 3.6, 0, TAU); cx.fill();
  // glow
  cx.globalCompositeOperation = 'lighter';
  const gl = cx.createRadialGradient(x, y, R, x, y, R * (surge ? 4.2 : 3.2));
  gl.addColorStop(0, 'rgba(' + pal.disk[1] + ',' + (surge ? 0.55 : 0.38) + ')'); gl.addColorStop(1, 'rgba(' + pal.disk[1] + ',0)');
  cx.fillStyle = gl; cx.beginPath(); cx.arc(x, y, R * 4.2, 0, TAU); cx.fill();
  cx.globalCompositeOperation = 'source-over';
  cx.translate(x, y); cx.rotate(-0.2);
  drawDisk(R, pal, t, true);
  // lensed arc of the far side of the disk, bent over the top
  cx.save(); cx.globalCompositeOperation = 'lighter';
  cx.strokeStyle = 'rgba(' + pal.disk[0] + ',0.55)'; cx.lineWidth = R * 0.22;
  cx.beginPath(); cx.ellipse(0, 0, R * 1.28, R * 1.2, 0, Math.PI * 1.05, Math.PI * 1.95); cx.stroke();
  cx.strokeStyle = 'rgba(' + pal.disk[2] + ',0.35)'; cx.lineWidth = R * 0.12;
  cx.beginPath(); cx.ellipse(0, 0, R * 1.18, R * 1.12, 0, Math.PI * 0.1, Math.PI * 0.9); cx.stroke();
  cx.restore();
  cx.fillStyle = '#000'; cx.beginPath(); cx.arc(0, 0, R, 0, TAU); cx.fill();
  cx.save(); cx.globalCompositeOperation = 'lighter';
  cx.strokeStyle = 'rgba(' + pal.ring + ',0.95)'; cx.lineWidth = Math.max(1, R * 0.05); cx.beginPath(); cx.arc(0, 0, R * 1.03, 0, TAU); cx.stroke();
  cx.strokeStyle = 'rgba(' + pal.ring + ',0.25)'; cx.lineWidth = Math.max(2, R * 0.14); cx.beginPath(); cx.arc(0, 0, R * 1.08, 0, TAU); cx.stroke();
  cx.restore();
  drawDisk(R, pal, t, false);
  cx.restore();
}
const PAL_P = { disk: ['255,200,120', '255,145,60', '255,105,45', '225,75,45', '170,50,45'], ring: '255,235,195' };
const PAL_R = { disk: ['200,150,255', '160,105,255', '125,80,235', '95,60,205', '70,40,165'], ring: '225,210,255' };
const PAL_RE = { disk: ['140,255,220', '90,220,200', '60,180,190', '40,140,170', '30,100,140'], ring: '210,255,245' }; // edible rival

function drawObj(o, x, y, R, lean) {
  const can = sprite(o.type, o.v), s = R * can.k;
  if (o.type === 5) {
    cx.save(); cx.globalCompositeOperation = 'lighter';
    const col = hexRgb(PAL.star[o.v]);
    const g = cx.createRadialGradient(x, y, R * 0.6, x, y, R * 3.2);
    g.addColorStop(0, 'rgba(' + col + ',0.55)'); g.addColorStop(0.4, 'rgba(' + col + ',0.12)'); g.addColorStop(1, 'rgba(' + col + ',0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, R * 3.2, 0, TAU); cx.fill(); cx.restore();
  }
  cx.save(); cx.translate(x, y);
  if (lean) { cx.rotate(lean.a); cx.scale(1 + lean.s, 1 - lean.s * 0.45); cx.rotate(-lean.a); }
  cx.rotate(o.type === 4 ? 0 : o.rot);
  if (o.type === 6) cx.globalCompositeOperation = 'lighter';
  cx.drawImage(can, -s, -s, s * 2, s * 2);
  cx.restore();
}

function render() {
  G.sx = G.shake ? rand(-G.shake, G.shake) * D / 900 : 0; G.sy = G.shake ? rand(-G.shake, G.shake) * D / 900 : 0;
  cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1;
  cx.drawImage(bg, 0, 0, W, H);
  // parallax stars
  cx.save(); cx.globalCompositeOperation = 'lighter';
  for (const s of stars) {
    const x = ((s.u * W - G.panX * s.d * 0.25) % W + W) % W, y = ((s.v * H - G.panY * s.d * 0.25) % H + H) % H;
    const a = s.b * (0.7 + 0.3 * Math.sin(G.t * 2 + s.tw));
    cx.fillStyle = 'rgba(220,230,255,' + a + ')'; cx.fillRect(x, y, s.s * s.d * 1.6, s.s * s.d * 1.6);
  }
  cx.restore();

  const Z = cam.zoom, PR = p.r * Z, [px, py] = toS(p.x, p.y);
  const surge = (G.mode === 'play') && (mouse.down || keys.shift);
  // dust
  cx.save(); cx.globalCompositeOperation = 'lighter';
  for (const o of dust) {
    const [x, y] = toS(o.x, o.y), r = Math.max(1.6 * D / 900, o.r * Z * 1.3);
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    const a = 0.6 + 0.35 * Math.sin(G.t * 3 + o.tw);
    cx.fillStyle = 'rgba(' + o.c + ',' + a * 0.22 + ')'; cx.beginPath(); cx.arc(x, y, r * 3, 0, TAU); cx.fill();
    cx.fillStyle = 'rgba(' + o.c + ',' + a + ')'; cx.beginPath(); cx.arc(x, y, r, 0, TAU); cx.fill();
  }
  cx.restore();
  // objects
  const pullR = p.r * (surge ? 9.5 : 5.5);
  for (const o of objs) {
    const [x, y] = toS(o.x, o.y), R = o.r * Z, ext = R * (o.type === 5 ? 3.3 : 2.2);
    if (x < -ext || y < -ext || x > W + ext || y > H + ext) continue;
    const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy);
    let lean = null;
    if (o.r < p.r * 0.98 && d < pullR) lean = { a: Math.atan2(dy, dx), s: Math.pow(1 - d / pullR, 2) * 0.9 };
    else if (o.r >= p.r * 0.98 && G.mode === 'play' && d < o.r + p.r * 6) {
      const a = (1 - (d - o.r) / (p.r * 6)) * (0.35 + 0.25 * Math.sin(G.t * 8));
      cx.strokeStyle = 'rgba(255,70,90,' + clamp(a, 0, 0.7) + ')'; cx.lineWidth = Math.max(1.5, R * 0.05);
      cx.beginPath(); cx.arc(x, y, R * 1.1, 0, TAU); cx.stroke();
    }
    drawObj(o, x, y, R, lean);
  }
  // rivals
  for (const rv of rivals) {
    const [x, y] = toS(rv.x, rv.y);
    const edible = p.r > rv.r * 1.05;
    drawHole(x, y, rv.r * Z, edible ? PAL_RE : PAL_R, G.t * 1.3 + 5, false, 1);
    if (!edible && G.mode === 'play') { cx.strokeStyle = 'rgba(255,70,120,' + (0.35 + 0.25 * Math.sin(G.t * 8)) + ')'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x, y, rv.r * Z * 1.9, 0, TAU); cx.stroke(); }
  }
  // spaghettified objects
  for (const e of eating) {
    const k = e.t / e.T, ease = Math.pow(k, 1.6), spin = k * k * 7;
    const c = Math.cos(spin), s = Math.sin(spin);
    const dx = (e.dx * c - e.dy * s) * (1 - ease), dy = (e.dx * s + e.dy * c) * (1 - ease);
    const [x, y] = toS(p.x + dx, p.y + dy), R = e.r * Z * Math.pow(1 - k, 0.6);
    const a = Math.atan2(-dy, -dx);
    cx.save(); cx.globalAlpha = 1 - k * k;
    drawObj({ type: e.type, v: e.v, rot: e.rot + spin }, x, y, R, { a, s: 0.4 + k * 2.6 });
    cx.restore();
  }
  // particles
  cx.save(); cx.globalCompositeOperation = 'lighter';
  for (const q of parts) {
    const [x, y] = toS(q.x, q.y), a = 1 - q.life / q.max;
    const sz = Math.max(1, q.s * D / 900 * 2.2);
    cx.fillStyle = 'rgba(' + q.col + ',' + a + ')';
    if (q.sp) { const vx = q.vx * Z * 0.025, vy = q.vy * Z * 0.025; cx.strokeStyle = cx.fillStyle; cx.lineWidth = sz; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x - vx, y - vy); cx.stroke(); }
    else cx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
  }
  for (const r of rings) {
    const [x, y] = toS(r.x, r.y), a = 1 - r.t / 0.7;
    cx.strokeStyle = 'rgba(' + r.col + ',' + a * 0.8 + ')'; cx.lineWidth = Math.max(1, 6 * r.w * a * D / 900);
    cx.beginPath(); cx.arc(x, y, r.r * Z, 0, TAU); cx.stroke();
  }
  cx.restore();
  // surge ring
  if (surge) {
    cx.save(); cx.globalCompositeOperation = 'lighter'; const rr = pullR * Z;
    for (let i = 0; i < 36; i++) { const a = i / 36 * TAU - G.t * 1.8; cx.fillStyle = 'rgba(255,190,120,0.45)'; cx.beginPath(); cx.arc(px + Math.cos(a) * rr, py + Math.sin(a) * rr, 2 * D / 900, 0, TAU); cx.fill(); }
    cx.restore();
  }
  // player
  if (G.mode !== 'dead') {
    const blink = p.inv > 0 ? (Math.sin(G.t * 40) > 0 ? 0.45 : 1) : 1;
    drawHole(px, py, PR, PAL_P, G.t, surge, blink);
    if (p.inv > 0) { cx.strokeStyle = 'rgba(255,80,90,' + p.inv * 0.8 + ')'; cx.lineWidth = 3; cx.beginPath(); cx.arc(px, py, PR * 1.6, 0, TAU); cx.stroke(); }
  }
  // combo / float text
  for (const f of floats) {
    const k = f.t / 1.1, pop = k < 0.12 ? k / 0.12 : 1;
    cx.save(); cx.globalAlpha = 1 - Math.pow(k, 3); cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.font = '900 ' + Math.round(26 * f.size * pop * D / 900 + 6) + 'px system-ui, "Segoe UI", sans-serif';
    cx.fillStyle = 'rgba(' + f.col + ',1)'; cx.shadowColor = 'rgba(' + f.col + ',0.9)'; cx.shadowBlur = 14;
    cx.fillText(f.txt, px, py - PR * 2.4 - k * 40 * D / 900); cx.restore();
  }
  cx.drawImage(vign, 0, 0, W, H);
  // evaporation warning
  if (G.mode === 'play' && p.r < floorOf(G.tier) * 0.8) {
    const a = 0.25 + 0.2 * Math.sin(G.t * 9);
    const g = cx.createRadialGradient(W / 2, H / 2, D * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    g.addColorStop(0, 'rgba(120,200,255,0)'); g.addColorStop(1, 'rgba(120,200,255,' + a + ')'); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
  }
  if (G.redFlash > 0) { cx.fillStyle = 'rgba(255,40,60,' + G.redFlash * 0.35 + ')'; cx.fillRect(0, 0, W, H); }
  if (G.flash > 0) { cx.save(); cx.globalCompositeOperation = 'lighter'; cx.fillStyle = 'rgba(' + G.flashCol + ',' + G.flash * 0.5 + ')'; cx.fillRect(0, 0, W, H); cx.restore(); }
  drawUI();
}

function txt(s, x, y, size, col, align = 'center', weight = 800, glow = 0) {
  cx.font = weight + ' ' + Math.round(size) + 'px system-ui, "Segoe UI", Roboto, sans-serif';
  cx.textAlign = align; cx.textBaseline = 'middle';
  if (glow) { cx.shadowColor = col; cx.shadowBlur = glow; }
  cx.fillStyle = col; cx.fillText(s, x, y); cx.shadowBlur = 0;
}
function fmtT(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + (s < 10 ? '0' : '') + s; }

function drawUI() {
  const u = D / 900;
  if (COVER) return drawCoverTitle();
  if (G.mode === 'title') {
    cx.fillStyle = 'rgba(0,0,0,0.25)'; cx.fillRect(0, 0, W, H);
    const y = H * 0.24;
    titleLogo(W / 2, y, 96 * u, 'center');
    txt('You are a very small black hole. The universe is a buffet.', W / 2, y + 78 * u, 22 * u, 'rgba(235,225,255,0.95)', 'center', 600);
    txt('Eat what is smaller  ·  dodge what is bigger  ·  keep eating or you evaporate', W / 2, y + 112 * u, 17 * u, 'rgba(190,200,230,0.85)', 'center', 500);
    const a = 0.55 + 0.45 * Math.sin(G.t * 4);
    txt('CLICK TO START', W / 2, H * 0.78, 30 * u, 'rgba(255,215,160,' + a + ')', 'center', 900, 18);
    txt('Mouse: move   ·   Hold click / Shift: pull harder   ·   Right click / Space: dash   ·   WASD also moves   ·   P pause · M mute', W / 2, H * 0.86, 15 * u, 'rgba(200,205,230,0.75)', 'center', 500);
    if (G.best.peak > R0) txt('Best: ' + fmtSize(G.best.peak) + (G.best.win ? '   ·   Universe eaten in ' + fmtT(G.best.win) : ''), W / 2, H * 0.92, 14 * u, 'rgba(255,200,150,0.7)', 'center', 600);
    txt('(go on, move the mouse: you can already eat the dust)', W / 2, H * 0.72, 14 * u, 'rgba(180,190,220,0.55)', 'center', 500);
    return;
  }
  // HUD
  const pad = 22 * u;
  txt(TIERS[Math.min(G.tier, TIERS.length - 1)].toUpperCase(), pad, pad + 6 * u, 22 * u, '#ffd9a8', 'left', 900, 10);
  txt('Diameter ' + fmtSize(p.r), pad, pad + 34 * u, 16 * u, 'rgba(225,230,255,0.9)', 'left', 600);
  txt('Eaten ' + G.eaten + '   ·   ' + fmtT(G.runT), pad, pad + 58 * u, 14 * u, 'rgba(190,200,230,0.75)', 'left', 500);
  // progress to next tier
  const bw = Math.min(460 * u, W * 0.4), bx = W / 2 - bw / 2, by = pad, bh = 10 * u;
  const prog = clamp(Math.log(p.r / floorOf(G.tier)) / Math.log(TR), 0, 1);
  cx.fillStyle = 'rgba(255,255,255,0.12)'; rr(bx, by, bw, bh, bh / 2); cx.fill();
  const warn = p.r < floorOf(G.tier) * 0.8;
  const gr = cx.createLinearGradient(bx, 0, bx + bw, 0); gr.addColorStop(0, '#ff7a3c'); gr.addColorStop(1, '#ffe0a0');
  cx.fillStyle = gr; if (prog > 0) { rr(bx, by, Math.max(bh, bw * prog), bh, bh / 2); cx.fill(); }
  const nxt = G.tier + 1 < TIERS.length ? 'Next: ' + TIERS[G.tier + 1] : 'Keep eating';
  txt(nxt, W / 2, by + bh + 16 * u, 14 * u, 'rgba(230,230,255,0.8)', 'center', 600);
  if (warn && G.mode === 'play') txt('EVAPORATING — EAT SOMETHING!', W / 2, by + bh + 42 * u, 20 * u, 'rgba(150,215,255,' + (0.6 + 0.4 * Math.sin(G.t * 9)) + ')', 'center', 900, 12);
  // dash cooldown
  const dx = W - pad - 20 * u, dy = pad + 20 * u, dr = 16 * u;
  cx.strokeStyle = 'rgba(255,255,255,0.15)'; cx.lineWidth = 4 * u; cx.beginPath(); cx.arc(dx, dy, dr, 0, TAU); cx.stroke();
  cx.strokeStyle = p.dashCd > 0 ? 'rgba(255,190,120,0.6)' : '#ffd9a8'; cx.beginPath(); cx.arc(dx, dy, dr, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.dashCd / 1.1)); cx.stroke();
  txt('DASH', dx - dr - 8 * u, dy, 12 * u, 'rgba(255,220,180,0.85)', 'right', 800);
  // banner
  if (G.banner) {
    const b = G.banner, k = b.t, a = k < 0.3 ? k / 0.3 : k > 2.4 ? Math.max(0, 1 - (k - 2.4) / 0.8) : 1, sc = 1 + Math.max(0, 0.3 - k) * 0.6;
    cx.save(); cx.globalAlpha = a;
    txt(b.title, W / 2, H * 0.3, 56 * u * sc, '#fff1dc', 'center', 900, 30);
    txt(b.sub, W / 2, H * 0.3 + 46 * u, 20 * u, 'rgba(230,220,255,0.95)', 'center', 600);
    cx.restore();
  }
  if (G.hintT > 0 && G.mode === 'play') {
    cx.save(); cx.globalAlpha = Math.min(1, G.hintT / 1.5);
    txt('Hold click to pull harder (you evaporate faster)   ·   Right click or Space to dash   ·   Red ring = too big, stay away', W / 2, H - 34 * u, 15 * u, 'rgba(220,225,255,0.85)', 'center', 600);
    cx.restore();
  }
  if (G.mode === 'pause') overlay('PAUSED', ['Click or press P to resume', 'R restarts the run'], '#cfe2ff');
  if (G.mode === 'dead' && G.deadT > 0.6) {
    const lines = ['Peak size: ' + fmtSize(G.peakR) + '  (' + TIERS[Math.min(G.tier, TIERS.length - 1)] + ')', 'Ate ' + G.eaten + (G.eaten === 1 ? ' thing' : ' things') + ' in ' + fmtT(G.runT), 'Best ever: ' + fmtSize(Math.max(G.best.peak, G.peakR)), '', 'Click or press R to try again'];
    overlay('YOU EVAPORATED', lines, '#bfe4ff');
  }
  if (G.mode === 'win') overlay('YOU ATE THE UNIVERSE', ['Time: ' + fmtT(G.winT) + (G.best.win ? '   ·   Best: ' + fmtT(G.best.win) : ''), 'Ate ' + G.eaten + ' things', '', 'Click to keep eating (endless)'], '#ffe2b0');
}
function overlay(title, lines, col) {
  const u = D / 900;
  cx.fillStyle = 'rgba(3,2,10,0.55)'; cx.fillRect(0, 0, W, H);
  txt(title, W / 2, H * 0.36, 60 * u, col, 'center', 900, 26);
  lines.forEach((l, i) => txt(l, W / 2, H * 0.36 + (70 + i * 32) * u, 20 * u, i === lines.length - 1 ? 'rgba(255,215,160,0.95)' : 'rgba(225,230,255,0.9)', 'center', 600));
}
function rr(x, y, w, h, r) { cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); }
function titleLogo(x, y, size, align) {
  cx.save();
  txt('SPAGHETTIFY', x + 3, y + 2, size, 'rgba(120,60,255,0.6)', align, 900, 0);
  txt('SPAGHETTIFY', x - 3, y - 1, size, 'rgba(255,90,60,0.6)', align, 900, 0);
  const g = cx.createLinearGradient(0, y - size / 2, 0, y + size / 2); g.addColorStop(0, '#fff6e6'); g.addColorStop(1, '#ffb070');
  cx.font = '900 ' + Math.round(size) + 'px system-ui, "Segoe UI", Roboto, sans-serif'; cx.textAlign = align; cx.textBaseline = 'middle';
  cx.shadowColor = 'rgba(255,150,80,0.8)'; cx.shadowBlur = 30; cx.fillStyle = g; cx.fillText('SPAGHETTIFY', x, y);
  cx.restore();
}
function drawCoverTitle() {
  const u = D / 630;
  titleLogo(W * 0.06, H * 0.42, 92 * u, 'left');
  txt('A tiny black hole eats the universe.', W * 0.06, H * 0.42 + 72 * u, 26 * u, 'rgba(240,230,255,0.95)', 'left', 700);
}

// ---------------------------------------------------------------- cover scene
function coverScene() {
  resetWorld(); objs = []; dust = []; G.mode = 'cover';
  G.tier = 4; setMass(Math.pow(floorOf(4) * 1.45, 2)); cam.zoom = targetZoom(p.r) * 1.1;
  cam.ox = W * 0.2; cam.oy = H * 0.02;
  const r = p.r, add = (dx, dy, f, type, v, rot = 0) => { const o = { x: dx * r, y: dy * r, vx: 0, vy: 0, r: r * f, type, v, rot, vr: 0 }; objs.push(o); return o; };
  add(-4.2, -2.4, 1.9, 5, 2); add(3.4, -2.0, 0.9, 4, 0); add(4.4, 2.3, 0.55, 4, 1); add(-2.6, 2.6, 0.45, 3, 0);
  add(1.6, 2.9, 0.3, 3, 3); add(-1.4, -3.0, 0.32, 2, 1); add(2.4, -3.4, 0.22, 3, 2); add(-5.8, 1.1, 0.6, 4, 3); add(5.6, -0.4, 0.25, 2, 0);
  for (let i = 0; i < 160; i++) { const a = rand(TAU), d = rand(1.6, 7) * r; dust.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, vx: 0, vy: 0, r: r * rand(0.03, 0.08), c: pick(DUSTC), tw: rand(TAU) }); }
  rivals.push({ x: -3.6 * r, y: 1.2 * r, vx: 0, vy: 0, r: r * 0.5, m: r * r * 0.25, wa: 0, age: 0 });
  eating.push({ type: 3, v: 0, r: r * 0.42, dx: 1.5 * r, dy: -0.4 * r, t: 0.2, T: 0.6, rot: 0 });
  eating.push({ type: 2, v: 2, r: r * 0.3, dx: -1.2 * r, dy: 0.9 * r, t: 0.33, T: 0.55, rot: 1 });
  for (let i = 0; i < 260; i++) { const a = rand(TAU), d = rand(1.2, 3.2) * r, sp = r * rand(1, 3); parts.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, vx: -Math.sin(a) * sp, vy: Math.cos(a) * sp, life: 0, max: 99, col: pick(['255,200,140', '255,230,190', '180,220,255']), sp: true, s: rand(0.6, 1.6) }); }
  G.t = 1.7;
}

// ---------------------------------------------------------------- loop
let last = 0;
function frame(now) {
  const t = now / 1000; let dt = last ? Math.min(0.05, t - last) : 1 / 60; last = t;
  if (G.mode === 'cover') { render(); requestAnimationFrame(frame); return; }
  if (G.slow > 0) { G.slow -= dt; dt *= 0.3; }
  if (G.mode !== 'pause') update(dt); else G.t += dt * 0.2;
  render();
  requestAnimationFrame(frame);
}
resize();
resetWorld();
if (COVER) coverScene();
window.__spag = { G, p, cam, get objs() { return objs; }, get rivals() { return rivals; }, get dust() { return dust; }, mouse, keys, startRun, dash, togglePause, update, render, tierUp, setMass, floorOf };
requestAnimationFrame(frame);
})();

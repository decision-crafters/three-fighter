// Shared helpers: headless browser session, move JSON validation/sampling, pixel processing.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { serve } from './serve.mjs';

export const SKILL_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const DEFORM_BONES = ['root', 'hips', 'spine', 'chest', 'head',
  'upperarm.l', 'lowerarm.l', 'wrist.l', 'hand.l', 'upperarm.r', 'lowerarm.r', 'wrist.r', 'hand.r',
  'upperleg.l', 'lowerleg.l', 'foot.l', 'toes.l', 'upperleg.r', 'lowerleg.r', 'foot.r', 'toes.r'];
// ---------- character config ----------
// A character JSON describes the rig, look and accessories (see reference/character.md).
export function loadCharacter(file) {
  if (!file) return null;
  const p = path.resolve(String(file));
  const cfg = JSON.parse(fs.readFileSync(p, 'utf8'));
  cfg.__file = p;
  cfg.__dir = path.dirname(p);
  return cfg;
}
export function characterModel(cfg, override) {
  if (override) return String(override);
  if (cfg?.model) return path.isAbsolute(cfg.model) ? cfg.model : path.relative(SKILL_DIR, path.resolve(cfg.__dir, cfg.model));
  return 'assets/Traveler.glb';
}
export function chainBones(cfg) {
  return (cfg?.chains ?? []).flatMap((c) => (c.bones ?? []).map((b) => b.name));
}

export const normBone = (n) => String(n).replace(/\./g, '').toLowerCase();
const KNOWN = new Set(DEFORM_BONES.map(normBone));
const knownBone = (b, extra = []) => KNOWN.has(normBone(b)) || extra.some((e) => normBone(e) === normBone(b));

export function chromePath() {
  for (const p of [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean)) if (fs.existsSync(p)) return p;
  throw new Error('No Chrome/Chromium found. Set CHROME_PATH.');
}

export async function openSession(model = 'assets/Traveler.glb', opts = {}) {
  const s = await serve();
  const browser = await chromium.launch({ executablePath: chromePath(), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text().slice(0, 300)); });
  const q = new URLSearchParams();
  if (opts.character) q.set('character', '/' + path.relative(SKILL_DIR, path.resolve(opts.character)).split(path.sep).join('/'));
  if (opts.shading) q.set('shading', opts.shading);
  if (opts.height) q.set('height', String(opts.height));
  await page.goto(`http://127.0.0.1:${s.address().port}/scripts/page.html${q.toString() ? '?' + q : ''}`);
  await page.waitForFunction('window.ready');
  const info = await page.evaluate((u) => window.loadModel(u), '/' + model);
  const cfg = await page.evaluate(() => window.CFG);
  return { page, cfg, info, errors, model, close: async () => { await browser.close(); s.close(); } };
}

// ---------- move JSON ----------
// {
//   "name": "uppercut", "group": 220, "loop": false, "interp": "step" | "linear",
//   "keys": [ { "tick": 0, "phase": "start", "bones": { "upperarm.r": [rx,ry,rz] | {"rot":[..], "move":[..]} }, "hips_move": [dx,dy,dz] } ],
//   "active": [startTick, endTick],          // ticks (inclusive) where Clsn1 is on; omit for non-attacks
//   "hit_bones": ["handslot.r"],             // bones whose projected position defines Clsn1 (default handslot.r)
//   "ticks": 16                              // optional total length; default last key tick + 1 (or + hold)
// }
export function validateMove(mv, file = '', extraBones = []) {
  const errs = [], warns = [];
  const E = (m) => errs.push(`${file}${file ? ': ' : ''}${m}`);
  if (!mv || typeof mv !== 'object') { E('move must be a JSON object'); return { errs, warns }; }
  if (!Number.isInteger(mv.group) || mv.group < 0) E('"group" must be a non-negative integer (sprite group / action number, e.g. 0 idle, 200 punch)');
  if (!Array.isArray(mv.keys) || mv.keys.length === 0) { E('"keys" must be a non-empty array'); return { errs, warns }; }
  if (mv.interp && !['step', 'linear'].includes(mv.interp)) E('"interp" must be "step" or "linear"');
  let prev = -1;
  mv.keys.forEach((k, i) => {
    if (!Number.isInteger(k.tick) || k.tick < 0) E(`keys[${i}].tick must be a non-negative integer`);
    else if (k.tick <= prev) E(`keys[${i}].tick ${k.tick} is not after the previous key tick ${prev} (keys must be sorted, unique ticks)`);
    prev = k.tick;
    if (i === 0 && k.tick !== 0) E('the first key must be at tick 0');
    const bones = k.bones ?? {};
    if (typeof bones !== 'object' || Array.isArray(bones)) E(`keys[${i}].bones must be an object`);
    for (const [bn, v] of Object.entries(bones)) {
      if (!knownBone(bn, extraBones)) E(`keys[${i}]: unknown or non-deforming bone "${bn}". Use: ${[...DEFORM_BONES, ...extraBones].join(', ')}`);
      const rot = Array.isArray(v) ? v : v?.rot;
      if (rot !== undefined && !(Array.isArray(rot) && rot.length === 3 && rot.every((x) => typeof x === 'number' && isFinite(x)))) E(`keys[${i}].bones["${bn}"] rotation must be [rx, ry, rz] numbers`);
      if (Array.isArray(rot) && rot.some((x) => Math.abs(x) > 180)) warns.push(`${file}: keys[${i}] ${bn} angle beyond +-180`);
      if (!Array.isArray(v) && v?.move && !(Array.isArray(v.move) && v.move.length === 3)) E(`keys[${i}].bones["${bn}"].move must be [dx,dy,dz]`);
    }
    if (k.hips_move && !(Array.isArray(k.hips_move) && k.hips_move.length === 3 && k.hips_move.every((x) => typeof x === 'number'))) E(`keys[${i}].hips_move must be [dx,dy,dz]`);
  });
  if (mv.active !== undefined) {
    if (!(Array.isArray(mv.active) && mv.active.length === 2 && mv.active.every(Number.isInteger) && mv.active[0] <= mv.active[1])) E('"active" must be [startTick, endTick] integers');
  }
  if (mv.delay !== undefined) {
    if (typeof mv.delay !== 'object' || Array.isArray(mv.delay)) E('"delay" must be an object { bone: ticks }');
    else for (const [b, d] of Object.entries(mv.delay)) { if (!knownBone(b, extraBones)) E(`delay: unknown bone "${b}"`); if (typeof d !== 'number' || d < 0 || d > 8) E(`delay["${b}"] must be a number of ticks between 0 and 8`); }
  }
  if (mv.intent !== undefined && typeof mv.intent !== 'string') E('"intent" must be a one-line string');
  if (mv.projectile !== undefined) {
    const shot = mv.projectile;
    if (mv.active || mv.launch || mv.loop) E('projectiles require a grounded non-looping move without melee active ticks');
    if (!Number.isInteger(shot?.tick) || shot.tick < 0 || shot.tick >= moveLength(mv)) E('projectile.tick must be inside the move');
    if (!Number.isFinite(shot?.speed) || shot.speed <= 0) E('projectile.speed must be positive');
    if (!Number.isInteger(shot?.damage) || shot.damage <= 0) E('projectile.damage must be a positive integer');
  }
  if (mv.launch !== undefined) {
    const L = mv.launch;
    if (typeof L !== 'object' || Array.isArray(L)) E('"launch" must be an object { tick, x, y, gravity }');
    else {
      if (L.tick !== undefined && (!Number.isInteger(L.tick) || L.tick < 0)) E('launch.tick must be a non-negative integer');
      for (const k of ['x', 'y', 'gravity']) if (L[k] !== undefined && (typeof L[k] !== 'number' || !isFinite(L[k]))) E('launch.' + k + ' must be a number');
      if (L.y !== undefined && L.y >= 0) warns.push(file + ': launch.y is ' + L.y + '; upward launches are NEGATIVE in Ikemen (e.g. -9.6)');
    }
  }
  if (mv.action !== undefined && !(Number.isInteger(mv.action) || (Array.isArray(mv.action) && mv.action.every(Number.isInteger)))) E('"action" must be an integer or an array of integers');
  mv.keys.forEach((k, i) => { if (k.fx !== undefined && k.fx !== null && typeof k.fx !== 'string') E('keys[' + i + '].fx must be the name of an effect in the character config'); });
  for (const hb of mv.hit_bones ?? []) if (!knownBone(hb, extraBones) && !/^handslot[lr]$/.test(normBone(hb))) E(`hit_bones: unknown bone "${hb}"`);
  return { errs, warns };
}

export function moveLength(mv) {
  const last = mv.keys[mv.keys.length - 1];
  return mv.ticks ?? (last.tick + (last.hold ?? 1));
}

function keyPose(k) {
  const pose = {};
  for (const [bn, v] of Object.entries(k.bones ?? {})) {
    const n = normBone(bn);
    pose[n] = Array.isArray(v) ? { rot: v } : { rot: v.rot, move: v.move };
  }
  if (k.hips_move) pose.hips = { ...(pose.hips ?? {}), move: k.hips_move };
  if (k.fx) pose._fx = k.fx;
  return pose;
}

const lerp = (a, b, t) => a + (b - a) * t;
function lerpPose(A, B, t) {
  const out = {};
  for (const n of new Set([...Object.keys(A), ...Object.keys(B)])) {
    if (n === '_fx') continue;
    const a = A[n] ?? {}, b = B[n] ?? {};
    const ar = a.rot ?? [0, 0, 0], br = b.rot ?? [0, 0, 0];
    out[n] = { rot: [0, 1, 2].map((i) => lerp(ar[i] ?? 0, br[i] ?? 0, t)) };
    if (a.move || b.move) { const am = a.move ?? [0, 0, 0], bm = b.move ?? [0, 0, 0]; out[n].move = [0, 1, 2].map((i) => lerp(am[i], bm[i], t)); }
  }
  if (A._fx) out._fx = A._fx;
  return out;
}

// Pose of the move at a (possibly fractional) tick, ignoring delays.
function poseAt(mv, t) {
  const n = moveLength(mv), keys = mv.keys;
  const interp = mv.interp ?? 'step';
  if (mv.loop) { t = ((t % n) + n) % n; } else { t = Math.max(0, Math.min(t, keys[keys.length - 1].tick)); }
  let i = 0; while (i + 1 < keys.length && keys[i + 1].tick <= t) i++;
  const k = keys[i];
  let pose = keyPose(k);
  if (interp === 'linear') {
    const next = keys[i + 1] ?? (mv.loop ? { ...keys[0], tick: n } : null);
    if (next && next.tick > k.tick) pose = lerpPose(pose, keyPose(next), (t - k.tick) / (next.tick - k.tick));
  }
  return { pose, keyIndex: i, isKey: k.tick === t, phase: k.phase ?? '' };
}

// Sample every tick. step (default): each key holds until the next key (snappy arcade drawings).
// linear: interpolate between keys. Looping moves hold/interpolate from the last key back to key 0.
// "delay": { "lowerarm.r": 2 } makes that bone read the motion from 2 ticks earlier (overlap / follow-through).
// A delayed bone uses linear interpolation of its own track so the lag is visible even with stepped keys.
export function sampleMove(mv) {
  const n = moveLength(mv), out = [];
  const delays = {};
  for (const [b, d] of Object.entries(mv.delay ?? {})) delays[normBone(b)] = d;
  for (let t = 0; t < n; t++) {
    const base = poseAt(mv, t);
    const pose = { ...base.pose };
    for (const [b, d] of Object.entries(delays)) {
      if (!d) continue;
      const lag = poseAt({ ...mv, interp: 'linear' }, t - d).pose;
      if (lag[b]) pose[b] = lag[b]; else delete pose[b];
    }
    out.push({ tick: t, keyIndex: base.keyIndex, isKey: base.isKey, phase: base.phase, pose });
  }
  return out;
}

// ---------- pixels ----------
// rgba (w*h*4, straight alpha) -> downscale SSx by majority vote on coverage, keep colour of the centre sample if opaque.
export function downscale(rgba, w, h, f) {
  const W = Math.floor(w / f), H = Math.floor(h / f), out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let cov = 0, best = -1, dark = 0;
    const cx = x * f + (f >> 1), cy = y * f + (f >> 1);
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) {
      const i = ((y * f + dy) * w + x * f + dx) * 4;
      if (rgba[i + 3] >= 128) { cov++; if (rgba[i] + rgba[i + 1] + rgba[i + 2] < 60) dark++; }
    }
    const o = (y * W + x) * 4;
    if (cov * 2 < f * f) continue; // transparent
    // pick source colour: centre if covered, else first covered sample; keep outlines solid if outline covers >= 1/3
    let si = (cy * w + cx) * 4;
    if (rgba[si + 3] < 128) { outer: for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) { const i = ((y * f + dy) * w + x * f + dx) * 4; if (rgba[i + 3] >= 128) { si = i; break outer; } } }
    if (dark * 3 >= f * f) { out[o] = 11; out[o + 1] = 7; out[o + 2] = 16; } else { out[o] = rgba[si]; out[o + 1] = rgba[si + 1]; out[o + 2] = rgba[si + 2]; }
    out[o + 3] = 255;
  }
  return { data: out, w: W, h: H };
}

// Build a shared palette (<=255 colours + transparent) for all frames. 90s-style: median cut over opaque pixels.
export function buildPalette(frames, maxColors = 63) {
  const px = [];
  for (const f of frames) for (let i = 0; i < f.data.length; i += 4) if (f.data[i + 3]) px.push([f.data[i], f.data[i + 1], f.data[i + 2]]);
  const uniq = new Map();
  for (const p of px) { const k = (p[0] << 16) | (p[1] << 8) | p[2]; uniq.set(k, (uniq.get(k) ?? 0) + 1); }
  if (uniq.size <= maxColors) return [[0, 0, 0], ...[...uniq.keys()].sort((a, b) => a - b).map((k) => [k >> 16, (k >> 8) & 255, k & 255])];
  let boxes = [px];
  while (boxes.length < maxColors) {
    let bi = -1, bscore = -1, bch = 0;
    boxes.forEach((b, i) => { if (b.length < 2) return; for (let c = 0; c < 3; c++) { let mn = 255, mx = 0; for (const p of b) { if (p[c] < mn) mn = p[c]; if (p[c] > mx) mx = p[c]; } const s = (mx - mn) * Math.log2(b.length + 1); if (s > bscore) { bscore = s; bi = i; bch = c; } } });
    if (bi < 0) break;
    const b = boxes[bi].slice().sort((p, q) => p[bch] - q[bch]); const mid = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  const pal = boxes.filter((b) => b.length).map((b) => [0, 1, 2].map((c) => Math.round(b.reduce((s, p) => s + p[c], 0) / b.length)));
  // force the outline colour into the palette
  pal[0] = [11, 7, 16];
  return [[0, 0, 0], ...pal];
}

export function quantize(frame, pal) {
  const { data, w, h } = frame; const idx = new Uint8Array(w * h); const cache = new Map();
  for (let i = 0; i < w * h; i++) {
    if (!data[i * 4 + 3]) continue;
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], key = (r << 16) | (g << 8) | b;
    let best = cache.get(key);
    if (best === undefined) { best = 1; let bd = Infinity; for (let k = 1; k < pal.length; k++) { const d = (r - pal[k][0]) ** 2 + (g - pal[k][1]) ** 2 + (b - pal[k][2]) ** 2; if (d < bd) { bd = d; best = k; } } cache.set(key, best); }
    idx[i] = best;
  }
  return idx;
}

export function cropIdx(idx, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (idx[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { x0: 0, y0: 0, w: 1, h: 1, idx: new Uint8Array(1) };
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, o = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) o.set(idx.subarray((y + y0) * w + x0, (y + y0) * w + x0 + cw), y * cw);
  return { x0, y0, w: cw, h: ch, idx: o };
}

export function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) { const s = argv[i]; if (s.startsWith('--')) { const k = s.slice(2); const v = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true; a[k] = v; } else a._.push(s); }
  return a;
}

// ---------- pixel-art post-process ("arcade") ----------
// 1) downsample the supersampled render to a coarse grid (default 160x120 = half of 320x240)
// 2) hard alpha threshold (no anti-aliased halo)
// 3) map colours to a limited palette (a fixed palette, or one built from the frames)
// 4) optional 1 px ink outline on the coarse grid
// 5) nearest-neighbour upscale back to 320x240, so every "pixel" is a clean block
export const ARCADE_DEFAULTS = { grid: 2, alpha: 0.5, outline: true, ink: [12, 8, 20], palette: null, colors: 24 };

function nearestColor(r, g, b, pal) {
  let best = pal[0], bd = Infinity;
  for (const p of pal) {
    const dr = r - p[0], dg = g - p[1], db = b - p[2];
    const d = dr * dr * 0.30 + dg * dg * 0.59 + db * db * 0.11;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export function toGrid(rgba, w, h, outW, outH, opt) {
  const gw = Math.floor(outW / opt.grid), gh = Math.floor(outH / opt.grid);
  const grid = new Uint8Array(gw * gh * 4);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const x0 = Math.floor(x * w / gw), x1 = Math.floor((x + 1) * w / gw), y0 = Math.floor(y * h / gh), y1 = Math.floor((y + 1) * h / gh);
    let cov = 0, n = 0, dark = 0, rs = 0, gs = 0, bs = 0, lit = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const i = (yy * w + xx) * 4; n++;
      if (rgba[i + 3] >= 128) { cov++; if (rgba[i] + rgba[i + 1] + rgba[i + 2] < 58) dark++; else { rs += rgba[i]; gs += rgba[i + 1]; bs += rgba[i + 2]; lit++; } }
    }
    const o = (y * gw + x) * 4;
    if (!n || cov < opt.alpha * n) continue;
    if (dark * 2 >= cov || lit === 0) { grid[o] = opt.ink[0]; grid[o + 1] = opt.ink[1]; grid[o + 2] = opt.ink[2]; }
    else if (opt.palette) { const c = nearestColor(Math.round(rs / lit), Math.round(gs / lit), Math.round(bs / lit), opt.palette); grid[o] = c[0]; grid[o + 1] = c[1]; grid[o + 2] = c[2]; }
    else { grid[o] = Math.round(rs / lit); grid[o + 1] = Math.round(gs / lit); grid[o + 2] = Math.round(bs / lit); }
    grid[o + 3] = 255;
  }
  return { data: grid, w: gw, h: gh };
}

export function inkOutline(img, ink) {
  const { data, w, h } = img, out = new Uint8Array(data);
  const isInk = (o) => data[o] === ink[0] && data[o + 1] === ink[1] && data[o + 2] === ink[2];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    if (data[o + 3]) continue;
    const nb = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && data[(yy * w + xx) * 4 + 3] > 0 && !isInk((yy * w + xx) * 4);
    if (nb(x - 1, y) || nb(x + 1, y) || nb(x, y - 1) || nb(x, y + 1)) { out[o] = ink[0]; out[o + 1] = ink[1]; out[o + 2] = ink[2]; out[o + 3] = 255; }
  }
  return { data: out, w, h };
}

export function upscaleNearest(img, f) {
  const W = img.w * f, H = img.h * f, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const si = (Math.floor(y / f) * img.w + Math.floor(x / f)) * 4, di = (y * W + x) * 4;
    out[di] = img.data[si]; out[di + 1] = img.data[si + 1]; out[di + 2] = img.data[si + 2]; out[di + 3] = img.data[si + 3];
  }
  return { data: out, w: W, h: H };
}

export function gridPalette(grids, maxColors, ink) {
  const px = [];
  for (const g of grids) for (let i = 0; i < g.data.length; i += 4) if (g.data[i + 3]) px.push([g.data[i], g.data[i + 1], g.data[i + 2]]);
  const uniq = new Set(px.map((p) => (p[0] << 16) | (p[1] << 8) | p[2]));
  let pal;
  if (uniq.size <= maxColors) pal = [...uniq].map((k) => [k >> 16, (k >> 8) & 255, k & 255]);
  else {
    let boxes = [px];
    while (boxes.length < maxColors) {
      let bi = -1, bs = -1, bc = 0;
      boxes.forEach((b, i) => { if (b.length < 2) return; for (let c = 0; c < 3; c++) { let mn = 255, mx = 0; for (const p of b) { if (p[c] < mn) mn = p[c]; if (p[c] > mx) mx = p[c]; } const sc = (mx - mn) * Math.log2(b.length + 1); if (sc > bs) { bs = sc; bi = i; bc = c; } } });
      if (bi < 0) break;
      const b = boxes[bi].slice().sort((p, q) => p[bc] - q[bc]); const mid = b.length >> 1;
      boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
    }
    pal = boxes.filter((b) => b.length).map((b) => [0, 1, 2].map((c) => Math.round(b.reduce((s, p) => s + p[c], 0) / b.length)));
  }
  return pal.filter((p) => !(p[0] === ink[0] && p[1] === ink[1] && p[2] === ink[2])).concat([ink]);
}

export function parseHex(c) { if (Array.isArray(c)) return c; const h = String(c).replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }

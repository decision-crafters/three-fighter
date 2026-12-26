#!/usr/bin/env node
// Render move JSON files to transparent fighter frames, a labelled contact sheet, per-frame bone projections and computed hit/hurt boxes.
// Usage: node scripts/render.mjs --moves "moves/*.json" --out out [--shading anime|cel|toon] [--palette 63]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { STYLE_PRESETS } from './styles/presets.js';
import { encodeIndexedPng } from '../vendor/fightforge/png.ts';
import { openSession, validateMove, sampleMove, moveLength, downscale, buildPalette, quantize, cropIdx, parseArgs, normBone, SKILL_DIR,
  loadCharacter, characterModel, chainBones, ARCADE_DEFAULTS, toGrid, inkOutline, upscaleNearest, gridPalette, parseHex } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.moves) {
  console.log('Usage: node scripts/render.mjs --moves "moves/*.json" --out out [--palette 63] [--shading anime|cel|toon]\n  --moves   glob or comma list of move JSON files\n  --out     output directory (default: out)\n  --palette max colours for the shared palette (default 63; 0 = keep full colour, writes RGBA... always indexed)\n  --shading override character lighting (anime, cel or toon)');
  process.exit(args.help ? 0 : 1);
}
const outDir = path.resolve(String(args.out ?? 'out'));
const character = loadCharacter(args.character);
if (character?.style != null && !Object.hasOwn(STYLE_PRESETS, character.style)) {
  throw new Error('Unknown character style: ' + character.style);
}
const extraBones = chainBones(character);
const scale = character?.ikemen?.scale ?? 1;
if (!Number.isFinite(scale) || scale <= 0) throw new Error('ikemen.scale must be a positive number');
const model = characterModel(character, args.model);
// pixel-art post-process: --pixel arcade|off overrides the character's "pixel" block
const pixelCfg = { ...(character?.pixel ?? {}) };
if (args.pixel) pixelCfg.mode = String(args.pixel);
const arcade = pixelCfg.mode === 'arcade';
const popts = { ...ARCADE_DEFAULTS, ...pixelCfg, ink: parseHex(pixelCfg.ink ?? ARCADE_DEFAULTS.ink), palette: pixelCfg.palette ? pixelCfg.palette.map(parseHex) : null };
const portrait = character?.ikemen?.portrait;
if (portrait && (!Array.isArray(portrait) || portrait.length !== 3 ||
    !portrait.every(Number.isFinite) || portrait[2] <= 0)) {
  throw new Error('ikemen.portrait must be [offsetX, offsetY, positive crop size]');
}
for (const key of ['torsoHalfWidth', 'headHeight']) {
  const value = character?.hurtbox?.[key];
  if (value !== undefined && (!Number.isFinite(value) || value <= 0)) {
    throw new Error('hurtbox.' + key + ' must be a positive number');
  }
}
const maxColors = args.palette !== undefined ? Number(args.palette) : 63;

function expandGlob(spec) {
  const files = [];
  for (const part of String(spec).split(',').map((s) => s.trim()).filter(Boolean)) {
    if (part.includes('*')) {
      const dir = path.dirname(part), pat = path.basename(part);
      const re = new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).sort()) if (re.test(f)) files.push(path.join(dir, f));
    } else files.push(part);
  }
  return files;
}

const files = expandGlob(args.moves);
if (!files.length) { console.error(`No move files matched: ${args.moves}`); process.exit(1); }
const moves = [];
let bad = false;
for (const f of files) {
  let mv;
  try { mv = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.error(`${f}: invalid JSON: ${e.message}`); bad = true; continue; }
  const { errs, warns } = validateMove(mv, f, extraBones);
  for (const w of warns) console.warn('warning: ' + w);
  if (errs.length) { bad = true; for (const e of errs) console.error('error: ' + e); continue; }
  moves.push({ file: f, mv });
}
if (bad) process.exit(1);
const groups = new Map();
for (const m of moves) { if (groups.has(m.mv.group)) { console.error(`error: group ${m.mv.group} used by both ${groups.get(m.mv.group)} and ${m.file}`); process.exit(1); } groups.set(m.mv.group, m.file); }

fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });

const t0 = performance.now();
const ses = await openSession(model, { character: character?.__file, shading: args.shading ? String(args.shading) : undefined, height: args.height });
if (ses.info.character?.warnings?.length) for (const w of ses.info.character.warnings) console.warn('character warning: ' + w);
const cfg = ses.cfg;
const AX = cfg.axisX, AY = cfg.groundY;

// ---- render all ticks ----
const rendered = []; // { move, tick, rgba(320x240), bones, bounds }
let frameCount = 0, renderMs = 0;
async function renderPose(pose) {
  const t = performance.now();
  const r = await ses.page.evaluate((pose) => { window.applyPose(pose); const px = window.renderRGBA(); return { px, bones: window.posedBones(), bounds: window.meshBounds() }; }, pose);
  renderMs += performance.now() - t; frameCount++;
  const ss = { data: new Uint8Array(Buffer.from(r.px.b64, 'base64')), w: r.px.w, h: r.px.h };
  const small = arcade ? toGrid(ss.data, ss.w, ss.h, cfg.W, cfg.H, popts) : downscale(ss.data, ss.w, ss.h, cfg.SS);
  return { img: small, ss, bones: r.bones, bounds: r.bounds, hash: crypto.createHash('sha256').update(small.data).digest('hex') };
}

const report = { renderer: 'three.js headless (Chrome + SwiftShader)', frame: [cfg.W, cfg.H], axis: [AX, AY], targetHeight: cfg.targetHeight, moves: [], checks: {} };
for (const { file, mv } of moves) {
  const samples = sampleMove(mv);
  const frames = [];
  for (const s of samples) frames.push({ ...s, ...(await renderPose(s.pose)) });
  // determinism: render tick 0 twice
  const again = await renderPose(samples[0].pose);
  let deterministic = again.hash === frames[0].hash;
  // loop seam: pose at tick n equals tick 0 for looping moves
  let loopSeam = null;
  if (mv.loop) {
    const last = frames[frames.length - 1];
    // compare last tick to first tick by pixels difference ratio
    let diff = 0, tot = 0;
    for (let i = 0; i < last.img.data.length; i += 4) { const a = last.img.data[i + 3] > 0, b = frames[0].img.data[i + 3] > 0; if (a || b) { tot++; if (a !== b || Math.abs(last.img.data[i] - frames[0].img.data[i]) > 24) diff++; } }
    loopSeam = { lastTickVsFirstTickPixelDiff: tot ? +(diff / tot).toFixed(3) : 0 };
  }
  rendered.push({ file, mv, frames, deterministic, loopSeam, again });
}

// ---- palette + indexed frames ----
const all = rendered.flatMap((r) => r.frames.map((f) => f.img));
let pal;
if (arcade) {
  if (!popts.palette) popts.palette = gridPalette(all, popts.colors, popts.ink);
  // map every coarse pixel to the palette, add the ink outline, then upscale to the 320x240 frame
  for (const r of rendered) for (const f of [...r.frames, r.again]) {
    const g = f.img, d = g.data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) {
      let best = popts.palette[0], bd = Infinity;
      for (const c of popts.palette) { const dd = (d[i] - c[0]) ** 2 * 0.3 + (d[i + 1] - c[1]) ** 2 * 0.59 + (d[i + 2] - c[2]) ** 2 * 0.11; if (dd < bd) { bd = dd; best = c; } }
      d[i] = best[0]; d[i + 1] = best[1]; d[i + 2] = best[2];
    }
    const o = popts.outline ? inkOutline(g, popts.ink) : g;
    f.img = upscaleNearest(o, popts.grid);
    f.hash = crypto.createHash('sha256').update(f.img.data).digest('hex');
  }
  pal = [[0, 0, 0], ...popts.palette.filter((c, i, a) => a.findIndex((q) => q[0] === c[0] && q[1] === c[1] && q[2] === c[2]) === i)];
} else pal = buildPalette(all, maxColors > 0 ? maxColors : 255);
if (arcade) for (const r of rendered) r.deterministic = r.again.hash === r.frames[0].hash;
// loop seam: compare the jump from the last tick back to tick 0 with the normal tick-to-tick change.
// A seam step much bigger than the neighbouring steps is the "pop" you see when a walk loop restarts.
function frameDiff(a, b) {
  let diff = 0, tot = 0;
  for (let i = 0; i < a.data.length; i += 4) { const x = a.data[i + 3] > 0, y = b.data[i + 3] > 0; if (x || y) { tot++; if (x !== y || Math.abs(a.data[i] - b.data[i]) > 24) diff++; } }
  return tot ? diff / tot : 0;
}
for (const r of rendered) {
  if (!r.mv.loop || r.frames.length < 3) continue;
  const fr = r.frames;
  const seam = frameDiff(fr[fr.length - 1].img, fr[0].img);
  const steps = [];
  for (let i = 1; i < fr.length; i++) steps.push(frameDiff(fr[i - 1].img, fr[i].img));
  const sorted = steps.slice().sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 0;
  r.loopSeam = { lastTickVsFirstTickPixelDiff: +seam.toFixed(3), medianStepDiff: +median.toFixed(3), seamToStepRatio: median > 0 ? +(seam / median).toFixed(2) : (seam > 0 ? 99 : 0) };
}
const manifest = { ikemen: { scale }, axis: [AX, AY], frame: [cfg.W, cfg.H], palette: pal, character: character ? { style: character.style, name: character.name ?? null, file: path.relative(process.cwd(), character.__file), model, chains: ses.info.character?.chains ?? [] } : { model }, pixel: arcade ? { mode: 'arcade', grid: popts.grid, outline: !!popts.outline } : { mode: 'off' }, moves: [] };

function fistHead(mv, f) {
  if (!mv.active) return false;
  const hb = (mv.hit_bones ?? ['handslot.r']).map((n) => f.bones[normBone(n)]?.screen ?? f.bones[normBone(n).replace(/^handslot/, 'hand')]?.screen).filter(Boolean);
  const head = f.bones.head?.screen; if (!head || !hb.length) return false;
  // head bone is at the neck/base of the skull; the helmet extends ~45px above and ~30px around it
  if (f.tick < mv.active[0] || f.tick > mv.active[1]) return false;
  return hb.some((p) => Math.abs(p[0] - head[0]) < 14 && p[1] < head[1] - 4 && p[1] > head[1] - 60);
}
const rel = (sx, sy) => [Math.round(sx - AX), Math.round(sy - AY)];
function boxesFor(mv, f) {
  const B = f.bones;
  const P = (n) => B[normBone(n)]?.screen ?? B[normBone(n).replace(/^handslot/, 'hand')]?.screen;
  // hurtboxes (Clsn2) from projected bones: head/torso box and legs box
  const head = P('head'), chest = P('chest'), hips = P('hips');
  const feet = [P('toes.l'), P('toes.r'), P('foot.l'), P('foot.r')].filter(Boolean);
  const [bx0, by0, bx1, by1] = f.bounds; // silhouette bounds in screen px
  const headTop = character?.hurtbox?.headHeight != null ? head[1] - character.hurtbox.headHeight : by0;
  const hipY = hips[1];
  const xs = [head[0], chest[0], hips[0]];
  const torsoHalf = character?.hurtbox?.torsoHalfWidth ?? Math.max(14, (bx1 - bx0) * 0.28);
  const upper = [Math.round(Math.min(...xs) - torsoHalf - AX), Math.round(headTop - AY), Math.round(Math.max(...xs) + torsoHalf - AX), Math.round(hipY + 6 - AY)];
  const legXs = [hips[0], ...feet.map((p) => p[0])];
  const lower = [Math.round(Math.min(...legXs) - 16 - AX), Math.round(hipY + 6 - AY), Math.round(Math.max(...legXs) + 16 - AX), Math.round(Math.min(AY, by1 + 1) - AY)];
  const c2 = [upper, lower];
  let c1 = [];
  if (mv.active && f.tick >= mv.active[0] && f.tick <= mv.active[1]) {
    const hb = (mv.hit_bones ?? ['handslot.r']).map((n) => P(n)).filter(Boolean);
    if (hb.length) {
      const pad = mv.hit_radius ?? 9;
      const x0 = Math.min(...hb.map((p) => p[0])) - pad, x1 = Math.max(...hb.map((p) => p[0])) + pad;
      const y0 = Math.min(...hb.map((p) => p[1])) - pad, y1 = Math.max(...hb.map((p) => p[1])) + pad;
      c1 = [[Math.round(x0 - AX), Math.round(y0 - AY), Math.round(x1 - AX), Math.round(y1 - AY)]];
    }
  }
  return { c1, c2 };
}

for (const r of rendered) {
  const mv = r.mv;
  const entry = { name: mv.name ?? path.basename(r.file, '.json'), file: r.file, intent: mv.intent ?? null, group: mv.group, action: mv.action ?? null, launch: mv.launch ?? null, projectile: mv.projectile, loop: !!mv.loop, ticks: r.frames.length, active: mv.active ?? null, deterministic: r.deterministic, loopSeam: r.loopSeam, frames: [] };
  r.frames.forEach((f, i) => {
    const idx = quantize(f.img, pal);
    // Ikemen's default lifebar reads SFF 9000,0. Sample the indexed idle
    // cel so the face uses exactly the same transparent index and palette.
    if (portrait && mv.group === 0 && i === 0) {
      const [dx, dy, size] = portrait;
      const [hx, hy] = f.bones.head.screen;
      const face = new Uint8Array(25 * 25);
      for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) {
        const sx = Math.floor(hx + dx + (x - 12) * size / 25);
        const sy = Math.floor(hy + dy + (y - 12) * size / 25);
        if (sx >= 0 && sx < f.img.w && sy >= 0 && sy < f.img.h) face[y * 25 + x] = idx[sy * f.img.w + sx];
      }
      if (!face.some(Boolean)) throw new Error('ikemen.portrait crop is empty');
      manifest.ikemen.portrait = 'portrait.png';
      fs.writeFileSync(path.join(outDir, 'portrait.png'), encodeIndexedPng(25, 25, face, pal));
    }
    const cr = cropIdx(idx, f.img.w, f.img.h);
    const axisX = AX - cr.x0, axisY = AY - cr.y0;
    const png = encodeIndexedPng(cr.w, cr.h, cr.idx, pal);
    const name = `${mv.group}_${i}.png`;
    fs.writeFileSync(path.join(outDir, 'frames', name), png);
    // full-frame RGBA preview (transparent) for contact sheets
    const boxes = boxesFor(mv, f);
    // clipping / padding check
    const [bx0, by0, bx1, by1] = f.bounds;
    const pad = { left: +bx0.toFixed(1), top: +by0.toFixed(1), right: +(cfg.W - bx1).toFixed(1), bottom: +(AY - by1).toFixed(1) };
    const clipped = bx0 < 1 || by0 < 1 || bx1 > cfg.W - 1 || by1 > cfg.H - 0.25;
    const bones = {};
    for (const n of ['head', 'chest', 'hips', 'handl', 'handr', 'lowerarml', 'handslotl', 'handslot.r', 'handslotr', 'footl', 'footr', 'toesl', 'toesr', 'upperarmr', 'lowerarmr']) { const b = f.bones[normBone(n)]; if (b) bones[n.replace('.', '')] = rel(...b.screen); }
    entry.frames.push({ image: i, tick: f.tick, key: f.isKey, phase: f.phase, sprite: `frames/${name}`, size: [cr.w, cr.h], axis: [axisX, axisY], bounds: f.bounds.map((v) => +v.toFixed(1)), padding: pad, clipped, fistThroughHead: fistHead(mv, f), boxes, bones, hash: f.hash.slice(0, 16) });
  });
  manifest.moves.push(entry);
}
fs.writeFileSync(path.join(outDir, 'frames.json'), JSON.stringify(manifest, null, 1));
await ses.close();

// ---- contact sheet via python/PIL (labels, boxes) ----
const sheetPy = path.join(SKILL_DIR, 'scripts', 'sheet.py');
const { spawnSync } = await import('node:child_process');
const pr = spawnSync('python3', [sheetPy, outDir], { encoding: 'utf8' });
if (pr.status !== 0) console.error('contact sheet failed: ' + (pr.stderr || pr.stdout));

const total = performance.now() - t0;
const summary = {
  out: outDir,
  moves: manifest.moves.map((m) => ({ name: m.name, group: m.group, ticks: m.ticks, deterministic: m.deterministic, clippedFrames: m.frames.filter((f) => f.clipped).map((f) => f.tick), fistThroughHeadFrames: m.frames.filter((f) => f.fistThroughHead).map((f) => f.tick), loopSeam: m.loopSeam, active: m.active })),
  paletteColors: pal.length - 1,
  model, character: character?.name ?? null, pixel: manifest.pixel,
  shading: ses.info.shading,
  renderedFrames: frameCount,
  msPerFrameRender: +(renderMs / frameCount).toFixed(1),
  totalSeconds: +(total / 1000).toFixed(2),
  contactSheet: path.join(outDir, 'contact_sheet.png'),
  browserErrors: ses.errors,
};
fs.writeFileSync(path.join(outDir, 'render_summary.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));

#!/usr/bin/env node
// Rig debug sheet: draws the skeleton (parent -> child bone lines and joint dots) over rendered poses,
// so you can check that extra bone chains (wings, tails, crests) follow the body in extreme poses.
// Usage: node scripts/rig_debug.mjs --moves "moves/*.json" [--character character.json] [--out out] [--poses 6] [--pixel arcade|off]
// Picks, per move, tick 0 and the key poses (and active frames), up to --poses panels in total.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { openSession, sampleMove, downscale, parseArgs, SKILL_DIR, loadCharacter, characterModel, chainBones,
  ARCADE_DEFAULTS, toGrid, inkOutline, upscaleNearest, parseHex } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.moves) {
  console.log('Usage: node scripts/rig_debug.mjs --moves "moves/*.json" [--character character.json] [--out out] [--poses 6] [--pixel arcade|off]');
  process.exit(args.help ? 0 : 1);
}
const outDir = path.resolve(String(args.out ?? 'out'));
const character = loadCharacter(args.character);
const model = characterModel(character, args.model);
const pixelCfg = { ...(character?.pixel ?? {}) };
if (args.pixel) pixelCfg.mode = String(args.pixel);
const arcade = pixelCfg.mode === 'arcade';
const popts = { ...ARCADE_DEFAULTS, ...pixelCfg, ink: parseHex(pixelCfg.ink ?? ARCADE_DEFAULTS.ink), palette: pixelCfg.palette ? pixelCfg.palette.map(parseHex) : null };
const maxPoses = Number(args.poses ?? 6);

const files = [];
for (const part of String(args.moves).split(',').map((s) => s.trim()).filter(Boolean)) {
  if (part.includes('*')) {
    const dir = path.dirname(part), pat = path.basename(part);
    const re = new RegExp('^' + pat.replace(/[.+^$\{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).sort()) if (re.test(f)) files.push(path.join(dir, f));
  } else files.push(part);
}
const moves = files.map((f) => ({ file: f, mv: JSON.parse(fs.readFileSync(f, 'utf8')) })).sort((a, b) => a.mv.group - b.mv.group);

// choose panels: spread across moves
const panels = [];
for (const { mv } of moves) {
  const samples = sampleMove(mv);
  const picks = new Set([0]);
  mv.keys.forEach((k, i) => { if (i > 0) picks.add(Math.min(k.tick, samples.length - 1)); });
  if (mv.active) picks.add(mv.active[0]);
  for (const t of [...picks].sort((a, b) => a - b)) panels.push({ label: `${mv.name} t${t}${samples[t].phase ? ' ' + samples[t].phase : ''}`, pose: samples[t].pose });
}
// thin down to maxPoses, keeping first and last
let chosen = panels;
if (panels.length > maxPoses) {
  chosen = [];
  for (let i = 0; i < maxPoses; i++) chosen.push(panels[Math.round(i * (panels.length - 1) / (maxPoses - 1))]);
  chosen = [...new Set(chosen)];
}

const ses = await openSession(model, { character: character?.__file, shading: args.shading ? String(args.shading) : undefined });
const cfg = ses.cfg;
fs.mkdirSync(path.join(outDir, 'rig_debug'), { recursive: true });
const extra = new Set(chainBones(character));
const out = { frame: [cfg.W, cfg.H], axis: [cfg.axisX, cfg.groundY], groundY: cfg.groundY, chainBones: [...extra], title: `Rig debug: ${character?.name ?? path.basename(model)}`, panels: [] };
for (let i = 0; i < chosen.length; i++) {
  const r = await ses.page.evaluate((pose) => { window.applyPose(pose); return { px: window.renderRGBA(), bones: window.posedBones(), scales: window.boneScales() }; }, chosen[i].pose);
  const ss = { data: new Uint8Array(Buffer.from(r.px.b64, 'base64')), w: r.px.w, h: r.px.h };
  let img;
  if (arcade) {
    let g = toGrid(ss.data, ss.w, ss.h, cfg.W, cfg.H, popts);
    if (!popts.palette) {
      // simple palette from this frame's colours
      const set = new Map();
      for (let k = 0; k < g.data.length; k += 4) if (g.data[k + 3]) set.set((g.data[k] << 16) | (g.data[k + 1] << 8) | g.data[k + 2], [g.data[k], g.data[k + 1], g.data[k + 2]]);
      popts.palette = [...set.values()].slice(0, 64);
    }
    for (let k = 0; k < g.data.length; k += 4) if (g.data[k + 3]) {
      let best = popts.palette[0], bd = Infinity;
      for (const c of popts.palette) { const d = (g.data[k] - c[0]) ** 2 + (g.data[k + 1] - c[1]) ** 2 + (g.data[k + 2] - c[2]) ** 2; if (d < bd) { bd = d; best = c; } }
      g.data[k] = best[0]; g.data[k + 1] = best[1]; g.data[k + 2] = best[2];
    }
    if (popts.outline) g = inkOutline(g, popts.ink);
    img = upscaleNearest(g, popts.grid);
  } else img = downscale(ss.data, ss.w, ss.h, cfg.SS);
  const file = `rig_debug/panel_${i}.rgba`;
  fs.writeFileSync(path.join(outDir, file), Buffer.from(img.data));
  out.panels.push({ label: chosen[i].label, file, w: img.w, h: img.h, bones: r.bones, scales: r.scales });
}
await ses.close();
fs.writeFileSync(path.join(outDir, 'rig_debug', 'rig_debug.json'), JSON.stringify(out));
const pr = spawnSync('python3', [path.join(SKILL_DIR, 'scripts', 'rig_debug_sheet.py'), outDir], { encoding: 'utf8' });
if (pr.status !== 0) { console.error('rig debug sheet failed: ' + (pr.stderr || pr.stdout)); process.exit(1); }
console.log(pr.stdout.trim());

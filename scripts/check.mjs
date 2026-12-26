#!/usr/bin/env node
// Quality checks for rendered moves and (optionally) a packed Ikemen character.
// Usage: node scripts/check.mjs --render out [--moves "moves/*.json"] [--char /path/ikemen_copy/chars/threef]
import fs from 'node:fs';
import path from 'node:path';
import { comicPad } from './styles/comic.mjs';
import { readSff } from '../vendor/fightforge/sff.ts';
import { parseArgs, validateMove, loadCharacter, chainBones } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const renderDir = path.resolve(String(args.render ?? 'out'));
const results = [];
const add = (ok, name, detail = '') => results.push({ ok, name, detail });
const warn = (name, detail = '') => results.push({ ok: true, warn: true, name, detail });

const mf = path.join(renderDir, 'frames.json');
if (!fs.existsSync(mf)) { console.error(`error: ${mf} not found; run render.mjs first`); process.exit(1); }
const man = JSON.parse(fs.readFileSync(mf, 'utf8'));

const character = loadCharacter(args.character);
const extraBones = chainBones(character);
if (character) {
  if (character.style || man.character?.style) {
    add(character.style === man.character?.style, 'render uses the configured character style', character.style);
  }
  add(true, 'character config loaded: ' + (character.name ?? args.character), (character.chains ?? []).length + ' chain(s), extra bones: ' + (extraBones.join(', ') || 'none'));
  for (const ch of character.chains ?? []) {
    const names = (ch.bones ?? []).map((b) => b.name);
    add(names.length > 0 && new Set(names).size === names.length, 'chain on ' + ch.parent + ' has uniquely named bones', names.join(' -> '));
  }
}

if (args.moves) {
  for (const part of String(args.moves).split(',')) {
    const dir = path.dirname(part), pat = path.basename(part);
    const re = new RegExp('^' + pat.split('*').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
    for (const f of fs.readdirSync(dir).filter((f) => re.test(f))) {
      try { const { errs } = validateMove(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), f, extraBones); add(!errs.length, `move JSON valid: ${f}`, errs.join('; ')); }
      catch (e) { add(false, `move JSON valid: ${f}`, e.message); }
    }
  }
}

for (const mv of man.moves) {
  add(mv.deterministic, `${mv.name}: frame 0 renders identically twice`);
  const missing = mv.frames.filter((f) => !fs.existsSync(path.join(renderDir, f.sprite)));
  add(!missing.length, `${mv.name}: all ${mv.frames.length} sprite PNGs exist`, missing.map((f) => f.sprite).join(','));
  const clip = mv.frames.filter((f) => f.clipped).map((f) => f.tick);
  add(!clip.length, `${mv.name}: silhouette stays inside the 320x240 frame`, clip.length ? `touching the frame edge at ticks ${clip.join(',')}` : '');
  const tight = mv.frames.filter((f) => Math.min(f.padding.left, f.padding.right, f.padding.top) < 4).map((f) => f.tick);
  if (tight.length) warn(`${mv.name}: less than 4 px padding at ticks ${tight.join(',')}`);
  const fth = mv.frames.filter((f) => f.fistThroughHead).map((f) => f.tick);
  if (fth.length) warn(`${mv.name}: hit fist is close to / inside the head area at ticks ${fth.join(',')} (fine for an uppercut to the chin, bad for a straight punch)`);
  if (mv.loop) {
    const seam = mv.loopSeam?.lastTickVsFirstTickPixelDiff ?? 0;
    const ratio = mv.loopSeam?.seamToStepRatio;
    if (ratio !== undefined) {
      add(ratio <= 2.0, mv.name + ': loop seam step is not a pop (seam jump vs typical tick-to-tick change)', 'ratio ' + ratio + (ratio > 2.0 ? ': the loop jumps at the restart; space the last key so the return to tick 0 takes as long as the other segments' : ''));
      if (ratio < 0.3 && seam >= 0.01 && seam < 0.08) warn(mv.name + ': loop seam step is much smaller than the other steps (held/duplicate frame at the restart)', 'ratio ' + ratio);
    }
    add(seam < 0.08, `${mv.name}: loop seam (last tick vs first tick) is small`, `pixel diff ${(seam * 100).toFixed(1)}%`);
  } else {
    const a = mv.frames[0].hash, b = mv.frames[mv.frames.length - 1].hash;
    if (a !== b) warn(`${mv.name}: last tick differs from tick 0 (attack should usually return to the stance)`);
  }
  if (mv.active) {
    const act = mv.frames.filter((f) => f.boxes.c1.length);
    add(act.length > 0, `${mv.name}: Clsn1 present on active ticks ${mv.active.join('-')}`, `${act.length} frames with Clsn1`);
    const behind = act.filter((f) => f.boxes.c1[0][2] < 10).map((f) => f.tick);
    add(!behind.length, `${mv.name}: Clsn1 reaches in front of the body`, behind.length ? `ticks ${behind.join(',')} have Clsn1 ending at x<10` : '');
  }
}

if (args.char) {
  const cdir = path.resolve(String(args.char));
  const name = path.basename(cdir);
  for (const ext of ['def', 'air', 'sff']) add(fs.existsSync(path.join(cdir, `${name}.${ext}`)), `character has ${name}.${ext}`);
  try {
    const sff = readSff(fs.readFileSync(path.join(cdir, `${name}.sff`)));
    if (man.character?.style === 'marvelVsCapcom') {
      const packed = new Map(sff.sprites.map(s => [s.group + ',' + s.image, s]));
      const aligned = man.moves.every(m => m.frames.every(f => {
        const s = packed.get(m.group + ',' + f.image);
        return s && s.axisX === f.axis[0] + comicPad && s.axisY === f.axis[1] + comicPad &&
          s.w === f.size[0] + 2 * comicPad && s.h === f.size[1] + 2 * comicPad;
      }));
      add(aligned, 'Comic ink padding preserves all sprite origins');
    }
    const have = new Set(sff.sprites.map((s) => `${s.group},${s.image}`));
    if (man.ikemen?.portrait) add(have.has('9000,0'), 'lifebar portrait present in SFF');
    const air = fs.readFileSync(path.join(cdir, `${name}.air`), 'latin1');
    const miss = new Set();
    for (const line of air.split('\n')) { const m = line.split(';')[0].trim().match(/^(-?\d+)\s*,\s*(-?\d+)\s*,/); if (m && +m[1] >= 0 && !have.has(`${+m[1]},${+m[2]}`)) miss.add(`${m[1]},${m[2]}`); }
    add(!miss.size, 'every sprite referenced by the .air exists in the .sff', [...miss].slice(0, 10).join(' '));
    add(sff.sprites.some((s) => s.group === 0), 'idle sprites (group 0) present');
    const a200 = air.split('[Begin Action 200]')[1]?.split('[Begin Action')[0] ?? '';
    const actions = [...air.matchAll(/\[Begin Action\s+(\d+)\]/gi)].map((m) => +m[1]);
    const attackActs = actions.filter((a) => a >= 200 && a < 1000);
    const withHit = attackActs.filter((a) => { const blk = air.split(new RegExp('\\[Begin Action ' + a + '\\]'))[1]?.split('[Begin Action')[0] ?? ''; return /Clsn1:/.test(blk); });
    if (man.moves.some(m => m.projectile) && !man.moves.some(m => m.active)) {
      add(/Clsn1Default:\s*1/i.test(air), 'projectile-only fighter has an attack hitbox');
    } else add(withHit.length > 0, 'at least one attack action (200-999) has a Clsn1 hitbox', withHit.length ? 'actions ' + withHit.join(', ') : 'attack actions: ' + (attackActs.join(', ') || 'none'));
    // rendered moves are present as actions
    for (const mv of man.moves) {
      if (mv.group === 0) continue;
      const present = actions.includes(mv.group) || (mv.action != null && (Array.isArray(mv.action) ? mv.action : [mv.action]).some((a) => actions.includes(a))) || (mv.group === 20 && actions.includes(20));
      add(present, 'rendered move ' + mv.name + ' (group ' + mv.group + ') is an action in the .air');
    }
    // launch moves: the state must set an upward velocity
    const cnsPath = path.join(cdir, name + '.cns');
    if (fs.existsSync(cnsPath)) {
      const cns = fs.readFileSync(cnsPath, 'latin1');
      if (man.character?.style === 'marvelVsCapcom') {
        for (const a of withHit) {
          const block = cns.split('[Statedef ' + a + ']')[1]?.split('[Statedef')[0] ?? '';
          add(/^type\s*=\s*AfterImage\s*$/im.test(block), 'Comic attack trail in state ' + a);
        }
      }
      for (const mv of man.moves.filter(m => m.projectile)) {
        const act = Array.isArray(mv.action) ? mv.action[0] : mv.action ?? mv.group;
        const group = 6000 + act;
        const block = cns.split('[Statedef ' + act + ']')[1]?.split('[Statedef')[0] ?? '';
        const travel = air.split('[Begin Action ' + group + ']')[1]?.split('[Begin Action')[0] ?? '';
        add(block.includes('type = Projectile') && block.includes('projanim = ' + group) &&
          block.includes('trigger1 = Time = ' + mv.projectile.tick), mv.name + ': releases the projectile at the specified tick');
        add(travel.includes('Clsn1Default: 1') && have.has(group + ',0') && have.has(group + ',1'),
          mv.name + ': projectile has both cels and its own hitbox');
        add(!block.includes('type = HitDef') && mv.frames.every(f => !f.boxes.c1.length),
          mv.name + ': casting animation has no melee damage');
      }
      const scale = man.ikemen?.scale ?? 1;
      for (const key of ['xscale', 'yscale']) {
        const value = cns.split(/\r?\n/).find(line => line.startsWith(key + ' '))?.split('=')[1];
        add(Number(value) === scale, 'packed ' + key + ' matches the render manifest', 'expected ' + scale);
      }
      for (const mv of man.moves) if (mv.launch) {
        const acts = mv.action != null ? (Array.isArray(mv.action) ? mv.action : [mv.action]) : [mv.group];
        for (const a of acts) {
          const blk = cns.split(new RegExp('\\[Statedef\\s+' + a + '\\s*\\]', 'i'))[1]?.split(/\[Statedef/i)[0] ?? '';
          const vel = blk.match(/type\s*=\s*VelSet[\s\S]*?y\s*=\s*(-?[\d.]+)/i);
          add(!!vel && parseFloat(vel[1]) < 0, mv.name + ': state ' + a + ' launches upward (VelSet y < 0)', vel ? 'y = ' + vel[1] : 'no VelSet found in state ' + a);
        }
      }
      add(!/Kung Fu Man|KFM/i.test(cns), 'character .cns does not mention Kung Fu Man / KFM');
    }
    const defPath = path.join(cdir, name + '.def');
    if (fs.existsSync(defPath)) add(!/Kung Fu Man|KFM/i.test(fs.readFileSync(defPath, 'latin1')), 'character .def does not mention Kung Fu Man / KFM');
  } catch (e) { add(false, 'read character sff/air', e.message); }
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${!r.ok ? 'FAIL' : r.warn ? 'WARN' : 'PASS'}  ${r.name}${r.detail ? '  (' + r.detail + ')' : ''}`);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, ${failed.length} failed` : ''}`);
fs.writeFileSync(path.join(renderDir, 'check_report.json'), JSON.stringify(results, null, 1));
process.exit(failed.length ? 1 : 0);

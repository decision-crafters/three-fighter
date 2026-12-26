#!/usr/bin/env node
// End-to-end example checks. Invoke after generating the five example packs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, validateMove } from './lib.mjs';
import { readSff } from '../vendor/fightforge/sff.ts';
import { decodeIndexedPng } from '../vendor/fightforge/png.ts';

const { root = 'out', chars = path.join(root, 'chars') } = parseArgs(process.argv.slice(2));
const file = (...parts) => fs.readFileSync(path.join(...parts));
const json = (...parts) => JSON.parse(file(...parts));
for (const name of ['kaia', 'anvil', 'lotus', 'sable', 'renzo']) {
  const m = json(root, name, 'frames.json');
  const pack = json(root, name, 'pack_summary.json');
  const checks = json(root, name, 'check_report.json');
  assert.ok(checks.length && checks.every(c => c.ok), name + ' failed check.mjs');
  assert.equal(m.character.name, name);
  assert.ok([0, 20, 200].every(id => m.moves.some(move => move.group === id)));
  assert.equal(pack.attacks[0].button, 'x');
  const special = m.moves.find(move => move.group === 240);
  const sff = readSff(file(chars, name, name + '.sff'));
  if (name === 'sable') {
    assert.equal(pack.attacks[1].button, 'y');
    assert.ok(special.launch.y < 0);
    const heights = new Set();
    for (const f of special.frames) {
      const active = f.tick >= special.active[0] && f.tick <= special.active[1];
      assert.equal(f.boxes.c1.length, Number(active));
      if (!active) continue;
      const [left, top, right, bottom] = f.boxes.c1[0];
      const [x, y] = f.bones.footl;
      assert.ok(left <= x && x <= right && top <= y && y <= bottom, 'Moon Arc missed the foot');
      heights.add(top);
    }
    assert.ok(heights.size >= 3, 'Moon Arc needs a rising contact path');
  } else if (name === 'renzo') {
    assert.equal(pack.attacks[1].button, 'y');
    const cast = json('examples', name, 'moves', 'blue_comet.json');
    assert.deepEqual(special.projectile, cast.projectile);
    assert.equal(special.frames[cast.projectile.tick].phase, 'release');
    const cels = sff.sprites.filter(s => s.group === 6240);
    assert.equal(cels.length, 2);
    assert.ok(!cels[0].data.equals(cels[1].data));
    for (const cel of cels) {
      const { w, idx } = decodeIndexedPng(cel.data);
      assert.ok(idx[cel.axisY*w + cel.axisX] && !idx[0], 'Projectile needs an opaque center and clear corner');
    }
    const extra = m.character.chains.flatMap(c => c.bones);
    assert.deepEqual(validateMove(cast, '', extra).errs, []);
    for (const change of [{ tick: cast.ticks }, { speed: 0 }, { damage: -1 }]) {
      assert.ok(validateMove({ ...cast, projectile: { ...cast.projectile, ...change } }, '', extra).errs.length);
    }
    assert.ok(validateMove({ ...cast, active: [11, 12] }, '', extra).errs.length);
  } else {
    assert.equal(special, undefined);
    assert.equal(pack.attacks.length, 1);
  }
  console.log(name, sff.sprites.length, 'packed sprites,', checks.filter(c => c.warn).length, 'warnings');
}

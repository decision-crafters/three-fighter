// Verify the exported atlas and exercise the offline HTML in headless Chromium.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { parseArgs, chromePath } from './lib.mjs';
import { decodeIndexedPng } from '../vendor/fightforge/png.ts';
import { STYLE_PRESETS } from './styles/presets.js';

const args = parseArgs(process.argv.slice(2));
if (!args.render || args.help) {
  console.log('node scripts/check_styles.mjs --render out [--out out/styles]');
  process.exit(args.help ? 0 : 1);
}
const dir = path.resolve(args.render);
const out = path.resolve(args.out ?? path.join(dir, 'styles'));
const read = file => fs.readFileSync(path.join(out, file));
const source = JSON.parse(fs.readFileSync(path.join(dir, 'frames.json')));
const data = JSON.parse(read('atlas.json'));
const atlas = decodeIndexedPng(read('atlas.png'));
assert.deepEqual([atlas.w, atlas.h], [data.width, data.height]);
const pad = data.padding;
assert.ok(pad >= 8);
const frames = data.moves.flatMap(m => m.frames);
const originals = source.moves.flatMap(m => m.frames);
assert.equal(frames.length, originals.length);
for (const [i, frame] of frames.entries()) {
  const [x, y, w, h] = frame.rect;
  const original = originals[i];
  assert.deepEqual(frame.axis, original.axis.map(v => v + pad));
  const src = decodeIndexedPng(fs.readFileSync(path.join(dir, original.sprite)));
  assert.deepEqual([w, h], [src.w + pad * 2, src.h + pad * 2]);
  const row = new Uint8Array(w);
  for (let j = 0; j < h; j++) {
    row.fill(0);
    const start = (y + j) * atlas.w + x;
    const offset = (j - pad) * src.w;
    if (j >= pad && j < h - pad) row.set(src.idx.subarray(offset, offset + src.w), pad);
    assert.deepEqual(atlas.idx.subarray(start, start + w), row, original.sprite);
  }
}
console.log('Verified source pixels, axes and padding for', frames.length, 'frames');

const browser = await chromium.launch({
  executablePath: chromePath(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  await page.setContent(read('index.html').toString());
  await page.waitForFunction(() => document.querySelector('#phase').textContent || document.querySelector('#message').textContent);
  assert.deepEqual(errors, []);
  const initial = source.character?.style ?? 'guiltyGear';
  assert.equal(await page.getAttribute('#styles [aria-pressed=true]', 'data-name'), initial);
  const pose = await page.textContent('#phase');
  const snapshots = new Set();
  for (const p of Object.values(STYLE_PRESETS)) {
    await page.getByRole('button', { name: p.label, exact: true }).click();
    assert.equal(await page.textContent('#phase'), pose);
    assert.equal(await page.textContent('#counter'), p.animFps + ' fps');
    snapshots.add(await page.evaluate(() => document.querySelector('canvas').toDataURL()));
  }
  assert.equal(snapshots.size, 3);
  await page.check('#spar');
  await page.click('#next');
  if (+await page.getAttribute('#tick', 'max') > 0) assert.notEqual(await page.textContent('#phase'), pose);
  await page.click('#prev');
  assert.equal(await page.textContent('#phase'), pose);
  const attack = data.moves.findIndex(m => m.active && m.active[0] > 0);
  if (attack !== -1) {
    await page.selectOption('#move', String(attack));
    await page.click('#prev');
    await page.click('#play');
    const hit = await page.waitForFunction(() => document.querySelector('#counter').textContent === 'Impact' && document.querySelector('#tick').value);
    assert.equal(+await hit.jsonValue(), data.moves[attack].active[0]);
    await page.click('#play');
  }
  for (const [i, m] of data.moves.entries()) {
    if (!m.projectile) continue;
    assert.equal(data.effects.length, 2);
    await page.selectOption('#move', String(i));
    assert.equal(+await page.inputValue('#tick'), m.projectile.tick);
    const release = await page.evaluate(() => document.querySelector('canvas').toDataURL());
    await page.click('#next');
    const flight = await page.evaluate(() => document.querySelector('canvas').toDataURL());
    assert.ok(release !== flight, 'Projectile should move after release');
  }
  await page.setViewportSize({width: 390, height: 844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('Verified offline WebGL playback, distinct presets, stepping, sparring and mobile width');
} finally {
  await browser.close();
}

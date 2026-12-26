#!/usr/bin/env node
// Build a portable WebGL viewer from an existing render, without changing the sprites.
import fs from 'node:fs';
import path from 'node:path';
import { projectileSprites } from './projectile.mjs';
import { build } from 'esbuild';
import { parseArgs, SKILL_DIR } from './lib.mjs';
import { decodeIndexedPng, encodeIndexedPng } from '../vendor/fightforge/png.ts';

const args = parseArgs(process.argv.slice(2));
if (!args.render || args.help) {
  console.log('node scripts/style_preview.mjs --render out [--out out/styles]');
  process.exit(args.help ? 0 : 1);
}
const dir = path.resolve(args.render);
const out = path.resolve(args.out ?? path.join(dir, 'styles'));
const source = JSON.parse(fs.readFileSync(path.join(dir, 'frames.json')));
const padding = 8;
const frames = source.moves.flatMap(m => m.frames);
const shots = source.moves.some(m => m.projectile) ? projectileSprites(0, source.palette) : [];
const count = frames.length + shots.length;
const cellWidth = Math.max(...frames.map(f => f.size[0]), ...shots.map(s => s.w)) + padding * 2;
const cellHeight = Math.max(...frames.map(f => f.size[1]), ...shots.map(s => s.h)) + padding * 2;
const columns = Math.ceil(Math.sqrt(count * cellHeight / cellWidth));
const width = columns * cellWidth, height = Math.ceil(count / columns) * cellHeight;
if (Math.max(width, height) > 8192) throw new Error('Atlas exceeds 8192 pixels. Select fewer moves.');
const pixels = new Uint8Array(width * height);
let index = 0;
function insert(png, axis, phase) {
  const { w, h, idx } = decodeIndexedPng(png);
  const x = (index % columns) * cellWidth, y = Math.floor(index / columns) * cellHeight;
  index++;
  if (w + padding * 2 > cellWidth || h + padding * 2 > cellHeight) throw new Error('Stale sprite size at cell ' + index);
  for (let row = 0; row < h; row++) {
    pixels.set(idx.subarray(row * w, (row + 1) * w), (y + padding + row) * width + x + padding);
  }
  return { rect: [x, y, w + padding * 2, h + padding * 2], axis: axis.map(a => a + padding), phase };
}
const moves = source.moves.map(({ name, group, loop, launch, active, projectile, frames }) => ({
  name, group, loop, launch, active,
  projectile: projectile && {
    tick: projectile.tick, origin: frames[projectile.tick].bones.handl,
    speed: projectile.speed / (source.ikemen?.scale ?? 1),
  },
  frames: frames.map(({ sprite, axis, phase }) => insert(fs.readFileSync(path.join(dir, sprite)), axis, phase)),
}));
const effects = shots.map(s => insert(s.png, [s.axisX, s.axisY]));
const atlas = encodeIndexedPng(width, height, pixels, source.palette);
const data = { style: source.character?.style, name: source.character?.name || 'Fighter', width, height, padding, moves, effects };
const styles = path.join(SKILL_DIR, 'scripts/styles');
const bundled = await build({
  entryPoints: [path.join(styles, 'viewer.js')], bundle: true, write: false, minify: true,
  format: 'iife', loader: { '.glsl': 'text' }, target: 'es2022',
});
const license = fs.readFileSync(path.join(SKILL_DIR, 'node_modules/three/LICENSE'), 'utf8');
const payload = JSON.stringify({ ...data, url: 'data:image/png;base64,' + atlas.toString('base64') });
const script = '/* ' + license + ' */\nwindow.spriteData=' + payload + ';\n' + bundled.outputFiles[0].text;
const html = fs.readFileSync(path.join(styles, 'viewer.html'), 'utf8')
  .replace('/* bundle */', () => script.replaceAll(/<\/script/gi, '<\\/script'));
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'atlas.png'), atlas);
fs.writeFileSync(path.join(out, 'atlas.json'), JSON.stringify(data, null, 2));
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(index, 'frames,', width + 'x' + height, 'atlas in', out);

// Indexed approximation of sprite.glsl for Ikemen's SFF. Keep the source
// frames untouched so Style Lab can still switch presets on the same sheet.
import { decodeIndexedPng, encodeIndexedPng } from '../../vendor/fightforge/png.ts';
import { STYLE_PRESETS } from './presets.js';

const p = STYLE_PRESETS.marvelVsCapcom;
const clamp = x => Math.min(1, Math.max(0, x));
export const comicPad = Math.ceil(p.outlineWidth);

export function comicSprites(source) {
  // Preserve index zero and the source indices used by the lifebar portrait.
  const luma = source.map(([r,g,b]) => (0.299*r + 0.587*g + 0.114*b) / 255);
  const palette = source.map((rgb, i) => rgb.map(v => {
    const saturated = luma[i] + p.saturation * (v / 255 - luma[i]);
    return Math.round(255 * clamp((saturated - 0.5) * p.contrast + 0.5));
  }));
  // For large input palettes use the nearest available opaque colour.
  function index(rgb) {
    const match = palette.findIndex((c, i) => i > 0 && c.every((v, k) => v === rgb[k]));
    if (match > 0) return match;
    if (palette.length < 256) return palette.push(rgb) - 1;
    const distance = c => c.reduce((d, v, k) => d + (v - rgb[k]) ** 2, 0);
    return palette.reduce((best, c, i) => i && distance(c) < distance(palette[best]) ? i : best, 1);
  }
  const ink = index([7, 7, 22]);
  const cyan = [16, 8, 0].map(shift => (p.rimColor >> shift) & 255);
  const rim = source.map((_, i) => index(palette[i].map((v, k) =>
    Math.round(Math.sqrt(v*v*(1-p.rimLightStrength) + cyan[k]**2*p.rimLightStrength)))));
  const dots = source.map((_, i) => index(palette[i].map(v =>
    Math.round(v * (1 - p.halftoneStrength * clamp((0.68 - luma[i]) / 0.46))))));

  function paint(sprite) {
    const src = decodeIndexedPng(sprite.png);
    const w = src.w + 2 * comicPad, h = src.h + 2 * comicPad;
    const axisX = sprite.axisX + comicPad, axisY = sprite.axisY + comicPad;
    const pixels = new Uint8Array(w * h);
    const offsets = [];
    for (let y = -comicPad; y <= comicPad; y++) for (let x = -comicPad; x <= comicPad; x++) {
      if (x*x + y*y <= p.outlineWidth**2) offsets.push(y*w + x);
    }
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const i = src.idx[y*src.w + x];
      if (!i) continue;
      const pos = (y + comicPad)*w + x + comicPad;
      for (const d of offsets) if (!pixels[pos + d]) pixels[pos + d] = ink;
      // Anchor the staggered dot screen to the fighter, independent of crop.
      const dot = ((x - sprite.axisX + 2*(y - sprite.axisY)) % 4 === 0);
      const edge = x === 0 || y === 0 || !src.idx[(y-1)*src.w + x-1];
      pixels[pos] = edge ? rim[i] : dot ? dots[i] : i;
    }
    return { ...sprite, w, h, axisX, axisY, png: encodeIndexedPng(w, h, pixels, palette) };
  }
  return { palette, paint };
}

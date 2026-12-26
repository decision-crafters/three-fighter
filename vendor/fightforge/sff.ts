// Minimal open SFF v2.01 writer/reader. Sprites stored as format 10 (paletted PNG), 8-bit, palettes RGBA.
// Layout per Ikemen-GO src/image.go (SffHeader.Read, readHeaderV2, readV2, palette headers 16 bytes).
import type { RGB } from "./png.js";
export interface SffSprite { group: number; image: number; axisX: number; axisY: number; w: number; h: number; png: Buffer; pal: number }
export interface SffPal { group: number; item: number; colors: RGB[] }
export function writeSff(sprites: SffSprite[], pals: SffPal[]): Buffer {
  const HEADER = 512, sprHdrOfs = HEADER, palHdrOfs = sprHdrOfs + sprites.length * 28, dataOfs = palHdrOfs + pals.length * 16;
  const ldata: Buffer[] = []; let lpos = 0;
  const palRec: Buffer[] = pals.map((p) => {
    const d = Buffer.alloc(p.colors.length * 4); p.colors.forEach((c, i) => { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = i === 0 ? 0 : 255; });
    const r = Buffer.alloc(16); r.writeUInt16LE(p.group, 0); r.writeUInt16LE(p.item, 2); r.writeUInt16LE(p.colors.length, 4); r.writeUInt16LE(0, 6); r.writeUInt32LE(lpos, 8); r.writeUInt32LE(d.length, 12);
    ldata.push(d); lpos += d.length; return r; });
  const sprRec: Buffer[] = sprites.map((s) => {
    const pre = Buffer.alloc(4); pre.writeUInt32LE(s.w * s.h); const d = Buffer.concat([pre, s.png]);
    const r = Buffer.alloc(28); r.writeUInt16LE(s.group, 0); r.writeUInt16LE(s.image, 2); r.writeUInt16LE(s.w, 4); r.writeUInt16LE(s.h, 6);
    r.writeInt16LE(s.axisX, 8); r.writeInt16LE(s.axisY, 10); r.writeUInt16LE(0, 12); r[14] = 10; r[15] = 8; r.writeUInt32LE(lpos, 16); r.writeUInt32LE(d.length, 20); r.writeUInt16LE(s.pal, 24); r.writeUInt16LE(0, 26);
    ldata.push(d); lpos += d.length; return r; });
  const h = Buffer.alloc(HEADER); h.write("ElecbyteSpr\0", 0, "binary");
  h[12] = 0; h[13] = 1; h[14] = 0; h[15] = 2; // verlo3, verlo2, verlo1, verhi => 2.01
  h[24] = 0; h[25] = 0; h[26] = 0; h[27] = 2; // compat version
  h.writeUInt32LE(sprHdrOfs, 36); h.writeUInt32LE(sprites.length, 40); h.writeUInt32LE(palHdrOfs, 44); h.writeUInt32LE(pals.length, 48);
  h.writeUInt32LE(dataOfs, 52); h.writeUInt32LE(lpos, 56); h.writeUInt32LE(dataOfs + lpos, 60); h.writeUInt32LE(0, 64);
  return Buffer.concat([h, ...sprRec, ...palRec, ...ldata]);
}
export function readSff(b: Buffer) {
  if (b.toString("binary", 0, 12) !== "ElecbyteSpr\0") throw new Error("not an SFF");
  const ver = `${b[15]}.${b[14]}${b[13]}${b[12]}`;
  const so = b.readUInt32LE(36), sn = b.readUInt32LE(40), po = b.readUInt32LE(44), pn = b.readUInt32LE(48), lofs = b.readUInt32LE(52), tofs = b.readUInt32LE(60);
  const sprites = []; for (let i = 0; i < sn; i++) { const o = so + i * 28;
    const flags = b.readUInt16LE(o + 26); const off = b.readUInt32LE(o + 16) + (flags & 1 ? tofs : lofs), len = b.readUInt32LE(o + 20);
    sprites.push({ group: b.readUInt16LE(o), image: b.readUInt16LE(o + 2), w: b.readUInt16LE(o + 4), h: b.readUInt16LE(o + 6), axisX: b.readInt16LE(o + 8), axisY: b.readInt16LE(o + 10), format: b[o + 14], depth: b[o + 15], pal: b.readUInt16LE(o + 24), data: b.subarray(off + 4, off + len) }); }
  const pals = []; for (let i = 0; i < pn; i++) { const o = po + i * 16; pals.push({ group: b.readUInt16LE(o), item: b.readUInt16LE(o + 2), n: b.readUInt16LE(o + 4) }); }
  return { ver, sprites, pals };
}

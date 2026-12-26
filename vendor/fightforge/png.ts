// Minimal deterministic indexed (palette) PNG encoder. Color 0 is transparent via tRNS.
import { deflateSync, inflateSync } from "node:zlib";
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Buffer) { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export type RGB = [number, number, number];
export function encodeIndexedPng(w: number, h: number, idx: Uint8Array, pal: RGB[]): Buffer {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 3; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const plte = Buffer.alloc(256 * 3); pal.forEach((c, i) => { plte[i * 3] = c[0]; plte[i * 3 + 1] = c[1]; plte[i * 3 + 2] = c[2]; });
  const trns = Buffer.from([0]);
  const raw = Buffer.alloc((w + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w + 1)] = 0; Buffer.from(idx.buffer, idx.byteOffset + y * w, w).copy(raw, y * (w + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", plte), chunk("tRNS", trns), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
// Decode an indexed PNG we wrote (filter 0 only) -> indices (used by checks/contact sheet).
export function decodeIndexedPng(buf: Buffer): { w: number; h: number; idx: Uint8Array } {
  let p = 8, w = 0, h = 0; const idat: Buffer[] = [];
  while (p < buf.length) { const len = buf.readUInt32BE(p); const t = buf.toString("ascii", p + 4, p + 8); const d = buf.subarray(p + 8, p + 8 + len);
    if (t === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); } if (t === "IDAT") idat.push(d); p += 12 + len; }
  const raw = inflateSync(Buffer.concat(idat)); const idx = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { if (raw[y * (w + 1)] !== 0) throw new Error("unsupported filter"); raw.copy(idx, y * w, y * (w + 1) + 1, (y + 1) * (w + 1)); }
  return { w, h, idx };
}

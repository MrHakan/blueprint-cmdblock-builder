// PNG in and out, for sheets of small textures. Reads every colour type the game uses.
import zlib from 'node:zlib';

export function readPng(buf) {
  let p = 8, w, h, depth, type, plte, trns; const idat = [];
  while (p < buf.length) {
    const n = buf.readUInt32BE(p), k = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + n); p += 12 + n;
    if (k === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; if (d[12]) throw new Error('interlaced'); } else if (k === 'PLTE') plte = d; else if (k === 'tRNS') trns = d; else if (k === 'IDAT') idat.push(d); else if (k === 'IEND') break;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], bpp = Math.max(1, (ch * depth) >> 3), line = Math.ceil((w * ch * depth) / 8), raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(line * h), out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (line + 1)], a = y * (line + 1) + 1, o = y * line;
    for (let x = 0; x < line; x++) {
      const l = x >= bpp ? px[o + x - bpp] : 0, u = y ? px[o + x - line] : 0, c = x >= bpp && y ? px[o + x - line - bpp] : 0; let v = raw[a + x];
      if (f === 1) v += l; else if (f === 2) v += u; else if (f === 3) v += (l + u) >> 1; else if (f === 4) { const q = l + u - c, pa = Math.abs(q - l), pb = Math.abs(q - u), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? l : pb <= pc ? u : c; }
      px[o + x] = v & 255;
    }
  }
  const at = (x, y, c) => { const i = x * ch + c; if (depth === 8) return px[y * line + i]; if (depth === 16) return px[y * line + i * 2]; const bit = i * depth; return (px[y * line + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1); };
  const max = depth >= 8 ? 255 : (1 << depth) - 1, full = (v) => (depth >= 8 ? v : (v * 255) / max);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r, g, b, a = 255;
    if (type === 3) { const i = at(x, y, 0); r = plte[i * 3]; g = plte[i * 3 + 1]; b = plte[i * 3 + 2]; if (trns && i < trns.length) a = trns[i]; } else if (type === 0 || type === 4) { const v = at(x, y, 0); r = g = b = full(v); if (type === 4) a = full(at(x, y, 1)); else if (trns && trns.readUInt16BE(0) === v) a = 0; } else { r = at(x, y, 0); g = at(x, y, 1); b = at(x, y, 2); if (type === 6) a = at(x, y, 3); else if (trns && trns.readUInt16BE(0) === r && trns.readUInt16BE(2) === g && trns.readUInt16BE(4) === b) a = 0; }
    out.set([r, g, b, a], (y * w + x) * 4);
  }
  return { w, h, data: out };
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function writePng({ w, h, data }) {
  const chunk = (k, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(k, 4, 'latin1'); Buffer.from(d).copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  // few colours make a palette, which is much smaller
  const seen = new Map(), idx = new Uint8Array(w * h); let few = true;
  for (let i = 0; i < w * h && few; i++) { const a = data[i * 4 + 3], k = a ? ((data[i * 4] << 24) | (data[i * 4 + 1] << 16) | (data[i * 4 + 2] << 8) | a) >>> 0 : 0; if (!seen.has(k)) { if (seen.size === 256) few = false; seen.set(k, seen.size); } idx[i] = seen.get(k); }
  const src = few ? Buffer.from(idx) : Buffer.from(data.buffer, data.byteOffset, data.length), bpp = few ? 1 : 4, line = w * bpp;
  const pack = (pick) => {
    const raw = Buffer.alloc((line + 1) * h);
    for (let y = 0; y < h; y++) {
      let best = null;
      for (const f of pick) {
        const row = Buffer.alloc(line); let sum = 0;
        for (let x = 0; x < line; x++) { const v = src[y * line + x], l = x >= bpp ? src[y * line + x - bpp] : 0, u = y ? src[(y - 1) * line + x] : 0, c = x >= bpp && y ? src[(y - 1) * line + x - bpp] : 0; let q = 0; if (f === 1) q = l; else if (f === 2) q = u; else if (f === 4) { const t = l + u - c, pa = Math.abs(t - l), pb = Math.abs(t - u), pc = Math.abs(t - c); q = pa <= pb && pa <= pc ? l : pb <= pc ? u : c; } const d = (v - q) & 255; row[x] = d; sum += d < 128 ? d : 256 - d; }
        if (!best || sum < best.sum) best = { f, row, sum };
      }
      raw[y * (line + 1)] = best.f; best.row.copy(raw, y * (line + 1) + 1);
    }
    return zlib.deflateSync(raw, { level: 9 });
  };
  const body = [pack([0]), pack([0, 1, 2, 4])].sort((a, b) => a.length - b.length)[0];
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = few ? 3 : 6;
  const extra = []; if (few) { const p = [], t = []; for (const k of seen.keys()) { p.push(k >>> 24, (k >>> 16) & 255, (k >>> 8) & 255); t.push(k & 255); } extra.push(chunk('PLTE', p)); if (t.some((x) => x < 255)) extra.push(chunk('tRNS', t)); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), ...extra, chunk('IDAT', body), chunk('IEND', [])]);
}

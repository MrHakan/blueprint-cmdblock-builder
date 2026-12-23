// Uncompressed zip files. Data packs are tiny, so there is no point in shipping a compressor.
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(b) { let c = ~0 >>> 0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }
export function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let offset = 0;
  const pack = (fields) => { const a = new Uint8Array(fields.reduce((n, [s]) => n + s, 0)), d = new DataView(a.buffer); let p = 0; for (const [s, v] of fields) { if (s === 2) d.setUint16(p, v, true); else d.setUint32(p, v, true); p += s; } return a; };
  for (const [name, content] of Object.entries(files)) {
    const n = enc.encode(name), data = typeof content === 'string' ? enc.encode(content) : content, crc = crc32(data);
    const common = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, data.length], [4, data.length], [2, n.length], [2, 0]];
    parts.push(pack([[4, 0x04034b50], ...common]), n, data);
    dir.push(pack([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), n);
    offset += 30 + n.length + data.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0), count = Object.keys(files).length;
  const all = [...parts, ...dir, pack([[4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, offset], [2, 0]])];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

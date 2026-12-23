// Reads blocks and biomes back out of a saved world (Anvil region files, 1.18 and newer).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export function readNbt(b) {
  let p = 0;
  const str = () => { const n = b.readUInt16BE(p); p += 2 + n; return b.toString('utf8', p - n, p); };
  const val = (t) => {
    switch (t) {
      case 1: return b.readInt8(p++);
      case 2: p += 2; return b.readInt16BE(p - 2);
      case 3: p += 4; return b.readInt32BE(p - 4);
      case 4: p += 8; return b.readBigInt64BE(p - 8);
      case 5: p += 4; return b.readFloatBE(p - 4);
      case 6: p += 8; return b.readDoubleBE(p - 8);
      case 7: { const n = b.readInt32BE(p); p += 4 + n; return b.subarray(p - n, p); }
      case 8: return str();
      case 9: { const k = b[p++], n = b.readInt32BE(p); p += 4; const o = new Array(n); for (let i = 0; i < n; i++) o[i] = val(k); return o; }
      case 10: { const o = {}; for (;;) { const k = b[p++]; if (!k) return o; const n = str(); o[n] = val(k); } }
      case 11: { const n = b.readInt32BE(p); p += 4; const o = new Int32Array(n); for (let i = 0; i < n; i++, p += 4) o[i] = b.readInt32BE(p); return o; }
      case 12: { const n = b.readInt32BE(p); p += 4; const o = new BigUint64Array(n); for (let i = 0; i < n; i++, p += 8) o[i] = b.readBigUInt64BE(p); return o; }
      default: throw new Error(`tag ${t}`);
    }
  };
  const t = b[p++]; str(); return val(t);
}

/** "oak_log[axis=y]" from a palette entry. 26.3 renamed Name to id. */
function stateName(e) {
  if (typeof e === 'string' || e[''] !== undefined) return String(e[''] ?? e).replace('minecraft:', '');  // a list of mixed kinds wraps the plain ones
  const id = (e.id || e.Name || e.name).replace('minecraft:', ''), props = e.properties || e.Properties;
  const list = props ? Object.entries(props).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${k}=${x}`) : [];
  return list.length ? `${id}[${list.join(',')}]` : id;
}
function unpack(c, size, least) {
  const out = new Uint16Array(size); if (!c.data || c.palette.length === 1) return out;
  const bits = Math.max(least, 32 - Math.clz32(c.palette.length - 1)), per = Math.floor(64 / bits), mask = (1n << BigInt(bits)) - 1n;
  for (let i = 0; i < size; i++) out[i] = Number((c.data[Math.floor(i / per)] >> BigInt((i % per) * bits)) & mask);
  return out;
}

export class World {
  constructor(regionDir) { this.dir = regionDir; this.files = new Map(); this.chunks = new Map(); }
  chunk(cx, cz) {
    const key = `${cx},${cz}`; if (this.chunks.has(key)) return this.chunks.get(key);
    const name = `r.${cx >> 5}.${cz >> 5}.mca`;
    if (!this.files.has(name)) { const f = path.join(this.dir, name); this.files.set(name, fs.existsSync(f) ? fs.readFileSync(f) : null); }
    const f = this.files.get(name); let c = null;
    if (f?.length) {
      const at = 4 * ((cx & 31) + (cz & 31) * 32), off = f.readUIntBE(at, 3) * 4096;
      if (off) { const n = f.readUInt32BE(off), kind = f[off + 4], raw = f.subarray(off + 5, off + 4 + n); const nbt = readNbt(kind === 2 ? zlib.inflateSync(raw) : kind === 1 ? zlib.gunzipSync(raw) : raw); c = { status: nbt.Status, sections: new Map() }; for (const s of nbt.sections) if (s.block_states) c.sections.set(s.Y, { names: s.block_states.palette.map(stateName), ids: unpack(s.block_states, 4096, 4), biomes: s.biomes?.palette.map((x) => String(x).replace('minecraft:', '')) || [], bio: s.biomes ? unpack(s.biomes, 64, 1) : null }); }
    }
    this.chunks.set(key, c); return c;
  }
  block(x, y, z) { const s = this.chunk(x >> 4, z >> 4)?.sections.get(y >> 4); return s ? s.names[s.ids[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)]] : 'air'; }
  biome(x, y, z) { const s = this.chunk(x >> 4, z >> 4)?.sections.get(y >> 4); return s?.bio ? s.biomes[s.bio[((y & 15) >> 2 << 4) | ((z & 15) >> 2 << 2) | ((x & 15) >> 2)]] : ''; }
}

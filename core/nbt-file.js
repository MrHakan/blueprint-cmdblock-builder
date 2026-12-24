// Reads and writes the binary NBT files of Java Edition: level.dat, player data, structures,
// schematics, maps, and the chunks inside region files.
//
// Every value is a node { t: tag number, v }. Compounds hold [key, node] pairs, lists hold nodes and
// remember what they are a list of in `of`. Longs are BigInt, because a number cannot hold them all.
import { parseValue, Reader, quote } from './snbt.js';

export const TAG = { end: 0, byte: 1, short: 2, int: 3, long: 4, float: 5, double: 6, bytes: 7, string: 8, list: 9, compound: 10, ints: 11, longs: 12 };
export const NAMES = ['end', 'byte', 'short', 'int', 'long', 'float', 'double', 'byte array', 'string', 'list', 'compound', 'int array', 'long array'];
const SUFFIX = { 1: 'b', 2: 's', 3: '', 4: 'L', 5: 'f', 6: 'd' }, ARRAY = { 7: ['B', 'b'], 11: ['I', ''], 12: ['L', 'L'] };
export const isLeaf = (n) => n.t < 9 && n.t !== 7;
export const sizeOf = (n) => (isLeaf(n) ? 0 : n.v.length);

// Java keeps text in "modified UTF-8": no zero bytes, and emoji as two halves.
const plainText = new TextDecoder();
function readText(b, s, e) {
  let odd = false; for (let i = s; i < e; i++) if (b[i] === 0xed || b[i] === 0xc0) { odd = true; break; }
  if (!odd) return plainText.decode(b.subarray(s, e));
  let out = ''; for (let i = s; i < e;) { const c = b[i]; if (c < 0x80) { out += String.fromCharCode(c); i++; } else if (c < 0xe0) { out += String.fromCharCode(((c & 31) << 6) | (b[i + 1] & 63)); i += 2; } else { out += String.fromCharCode(((c & 15) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63)); i += 3; } }
  return out;
}
function textBytes(s) { const out = []; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c && c < 0x80) out.push(c); else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); } return out; }

/** @returns {{ name: string, root: node }} */
export function read(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let p = 0;
  const need = (n) => { if (n < 0 || p + n > bytes.length) throw new Error('The file ends in the middle of a value.'); const at = p; p += n; return at; };
  const str = () => { const n = d.getUint16(need(2)), s = need(n); return readText(bytes, s, s + n); };
  const many = (size, get) => { const n = d.getInt32(need(4)), s = need(n * size); return Array.from({ length: n }, (_, i) => get(s + i * size)); };
  const value = (t, deep) => {
    if (deep > 512) throw new Error('This is nested too deeply to be NBT.');
    switch (t) {
      case 1: return { t, v: d.getInt8(need(1)) }; case 2: return { t, v: d.getInt16(need(2)) }; case 3: return { t, v: d.getInt32(need(4)) }; case 4: return { t, v: d.getBigInt64(need(8)) };
      case 5: return { t, v: d.getFloat32(need(4)) }; case 6: return { t, v: d.getFloat64(need(8)) }; case 8: return { t, v: str() };
      case 7: return { t, v: many(1, (i) => d.getInt8(i)) }; case 11: return { t, v: many(4, (i) => d.getInt32(i)) }; case 12: return { t, v: many(8, (i) => d.getBigInt64(i)) };
      case 9: { const of = d.getUint8(need(1)), n = d.getInt32(need(4)), v = []; if (of > 12 || (!of && n > 0)) throw new Error('This is not a Java Edition NBT file.'); for (let i = 0; i < n; i++) v.push(value(of, deep + 1)); return { t, of, v }; }
      case 10: { const v = []; while (true) { const k = d.getUint8(need(1)); if (!k) return { t, v }; if (k > 12) throw new Error('This is not a Java Edition NBT file.'); const name = str(); v.push([name, value(k, deep + 1)]); } }
    }
    throw new Error('This is not a Java Edition NBT file.');
  };
  const t = d.getUint8(need(1)); if (t !== 10 && t !== 9) throw new Error('This is not a Java Edition NBT file.');
  const name = str(); return { name, root: value(t, 0) };
}

export function write({ name = '', root }) {
  let buf = new Uint8Array(4096), d = new DataView(buf.buffer), p = 0;
  const room = (n) => { if (p + n > buf.length) { const b = new Uint8Array(Math.max(buf.length * 2, p + n)); b.set(buf); buf = b; d = new DataView(b.buffer); } const at = p; p += n; return at; };
  const byte = (x) => d.setUint8(room(1), x), int = (x) => d.setInt32(room(4), x), str = (s) => { const b = textBytes(s); if (b.length > 65535) throw new Error('A text can take up 65535 bytes at most.'); d.setUint16(room(2), b.length); const at = room(b.length); buf.set(b, at); };
  const value = (n) => {
    switch (n.t) {
      case 1: d.setInt8(room(1), n.v); break; case 2: d.setInt16(room(2), n.v); break; case 3: int(n.v); break; case 4: d.setBigInt64(room(8), n.v); break; case 5: d.setFloat32(room(4), n.v); break; case 6: d.setFloat64(room(8), n.v); break; case 8: str(n.v); break;
      case 7: int(n.v.length); for (const x of n.v) d.setInt8(room(1), x); break; case 11: int(n.v.length); n.v.forEach(int); break; case 12: int(n.v.length); for (const x of n.v) d.setBigInt64(room(8), x); break;
      case 9: byte(n.v.length ? n.v[0].t : n.of || 0); int(n.v.length); n.v.forEach(value); break;
      case 10: for (const [k, x] of n.v) { byte(x.t); str(k); value(x); } byte(0); break;
    }
  };
  byte(root.t); str(name); value(root); return buf.slice(0, p);
}

const pipe = async (bytes, how) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(how)).arrayBuffer());
export const packed = (b) => (b[0] === 0x1f && b[1] === 0x8b ? 'gzip' : b[0] === 0x78 && ((b[0] << 8) | b[1]) % 31 === 0 ? 'deflate' : '');
export async function open(bytes) { const how = packed(bytes); let raw = bytes; if (how) try { raw = await pipe(bytes, new DecompressionStream(how)); } catch { throw new Error('The file is damaged: it cannot be unpacked.'); } return { ...read(raw), packed: how }; }
export async function save(file) { const raw = write(file); return file.packed ? pipe(raw, new CompressionStream(file.packed)) : raw; }

/** The chunks a region file holds: [{ x, z, at, how }], in chunk coordinates of the world when the file name is known. */
export function chunks(bytes, name = '') {
  if (bytes.length < 8192) throw new Error('This region file is empty.');
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), [, rx = 0, rz = 0] = (name.match(/r\.(-?\d+)\.(-?\d+)\.mc[ar]$/) || []).map(Number), out = [];
  for (let i = 0; i < 1024; i++) { const at = (d.getUint32(i * 4) >>> 8) * 4096; if (at < 8192 || at + 5 > bytes.length) continue; const size = d.getUint32(at); if (size < 1 || at + 4 + size > bytes.length) continue; out.push({ x: rx * 32 + (i % 32), z: rz * 32 + Math.floor(i / 32), at: at + 5, end: at + 4 + size, how: d.getUint8(at + 4) }); }
  return out;
}
export async function chunk(bytes, c) {
  const b = bytes.subarray(c.at, c.end); if (c.how & 128) throw new Error('This chunk is so large that the game keeps it in a file of its own (.mcc).');
  if (c.how === 4) throw new Error('This chunk is packed with LZ4, which a browser cannot unpack.');
  return { ...read(c.how === 3 ? b : await pipe(b, new DecompressionStream(c.how === 1 ? 'gzip' : 'deflate'))), packed: '' };
}

// ------------------------------------------------------------------------------------------- as text
const NEW = { singleQuotes: true, escapes: 'full', snbt: 'extended' }, BARE = /^[A-Za-z_][\w\-.+]*$/;
const real = (x) => (Number.isFinite(x) ? (Number.isInteger(x) && Math.abs(x) < 1e15 ? `${Object.is(x, -0) ? '-0' : x}.0` : String(x)) : x > 0 ? '1e999' : x < 0 ? '-1e999' : '0.0');
/** Shortest text that reads back as the same 32-bit number, so 0.1f does not become 0.10000000149011612f. */
const short = (x) => { if (!Number.isFinite(x)) return real(x); for (let n = 6; n < 10; n++) { const s = Number(x.toPrecision(n)); if (Math.fround(s) === x) return real(s); } return real(x); };
export const leafText = (n) => (n.t === 5 ? short(n.v) : n.t === 6 ? real(n.v) : String(n.v));
export const keyText = (k, v = NEW) => (BARE.test(k) && !/^(true|false)$/.test(k) ? k : quote(k, v));
/** SNBT. With `pad` it is spread over lines. `max` cuts a preview short. */
export function toText(n, { pad = 0, v = NEW } = {}, depth = 0) {
  const nl = pad ? `\n${' '.repeat(pad * (depth + 1))}` : '', end = pad ? `\n${' '.repeat(pad * depth)}` : '', sp = pad ? ' ' : '';
  if (n.t === 8) return quote(n.v, v); if (ARRAY[n.t]) { const [a, s] = ARRAY[n.t]; return `[${a};${n.v.map((x) => x + s).join(',')}]`; }
  if (n.t === 10) return n.v.length ? `{${nl}${n.v.map(([k, x]) => `${keyText(k, v)}:${sp}${toText(x, { pad, v }, depth + 1)}`).join(`,${nl}`)}${end}}` : '{}';
  if (n.t === 9) { if (!n.v.length) return '[]'; const flat = !pad || n.v.every((x) => x.t < 7); return flat ? `[${n.v.map((x) => toText(x, { v })).join(`,${sp}`)}]` : `[${nl}${n.v.map((x) => toText(x, { pad, v }, depth + 1)).join(`,${nl}`)}${end}]`; }
  return leafText(n) + SUFFIX[n.t];
}

const LIMIT = { 1: 128, 2: 32768, 3: 2147483648 };
/** What someone typed for a value → a node of that type, or an Error that says what is wrong. */
export function leaf(t, text) {
  const s = String(text).trim(); if (t === 8) return { t, v: String(text) };
  if (t === 4) { if (!/^[+-]?\d+$/.test(s)) throw new Error('A long is a whole number.'); const v = BigInt(s); if (BigInt.asIntN(64, v) !== v) throw new Error('This number is too large for a long.'); return { t, v }; }
  if (t < 4) { const v = s === 'true' ? 1 : s === 'false' ? 0 : Number(s); if (!s || !Number.isInteger(v)) throw new Error(`A${t === 3 ? 'n' : ''} ${NAMES[t]} is a whole number.`); if (v < -LIMIT[t] || v >= LIMIT[t]) throw new Error(`A${t === 3 ? 'n' : ''} ${NAMES[t]} goes from ${-LIMIT[t]} to ${LIMIT[t] - 1}.`); return { t, v }; }
  const v = Number(s); if (!s || Number.isNaN(v)) throw new Error('This is not a number.'); return { t, v: t === 5 ? Math.fround(v) : v };
}
const TYPE = { b: 1, s: 2, l: 4, f: 5, d: 6 };
/** A number as written. 0x and 0b count without a sign unless told otherwise, so 0xFFub is -1. */
function numeral(raw, up) {
  const m = raw.match(/^([+-]?)(0x)([0-9a-f]+?)(?:([us])([bsl])|([sl]))?$/i) || raw.match(/^([+-]?)(0b)([01]+)(?:([us])([bsl])|([bsl]))?$/i) || raw.match(/^([+-]?)()(\d+)(?:([us])([bsl])|([bsl]))?$/i);
  if (!m) { const [, x, f] = raw.match(/^(.*?)([fd]?)$/i); return leaf(up || (/f/i.test(f) ? 5 : 6), x); }
  const t = up || TYPE[(m[5] || m[6] || '').toLowerCase()] || 3, bits = { 1: 8, 2: 16, 3: 32, 4: 64 }[t], plain = m[4] ? /u/i.test(m[4]) : !!m[2]; let v = BigInt(m[2] + m[3]);
  if (t > 4) return leaf(t, m[1] + String(v)); if (plain && v < 1n << BigInt(bits)) v = BigInt.asIntN(bits, v); return leaf(t, String(m[1] === '-' ? -v : v));
}
/** SNBT → { name: '', root }. Throws with a message and a position when it cannot be read. */
export function fromText(text) {
  const r = new Reader(text); const tree = parseValue(r, 'extended', { single: true }); r.ws(); if (!r.done) r.fail('There is something left over after the end');
  const one = (n, up) => {
    switch (n.k) {
      case 'compound': return { t: 10, v: n.entries.map(([k, x]) => [k, one(x)]) };
      case 'string': return { t: 8, v: n.v }; case 'bool': return { t: 1, v: n.v ? 1 : 0 };
      case 'array': { const t = { B: 7, I: 11, L: 12 }[n.type], of = { 7: 1, 11: 3, 12: 4 }[t]; return { t, v: n.items.map((x) => one(x, of).v) }; }
      case 'number': return numeral(n.raw.replace(/_/g, ''), up);
      case 'list': { const v = n.items.map((x) => one(x)), kinds = new Set(v.map((x) => x.t)); if (kinds.size < 2) return { t: 9, of: v[0]?.t || 0, v }; return { t: 9, of: 10, v: v.map((x) => (x.t === 10 ? x : { t: 10, v: [['', x]] })) }; }   // the game wraps mixed lists the same way
    }
    r.fail(`${n.name || n.k} cannot be written into a file`, n.s, n.e);
  };
  const root = one(tree); if (root.t !== 10) r.fail('The outermost value has to be a compound: { … }', 0, 1); return { name: '', root, packed: 'gzip' };
}

/** The path /data get wants for a chain of keys and list positions. */
export const pathOf = (steps) => steps.map((s, i) => (typeof s === 'number' ? `[${s}]` : `${i ? '.' : ''}${/^[^\s"'[\]{}.]+$/.test(s) ? s : `"${s.replace(/[\\"]/g, '\\$&')}"`}`)).join('');

// Binary NBT writer, just large enough for structure and schematic files.
class Tag { constructor(type, value, inner) { this.type = type; this.value = value; this.inner = inner; } }
export const T = {
  byte: (v) => new Tag(1, v), short: (v) => new Tag(2, v), int: (v) => new Tag(3, v), string: (v) => new Tag(8, String(v)),
  bytes: (v) => new Tag(7, v), ints: (v) => new Tag(11, v),
  list: (type, items) => new Tag(9, items, { compound: 10, int: 3, string: 8 }[type]),
  compound: (o) => new Tag(10, Object.entries(o).filter(([, x]) => x !== undefined)),
};
export function encode(root, name = '') {
  const out = [], enc = new TextEncoder();
  const u16 = (n) => out.push((n >> 8) & 255, n & 255), i32 = (n) => out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const str = (s) => { const b = enc.encode(s); u16(b.length); for (const x of b) out.push(x); };
  const payload = (t) => {
    switch (t.type) {
      case 1: out.push(t.value & 255); break;
      case 2: u16(t.value); break;
      case 3: i32(t.value); break;
      case 8: str(t.value); break;
      case 7: i32(t.value.length); for (const x of t.value) out.push(x & 255); break;
      case 11: i32(t.value.length); t.value.forEach(i32); break;
      case 9: out.push(t.value.length ? t.inner : 0); i32(t.value.length); t.value.forEach((x) => payload(x)); break;
      case 10: for (const [k, x] of t.value) { out.push(x.type); str(k); payload(x); } out.push(0); break;
    }
  };
  out.push(root.type); str(name); payload(root);
  return new Uint8Array(out);
}
export async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// NBT as plain values, and the paths /data walks along. Numbers lose their type: nothing the preview shows
// depends on a byte being a byte.
import { Reader, parseValue } from '../snbt.js';

export function value(n) {
  switch (n?.k) {
    case 'compound': { const o = {}; for (const [k, x] of n.entries) o[k] = value(x); return o; }
    case 'list': case 'array': return n.items.map(value);
    case 'bool': return n.v ? 1 : 0;
    case 'call': return value(n.arg);
    case 'null': case undefined: return null;
    default: return n.v;
  }
}
export const readNbt = (text, mode = 'extended') => value(parseValue(new Reader(text), mode, { single: true }));
export const copy = (x) => { if (Array.isArray(x)) return x.map(copy); if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = copy(x[k]); return o; } return x; };
export function same(a, b) {
  if (a === b) return true; if (typeof a !== typeof b || !a || !b || typeof a !== 'object') return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  const k = Object.keys(a); return !Array.isArray(b) && k.length === Object.keys(b).length && k.every((x) => same(a[x], b[x]));
}
/** Is everything in `want` also in `have`? What nbt= and [{…}] ask. */
export function fits(want, have) {
  if (Array.isArray(want)) return Array.isArray(have) && (want.length ? want.every((x) => have.some((y) => fits(x, y))) : !have.length);
  if (want && typeof want === 'object') return !!have && typeof have === 'object' && !Array.isArray(have) && Object.keys(want).every((k) => k in have && fits(want[k], have[k]));
  return want === have || (typeof want === 'string' && typeof have === 'string' && want.replace(/^minecraft:/, '') === have.replace(/^minecraft:/, ''));
}

/** `a.b[0].c[{id:"x"}]` as steps. `rename` lets old and new names of the same thing meet. */
export function readPath(text, mode, rename = (k) => k) {
  const r = new Reader(text), out = [];
  while (!r.done) {
    const ch = r.peek();
    if (ch === '.') { r.next(); continue; }
    if (ch === '{') { out.push({ match: value(parseValue(r, mode, { single: true })) }); continue; }
    if (ch === '[') {
      r.next(); if (r.eat(']')) { out.push({ every: true }); continue; }
      if (r.peek() === '{') { const m = value(parseValue(r, mode, { single: true })); r.need(']'); out.push({ every: true, match: m }); } else { const n = Number(r.while(/[-\d]/)); r.need(']'); out.push({ at: n }); }
      continue;
    }
    let key; if (ch === '"' || ch === "'") { r.next(); key = ''; while (!r.done && r.peek() !== ch) { if (r.peek() === '\\') r.next(); key += r.next(); } r.next(); } else key = r.while(/[^.[\]{}\s"]/);
    if (!key) r.fail('Bad path'); out.push({ key: rename(key, out.at(-1)?.key) });
  }
  return out;
}
/** Every place a path leads to, as [holder, key]. With `make`, missing parts are put there on the way. */
function places(root, path, make) {
  let at = [[{ root }, 'root']];
  path.forEach((s, i) => {
    const next = [];
    for (const [o, k] of at) {
      let x = o[k];
      if (x === undefined && make) x = o[k] = s.key !== undefined || (s.match && !s.every) ? {} : [];
      if (s.key !== undefined) { if (x && typeof x === 'object' && !Array.isArray(x)) next.push([x, s.key]); } else if (s.at !== undefined) { if (Array.isArray(x)) { const n = s.at < 0 ? x.length + s.at : s.at; if (n >= 0 && n < x.length) next.push([x, n]); } } else if (s.every) { if (Array.isArray(x)) { const hits = x.map((y, n) => n).filter((n) => !s.match || fits(s.match, x[n])); if (!hits.length && make && s.match) { x.push(copy(s.match)); hits.push(x.length - 1); } for (const n of hits) next.push([x, n]); } } else if (x !== undefined && fits(s.match, x)) next.push([o, k]); else if (make && x && typeof x === 'object') { Object.assign(x, copy(s.match)); next.push([o, k]); }
    }
    at = next; void i;
  });
  return at;
}
export const getPath = (root, path) => places(root, path, false).map(([o, k]) => o[k]).filter((x) => x !== undefined);
/** @returns how many places changed */
export function setPath(root, path, x) { let n = 0; for (const [o, k] of places(root, path, true)) if (!same(o[k], x)) { o[k] = copy(x); n++; } return n; }
export function removePath(root, path) { const at = places(root, path, false).filter(([o, k]) => o[k] !== undefined); for (const [o, k] of at.reverse()) if (Array.isArray(o)) o.splice(k, 1); else delete o[k]; return at.length; }
export function mergeInto(o, x) { let n = 0; for (const k in x) { const a = o[k], b = x[k]; if (b && typeof b === 'object' && !Array.isArray(b) && a && typeof a === 'object' && !Array.isArray(a)) n += mergeInto(a, b); else if (!same(a, b)) { o[k] = copy(b); n++; } } return n; }
/** append, prepend and insert */
export function insertPath(root, path, where, list) {
  let n = 0;
  for (const [o, k] of places(root, path, true)) { if (o[k] === undefined) o[k] = []; if (!Array.isArray(o[k])) continue; const l = o[k]; let i = where === 'append' ? l.length : where === 'prepend' ? 0 : where < 0 ? l.length + where + 1 : where; for (const x of list) { l.splice(i++, 0, copy(x)); n++; } }
  return n;
}

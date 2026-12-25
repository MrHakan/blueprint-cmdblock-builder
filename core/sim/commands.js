// Turns a command into a function of the world and of who runs it. A command that fails gives null, one that
// works gives its result, just as /execute store sees it. What the preview cannot do is reported, not guessed.
import { readNbt, readPath, getPath, setPath, removePath, mergeInto, insertPath, copy, fits } from './nbt.js';

export class Unknown extends Error {}
const bare = (id) => String(id).replace(/^minecraft:/, ''), D = Math.PI / 180;
export const inRange = (n, [a, b]) => n !== undefined && n >= a && n <= b;
const range = (s) => { if (!s.includes('..')) return [Number(s), Number(s)]; const [a, b] = s.split('..'); return [a === '' ? -Infinity : Number(a), b === '' ? Infinity : Number(b)]; };

/** Splits at spaces, but not inside quotes or brackets. */
export function split(src) {
  const out = []; let depth = 0, quote = '', from = -1;
  for (let i = 0; i <= src.length; i++) {
    const c = src[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; if (i < src.length) continue; }
    if (i >= src.length || (c === ' ' && !depth)) { if (from >= 0) out.push({ s: src.slice(from, i), at: from }); from = -1; continue; }
    if (from < 0) from = i;
    if (c === '"' || (c === "'" && (depth || from === i))) quote = c; else if (c === '{' || c === '[') depth++; else if (c === '}' || c === ']') depth--;
  }
  return out;
}
class Args {
  constructor(src) { this.src = src; this.t = split(src); this.i = 0; }
  get done() { return this.i >= this.t.length; }
  get left() { return this.t.length - this.i; }
  peek(o = 0) { return this.t[this.i + o]?.s; }
  next() { if (this.done) throw new Unknown('the command stops too early'); return this.t[this.i++].s; }
  rest() { const from = this.t[this.i]?.at ?? this.src.length; this.i = this.t.length; return this.src.slice(from); }
}

// ------------------------------------------------------------------------------- where
/** @returns the forward, up and left of someone who looks along `rot` */
export function axes([yaw, pitch]) {
  const f = Math.cos((yaw + 90) * D), g = Math.sin((yaw + 90) * D), h = Math.cos(-pitch * D), i = Math.sin(-pitch * D), j = Math.cos((-pitch + 90) * D), k = Math.sin((-pitch + 90) * D);
  const fwd = [f * h, i, g * h], up = [f * j, k, g * j]; return { fwd, up, left: [-(fwd[1] * up[2] - fwd[2] * up[1]), -(fwd[2] * up[0] - fwd[0] * up[2]), -(fwd[0] * up[1] - fwd[1] * up[0])] };
}
function position(a, { block = false } = {}) {
  const p = [a.next(), a.next(), a.next()];
  if (p[0][0] === '^') { const [l, u, f] = p.map((x) => Number(x.slice(1) || 0)); return (c) => { const m = axes(c.rot), e = c.anchor === 'eyes' && c.self ? c.self.eye : 0; return [0, 1, 2].map((i) => c.pos[i] + (i === 1 ? e : 0) + m.left[i] * l + m.up[i] * u + m.fwd[i] * f); }; }
  const at = p.map((x, i) => { if (x[0] === '~') { const n = Number(x.slice(1) || 0); return (c) => c.pos[i] + n; } const n = Number(x); if (Number.isNaN(n)) throw new Unknown(`${x} is not a position`); const m = !block && i !== 1 && !x.includes('.') ? n + 0.5 : n; return () => m; });
  return (c) => [at[0](c), at[1](c), at[2](c)];
}
const cell = (a) => { const p = position(a, { block: true }); return (c) => p(c).map(Math.floor); };
const rotation = (a) => { const at = [a.next(), a.next()].map((x, i) => (x[0] === '~' ? (c) => c.rot[i] + Number(x.slice(1) || 0) : () => Number(x))); return (c) => [at[0](c), at[1](c)]; };
export const facing = (from, to) => { const x = to[0] - from[0], y = to[1] - from[1], z = to[2] - from[2]; return [Math.atan2(-x, z) / D, -Math.atan2(y, Math.hypot(x, z)) / D]; };

// ------------------------------------------------------------------------------- who
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
export function selector(text, v) {
  if (text[0] !== '@') return Object.assign((w) => { const e = w.players.find((p) => p.name === text) || w.entities.find((x) => x.uuid === text); return e ? [e] : []; }, { name: text });
  const kind = text[1], opts = [], body = text.slice(3, -1); let depth = 0, quote = '', from = 0;
  if (text[2] === '[') for (let i = 0; i <= body.length; i++) { const c = body[i]; if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; } if (i === body.length || (c === ',' && !depth)) { const o = body.slice(from, i).trim(); if (o) { const k = o.indexOf('='); opts.push([o.slice(0, k).trim(), o.slice(k + 1).trim()]); } from = i + 1; } else if (c === '"' || c === "'") quote = c; else if (c === '{' || c === '[') depth++; else if (c === '}' || c === ']') depth--; }
  const tests = [], origin = [null, null, null], size = [null, null, null]; let limit = 'pnr'.includes(kind) ? 1 : Infinity, sort = kind === 'p' || kind === 'n' ? 'nearest' : kind === 'r' ? 'random' : null, dist = null, tag = null, type = null;
  for (const [k, raw] of opts) {
    const not = raw[0] === '!', x = (not ? raw.slice(1) : raw).trim(), is = (f) => tests.push(not ? (e, w, c) => !f(e, w, c) : f), q = x.replace(/^(["'])(.*)\1$/, '$2');
    if (k === 'tag') { if (!not && q && !tag) tag = q; is(q ? (e) => e.tags.has(q) : (e) => !e.tags.size); } else if (k === 'type') { if (q[0] === '#') throw new Unknown('type tags in a selector'); const t = bare(q); if (!not) type = t; is((e) => e.type === t); } else if (k === 'name') is((e) => e.name === q); else if (k === 'limit') limit = Number(x); else if (k === 'sort') sort = x === 'arbitrary' ? null : x; else if (k === 'distance') dist = range(x).map((n) => (n === -Infinity ? 0 : n * n)); else if (k === 'gamemode') is((e) => e.player && e.mode === x); else if (k === 'team') is((e) => (e.team || '') === q); else if (k === 'level') { const r = range(x); is((e) => e.player && inRange(e.level, r)); } else if (k === 'nbt') { const n = readNbt(x, v.snbt); is((e, w) => fits(n, w.dataOf(e))); } else if (k === 'scores') { for (const s of x.slice(1, -1).split(',').filter(Boolean)) { const [o, r] = s.split('=').map((y) => y.trim()), R = range(r); tests.push((e, w) => inRange(w.score(e, o), R)); } } else if (/^[xyz]$/.test(k)) origin['xyz'.indexOf(k)] = Number(x); else if (/^d[xyz]$/.test(k)) size['xyz'.indexOf(k[1])] = Number(x); else if (k === 'x_rotation' || k === 'y_rotation') { const [a, b] = range(x), i = k[0] === 'x' ? 1 : 0; is((e) => { const n = (((e.rot[i] + 180) % 360) + 360) % 360 - 180; return a <= b ? n >= a && n <= b : n >= a || n <= b; }); } else throw new Unknown(`${k}= in a selector`);
  }
  const box = size.some((n) => n !== null), moved = origin.some((n) => n !== null), only = 'apr'.includes(kind);
  return (w, c) => {
    const from = moved ? origin.map((n, i) => n ?? c.pos[i]) : c.pos;
    let list = kind === 's' ? (c.self ? [c.self] : []) : only ? w.players : tag ? w.tagged(tag) : type === 'player' ? w.players : w.entities; const out = [];
    for (const e of list) {
      if (kind !== 's' && kind !== 'a' && !e.alive) continue;
      if (dist) { const d = dist2(e.pos, from); if (d < dist[0] || d > dist[1]) continue; }
      if (box && ![0, 1, 2].every((i) => { const d = size[i] ?? 0, lo = from[i] + Math.min(0, d), hi = from[i] + Math.max(0, d) + 1, h = i === 1 ? 0 : e.width / 2; return e.pos[i] - h < hi && e.pos[i] + (i === 1 ? e.height : h) > lo; })) continue;
      let ok = true; for (const t of tests) if (!t(e, w, c)) { ok = false; break; } if (!ok) continue;
      out.push(e); if (!sort && out.length >= limit) break;
    }
    if (sort === 'random') { for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(w.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } } else if (sort) { const s = sort === 'furthest' ? -1 : 1; out.sort((a, b) => s * (dist2(a.pos, from) - dist2(b.pos, from))); }
    return out.length > limit ? out.slice(0, limit) : out;
  };
}
/** Whoever a score belongs to: entities, a name that is nobody's, or * for all. */
const holders = (text, v) => { if (text === '*') return (w) => w.holders(); if (text[0] !== '@') return (w) => [w.players.find((p) => p.name === text) || text]; return selector(text, v); };

// ------------------------------------------------------------------------------- words
/** A text component as the game reads it in this version: written directly, or as JSON inside a string. */
export function component(x, v) { if (typeof x === 'string' && v.text !== 'snbt') { try { return JSON.parse(x); } catch { return x; } } return x; }
const readText = (src, v) => { if (v.text !== 'snbt') { try { return JSON.parse(src); } catch { /* an old, looser spelling */ } } return readNbt(src, 'extended'); };
const LOOK = ['color', 'bold', 'italic', 'underlined', 'strikethrough', 'obfuscated'];
/** Flat runs of text. Scores, names and stored values are filled in on the way. */
export function runs(x, w, c, look = {}, out = []) {
  if (x === null || x === undefined) return out;
  if (typeof x !== 'object') { if (String(x)) out.push({ t: String(x), ...look }); return out; }
  if (Array.isArray(x)) { if (!x.length) return out; const first = x[0], mine = first && typeof first === 'object' && !Array.isArray(first) ? { ...look, ...pick(first) } : look; runs(first, w, c, look, out); for (const y of x.slice(1)) runs(y, w, c, mine, out); return out; }
  const mine = { ...look, ...pick(x) }, put = (t) => { if (String(t ?? '')) out.push({ t: String(t), ...mine }); };
  if (x.text !== undefined) put(x.text); else if (x.score) { const n = x.score.name === '*' ? c.self : x.score.name[0] === '@' ? selector(x.score.name, w.v)(w, c)[0] : w.players.find((p) => p.name === x.score.name) || x.score.name; if (n) put(w.score(n, x.score.objective)); } else if (x.selector) put(selector(x.selector, w.v)(w, c).map((e) => e.name || e.type).join(', ')); else if (x.keybind) put(x.keybind.replace(/^key\./, '')); else if (x.translate !== undefined) { const parts = x.with || []; let n = 0; const text = w.words?.(x.translate) ?? x.fallback ?? x.translate; for (const piece of String(text).split(/(%(?:\d+\$)?s)/)) { const m = piece.match(/^%(?:(\d+)\$)?s$/); if (m) runs(parts[m[1] ? m[1] - 1 : n++], w, c, mine, out); else put(piece); } } else if (x.nbt) { const p = readPath(x.nbt, 'extended'), from = x.storage ? w.storage.get(x.storage) : x.entity ? w.dataOf(selector(x.entity, w.v)(w, c)[0]) : null; if (from) for (const y of getPath(from, p)) if (x.interpret) runs(component(y, w.v), w, c, mine, out); else put(typeof y === 'object' ? JSON.stringify(y) : y); }
  for (const y of x.extra || []) runs(y, w, c, mine, out);
  return out;
}
const pick = (x) => { const o = {}; for (const k of LOOK) if (x[k] !== undefined) o[k] = k === 'color' ? x[k] : !!x[k] && x[k] !== 'false'; return o; };

// ------------------------------------------------------------------------------- /data and /execute store
/** Block states changed their keys in 26.3. Inside the preview they always have the older ones, so a running game survives the change. */
const STATE = /^(block_state|BlockState|carriedBlockState|inBlockState|DisplayState)$/, stateKey = (k, above) => (STATE.test(above || '') ? { id: 'Name', properties: 'Properties' }[k] || k : k);
export function oldState(x) { if (!x || typeof x !== 'object') return x; for (const k in x) if (STATE.test(k) && x[k] && typeof x[k] === 'object') { const s = x[k]; if (typeof s.id === 'string' && !s.Name) { s.Name = s.id; delete s.id; } if (s.properties) { s.Properties = s.properties; delete s.properties; } } return x; }
/** Something /data can read and write. */
function holder(a, v) {
  const kind = a.next();
  if (kind === 'storage') { const id = a.next(); return { kind, get: (w) => { const s = w.storage.get(id); return s ? [s] : []; }, edit: (w, c, fn) => { let s = w.storage.get(id); if (!s) w.storage.set(id, (s = {})); return fn(s); } }; }
  if (kind === 'entity') { const who = selector(a.next(), v); return { kind, get: (w, c) => { const e = who(w, c)[0]; return e ? [w.dataOf(e)] : []; }, edit: (w, c, fn) => { const e = who(w, c)[0]; if (!e || e.player) return 0; return w.editEntity(e, fn); } }; }
  if (kind === 'block') { const at = cell(a); return { kind, get: (w, c) => { const d = w.blockData(at(c)); return d ? [d] : []; }, edit: (w, c, fn) => w.editBlock(at(c), fn) }; }
  throw new Unknown(`/data ${kind}`);
}
const path = (a, v) => readPath(a.next(), v.snbt, stateKey);
const wrapState = (p, x) => (STATE.test(p.at(-1)?.key || '') ? oldState({ block_state: x }).block_state : oldState(x));
const amount = (x) => (typeof x === 'number' ? x : typeof x === 'string' ? x.length : Array.isArray(x) ? x.length : x && typeof x === 'object' ? Object.keys(x).length : 0);

function data(a, v) {
  const what = a.next(), h = holder(a, v);
  if (what === 'get') { if (a.done) return (w, c) => (h.get(w, c).length ? 1 : null); const p = path(a, v), k = a.done ? 1 : Number(a.next()); return (w, c) => { const d = h.get(w, c)[0], x = d && getPath(d, p); return x?.length ? Math.floor(amount(x[0]) * k) : null; }; }
  if (what === 'merge') { const n = oldState(readNbt(a.rest(), v.snbt)); return (w, c) => h.edit(w, c, (d) => mergeInto(d, n)) || null; }
  if (what === 'remove') { const p = path(a, v); return (w, c) => (h.get(w, c)[0] ? h.edit(w, c, (d) => removePath(d, p)) || null : null); }
  if (what !== 'modify') throw new Unknown(`/data ${what}`);
  const p = path(a, v), how = a.next(), at = how === 'insert' ? Number(a.next()) : how, src = a.next(); let from;
  if (src === 'value') { const x = wrapState(p, readNbt(a.rest(), v.snbt)); from = () => [x]; } else if (src === 'from' || src === 'string') { const o = holder(a, v), q = a.done ? [] : path(a, v), cut = src === 'string' ? [Number(a.done ? 0 : a.next()), a.done ? undefined : Number(a.next())] : null; from = (w, c) => { const d = o.get(w, c)[0]; let l = d ? getPath(d, q) : []; if (cut) l = l.map((x) => String(x).slice(cut[0], cut[1])); return l; }; } else throw new Unknown(`/data modify ${src}`);
  return (w, c) => { const l = from(w, c); if (!l.length) return null; return h.edit(w, c, (d) => (how === 'set' ? setPath(d, p, l.at(-1)) : how === 'merge' ? getPath(d, p).reduce((n, o) => n + l.reduce((m, x) => m + mergeInto(o, x), 0), 0) || (getPath(d, p).length ? 0 : setPath(d, p, l.at(-1))) : insertPath(d, p, at, l))) || null; };
}

function store(a, v) {
  const result = a.next() === 'result', to = a.next(), pick2 = (ok, n) => (result ? (ok ? n : 0) : ok ? 1 : 0);
  if (to === 'score') { const who = holders(a.next(), v), o = a.next(); return (w, c) => { const list = who(w, c); return (ok, n) => { for (const e of list) w.setScore(e, o, pick2(ok, n)); }; }; }
  if (to === 'bossbar') { const id = a.next(), k = a.next(); return (w) => (ok, n) => { const b = w.bars.get(id); if (b) b[k] = pick2(ok, n); }; }
  a.i--; const h = holder(a, v), p = path(a, v); a.next(); const k = Number(a.next());
  return (w, c) => (ok, n) => { h.edit(w, c, (d) => setPath(d, p, pick2(ok, n) * k)); };
}

/** How often a condition is true: 0 is no. */
function condition(a, v) {
  const kind = a.next();
  if (kind === 'entity') { const who = selector(a.next(), v); return (w, c) => who(w, c).length; }
  if (kind === 'score') {
    const A = holders(a.next(), v), o = a.next(), op = a.next(), one = (w, c, H, x) => { const e = H(w, c)[0]; return e === undefined ? undefined : w.score(e, x); };
    if (op === 'matches') { const r = range(a.next()); return (w, c) => (inRange(one(w, c, A, o), r) ? 1 : 0); }
    const B = holders(a.next(), v), o2 = a.next(), F = { '=': (x, y) => x === y, '<': (x, y) => x < y, '<=': (x, y) => x <= y, '>': (x, y) => x > y, '>=': (x, y) => x >= y }[op]; if (!F) throw new Unknown(`comparing with ${op}`);
    return (w, c) => { const x = one(w, c, A, o), y = one(w, c, B, o2); return x !== undefined && y !== undefined && F(x, y) ? 1 : 0; };
  }
  if (kind === 'data') { const h = holder(a, v), p = path(a, v); return (w, c) => { const d = h.get(w, c)[0]; return d ? getPath(d, p).length : 0; }; }
  if (kind === 'block') { const at = cell(a), want = blockTest(a.next(), v); return (w, c) => (want(w, at(c)) ? 1 : 0); }
  if (kind === 'loaded') { cell(a); return () => 1; }
  if (kind === 'dimension') { const d = bare(a.next()); return () => (d === 'overworld' ? 1 : 0); }
  if (kind === 'biome') { cell(a); const d = bare(a.next()); return () => (d === 'plains' ? 1 : 0); }
  throw new Unknown(`if ${kind}`);
}
/** `stone`, `#wool`, `lever[powered=true]{…}` */
export function blockTest(text, v) {
  const m = text.match(/^([^[{]+)(?:\[([^\]]*)\])?(\{.*\})?$/); if (!m) throw new Unknown(`the block ${text}`); const id = bare(m[1]), want = (m[2] || '').split(',').filter(Boolean).map((x) => x.split('=').map((y) => y.trim())), nbt = m[3] && readNbt(m[3], v.snbt);
  if (id[0] === '#') { const t = bare(id.slice(1)); if (!/^(air|wool|buttons|signs|planks|logs|slabs|stairs|doors)$/.test(t)) throw new Unknown(`the block tag #${t}`); return (w, p) => { const [b] = w.blockAt(p); return t === 'air' ? /(^|_)air$/.test(b) : t === 'logs' ? /_(log|wood|stem|hyphae)$/.test(b) : b.endsWith(`_${t.replace(/s$/, '')}`); }; }
  return (w, p) => { const [b, st] = w.blockAt(p); return b === id && want.every(([k, x]) => st[k] === x) && (!nbt || fits(nbt, w.blockData(p) || {})); };
}

const RELATIONS = { target: (e) => e.target, attacker: (e) => e.attacker, vehicle: (e) => e.vehicle, passengers: (e) => e.passengers, controller: (e) => e.passengers[0], origin: (e) => e.origin, owner: (e) => e.owner, leasher: () => null };
function execute(a, v) {
  const steps = [];
  while (!a.done) {
    const word = a.next();
    if (word === 'run') { const leaf = compile(a.rest(), v); return finish(steps, leaf); }
    if (word === 'as') { const who = selector(a.next(), v); steps.push((w, c) => who(w, c).map((e) => ({ ...c, self: e }))); } else if (word === 'at') { const who = selector(a.next(), v); steps.push((w, c) => who(w, c).map((e) => ({ ...c, pos: [...e.pos], rot: [...e.rot], anchor: 'feet' }))); } else if (word === 'positioned') { if (a.peek() === 'as') { a.next(); const who = selector(a.next(), v); steps.push((w, c) => who(w, c).map((e) => ({ ...c, pos: [...e.pos], anchor: 'feet' }))); } else if (a.peek() === 'over') { a.next(); a.next(); steps.push((w, c) => [{ ...c, pos: [c.pos[0], w.top(c.pos), c.pos[2]] }]); } else { const p = position(a); steps.push((w, c) => [{ ...c, pos: p(c), anchor: 'feet' }]); } } else if (word === 'rotated') { if (a.peek() === 'as') { a.next(); const who = selector(a.next(), v); steps.push((w, c) => who(w, c).map((e) => ({ ...c, rot: [...e.rot] }))); } else { const r = rotation(a); steps.push((w, c) => [{ ...c, rot: r(c) }]); } } else if (word === 'facing') {
      const eye = (c) => [c.pos[0], c.pos[1] + (c.anchor === 'eyes' && c.self ? c.self.eye : 0), c.pos[2]];
      if (a.peek() === 'entity') { a.next(); const who = selector(a.next(), v), eyes = a.next() === 'eyes'; steps.push((w, c) => who(w, c).map((e) => ({ ...c, rot: facing(eye(c), [e.pos[0], e.pos[1] + (eyes ? e.eye : 0), e.pos[2]]) }))); } else { const p = position(a); steps.push((w, c) => [{ ...c, rot: facing(eye(c), p(c)) }]); }
    } else if (word === 'align') { const ax = a.next(); steps.push((w, c) => [{ ...c, pos: c.pos.map((n, i) => (ax.includes('xyz'[i]) ? Math.floor(n) : n)) }]); } else if (word === 'anchored') { const an = a.next(); steps.push((w, c) => [{ ...c, anchor: an }]); } else if (word === 'in') { const d = bare(a.next()); if (d !== 'overworld') throw new Unknown('other dimensions'); } else if (word === 'summon') { const id = bare(a.next()); steps.push((w, c) => [{ ...c, self: w.summon(id, c.pos, {}, c) }]); } else if (word === 'on') { const r = RELATIONS[a.next()]; if (!r) throw new Unknown('this relation'); steps.push((w, c) => { const e = c.self && r(c.self); return (Array.isArray(e) ? e : e ? [e] : []).filter((x) => x.alive).map((x) => ({ ...c, self: x })); }); } else if (word === 'store') { const s = store(a, v); steps.push((w, c) => [{ ...c, stores: [...(c.stores || []), s(w, c)] }]); } else if (word === 'if' || word === 'unless') {
      const yes = word === 'if', f = condition(a, v); if (a.done) return finish(steps, (w, c) => { const n = f(w, c); return yes ? n || null : n ? null : 1; }); steps.push((w, c) => (!!f(w, c) === yes ? [c] : []));
    } else throw new Unknown(`execute ${word}`);
  }
  throw new Unknown('an /execute that does nothing');
}
function finish(steps, leaf) {
  return (w, c0) => {
    let list = [{ ...c0, stores: null }];
    for (const s of steps) { if (list.length === 1) list = s(w, list[0]); else { const next = []; for (const c of list) for (const x of s(w, c)) next.push(x); list = next; } if (!list.length) return null; }
    let n = null; for (const c of list) { const r = leaf(w, c); if (c.stores) for (const s of c.stores) s(r !== null, r ?? 0); if (r !== null) n = list.length === 1 ? r : (n ?? 0) + 1; }
    return n;
  };
}

// ------------------------------------------------------------------------------- the commands
const many = (list, fn) => { let n = 0; for (const e of list) if (fn(e) !== false) n++; return n || null; };
const OPS = { '=': (x, y) => y, '+=': (x, y) => x + y, '-=': (x, y) => x - y, '*=': (x, y) => Math.imul(x, y), '/=': (x, y) => (y ? Math.floor(x / y) : x), '%=': (x, y) => (y ? ((x % y) + y) % y : x), '<': Math.min, '>': Math.max };
function scoreboard(a, v) {
  if (a.next() === 'objectives') {
    const what = a.next();
    if (what === 'add') { const o = a.next(), crit = a.next(), name = a.done ? o : readText(a.rest(), v); return (w, c) => { if (w.objectives.has(o)) return null; w.objectives.set(o, { criteria: crit, name: runs(name, w, c), scores: new Map() }); return w.objectives.size; }; }
    if (what === 'remove') { const o = a.next(); return (w) => { for (const s in w.slots) if (w.slots[s] === o) delete w.slots[s]; return w.objectives.delete(o) ? w.objectives.size : null; }; }
    if (what === 'setdisplay') { const slot = a.next().replace(/^belowName$/, 'below_name'), o = a.done ? null : a.next(); return (w) => { if (o && !w.objectives.has(o)) return null; if (w.slots[slot] === (o ?? undefined)) return null; if (o) w.slots[slot] = o; else delete w.slots[slot]; return 0; }; }
    if (what === 'modify') { const o = a.next(), k = a.next(); if (k !== 'displayname') return (w) => (w.objectives.has(o) ? 0 : null); const name = readText(a.rest(), v); return (w, c) => { const x = w.objectives.get(o); if (!x) return null; x.name = runs(name, w, c); return 0; }; }
    if (what === 'list') return (w) => w.objectives.size; throw new Unknown(`/scoreboard objectives ${what}`);
  }
  const what = a.next();
  if (what === 'list') return (w) => w.holders().length;
  const who = holders(a.next(), v), o = a.done ? null : a.next();
  if (what === 'reset') return (w, c) => many(who(w, c), (e) => w.resetScore(e, o));
  if (what === 'get') return (w, c) => { const e = who(w, c)[0]; return e === undefined ? null : w.score(e, o) ?? null; };
  if (what === 'enable') return (w, c) => (w.objectives.has(o) ? many(who(w, c), () => true) : null);
  if (what === 'operation') { const f = a.next(), B = holders(a.next(), v), o2 = a.next(); if (f !== '><' && !OPS[f]) throw new Unknown(`the operation ${f}`); return (w, c) => { if (!w.objectives.has(o) || !w.objectives.has(o2)) return null; let sum = 0, any = false; const from = B(w, c); for (const e of who(w, c)) { let x = w.score(e, o) ?? 0; for (const b of from) { const y = w.score(b, o2) ?? 0; if (f === '><') { w.setScore(b, o2, x); x = y; } else x = OPS[f](x, y); } w.setScore(e, o, x); sum += x; any = true; } return any && from.length ? sum : null; }; }
  if (!['set', 'add', 'remove'].includes(what)) throw new Unknown(`/scoreboard players ${what}`);
  const n = Number(a.next());
  return (w, c) => { if (!w.objectives.has(o)) return null; let sum = 0, any = false; for (const e of who(w, c)) { const x = what === 'set' ? n : (w.score(e, o) ?? 0) + (what === 'add' ? n : -n); w.setScore(e, o, x); sum += x; any = true; } return any ? sum : null; };
}
function teleport(a, v) {
  const move = (x) => /^[~^\d.+-]/.test(x); let who = (w, c) => (c.self ? [c.self] : []);
  if (!move(a.peek()) && a.left > 1) who = selector(a.next(), v);
  if (!move(a.peek())) { const to = selector(a.next(), v); return (w, c) => { const d = to(w, c)[0]; return d ? many(who(w, c), (e) => { w.move(e, [...d.pos], [...d.rot]); }) : null; }; }
  const at = position(a); if (a.done) return (w, c) => { const p = at(c); return many(who(w, c), (e) => { w.move(e, [...p]); }); };
  if (a.peek() === 'facing') { a.next(); let to; if (a.peek() === 'entity') { a.next(); const t = selector(a.next(), v), eyes = a.peek() === 'eyes'; to = (w, c) => { const d = t(w, c)[0]; return d && [d.pos[0], d.pos[1] + (eyes ? d.eye : 0), d.pos[2]]; }; } else { const p = position(a); to = (w, c) => p(c); } return (w, c) => { const p = at(c), t = to(w, c); return t ? many(who(w, c), (e) => { w.move(e, [...p], facing([p[0], p[1] + (e.player ? e.eye : 0), p[2]], t)); }) : null; }; }
  const r = rotation(a); return (w, c) => { const p = at(c), q = r(c); return many(who(w, c), (e) => { w.move(e, [...p], [...q]); }); };
}
function title(a, v) {
  const who = selector(a.next(), v), what = a.next();
  if (what === 'clear' || what === 'reset') return (w, c) => many(who(w, c), (e) => { e.title = null; if (what === 'reset') e.times = [10, 70, 20]; });
  if (what === 'times') { const t = [a.next(), a.next(), a.next()].map((x) => Math.round(parseFloat(x) * ({ s: 20, d: 24000 }[x.at(-1)] || 1))); return (w, c) => many(who(w, c), (e) => { e.times = t; }); }
  const text = readText(a.rest(), v); return (w, c) => many(who(w, c), (e) => { const r = runs(text, w, { ...c, self: e }); if (what === 'actionbar') e.bar = { runs: r, at: w.time }; else if (what === 'subtitle') e.sub = r; else e.title = { runs: r, at: w.time, times: e.times }; });
}
const CMD = {
  execute, data, scoreboard, tp: teleport, teleport, title,
  say: (a) => { const t = a.rest(); return (w, c) => { w.tell(w.players, [{ t: `[${c.self ? c.self.name || c.self.type : '@'}] ${t.replace(/@[asepn](\[[^\]]*\])?/g, (s) => { try { return selector(s, w.v)(w, c).map((e) => e.name || e.type).join(', '); } catch { return s; } })}` }]); return 1; }; },
  me: (a) => { const t = a.rest(); return (w, c) => { w.tell(w.players, [{ t: `* ${c.self?.name || '@'} ${t}` }]); return 1; }; },
  tellraw: (a, v) => { const who = selector(a.next(), v), text = readText(a.rest(), v); return (w, c) => many(who(w, c), (e) => { w.tell([e], runs(text, w, { ...c, self: e })); }); },
  tag: (a, v) => { const who = selector(a.next(), v), what = a.next(); if (what === 'list') return (w, c) => who(w, c).reduce((n, e) => n + e.tags.size, 0) || null; const t = a.next(); return (w, c) => many(who(w, c), (e) => (what === 'add' ? w.addTag(e, t) : w.removeTag(e, t))); },
  kill: (a, v) => { const who = a.done ? (w, c) => (c.self ? [c.self] : []) : selector(a.next(), v); return (w, c) => many(who(w, c), (e) => { w.kill(e); }); },
  summon: (a, v) => { const id = bare(a.next()), at = a.done ? (c) => c.pos : position(a), n = a.done ? {} : oldState(readNbt(a.rest(), v.snbt)); return (w, c) => (w.summon(id, at(c), n, c) ? 1 : null); },
  setblock: (a, v) => { const at = cell(a), b = a.next(), how = a.done ? 'replace' : a.next(); return (w, c) => (w.setBlock(at(c), b, { how, v }) ? 1 : null); },
  fill: (a, v) => { const A = cell(a), B = cell(a), b = a.next(), how = a.done ? 'replace' : a.next(), only = how === 'replace' && !a.done ? blockTest(a.next(), v) : null; return (w, c) => { const p = A(c), q = B(c), lo = p.map((n, i) => Math.min(n, q[i])), hi = p.map((n, i) => Math.max(n, q[i])); if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 32768) return null; let n = 0; for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (let x = lo[0]; x <= hi[0]; x++) { const edge = x === lo[0] || x === hi[0] || y === lo[1] || y === hi[1] || z === lo[2] || z === hi[2]; if (only && !only(w, [x, y, z])) continue; if (!edge && how === 'outline') continue; if (w.setBlock([x, y, z], !edge && how === 'hollow' ? 'air' : b, { how: how === 'keep' ? 'keep' : 'replace', v })) n++; } return n || null; }; },
  clone: (a) => { const A = cell(a), B = cell(a), T = cell(a), how = a.done ? 'replace' : a.next(); return (w, c) => { const p = A(c), q = B(c), t = T(c), lo = p.map((n, i) => Math.min(n, q[i])), hi = p.map((n, i) => Math.max(n, q[i])), all = []; if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 32768) return null; for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const b = w.blockText([x, y, z]); if (how !== 'masked' || b !== 'air') all.push([[t[0] + x - lo[0], t[1] + y - lo[1], t[2] + z - lo[2]], b]); } return all.reduce((n, [at, b]) => n + (w.setBlock(at, b, {}) ? 1 : 0), 0) || null; }; },
  gamemode: (a, v) => { const m = a.next(), who = a.done ? (w, c) => (c.self ? [c.self] : []) : selector(a.next(), v); return (w, c) => many(who(w, c), (e) => { if (!e.player || e.mode === m) return false; e.mode = m; return true; }); },
  effect: (a, v) => {
    const what = a.next(), who = a.done ? (w, c) => (c.self ? [c.self] : []) : selector(a.next(), v);
    if (what === 'clear') { const id = a.done ? null : bare(a.next()); return (w, c) => many(who(w, c), (e) => (id ? e.effects.delete(id) : e.effects.size ? (e.effects.clear(), true) : false)); }
    const id = bare(a.next()), s = a.done ? '30' : a.next(), amp = a.done ? 0 : Number(a.next()), still = !a.done && a.next() === 'true'; return (w, c) => many(who(w, c), (e) => w.effect(e, id, s === 'infinite' ? Infinity : Number(s) * 20, amp, still));
  },
  damage: (a, v) => { const who = selector(a.next(), v), n = Number(a.next()), type = a.done ? 'generic' : bare(a.next()), rel = a.done ? null : a.next(), by = rel === 'by' ? selector(a.next(), v) : null; return (w, c) => many(who(w, c), (e) => w.hurt(e, n, type, by?.(w, c)[0])); },
  playsound: (a, v) => { const id = bare(a.next()); if (!a.done) a.next(); const who = a.done ? (w, c) => (c.self ? [c.self] : []) : selector(a.next(), v), at = a.done ? (c) => c.pos : position(a), vol = a.done ? 1 : Number(a.next()), pitch = a.done ? 1 : Number(a.next()), min = a.done ? 0 : Number(a.next()); return (w, c) => { const p = at(c); return many(who(w, c), (e) => { const far = Math.sqrt(dist2(e.pos, p)), reach = Math.max(1, vol) * 16, loud = far <= reach ? Math.min(1, vol) * (1 - far / reach) : min; if (loud <= 0) return false; w.event({ k: 'sound', id, to: e, volume: loud, pitch }); return true; }); }; },
  stopsound: (a) => { a.rest(); return (w) => { w.event({ k: 'hush' }); return 1; }; },
  particle: (a, v) => {
    let id = bare(a.next()), o = null; const br = id.indexOf('{'); if (br > 0) { o = readNbt(id.slice(br), v.snbt); id = id.slice(0, br); } else if (v.items !== 'components') { if (id === 'dust') o = { color: [a.next(), a.next(), a.next()].map(Number), scale: Number(a.next()) }; else if (/^(block|falling_dust|block_marker)$/.test(id)) o = { block_state: a.next() }; else if (id === 'dust_color_transition') { o = { from_color: [a.next(), a.next(), a.next()].map(Number), scale: Number(a.next()), to_color: [a.next(), a.next(), a.next()].map(Number) }; } }
    const at = a.done ? (c) => c.pos : position(a), d = a.left >= 3 ? [a.next(), a.next(), a.next()].map((x) => Number(String(x).replace(/^~/, '')) || 0) : [0, 0, 0], speed = a.done ? 0 : Number(a.next()), n = a.done ? 0 : Number(a.next()); if (!a.done) a.next(); const who = a.done ? null : selector(a.next(), v);
    return (w, c) => { const to = who ? who(w, c) : w.players; if (!to.length) return null; w.event({ k: 'puff', id, o, at: at(c), d, speed, n, to }); return to.length; };
  },
  random: (a) => { const what = a.next(), r = range(a.next()); return (w) => { const n = r[0] + Math.floor(w.random() * (r[1] - r[0] + 1)); if (what === 'roll') w.tell(w.players, [{ t: `@ rolled ${n} (from ${r[0]} to ${r[1]})` }]); return n; }; },
  bossbar: (a, v) => {
    const what = a.next(); if (what === 'list') return (w) => w.bars.size; const id = a.next();
    if (what === 'add') { const t = readText(a.rest(), v); return (w, c) => { if (w.bars.has(id)) return null; w.bars.set(id, { name: runs(t, w, c), color: 'white', style: 'progress', value: 0, max: 100, players: new Set(), visible: true }); return w.bars.size; }; }
    if (what === 'remove') return (w) => (w.bars.delete(id) ? w.bars.size : null);
    const k = a.next(); if (what === 'get') return (w) => { const b = w.bars.get(id); return b ? (k === 'players' ? b.players.size : k === 'visible' ? +b.visible : b[k]) : null; };
    if (k === 'players') { const who = a.done ? () => [] : selector(a.next(), v); return (w, c) => { const b = w.bars.get(id); if (!b) return null; b.players = new Set(who(w, c).filter((e) => e.player)); return b.players.size; }; }
    if (k === 'name') { const t = readText(a.rest(), v); return (w, c) => { const b = w.bars.get(id); if (!b) return null; b.name = runs(t, w, c); return 0; }; }
    const x = a.next(), n = k === 'visible' ? x === 'true' : k === 'value' || k === 'max' ? Number(x) : x; return (w) => { const b = w.bars.get(id); if (!b || b[k] === n) return null; b[k] = n; return typeof n === 'number' ? n : 0; };
  },
  attribute: (a, v) => { const who = selector(a.next(), v), id = bare(a.next()).replace(/^(generic|player|zombie)\./, ''), what = a.next(), sub = what === 'get' ? null : a.next(); if (what === 'get') return (w, c) => { const e = who(w, c)[0]; return e ? Math.floor(w.attr(e, id)) : null; }; if (what !== 'base') return (w, c) => (who(w, c).length ? 1 : null); if (sub === 'set') { const n = Number(a.next()); return (w, c) => { const e = who(w, c)[0]; if (!e) return null; e.attrs[id] = n; return 1; }; } if (sub === 'reset') return (w, c) => { const e = who(w, c)[0]; if (!e) return null; delete e.attrs[id]; return 1; }; return (w, c) => { const e = who(w, c)[0]; return e ? Math.floor(w.attr(e, id)) : null; }; },
  give: (a, v) => { const who = selector(a.next(), v), it = item(a.next(), v), n = a.done ? 1 : Number(a.next()); return (w, c) => many(who(w, c), (e) => { if (!e.player) return false; w.give(e, { ...it, count: n }); return true; }); },
  clear: (a, v) => { const who = a.done ? (w, c) => (c.self ? [c.self] : []) : selector(a.next(), v), it = a.done ? null : item(a.next(), v), max = a.done ? Infinity : Number(a.next()); return (w, c) => { let n = 0; for (const e of who(w, c)) n += w.take(e, it?.id, max); return n || null; }; },
  item: (a, v) => { if (a.next() !== 'replace' || a.next() !== 'entity') throw new Unknown('this form of /item'); const who = selector(a.next(), v), slot = a.next(); if (a.next() !== 'with') throw new Unknown('/item … from'); const it = item(a.next(), v); return (w, c) => many(who(w, c), (e) => { w.equip(e, slot, it); }); },
  experience: (a, v) => { const what = a.next(), who = selector(a.next(), v); if (what === 'query') { const k = a.next(); return (w, c) => { const e = who(w, c)[0]; return e ? (k === 'levels' ? e.level : e.xp) : null; }; } const n = Number(a.next()), k = a.done ? 'points' : a.next(); return (w, c) => many(who(w, c), (e) => { if (!e.player) return false; if (k === 'levels') e.level = Math.max(0, (what === 'set' ? 0 : e.level) + n); else e.xp = Math.max(0, (what === 'set' ? 0 : e.xp) + n); return true; }); },
  team: (a, v) => { const what = a.next(), id = a.done ? '' : a.next(); if (what === 'add') return (w) => (w.teams.has(id) ? null : (w.teams.set(id, {}), w.teams.size)); if (what === 'remove') return (w) => (w.teams.delete(id) ? w.teams.size : null); if (what === 'join' || what === 'leave') { const who = what === 'leave' ? selector(id, v) : a.done ? (w, c) => (c.self ? [c.self] : []) : selector(a.next(), v); return (w, c) => many(who(w, c), (e) => { e.team = what === 'join' ? id : null; }); } if (what === 'modify') { const k = a.next(), x = a.rest(); return (w) => { const t = w.teams.get(id); if (!t) return null; t[k] = x; return 1; }; } return () => 0; },
  weather: (a) => { const k = a.next(); return (w) => { w.weather = k; return 1; }; },
  time: (a) => { const what = a.next(); if (what === 'query') return (w) => w.day % 24000; const x = a.next(), n = { day: 1000, noon: 6000, night: 13000, midnight: 18000 }[x] ?? Math.round(parseFloat(x) * ({ s: 20, d: 24000 }[x.at(-1)] || 1)); return (w) => { w.day = what === 'set' ? n : w.day + n; return w.day % 24000; }; },
  gamerule: (a) => { const k = bare(a.next()), x = a.done ? null : a.next(); return (w) => { if (x !== null) w.rules.set(k, x); const y = w.rules.get(k); return y === 'true' ? 1 : y === 'false' ? 0 : Number(y) || 0; }; },
  ride: (a, v) => { const who = selector(a.next(), v), what = a.next(), on = what === 'mount' ? selector(a.next(), v) : null; return (w, c) => { const e = who(w, c)[0], to = on?.(w, c)[0]; if (!e || (on && !to)) return null; w.ride(e, to || null); return 1; }; },
  spreadplayers: (a, v) => { const x = a.next(), z = a.next(), gap = Number(a.next()), max = Number(a.next()); a.next(); const who = selector(a.next(), v), at = (s, i, c) => (s[0] === '~' ? c.pos[i] + Number(s.slice(1) || 0) : Number(s)); void gap; return (w, c) => many(who(w, c), (e) => { const p = [at(x, 0, c) + (w.random() * 2 - 1) * max, 0, at(z, 2, c) + (w.random() * 2 - 1) * max]; p[1] = w.top(p); w.move(e, p); }); },
};
const nothing = (a) => { a.rest(); return () => 1; };
Object.assign(CMD, { xp: CMD.experience, forceload: nothing, difficulty: nothing, spawnpoint: nothing, setworldspawn: nothing, defaultgamemode: nothing, worldborder: nothing, recipe: nothing, advancement: nothing, 'save-all': nothing, list: (a) => { a.rest(); return (w) => w.players.length; }, seed: nothing, msg: (a, v) => { const who = selector(a.next(), v), t = a.rest(); return (w, c) => many(who(w, c), (e) => { w.tell([e], [{ t: `${c.self?.name || '@'} whispers to you: ${t}`, color: 'gray', italic: true }]); }); } });
CMD.tell = CMD.w = CMD.msg;
function item(text, v) {
  const br = text.search(/[[{]/), id = bare(br < 0 ? text : text.slice(0, br)); let name = null, model = null; const rest = br < 0 ? '' : text.slice(br);
  if (rest[0] === '[') { const s = split(rest.slice(1, -1).replace(/,/g, (m, i, all) => { void all; return m; }))[0] && componentsOf(rest.slice(1, -1), v); name = s?.custom_name ?? s?.item_name ?? null; model = s?.item_model ?? null; } else if (rest[0] === '{') { const n = readNbt(rest.replace(/\[.*$/, (m) => m), v.snbt); name = n.display?.Name ?? null; }
  return { id: model ? bare(model) : id, real: id, name: name === null ? null : component(name, v) };
}
/** `a=1,b={…}` inside the brackets of an item */
function componentsOf(text, v) { const out = {}; let depth = 0, quote = '', from = 0; for (let i = 0; i <= text.length; i++) { const c = text[i]; if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; } if (i === text.length || (c === ',' && !depth)) { const s = text.slice(from, i), k = s.indexOf('='); if (k > 0) try { out[bare(s.slice(0, k).trim())] = readNbt(s.slice(k + 1), v.snbt); } catch { /* shown without it */ } from = i + 1; } else if (c === '"' || c === "'") quote = c; else if (c === '{' || c === '[') depth++; else if (c === '}' || c === ']') depth--; } return out; }

/** @returns (world, {self, pos, rot, anchor}) → the result, or null when the command fails
 *  @throws Unknown when the preview has no idea what this does */
export function compile(src, v) {
  const a = new Args(src.replace(/^\//, '').trim()); if (a.done) return () => null;
  const name = bare(a.next()), make = CMD[name]; if (!make) throw new Unknown(`/${name}`);
  return make(a, v);
}
export { copy };

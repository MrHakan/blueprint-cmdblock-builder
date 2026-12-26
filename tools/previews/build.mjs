// Turns the game's client into the small files the codex previews and the screen editor read.
//
//   node tools/previews/build.mjs <unpacked client jar> <dump.json from Dump.java>
//   node tools/previews/build.mjs <unpacked client jar> --specials <out.json>    what Dump.java should draw
import fs from 'node:fs';
import path from 'node:path';
import { readPng, writePng } from './png.mjs';

const [JAR, arg, extra] = process.argv.slice(2), A = path.join(JAR, 'assets/minecraft'), ROOT = new URL('../../', import.meta.url).pathname;
const json = (f) => JSON.parse(fs.readFileSync(path.join(A, f), 'utf8')), bare = (s) => String(s).replace(/^minecraft:/, '');
const names = (dir) => fs.readdirSync(path.join(A, dir), { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5).replaceAll('\\', '/')).sort();

// ---------------------------------------------------------------- items: what one looks like when nothing is going on
const specials = [], specialIndex = new Map();
const times = (a, b) => { const o = Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function matrix(t) {
  if (!t) return null; if (Array.isArray(t)) return [0, 1, 2, 3].flatMap((c) => [0, 1, 2, 3].map((r) => t[r * 4 + c]));
  const quat = (q) => { if (!q) q = [0, 0, 0, 1]; if (!Array.isArray(q)) { const s = Math.sin(q.angle / 2); q = [...q.axis.map((x) => x * s), Math.cos(q.angle / 2)]; } const [x, y, z, w] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1]; };
  const s = t.scale || [1, 1, 1], p = t.translation || [0, 0, 0]; return times(times(times([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...p, 1], quat(t.left_rotation)), [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1]), quat(t.right_rotation));
}
/** Moves everything a branch draws, unless the move is no move at all. */
function plain(m) {
  const at = matrix(m.transformation), list = branch(m); if (!at || at.every((x, i) => Math.abs(x - (i % 5 ? 0 : 1)) < 1e-6)) return list;
  return list.map((o) => ({ ...o, at: (o.at ? times(at, o.at) : at).map((x) => Math.round(x * 1e4) / 1e4) }));
}
function branch(m) {
  const t = bare(m.type || 'model');
  switch (t) {
    case 'model': return [{ model: bare(m.model), tints: m.tints?.map(tint) }];
    case 'composite': return m.models.flatMap(plain);
    case 'condition': return plain(m.on_false);
    case 'select': return plain(m.fallback || m.cases[0].model);
    case 'range_dispatch': return plain(m.entries?.length && /compass|time/.test(m.property) ? m.entries[0].model : m.fallback || m.entries[0].model);
    case 'special': { const k = JSON.stringify(m.model); if (!specialIndex.has(k)) { specialIndex.set(k, specials.length); specials.push(m.model); } return [{ special: specialIndex.get(k) }]; }
    default: return [];
  }
}
function tint(t) {
  switch (bare(t.type)) {
    case 'constant': return num(t.value);
    case 'grass': return 'grass';
    case 'potion': return 'potion';
    default: return num(t.default ?? t.value ?? 0xffffff);
  }
}
const num = (v) => (Array.isArray(v) ? v.reduce((n, x) => n * 256 + Math.round(x * 255), 0) : v) & 0xffffff;
const items = Object.fromEntries(names('items').map((id) => [id, plain(json(`items/${id}.json`).model)]));
if (arg === '--specials') { fs.writeFileSync(extra, JSON.stringify(specials)); process.exit(0); }
const dump = JSON.parse(fs.readFileSync(arg));

// ---------------------------------------------------------------- blocks and the models they use
const models = {}, used = new Set();
function model(name) {
  name = bare(name); if (name in models || /^builtin\//.test(name)) return; models[name] = null;
  const m = json(`models/${name}.json`), out = {};
  if (m.parent) { out.p = bare(m.parent); model(m.parent); }
  if (m.textures) out.t = Object.fromEntries(Object.entries(m.textures).map(([k, x]) => { const s = bare(typeof x === 'object' ? x.sprite : x); if (!s.startsWith('#')) used.add(s); return [k, s]; }));
  if (m.elements) out.e = m.elements.map((e) => {
    const o = { a: e.from, b: e.to, f: Object.fromEntries(Object.entries(e.faces).map(([d, f]) => [d[0], Object.fromEntries(Object.entries({ t: f.texture, uv: f.uv, r: f.rotation, c: f.cullface?.[0], i: f.tintindex }).filter(([, x]) => x !== undefined && x !== -1))])) };
    if (e.rotation) o.r = e.rotation; if (e.shade === false) o.s = 0; if (e.light_emission) o.l = e.light_emission; return o;
  });
  models[name] = out;
}
const pick = (v) => { const x = Array.isArray(v) ? v : [v]; return x.map((m) => { model(m.model); const o = [bare(m.model), m.x || 0, m.y || 0, m.uvlock ? 1 : 0, m.z || 0]; while (o.length > 1 && !o.at(-1)) o.pop(); return o; }); };
const states = {};
for (const id of names('blockstates')) {
  const b = json(`blockstates/${id}.json`);
  states[id] = b.multipart ? { m: b.multipart.map((p) => (p.when ? { w: p.when, a: pick(p.apply) } : { a: pick(p.apply) })) } : { v: Object.fromEntries(Object.entries(b.variants).map(([k, v]) => [k, pick(v)])) };
}
for (const list of Object.values(items)) for (const p of list) if (p.model) model(p.model);
for (const x of ['block/water_still', 'block/water_flow', 'block/lava_still', 'block/lava_flow']) used.add(x);

// ---------------------------------------------------------------- one sheet for every block and item texture
const sheet = [], anim = [];
for (const name of [...used].sort()) {
  const f = path.join(A, 'textures', `${name}.png`); if (!fs.existsSync(f)) { console.log('no texture', name); continue; }
  const im = readPng(fs.readFileSync(f)); let fw = im.w, fh = im.h, meta = null;
  if (fs.existsSync(`${f}.mcmeta`)) { meta = JSON.parse(fs.readFileSync(`${f}.mcmeta`)).animation || null; if (meta) { fw = meta.width || im.w; fh = meta.height || Math.min(im.w, im.h); if (!meta.width && !meta.height) fh = im.w; } }
  let flags = 0; for (let i = 3; i < fw * fh * 4; i += 4) { const a = im.data[i]; if (a < 255) flags |= 2; if (a > 12 && a < 243) flags |= 1; }
  const s = { name, im, w: fw, h: fh, flags }; sheet.push(s);
  if (meta && im.h > fh) { const order = (meta.frames || Array.from({ length: im.h / fh }, (_, i) => i)).map((x) => (typeof x === 'object' ? [x.index, x.time] : [x, meta.frametime || 1])); s.first = order[0][0]; anim.push({ s, order, blend: !!meta.interpolate }); }
}
function place(list, w, get) { let x = 0, y = 0, row = 0; for (const s of [...list].sort((a, b) => get(b)[1] - get(a)[1] || get(b)[0] - get(a)[0])) { const [sw, sh] = get(s).map((n) => Math.ceil(n / 16) * 16); if (x + sw > w) { x = 0; y += row; row = 0; } s.at = [x, y]; x += sw; row = Math.max(row, sh); } return y + row; }
const blit = (to, im, sx, sy, w, h, dx, dy) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = ((sy + y) * im.w + sx + x) * 4, b = ((dy + y) * to.w + dx + x) * 4; for (let c = 0; c < 4; c++) to.data[b + c] = im.data[a + c]; } };
const W = 1024, H = place(sheet, W, (s) => [s.w, s.h]), atlas = { w: W, h: H, data: new Uint8ClampedArray(W * H * 4) };
for (const s of sheet) blit(atlas, s.im, 0, (s.first || 0) * s.h, s.w, s.h, ...s.at);
const sprites = Object.fromEntries(sheet.sort((a, b) => (a.name < b.name ? -1 : 1)).map((s) => [s.name, [s.at[0] / 16, s.at[1] / 16, ...(s.flags || s.w !== 16 || s.h !== 16 ? [s.flags] : []), ...(s.w !== 16 || s.h !== 16 ? [s.w, s.h] : [])]]));
const strips = anim.map((a) => ({ ...a, w: a.s.im.w, h: a.s.im.h })), SH = (() => { const spot = strips.map((s) => ({ s, w: s.w, h: s.h })); const h = place(spot, 1024, (o) => [o.w, o.h]); spot.forEach((o) => { o.s.at = o.at; }); return h; })();
const film = { w: 1024, h: SH, data: new Uint8ClampedArray(1024 * SH * 4) }; for (const s of strips) blit(film, s.s.im, 0, 0, s.w, s.h, ...s.at);
const same = (o) => o.every((x, i) => x[0] === i && x[1] === o[0][1]);
const frames = Object.fromEntries(strips.map((s) => [s.s.name, [s.at[0], s.at[1], same(s.order) ? s.order.length : s.order, same(s.order) ? s.order[0][1] : 0]]));

const D3 = path.join(ROOT, 'assets/3d'), out3 = path.join(ROOT, 'data/3d'); for (const d of [D3, out3]) fs.mkdirSync(d, { recursive: true });
const write = (f, o) => { const t = typeof o === 'string' || Buffer.isBuffer(o) ? o : JSON.stringify(o); fs.writeFileSync(f, t); console.log(path.relative(ROOT, f), (t.length / 1024).toFixed(0), 'kB'); };
write(path.join(D3, 'sheet.png'), writePng(atlas)); write(path.join(D3, 'moving.png'), writePng(film));

// tints: one entry per block, or per state where they differ. Redstone is a scale of 16.
const tints = {}, wire = [];
for (const [k, v] of Object.entries(dump.tints)) { if (k.startsWith('redstone_wire[')) { wire[Number(k.match(/power=(\d+)/)[1])] = v[0]; continue; } tints[k] = v; }
tints.redstone_wire = wire;
// states that only differ in ways that do not show are listed once
const special = {}; for (const [k, v] of Object.entries(dump.blocks)) { const id = k.split('[')[0]; (special[id] ??= {})[k.slice(id.length + 1, -1)] = v; }
for (const id of Object.keys(special)) { const all = Object.entries(special[id]), props = all[0][0] ? all[0][0].split(',').map((x) => x.split('=')[0]) : []; for (const p of props) { const by = new Map(); let ok = true; for (const [k, v] of Object.entries(special[id])) { const kk = k.split(',').filter((x) => !x.startsWith(`${p}=`)).join(','), j = JSON.stringify(v); if (by.has(kk) && by.get(kk) !== j) { ok = false; break; } by.set(kk, j); } if (ok) special[id] = Object.fromEntries([...by].map(([k, j]) => [k, JSON.parse(j)])); } }
for (const list of Object.values(items)) for (const p of list) if (p.special !== undefined) p.special = dump.items[p.special];

// ---------------------------------------------------------------- shapes drawn by code: entities and special blocks
const skins = new Set(['entity/player/wide/alex']);   // the second player of the game preview
const shape = (s) => ({ m: s.m.filter((m) => m.v.length).map((m) => { const t = m.t ? m.t.replace(/^textures\/|\.png$/g, '') : ''; if (t) skins.add(t); const o = { t, v: m.v }; if (m.c !== undefined) o.c = m.c; if (m.b) o.b = 1; if (m.g) o.g = 1; return o; }), ...(s.blocks ? { blocks: s.blocks } : {}) });
const entities = Object.fromEntries(Object.entries(dump.entities).filter(([k]) => !k.includes('@')).map(([k, s]) => [k, shape(s)])), shapes = dump.shapes.map(shape);
// how they hold themselves: only the corners move, so only the corners are kept, in 1/500 of a block
const poses = {}, single = (m) => { const u = new Set(); for (let i = 3; i < m.v.length; i += 5) u.add(m.v[i]); return u.size > 1 || !m.t; };
for (const [k, s] of Object.entries(dump.entities)) { const [id, name] = k.split('@'); if (!name) continue; const group = name.replace(/\d+$/, ''), p = (poses[id] ??= {}), at = Number(name.slice(group.length)) || 0; (p[group] ??= [])[at] = s.m.filter((m) => m.v.length).map((m) => ({ ...m, t: m.t || '' })).filter(single).map((m) => m.v.filter((x, i) => i % 5 < 3).map((x) => Math.round(x * 500))); if (s.hand) (p.hand ??= {})[name] = s.hand; }
fs.rmSync(path.join(out3, 'pose'), { recursive: true, force: true }); fs.mkdirSync(path.join(out3, 'pose'), { recursive: true });
for (const [id, p] of Object.entries(poses)) { const base = dump.entities[id].m.filter((m) => m.v.length).filter((m) => single({ ...m, t: m.t || '' })); for (const [n, list] of Object.entries(p)) if (n !== 'hand') for (const one of list) if (one.length !== base.length || one.some((v, i) => v.length !== (base[i].v.length / 5) * 3)) throw new Error(`${id} ${n} is drawn in another way than when it stands still`); write(path.join(out3, 'pose', `${id}.json`), p); }
for (const s of Object.values(entities)) { s.m = s.m.filter((m) => { const u = new Set(); for (let i = 3; i < m.v.length; i += 5) u.add(m.v[i]); return u.size > 1 || !m.t; }); }
const pack = (s) => { for (const m of s.m) m.v = m.v.map((x, i) => (i % 5 < 3 ? Math.round(x * 1000) : Math.round(x * 4096))); return s; };
Object.values(entities).forEach(pack); shapes.forEach(pack);
write(path.join(out3, 'models.json'), { sprites, frames, models, states, items, tints, special, solid: dump.solid, potions: dump.potions, effects: dump.effects });
write(path.join(out3, 'entities.json'), { entities, shapes });
fs.rmSync(path.join(D3, 'skin'), { recursive: true, force: true });
let bytes = 0; for (const t of skins) { const to = path.join(D3, 'skin', `${t}.png`); fs.mkdirSync(path.dirname(to), { recursive: true }); const f = path.join(A, 'textures', `${t}.png`); if (!fs.existsSync(f)) { console.log('no texture', t); continue; } const b = writePng(readPng(fs.readFileSync(f))); bytes += b.length; fs.writeFileSync(to, b); }
console.log(skins.size, 'skins', (bytes / 1024).toFixed(0), 'kB;', sheet.length, 'sprites', W, 'x', H, ';', Object.keys(models).length, 'models;', Object.keys(items).length, 'items');

// ---------------------------------------------------------------- the screen: the game's font and the pieces of its interface
const GUI = path.join(A, 'textures/gui'), hud = [], put = (name, file, cut) => { const im = readPng(fs.readFileSync(file)); hud.push({ name, im, x: 0, y: 0, w: im.w, h: im.h, ...cut }); };
for (const c of ['pink', 'blue', 'red', 'green', 'yellow', 'purple', 'white']) for (const p of ['background', 'progress']) put(`bar/${c}_${p}`, path.join(GUI, `sprites/boss_bar/${c}_${p}.png`));
for (const n of [6, 10, 12, 20]) for (const p of ['background', 'progress']) put(`bar/notched_${n}_${p}`, path.join(GUI, `sprites/boss_bar/notched_${n}_${p}.png`));
for (const n of ['hotbar', 'hotbar_selection', 'crosshair', 'experience_bar_background', 'food_empty', 'food_full', 'food_half', 'heart/container', 'heart/full', 'heart/half', 'heart/absorbing_full', 'heart/absorbing_half', 'heart/frozen_full', 'heart/frozen_half', 'air', 'air_bursting', 'armor_empty', 'armor_half', 'armor_full', 'locator_bar_background', 'locator_bar_dot/default_0', 'locator_bar_dot/default_1', 'crosshair_attack_indicator_background', 'crosshair_attack_indicator_progress', 'experience_bar_progress']) put(n, path.join(GUI, `sprites/hud/${n}.png`));
for (const n of ['background', 'frame']) put(`tooltip/${n}`, path.join(GUI, `sprites/tooltip/${n}.png`));
for (const f of fs.readdirSync(path.join(GUI, 'signs'))) put(`sign/${f.slice(0, -4)}`, path.join(GUI, 'signs', f));
put('book', path.join(GUI, 'book.png'), { w: 192, h: 192 });
const HH = (() => { const spots = hud.map((s) => ({ s, w: s.w + 1, h: s.h + 1 })); let x = 0, y = 0, row = 0; for (const o of spots.sort((a, b) => b.h - a.h || b.w - a.w)) { if (x + o.w > 512) { x = 0; y += row; row = 0; } o.s.at = [x, y]; x += o.w; row = Math.max(row, o.h); } return y + row; })();
const hudSheet = { w: 512, h: HH, data: new Uint8ClampedArray(512 * HH * 4) }; for (const s of hud) blit(hudSheet, s.im, s.x, s.y, s.w, s.h, ...s.at);
const fonts = json('font/include/default.json').providers.map((p) => { const im = readPng(fs.readFileSync(path.join(A, 'textures', bare(p.file)))), rows = p.chars.map((r) => [...r]); return { p, im, rows, cw: im.w / rows[0].length, ch: im.h / rows.length }; });
const glyphs = {}, FW = Math.max(...fonts.map((f) => f.im.w)), fontSheet = { w: FW, h: fonts.reduce((n, f) => n + f.im.h, 0), data: null }; fontSheet.data = new Uint8ClampedArray(FW * fontSheet.h * 4);
let fy = 0; for (const f of fonts) {
  blit(fontSheet, f.im, 0, 0, f.im.w, f.im.h, 0, fy);
  f.rows.forEach((r, j) => r.forEach((c, i) => { if (c === '\0' || c in glyphs) return; let w = 0; for (let x = f.cw - 1; x >= 0 && !w; x--) for (let y = 0; y < f.ch; y++) if (f.im.data[((j * f.ch + y) * f.im.w + i * f.cw + x) * 4 + 3]) { w = x + 1; break; } glyphs[c] = [i * f.cw, fy + j * f.ch, w, f.ch, 7 - f.p.ascent]; }));
  fy += f.im.h;
}
fs.mkdirSync(path.join(ROOT, 'assets/screen'), { recursive: true });
write(path.join(ROOT, 'assets/screen/font.png'), writePng(fontSheet)); write(path.join(ROOT, 'assets/screen/hud.png'), writePng(hudSheet));
write(path.join(ROOT, 'data/screen.json'), { glyphs, hud: Object.fromEntries(hud.map((s) => [s.name, [...s.at, s.w, s.h]])) });

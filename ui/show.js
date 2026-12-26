// Draws a running world: ground and blocks in chunks, display entities, mobs, particles, and on top of it the
// chat, titles and bars. Whatever goes to the graphics card is counted here and given back here.
import { Film, shift, turnX, turnY, all } from './stage.js';
import { gridMesh, times, Mesh } from './viewer.js';
import { Moment, clamp } from '../core/book/stage.js';
import { PARTICLES, heightOf, particleOf } from '../core/book/particles.js';
import { shapeAt, placeAt, chunk } from '../core/sim/world.js';
import { runs } from '../core/sim/commands.js';

const D = Math.PI / 180, FAR = 64, FOV = 1.22, bare = (id) => String(id).replace(/^minecraft:/, '');
const UNSEEN = /^(marker|interaction|area_effect_cloud|.*_display)$/, moving = (g, now) => now < g.at + g.over;
const HANDLE = /sword|_axe|pickaxe|shovel|_hoe|mace|stick|bone|blaze_rod|spear/;
/** translation · left rotation · scale · right rotation */
function matrix(s) {
  if (s.m) { const m = s.m; return [0, 1, 2, 3].flatMap((c) => [0, 1, 2, 3].map((r) => m[r * 4 + c])); }
  const spin = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
  const l = spin(s.l); l[12] = s.t[0]; l[13] = s.t[1]; l[14] = s.t[2]; const [a, b, c] = s.s; for (let i = 0; i < 3; i++) { l[i] *= a; l[4 + i] *= b; l[8 + i] *= c; }
  return s.r[0] || s.r[1] || s.r[2] ? times(l, spin(s.r)) : l;
}
const mirrored = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
const mix = (a, b, k) => [16, 8, 0].reduce((n, s) => n | (Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s), 0), hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
/** Breaks runs of text into rows no wider than `room`. */
function rowsOf(F, list, room) {
  const rows = [[]]; let w = 0;
  for (const r of list) for (const piece of r.t.split(/(\n| +)/)) { if (!piece) continue; if (piece === '\n') { rows.push([]); w = 0; continue; } const run = { ...r, t: piece }, n = F.width([run]); if (w && w + n > room && piece.trim()) { rows.push([]); w = 0; } rows.at(-1).push(run); w += n; }
  return rows;
}

export class Show extends Film {
  /** @param o.states block → its states in the newest version */
  constructor(viewer, { canvas, states }) {
    super(viewer, { scene: {}, canvas, value: null, states }); Object.assign(this, { world: null, me: null, behind: false, chunks: new Map(), texts: new Map(), sparks: [], bolts: [], trips: new WeakMap(), part: 0, seen: 0, hover: null, bg: '' });
    const show = this; viewer.fixed = { get eye() { return show.eye(); }, get yaw() { return Math.PI - show.me.rot[0] * D; }, get pitch() { return show.me.rot[1] * D; }, fov: FOV, get fog() { return show.fog || [0.7, 0.82, 1, 1]; }, far: FAR };
  }
  async load() { await this.tools(); await this.viewer.texture('particles', this.S).ready; return this; }
  start() { const v = this.viewer; this.gone = false; this.stale = true; v.film = this; v.spin = false; if (!this.mesh) { this.mesh = { lo: [-1, 0, -1], hi: [1, 2, 1], moving: new Set() }; v.moving = []; } v.mesh = this.world ? this.mesh : null; v.draw(); }
  watch(world, me) { if (world !== this.world) { this.dropChunks(); this.sparks = []; this.bolts = []; this.trips = new WeakMap(); this.hover = null; if (world) for (const b of world.blocks.values()) world.changed.add(chunk(b.at)); } this.world = world; this.me = me; this.was = me && [...me.pos]; this.viewer.mesh = world ? this.mesh : null; }
  step() { return false; }

  // ---- letting go
  dropChunks() { for (const c of this.chunks.values()) this.viewer.drop(c.parts); this.chunks.clear(); if (this.ground) this.viewer.drop(this.ground.parts); this.ground = null; }
  /** Gives everything on the graphics card back. The world itself goes on where it was when this is started again. */
  drop() {
    super.drop(); this.dropChunks(); this.mesh = null; const gl = this.viewer.gl; for (const t of this.texts.values()) gl.deleteTexture(t.id); this.texts.clear(); if (this.card) { this.viewer.drop([this.card]); this.card = null; }
    if (this.world) for (const b of this.world.blocks.values()) this.world.changed.add(chunk(b.at));
  }
  restore() { this.made.clear(); this.batch = this.card = this.ground = null; this.chunks.clear(); this.texts.clear(); if (this.world) for (const b of this.world.blocks.values()) this.world.changed.add(chunk(b.at)); this.viewer.draw(); }
  /** What has not been on screen for a while makes room. */
  sweep() {
    const old = this.seen - 600, gl = this.viewer.gl; if (this.made.size > 260) for (const [k, m] of this.made) if ((m.seen ??= this.seen) < old) { if (m.parts) this.viewer.drop(m.parts); this.made.delete(k); }
    if (this.texts.size > 96) for (const [k, t] of this.texts) if (t.used < old) { gl.deleteTexture(t.id); this.texts.delete(k); } if (this.whole.size > 2000) this.whole.clear();
  }
  /** How much lives on the graphics card, for the tests. */
  get load3d() { return { chunks: this.chunks.size, shapes: this.made.size, texts: this.texts.size, sparks: this.sparks.length }; }

  // ---- time
  /** Takes note of what a tick has brought. */
  tick() {
    const w = this.world, now = w.time;
    for (const e of w.entities) { if (UNSEEN.test(e.type)) continue; const t = this.trips.get(e); if (!t) { this.trips.set(e, { far: 0, x: e.pos[0], z: e.pos[2], go: 0 }); continue; } const d = Math.hypot(e.pos[0] - t.x, e.pos[2] - t.z); t.x = e.pos[0]; t.z = e.pos[2]; if (d < 2) { t.far += d; t.go += (Math.min(1, d / 0.12) - t.go) * 0.4; } }
    for (const e of w.events) if (e.k === 'puff') { if (!e.to || e.to.includes(this.me)) this.spark(e, now); } else if (e.k === 'bolt') this.bolts.push({ at: e.at, born: now }); else if (e.k === 'break') this.spark({ id: 'poof', at: [e.at[0], e.at[1] + 0.5, e.at[2]], d: [0.25, 0.25, 0.25], n: 6 }, now);
    if (now % 20 === 0) { this.sparks = this.sparks.filter((p) => now - p.born < p.life); this.sweep(); } if (this.bolts.length) this.bolts = this.bolts.filter((b) => now - b.born < 8); this.stale = true;
  }
  spark(e, now) {
    const p = particleOf(e.id); if (!p) return; const n = Math.min(48, Math.max(1, e.n || 1)), rgb = e.o?.color ?? e.o?.from_color, tint = rgb === undefined ? undefined : typeof rgb === 'number' ? rgb & 0xffffff : rgb.slice(0, 3).reduce((a, x) => (a << 8) | Math.round(clamp(x) * 255), 0), drop = heightOf(PARTICLES[p.name]);
    const g = () => { const a = Math.random() || 1e-6; return Math.sqrt(-2 * Math.log(a)) * Math.cos(6.283 * Math.random()); };
    for (let i = 0; i < n; i++) { if (this.sparks.length > 500) this.sparks.shift(); this.sparks.push({ id: p.name, x: e.at[0] + g() * e.d[0], y: e.at[1] + g() * e.d[1] - drop, z: e.at[2] + g() * e.d[2], born: now, life: 130, seed: Math.floor(Math.random() * 1e6), plain: false, raw: true, scale: e.o?.scale ? clamp(e.o.scale, 0.2, 4) : 1, tint }); }
  }
  get now() { return this.world.time + this.part; }

  // ---- the eye
  feet() { const a = this.was, b = this.me.pos, k = this.part; return !a || Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 1.6 ? b : [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  look() { const y = this.me.rot[0] * D, p = this.me.rot[1] * D; return [-Math.sin(y) * Math.cos(p), -Math.sin(p), Math.cos(y) * Math.cos(p)]; }
  eye() { const f = this.feet(), e = [f[0], f[1] + this.me.eye, f[2]]; if (!this.behind) return e; const d = this.look(); let far = 0; while (far < 4 && !this.world.solid(e[0] - d[0] * (far + 0.4), e[1] - d[1] * (far + 0.4), e[2] - d[2] * (far + 0.4))) far += 0.25; return e.map((x, i) => x - d[i] * far); }
  /** Where the pointer points, from -1 to 1 across the canvas. */
  ray(x, y) { const c = this.viewer.canvas, f = this.look(), t = Math.tan(FOV / 2), a = Math.PI - this.me.rot[0] * D, p = this.me.rot[1] * D, r = [Math.cos(a), 0, -Math.sin(a)], u = [-Math.sin(a) * Math.sin(p), Math.cos(p), -Math.cos(a) * Math.sin(p)], k = (x * t * c.clientWidth) / c.clientHeight, d = f.map((n, i) => n + r[i] * k + u[i] * y * t), l = Math.hypot(...d); return d.map((n) => n / l); }

  // ---- what is there, for one moment
  at() {
    const w = this.world, now = this.now, s = new Moment(now), { me } = this; this.t = now;
    for (const e of w.entities) {
      if (UNSEEN.test(e.type) || (e === me && !this.behind) || !e.alive || e.mode === 'spectator' || e.effects.has('invisibility') || e.data.Invisible) continue;
      const { pos: [x, y, z], rot } = e === me ? { pos: this.feet(), rot: e.rot } : placeAt(e, now), t = this.trips.get(e), hurt = now - e.hurtAt < 10, scale = w.attr(e, 'scale');
      if (e.type === 'item') { const it = e.data.Item; if (it?.id) s.item(bare(it.id), x, y + 0.2 + Math.sin(now / 10 + e.n) * 0.06, z, { yaw: (now * 2.9 + e.n * 90) % 360, scale: 0.5 }); } else if (e.type === 'falling_block') s.block(this.stateOf(e.data.BlockState) || 'sand', x, y, z); else if (e.type === 'tnt') s.block('tnt', x, y, z, { white: Math.floor(now / 5) % 2 ? 0.6 : 0 }); else {
        const hold = e.player ? e.inv.get(e.slot)?.id : e.hand; s.mob(e.type, x, y, z, { yaw: rot[0], walk: t?.far || 0, stride: t?.go || 0, hurt, scale, hold, baby: !!e.data.IsBaby || e.data.Age < 0, white: e.effects.has('glowing') ? 0.35 : 0 }); s.things.at(-1).handle = hold ? HANDLE.test(hold) : undefined; if (e.player && e.name === 'Alex') s.things.at(-1).skin = 'alex';
      }
      if (e.player || (e.data.CustomName && e.data.CustomNameVisible)) { e.look ??= e.player ? [{ t: e.name }] : runs(e.data.CustomName, w, { self: e }); s.label('', x, y + e.height + 0.35, z, { runs: e.look }); }
    }
    for (const p of this.sparks) s.puffs.push({ ...p, age: now - p.born });
    for (const b of this.bolts) { let [x, , z] = b.at, y = b.at[1]; for (let i = 0; i < 12; i++) { const j = [x + Math.sin(b.born * 7 + i * 5.3) * 0.9, y + 2.4, z + Math.cos(b.born * 3 + i * 4.1) * 0.9]; s.line([x, y, z], j, 0xdfe6ff, 0.18 - i * 0.008); [x, y, z] = j; } }
    const h = this.hover; if (h?.block !== undefined && h.at && !h.entity && h.near) { const [x, y, z] = h.at, small = /_button$|^lever$/.test(h.id), e = 0.003; if (small) s.box([x + 0.3, y, z + 0.3], [x + 0.7, y + 0.2, z + 0.7], 0x000000, 0.01); else s.box([x - e, y - e, z - e], [x + 1 + e, y + 1 + e, z + 1 + e], 0x000000, 0.012); }
    // the sky of the hour
    const t = (((w.day % 24000) + 24000) % 24000) / 24000, up = Math.cos((t - 0.25) * 2 * Math.PI) * 2 + 0.5, day = clamp(up), wet = w.weather === 'clear' ? 0 : 0.45; this.day = day; s.light = 0.3 + 0.7 * day * (1 - wet * 0.35);
    const high = mix(mix(0x04050d, 0x78a7ff, day), 0x5a626e, wet), low = mix(mix(0x0b0e1c, 0xb9d2ff, day), 0x767d88, wet), k = 0.5 - Math.tan(me.rot[1] * D) / (2 * Math.tan(FOV / 2)), H = Math.round(k * 100); this.fog = [((low >> 16) & 255) / 255, ((low >> 8) & 255) / 255, (low & 255) / 255, 1];
    const bg = `linear-gradient(${hex(high)} ${H - 55}%, ${hex(low)} ${H}%)`; if (bg !== this.sky) this.viewer.canvas.style.background = this.sky = bg; if (w.weather !== 'clear') s.weather = { kind: 'rain', amount: 0.6 };
    this.mesh.lo = [me.pos[0] - 9, me.pos[1], me.pos[2] - 9]; this.mesh.hi = [me.pos[0] + 9, me.pos[1] + 7, me.pos[2] + 9]; return s;
  }
  stateOf(b) { const id = typeof b === 'string' ? b : b?.Name; if (!id) return null; const p = b.Properties; return p ? `${bare(id)}[${Object.entries(p).map((x) => x.join('=')).join(',')}]` : bare(id); }

  // ---- drawing
  /** One quad of grass per block, left out where the build has put something else. */
  lay(cx, cz) {
    const w = this.world, holes = new Set(), S = this.S; for (const b of w.blocks.values()) if (b.at[1] === -1) holes.add(`${b.at[0]},${b.at[2]}`);
    const key = `${w.ground}|${holes.size ? `${cx},${cz}|${[...holes].join(' ')}` : ''}`; if (this.ground?.key === key) return this.ground; if (this.ground) this.viewer.drop(this.ground.parts);
    const one = gridMesh(new Map([['0,-1,0', this.full(w.ground).text]]), S, this.shapes), src = [...one.parts.values()][0], mesh = new Mesh(), part = mesh.part(src.tex, 0, 0, 1); let top = 0; for (let i = 0; i < src.n; i++) if ([1, 9, 17, 25].every((o) => src.v[i * 32 + o] > -0.01)) top = i;
    const q = src.v.slice(top * 32, top * 32 + 32); for (let x = -FAR; x < FAR; x++) for (let z = -FAR; z < FAR; z++) { if (holes.size && holes.has(`${x + cx},${z + cz}`)) continue; for (let k = 0; k < 4; k++) { const o = k * 8; part.v.push(q[o] + x + 0.5, q[o + 1], q[o + 2] + z + 0.5, q[o + 3], q[o + 4], q[o + 5], q[o + 6], q[o + 7]); } part.n++; }
    return (this.ground = { key, parts: this.viewer.upload(mesh, S) });
  }
  build() {
    const w = this.world; if (!w.changed.size) return; const lists = new Map([...w.changed].map((k) => [k, new Map()])); w.changed.clear();
    for (const [at, b] of w.blocks) { if (b.id === 'air') continue; const l = lists.get(chunk(b.at)); if (l) { const id = this.known(b.id); if (id) l.set(at, this.full(Object.keys(b.st).length ? `${id}[${Object.entries(b.st).map((e) => e.join('=')).join(',')}]` : id).text); } }
    for (const [k, l] of lists) { const old = this.chunks.get(k); if (old) this.viewer.drop(old.parts); this.chunks.delete(k); if (!l.size) continue; const mesh = gridMesh(l, this.S, this.shapes); for (const t of mesh.moving) this.moves(t); this.chunks.set(k, { parts: this.viewer.upload(mesh, this.S), at: k.split(',').map((n) => Number(n) * 16 + 8) }); }
  }
  /** Before 1.13 some blocks had other names. */
  known(id) { return this.S.models.has(id) ? id : { grass: 'grass_block', wooden_button: 'oak_button', planks: 'oak_planks', wool: 'white_wool', stonebrick: 'stone_bricks', log: 'oak_log' }[id] || null; }

  more(s, late, eye) {
    const v = this.viewer, w = this.world, now = this.now, L = s.light, gl = v.gl, dir = this.look(), cx = Math.floor(this.me.pos[0] / 16) * 16, cz = Math.floor(this.me.pos[2] / 16) * 16; this.seen = w.time; v.yaw = v.fixed.yaw; v.pitch = v.fixed.pitch;
    this.build(); v.place(shift(cx, 0, cz), [L, L, L, 1]); for (const p of this.lay(cx, cz).parts) v.stamp(p);
    const mid = shift(0.5, 0, 0.5); v.place(mid, [L, L, L, 1]);
    for (const c of this.chunks.values()) { if (Math.hypot(c.at[0] - eye[0], c.at[1] - eye[2]) > FAR + 12) continue; for (const p of c.parts) if (p.blend) late.push(() => { v.place(mid, [L, L, L, 1]); v.stamp(p, true); }); else v.stamp(p); }
    const soft = [];
    for (const e of w.entities) {
      if (!e.morph) continue; const still = e.held && e.held.g === e.glide && e.held.m === e.morph && e.held.b === e.data.billboard; let base;
      const face = e.data.billboard; if (still) base = e.held.at; else { const { pos, rot } = placeAt(e, now), cam = [this.me.rot[0] - 180, -this.me.rot[1]], yaw = face === 'center' || face === 'vertical' ? cam[0] : rot[0], tilt = face === 'center' || face === 'horizontal' ? cam[1] : rot[1]; base = shift(...pos); if (yaw) base = times(base, turnY(-yaw)); if (tilt) base = times(base, turnX(tilt)); base = times(base, matrix(shapeAt(e, now))); e.held = moving(e.glide, now) || moving(e.morph, now) || now < e.morph.at || (face && face !== 'fixed') ? null : { g: e.glide, m: e.morph, b: face, at: base }; }
      const to = [base[12] - eye[0], base[13] - eye[1], base[14] - eye[2]], far = Math.hypot(...to); if (far > FAR || (far > 3 && to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2] < -1)) continue;
      const b = e.data.brightness, l = b ? 0.22 + 0.78 * Math.max(b.block ?? 0, (b.sky ?? 0) * this.day) / 15 : L, tint = [l, l, l, 1];
      if (e.type === 'text_display') { soft.push({ far, draw: () => this.sign(e, base, l) }); continue; }
      let key, at = base; if (e.type === 'item_display') { const id = e.data.item?.id; if (!id || bare(id) === 'air') continue; key = `item ${bare(id)}`; at = all(base, turnY(180), shift(-0.5, -0.5, -0.5)); } else { const t = this.stateOf(e.data.block_state); if (!t || t === 'air') continue; key = `block ${t}`; }
      const made = this.made.get(key); if (!made) { this.get(key).then(() => v.draw()); continue; } made.seen = this.seen; if (!made.parts) continue;
      const flip = mirrored(at), draw = (p, a) => { v.place(at, tint); if (flip) gl.frontFace(gl.CW); v.stamp(p, a); if (flip) gl.frontFace(gl.CCW); }; for (const p of made.parts) if (p.blend) soft.push({ far, draw: () => draw(p, true) }); else draw(p);
    }
    for (const t of s.things) { const m = this.made.get(this.key(t)); if (m) m.seen = this.seen; if (t.hold) { const k = `item ${t.hold}`, i = this.made.get(k); if (i) i.seen = this.seen; else this.get(k); } if (t.is === 'mob' && !this.made.has(`pose ${t.id}`)) this.get(`pose ${t.id}`); else if (t.is === 'mob') this.made.get(`pose ${t.id}`).seen = this.seen; }
    soft.sort((a, b) => b.far - a.far); for (const x of soft) late.push(x.draw);
  }

  /** A text display: its words are painted once and kept as a picture. */
  sign(e, base, l) {
    const v = this.viewer, gl = v.gl, d = e.data; e.look ??= runs(d.text, this.world, { self: e, pos: e.pos, rot: e.rot }); if (!e.look.length) return;
    const back = d.default_background ? 0x40000000 : d.background ?? 0x40000000, key = e.inked?.look === e.look ? e.inked.key : JSON.stringify([e.look, back, d.line_width, d.shadow, d.alignment]); e.inked = { look: e.look, key };
    let t = this.texts.get(key); if (!t) this.texts.set(key, (t = this.ink(e.look, back >>> 0, d))); t.used = this.seen;
    if (!this.card) { const m = new Mesh(), p = m.part('white', 1, 0, 0); m.quad(p, [1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0], [1, 1, 1, 0, 0, 0, 0, 1], 0xffffff, [1]); this.card = v.upload(m, this.S)[0]; }
    const o = d.text_opacity === undefined || d.text_opacity === -1 ? 1 : (d.text_opacity & 255) / 255, k = 0.025, [a, b] = [t.w * k, t.h * k]; v.place(times(base, [a, 0, 0, 0, 0, b, 0, 0, 0, 0, 1, 0, -a / 2, 0, 0, 1]), [l, l, l, o]); v.stamp({ ...this.card, tex: t }, true);
  }
  ink(list, back, d) {
    const F = this.F, gl = this.viewer.gl, rows = rowsOf(F, list, d.line_width ?? 200), wide = rows.map((r) => F.width(r)), w = Math.max(1, ...wide) + 1, h = rows.length * 10 + 1, k = Math.min(4, Math.max(1, Math.floor(1024 / Math.max(w, h)))), c = document.createElement('canvas'); c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.scale(k, k);
    const a = (back >>> 24) / 255; if (a) { g.fillStyle = `rgba(${(back >> 16) & 255},${(back >> 8) & 255},${back & 255},${a})`; g.fillRect(0, 0, w, h); }
    rows.forEach((r, i) => F.draw(g, r, d.alignment === 'left' ? 1 : d.alignment === 'right' ? w - wide[i] : Math.round((w - wide[i]) / 2), 1 + i * 10, { shadow: !!d.shadow, seed: 1 }));
    const id = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, id); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); c.width = c.height = 0;
    return { id, w, h, used: this.seen };
  }

  // ---- what the player sees on the glass
  words(s, m, W, H) {
    const names = s.labels.length > 0; if (!this.stale && !names && !this.named && this.glass === `${W},${H}`) return; this.stale = false; this.named = names; this.glass = `${W},${H}`;
    const c = this.canvas; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext('2d'), F = this.F, world = this.world, me = this.me, now = world.time; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = false;
    const k = Math.max(1, Math.round(Math.min(W / 400, H / 225) * 2) / 2), w = W / k, h = H / k, mid = Math.floor(w / 2); g.setTransform(k, 0, 0, k, 0, 0);
    for (const l of s.labels) { const X = m[0] * l.x + m[4] * l.y + m[8] * l.z + m[12], Y = m[1] * l.x + m[5] * l.y + m[9] * l.z + m[13], q = m[3] * l.x + m[7] * l.y + m[11] * l.z + m[15]; if (q <= 0.1 || q > 40) continue; const n = F.width(l.runs), x = Math.round((X / q + 1) * 0.5 * w - n / 2), y = Math.round((1 - (Y / q + 1) * 0.5) * h - 4); g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(x - 1, y - 1, n + 1, 10); F.draw(g, l.runs, x, y, { shadow: false }); }
    let y = 12 + Math.ceil((this.roof?.(91 * k) || 0) / k); for (const b of world.bars.values()) { if (!b.visible || !b.players.has(me)) continue; const x = mid - 91, n = Math.floor(clamp(b.value / b.max) * 182), notch = b.style !== 'progress'; F.draw(g, b.name, mid - Math.floor(F.width(b.name) / 2), y - 9); F.sprite(g, `bar/${b.color}_background`, x, y); if (notch) F.sprite(g, `bar/${b.style}_background`, x, y); if (n) { g.save(); g.beginPath(); g.rect(x, y, n, 5); g.clip(); F.sprite(g, `bar/${b.color}_progress`, x, y); if (notch) F.sprite(g, `bar/${b.style}_progress`, x, y); g.restore(); } y += 19; if (y > h / 2) break; }
    this.sidebar(g, F, w, h); if (me.mode !== 'spectator') this.belt(g, F, mid, h);
    const bar = me.bar, old = bar ? now - bar.at : 99; if (bar && old < 60) { g.globalAlpha = clamp((60 - old) / 20); F.draw(g, bar.runs, mid - Math.floor(F.width(bar.runs) / 2), h - 68); g.globalAlpha = 1; }
    const t = me.title; if (t) { const a = now - t.at, [i, st, o] = t.times; if (a > i + st + o) { me.title = null; me.sub = null; } else { g.globalAlpha = a < i ? clamp((a + 1) / (i + 1)) : a > i + st ? clamp(1 - (a - i - st) / Math.max(1, o)) : 1; g.save(); g.translate(mid, Math.floor(h / 2)); g.save(); g.scale(4, 4); F.draw(g, t.runs, -Math.floor(F.width(t.runs) / 2), -10); g.restore(); if (me.sub?.length) { g.scale(2, 2); F.draw(g, me.sub, -Math.floor(F.width(me.sub) / 2), 5); } g.restore(); g.globalAlpha = 1; } }
    let low = h - 48; const wide = Math.min(320, w - 8); for (let i = me.chat.length - 1; i >= 0 && low > h * 0.35; i--) { const l = me.chat[i], age = now - l.at; if (age > 200) break; const a = clamp((200 - age) / 20); g.globalAlpha = a; for (const row of rowsOf(F, l.runs, wide - 8).reverse()) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, low, wide, 9); F.draw(g, row, 4, low + 1); low -= 9; } g.globalAlpha = 1; }
    if (now - me.hurtAt < 8) { g.fillStyle = `rgba(200,0,0,${(0.22 * (8 - now + me.hurtAt)) / 8})`; g.fillRect(0, 0, w, h); } if (this.bolts.length) { g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, 0, w, h); }
    if (!me.alive) { g.fillStyle = 'rgba(110,10,10,.5)'; g.fillRect(0, 0, w, h); g.save(); g.translate(mid, h / 2 - 16); g.scale(2, 2); const r = [{ t: 'You Died!' }]; F.draw(g, r, -Math.round(F.width(r) / 2), 0); g.restore(); }
  }
  belt(g, F, mid, h) {
    const me = this.me; F.sprite(g, 'hotbar', mid - 91, h - 22); F.sprite(g, 'hotbar_selection', mid - 92 + me.slot * 20, h - 23);
    for (let i = 0; i < 9; i++) { const it = me.inv.get(i); if (!it) continue; const r = [{ t: it.id.split('_').map((x) => x[0]).join('').slice(0, 2).toUpperCase() }]; F.draw(g, r, mid - 91 + 11 + i * 20 - Math.floor(F.width(r) / 2), h - 17); if (it.count > 1) { const n = [{ t: String(it.count) }]; F.draw(g, n, mid - 91 + 20 + i * 20 - F.width(n), h - 10); } }
    if (me.mode === 'creative') return; F.sprite(g, 'experience_bar_background', mid - 91, h - 29); if (me.level) { const r = [{ t: String(me.level), color: '#80ff20' }]; F.draw(g, r, mid - Math.floor(F.width(r) / 2), h - 35); }
    const max = this.world.attr(me, 'max_health'), n = Math.min(20, Math.ceil(max / 2)); for (let i = n - 1; i >= 0; i--) { const x = mid - 91 + (i % 10) * 8, y = h - 39 - Math.floor(i / 10) * 10, have = me.hp - i * 2; F.sprite(g, 'heart/container', x, y); if (have > 0) F.sprite(g, `heart/${have >= 1.5 ? 'full' : 'half'}`, x, y); } for (let i = 0; i < 10; i++) { F.sprite(g, 'food_empty', mid + 82 - i * 8, h - 39); F.sprite(g, 'food_full', mid + 82 - i * 8, h - 39); }
  }
  sidebar(g, F, w, h) {
    const world = this.world, o = world.objectives.get(world.slots.sidebar); if (!o) return; const rows = [...o.scores].filter(([k]) => k[0] !== '#').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 15).map(([k, n]) => [[{ t: k }], [{ t: String(n), color: 'red' }]]); if (!rows.length) return;
    const wide = Math.max(F.width(o.name), ...rows.map(([a, b]) => F.width(a) + 8 + F.width(b))), left = w - wide - 3, bottom = Math.floor(h / 2) + Math.floor((rows.length * 9) / 3), top = bottom - rows.length * 9; g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(left - 2, top - 10, wide + 4, 9); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(left - 2, top - 1, wide + 4, rows.length * 9 + 1);
    F.draw(g, o.name, left + Math.floor((wide - F.width(o.name)) / 2), top - 9, { shadow: false }); rows.forEach(([a, b], i) => { F.draw(g, a, left, top + i * 9, { shadow: false }); F.draw(g, b, w - 3 - F.width(b), top + i * 9, { shadow: false }); });
  }
}

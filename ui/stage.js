// Plays the small animated scenes of the codex: mobs that walk, blocks that change, the game's particles,
// and hearts, chat and other words on top. What happens is written in core/book/; this file only draws it.
import { loadFile } from '../core/data.js';
import { readState } from '../core/model.js';
import { moment, clamp, heard } from '../core/book/stage.js';
import { stock, blockMesh, itemMesh, entityMesh, gridMesh, times } from './viewer.js';
import { GameFont, css } from './font.js';

const D = Math.PI / 180, STRIDE = 9.43 / 4;
export const turnY = (d) => { const c = Math.cos(d * D), s = Math.sin(d * D); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
export const turnX = (d) => { const c = Math.cos(d * D), s = Math.sin(d * D); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const turnZ = (d) => { const c = Math.cos(d * D), s = Math.sin(d * D); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
export const shift = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], grow = (s, y = s, z = s) => [s, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export const all = (...m) => m.reduce((a, b) => times(a, b)), hex = (c) => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
/** How items sit in a hand: held by the handle, flat, or as a block. From the game's item models. */
const HOLD = { handle: all(shift(0, 0.25, 0.03125), turnX(0), turnY(-90), turnZ(55), grow(0.85), shift(-0.5, -0.5, -0.5)), flat: all(shift(0, 0.1875, 0.0625), grow(0.55), shift(-0.5, -0.5, -0.5)), block: all(shift(0, 0.15625, 0), turnX(75), turnY(45), grow(0.375), shift(-0.5, -0.5, -0.5)) };

let font = null, sheet = null; const tracks = new Map(), poses = new Map();
const once = (map, key, get) => { if (!map.has(key)) map.set(key, get().catch((e) => { map.delete(key); throw e; })); return map.get(key); };

/** Opens up what tools/previews/DumpMotion.java wrote: steps become places, one number becomes many. */
function unpack(t) {
  const per = t.two ? 2 : 1, n = Math.floor(t.n / per), list = (v, plain, one = 1, steps) => { if (v === undefined) return () => plain * one; if (typeof v === 'number') return () => v * one; const o = new Float64Array(n); let sum = 0; for (let i = 0, k = 0; i < v.length; i++) { sum = steps ? sum + v[i] : v[i]; if (i % per === 0 && k < n) o[k++] = sum * one; } return (i) => o[i]; };
  return { t: t.t, n, uv: t.uv, q: t.q ? (i) => t.q.slice(i * per * 4, i * per * 4 + 4).map((x) => x / 100) : null, x: list(t.x, 0, 0.01, true), y: list(t.y, 0, 0.01, true), z: list(t.z, 0, 0.01, true), s: list(t.s, 0, 0.001), p: list(t.p, 0), c: list(t.c, 0xffffff), a: list(t.a, 100, 0.01), r: list(t.r, 0, D, true) };
}
const loadTrack = (id) => once(tracks, id, async () => { const takes = (await loadFile(`3d/motion/${id}.json`)).map((k) => k.map(unpack)); return (tracks.get(id).now = takes); });
const loadPose = (id) => once(poses, id, async () => { const p = await loadFile(`3d/pose/${id}.json`); return (poses.get(id).now = p); });
/** Mobs whose steps were recorded, and those that walk like one of them, only larger or smaller. */
export const POSED = new Set('bee cat chicken cow creeper enderman fox horse husk iron_golem phantom pig pillager player sheep skeleton spider villager wandering_trader warden witch wolf zombie zombified_piglin'.split(' '));
export const LIKE = { wither_skeleton: ['skeleton', 1.2], stray: ['skeleton', 1], drowned: ['zombie', 1], cave_spider: ['spider', 0.7], evoker: ['pillager', 1], vindicator: ['pillager', 1], mannequin: ['player', 1], mooshroom: ['cow', 1], ocelot: ['cat', 1.25], skeleton_horse: ['horse', 0.909], zombie_horse: ['horse', 0.909] };
/** For every corner of one mob the corner of the other that is in the same place, face by face: their faces come in another order. */
export function sameCorners(mine, theirs, k) {
  const at = (v, i) => [v[i * 5], v[i * 5 + 1], v[i * 5 + 2]], far = (a, b) => Math.max(...a.map((n, c) => Math.abs(n - b[c] * k)));
  return mine.map(({ v }) => { const out = []; for (let q = 0; q < v.length / 5; q += 4) { let best = null; theirs.forEach((t, layer) => { for (let r = 0; r < t.v.length / 5; r += 4) { const to = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => [far(at(v, q + i), at(t.v, r + j)), r + j]).sort((a, b) => a[0] - b[0])[0]), off = Math.max(...to.map((x) => x[0])); if (off < 20 && new Set(to.map((x) => x[1])).size === 4 && (!best || off < best.off)) best = { off, to: to.map((x) => [layer, x[1]]) }; } }); if (!best) return null; out.push(...best.to); } return out; });
}
const poseOf = (id, E) => (POSED.has(id) ? loadPose(id) : !LIKE[id] ? Promise.resolve(null) : once(poses, id, async () => {
  const [from, k] = LIKE[id], P = await loadPose(from), mine = E[id].m, theirs = E[from].m, same = sameCorners(mine, theirs, k), out = {};
  for (const [name, frames] of Object.entries(P)) out[name] = !Array.isArray(frames) ? frames : frames.map((f) => same.map((to, l) => to && to.flatMap(([m, j], i) => [0, 1, 2].map((c) => f[m][j * 3 + c] * k + mine[l].v[i * 5 + c] - theirs[m].v[j * 5 + c] * k))));
  return (poses.get(id).now = out);
}));
export const limits = async () => (sheet ??= await loadFile('3d/motion.json'));

export class Film {
  /** @param o.scene what core/book gives  @param o.canvas where words go  @param o.value what the reader chose  @param o.states block → its states, the usual one first */
  constructor(viewer, { scene, canvas, value, states }) { Object.assign(this, { viewer, scene, canvas, value, states, whole: new Map(), t: 0, playing: true, made: new Map(), grids: new Map(), drawn: '' }); }
  /** Models, letters and mob shapes, which every film needs. */
  async tools() { const [S, , F, E] = await Promise.all([stock(), limits(), (font ??= GameFont.load().catch((e) => { font = null; throw e; })), loadFile('3d/entities.json')]); Object.assign(this, { S, F, shapes: E.shapes, entities: E.entities }); }
  async load() {
    await this.tools(); const { S } = this;
    const want = new Set(), kinds = new Set(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], see = (x, y, z) => [x, y, z].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); }), end = this.scene.loop || 80;
    for (let t = 0; t < end; t += 3) { const s = this.at(t); if (s.face) want.add('mob elder_guardian'); for (const th of s.things) { want.add(this.key(th)); if (th.is === 'mob' && th.hold) want.add(`item ${th.hold}`); if (th.is === 'mob') want.add(`pose ${th.id}`); const h = th.is === 'mob' ? 1.7 * (th.scale || 1) : 0.6; if (!th.far) { see(th.x - 0.4, th.y, th.z - 0.4); see(th.x + 0.4, th.y + h, th.z + 0.4); } } for (const [k, b] of s.grid) { kinds.add(b); const [x, y, z] = k.split(',').map(Number); see(x - 0.5, y, z - 0.5); see(x + 0.5, y + 1, z + 0.5); } for (const p of s.puffs) want.add(`puff ${p.id}`); for (const l of s.labels) see(l.x, l.y + 0.3, l.z); }
    if (lo[0] > hi[0]) { see(-1, 0, -1); see(1, 2, 1); }
    const v = this.scene.view || {}; this.mesh = { lo: v.lo || lo, hi: v.hi || hi, moving: new Set() }; await Promise.all([...want].map((k) => this.get(k)));
    if (this.scene.particles) this.fit(); await Promise.all([...this.made.values()].flatMap((m) => m.parts || []).map((p) => p.tex.ready)); const skins = [...kinds].flatMap((b) => S.models.special(...this.full(b))).flatMap((p) => this.shapes[p.shape].m).map((m) => this.viewer.texture(m.t || 'white', S).ready); await Promise.all([...skins, this.viewer.texture('particles', S).ready]); return this;
  }
  /** Makes room for most of the particles, but not for every one that strays. */
  fit() {
    const at = [[], [], []]; for (let t = 0; t < 120; t += 4) for (const p of this.at(t).puffs) { const takes = tracks.get(p.id)?.now; if (!takes) continue; const w = p.plain ? 0 : (p.seed * 2.399) % 6.283, c = Math.cos(w), n = Math.sin(w); for (const k of takes[p.seed % takes.length]) { const i = Math.floor(p.age - k.t); if (i < 0 || i >= k.n || k.a(i) < 0.08) continue; const x = k.x(i), z = k.z(i), s = k.s(i); at[0].push(x * c + z * n - s, x * c + z * n + s); at[1].push(k.y(i) - s, k.y(i) + s); at[2].push(z * c - x * n - s, z * c - x * n + s); } }
    const { lo, hi } = this.mesh; at.forEach((l, i) => { if (!l.length) return; l.sort((a, b) => a - b); const far = i === 1 ? 5 : 2.4, out = i === 1 ? 0.97 : 0.9; hi[i] = Math.max(hi[i], Math.min(far, l[Math.floor(l.length * out)])); if (i !== 1) lo[i] = Math.min(lo[i], Math.max(-far, l[Math.floor(l.length * (1 - out))])); });
  }
  at(t) { return moment(this.scene, t, this.value); }
  start() { const v = this.viewer, w = this.scene.view || {}; v.film?.stop(); v.film = this; v.drop(v.parts); v.parts = []; v.spin = false; v.mesh = this.mesh; v.moving = []; this.home = { yaw: w.yaw ?? 0.55, pitch: w.pitch ?? 0.36 }; v.reset(this.home); if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.playing = false; this.t = this.scene.still ?? (this.scene.loop || 80) * 0.6; } v.draw(); }
  /** Lets go of the shapes. */
  drop() { this.gone = true; for (const m of [...this.made.values(), ...this.grids.values()]) if (m.parts) this.viewer.drop(m.parts); this.made.clear(); this.grids.clear(); if (this.batch) { const gl = this.viewer.gl; gl.deleteBuffer(this.batch.buf); gl.deleteVertexArray(this.batch.vao); this.batch = null; } }
  stop() { this.drop(); this.canvas.getContext('2d').clearRect(0, 0, this.canvas.width, this.canvas.height); }
  restore() { this.made.clear(); this.grids.clear(); this.batch = null; this.load().then(() => this.viewer.draw()); }
  set(value) { this.value = value; this.t = 0; this.viewer.draw(); }
  /** `this.sound`, when someone wants to hear the scene, is called with everything that starts to sound. */
  step(dt) { if (!this.playing) return false; const t = this.t; this.t += dt / 50; if (this.sound) for (const q of heard(this.scene, this.value, t, this.t)) this.sound(q); return true; }
  /** Is there anything to hear at all? */
  get audible() { return (this.loud ??= (() => { for (let t = 0; t < (this.scene.loop || 120); t += 2) if (heard(this.scene, this.value, t, t + 2).length) return true; return false; })()); }

  /** Scenes only name the states that matter. The rest are as usual. */
  full(text) { let r = this.whole.get(text); if (!r) { const [id, st] = readState(text), usual = Object.fromEntries(Object.entries(this.states(id) || {}).map(([k, x]) => [k, x[0]])); this.whole.set(text, (r = [id, { ...usual, ...st }])); r.text = `${id}[${Object.entries(r[1]).map((e) => e.join('=')).join(',')}]`; } return r; }

  // ---- shapes, made once each
  key(th) { return th.is === 'mob' ? `mob ${th.id}${th.baby ? '#baby' : ''}${th.skin ? `@${th.skin}` : ''}` : `${th.is} ${th.id}`; }
  async get(key) {
    if (this.made.has(key)) return this.made.get(key).wait; const o = {}; this.made.set(key, o); const [kind, id] = [key.slice(0, key.indexOf(' ')), key.slice(key.indexOf(' ') + 1)], gl = this.viewer.gl;
    return (o.wait = (async () => {
      if (kind === 'puff') return loadTrack(id); if (kind === 'pose') return poseOf(id, this.entities).catch(() => null);
      let mesh; if (kind === 'block') { mesh = await blockMesh(...this.full(id)); } else if (kind === 'item') mesh = await itemMesh(id); else { const [mob, skin] = id.split('@'); mesh = await entityMesh(mob.replace('#baby', ''), { baby: mob.endsWith('#baby') }); if (skin) for (const p of mesh.parts.values()) if (p.tex === 'entity/player/wide/steve') p.tex = `entity/player/wide/${skin}`; }
      if (!mesh || this.gone || this.made.get(key) !== o) return; for (const t of mesh.moving) this.moves(t); o.parts = this.viewer.upload(mesh, this.S, kind === 'mob' ? gl.DYNAMIC_DRAW : undefined); if (kind === 'mob') o.rest = o.parts.map((p) => p.v.slice());
    })().catch((e) => { console.error(key, e); }));
  }
  /** Fire and water keep moving. */
  moves(t) { if (this.mesh.moving.has(t)) return; this.mesh.moving.add(t); const s = this.S.raw.sprites[t]; (this.viewer.moving ??= []).push({ t, at: { x: s[0] * 16, y: s[1] * 16, w: s.length > 3 ? s[3] : 16, h: s.length > 3 ? s[4] : 16 }, f: this.S.raw.frames[t], last: -1 }); }
  gridOf(s) {
    const key = [...s.grid].map((e) => e.join('=')).join(';'); let g = this.grids.get(key); if (g) return g;
    if (this.grids.size > 160) { for (const old of this.grids.values()) this.viewer.drop(old.parts); this.grids.clear(); }
    const mesh = gridMesh(new Map([...s.grid].map(([at, b]) => [at, this.full(b).text])), this.S, this.shapes); for (const t of mesh.moving) this.moves(t); g = { parts: this.viewer.upload(mesh, this.S) }; this.grids.set(key, g); return g;
  }

  /** Bends a mob: between two of its recorded steps, and between that and standing still. */
  bend(th, made) {
    const P = poses.get(th.id)?.now, list = P?.[th.pose || (th.swing > 0 ? 'swing' : 'walk')]; if (!P || th.baby) return null;
    let k = 1, a, b, f, name; const base = th.pose && !['walk'].includes(th.pose) ? 1 : null;
    if (th.swing > 0 && !th.pose && P.swing) { const x = Math.min(5.999, th.swing * 6), i = Math.floor(x); [a, b, f] = [P.swing[i], P.swing[i + 1] || P.stand[0], x - i]; name = ['swing' + i, i < 5 ? 'swing' + (i + 1) : 'stand']; } else if (list) { const n = list.length, x = ((((th.walk || 0) / (STRIDE * (th.scale || 1))) * n) % n + n) % n, i = Math.floor(x); [a, b, f] = [list[i], list[(i + 1) % n], x - i]; k = base ?? Math.min(1, th.stride ?? (th.walk ? 1 : 0)); const g = th.pose || 'walk'; name = [n > 1 ? g + i : g, n > 1 ? g + ((i + 1) % n) : g]; }
    if (!a) return null; const gl = this.viewer.gl;
    made.parts.forEach((p, i) => { const from = made.order[i], A = a[from], B = b[from], v = p.v, r = made.rest[i]; if (!A) return; for (let j = 0, o = 0; j < A.length; j += 3, o += 8) for (let c = 0; c < 3; c++) v[o + c] = r[o + c] * (1 - k) + ((A[j + c] * (1 - f) + B[j + c] * f) / 500) * k; gl.bindBuffer(gl.ARRAY_BUFFER, p.buf); gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW); });
    made.bent = true; const H = P.hand; if (!H) return null; const h = (n) => H[n] || H.stand; return h(name[0]).map((x, i) => H.stand[i] * (1 - k) + (x * (1 - f) + h(name[1])[i] * f) * k);
  }
  /** Parts are sorted when uploaded, so remember which recorded piece each one is. */
  orderOf(th, made) { if (made.order) return; const e = this.entities[th.id]; made.order = made.parts.map((p) => { const i = e.m.findIndex((m, k) => !(made.used ??= new Set()).has(k) && m.v.length / 5 / 4 * 6 === p.count && !!m.b === !!p.blend); made.used.add(i); return i; }); }

  paint({ m, eye, W, H, dpr }) {
    const v = this.viewer, s = this.at(this.t), L = s.light, late = []; if (!this.S) return;
    const bg = s.sky ? `linear-gradient(${hex(s.sky[0])}, ${hex(s.sky[1])})` : ''; if (bg !== this.bg) v.canvas.style.background = this.bg = bg;
    const draw = (made, at, th) => { if (!made?.parts) return; const l = th.glow ? 1 : L, a = th.alpha ?? 1, c = th.tint ?? 0xffffff, tint = [((c >> 16) & 255) / 255 * l, ((c >> 8) & 255) / 255 * l, (c & 255) / 255 * l, a], over = th.hurt ? [1, 0, 0, 0.32] : th.white ? [1, 1, 1, th.white] : [0, 0, 0, 0]; v.place(at, tint, over); for (const p of made.parts) v.stamp(p, a < 1); };
    if (s.grid.size) { const g = this.gridOf(s); v.place(undefined, [L, L, L, 1]); for (const p of g.parts) if (!p.blend) v.stamp(p); if (g.parts.some((p) => p.blend)) late.push(() => { v.place(undefined, [L, L, L, 1]); for (const p of g.parts) if (p.blend) v.stamp(p, true); }); }
    this.more?.(s, late, eye);
    for (const th of s.things) {
      const made = this.made.get(this.key(th)); if (!made) { this.get(this.key(th)).then(() => v.draw()); continue; }
      const k = th.scale || 1, mid = th.pivot ?? 0; let at = shift(th.x, th.y, th.z); if (th.yaw) at = times(at, turnY(-th.yaw)); if (th.tilt || th.roll) at = all(at, shift(0, mid, 0), turnX(th.tilt || 0), turnZ(th.roll || 0), shift(0, -mid, 0)); if (k !== 1 || th.squash) at = times(at, grow(k * (th.squash ? 1 / Math.sqrt(th.squash) : 1), k * (th.squash || 1), k * (th.squash ? 1 / Math.sqrt(th.squash) : 1)));
      if (th.is === 'mob') {
        if (made.parts) { this.orderOf(th, made); if (made.bent) { made.parts.forEach((p, i) => p.v.set(made.rest[i])); } }
        const hand = made.parts ? this.bend(th, made) : null; if (!hand && made.bent) { made.bent = false; const gl = v.gl; made.parts.forEach((p) => { gl.bindBuffer(gl.ARRAY_BUFFER, p.buf); gl.bufferData(gl.ARRAY_BUFFER, p.v, gl.DYNAMIC_DRAW); }); }
        draw(made, at, th); const held = th.hold && this.made.get(`item ${th.hold}`), h = hand || poses.get(th.id)?.now?.hand?.stand; if (held && h) draw(held, all(at, h, HOLD[th.handle ? 'handle' : this.S.raw.items[th.hold]?.[0]?.model && !this.S.models.resolve(this.S.raw.items[th.hold][0].model).flat ? 'block' : 'flat']), th);
      } else draw(made, times(at, shift(-0.5, th.is === 'item' ? -0.5 : 0, -0.5)), th);
    }
    late.forEach((f) => f()); this.loose(s, m, eye); this.words(s, m, W, H, dpr);
  }

  /** Particles, lines, rain, the sun: everything that is one flat picture. */
  loose(s, m, eye) {
    const v = this.viewer, gl = v.gl, [SW, SH] = sheet.sheet, out = [], cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp];
    const add = (p, uv, rgb, a) => { const c = [0, 1, 2].map((i) => (p[i] + p[i + 6]) / 2), d = (c[0] - eye[0]) ** 2 + (c[1] - eye[1]) ** 2 + (c[2] - eye[2]) ** 2; out.push({ d, p, uv, c: [((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, a] }); };
    const spot = (i, f = 0, sub) => { const [x, y, w, h, frames, time] = sheet.at[i], yy = y + (frames ? Math.floor(f / time) % frames : 0) * h, e = 0.01; if (sub) return [x + (sub[0] / 16) * w + e, yy + (sub[1] / 16) * h + e, x + (sub[0] / 16 + 0.25) * w - e, yy + (sub[1] / 16 + 0.25) * h - e]; return [x + e, yy + e, x + w - e, yy + h - e]; };
    const card = (c, size, roll, i, rgb, a, f, sub, q, spin) => {
      const [u0, v0, u1, v1] = spot(i, f, sub), co = Math.cos(roll), si = Math.sin(roll), p = []; for (const [a0, b0] of [[1, -1], [1, 1], [-1, 1], [-1, -1]]) { let x = a0 * size, y = b0 * size; if (q) { const [qx, qy, qz, qw] = q, tx = 2 * (-qz * y), ty = 2 * (qz * x), tz = 2 * (qx * y - qy * x); let X = x + qw * tx + qy * tz - qz * ty, Y = y + qw * ty + qz * tx - qx * tz, Z = qw * tz + qx * ty - qy * tx; if (spin) [X, Z] = [X * spin[0] + Z * spin[1], -X * spin[1] + Z * spin[0]]; p.push(c[0] + X, c[1] + Y, c[2] + Z); } else { [x, y] = [x * co - y * si, x * si + y * co]; p.push(c[0] + R[0] * x + U[0] * y, c[1] + U[1] * y, c[2] + R[2] * x + U[2] * y); } }
      add(p, [u1 / SW, v1 / SH, u1 / SW, v0 / SH, u0 / SW, v0 / SH, u0 / SW, v1 / SH], rgb, a);
    };
    for (const p of s.puffs) {
      const takes = tracks.get(p.id)?.now; if (!takes) { this.get(`puff ${p.id}`); continue; } const take = takes[p.seed % takes.length], w = p.plain ? 0 : (p.seed * 2.399) % 6.283, c = Math.cos(w), n = Math.sin(w);
      for (const k of take) { const a = p.age - k.t; if (a < 0 || a >= k.n) continue; const i = Math.floor(a), j = Math.min(k.n - 1, i + 1), f = a - i, at = (g) => g(i) + (g(j) - g(i)) * f, x = at(k.x) * p.scale, y = at(k.y), z = at(k.z) * p.scale; if (p.raw && y < -0.15) continue; card([p.x + x * c + z * n, p.y + y, p.z - x * n + z * c], at(k.s) * p.scale, at(k.r), k.p(i), p.tint ?? k.c(i), at(k.a), p.age, k.uv, k.q?.(i), p.plain ? null : [c, n]); }
    }
    const N = sheet.names, white = spot(N.white), WU = [white[2] / SW, white[3] / SH, white[2] / SW, white[1] / SH, white[0] / SW, white[1] / SH, white[0] / SW, white[3] / SH];
    const stroke = (a, b, w, rgb, al) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e = [eye[0] - a[0], eye[1] - a[1], eye[2] - a[2]], n = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], l = (Math.hypot(...n) || 1) / (w / 2), q = n.map((x) => x / l); add([a[0] + q[0], a[1] + q[1], a[2] + q[2], b[0] + q[0], b[1] + q[1], b[2] + q[2], b[0] - q[0], b[1] - q[1], b[2] - q[2], a[0] - q[0], a[1] - q[1], a[2] - q[2]], WU, rgb, al); };
    for (const l of s.lines) stroke(l.a, l.b, l.w, l.colour, l.alpha ?? 1);
    for (const c of s.cracks) { const [x, y, z, k] = c, i = N[`crack${Math.max(0, Math.min(9, Math.floor(k * 10)))}`], [u0, v0, u1, v1] = spot(i).map((q, j) => q / (j % 2 ? SH : SW)), e = 0.006, uv = [u0, v1, u1, v1, u1, v0, u0, v0]; const [a, b, X, Y, Z, W] = [x - 0.5 - e, y - e, x + 0.5 + e, y + 1 + e, z - 0.5 - e, z + 0.5 + e]; for (const p of [[a, b, W, X, b, W, X, Y, W, a, Y, W], [X, b, Z, a, b, Z, a, Y, Z, X, Y, Z], [X, b, W, X, b, Z, X, Y, Z, X, Y, W], [a, b, Z, a, b, W, a, Y, W, a, Y, Z], [a, Y, W, X, Y, W, X, Y, Z, a, Y, Z]]) add(p, uv, 0xffffff, 0.75); }
    if (s.orb?.r) { const { angle: a, r } = s.orb, [cx, cz] = [(this.mesh.lo[0] + this.mesh.hi[0]) / 2, (this.mesh.lo[2] + this.mesh.hi[2]) / 2]; for (const [n, w] of [['sun', a], ['moon', a + Math.PI]]) { const y = Math.cos(w) * r; if (y > -0.6) card([cx - Math.sin(w) * r, y + 0.3, cz], 1.2, 0, N[n], 0xffffff, Math.min(1, (y + 0.6) * 2), 0); } }
    if (s.weather?.amount > 0) { const { lo, hi } = this.mesh, snow = s.weather.kind === 'snow', n = Math.round((hi[0] - lo[0]) * (hi[2] - lo[2]) * 2.2 * s.weather.amount), top = Math.max(4, hi[1] + 1); for (let i = 0; i < n; i++) { const a = (i * 0.618034) % 1, b = (i * 0.754878) % 1, speed = snow ? 0.08 : 0.9, y = top - ((this.t * speed + ((i * 0.569841) % 1) * top) % top), x = lo[0] + a * (hi[0] - lo[0]) + (snow ? Math.sin(this.t / 14 + i) * 0.2 : 0), z = lo[2] + b * (hi[2] - lo[2]); if (snow) card([x, y, z], 0.045, 0, N.white, 0xffffff, 0.9, 0); else stroke([x, y, z], [x, Math.min(top, y + 0.55), z], 0.022, 0x7d9be0, 0.55); } }
    if (s.face) { this.haunt(s.face, eye); }
    if (!out.length) return; out.sort((a, b) => b.d - a.d); const n = out.length, B = new Float32Array(n * 36); out.forEach((q, i) => { for (let k = 0; k < 4; k++) { const o = i * 36 + k * 9; B.set([q.p[k * 3], q.p[k * 3 + 1], q.p[k * 3 + 2], q.uv[k * 2], q.uv[k * 2 + 1], ...q.c], o); } });
    let b = this.batch; if (!b) { b = this.batch = { vao: gl.createVertexArray(), buf: gl.createBuffer(), idx: gl.createBuffer(), room: 0 }; gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); [[0, 3, 0], [1, 2, 12], [2, 4, 20]].forEach(([a, size, off]) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, 36, off); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.idx); }
    gl.bindVertexArray(b.vao); if (n > b.room) { b.room = n * 2; const ix = new Uint32Array(b.room * 6); for (let i = 0; i < b.room; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); }
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferData(gl.ARRAY_BUFFER, B, gl.DYNAMIC_DRAW); v.place(); v.stamp({ blend: true, both: false, vao: b.vao, count: n * 6, type: gl.UNSIGNED_INT, tex: v.texture('particles', this.S) }, true);
  }
  /** The elder guardian that swims past the reader's face, as in the game, fitted to this narrower view. */
  haunt(k, eye) {
    const made = this.made.get('mob elder_guardian'), v = this.viewer; if (!made) { this.get('mob elder_guardian').then(() => v.draw()); return; } if (!made.parts) return;
    const look = all(turnY(v.yaw / D), turnX(-v.pitch / D)), at = all(shift(...eye), look, turnX((60 - 150 * k) * 0.41), shift(0, 0, -4.1), grow(1 / 2.35), shift(0, -1, 0)), a = 0.05 + 0.5 * Math.sin(k * Math.PI); v.place(at, [1, 1, 1, a]); for (const p of made.parts) v.stamp(p, true);
  }

  // ---- words and the heads-up display, in the game's own letters
  words(s, m, W, H, dpr) {
    const c = this.canvas; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext('2d'), F = this.F; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = false;
    const k = Math.max(1, Math.round((Math.min(W / 215, H / 125)) * 2) / 2), w = W / k, h = H / k, run = (t, color, italic) => [{ t, color, italic }], hud = s.hud; g.setTransform(k, 0, 0, k, 0, 0);
    const spots = []; for (const l of s.labels) { const X = m[0] * l.x + m[4] * l.y + m[8] * l.z + m[12], Y = m[1] * l.x + m[5] * l.y + m[9] * l.z + m[13], q = m[3] * l.x + m[7] * l.y + m[11] * l.z + m[15]; if (q <= 0) continue; const r = run(l.text, l.color || 'white'), n = F.width(r); spots.push({ l, r, n, x: Math.round(clamp((X / q + 1) * 0.5 * w - n / 2, 2, w - n - 2)), y: Math.round((1 - (Y / q + 1) * 0.5) * h - 4) }); }
    // names that would cover each other move up
    spots.sort((a, b) => b.y - a.y).forEach((p, i) => { for (let tries = 0; tries < 9; tries++) { const o = spots.slice(0, i).find((q) => p.x < q.x + q.n + 2 && q.x < p.x + p.n + 2 && Math.abs(p.y - q.y) < 11); if (!o) break; p.y = o.y - 11; } });
    for (const { l, r, n, x, y } of spots) { g.globalAlpha = l.alpha ?? 1; g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(x - 1, y - 1, n + 1, 10); F.draw(g, r, x, y, { shadow: false }); g.globalAlpha = 1; }
    if (hud.fade) { g.fillStyle = `rgba(4,6,18,${hud.fade})`; g.fillRect(0, 0, w, h); }
    if (hud.flash) { g.fillStyle = `rgba(255,255,255,${hud.flash})`; g.fillRect(0, 0, w, h); }
    let low = h - 4; const mid = Math.round(w / 2), left = mid - 91;
    if (hud.items) { low -= 22; F.sprite(g, 'hotbar', left, low); }
    if (hud.locator) { low -= 6; F.frame(g, 'locator_bar_background', left, low, 182, 5, 2); for (const d of hud.locator) { g.save(); const x = Math.round(mid + d.at * 86); g.fillStyle = css(d.color); g.fillRect(x - 3, low - 1, 6, 6); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x - 3, low + 4, 6, 1); g.fillRect(x + 2, low - 1, 1, 6); g.restore(); } } else if (hud.bar !== undefined) { low -= 6; F.sprite(g, 'experience_bar_background', left, low); if (hud.bar > 0) F.sprite(g, 'experience_bar_progress', left, low, Math.max(1, Math.round(182 * Math.min(1, hud.bar)))); }
    if (hud.hearts) {
      const { hp, max, gold = 0, frozen, shake } = hud.hearts, n = Math.ceil(max / 2), all = n + Math.ceil(gold / 2), per = 10, rows = Math.ceil(all / per), gap = Math.max(3, 10 - Math.max(0, rows - 2)); low -= 10;
      for (let i = all - 1; i >= 0; i--) { const x = left + (i % per) * 8, y = low - Math.floor(i / per) * gap + (shake && hp <= 4 ? Math.round(Math.sin(this.t * 2 + i * 3)) : 0), extra = i >= n, have = extra ? gold - (i - n) * 2 : hp - i * 2, kind = extra ? 'absorbing' : frozen ? 'frozen' : ''; F.sprite(g, 'heart/container', x, y); if (have > 0) F.sprite(g, `heart/${kind ? `${kind}_` : ''}${have >= 1.5 ? 'full' : 'half'}`, x, y); }
      if (hud.food !== undefined) for (let i = 0; i < 10; i++) { const x = mid + 91 - 9 - i * 8, have = hud.food - i * 2; F.sprite(g, 'food_empty', x, low); if (have > 0) F.sprite(g, `food_${have >= 1.5 ? 'full' : 'half'}`, x, low); }
      if (hud.air !== undefined) { const b = Math.max(0, hud.air), full = Math.ceil((b - 2 / 30) * 10), burst = Math.ceil(b * 10) - full; for (let i = 0; i < full + burst; i++) F.sprite(g, i < full ? 'air' : 'air_bursting', mid + 91 - 9 - i * 8, low - 10); }
      if (hud.armor) for (let i = 0; i < 10; i++) { const have = hud.armor - i * 2; F.sprite(g, `armor_${have >= 2 ? 'full' : have >= 1 ? 'half' : 'empty'}`, left + i * 8, low - (rows - 1) * gap - 10); }
      low -= (rows - 1) * gap + (hud.armor ? 10 : 0) + 2;
    }
    if (hud.console) { const rows = hud.console.flatMap((l) => this.wrap(l, w - 26)), y = low - rows.length * 9 - 8; g.fillStyle = '#0b0d10'; g.fillRect(6, y - 9, w - 12, rows.length * 9 + 15); g.fillStyle = '#2b3036'; g.fillRect(6, y - 9, w - 12, 9); F.draw(g, run('Server log', 'gray'), 10, y - 8, { shadow: false }); rows.forEach((l, i) => F.draw(g, run(l, 'white'), 10, y + 4 + i * 9, { shadow: false })); low = y - 11; }
    if (s.chats.length) { const list = s.chats.slice(-6); let y = low - 10; const n = Math.min(w - 4, Math.max(120, ...list.map((l) => F.width(run(l.text)) + 6))); for (const l of list.reverse()) { for (const [i, row] of this.wrap(l.text, n - 6).reverse().entries()) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(2, y, n, 9); F.draw(g, run(row, l.color, l.italic), 5 + (i ? 0 : 0), y + 1); y -= 9; } } }
    if (hud.typing !== undefined) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(2, h - 14, w - 4, 12); F.draw(g, run(`${hud.typing}${Math.floor(this.t / 6) % 2 ? '_' : ''}`), 4, h - 12); }
    if (hud.f3) hud.f3.forEach((l, i) => { const n = F.width(run(l)); g.fillStyle = 'rgba(80,80,80,.56)'; g.fillRect(1, 1 + i * 9 + (s.note ? 13 : 0), n + 2, 9); F.draw(g, run(l, '#e0e0e0'), 2, 2 + i * 9 + (s.note ? 13 : 0), { shadow: false }); });
    if (hud.dead) { const a = Math.min(1, hud.dead); g.globalAlpha = a; const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, 'rgba(80,0,0,.38)'); grad.addColorStop(1, 'rgba(128,48,48,.63)'); g.fillStyle = grad; g.fillRect(0, 0, w, h); g.save(); g.translate(mid, h / 2 - 26); g.scale(2, 2); const r = run('You Died!'); F.draw(g, r, -Math.round(F.width(r) / 2), 0); g.restore(); const b = run('Respawn'), n = 110; g.fillStyle = '#111'; g.fillRect(mid - n / 2, h / 2 + 8, n, 16); g.fillStyle = hud.press ? '#8f9bd8' : '#6f6f6f'; g.fillRect(mid - n / 2 + 1, h / 2 + 9, n - 2, 14); F.draw(g, b, mid - Math.round(F.width(b) / 2), h / 2 + 12); g.globalAlpha = 1; }
    if (s.note) { const rows = this.wrap(s.note, w - 34); rows.forEach((row, i) => { const r = run(row), n = F.width(r), x = Math.round(mid - n / 2); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x - 3, 3 + i * 10, n + 5, 10); F.draw(g, r, x, 4 + i * 10); }); }
  }
  wrap(text, room) { const F = this.F, out = []; let row = ''; for (const word of String(text).split(' ')) { const next = row ? `${row} ${word}` : word; if (row && F.width([{ t: next }]) > room) { out.push(row); row = word; } else row = next; } out.push(row); return out; }
}

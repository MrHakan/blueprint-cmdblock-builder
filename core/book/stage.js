// What a scene is made of. A scene is a function that says, for one moment, what is on the stage. This file
// writes it down; ui/stage.js draws it. No page is needed here, so tests can play every scene.

import { PARTICLES, heightOf } from './particles.js';

/** Items that are held by a handle, not flat in the hand. */
const HANDLE = /sword|_axe|pickaxe|shovel|_hoe|mace|stick|bone|blaze_rod|spear/;
const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * clamp(t);
export const smooth = (t) => { const x = clamp(t); return x * x * (3 - 2 * x); };
/** The same number for the same question, between 0 and 1. */
export const chance = (n, m = 0) => { let h = Math.imul(n + 1, 374761393) ^ Math.imul(m + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mix = (a, b, t) => [16, 8, 0].reduce((n, s) => n | (Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)) << s), 0);

/** Walks from point to point. `stops` are [tick, x, z]. @returns where it is, where it looks and how far it came */
export function walk(stops, t) {
  let far = 0, i = 0; while (i < stops.length - 1 && stops[i + 1][0] <= t) { far += Math.hypot(stops[i + 1][1] - stops[i][1], stops[i + 1][2] - stops[i][2]); i++; }
  const a = stops[i], b = stops[i + 1], face = (p, q) => Math.atan2(-(q[1] - p[1]), q[2] - p[2]) / TAU * 360;
  const turn = (k) => { for (let j = k; j >= 0; j--) if (stops[j + 1] && Math.hypot(stops[j + 1][1] - stops[j][1], stops[j + 1][2] - stops[j][2]) > 0.01) return face(stops[j], stops[j + 1]); for (let j = k; j < stops.length - 1; j++) if (Math.hypot(stops[j + 1][1] - stops[j][1], stops[j + 1][2] - stops[j][2]) > 0.01) return face(stops[j], stops[j + 1]); return 0; };
  if (!b || t < stops[0][0]) return { x: a[1], z: a[2], yaw: turn(i), walk: far, stride: 0 };
  const k = clamp((t - a[0]) / (b[0] - a[0])), d = Math.hypot(b[1] - a[1], b[2] - a[2]), still = d < 0.01, edge = Math.min(4, (b[0] - a[0]) / 3);
  return { x: lerp(a[1], b[1], k), z: lerp(a[2], b[2], k), yaw: turn(i), walk: far + d * k, stride: still ? 0 : clamp(Math.min(t - a[0], b[0] - t) / edge) };
}
/** A throw or a fall, with the game's own numbers. @returns height and distance after `t` ticks, never below `floor` */
export function fly({ y = 0, up = 0, side = 0, gravity = 0.08, drag = 0.98, air = 0.91, floor = 0, bounce = 0 }, t) {
  let v = up, s = side, d = 0, landed = -1, hits = 0; const n = Math.floor(t);
  const step = () => { y += v; d += s; v = (v - gravity) * drag; s *= air; if (y <= floor && v < 0) { y = floor; if (bounce && -v * bounce > gravity * 1.5) { v = -v * bounce; hits++; } else { v = 0; if (landed < 0) landed = i; s *= 0.6; } } };
  let i = 0; for (; i < n; i++) step(); const y0 = y, d0 = d; step(); const f = t - n; return { y: lerp(y0, y, f), d: lerp(d0, d, f), landed: landed >= 0 && landed < n ? landed : -1, hits };
}

export class Moment {
  constructor(t = 0) { this.t = t; this.grid = new Map(); this.things = []; this.puffs = []; this.cracks = []; this.lines = []; this.labels = []; this.chats = []; this.sounds = []; this.hud = {}; this.sky = null; this.light = 1; this.weather = null; this.orb = null; this.note = null; }

  // ---- blocks that stand on the grid. The middle of block 0 is at 0
  set(x, y, z, block) { if (block && block !== 'air') this.grid.set(`${x},${y},${z}`, block); else this.grid.delete(`${x},${y},${z}`); return this; }
  fill(x1, y1, z1, x2, y2, z2, block) { for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) for (let z = z1; z <= z2; z++) this.set(x, y, z, typeof block === 'function' ? block(x, y, z) : block); return this; }
  /** The floor most scenes stand on. */
  floor(block = 'grass_block', r = 3, d = r) { return this.fill(-r, -1, -d, r, -1, d, block); }

  // ---- things that move freely. x, y, z is the middle of their foot
  block(id, x, y, z, o = {}) { this.things.push({ ...o, is: 'block', id, x, y, z }); return this; }
  item(id, x, y, z, o = {}) { this.things.push({ ...o, is: 'item', id, x, y, z }); return this; }
  /** Yaw as in the game: 0 looks south. `walk` is the way it has come, `swing` runs from 0 to 1. */
  mob(id, x, y, z, o = {}) { this.things.push({ ...o, is: 'mob', id, x, y, z, handle: o.hold ? HANDLE.test(o.hold) : undefined }); return this; }
  /** An item on the ground: it bobs and turns. */
  drop(id, x, z, born = 0, o = {}) { const a = this.t - born; if (a < 0) return this; const y = o.y ?? 0, up = fly({ y: y + 0.4, up: 0.2, side: o.push ?? 0.03, gravity: 0.04, floor: y }, a), w = o.dir ?? 0; return this.item(id, x + Math.cos(w) * up.d, up.y + 0.13 + Math.sin(this.t / 10 + x) * 0.06, z + Math.sin(w) * up.d, { yaw: (this.t * 2.9 + x * 90) % 360, scale: o.scale ?? 0.5, flat: true }); }

  /** How far a block is broken, from 0 to 1. */
  crack(x, y, z, k) { if (k > 0) this.cracks.push([x, y, z, k]); return this; }

  // ---- particles, as recorded from the game. They start at x, y, z unless `raw` leaves them where they were
  puff(id, x, y, z, age, o = {}) { if (age >= 0) this.puffs.push({ id, x, y: o.raw ? y : y - heightOf(PARTICLES[id]), z, age, seed: o.seed ?? 0, plain: !!o.plain, raw: !!o.raw, scale: o.scale ?? 1 }); return this; }
  emit(id, x, y, z, { from = 0, to = Infinity, every = 5, seed = 0, plain, raw, life = 130, scale } = {}) { for (let n = Math.max(0, Math.ceil((this.t - life - from) / every)); from + n * every <= Math.min(this.t, to); n++) this.puff(id, x, y, z, this.t - from - n * every, { seed: seed + n * 7 + 1, plain, raw, scale }); return this; }

  // ---- words, lines and what is on the screen
  label(text, x, y, z, o = {}) { this.labels.push({ text: String(text), x, y, z, ...o }); return this; }
  line(a, b, colour = 0xffffff, w = 0.03) { this.lines.push({ a, b, colour, w }); return this; }
  /** Edges of a box. */
  box([x1, y1, z1], [x2, y2, z2], colour = 0x111111, w = 0.02) { for (const y of [y1, y2]) { this.line([x1, y, z1], [x2, y, z1], colour, w).line([x1, y, z2], [x2, y, z2], colour, w).line([x1, y, z1], [x1, y, z2], colour, w).line([x2, y, z1], [x2, y, z2], colour, w); } for (const x of [x1, x2]) for (const z of [z1, z2]) this.line([x, y1, z], [x, y2, z], colour, w); return this; }
  /** One line of chat, from tick `born` on. */
  chat(text, { color = 'white', italic = false, born = 0 } = {}) { if (this.t >= born) this.chats.push({ text, color, italic, age: this.t - born }); return this; }
  hearts(hp, o = {}) { this.hud.hearts = { hp: Math.max(0, hp), max: 20, ...o }; return this; }
  show(name, value = true) { this.hud[name] = value; return this; }
  /** What the picture means right now. */
  say(text) { this.note = text; return this; }

  // ---- what is heard. A sound starts at tick `at`
  sound(id, at, { volume = 1, pitch = 1 } = {}) { if (this.t >= at) this.sounds.push({ id, at, volume, pitch }); return this; }
  /** The same sound again and again. Only the last one so far is written down. */
  beat(id, from, every, to = Infinity, o) { const t = Math.min(this.t, to); return t < from ? this : this.sound(id, from + Math.floor((t - from) / every) * every, o); }

  // ---- the sky. Time is in game ticks: 6000 is noon, 18000 is midnight
  time(day) {
    const d = ((day % 24000) + 24000) % 24000, a = ((d - 6000) / 24000) * TAU, up = Math.cos(a), k = clamp(up * 2 + 0.5); this.light = lerp(0.36, 1, k);
    const glow = clamp(1 - Math.abs(up) * 3.2); this.sky = [mix(0x05060f, 0x78a7ff, k), mix(mix(0x0b0d1a, 0xb9d2fd, k), 0xe0793c, glow * 0.8)]; this.orb = { angle: a }; return this;
  }
  dark(k = 0.45, top = 0x080a14, low = 0x141a2c) { this.light = k; this.sky = [top, low]; return this; }
  rain(kind, amount = 1) { this.weather = { kind, amount }; if (amount > 0) { this.light *= lerp(1, 0.72, amount); if (this.sky) this.sky = this.sky.map((c) => mix(c, 0x5a6472, amount * 0.85)); else this.sky = [mix(0x78a7ff, 0x59626f, amount), mix(0xb9d2fd, 0x7c8694, amount)]; } return this; }
}
/** What a block sounds like under a foot or a pickaxe. */
const FEEL = [[/^(grass_block|short_grass|dirt_path|mycelium|podzol)/, 'grass'], [/snow/, 'snow'], [/^(sand|red_sand)$/, 'sand'], [/^(dirt|farmland|gravel)/, 'gravel'], [/soul_sand/, 'soul_sand'], [/netherrack/, 'netherrack'], [/nylium/, 'nylium'], [/^sculk/, 'sculk'], [/moss_block/, 'moss'], [/planks|oak|chest|crafting|bookshelf/, 'wood'], [/copper/, 'copper']];
const feel = (block) => FEEL.find(([re]) => re.test(block))?.[1] || 'stone';
const VOICE = { cow: 'cow', trader_llama: 'llama', wither: 'wither' }, STRIDE = 1.67;
/** Every sound that starts after t0 and not later than t1: written ones, steps, cries and digging. */
export function heard(scene, value, t0, t1) {
  const a = moment(scene, t0, value), b = moment(scene, t1, value), again = b.t < a.t, out = b.sounds.filter((q) => again || q.at > a.t), mobs = (s) => s.things.filter((q) => q.is === 'mob'), A = again ? [] : mobs(a), B = mobs(b);
  if (A.length === B.length) B.forEach((q, i) => {
    const p = A[i]; if (p.id !== q.id) return; if (q.hurt && !p.hurt && !q.dying) out.push({ id: q.cry || `entity.${VOICE[q.id] || q.id}.hurt`, volume: 1, pitch: 1 });
    if ((q.stride ?? 1) > 0.2 && q.walk !== undefined && Math.floor(q.walk / STRIDE) !== Math.floor(p.walk / STRIDE) && !/bee|phantom|ghast/.test(q.id)) { const under = b.grid.get(`${Math.round(q.x)},${Math.ceil(q.y - 0.01) - 1},${Math.round(q.z)}`) || b.grid.get(`${Math.round(q.x)},${Math.floor(q.y)},${Math.round(q.z)}`); if (under && !/^(water|lava)/.test(under)) out.push({ id: `block.${feel(under)}.step`, volume: 0.3, pitch: 1 }); }
  });
  if (b.cracks.length && Math.floor(b.t / 4) !== Math.floor(a.t / 4)) { const [x, y, z] = b.cracks[0], block = b.grid.get(`${x},${y},${z}`); if (block) out.push({ id: `block.${feel(block)}.hit`, volume: 0.35, pitch: 0.6 }); }
  return out;
}
/** Plays a scene at one moment. */
export function moment(scene, t, value) { const s = new Moment(scene.loop ? ((t % scene.loop) + scene.loop) % scene.loop : t); scene.draw(s, s.t, value); return s; }

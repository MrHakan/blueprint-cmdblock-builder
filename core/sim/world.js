// A small world for command blocks: it runs a build tick by tick and says what is there to be seen and heard.
// No page is needed, so tests play whole games in it. The order of things is the game's own: a block that is
// switched on runs one tick later, a chain runs within the tick, displays move once the tick is over.
import { compile, component, oldState, axes, Unknown } from './commands.js';
import { readNbt, same, copy } from './nbt.js';

const bare = (id) => String(id).replace(/^minecraft:/, ''), D = Math.PI / 180, STEP = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] }, YAW = { south: 0, west: 90, north: 180, east: 270, up: 0, down: 0 };
const TYPE = { command_block: 'I', repeating_command_block: 'R', chain_command_block: 'C' }, FLAT = /^(marker|interaction|.*_display|area_effect_cloud|painting|.*item_frame|leash_knot)$/;
/** Width, height and eyes of what is not the size of a player. */
const SIZE = { item: [0.25, 0.25], falling_block: [0.98, 0.98], tnt: [0.98, 0.98], marker: [0, 0], armor_stand: [0.5, 1.975], pig: [0.9, 0.9], cow: [0.9, 1.4], sheep: [0.9, 1.3], chicken: [0.4, 0.7], bat: [0.5, 0.9], creeper: [0.6, 1.7], spider: [1.4, 0.9], slime: [2.08, 2.08], ghast: [4, 4], wither: [0.9, 3.5], wither_skeleton: [0.7, 2.4], skeleton: [0.6, 1.99], zombie: [0.6, 1.95], villager: [0.6, 1.95], horse: [1.4, 1.6], iron_golem: [1.4, 2.7], enderman: [0.6, 2.9], block_display: [0, 0], text_display: [0, 0], item_display: [0, 0] };
const ATTRS = { max_health: 20, scale: 1, movement_speed: 0.1, attack_damage: 2, armor: 0, gravity: 0.08 }, SOLID = /air$|^(water|lava|light|fire|torch|short_grass|tall_grass|redstone_wire|structure_void)$|_(button|sign|torch|banner|carpet|pressure_plate)$|^lever$|flower|rail$/;
const REST = { t: [0, 0, 0], l: [0, 0, 0, 1], s: [1, 1, 1], r: [0, 0, 0, 1] }, lerp = (a, b, k) => a + (b - a) * k, mix = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
const KEEP = 100, CODE = 6000;

// ------------------------------------------------------------------------------- displays
const quat = (q) => { if (Array.isArray(q) && q.length === 4) return q.map(Number); if (q?.axis) { const s = Math.sin(q.angle / 2), n = Math.hypot(...q.axis) || 1; return [...q.axis.map((x) => (x / n) * s), Math.cos(q.angle / 2)]; } return [0, 0, 0, 1]; };
function shape(x) { if (Array.isArray(x)) return { m: x.map(Number) }; return x ? { t: (x.translation || REST.t).map(Number), l: quat(x.left_rotation), s: (x.scale || REST.s).map(Number), r: quat(x.right_rotation) } : REST; }
const slerp = (a, b, k) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], q = b; if (d < 0) { d = -d; q = b.map((x) => -x); } if (d > 0.9995) { const m = mix(a, q, k), n = Math.hypot(...m) || 1; return m.map((x) => x / n); } const w = Math.acos(d), s = Math.sin(w), u = Math.sin((1 - k) * w) / s, v = Math.sin(k * w) / s; return a.map((x, i) => x * u + q[i] * v); };
const between = (a, b, k) => (k >= 1 || a === b ? b : k <= 0 ? a : a.m || b.m ? (a.m && b.m ? { m: mix(a.m, b.m, k) } : b) : { t: mix(a.t, b.t, k), l: slerp(a.l, b.l, k), s: mix(a.s, b.s, k), r: slerp(a.r, b.r, k) });
const part = (g, now) => (g.over > 0 ? Math.max(0, Math.min(1, (now - g.at) / g.over)) : now >= g.at ? 1 : 0);
/** How a display is stretched and turned at a moment between two ticks. */
export const shapeAt = (e, now) => between(e.morph.from, e.morph.to, part(e.morph, now));
export function placeAt(e, now) { const g = e.glide, k = part(g, now); if (k >= 1) return { pos: g.to, rot: g.rot }; const turn = (a, b) => a + ((((b - a) % 360) + 540) % 360 - 180) * k; return { pos: mix(g.from, g.to, k), rot: [turn(g.was[0], g.rot[0]), lerp(g.was[1], g.rot[1], k)] }; }

const SIDE = { south: [0, 0, 0, 16, 16, 3], north: [0, 0, 13, 16, 16, 16], east: [0, 0, 0, 3, 16, 16], west: [13, 0, 0, 16, 16, 16] }, TURN = ['north', 'east', 'south', 'west'];
/** The part of a block that can be pointed at, in sixteenths: [from x, y, z, to x, y, z]. Null for a whole block. */
export function outline(id, st = {}) {
  if (/(^|_)button$/.test(id)) return [4, 0, 3.2, 12, 3.2, 12.8]; if (id === 'lever') return [4, 0, 3.2, 12, 9.6, 12.8];
  if (/trapdoor$/.test(id)) return st.open === 'true' ? SIDE[st.facing] || SIDE.north : st.half === 'top' ? [0, 13, 0, 16, 16, 16] : [0, 0, 0, 16, 3, 16];
  if (/_door$/.test(id)) return SIDE[st.open === 'true' ? TURN[(TURN.indexOf(st.facing || 'north') + (st.hinge === 'right' ? 3 : 1)) % 4] : st.facing || 'north'];
  if (/_slab$/.test(id)) return st.type === 'double' ? null : st.type === 'top' ? [0, 8, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16];
  if (/carpet$/.test(id)) return [0, 0, 0, 16, 1, 16]; if (/_pressure_plate$/.test(id)) return [1, 0, 1, 15, 1, 15]; if (id === 'snow') return [0, 0, 0, 16, 2 * (Number(st.layers) || 1), 16];
  return null;
}

export class World {
  /** @param o.players names of who is there  @param o.seed the same seed plays the same game */
  constructor({ players = ['Steve', 'Alex'], seed = 1, spawn = [0.5, 0, 4.5], ground = 'grass_block' } = {}) {
    Object.assign(this, { time: 0, day: 1000, weather: 'clear', ground, spawn, blocks: new Map(), entities: [], players: [], tags: new Map(), objectives: new Map(), slots: {}, storage: new Map(), bars: new Map(), teams: new Map(), rules: new Map(), events: [], hot: new Set(), due: [], code: new Map(), unknown: new Map(), broken: [], build: new Map(), clocks: [], dirty: new Set(), changed: new Set(), ids: 0, seed: seed >>> 0, v: null, ran: 0 });
    players.forEach((name, i) => { const e = this.spawnEntity('player', [spawn[0] + (i % 2 ? 1.5 : 0) + i * 0.01, spawn[1], spawn[2]], {}); Object.assign(e, { player: true, name, mode: 'creative', chat: [], times: [10, 70, 20], inv: new Map(), slot: 0, level: 0, xp: 0, eye: 1.62, rot: [180, 0] }); e.glide.rot = e.glide.was = e.rot; this.players.push(e); });
  }
  random() { let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

  // ---- the build
  /** Places a build, or swaps it for the same one written for another version. Everything else stays as it is:
   *  who sits where, scores, displays in the middle of a move, and which event was about to run.
   *  @param o.bad lines that do not work in this version, with the reason. They do nothing  @param o.modern rewrites a command for the parser here */
  load({ doc, layout, v, bad = new Map(), modern = null, dialect = v }) {
    const first = !this.build.size, old = new Map(); for (const [key, b] of this.build) { if (b.slot && b.cb) old.set(b.slot, b.cb); if (this.blocks.get(key) === b) this.wipe(key); }
    const waiting = new Map(this.due.map((b, i) => [b.slot, i])); Object.assign(this, { v: dialect, version: v, modern, due: [], clocks: [], broken: [...bad].map(([line, message]) => ({ line, message })), build: new Map(), code: new Map() }); const n = new Map(), rows = new Map(), fresh = [];
    for (const b of layout.blocks) {
      const id = b.id === 'wool' ? `${b.colour || 'white'}_wool` : b.id === 'sign' ? `${b.wood || 'oak'}_${b.wall ? 'wall_' : ''}sign` : b.id, st = {}; if (TYPE[id] || b.wall) st.facing = b.facing; if (TYPE[id]) st.conditional = String(!!b.conditional); if (b.trigger) Object.assign(st, { face: 'floor', facing: 'north', powered: 'false' }); if (b.id === 'sign' && !b.wall) st.rotation = String(Math.round(((YAW[b.facing] + 180) % 360) / 22.5) % 16);
      const block = { id, st, at: [b.x, b.y, b.z], data: b.text ? { lines: b.text } : null, line: b.line, kind: b.kind, section: b.section };
      if (TYPE[id]) {
        const i = n.get(b.section) || 0; n.set(b.section, i + 1); block.slot = `${doc.sections[b.section]?.title || b.section}|${b.kind}|${i}`; const was = old.get(block.slot); block.cb = { type: TYPE[id], conditional: !!b.conditional, auto: !!b.auto, powered: !!was?.powered, command: b.command || '', wins: was?.wins ?? 0, last: -1, dead: bad.has(b.line) };
        if (was) { block.cb.auto = was.auto; if (was.written) Object.assign(block.cb, { command: was.command, written: true }); }
        if (!v.chains && b.command && !b.helper) { if (!rows.has(b.section)) rows.set(b.section, { kind: b.kind, list: [], ran: old.size > 0 }); rows.get(b.section).list.push(block); }
        if (v.chains && (was ? waiting.has(block.slot) : block.cb.auto && block.cb.type !== 'C')) fresh.push(block);
      }
      this.put(block); this.build.set(block.at.join(), block);
    }
    fresh.sort((a, b) => (waiting.get(a.slot) ?? 1e9) - (waiting.get(b.slot) ?? 1e9)); for (const b of fresh) this.queue(b); this.clocks = [...rows.values()];
    if (first) for (const s of doc.sections) if (s.kind === 'chat') for (const i of s.items) if (!bad.has(i.line)) this.exec(i.command, { self: this.players[0], pos: [...this.players[0].pos], rot: [...this.players[0].rot], anchor: 'feet' });
    return this;
  }
  /** What a command does, worked out once. */
  codeOf(src) {
    let f = this.code.get(src); if (f) return f; const note = (m) => { if (this.unknown.size < 200 || this.unknown.has(m)) this.unknown.set(m, (this.unknown.get(m) || 0) + 1); };
    try { f = compile(this.modern ? this.modern(src) : src, this.v); } catch (e) { note(e instanceof Unknown ? e.message : `could not read “${src.slice(0, 60)}”`); f = () => null; }
    if (this.code.size > CODE) this.code.clear(); this.code.set(src, f); return f;
  }
  exec(src, c) { this.ran++; const f = this.codeOf(src); try { return f(this, c); } catch (e) { const m = `“${src.slice(0, 60)}” stopped: ${e.message}`; if (this.unknown.size < 200) this.unknown.set(m, (this.unknown.get(m) || 0) + 1); return null; } }

  // ---- command blocks
  queue(b) { if (!b.queued) { b.queued = true; this.due.push(b); } }
  perform(b) { const cb = b.cb; if (cb.last === this.time) return false; cb.last = this.time; if (b.line !== undefined) this.hot.add(b.line); const [x, y, z] = b.at; cb.wins = cb.command && (!cb.dead || cb.written) && this.exec(cb.command, { self: null, pos: [x + 0.5, y + 0.5, z + 0.5], rot: [YAW[b.st.facing] ?? 0, 0], anchor: 'feet' }) !== null ? 1 : 0; return true; }
  met(b) { if (!b.cb.conditional) return true; const s = STEP[b.st.facing]; return (this.blocks.get(b.at.map((n, i) => n - s[i]).join())?.cb?.wins || 0) > 0; }
  fire(b) {
    if (this.blocks.get(b.at.join()) !== b) return; const cb = b.cb;
    if (this.met(b)) { this.perform(b); let at = b.at, dir = b.st.facing; for (let i = 0; i < 65536; i++) { at = at.map((n, k) => n + STEP[dir][k]); const c = this.blocks.get(at.join()); if (c?.cb?.type !== 'C') break; if (c.cb.auto || c.cb.powered) { if (this.met(c)) { if (!this.perform(c)) break; } else if (c.cb.conditional) c.cb.wins = 0; } dir = c.st.facing; } } else cb.wins = 0;
    if (cb.type === 'R' && (cb.auto || cb.powered)) this.queue(b);
  }
  /** Redstone reaches a block, or leaves it. */
  power(b, on) { const cb = b.cb; if (!cb || cb.powered === on) return; cb.powered = on; if (on && !cb.auto && cb.type !== 'C') { if (this.version.chains) this.queue(b); else { const c = this.clocks.find((x) => x.list.includes(b)); if (c) c.ask = true; } } }
  touch(at) { for (const s of Object.values(STEP)) { const p = at.map((n, i) => n + s[i]), b = this.blocks.get(p.join()); if (b?.cb) this.power(b, Object.values(STEP).some((q) => { const o = this.blocks.get(p.map((n, i) => n + q[i]).join()); return o && (o.id === 'redstone_block' || o.st.powered === 'true'); })); } }
  /** Someone presses what stands here. @returns did anything happen */
  press(at) {
    const b = this.blocks.get(at.join()); if (!b) return false;
    if (/_button$|^button$/.test(b.id)) { if (b.st.powered === 'true') return true; this.state(b, { powered: 'true' }); b.until = this.time + (/stone/.test(b.id) ? 20 : 30); this.held ??= new Set(); this.held.add(b); this.event({ k: 'sound', id: 'block.stone_button.click_on', volume: 0.3, pitch: 0.6, to: null }); return true; }
    if (b.id === 'lever') { this.state(b, { powered: b.st.powered === 'true' ? 'false' : 'true' }); this.event({ k: 'sound', id: 'block.lever.click', volume: 0.3, pitch: b.st.powered === 'true' ? 0.6 : 0.5, to: null }); return true; }
    // a block that waits for redstone and has no button: a click stands for the redstone
    if (b.cb && b.kind === 'manual' && !b.cb.auto && b.cb.type !== 'C') { this.power(b, true); b.until = this.time + 20; (this.held ??= new Set()).add(b); return true; }
    return false;
  }
  state(b, st) { Object.assign(b.st, st); this.changed.add(chunk(b.at)); this.touch(b.at); }

  // ---- blocks. Below the build lies flat ground
  put(b) { this.blocks.set(b.at.join(), b); this.changed.add(chunk(b.at)); }
  wipe(key) { const b = this.blocks.get(key); this.blocks.delete(key); if (b) this.changed.add(chunk(b.at)); }
  blockAt(p) { const b = this.blocks.get(p.join()); return b ? [b.id, b.st] : [p[1] === -1 ? this.ground : p[1] < -1 && p[1] > -5 ? 'dirt' : 'air', {}]; }
  blockText(p) { const [id, st] = this.blockAt(p), s = Object.entries(st).map((e) => e.join('=')).join(','); return s ? `${id}[${s}]` : id; }
  setBlock(p, text, { how, v } = {}) {
    const m = String(text).match(/^([^[{]+)(?:\[([^\]]*)\])?(\{.*\})?/s), id = bare(m[1]), st = Object.fromEntries((m[2] || '').split(',').filter(Boolean).map((x) => x.split('=').map((y) => y.trim()))), [was, now] = this.blockAt(p); if (how === 'keep' && was !== 'air') return false;
    if (was === id && !m[3] && Object.entries(st).every(([k, x]) => now[k] === x) && Object.keys(now).length === Object.keys(st).length) return false;
    if (how === 'destroy' && was !== 'air') this.event({ k: 'break', block: was, at: [p[0] + 0.5, p[1], p[2] + 0.5] });
    const data = m[3] ? oldState(readNbt(m[3], (v || this.v)?.snbt)) : null, b = { id, st, at: [...p], data }; if (id === 'air' && p[1] >= 0) this.wipe(p.join()); else this.put(b);
    if (TYPE[id]) { b.st.facing ??= 'north'; b.cb = { type: TYPE[id], conditional: st.conditional === 'true', auto: !!data?.auto, powered: false, command: data?.Command || '', wins: 0, last: -1 }; if (b.cb.auto && b.cb.type !== 'C') this.queue(b); }
    this.touch(p); return true;
  }
  blockData(p) { const b = this.blocks.get(p.join()); if (!b) return null; if (b.cb) return { ...b.data, auto: +b.cb.auto, powered: +b.cb.powered, Command: b.cb.command, SuccessCount: b.cb.wins, conditionMet: +this.met(b) }; return b.data; }
  editBlock(p, fn) {
    const b = this.blocks.get(p.join()); if (!b || (!b.cb && !b.data)) return 0; if (!b.cb) { const n = fn(b.data); if (n) this.changed.add(chunk(b.at)); return n; }
    const d = this.blockData(p), n = fn(d), cb = b.cb; if (d.Command !== cb.command) { cb.command = String(d.Command); cb.written = true; } cb.wins = d.SuccessCount; const on = !!d.auto; if (on !== cb.auto) { cb.auto = on; if (on && !cb.powered && cb.type !== 'C') this.queue(b); } return n;
  }
  solid(x, y, z) { const [id] = this.blockAt([Math.floor(x), Math.floor(y), Math.floor(z)]); return !SOLID.test(id); }
  top([x, , z]) { let y = 0; for (const b of this.blocks.values()) if (b.at[0] === Math.floor(x) && b.at[2] === Math.floor(z) && !SOLID.test(b.id)) y = Math.max(y, b.at[1] + 1); return y; }

  // ---- entities
  spawnEntity(type, pos, data) {
    const [w, h, eye] = SIZE[type] || [0.6, 1.8], e = { uuid: `e${++this.ids}`, n: this.ids, type, pos: [...pos], rot: [0, 0], tags: new Set(), data, alive: true, born: this.time, attrs: {}, effects: new Map(), hp: 20, width: w, height: h, eye: eye ?? h * 0.85, passengers: [], vehicle: null, vel: null, hurtAt: -99 };
    if (Array.isArray(data.Rotation)) e.rot = data.Rotation.map(Number); if (Array.isArray(data.Motion)) e.vel = data.Motion.map(Number); for (const t of data.Tags || []) this.addTag(e, t);
    if (type === 'interaction') { e.width = data.width ?? 1; e.height = data.height ?? 1; } for (const a of data.attributes || data.Attributes || []) e.attrs[bare(a.id ?? a.Name).replace(/^generic\./, '')] = a.base ?? a.Base; const k = this.attr(e, 'scale'); if (k !== 1) { e.width *= k; e.height *= k; e.eye *= k; }
    e.hp = data.Health ?? this.attr(e, 'max_health'); if (data.CustomName !== undefined) this.words(e); const hold = data.equipment?.mainhand || data.HandItems?.[0]; if (hold?.id) e.hand = bare(hold.id);
    e.glide = { from: e.pos, to: e.pos, was: e.rot, rot: e.rot, at: this.time, over: 0 }; if (/_display$/.test(type)) { const s = shape(data.transformation); e.morph = { from: s, to: s, at: this.time, over: 0 }; delete data.start_interpolation; this.words(e); }
    this.entities.push(e); return e;
  }
  summon(type, pos, nbt, c) { if (type === 'player' || type === 'fishing_bobber') return null; if (type === 'lightning_bolt') { this.event({ k: 'bolt', at: pos }); return this.spawnEntity('marker', pos, { life: 1 }); } const data = copy(nbt), riders = data.Passengers; delete data.Passengers; const e = this.spawnEntity(type, data.Pos?.length === 3 ? data.Pos.map(Number) : pos, data); if (c?.self) e.origin = c.self; for (const r of riders || []) if (r?.id) this.ride(this.summon(bare(r.id), pos, r, c), e); return e; }
  ride(e, to) { if (!e) return; if (e.vehicle) e.vehicle.passengers = e.vehicle.passengers.filter((x) => x !== e); e.vehicle = to; if (to) { to.passengers.push(e); this.move(e, [to.pos[0], to.pos[1] + to.height * 0.75, to.pos[2]]); } }
  addTag(e, t) { if (e.tags.has(t)) return false; e.tags.add(t); let s = this.tags.get(t); if (!s) this.tags.set(t, (s = new Set())); s.add(e); return true; }
  removeTag(e, t) { if (!e.tags.delete(t)) return false; const s = this.tags.get(t); s.delete(e); if (!s.size) this.tags.delete(t); return true; }
  tagged(t) { return this.tags.get(t) || NOBODY; }
  move(e, pos, rot) { e.pos = pos; if (rot) e.rot = [((((rot[0] + 180) % 360) + 360) % 360) - 180, Math.max(-90, Math.min(90, rot[1]))]; if (e.vehicle && !FLAT.test(e.type)) this.ride(e, null); if (e.vel && !e.data.Motion) e.vel = null; this.dirty.add(e); for (const p of e.passengers) { p.pos = [pos[0], pos[1] + e.height * 0.75, pos[2]]; this.dirty.add(p); } }
  /** Text is kept the way 1.21.5 writes it, so it can be read in any version. */
  words(e) { for (const k of ['text', 'CustomName']) if (typeof e.data[k] === 'string') e.data[k] = component(e.data[k], this.v || {}); e.look = null; }
  dataOf(e) {
    if (!e) return null; const d = e.data; d.Pos = [...e.pos]; d.Rotation = [...e.rot]; d.Tags = [...e.tags]; if (!FLAT.test(e.type)) { d.Health = e.hp; d.Motion = e.vel ? [...e.vel] : [0, 0, 0]; d.OnGround = 1; }
    if (e.player) { d.XpLevel = e.level; d.SelectedItemSlot = e.slot; d.foodLevel = 20; d.playerGameType = ['survival', 'creative', 'adventure', 'spectator'].indexOf(e.mode); d.Dimension = 'minecraft:overworld'; d.Inventory = [...e.inv].map(([Slot, x]) => ({ Slot, id: `minecraft:${x.id}`, count: x.count, Count: x.count })); const s = e.inv.get(e.slot); if (s) d.SelectedItem = { id: `minecraft:${s.id}`, count: s.count, Count: s.count }; else delete d.SelectedItem; }
    return d;
  }
  editEntity(e, fn) {
    const d = this.dataOf(e), pos = d.Pos, rot = d.Rotation, tags = d.Tags, hp = d.Health, n = fn(d); if (!n) return 0;
    if (!same(d.Pos, e.pos) || !same(d.Rotation, e.rot)) this.move(e, d.Pos.map(Number), d.Rotation.map(Number)); void pos; void rot; if (d.Tags !== tags || d.Tags.length !== e.tags.size) { for (const t of [...e.tags]) if (!d.Tags.includes(t)) this.removeTag(e, t); for (const t of d.Tags) this.addTag(e, t); }
    if (d.Health !== hp) { e.hp = d.Health; if (e.hp <= 0) this.kill(e); } if (d.Motion && d.Motion.some((x) => x)) e.vel = d.Motion.map(Number); if (e.type === 'interaction') { if (!d.interaction) e.target = null; if (!d.attack) e.attacker = null; e.width = d.width ?? 1; e.height = d.height ?? 1; } if (d.text !== undefined || d.CustomName !== undefined) this.words(e); this.dirty.add(e); return n;
  }
  kill(e) {
    if (!e.alive) return; if (e.player) { e.alive = false; e.back = this.time + 20; e.hp = 0; for (const [, o] of this.objectives) if (o.criteria === 'deathCount') o.scores.set(e.name, (o.scores.get(e.name) || 0) + 1); this.tell(this.players, [{ t: `${e.name} died` }]); return; }
    e.alive = false; this.entities.splice(this.entities.indexOf(e), 1); for (const t of [...e.tags]) this.removeTag(e, t); if (e.scored) for (const o of this.objectives.values()) o.scores.delete(e.uuid); this.dirty.delete(e); this.ride(e, null); for (const p of [...e.passengers]) this.ride(p, null); if (!FLAT.test(e.type) && !/^(item|falling_block|tnt|firework_rocket)$/.test(e.type)) this.event({ k: 'puff', id: 'poof', at: [e.pos[0], e.pos[1] + e.height / 2, e.pos[2]], d: [0.3, 0.3, 0.3], speed: 0, n: 8, to: this.players });
  }
  hurt(e, n, type, by) {
    if (!e.alive || FLAT.test(e.type) || e.data.Invulnerable || (e.player && /creative|spectator/.test(e.mode) && !/out_of_world|generic_kill/.test(type)) || this.time - e.hurtAt < 10) return false;
    const r = e.effects.get('resistance'); if (r && !/out_of_world|generic_kill|starve/.test(type)) n *= Math.max(0, 1 - 0.2 * (r.amp + 1)); if (n <= 0) return false; e.hurtAt = this.time; e.hp = Math.max(0, e.hp - n); e.attacker = by || null; this.event({ k: 'sound', id: `entity.${e.type}.hurt`, volume: 1, pitch: 1, to: null, at: e.pos }); if (!e.hp) this.kill(e); return true;
  }
  effect(e, id, ticks, amp, still) { if (FLAT.test(e.type)) return false; const max = this.attr(e, 'max_health'); if (id === 'instant_health') { e.hp = Math.min(max, e.hp + (4 << amp)); return true; } if (id === 'instant_damage') { this.hurt(e, 6 << amp, 'magic'); return true; } const was = e.effects.get(id); if (was && (was.amp > amp || (was.amp === amp && was.until >= this.time + ticks))) return false; e.effects.set(id, { until: this.time + ticks, from: this.time, amp, still }); return true; }
  attr(e, id) { return e.attrs[id] ?? ATTRS[id] ?? 0; }
  give(e, it) { for (const [s, x] of e.inv) if (x.id === it.id && !x.name && !it.name && x.count + it.count <= 64) { x.count += it.count; void s; return; } for (let i = 0; i < 36; i++) if (!e.inv.has(i)) { e.inv.set(i, { ...it }); return; } }
  take(e, id, max) { if (!e.inv) return 0; let n = 0; for (const [s, x] of [...e.inv]) { if (id && x.id !== id && x.real !== id) continue; const k = Math.min(x.count, max - n); if (max) x.count -= k; n += k; if (!x.count) e.inv.delete(s); if (max && n >= max) break; } return n; }
  equip(e, slot, it) { const k = slot.replace(/^(weapon$|weapon\.mainhand|slot\.weapon.*)/, 'hand'); if (e.player) { const i = k === 'hand' ? e.slot : k.startsWith('hotbar.') ? Number(k.slice(7)) : k.startsWith('inventory.') ? 9 + Number(k.slice(10)) : k; if (it.id === 'air') e.inv.delete(i); else e.inv.set(i, { ...it, count: 1 }); } else if (k === 'hand') e.hand = it.id === 'air' ? null : it.id; else if (e.type === 'item_display') { e.data.item = { id: it.id, count: 1 }; } }

  // ---- scores
  key(e) { return typeof e === 'string' ? e : e.player ? e.name : e.uuid; }
  score(e, o) { const x = this.objectives.get(o); if (!x) return undefined; if (x.criteria === 'health' && e.player) return Math.ceil(e.hp); return x.scores.get(this.key(e)); }
  setScore(e, o, n) { const x = this.objectives.get(o); if (!x) return false; if (typeof e !== 'string') e.scored = true; x.scores.set(this.key(e), n | 0); return true; }
  resetScore(e, o) { const k = this.key(e); let any = false; for (const [name, x] of this.objectives) if (!o || name === o) any = x.scores.delete(k) || any; return any; }
  holders() { const all = new Set(); for (const o of this.objectives.values()) for (const k of o.scores.keys()) all.add(k); return [...all]; }

  // ---- what is seen and heard besides
  event(e) { if (this.events.length < 400) this.events.push(e); }
  tell(list, runs) { for (const e of list) if (e.chat) { e.chat.push({ runs, at: this.time }); if (e.chat.length > KEEP) e.chat.shift(); } }

  /** What someone at `from`, looking along `dir`, points at. */
  aim(from, dir, { reach = 4.5, near = 3, not = null } = {}) {
    let best = null; const box = (lo, hi) => { let a = 0, b = Infinity; for (let i = 0; i < 3; i++) { if (Math.abs(dir[i]) < 1e-9) { if (from[i] < lo[i] || from[i] > hi[i]) return null; continue; } let p = (lo[i] - from[i]) / dir[i], q = (hi[i] - from[i]) / dir[i]; if (p > q) [p, q] = [q, p]; a = Math.max(a, p); b = Math.min(b, q); if (a > b) return null; } return a; };
    for (const e of this.entities) { if (e === not || !e.alive || !e.width || /_display$|^(marker|item)$/.test(e.type) || (e.player && e.mode === 'spectator')) continue; const w = e.width / 2, d = box([e.pos[0] - w, e.pos[1], e.pos[2] - w], [e.pos[0] + w, e.pos[1] + e.height, e.pos[2] + w]); if (d !== null && d <= near && (!best || d < best.d)) best = { d, entity: e }; }
    // walks from block to block along the view
    const at = from.map(Math.floor), way = dir.map((x) => (x < 0 ? -1 : 1)), wide = dir.map((x) => (x ? Math.abs(1 / x) : Infinity)), next = dir.map((x, i) => (x ? (x > 0 ? at[i] + 1 - from[i] : from[i] - at[i]) * wide[i] : Infinity)); let d = 0;
    while (d <= reach && (!best || d < best.d)) {
      const [id, st] = this.blockAt(at), b = this.blocks.get(at.join()); if (id !== 'air' && !/^(water|lava|light)$/.test(id)) { const s = outline(id, st), hit = s ? box(at.map((n, i) => n + s[i] / 16), at.map((n, i) => n + s[i + 3] / 16)) : d; if (hit !== null && hit <= reach && (!best || hit < best.d)) best = { d: hit, block: b || null, at: [...at], id }; if (hit !== null) break; }
      const i = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2; d = next[i]; at[i] += way[i]; next[i] += wide[i];
    }
    return best;
  }
  /** A click of `who`: the right button uses, the left one hits. */
  click(who, hit, left = false) {
    if (!hit || !who.alive) return false; const e = hit.entity;
    if (e?.type === 'interaction') { const mark = { player: [0, 0, 0, who.n], timestamp: this.time }; if (left) { e.data.attack = mark; e.attacker = who; } else { e.data.interaction = mark; e.target = who; } return true; }
    if (e) { if (left) return this.hurt(e, 1, 'player_attack', who); return false; }
    return !left && !!hit.at && this.press(hit.at);
  }

  // ---- time
  step() {
    this.time++; this.day++; this.events = []; this.hot.clear();
    if (this.held) for (const b of this.held) if (this.time >= b.until) { this.held.delete(b); if (b.cb) this.power(b, false); else if (this.blocks.get(b.at.join()) === b) { this.state(b, { powered: 'false' }); this.event({ k: 'sound', id: 'block.stone_button.click_off', volume: 0.3, pitch: 0.5, to: null }); } }
    const due = this.due; this.due = []; for (const b of due) b.queued = false; for (const b of due) this.fire(b);
    // before 1.9 a clock of redstone does this. What counts is the order of the commands
    for (const c of this.clocks) { if (c.kind === 'controller' || c.ask || (c.kind === 'setup' && !c.ran)) for (const b of c.list) this.perform(b); c.ran = true; c.ask = false; }
    for (const e of [...this.entities]) this.live(e);
    for (const e of this.dirty) this.settle(e); this.dirty.clear(); return this;
  }
  live(e) {
    if (e.player && !e.alive) { if (this.time >= e.back) { e.alive = true; e.hp = this.attr(e, 'max_health'); e.effects.clear(); this.move(e, [...this.spawn], [180, 0]); } return; }
    for (const [id, x] of e.effects) { if (this.time >= x.until) { e.effects.delete(id); continue; } const age = this.time - x.from; if (id === 'regeneration' && age % Math.max(1, 50 >> x.amp) === 0) e.hp = Math.min(this.attr(e, 'max_health'), e.hp + 1); else if (id === 'poison' && age % Math.max(1, 25 >> x.amp) === 0 && e.hp > 1) this.hurt(e, 1, 'magic'); else if (id === 'wither' && age % Math.max(1, 40 >> x.amp) === 0) this.hurt(e, 1, 'wither'); }
    if (e.data.life !== undefined && this.time - e.born >= e.data.life) return this.kill(e); if (e.player || e.vehicle || FLAT.test(e.type)) { if (e.type === 'area_effect_cloud' && this.time - e.born > (e.data.Duration ?? 600)) this.kill(e); return; }
    if (e.type === 'firework_rocket') { this.move(e, [e.pos[0], e.pos[1] + 0.4, e.pos[2]]); this.event({ k: 'puff', id: 'firework', at: e.pos, d: [0, 0, 0], speed: 0, n: 1, to: this.players }); if (this.time - e.born > (e.data.LifeTime ?? 25)) { this.event({ k: 'puff', id: 'firework', at: e.pos, d: [0.8, 0.8, 0.8], speed: 0.2, n: 40, to: this.players }); this.event({ k: 'sound', id: 'entity.firework_rocket.blast', volume: 1, pitch: 1, to: null, at: e.pos }); this.kill(e); } return; }
    if (e.type === 'tnt' && this.time - e.born >= (e.data.fuse ?? e.data.Fuse ?? 80)) { this.event({ k: 'puff', id: 'explosion_emitter', at: e.pos, d: [0, 0, 0], speed: 0, n: 1, to: this.players }); this.event({ k: 'sound', id: 'entity.generic.explode', volume: 1, pitch: 1, to: null, at: e.pos }); return this.kill(e); }
    if (e.data.NoGravity || e.effects.has('levitation')) { if (e.vel) this.drift(e, 0); return; } const below = this.solid(e.pos[0], e.pos[1] - 0.01, e.pos[2]); if (below && !e.vel) { if (e.type === 'falling_block') this.land(e); return; } this.drift(e, e.type === 'item' || e.type === 'falling_block' || e.type === 'tnt' ? 0.04 : 0.08);
  }
  /** Falls and flies, without a will of its own. */
  drift(e, g) {
    const v = e.vel || [0, 0, 0]; let [x, y, z] = e.pos; v[1] -= g; if (!this.solid(x + v[0], y + 0.1, z)) x += v[0]; else v[0] = 0; if (!this.solid(x, y + 0.1, z + v[2])) z += v[2]; else v[2] = 0; y += v[1]; const landed = v[1] <= 0 && this.solid(x, y, z); if (landed) { y = Math.floor(y) + 1; v[1] = 0; } if (y < -70) return this.kill(e); const drag = landed ? 0.55 : 0.98; e.vel = [v[0] * drag, v[1] * 0.98, v[2] * drag]; if (landed && Math.hypot(v[0], v[2]) < 0.01) e.vel = null; e.pos = [x, y, z]; delete e.data.Motion; this.dirty.add(e); for (const p of e.passengers) { p.pos = [x, y + e.height * 0.75, z]; this.dirty.add(p); } if (landed && e.type === 'falling_block') this.land(e);
  }
  land(e) { const b = e.data.BlockState, at = e.pos.map(Math.floor); this.kill(e); if (b?.Name && this.blockAt(at)[0] === 'air') this.setBlock(at, `${bare(b.Name)}${b.Properties ? `[${Object.entries(b.Properties).map((p) => p.join('=')).join(',')}]` : ''}`, {}); }
  /** What changed during the tick starts to show now, all at once. */
  settle(e) {
    const now = this.time, g = e.glide, d = e.data; if (!same(g.to, e.pos) || !same(g.rot, e.rot)) { const at = placeAt(e, now); e.glide = { from: at.pos, was: at.rot, to: [...e.pos], rot: [...e.rot], at: now, over: e.morph ? d.teleport_duration || 0 : e.player ? 0 : 3 }; }
    if (!e.morph) return; const to = shape(d.transformation), start = d.start_interpolation; delete d.start_interpolation; if (start === undefined && same(to, e.morph.to)) return; const from = shapeAt(e, now); e.morph = start === undefined && !(part(e.morph, now) < 1) ? { from: to, to, at: now, over: 0 } : start === undefined ? { ...e.morph, to } : { from, to, at: now + start, over: d.interpolation_duration || 0 };
  }
  /** Lets go of everything, so nothing keeps the old world alive. */
  close() { for (const m of [this.blocks, this.tags, this.objectives, this.storage, this.bars, this.build, this.code, this.unknown, this.dirty, this.changed]) m.clear(); this.entities.length = this.players.length = this.due.length = this.clocks.length = 0; this.events = []; this.held?.clear(); }
}
const NOBODY = new Set();
export const chunk = (at) => `${at[0] >> 4},${at[2] >> 4}`;
/** Where someone looks, as a direction. */
export const ahead = (rot) => axes(rot).fwd;
export { D };

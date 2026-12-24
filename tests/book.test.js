import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { game } from './helpers.js';
import { loadFile } from '../core/data.js';
import { Models, readState } from '../core/model.js';
import { lookUp, moment, nameNow } from '../core/book/index.js';
import { PARTICLES, PLACES, heightOf } from '../core/book/particles.js';
import { SCENES } from '../core/book/places.js';
import { RULES, OLD_RULES, ruleOf } from '../core/book/rules.js';
import { ATTRIBUTES, attributeOf, throughArmor } from '../core/book/attributes.js';
import { fly, walk } from '../core/book/stage.js';

const KINDS = ['particle_type', 'game_rule', 'attribute'], [raw, { entities }, motion] = await Promise.all([loadFile('3d/models.json'), loadFile('3d/entities.json'), loadFile('3d/motion.json')]);
const models = new Models(raw), root = new URL('../', import.meta.url), file = (p) => JSON.parse(fs.readFileSync(new URL(p, root))), exists = (p) => fs.existsSync(new URL(p, root)), latest = game.timeline.latest;
const tries = (c) => (!c ? [undefined] : c.type === 'switch' ? [true, false] : c.type === 'steps' ? c.list : c.type === 'text' ? [c.value] : [c.min, c.value, c.max]);
const all = [...Object.keys(PARTICLES).map((id) => ['particle_type', id]), ...Object.keys({ ...RULES, ...OLD_RULES }).map((id) => ['game_rule', id]), ...Object.keys(ATTRIBUTES).map((id) => ['attribute', id])];

test('every particle, game rule and attribute of every version is explained and shown', () => {
  const quiet = []; for (const kind of KINDS) for (const [id, ranges] of game.reg.every(kind)) for (const [a, b] of ranges) for (const i of [a, b]) { const e = lookUp(kind, id, game.timeline.get(i)); assert.ok(e?.text.length > 20, `${kind} ${id} has no words`); assert.match(e.text, /\.$/, id); if (!e.scene) quiet.push(id); else assert.ok(e.name, id); if (kind !== 'particle_type') assert.ok(e.control, `${id} has nothing to try`); }
  assert.deepEqual([...new Set(quiet)].sort(), ['footstep', 'take'], 'only these two show nothing in the game either');
  for (const kind of KINDS) { const now = game.reg.list(kind, latest.index), book = { particle_type: PARTICLES, game_rule: RULES, attribute: ATTRIBUTES }[kind]; assert.deepEqual(Object.keys(book).filter((x) => !now.includes(x)), [], `${kind}: not in ${latest.id}`); for (const id of now) assert.equal(nameNow(kind, id), id); }
});

test('the commands in the book work in every version', () => {
  const bad = new Map(); let n = 0;
  for (const v of game.timeline.all()) for (const kind of KINDS) for (const id of game.reg.list(kind, v.index)) {
    const e = lookUp(kind, id, v); for (const x of tries(e.control)) { const c = typeof e.command === 'function' ? e.command(x) : e.command; if (!c) { assert.ok(!v.since('1.7.2'), `${id} has no command in ${v.id}`); continue; } n++; const p = game.commands.check(c, v).problems.filter((q) => q.severity === 'error'); if (p.length) bad.set(`${c}: ${p[0].message}`, v.id); }
  }
  assert.deepEqual([...bad].slice(0, 5), []); assert.ok(n > 15000, String(n));
});

test('usual values and limits are those of the game', () => {
  assert.deepEqual(Object.keys(motion.rules).sort(), Object.keys(RULES).sort()); assert.deepEqual(Object.keys(motion.attributes).sort(), Object.keys(ATTRIBUTES).sort());
  for (const [id, [usual, lo = 0, hi = 1]] of Object.entries(motion.rules)) { const c = RULES[id].control; assert.equal(c.value, usual, id); if (c.type !== 'switch') for (const x of tries(c)) assert.ok(x >= lo && x <= hi, `${id} ${x}`); }
  for (const [id, [usual, lo, hi, player]] of Object.entries(motion.attributes)) { const { control: c, who } = ATTRIBUTES[id]; for (const x of tries(c)) assert.ok(x >= lo && x <= hi, `${id} ${x}`); if (who === 'player') assert.equal(c.value, player, id); else if (who === 'bee') assert.equal(c.value, usual, id); }
});

test('every scene plays to the end with things that exist', () => {
  const pose = new Map(), names = new Set(Object.keys(motion.names)), bad = new Set();
  for (const [kind, id] of all) {
    const e = lookUp(kind, id, latest);
    for (const value of tries(e.control)) for (let t = 0; t < (e.scene.loop || 90); t += 1.5) {
      const s = moment(e.scene, t, value), say = (x) => bad.add(`${id}: ${x}`); assert.ok(s.grid.size || s.things.length, `${id} is empty at ${t}`);
      for (const [at, b] of s.grid) { const [n, st] = readState(b), has = game.states.get(n, latest.index); if (!at.split(',').every((x) => Number.isInteger(Number(x)))) say(`block at ${at}`); if (!models.has(n) && n !== 'water' && n !== 'lava') say(b); for (const [k, x] of Object.entries(st)) if (!has?.[k]?.includes(x)) say(b); }
      for (const q of s.things) {
        if (![q.x, q.y, q.z, q.yaw ?? 0, q.scale ?? 1, q.walk ?? 0].every(Number.isFinite)) say(`${q.id} is nowhere at ${t}`);
        if (q.is === 'mob') { if (!entities[q.id]?.m.length) say(q.id); if (q.walk || q.swing || q.pose) { if (!pose.has(q.id)) pose.set(q.id, exists(`data/3d/pose/${q.id}.json`) ? file(`data/3d/pose/${q.id}.json`) : null); if (!pose.get(q.id)?.[q.pose || (q.swing > 0 ? 'swing' : 'walk')] && !q.baby && q.id !== 'bee') say(`${q.id} cannot ${q.pose || (q.swing ? 'swing' : 'walk')}`); } if (q.hold && !raw.items[q.hold]) say(q.hold); } else if (q.is === 'item' ? !raw.items[q.id] : !models.has(q.id)) say(q.id);
      }
      for (const p of s.puffs) { if (!PARTICLES[p.id]) say(p.id); if (![p.x, p.y, p.z, p.age].every(Number.isFinite)) say(`${p.id} is nowhere`); } for (const c of s.cracks) if (!(c[3] >= 0) || !names.has('crack0')) say('crack');
      for (const l of [...s.labels, ...s.chats, ...(s.note ? [{ text: s.note }] : [])]) if (/undefined|NaN|null|Infinity/.test(l.text)) say(l.text); if (s.hud.hearts && !Number.isFinite(s.hud.hearts.hp)) say('hearts');
    }
  }
  assert.deepEqual([...bad], []);
});

test('what a rule decides can be seen', () => {
  const look = (id, v) => { const e = lookUp('game_rule', id, latest); let out = ''; for (let t = 0; t < e.scene.loop; t += 4) { const s = moment(e.scene, t, v); out += JSON.stringify([[...s.grid], s.things, s.puffs.length, s.chats, s.hud, s.sky, s.labels]); } return out; };
  for (const id of Object.keys(RULES)) { const c = RULES[id].control, many = c.type === 'switch' ? [true, false] : c.type === 'steps' ? c.list : [c.min, c.max]; assert.ok(new Set(many.map((x) => look(id, x))).size > 1, `${id} looks the same either way`); }
  for (const id of Object.keys(ATTRIBUTES)) { const e = ATTRIBUTES[id], c = e.control, two = c.type === 'steps' ? [c.list[0], c.list.at(-1)] : [c.min, c.max], see = (v) => { let out = ''; for (let t = 0; t < e.scene.loop; t += 4) out += JSON.stringify(moment(e.scene, t, v)); return out; }; assert.notEqual(see(two[0]), see(two[1]), id); }
  // the old names that turn something off show the opposite
  const off = ruleOf('disableRaids'); assert.equal(off.control.value, false); assert.deepEqual(moment(off.scene, 120, true).things, moment(RULES.raids.scene, 120, false).things); assert.equal(ruleOf('doDaylightCycle'), RULES.advance_time); assert.equal(ruleOf('noSuchRule'), null);
  assert.equal(attributeOf('generic.maxHealth'), ATTRIBUTES.max_health); assert.equal(attributeOf('zombie.spawnReinforcements'), ATTRIBUTES.spawn_reinforcements); assert.equal(attributeOf('generic.nothing'), null);
});

test('recorded particles are complete, and used pictures exist', () => {
  for (const [id, p] of Object.entries(PARTICLES)) {
    if (id === 'elder_guardian') continue; assert.ok(SCENES[p.stage], `${id}: no place ${p.stage}`); const takes = file(`data/3d/motion/${id}.json`); assert.ok(takes.length >= 2, id); assert.ok(takes.flat().length, `${id} shows nothing`);
    for (const k of takes.flat()) { const n = k.two ? k.n / 2 : k.n; assert.ok(n >= 1 && k.t >= 0, id); for (const key of ['x', 'y', 'z', 's', 'p', 'c', 'a', 'r']) if (Array.isArray(k[key])) assert.equal(k[key].length, k.n, `${id} ${key}`); for (const i of [k.p].flat()) assert.ok(motion.at[i], `${id} picture ${i}`); }
    // what falls to the ground stops there, so it was recorded at the height it is played at
    if (!/^(block|item|dust_pillar|falling_water|falling_lava|landing_honey|totem_of_undying|splash)$/.test(id)) continue; const low = Math.min(...takes.flat().map((k) => { let y = 0, m = 1e9; for (const d of [k.y].flat()) { y += d; m = Math.min(m, y); } return m; })) / 100; assert.ok(low >= 0, `${id} sinks to ${low}`);
  }
  for (const place of Object.keys(PLACES)) assert.ok(SCENES[place], place); assert.equal(heightOf(PARTICLES.explosion), 1);
  for (const [x, y, w, h, n = 1] of motion.at) assert.ok(x + w <= motion.sheet[0] && y + h * n <= motion.sheet[1]);
});

test('jumps, falls and hits follow the numbers of the game', () => {
  let top = 0; for (let t = 0; t < 40; t++) top = Math.max(top, fly({ up: 0.42 }, t).y); assert.ok(Math.abs(top - 1.2522) < 0.001, `a jump is 1.2522 blocks high, not ${top}`);
  assert.equal(fly({ up: 0.42 }, 200).y, 0); assert.ok(fly({ y: 4, bounce: 0.8 }, 40).hits > 0); assert.equal(fly({ y: 4 }, 100).hits, 0);
  assert.ok(Math.abs(throughArmor(6, 20) - 1.92) < 0.001); assert.equal(throughArmor(6, 0), 6); assert.ok(throughArmor(20, 15, 8) < throughArmor(20, 15, 0));
  const w = walk([[0, 0, 0], [20, 4, 0]], 10); assert.equal(w.x, 2); assert.equal(Math.round(w.yaw), -90); assert.equal(w.walk, 2);
});

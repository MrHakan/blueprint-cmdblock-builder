import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { game, V } from './helpers.js';
import { loadFile } from '../core/data.js';
import { loadConversion } from '../core/convert.js';
import { modernName, dataValues } from '../core/looks.js';
import { Models, readState, readScene, sceneFaces, extrude } from '../core/model.js';

const [raw, { entities, shapes }, tables] = await Promise.all([loadFile('3d/models.json'), loadFile('3d/entities.json'), loadConversion()]);
const models = new Models(raw), root = new URL('../', import.meta.url), exists = (p) => fs.existsSync(new URL(p, root));
const HELD = /^(egg|ender_pearl|experience_bottle|eye_of_ender|fireball|small_fireball|firework_rocket|snowball|splash_potion|lingering_potion|ice_ball|item|item_display|ominous_item_spawner|painting|falling_block|block_display|item_frame|glow_item_frame|area_effect_cloud|interaction|marker|text_display)$/;

test('every id in every version leads to a picture', () => {
  const has = { item: (n) => raw.items[n]?.length, block: (n) => raw.states[n] || raw.special[n], entity_type: (n) => entities[n] || HELD.test(n), 'worldgen/biome': (n) => exists(`data/3d/biome/${n}.json`) || n === 'the_void', 'worldgen/structure': (n) => exists(`data/3d/structure/${n}.json`), potion: (n) => n === 'empty' || raw.potions[n] !== undefined };     // an empty potion is drawn in its own magenta
  for (const [kind, ok] of Object.entries(has)) {
    const missing = new Set();
    for (const [id, ranges] of game.reg.every(kind)) for (const [a, b] of ranges) for (const i of new Set([a, b])) { const v = game.timeline.get(i), n = modernName(kind, id, v, tables).replace(/\[.*/, ''); if (!ok(n) && !/^(air|cave_air|void_air)$/.test(n)) missing.add(`${id} (${v.id}) → ${n}`); }
    assert.deepEqual([...missing], [], kind);
  }
});

test('every block state can be drawn, with textures that exist', () => {
  const bad = [];
  for (const id of Object.keys(raw.states)) {
    const all = game.states.get(id, game.timeline.latest.index) || {};
    for (let k = 0; k < Math.max(1, ...Object.values(all).map((v) => v.length)); k++) {
      const st = Object.fromEntries(Object.entries(all).map(([n, vals]) => [n, vals[k % vals.length]]));
      for (const f of models.block(id, st)) if (!raw.sprites[f.t] || f.p.some(Number.isNaN) || f.uv.some(Number.isNaN)) bad.push(id);
      for (const p of models.special(id, st)) if (!shapes[p.shape]) bad.push(id);
    }
  }
  assert.deepEqual([...new Set(bad)], []);
  const skins = new Set([...Object.values(entities), ...shapes].flatMap((s) => s.m.map((m) => m.t)).filter(Boolean));
  assert.deepEqual([...skins].filter((t) => !exists(`assets/3d/skin/${t}.png`)), []);
});

test('stairs turn with their facing', () => {
  const high = (facing) => { const f = models.block('oak_stairs', { facing, half: 'bottom', shape: 'straight', waterlogged: 'false' }).filter((x) => x.n === 'u' && x.p[1] > 0.9); return [0, 2].map((i) => f.reduce((n, x) => n + (x.p[i] + x.p[i + 6]) / 2, 0) / f.length).map((x) => Math.round(x * 1000) / 1000); };
  assert.deepEqual(high('north'), [0.5, 0.25]); assert.deepEqual(high('south'), [0.5, 0.75]); assert.deepEqual(high('east'), [0.75, 0.5]); assert.deepEqual(high('west'), [0.25, 0.5]);
});

test('scenes hide what nobody can see, and can be cut', () => {
  const count = (sc, opt = {}) => { let n = 0; sceneFaces(models, sc, { ...opt, face: () => n++ }); return n; }, box = (n) => ({ sx: n, sy: n, sz: n, p: ['stone'], ids: new Uint16Array(n ** 3) });
  assert.equal(count(box(1)), 5); assert.equal(count(box(4)), 5 * 16); assert.equal(count(box(4), { top: 2 }), 16 + 4 * 8);
  for (const [dir, least] of [['biome', 67], ['structure', 52]]) {
    const files = fs.readdirSync(new URL(`data/3d/${dir}/`, root)); assert.ok(files.length >= least, `${files.length} ${dir}s`);
    for (const f of files) { const sc = readScene(JSON.parse(fs.readFileSync(new URL(`data/3d/${dir}/${f}`, root)))); assert.ok(sc.ids.every((i) => i < sc.p.length), f); for (const s of sc.p) { const [id] = readState(s); assert.ok(raw.states[id] || /^(air|water|lava)$/.test(id), `${f}: ${s}`); } }
  }
  assert.ok(count(readScene(JSON.parse(fs.readFileSync(new URL('data/3d/biome/plains.json', root))))) > 2000);
});

test('flat items get an edge around their outline', () => {
  const f = extrude(2, 2, (x, y) => x === 0 && y === 0); assert.equal(f.length, 6); assert.deepEqual(f.slice(2).map((x) => x.n).sort(), ['d', 'e', 'u', 'w']);
});

test('old blocks show each data value', () => {
  assert.equal(dataValues('block', 'wool', tables)[14][1], 'red_wool'); assert.equal(modernName('entity_type', 'PigZombie', V('1.10.2'), tables), 'zombified_piglin'); assert.equal(modernName('block', 'grass', V('1.12.2'), tables).replace(/\[.*/, ''), 'grass_block'); assert.equal(modernName('block', 'grass', V('1.16.5'), tables), 'short_grass');
});

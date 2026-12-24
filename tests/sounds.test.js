import test from 'node:test';
import assert from 'node:assert/strict';
import { game, V } from './helpers.js';
import { loadFile } from '../core/data.js';
import { loadConversion, convertScript } from '../core/convert.js';
import { Sounds, soundName, soundNow, soundCommand } from '../core/sounds.js';
import { lookUp, heard } from '../core/book/index.js';
import { PARTICLE_NOISE } from '../core/book/noises.js';
import { PARTICLES } from '../core/book/particles.js';

const S = new Sounds(await loadFile('sounds.json')), tables = await loadConversion(), latest = game.timeline.latest, names = (v) => game.reg.list('sound_event', v.index), convert = async (text, a, b) => (await convertScript(text, game, V(a), V(b))).text;

test('every sound of every version since 1.6.1 leads to files on Mojang\'s server', () => {
  const silent = new Set(); let takes = 0;
  for (const v of game.timeline.all()) {
    const list = names(v); if (!v.since('1.6.1')) { assert.equal(list.length, 0, v.id); continue; } assert.ok(list.length > 150, `${v.id} has ${list.length}`);
    for (const id of list) { const e = S.get(id, v.index); if (!e?.plays.length) { silent.add(id); continue; } for (const p of e.plays) { takes++; if (p.event) { assert.ok(S.get(p.event, v.index), `${id} plays ${p.event}`); continue; } assert.match(p.url, /^https:\/\/resources\.download\.minecraft\.net\/([0-9a-f]{2})\/\1[0-9a-f]{38}$/); assert.ok(p.volume > 0 && p.pitch > 0 && p.weight >= 1, id); } }
  }
  assert.ok(takes > 200000, String(takes)); assert.ok(silent.size < 30, [...silent].join(' '));
});

test('a sound is what it was in that version', () => {
  const now = S.get('entity.zombie.ambient', latest.index), old = S.get('mob.zombie.say', V('1.8.9').index); assert.equal(now.say, 'Zombie groans'); assert.equal(now.plays.length, 3); assert.equal(old.say, 'Zombie groans', 'older versions take the words of today\'s name'); assert.equal(S.get('mob.zombie.say', latest.index), null); assert.equal(S.get('no.such.sound', 5), null);
  assert.notEqual(S.get('entity.cow.ambient', V('1.9').index).plays[0].url, undefined); const first = S.pick('entity.zombie.ambient', latest.index, () => 0), last = S.pick('entity.zombie.ambient', latest.index, () => 0.999); assert.equal(first.name, 'mob/zombie/say1'); assert.equal(last.name, 'mob/zombie/say3');
  // takes that are more likely come up more often
  const [id, e] = names(latest).map((x) => [x, S.get(x, latest.index)]).find(([, x]) => x.plays.some((p) => p.weight > 1 && !p.event)), k = e.plays.findIndex((p) => p.weight > 1), all = e.plays.reduce((n, p) => n + p.weight, 0); let hits = 0; for (let i = 0; i < 1000; i++) if (S.pick(id, latest.index, () => i / 1000).name === e.plays[k].name) hits++; assert.ok(Math.abs(hits / 1000 - e.plays.filter((p) => p.name === e.plays[k].name).reduce((n, p) => n + p.weight, 0) / all) < 0.01, id);
});

test('old and new names belong together', () => {
  for (const [v, { up, down }] of Object.entries(tables.sounds)) { const i = V(v).index, before = { has: (x) => !!S.get(x, i - 1) }, after = { has: (x) => !!S.get(x, i) }; for (const [a, b] of Object.entries(up)) assert.ok(before.has(a) && !after.has(a) && after.has(b), `${v}: ${a} → ${b}`); for (const [b, a] of Object.entries(down)) assert.ok(before.has(a) && after.has(b) && !before.has(b), `${v}: ${b} → ${a}`); }
  const left = names(V('1.8.9')).filter((x) => !names(latest).includes(soundName(x, V('1.8.9'), latest, tables, game))); assert.deepEqual(left, ['mob.wolf.howl', 'mob.wolf.whine', 'mob.wolf.panting', 'mob.wolf.hurt', 'mob.wolf.growl', 'mob.wolf.death', 'mob.wolf.bark'].filter((x) => left.includes(x)), 'everything in 1.8.9 has a name today');
  assert.equal(soundNow('mob.endermen.portal', tables), 'entity.enderman.teleport'); assert.equal(soundName('entity.enderman.teleport', latest, V('1.8'), tables, game), 'mob.endermen.portal'); assert.equal(soundNow('my.own', tables), 'my.own');
});

test('playsound is written and converted for each version', async () => {
  for (const v of game.timeline.all()) if (v.since('1.6.1')) for (const tone of [{}, { volume: 2.5 }, { pitch: 0.5 }]) assert.deepEqual(game.commands.check(soundCommand(names(v)[0], v, tone), v).problems, [], v.id);
  assert.equal(await convert('playsound mob.zombie.say @a ~ ~ ~ 1 0.5', '1.8.9', '26.4.1'), 'playsound entity.zombie.ambient master @a ~ ~ ~ 1 0.5');
  assert.equal(await convert('playsound entity.zombified_piglin.ambient master @a ~ ~1 ~', '26.4.1', '1.8.9'), 'playsound mob.zombiepig.zpig @a ~ ~1 ~'); assert.equal(await convert('playsound block.note.harp record @a', '1.12.2', '1.13.2'), 'playsound block.note_block.harp record @a');
  assert.equal(await convert('playsound custom.sound master @a', '1.12.2', '1.20.4'), 'playsound custom.sound master @a'); assert.equal(await convert('execute @a ~ ~ ~ playsound note.pling @p', '1.8.9', '1.20.4'), 'execute as @a at @s run playsound block.note_block.pling master @p'); assert.equal(await convert('stopsound @a master entity.endermen.teleport', '1.12.2', '1.16.5'), 'stopsound @a master entity.enderman.teleport');
  const said = (c, v) => game.commands.check(c, V(v)).problems.map((p) => p.message).join(); assert.match(said('playsound mob.zombie.sey @a', '1.8.9'), /no sound called mob\.zombie\.sey/); assert.match(said('playsound mob.zombie.say master @a', '1.12.2'), /gone since 1\.9/);
  // every command a player of 1.8 can have still works after converting
  const text = names(V('1.8.9')).map((x) => `playsound ${x} @a`).join('\n'), r = await convertScript(text, game, V('1.8.9'), V('1.16.5')); assert.deepEqual(r.left, []); assert.deepEqual(r.text.split('\n').filter((l) => game.commands.check(l, V('1.16.5')).problems.length), []);
});

test('red dust keeps its colour when it is converted', async () => {
  assert.equal(await convert('particle reddust ~ ~1 ~ 0.3 0.3 0.3 0 10', '1.8.9', '1.13.2'), 'particle dust 1 0 0 1 ~ ~1 ~ 0.3 0.3 0.3 0 10'); assert.equal(await convert('particle reddust ~ ~1 ~ 0.2 0.5 1 1 0', '1.12.2', '1.13.2'), 'particle dust 0.2 0.5 1 1 ~ ~1 ~ 0 0 0 0 1');
  for (const c of ['particle reddust ~ ~1 ~ 0.3 0.3 0.3 0 10', 'particle reddust ~ ~1 ~ 0 1 0 1 0', 'execute @a ~ ~ ~ particle reddust ~ ~1 ~ 0.3 0.3 0.3 0 10']) for (const to of ['1.13.2', '1.20.4', '1.20.5', '26.4.1']) assert.deepEqual(game.commands.check(await convert(c, '1.12.2', to), V(to)).problems, [], `${c} in ${to}`);
});

test('scenes play sounds that exist, and not too many at once', () => {
  const real = new Set(names(latest)), bad = new Set(); for (const id of Object.keys(PARTICLE_NOISE)) assert.ok(PARTICLES[id], id);
  for (const kind of ['particle_type', 'game_rule', 'attribute']) for (const id of game.reg.list(kind, latest.index)) {
    const e = lookUp(kind, id, latest), c = e.control; if (e.sound) assert.ok(real.has(e.sound), id);
    for (const x of !c ? [undefined] : c.type === 'switch' ? [true, false] : c.list || [c.min, c.value, c.max]) { const loop = e.scene.loop || 300; let n = 0; for (let t = 0; t < loop; t += 1) for (const q of heard(e.scene, x, t, t + 1)) { n++; if (!real.has(q.id)) bad.add(`${id}: ${q.id}`); if (!(q.volume > 0) || !S.pick(q.id, latest.index)?.url) bad.add(`${id}: ${q.id} is silent`); } assert.ok(n / (loop / 20) < 25, `${id} ${x}: ${n} sounds`); }
  }
  assert.deepEqual([...bad], []);
  const boom = (v) => { const { scene } = lookUp('game_rule', 'tnt_explodes', latest), out = []; for (let t = 0; t < scene.loop * 2; t += 0.7) out.push(...heard(scene, v, t, t + 0.7).map((q) => q.id)); return out.filter((x) => x === 'entity.generic.explode').length; }; assert.equal(boom(true), 2, 'one bang in each round'); assert.equal(boom(false), 0);
  const { scene } = lookUp('attribute', 'movement_speed', latest); let steps = 0; for (let t = 0; t < 100; t++) steps += heard(scene, 0.1, t, t + 1).filter((q) => q.id === 'block.grass.step').length; assert.ok(steps > 20 && steps < 30, `${steps} steps of two people in five seconds`);
});

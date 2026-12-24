import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { game, V, ok, why } from './helpers.js';

const verdicts = JSON.parse(fs.readFileSync(new URL('./verdicts.json', import.meta.url)));
// Where we differ from the game on purpose, or cannot know better:
const DIFFERENT = {
  'give @p diamond_sword[enchantments={levels:{sharpness:5}}]': 'values inside components are not checked',
  'execute if predicate a:b run say hi': 'the predicate could come from a data pack',
  'summon falling_block ~ ~1 ~ {BlockState:{Name:"stone"},Time:1}': 'the game accepts it, then drops sand',
  'summon falling_block ~ ~1 ~ {BlockState:{id:"stone"},Time:1}': 'the game accepts it, then drops sand',
};
for (const [id, answers] of Object.entries(verdicts)) {
  test(`agrees with the real ${id} about ${Object.keys(answers).length} commands`, () => {
    for (const [cmd, says] of Object.entries(answers)) {
      if (DIFFERENT[cmd]) continue;
      assert.equal(ok(cmd, id), says === true, `${cmd}\n  the game: ${says === true ? 'fine' : says}\n  us: ${why(cmd, id)[0] || 'fine'}`);
    }
  });
}

test('covers every release from 1.4.2 on', () => {
  assert.equal(game.timeline.list[0].id, '1.4.2');
  assert.ok(game.timeline.list.length >= 96);
  for (const v of game.timeline.all()) assert.ok(ok('say hi', v.id), v.id);
});

test('knows when commands and ids came and went', () => {
  assert.deepEqual(why('give @p mace', '1.20.4'), ['mace was added in 1.21']);
  assert.deepEqual(why('testfor @p', '1.13'), ['/testfor is gone since 1.13']);
  assert.deepEqual(why('random value 1..5', '1.19'), ['/random was added in 1.20.2']);
  assert.deepEqual(why('gamerule doFireTick false', '26.4.1'), ['doFireTick is gone since 1.21.11']);
  assert.deepEqual(why('gamerule keep_inventory true', '1.20'), ['keep_inventory was added in 1.21.11']);
});

test('old syntax only works in old versions', () => {
  const pairs = [
    ['execute @a ~ ~ ~ say hi', 'execute as @a at @s run say hi'],
    ['effect @p speed 30 1 true', 'effect give @p speed 30 1 true'],
    ['give @p wool 1 14', 'give @p red_wool 1'],
    ['kill @e[type=item,r=5]', 'kill @e[type=item,distance=..5]'],
    ['setblock ~ ~ ~ command_block 0 replace {Command:"say hi"}', 'setblock ~ ~ ~ command_block{Command:"say hi"}'],
  ];
  for (const [old, now] of pairs) { assert.ok(ok(old, '1.12.2'), old); assert.ok(!ok(old, '1.13'), old); assert.ok(ok(now, '1.13'), now); assert.ok(!ok(now, '1.12.2'), now); }
});

test('selectors follow their history', () => {
  assert.ok(!ok('kill @e', '1.7.10')); assert.ok(ok('kill @e', '1.8'));
  assert.match(why('tp @s ~ ~1 ~', '1.11.2')[0], /@s needs 1\.12/);
  assert.match(why('kill @n', '1.20.6')[0], /@n needs 1\.21/);
});

test('players can be asked for by type since 1.8', () => {
  for (const v of game.timeline.all()) if (v.since('1.8')) for (const t of ['type=%', 'type=!%', 'type=%,limit=1'].slice(0, v.brigadier ? 3 : 2)) { const c = `kill @e[${t.replace('%', v.since('1.11') ? 'player' : 'Player')}]`; assert.ok(ok(c, v.id), `${v.id}: ${c} ${why(c, v.id)[0]}`); }
  assert.ok(!ok('summon player ~ ~ ~', '1.12.2'));
});

test('suggests what the version has', () => {
  const at = (text, id) => game.commands.complete(text, V(id))?.items.map((i) => i.label) || [];
  assert.ok(at('give @p gold', '26.4.1').includes('golden_spear'));
  assert.ok(!at('give @p gold', '1.21').includes('golden_spear'));
  assert.ok(at('setblock ~ ~ ~ chain_command_block[', '1.13').includes('facing='));
  assert.ok(at('execute as @a ', '26.4.1').includes('at'));
  assert.ok(at('summon Creep', '1.8.9').includes('Creeper'));
});

test('offers a fix for slips', () => {
  const p = game.commands.check('sya hi', V('26.4.1')).problems[0];
  assert.equal(p.replace, 'say');
  assert.equal(game.commands.check('give @p diamnd', V('26.4.1')).problems[0].near, 'diamond');
});

test('old commands arrive when real servers of the time say they do', () => {
  assert.ok(ok('kill', '1.4.7'));
  assert.ok(!ok('testfor @p', '1.4.7')); assert.ok(ok('testfor @p', '1.5.2'));
  assert.ok(ok('effect @p 1 30 2', '1.5.2')); assert.ok(!ok('effect @p 1 30 2', '1.4.7'));
  assert.ok(!ok('spreadplayers 0 0 5 50 false @a', '1.5.2')); assert.ok(ok('spreadplayers 0 0 5 50 false @a', '1.6.4'));
});

test('no registry is empty in one version and full in the ones around it', () => {
  const all = game.timeline.all(); for (const reg of Object.keys(game.reg.maps)) { const n = all.map((v) => game.reg.list(reg, v.index).length), from = n.findIndex(Boolean), to = n.findLastIndex(Boolean); for (let i = from; i <= to; i++) assert.ok(n[i], `${reg} is empty in ${all[i].id}`); }
  assert.ok(game.reg.list('worldgen/structure', V('1.21.1').index).includes('trial_chambers'));
});

test('data for a summoned mob is judged by the version it was written for', () => {
  const says = (cmd, id) => game.commands.check(cmd, V(id)).problems.map((p) => `${p.severity} ${p.code}`);
  const at = (nbt) => `execute as @a at @s run summon zombie ~ ~ ~ ${nbt}`, W = ['warning version'], T = ['warning text'];
  for (const [nbt, id, want] of [
    ['{equipment:{head:{id:"iron_helmet",count:1}}}', '1.21.4', W], ['{equipment:{head:{id:"iron_helmet",count:1}}}', '1.21.5', []],
    ['{HandItems:[{id:"bow",count:1},{}]}', '1.21.4', []], ['{HandItems:[{id:"bow",count:1},{}]}', '1.21.5', W],
    ['{drop_chances:{head:0f}}', '1.21.4', W], ['{drop_chances:{head:0f}}', '26.4.1', []],
    ['{attributes:[{id:"max_health",base:40d}]}', '1.20.6', W], ['{attributes:[{id:"max_health",base:40d}]}', '1.21.1', W], ['{attributes:[{id:"max_health",base:40d}]}', '1.21.2', []],
    ['{attributes:[{id:"generic.max_health",base:40d}]}', '1.21.1', []], ['{Attributes:[{Name:"generic.max_health",Base:40d}]}', '1.20.6', []], ['{Attributes:[{Name:"generic.max_health",Base:40d}]}', '1.21', W],
    ['{CustomName:{text:"Bob"}}', '1.21.4', T], ['{CustomName:{text:"Bob"}}', '1.21.5', []], [`{CustomName:'{"text":"Bob"}'}`, '1.21.4', []], [`{CustomName:'{"text":"Bob"}'}`, '1.21.5', T], ['{CustomName:"Bob"}', '1.21.5', []],
    ['{Passengers:[{id:"skeleton",equipment:{}}]}', '1.21.4', W],
  ]) assert.deepEqual(says(at(nbt), id), want, `${id} ${nbt}`);
  // the same words in somebody's own data mean nothing
  assert.deepEqual(says('data merge storage my:data {equipment:{},Attributes:[]}', '1.21.4'), []);
  assert.deepEqual(says('execute summon zombie run data merge storage my:data {equipment:{}}', '1.21.4'), []);
});

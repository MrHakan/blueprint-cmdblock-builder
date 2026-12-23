import test from 'node:test';
import assert from 'node:assert/strict';
import { game, V } from './helpers.js';
import { compile, readGraph } from '../core/graph.js';
import { loadConversion } from '../core/convert.js';
import { parseScript, checkScript } from '../core/script.js';
import { world, simulate, meaning, tidy, randomGraph, fromChat } from './logic-sim.js';

const tables = await loadConversion();
const L = (from, out, to) => ({ from, out, to, in: 'Exec' });
const N = (id, type, data = {}) => ({ id, type, x: id * 10, y: id * 10, data });
const build = (nodes, links, v = '26.4.1') => compile({ nodes, links }, V(v), game, tables);
const play = (r, prepare = () => {}, seed) => { const w = world(seed); prepare(w); return simulate(r.script, w); };
const score = (n) => (w) => w.scores.set('#you|v', n);

const shop = () => [[N(1, 'setup'), N(2, 'if_condition', { conditionType: 'if score', condition: '#you v matches 5..' }), N(3, 'custom', { command: 'scoreboard players remove #you v 5' }), N(4, 'say', { message: 'sword' }), N(5, 'say', { message: 'too poor' }), N(6, 'say', { message: 'bye' })],
  [L(1, 'Exec', 2), L(2, 'True', 3), L(3, 'Exec', 4), L(2, 'False', 5), L(2, 'After', 6)]];

test('If runs one branch, even when the branch changes the answer', () => {
  const r = build(...shop());
  assert.deepEqual(play(r, score(5)), ['@: sword', '@: bye']);
  assert.deepEqual(play(r, score(4)), ['@: too poor', '@: bye']);
});

test('one command under If stays one plain command', () => {
  const r = build([N(1, 'setup'), N(2, 'if_condition', { conditionType: 'if entity', condition: '@e[tag=low]' }), N(3, 'say', { message: 'hi' })], [L(1, 'Exec', 2), L(2, 'False', 3)]);
  assert.equal(r.script, '# Setup\nexecute unless entity @e[tag=low] run say hi\n');
});

test('No is the exact opposite of Yes, also for a compound question', () => {
  const r = build([N(1, 'setup'), N(2, 'if_condition', { conditionType: 'if score', condition: '#you v matches 5.. if entity @e[tag=nobody]' }), N(3, 'say', { message: 'no' })], [L(1, 'Exec', 2), L(2, 'False', 3)]);
  assert.deepEqual(play(r, score(9)), ['@: no']);
});

test('Execute as keeps its targets, whatever happens to them on the way', () => {
  const chain = (as, ...cmds) => build([N(1, 'setup'), N(2, 'execute', { as, at: '@s' }), ...cmds.map((c, i) => N(3 + i, 'custom', { command: c }))], [L(1, 'Exec', 2), L(2, 'Do', 3), ...cmds.slice(1).map((_, i) => L(3 + i, 'Exec', 4 + i))]);
  assert.deepEqual(tidy(play(chain('@e[tag=low]', 'tag @s remove low', 'say still me'))), ['Ann: still me', 'Bob: still me']);
  const said = play(chain('@e[tag=m,sort=random,limit=1]', 'say one', 'say two', 'say three'), undefined, 5).map((l) => l.split(':')[0]);
  assert.equal(new Set(said).size, 1);
  const w = world(); simulate(chain('@e[tag=low]', 'say a', 'say b').script, w);
  assert.ok(w.ents.every((e) => ![...e.tags].some((t) => t.startsWith('bp_'))), 'marks are cleaned up');
});

test('inside Execute as, everyone gets their own answer', () => {
  const r = build([N(1, 'setup'), N(2, 'execute', { as: '@e[tag=m]', at: '@s' }), N(3, 'if_condition', { conditionType: 'if score', condition: '@s v matches 2..' }), N(4, 'custom', { command: 'scoreboard players set @s v 0' }), N(5, 'say', { message: 'rich' }), N(6, 'say', { message: 'poor' })], [L(1, 'Exec', 2), L(2, 'Do', 3), L(3, 'True', 4), L(4, 'Exec', 5), L(3, 'False', 6)]);
  const log = play(r, (w) => { w.scores.set('Ann|v', 3); w.scores.set('Dot|v', 2); w.scores.set('Bob|v', 1); });
  assert.deepEqual(tidy(log), ['Ann: rich', 'Dot: rich', 'Bob: poor', 'Cid: poor', 'Eve: poor']);
});

test('"only if it worked" looks at the right command and the right target', () => {
  const r = build([N(1, 'setup'), N(2, 'execute', { as: '@e[tag=m]', at: '' }), N(3, 'custom', { command: 'tag @s remove low' }), N(4, 'say', { message: 'was low', conditional: true }), N(5, 'say', { message: 'and again', conditional: true }), N(6, 'say', { message: 'all' })], [L(1, 'Exec', 2), L(2, 'Do', 3), L(3, 'Exec', 4), L(4, 'Exec', 5), L(5, 'Exec', 6)]);
  assert.deepEqual(tidy(play(r)), ['Ann: was low', 'Bob: was low', 'Ann: and again', 'Bob: and again', 'Ann: all', 'Bob: all', 'Cid: all', 'Dot: all', 'Eve: all']);
  const bad = build([N(1, 'setup'), N(2, 'if_condition', { conditionType: 'if score', condition: '#you v matches 1' }), N(3, 'say', { message: 'x', conditional: true })], [L(1, 'Exec', 2), L(2, 'True', 3)]);
  assert.match(bad.issues.find((i) => i.node === 3).message, /nothing for it to depend on/);
});

test('branches that meet again run the rest once', () => {
  const r = build([N(1, 'setup'), N(2, 'if_condition', { conditionType: 'if score', condition: '#you v matches 1' }), N(3, 'say', { message: 'a' }), N(4, 'say', { message: 'b' }), N(5, 'say', { message: 'end' })], [L(1, 'Exec', 2), L(2, 'True', 3), L(2, 'False', 4), L(3, 'Exec', 5), L(4, 'Exec', 5)]);
  assert.equal(r.script.match(/say end/g).length, 1);
  assert.deepEqual(play(r, score(1)), ['@: a', '@: end']); assert.deepEqual(play(r, score(2)), ['@: b', '@: end']);
});

test('variables do not leak between branches, and Repeat counts', () => {
  const r = build([N(1, 'setup'), N(2, 'variable_set', { name: 'x', value: 'old' }), N(3, 'if_condition', { conditionType: 'if score', condition: '#you v matches 1' }), N(4, 'variable_set', { name: 'x', value: 'new' }), N(5, 'say', { message: 'yes $(x)' }), N(6, 'say', { message: 'no $(x)' }), N(7, 'say', { message: 'after $(x)' })], [L(1, 'Exec', 2), L(2, 'Exec', 3), L(3, 'True', 4), L(4, 'Exec', 5), L(3, 'False', 6), L(3, 'After', 7)]);
  assert.deepEqual(play(r, score(2)).slice(0, 1), ['@: no old']); assert.deepEqual(play(r, score(1)).slice(0, 1), ['@: yes new']);
  assert.match(r.issues.find((i) => i.node === 7).message, /set in only one branch/);
  const loop = build([N(1, 'setup'), N(2, 'loop', { iterations: 2, variable: 'i' }), N(3, 'loop', { iterations: 2, variable: 'j' }), N(4, 'say', { message: '$(i)$(j)' })], [L(1, 'Exec', 2), L(2, 'Loop Body', 3), L(3, 'Loop Body', 4)]);
  assert.deepEqual(play(loop), ['@: 11', '@: 12', '@: 21', '@: 22']);
});

test('cards that never run say so', () => {
  const r = build([N(1, 'setup'), N(2, 'say'), N(3, 'say'), N(4, 'say')], [L(1, 'Exec', 2), L(3, 'Exec', 4)]);
  assert.deepEqual(r.issues.map((i) => i.node), [3, 4]);
});

test('before 1.13, If is built from test and conditional blocks', () => {
  const [nodes, links] = shop(), v = V('1.12.2'), r = compile({ nodes, links }, v, game, tables);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(checkScript(parseScript(r.script), game, v).filter((p) => p.severity === 'error'), []);
  assert.match(r.script, /scoreboard players test #you v 5 \*\n\[CCA\] scoreboard players set #bp bp_if1 1/);
});

for (const [name, haltedStores] of [['and stores nothing when a command is stopped early', false], ['and stores 0 when a command is stopped early', true]]) {
  test(`6000 random graphs do exactly what their cards say, ${name}`, () => {
    let busy = 0;
    for (let seed = 1; seed <= 6000; seed++) {
      const plain = randomGraph(seed, { size: 10 + (seed % 20) }), g = seed % 3 ? plain : fromChat(plain), r = compile(g, V('26.4.1'), game, tables);
      if (r.issues.some((i) => !i.soft && !/Connect|Not connected|only one branch|Nothing leads/.test(i.message))) assert.fail(`${seed}: ${JSON.stringify(r.issues)}`);
      const prepare = (w) => { ['#a', '#b', '#c'].forEach((n, i) => w.scores.set(`${n}|v`, (seed >> i) % 4)); w.ents.forEach((e, i) => w.scores.set(`${e.name}|v`, (seed + i) % 4)); return w; };
      const want = tidy(meaning(g, prepare(world(seed)))), got = tidy(simulate(r.script, prepare(world(seed)), { haltedStores }));
      if (want.length > 4) busy++;
      assert.deepEqual(got, want, `seed ${seed}\n${r.script}`);
    }
    assert.ok(busy > 1500, `only ${busy} graphs had something to say`);
  });
}
test('random graphs are valid commands from 1.9 on, or say why not', () => {
  for (const id of ['1.9', '1.12.2', '1.13', '1.16.5', '1.20.4', '1.21.5', '26.4.1']) for (let seed = 1; seed <= 200; seed++) {
    const r = compile(randomGraph(seed, { targets: V(id).brigadier }), V(id), game, tables), bad = checkScript(parseScript(r.script), game, V(id)).filter((p) => p.severity === 'error');
    if (bad.length && !r.issues.some((i) => !i.soft)) assert.fail(`${id} seed ${seed}: ${bad[0].message}\n${r.script}`);
  }
});

test('the fields of the If card ask what they say', () => {
  const ask = (data) => { const r = build([N(1, 'setup'), N(2, 'if_condition', data), N(3, 'say', { message: 'x' })], [L(1, 'Exec', 2), L(2, 'True', 3)]); return [r.script.split('\n')[1].replace(/^execute | run say x$/g, ''), r.issues.map((i) => i.message)]; };
  assert.deepEqual(ask({}), ['if score @p points matches 5..', []]);
  assert.deepEqual(ask({ compare: 'max', amount: '3', who: '#a' }), ['if score #a points matches ..3', []]);
  assert.deepEqual(ask({ compare: 'is', amount: '-2' }), ['if score @p points matches -2', []]);
  assert.deepEqual(ask({ compare: 'between', amount: '9 to 1' }), ['if score @p points matches 1..9', []]);
  assert.deepEqual(ask({ compare: '>', amount: '#best record' }), ['if score @p points > #best record', []]);
  assert.deepEqual(ask({ conditionType: 'if block', block: 'minecraft:gold_block' }), ['if block ~ ~-1 ~ minecraft:gold_block', []]);
  assert.deepEqual(ask({ conditionType: 'if entity', condition: '@e[type=pig]' }), ['if entity @e[type=pig]', []]);
  assert.match(ask({ amount: 'five' })[1][0], /whole numbers/);
  assert.match(ask({ compare: 'between', amount: '4' })[1][0], /two numbers/);
});

test('before 1.13, Execute as keeps its targets with tags, and in 1.8 with scores', () => {
  const g = { nodes: [N(1, 'setup'), N(2, 'execute', { as: '@r[type=armor_stand]', at: '@s' }), N(3, 'say', { message: 'a' }), N(4, 'say', { message: 'b' })], links: [L(1, 'Exec', 2), L(2, 'Do', 3), L(3, 'Exec', 4)] };
  const text = (id) => { const r = compile(g, V(id), game, tables); assert.deepEqual(r.issues, [], id); assert.deepEqual(checkScript(parseScript(r.script), game, V(id)).filter((p) => p.severity === 'error').map((p) => p.message), [], id); return r.script; };
  assert.match(text('1.12.2'), /scoreboard players tag @r\[type=armor_stand\] add bp_as1\nexecute @e\[tag=bp_as1\] ~ ~ ~ say a\nexecute @e\[tag=bp_as1\] ~ ~ ~ say b\nscoreboard players tag @e\[tag=bp_as1\] remove bp_as1/);
  assert.match(text('1.8.9'), /scoreboard players set @r\[type=ArmorStand\] bp_as1 1\nexecute @e\[score_bp_as1_min=1\] ~ ~ ~ say a/);
});

test('saving and opening a graph does not change what it asks', () => {
  for (const data of [{}, { conditionType: 'if entity' }, { conditionType: 'if entity', entity: '@e[type=pig]' }, { conditionType: 'unless score', condition: '@p a matches 1' }, { conditionType: 'if block' }]) {
    const g = { version: 2, nodes: [N(1, 'setup'), N(2, 'if_condition', data), N(3, 'say', { message: 'x' })], links: [L(1, 'Exec', 2), L(2, 'True', 3)] };
    assert.equal(compile(readGraph(JSON.parse(JSON.stringify(g))), V('26.4.1'), game, tables).script, compile(g, V('26.4.1'), game, tables).script);
  }
  const old = readGraph({ version: 2, nodes: [N(1, 'setup'), N(2, 'if_condition', { conditionType: 'unless score', condition: '#you v matches 1' }), N(3, 'say', { message: 'not one' }), N(4, 'say', { message: 'one' })], links: [L(1, 'Exec', 2), L(2, 'True', 3), L(2, 'False', 4)] });
  assert.equal(old.nodes[1].data.conditionType, 'if score');
  for (const [n, says] of [[1, '@: one'], [2, '@: not one']]) assert.deepEqual(play(compile(old, V('26.4.1'), game, tables), score(n)), [says]);
});

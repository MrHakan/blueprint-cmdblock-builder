// The preview's world: does it do what the blocks do, and does a game survive a change of version?
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { game, V } from './helpers.js';
import { EXAMPLES } from '../ui/examples.js';
import { World, stage, enter } from '../core/sim/index.js';
import { outline } from '../core/sim/world.js';
import { parseScript, checkScript, namesIn, breaks } from '../core/script.js';
import { compile, readGraph, graphFromScript, calls } from '../core/graph.js';
import { loadConversion } from '../core/convert.js';
import { loadFile } from '../core/data.js';
import { weigh } from '../core/weigh.js';
import { POSED, LIKE, sameCorners } from '../ui/stage.js';

const tables = await loadConversion(), buckshot = readGraph(await loadFile('examples/buckshot-roulette.json'));
const put = (w, script, id) => enter(w, stage(script, game, tables, V(id), { wrap: 24 }));
const run = (w, n) => { for (let i = 0; i < n; i++) w.step(); return w; };
const said = (w) => w.players[0].chat.map((c) => c.runs.map((r) => r.t).join(''));
const score = (w, n, o = 'v') => w.score(n, o);

test('a chain runs within the tick, and a conditional block looks behind itself', () => {
  const w = put(new World(), '# Setup\nscoreboard objectives add v dummy\nscoreboard players set #a v 1\nkill @e[type=egg]\n[CCA] scoreboard players set #a v 2\nscoreboard players set #b v 3\n\n# Controller\nscoreboard players add #t v 1\n', '1.21.4');
  run(w, 2); assert.equal(score(w, '#a'), 1); assert.equal(score(w, '#b'), 3); const t = score(w, '#t'); run(w, 10); assert.equal(score(w, '#t'), t + 10);
});
test('an event waits until another section calls it by name', () => {
  const src = '# Setup\nscoreboard objectives add v dummy\n\n# Manual go\n[button] data merge block {bell} {auto:1b}\n\n# Event bell\nscoreboard players add #n v 1\ndata merge block {bell} {auto:0b}\n';
  for (const id of ['1.13', '26.4.1']) {
    assert.deepEqual(checkScript(parseScript(src), game, V(id), { colours: false, names: namesIn(src) }).filter(breaks), []);
    const w = run(put(new World(), src, id), 20); assert.ok(!score(w, '#n'), id); const b = [...w.blocks.values()].find((x) => /button/.test(x.id)); w.press(b.at); run(w, 20); assert.equal(score(w, '#n'), 1, id);
  }
  const wrong = src.replace('{bell} {auto:1b}', '{bel} {auto:1b}'); assert.ok(checkScript(parseScript(wrong), game, V('26.4.1'), { colours: false, names: namesIn(wrong) }).some(breaks), 'a name nobody has');
  const g = graphFromScript(src, V('26.4.1'), game); assert.equal(g.nodes.filter((n) => n.type === 'event').length, 1); assert.match(compile(g, V('26.4.1'), game, tables).script, /# Event bell/);
});
test('old syntax plays as well', () => {
  const w = run(put(new World(), '# Setup\nscoreboard objectives add v dummy\nsummon Pig ~ ~2 ~ {CustomName:"Bob",NoAI:1b}\nscoreboard players set @e[type=Pig] v 4\nexecute @e[type=Pig] ~ ~ ~ say hi\n', '1.9'), 5);
  assert.equal(w.entities.filter((e) => e.type === 'pig').length, 1); assert.ok(said(w).some((l) => /hi/.test(l))); assert.equal(w.unknown.size, 0);
});
test('a display goes on with its move when the version changes', () => {
  const src = '# Setup\nsummon block_display 0 5 0 {Tags:["d"],teleport_duration:20,block_state:{Name:"stone"}}\n\n# Manual\n[button] tp @e[tag=d] 10 5 0\n';
  const w = run(put(new World(), src, '1.21.4'), 5); w.press([...w.blocks.values()].find((b) => /button/.test(b.id)).at); run(w, 6); const e = [...w.tagged('d')][0], { from, to, at } = e.glide;
  put(w, src.replace('Name:"stone"', 'id:"stone"'), '26.4.1'); run(w, 2); assert.equal([...w.tagged('d')][0], e); assert.deepEqual([e.glide.from, e.glide.to, e.glide.at], [from, to, at]);
});

/** A match for two, played by clicking. @param swap versions to go through while it runs */
const ready = new Map(), staged = (id) => { if (!ready.has(id)) ready.set(id, stage(compile(buckshot, V(id), game, tables).script, game, tables, V(id), { wrap: 24 })); return ready.get(id); };
function match(id, swap = []) {
  const w = enter(new World({ seed: 7 }), staged(id)), log = []; let k = 0;
  const go = (n) => { for (let i = 0; i < n; i++) { if (swap.length && w.time % 37 === 36) enter(w, staged(swap[k++ % swap.length])); w.step(); } }, S = (n) => w.score(n, 'br26'), press = (p, tag) => { const e = [...w.tagged(tag)][0]; if (e) w.click(w.players[p], { entity: e }); };
  go(10); press(0, 'br26.c.1_0'); go(3); press(1, 'br26.c.2_0'); go(5); press(0, 'br26.c.1_1'); go(3); press(1, 'br26.c.2_1'); go(5); press(0, 'br26.c.1_2'); go(320);
  for (let i = 0; i < 10; i++) { const p = S('#turn') === 2 ? 1 : 0; press(p, `br26.c.${p + 1}_${i % 3 === 0 ? 4 : 5}`); go(140); log.push(['#state', '#turn', '#hp1', '#hp2', '#live'].map(S).join(' ') + ` ${w.entities.length}`); }
  return { w, k, log, look: w.entities.map((e) => JSON.stringify([e.type, e.pos, e.morph?.to])).sort() };
}
test('Buckshot Roulette: the match goes on through every change of version', () => {
  const still = match('26.4.1'), moved = match('1.20.2', ['26.4.1', '1.20.6', '1.21.4', '1.21.5', '26.3', '1.20.2']);
  assert.ok(moved.k > 40); assert.ok(new Set(still.log).size > 4, 'something happens in it'); assert.deepEqual(moved.log, still.log); assert.deepEqual(said(moved.w), said(still.w)); assert.deepEqual(moved.look, still.look);
  for (const { w } of [still, moved]) { assert.deepEqual([...w.unknown.keys()], []); assert.deepEqual(w.broken, []); }
  // nothing piles up while it runs
  const { w } = moved, size = () => [w.entities.length < 600, w.due.length < 60, w.code.size <= 6000, w.players[0].chat.length <= 100, w.events.length < 5000]; run(w, 1500); assert.deepEqual(size(), [true, true, true, true, true]);
});
test('Buckshot Roulette: a card for each event, and each that waits is called by another one', () => {
  const { nodes } = buckshot, wires = calls(buckshot), when = (w) => nodes.filter((n) => n.data.when === w).map((n) => n.data.title);
  assert.equal(nodes.length, 37); assert.ok(nodes.every((n) => n.type === 'event')); assert.deepEqual([when('once'), when('tick')], [['arena'], ['heartbeat']]);
  assert.deepEqual(nodes.filter((n) => n.data.when === 'called' && !wires.some((c) => c.to === n.id)).map((n) => n.data.title), []);
});
test('every example can be played in the first and the last version it works in', async () => {
  for (const x of EXAMPLES) for (const id of [x.from, x.to || game.timeline.latest.id]) {
    const script = x.graph ? compile(readGraph(await loadFile(x.graph)), V(id), game, tables).script : x.text, w = run(put(new World({ seed: 3 }), script, id), 40);
    for (const b of [...w.blocks.values()]) if (/button|lever/.test(b.id)) w.press(b.at); run(w, 80); assert.deepEqual([[...w.unknown.keys()], w.broken], [[], []], `${x.name} in ${id}`);
  }
});
test('a mob without steps of its own borrows them face by face', async () => {
  const { entities } = await loadFile('3d/entities.json'), files = fs.readdirSync(new URL('../data/3d/pose/', import.meta.url)).map((f) => f.replace('.json', '')).sort(); assert.deepEqual([...POSED].sort(), files);
  for (const [id, [from, k]] of Object.entries(LIKE)) { const same = sameCorners(entities[id].m, entities[from].m, k); assert.ok(POSED.has(from) && same[0], id); assert.equal(same[0].length, entities[id].m[0].v.length / 5, id); }
});
test('the scale judges a long build like a short one', async () => {
  const out = await weigh({ script: '# Setup\nexecute as @a run say hi\n' }, { game, tables }), all = game.timeline.all();
  assert.equal(out.length, all.length); out.forEach((o, i) => assert.equal(o.problems === 0, !!all[i].since('1.13'), all[i].id)); assert.equal(await weigh({ script: 'say hi' }, { game, tables }, () => false), null);
});

test('both players of the preview have a skin of their own', async () => {
  const fs = await import('node:fs'), skin = (n) => fs.readFileSync(new URL(`../assets/3d/skin/entity/player/wide/${n}.png`, import.meta.url));
  assert.deepEqual(new World({}).players.map((p) => p.name), ['Steve', 'Alex']); assert.notDeepEqual(skin('steve'), skin('alex'));
});

test('Buckshot Roulette: a whole match by looking at the words and clicking', () => {
  const w = run(put(new World({ seed: 7 }), compile(buckshot, V('26.4.1'), game, tables).script, '26.4.1'), 40), n = (k) => w.score(`#${k}`, 'br26'), tried = new Set(); let shots = 0, things = 0, choices = 0;
  // a click where the view of the player meets the middle of a sign or a thing, as the page does it
  const click = (who, e, up, name) => { const me = w.players[who], from = [me.pos[0], me.pos[1] + me.eye, me.pos[2]], to = e.pos.map((x, i) => x + (i === 1 ? up : 0) - from[i]), l = Math.hypot(...to), hit = w.aim(from, to.map((x) => x / l), { reach: 4.5, near: 3, not: me }); assert.ok(hit?.entity?.tags.has(name), `${name}: meets ${hit?.id || [...(hit?.entity?.tags || [])]}`); w.click(me, hit); };
  const word = (who, k) => { click(who, [...w.tagged(`br26.label.${who + 1}_${k}`)][0], 0.03, `br26.c.${who + 1}_${k}`); run(w, 8); };
  for (const who of [0, 1]) { w.click(w.players[who], { entity: [...w.tagged(`br26.c.${who + 1}_0`)][0] }); run(w, 8); }
  word(0, 1); word(1, 1); word(0, 2);
  for (let i = 0; i < 20000 && n('state') !== 25; i++) {
    w.step(); if (n('busy')) continue; const who = n('turn') - 1;
    if (n('state') === 12) { const e = [...w.tagged('br26.steal')].filter((e) => e.type === 'interaction')[choices++ % 8]; click(who, e, e.height / 2, [...e.tags].find((t) => /steal\d$/.test(t))); run(w, 30); continue; }   // adrenaline: a second choice
    if (n('state') !== 10) continue;
    const e = [...w.tagged('br26.slotitem')].find((e) => e.width > 0 && e.pos[2] > -17 === !!who && !tried.has(`${shots} ${e.uuid}`));
    if (e) { tried.add(`${shots} ${e.uuid}`); click(who, e, e.height / 2, [...e.tags].find((t) => /slot\d+$/.test(t))); run(w, 12); if (n('busy') || n('state') !== 10) things++; } else { word(who, 5); shots++; run(w, 20); }
  }
  assert.equal(n('state'), 25, 'the match ends'); assert.equal(Math.max(n('wins1'), n('wins2')), 2); assert.ok(things > 10 && choices > 0, `${things} things, ${choices} choices`); assert.equal(w.unknown.size, 0);
});
test('a thin block is only met where it is', () => {
  assert.deepEqual(outline('iron_trapdoor', { half: 'bottom', open: 'false' }), [0, 0, 0, 16, 3, 16]); assert.deepEqual(outline('oak_trapdoor', { open: 'true', facing: 'east' }), [0, 0, 0, 3, 16, 16]); assert.deepEqual(outline('oak_door', { facing: 'south' }), [0, 0, 0, 16, 16, 3]);
  assert.equal(outline('stone'), null); assert.equal(outline('oak_slab', { type: 'double' }), null);
});

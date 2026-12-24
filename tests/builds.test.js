import test from 'node:test';
import assert from 'node:assert/strict';
import { game, V } from './helpers.js';
import { parseScript, checkScript } from '../core/script.js';
import { layout, foldRuns } from '../core/layout.js';
import { oneCommand, LIMIT } from '../core/onecommand.js';
import { importOneCommand } from '../core/importer.js';
import { stepList, functionFiles, structureFile, schematicFile, packZip } from '../core/files.js';
import { scenarios } from '../tools/ingame/scenarios.mjs';
import zlib from 'node:zlib';

const SCRIPT = `say start

# Setup
say setup "1"
say setup 2


# Controller
say tick
say "it's" 'b'

# Manual
[sign] Click |  | "it's" me
[button] say pressed
say done

# In chat
say end
`;

test('reads the four kinds of section, spacing and modifiers', () => {
  const doc = parseScript('/say a\n# Setup one\nsay b\n\n\n# Controller\n[RUN] say c\n[CCA] say d\n# just a note\n## Manual looking note\n[lever][red_wool] say x');
  assert.deepEqual(doc.sections.map((s) => [s.kind, s.items.length, s.gap]), [['chat', 1, 0], ['setup', 1, 0], ['controller', 3, 2]]);
  assert.equal(doc.sections[1].title, 'one');
  const [run, cond] = doc.sections[2].items;
  assert.deepEqual([run.type, run.auto, cond.type, cond.conditional, cond.auto], ['R', false, 'C', true, true]);
  assert.equal(doc.problems.length, 1); // wool has to come first
});

test('@s in a plain command means the nearest player, but not inside execute', () => {
  const c = (s) => parseScript(s).sections[0].items[0].command;
  assert.equal(c('give @s stick'), 'give @p stick');
  assert.equal(c('execute as @a run say @s'), 'execute as @a run say @s');
  assert.equal(c('tellraw @a {"selector":"@s"}'), 'tellraw @a {"selector":"@s"}');
});

test('every one-command and every step inside it is valid in its version', () => {
  for (const v of game.timeline.all()) {
    const doc = parseScript(SCRIPT);
    assert.deepEqual(checkScript(doc, game, v).filter((p) => p.severity === 'error').map((p) => p.message), [], v.id);
    for (const opt of [{}, { facing: 'east', quiet: true, credit: true }, { wrap: 2, egg: v.chains ? 'bat_spawn_egg' : null }]) {
      const o = oneCommand(doc, v, opt);
      if (!v.oneCommand) { assert.equal(o.parts.length, 0); assert.equal(o.problems.length, 1); continue; }
      for (const p of o.parts) for (const cmd of [p.text, ...p.commands]) {
        const r = game.commands.check(cmd, v);
        assert.ok(r.ok, `${v.id}: ${cmd.slice(0, 200)}\n${r.problems[0]?.message}`);
      }
    }
    for (const l of stepList(doc, v, {}).lines) assert.ok(game.commands.check(l.command, v).ok, `${v.id}: ${l.command}`);
  }
});

test('26.3 changed how falling blocks name their block', () => {
  const text = (id) => oneCommand(parseScript('say hi'), V(id)).parts[0].text;
  assert.match(text('26.2'), /BlockState:\{Name:redstone_block\}/);
  assert.match(text('26.3'), /BlockState:redstone_block/);
  assert.match(text('1.8.9'), /Block:redstone_block/);
});

test('a one-command turns back into the script it came from', () => {
  for (const v of game.timeline.all().filter((x) => x.chains)) for (const opt of [{}, { facing: 'west' }, { wrap: 2 }, { egg: 'bat_spawn_egg' }]) {
    const a = oneCommand(parseScript(SCRIPT), v, opt).parts[0].text, b = oneCommand(parseScript(importOneCommand(a)), v, opt).parts[0].text;
    assert.equal(b, a, v.id);
  }
});

test('the steps turn back into the script they came from', () => {
  const known = (name) => !!game.commands.span(name);
  for (const v of game.timeline.all().filter((x) => x.chains)) for (const opt of [{}, { facing: 'west' }, { wrap: 2 }]) {
    const steps = (s) => stepList(parseScript(s), v, opt).lines.map((l) => l.command), a = steps(SCRIPT), back = importOneCommand(a.map((c) => `/${c}`).join('\n'), known);
    assert.deepEqual(steps(back).sort(), [...a].sort(), `${v.id}\n${back}`);
  }
  for (const id of ['1.8', '1.8.9']) { const back = importOneCommand(stepList(parseScript(SCRIPT), V(id), {}).lines.map((l) => l.command).join('\n'), known); for (const c of ['say start', 'say setup 2', 'say tick', '[button] say pressed', 'say done', 'say end']) assert.ok(back.includes(c), `${id} ${c}\n${back}`); }
});
test('steps for 1.7 come back without their helper blocks', () => {
  for (const id of ['1.7.2', '1.7.10']) for (const facing of ['north', 'west', 'south', 'east']) {
    const back = importOneCommand(stepList(parseScript(SCRIPT), V(id), { facing }).lines.map((l) => l.command).join('\n'));
    const doc = parseScript(back), had = parseScript(SCRIPT);
    assert.deepEqual(doc.sections.map((s) => [s.kind, s.items.map((i) => i.command)]).sort(), [['chat', ['say start', 'say end']], ...had.sections.filter((s) => s.kind !== 'chat').map((s) => [s.kind, s.items.map((i) => i.command)])].sort(), `${id} ${facing}\n${back}`);
  }
});
test('importing says no to text that is not a command, and takes several one-commands at once', () => {
  const known = (name) => !!game.commands.span(name);
  for (const bad of ['hello world garbage', '', '# just a note', 'say hi\nthis is prose']) assert.throws(() => importOneCommand(bad, known), /not a Minecraft command|no commands/, bad);
  const parts = oneCommand(parseScript(SCRIPT), V('26.4.1'), { perPart: 4 }).parts.map((p) => p.text); assert.ok(parts.length > 1);
  const back = importOneCommand(parts.join('\n\n'), known); for (const c of ['say start', 'say setup 2', 'say tick', '[button] say pressed', 'say done', 'say end']) assert.ok(back.includes(c), `${c}\n${back}`);
  assert.equal(importOneCommand('summon falling_block ~ ~1 ~ {\n  Passengers: [\n    {id: "command_block_minecart", Command: "say one"},\n    {id: "command_block_minecart", Command: "say two"}\n  ]\n}', known), 'say one\nsay two\n');
});

test('folded chains always point into each other, and corners are never conditional', () => {
  for (const wrap of [2, 3, 4, 5]) for (const mask of [0, 0b0010010, 0b1010110, 0b0111100]) {
    const src = `# Controller\n${Array.from({ length: 14 }, (_, i) => `${i && (mask >> (i % 7)) & 1 ? '[CCA] ' : ''}say ${i}`).join('\n')}`;
    const blocks = layout(parseScript(src), V('26.4.1'), { wrap }).blocks, STEP = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
    assert.equal(new Set(blocks.map((b) => `${b.x},${b.z}`)).size, 14);
    blocks.forEach((b, i) => {
      const [dx, dz] = STEP[b.facing], next = blocks[i + 1], prev = blocks[i - 1];
      if (next) assert.deepEqual([b.x + dx, b.z + dz], [next.x, next.z]);
      if (b.conditional) assert.deepEqual([b.x - dx, b.z - dz], [prev.x, prev.z], `conditional block ${i} looks the wrong way`);
    });
  }
  assert.deepEqual(foldRuns(Array(10).fill({}), 4), [4, 4, 2]);
});

test('long builds split into parts that all fit', () => {
  const o = oneCommand(parseScript(`# Controller\n${Array.from({ length: 900 }, (_, i) => `say line ${i} of a long build`).join('\n')}`), V('26.4.1'));
  assert.ok(o.parts.length > 1);
  assert.ok(o.parts.every((p) => p.text.length <= LIMIT));
  assert.match(o.parts.at(-1).text, /repeating_command_block/);
  assert.ok(o.parts.slice(0, -1).every((p) => !/repeating_command_block/.test(p.text)));
});

test('the scenarios used in real servers stay valid', () => {
  for (const v of game.timeline.all().filter((x) => x.oneCommand)) for (const s of scenarios(v)) assert.deepEqual(checkScript(s.doc, game, v).filter((p) => p.severity === 'error').map((p) => p.message), [], `${v.id} ${s.tag}`);
});

test('data packs use the right folders and format', () => {
  const doc = parseScript(`${SCRIPT}\n# Controller\nsay one\n[CCA] say two\n`);
  const pack = (id) => functionFiles(doc, V(id), { name: 'My Build!' });
  assert.ok(pack('1.20.4').files['data/my_build/functions/tick.mcfunction']);
  assert.ok(pack('1.21').files['data/my_build/function/tick.mcfunction']);
  assert.equal(JSON.parse(pack('1.21').files['pack.mcmeta']).pack.pack_format, 48);
  assert.deepEqual(JSON.parse(pack('26.4.1').files['pack.mcmeta']).pack.min_format, [129, 0]);
  assert.ok(pack('1.12.2').files['data/functions/my_build/load.mcfunction']);
  const tick = pack('26.4.1').files['data/my_build/function/tick.mcfunction'];
  assert.match(tick, /scoreboard players set #ok(\d) bp_flag 0\nexecute store success score #ok\1 bp_flag run say one\nexecute if score #ok\1 bp_flag matches 1 run say two/);
  for (const [name, text] of Object.entries(pack('26.4.1').files)) if (name.endsWith('.mcfunction')) for (const l of text.split('\n')) if (l && !l.startsWith('#')) assert.ok(game.commands.check(l, V('26.4.1')).ok, l);
  assert.equal(new TextDecoder().decode(packZip({ 'a.txt': 'hi' }).slice(0, 2)), 'PK');
});

test('structure and schematic files are well-formed', async () => {
  for (const id of ['1.4.2', '1.7.10', '1.8.9', '1.12.2', '1.13', '1.20.4', '26.4.1']) {
    const v = V(id), doc = parseScript(SCRIPT);
    const sch = zlib.gunzipSync(await schematicFile(doc, v, {}));
    assert.equal(sch[0], 10); assert.ok(sch.includes('Schematic')); assert.ok(sch.includes('say done')); assert.equal(sch.at(-1), 0);
    if (v.structureFile) { const s = zlib.gunzipSync(await structureFile(doc, v, {})); assert.ok(s.includes('palette') && s.includes('repeating_command_block') && s.includes('say "it\'s"')); }
  }
});

test('the thank-you line names MrHakan, and importing leaves it out', () => {
  for (const id of ['1.8.9', '1.12.2', '1.20.4', '26.4.1']) {
    const v = V(id), text = oneCommand(parseScript('# Setup\nsay hi\n'), v, { credit: true }).parts.map((p) => p.text).join('\n');
    assert.match(text, /Made with Blueprint/, id); assert.match(text, /MrHakan/, id); assert.doesNotMatch(text, /GalSergey/, id);
    assert.doesNotMatch(oneCommand(parseScript('# Setup\nsay hi\n'), v).parts.map((p) => p.text).join(), /MrHakan/, id);
    assert.equal(importOneCommand(text), '# Setup\nsay hi\n', id);
    // builds made before the line changed
    assert.equal(importOneCommand(text.replace('github.com/MrHakan', 'patreon.com/GalSergey').replace('Made with Blueprint', 'Made with Command Block Assembler')), '# Setup\nsay hi\n', id);
    const line = oneCommand(parseScript('# Setup\nsay hi\n'), v, { credit: true }).commands?.find((c) => /MrHakan/.test(c)); if (line) assert.deepEqual(checkScript(parseScript(line), game, v).filter((p) => p.severity === 'error'), [], id);
  }
});

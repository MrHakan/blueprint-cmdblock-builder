import test from 'node:test';
import assert from 'node:assert/strict';
import { game, V } from './helpers.js';
import { Converter, convertScript, loadConversion } from '../core/convert.js';
import { compile, graphFromScript, readGraph, NODES } from '../core/graph.js';
import { parseScript, checkScript, breaks } from '../core/script.js';
import { quote, parseValue, Reader } from '../core/snbt.js';
import { pack, unpack } from '../core/share.js';
import { EXAMPLES } from '../ui/examples.js';

const tables = await loadConversion();
const conv = (from, to, s) => new Converter(game, tables, V(from), V(to)).run(s);

const CASES = [
  ['1.10.2', '26.4.1', 'give @p diamond_sword 1 0 {display:{Name:"Blade",Lore:["a","b"]},ench:[{id:16,lvl:5}],Unbreakable:1}', 'give @p diamond_sword[custom_name={text:"Blade"},lore=[{text:"a"},{text:"b"}],enchantments={sharpness:5},unbreakable={}] 1'],
  ['1.10.2', '26.4.1', 'give @p wool 5 14', 'give @p red_wool 5'],
  ['1.10.2', '26.4.1', 'setblock ~ ~1 ~ chest 3 replace {CustomName:"x"}', 'setblock ~ ~1 ~ chest[facing=south]{CustomName:"x"}'],
  ['1.10.2', '26.4.1', 'fill ~ ~ ~ ~5 ~5 ~5 stone 1 replace grass', 'fill ~ ~ ~ ~5 ~5 ~5 granite replace grass_block'],
  ['1.10.2', '26.4.1', 'execute @a ~ ~ ~ detect ~ ~-1 ~ stone 1 say hi', 'execute as @a at @s if block ~ ~-1 ~ granite run say hi'],
  ['1.10.2', '26.4.1', 'execute @e[type=Zombie,r=5] ~ ~1 ~ /setblock ~ ~ ~ log 4', 'execute as @e[type=zombie,distance=..5] at @s positioned ~ ~1 ~ run setblock ~ ~ ~ oak_log[axis=x]'],
  ['1.10.2', '26.4.1', 'testfor @p[score_a_min=1,score_a=5]', 'execute if entity @p[scores={a=1..5}]'],
  ['1.10.2', '26.4.1', 'effect @p 1 30 2 true', 'effect give @p speed 30 2 true'],
  ['1.10.2', '26.4.1', 'xp 5L @p', 'experience add @p 5 levels'],
  ['1.10.2', '26.4.1', 'scoreboard players test @p a 1 5', 'execute if score @p a matches 1..5'],
  ['1.10.2', '26.4.1', 'scoreboard objectives add j stat.useItem.minecraft.carrot_on_a_stick', 'scoreboard objectives add j minecraft.used:minecraft.carrot_on_a_stick'],
  ['1.10.2', '26.4.1', 'replaceitem entity @p slot.weapon diamond_sword', 'item replace entity @p weapon with diamond_sword'],
  ['1.20.4', '1.21.4', 'give @p stick{display:{Name:\'{"text":"Wand"}\'},CustomModelData:3,foo:1}', 'give @p stick[custom_name=\'{"text":"Wand"}\',custom_model_data={floats:[3]},custom_data={foo:1}]'],
  ['1.21.4', '26.4.1', 'tellraw @a {"text":"hi","clickEvent":{"action":"run_command","value":"/say x"}}', 'tellraw @a {text:"hi",click_event:{action:"run_command",command:"/say x"}}'],
  ['26.4.1', '1.21.4', 'tellraw @a {text:"hi",click_event:{action:"open_url",url:"https://x.y"}}', 'tellraw @a {"text":"hi","clickEvent":{"action":"open_url","value":"https://x.y"}}'],
  ['26.4.1', '1.20.4', 'give @p stick[custom_name={text:"Wand"},enchantments={sharpness:5}] 2', 'give @p stick{display:{Name:\'{"text":"Wand"}\'},Enchantments:[{id:"sharpness",lvl:5s}]} 2'],
  ['1.21.10', '26.4.1', 'gamerule disableRaids true', 'gamerule raids false'],
  ['26.4.1', '1.20.4', 'gamerule advance_time false', 'gamerule doDaylightCycle false'],
  ['1.20.4', '26.4.1', 'attribute @s generic.max_health base set 40', 'attribute @s max_health base set 40'],
  ['1.21.4', '26.4.1', 'summon falling_block ~ ~1 ~ {BlockState:{Name:"stone"},Time:1}', 'summon falling_block ~ ~1 ~ {BlockState:{id:"stone"},Time:1}'],
  ['1.16.5', '26.4.1', 'locate village', 'locate structure #village'],
  ['1.21.10', '26.4.1', 'worldborder set 100 10', 'worldborder set 100 200'],
  ['1.13', '26.4.1', 'setblock ~ ~ ~ command_block{Command:"gamerule doDaylightCycle false"}', 'setblock ~ ~ ~ command_block{Command:"gamerule advance_time false"}'],
];
export { CASES };
test('rewrites commands for another version', () => {
  for (const [from, to, before, after] of CASES) {
    const r = conv(from, to, before);
    assert.equal(r.command, after);
    assert.ok(game.commands.check(after, V(to)).ok, `${after}\n${game.commands.check(after, V(to)).problems[0]?.message}`);
  }
});
test('leaves alone what already works, and says what it cannot do', async () => {
  assert.equal(conv('1.13', '26.4.1', 'say hi').command, 'say hi');
  const r = await convertScript('# Setup\n[CUA] execute as @a run say hi\nsay ok', game, V('26.4.1'), V('1.12.2'));
  assert.equal(r.changes.length, 0); assert.equal(r.left.length, 1); assert.equal(r.left[0].line, 1);
});
test('keeps headings, notes and modifiers in place', async () => {
  const r = await convertScript('# Controller x\n## note\n[RUN]  /gamerule doMobSpawning false\n\nsay hi', game, V('1.20.4'), V('26.4.1'));
  assert.equal(r.text, '# Controller x\n## note\n[RUN]  /gamerule spawn_mobs false\n\nsay hi');
});

test('quoted strings survive nesting under each version\'s rules', () => {
  for (const id of ['1.7.10', '1.8.9', '1.12.2', '1.13', '1.14', '26.4.1']) {
    const v = V(id); let s = 'say "a" it\'s \\ "b"';
    if (v.escapes === 'quote-only') s = 'say "a" it\'s "b"';
    const layers = [s];
    for (let i = 0; i < 4; i++) layers.push(`x {Command:${quote(layers[i], v)}}`);
    for (let i = 4; i > 0; i--) { const r = new Reader(layers[i], 2), n = parseValue(r, v.snbt, { single: v.singleQuotes, quoteOnly: v.escapes === 'quote-only' }); assert.equal(n.entries[0][1].v, layers[i - 1], id); }
  }
});

test('every command node writes something valid in every version that has it', () => {
  for (const v of game.timeline.all()) for (const [type, def] of Object.entries(NODES)) {
    if (def.group !== 'command' || (def.since && !v.since(def.since))) continue;
    const r = compile({ nodes: [{ id: 1, type: 'setup', x: 0, y: 0 }, { id: 2, type, x: 0, y: 0 }], links: [{ from: 1, out: 'Exec', to: 2, in: 'Exec' }] }, v, game, tables);
    assert.deepEqual(checkScript(parseScript(r.script), game, v).filter((p) => p.severity === 'error').map((p) => `${v.id} ${r.script} ${p.message}`), []);
  }
});
test('graphs from the first editor still open', () => {
  const g = readGraph({ version: 1, nodes: [{ id: 0, type: 'command_block', x: 1, y: 1, data: { blockType: 'Repeating', conditional: false, needsRedstone: false, _input_Command: '' } }, { id: 1, type: 'give', x: 2, y: 2, data: { item: 'minecraft:diamond', count: 1 } }, { id: 2, type: 'command_block', x: 3, y: 1, data: { blockType: 'Chain', conditional: true, needsRedstone: false } }, { id: 3, type: 'say', x: 3, y: 3, data: { message: 'hey' } }], connections: [{ fromNodeId: 1, fromPinName: 'Command', toNodeId: 0, toPinName: 'Command' }, { fromNodeId: 0, fromPinName: 'Exec', toNodeId: 2, toPinName: 'Exec' }, { fromNodeId: 3, fromPinName: 'Command', toNodeId: 2, toPinName: 'Command' }] });
  assert.equal(compile(g, V('26.4.1'), game, tables).script, '# Command block\n[RUA] give @p minecraft:diamond 1\n[CCA] say hey\n');
});
test('a script makes a graph that makes the same script', () => {
  const same = (src, v = '26.4.1') => assert.equal(compile(graphFromScript(src), V(v), game, tables).script, src);
  same('say a\nsay b\n');
  same('# Setup x\nsay 1\n[CCA] say 2\n\n# Manual\n[sign] Hi | you\n[button] say p\nsay q\n');
  same('# my notes about this build\n\n# Controller Gate\nsay a\n# remember to change this\n[lever] say only with lever\n');
  same('# Controller A\n[RCN] say a\n\n\n\n# Controller B\n[sign] over this one\n[RUN] say b\n');
  same('# In chat\n#no space\n/say with a slash\n\n#setup: odd heading\n[birch_sign] one\n[sign] two\n[RUN][red_wool] say x\n[IUA] say y\n[CCN][oak_button] say z\n# the end\n#\n');
});
test('every example and any mix of lines comes back from the graph unchanged', () => {
  for (const e of EXAMPLES.filter((x) => x.text)) { const src = `${e.text.trim()}\n`; assert.equal(compile(graphFromScript(src), V('26.4.1'), game, tables).script, src, e.name); }
  const LINES = ['say a', '/say b', '[CCA] say c', '[CUA] say d', '[RUN] say e', '[button] say f', '[CCN][lever] say g', '[red_wool] say h', '[sign] i | j', '[birch_sign] k', '# note', '#note', '# :', '', '', '# Setup', '# Controller Gate', '# Command block', '# Manual - x', '# In chat', '[what] say l', '[rca]say m'];
  let seed = 7; const pick = () => LINES[(seed = (seed * 48271) % 2147483647) % LINES.length];
  for (let i = 0; i < 3000; i++) {
    const lines = Array.from({ length: 2 + (i % 14) }, pick), src = `${lines.join('\n').trim()}\n`;
    if (!parseScript(src).sections.some((s) => s.items.length)) continue;
    const tidy = (s) => s.split('\n').map((l) => l.replace(/^((?:\[[^\]]*\])+) */, '$1 ')).join('\n');
    assert.equal(tidy(compile(graphFromScript(src), V('26.4.1'), game, tables).script), tidy(src), JSON.stringify(src));
  }
});
test('the scale does not call a release fine when the game would ignore or show part of the text', () => {
  const works = (src) => { const doc = parseScript(src), ok = game.timeline.all().filter((v) => !checkScript(doc, game, v, { colours: false }).some(breaks)); return [ok[0]?.id, ok.at(-1)?.id]; };
  assert.deepEqual(works('tellraw @a {"text":"a","color":"#55ff99"}'), ['1.16', '26.4.1']);
  assert.deepEqual(works('tellraw @a {"text":"a","color":"green"}'), ['1.7.2', '26.4.1']);
  assert.deepEqual(works('give @p stick[custom_model_data=1]'), ['1.20.5', '1.21.3']);
  assert.deepEqual(works('give @p stick[custom_model_data={floats:[1]}]'), ['1.21.4', '26.4.1']);
  assert.deepEqual(works(`give @p stick[custom_name='{"text":"a"}']`), ['1.20.5', '1.21.4']);
});
test('ticking the box on a card changes only that setting', () => {
  const g = graphFromScript('# Setup\nsay a\n[CUN][lever] say b\n'); g.nodes[2].data.conditional = true;
  assert.equal(compile(g, V('26.4.1'), game, tables).script, '# Setup\nsay a\n[CCN][lever] say b\n');
});
test('loops in the graph are reported, not followed forever', () => {
  const g = { nodes: [{ id: 1, type: 'setup', x: 0, y: 0 }, { id: 2, type: 'say', x: 0, y: 0 }, { id: 3, type: 'say', x: 0, y: 0 }], links: [{ from: 1, out: 'Exec', to: 2, in: 'Exec' }, { from: 2, out: 'Exec', to: 3, in: 'Exec' }, { from: 3, out: 'Exec', to: 2, in: 'Exec' }] };
  assert.match(compile(g, V('26.4.1'), game, tables).issues[0].message, /circle/);
});
test('a project survives a share link', async () => {
  const p = { v: '1.8.9', t: '# Setup\nsay çok güzel ✓\n', f: 'east' };
  assert.deepEqual(await unpack(await pack(p)), p);
  await assert.rejects(unpack('nonsense'), /incomplete or damaged/);
});

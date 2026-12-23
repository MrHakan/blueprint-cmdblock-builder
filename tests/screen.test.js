import test from 'node:test';
import assert from 'node:assert/strict';
import { game, V } from './helpers.js';
import { loadConversion } from '../core/convert.js';
import { parseScript, checkScript } from '../core/script.js';
import { KINDS, commandsFor, readText, tidy, findIn, fit, nearest, textOf } from '../core/screen.js';

const tables = await loadConversion();
const FANCY = [{ t: 'He said "it\'s' }, { t: ' ünïcode ğüşİ', color: '#12ab99', bold: true, italic: true }, { t: ' \\ {x} ', underlined: true, strikethrough: true, obfuscated: true }];

test('everything on the screen can be written in every version that has it', () => {
  for (const v of game.timeline.all()) for (const [kind, K] of Object.entries(KINDS)) {
    const plain = K.make(), rich = K.make(); for (const k of Object.keys(K.texts)) if (Array.isArray(rich[k])) rich[k] = kind === 'sidebar' && k === 'rows' ? [...FANCY, { t: '\n' }, ...FANCY] : FANCY; if (kind === 'book') rich.pages = [FANCY, [{ t: 'two\nlines' }]]; if (kind === 'sign') Object.assign(rich, { color: 'red', glow: true, waxed: true, wood: 'cherry' });
    for (const el of [plain, rich]) {
      if (kind === 'item' && !v.since('1.8')) el.ench = 'sharpness 5';
      const r = commandsFor(kind, el, v, game, tables); assert.equal(!!r.missing, !v.since(K.since), `${kind} ${v.id}`); if (r.missing) continue;
      const bad = checkScript(parseScript(`# Setup\n${r.commands.join('\n')}`), game, v).filter((p) => p.severity === 'error'); assert.deepEqual(bad.map((p) => p.message), [], `${kind} in ${v.id}\n${r.commands.join('\n')}`);
      assert.ok(!/§/.test(r.commands.join('')), 'the section sign cannot be pasted into a command block');
    }
  }
});

test('text survives being written and read again', () => {
  for (const id of ['1.8.9', '1.12.2', '1.16.5', '1.20.4', '1.21.4', '1.21.5', '26.4.1']) {
    const v = V(id), [cmd] = commandsFor('chat', { text: FANCY, who: '@a' }, v, game, tables).commands, want = fit('chat', { text: FANCY }, v).el.text;
    assert.deepEqual(readText(cmd.slice('tellraw @a '.length)), tidy(want), id);
  }
  const chat = KINDS.chat.make(); for (const id of ['1.12.2', '26.4.1']) assert.deepEqual(readText(commandsFor('chat', chat, V(id), game, tables).commands[0].slice(11)), chat.text, id);
});

test('a row made of blanks stays intact', () => {
  const doc = parseScript('# Setup\nscoreboard teams join a \u00a0\u00a0 \n'); assert.equal(doc.sections[0].items[0].source, 'scoreboard teams join a \u00a0\u00a0');
});

test('commands say what the preview shows', () => {
  const of = (kind, id, more = {}) => commandsFor(kind, { ...KINDS[kind].make(), ...more }, V(id), game, tables).commands;
  assert.deepEqual(of('title', '26.4.1'), ['title @a times 10 70 20', 'title @a subtitle {text:"to my world",color:"yellow"}', 'title @a title {text:"WELCOME",color:"gold",bold:true}']);
  assert.deepEqual(of('sidebar', '26.4.1', { rows: [{ t: 'one\ntwo' }] }).slice(-4), ['scoreboard players set line1 board 2', 'scoreboard players display name line1 board "one"', 'scoreboard players set line2 board 1', 'scoreboard players display name line2 board "two"']);
  assert.deepEqual(of('sidebar', '1.12.2', { title: [{ t: 'My board' }], rows: [{ t: 'a b\na b' }] }), ['scoreboard objectives add board dummy My board', 'scoreboard objectives setdisplay sidebar board', 'scoreboard players set a\u00a0b board 2', 'scoreboard players set a\u00a0b\u00a0 board 1']);
  assert.match(of('item', '26.4.1')[0], /^give @p minecraft:diamond_sword\[custom_name=\{text:"Dragonslayer",italic:false,color:"light_purple",bold:true\},lore=\[\{text:"Forged in fire",italic:false,color:"gray"\}\],enchantments=\{sharpness:5,unbreaking:3\}\] 1$/);
  assert.match(of('book', '1.20.4')[0], /^give @p written_book\{title:"My story",author:"Me",pages:\['\{"text":"","extra":/);
  assert.match(of('sign', '26.4.1', { color: 'red', glow: true, waxed: true })[0], /oak_sign\{front_text:\{color:red,has_glowing_text:1b,messages:\[.*\]\},is_waxed:1b\}$/);
});

test('older versions get the closest thing, and say so', () => {
  assert.equal(nearest('#ff5050'), 'red'); assert.equal(nearest('#010101'), 'black');
  const a = fit('chat', { text: [{ t: 'x', color: '#ffab00' }] }, V('1.12.2')); assert.equal(a.el.text[0].color, 'gold'); assert.match(a.notes[0], /1\.16/);
  assert.match(fit('sidebar', KINDS.sidebar.make(), V('1.19.4')).notes.join(), /1\.20\.3/); assert.match(fit('bossbar', KINDS.bossbar.make(), V('1.12.2')).missing, /1\.13/);
});

test('titles and messages in a script can be picked up again', () => {
  const v = V('26.4.1'), title = commandsFor('title', KINDS.title.make(), v, game, tables).commands, script = ['# Manual', `[button] ${title[0]}`, title[1], title[2], 'say hi', 'tellraw @p {"text":"old","color":"red"}', 'tellraw @a {score:{name:"x",objective:"y"}}'].join('\n'), found = findIn(script);
  assert.deepEqual(found.map((f) => [f.kind, f.at, f.lines.length]), [['title', 1, 3], ['chat', 5, 1]]); assert.deepEqual(found[0].el, KINDS.title.make()); assert.equal(textOf(found[1].el.text), 'old'); assert.equal(found[1].el.who, '@p');
});

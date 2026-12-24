// Turns the downloaded reports into the files the site loads (data/*.json).
//
//   npm run data            fetch + build
//
// Everything is stored once with the range of versions it applies to, so 96 releases fit in a few
// hundred kilobytes over the wire.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { LEGACY_GRAMMAR } from './legacy-grammar.mjs';
import { soundData } from './sounds.mjs';

const RAW = process.env.BP_CACHE || '.cache/data';
const here = import.meta.dirname;
const out = path.join(here, '../../data');
const releases = JSON.parse(fs.readFileSync(path.join(RAW, 'releases.json')));
const legacy = JSON.parse(fs.readFileSync(path.join(here, 'legacy.json')));
const index = new Map(releases.map((r, i) => [r.id, i]));
const at = (id) => { if (!index.has(id)) throw new Error(`unknown version ${id}`); return index.get(id); };
const read = (v, f) => { const p = path.join(RAW, v, `${f}.json`); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p)) : null; };
const bare = (s) => String(s).replace(/^minecraft:/, '');

// ---------------------------------------------------------------------------------------------- versions
const OLD_DATA_VERSION = { '1.9': 169, '1.9.1': 175, '1.9.2': 176, '1.9.3': 183, '1.9.4': 184, '1.10': 510, '1.10.1': 511, '1.10.2': 512, '1.11': 819, '1.11.1': 921, '1.11.2': 922, '1.12': 1139, '1.12.1': 1241, '1.12.2': 1343, '1.13': 1519, '1.13.1': 1628, '1.13.2': 1631 };
// Mojang's list gives the day a file was made, which for these is not the day the release came out (minecraft.wiki)
const RELEASED = {
  '1.4.2': '2012-10-25', '1.4.4': '2012-11-14', '1.4.5': '2012-11-19', '1.4.6': '2012-12-20', '1.4.7': '2013-01-09',
  '1.5.1': '2013-03-21', '1.5.2': '2013-05-02', '1.6.1': '2013-07-01', '1.6.2': '2013-07-08', '1.7.4': '2013-12-10',
  '1.7.8': '2014-04-11', '1.7.10': '2014-06-26', '1.8.9': '2015-12-09', '1.12': '2017-06-07', '1.15': '2019-12-10',
  '1.15.1': '2019-12-17', '1.15.2': '2020-01-21', '1.16.4': '2020-11-02', '1.16.5': '2021-01-15', '1.20': '2023-06-07',
  '1.20.2': '2023-09-21', '1.20.3': '2023-12-05',
};
const versions = releases.map(({ id, date: listed }) => {
  const date = RELEASED[id] || listed;
  const m = read(id, 'meta');
  if (m) return { id, date, data: m.data_version, pack: m.data_pack_version, ...(m.data_pack_version_minor ? { packMinor: m.data_pack_version_minor } : {}) };
  return { id, date, ...(OLD_DATA_VERSION[id] ? { data: OLD_DATA_VERSION[id] } : {}), ...(id.startsWith('1.13') ? { pack: 4 } : {}) };
});

// ---------------------------------------------------------------------------------------------- command trees
const pool = [], poolIndex = new Map(), parsers = [], parserIndex = new Map();
const intern = (list, map, value) => { const k = JSON.stringify(value); if (!map.has(k)) { map.set(k, list.length); list.push(value); } return map.get(k); };

/** 26.4 changed the shape of the report; bring it back to the parser names every earlier version uses. */
const RENAMED = { 'minecraft:integer': 'brigadier:integer', 'minecraft:float': 'brigadier:float', 'minecraft:double': 'brigadier:double', 'minecraft:bool': 'brigadier:bool', 'minecraft:long': 'brigadier:long' };
const STRINGS = { 'minecraft:word': 'word', 'minecraft:quoted_string': 'phrase', 'minecraft:greedy_string': 'greedy' };
function parserOf(node) {
  if (node.parser) return { t: node.parser, ...node.properties };
  if (!node.argument) return null;
  const { type, ...p } = node.argument;
  if (STRINGS[type]) return { t: 'brigadier:string', type: STRINGS[type] };
  if (type === 'minecraft:entity') return { t: type, type: p.players_only ? 'players' : 'entities', amount: p.single_result ? 'single' : 'multiple' };
  if (type === 'minecraft:score_holder') return { t: type, amount: p.multiple ? 'multiple' : 'single' };
  delete p.context; delete p.auto_center;
  return { t: RENAMED[type] || type, ...p };
}
function addNode(node) {
  const children = {};
  for (const [name, child] of Object.entries(node.children || {})) children[name] = addNode(child);
  const n = {};
  if (Object.keys(children).length) n.c = children;
  if (node.executable) n.x = 1;
  const p = parserOf(node);
  if (p) n.p = intern(parsers, parserIndex, p);
  if (node.redirect) n.r = node.redirect.join(' ');
  // "run" is published as a dead end; in the game it goes back to the start of a command
  else if (!n.c && !n.x) n.r = '';
  return intern(pool, poolIndex, n);
}

function legacyTree(i) {
  const root = { children: {} };
  for (const { range: [from, to], lines } of LEGACY_GRAMMAR) {
    if (i < at(from) || i > at(to)) continue;
    for (const line of lines) {
      let ends = [root];
      const tokens = line.split(' ');
      tokens.forEach((tok, k) => {
        const arg = tok.match(/^([<[])([^:]+):([a-z_]+)[>\]]$/);
        if (arg?.[1] === '[') for (const e of ends) e.executable = true;
        const next = [];
        for (const e of ends) {
          e.children ??= {};
          for (const name of arg ? [arg[2]] : tok.split('|')) {
            if (arg?.[3] === 'command') { e.children[name] = { type: 'argument', parser: 'legacy:command' }; next.push(e.children[name]); continue; }
            e.children[name] ??= arg ? { type: 'argument', parser: `legacy:${arg[3]}` } : { type: 'literal' };
            next.push(e.children[name]);
          }
        }
        ends = next;
        if (k === tokens.length - 1) for (const e of ends) e.executable = true;
      });
    }
  }
  return root;
}
const trees = releases.map(({ id }, i) => addNode(read(id, 'commands') || legacy.reports[id]?.commands || legacyTree(i)));

// ---------------------------------------------------------------------------------------------- registries
const REGISTRIES = ['item', 'block', 'entity_type', 'mob_effect', 'enchantment', 'attribute', 'particle_type', 'sound_event', 'game_rule', 'damage_type', 'potion', 'data_component_type', 'custom_stat', 'worldgen/biome', 'worldgen/structure', 'dimension', 'loot_table', 'advancement', 'tag/item', 'tag/block', 'tag/entity_type', 'tag/damage_type', 'tag/mob_effect', 'tag/enchantment', 'tag/worldgen/biome', 'tag/worldgen/structure', 'tag/point_of_interest_type'];
for (const { id } of releases) (function walk(n) { const p = parserOf(n); if (p?.registry && !REGISTRIES.includes(bare(p.registry))) REGISTRIES.push(bare(p.registry)); Object.values(n.children || {}).forEach(walk); })(read(id, 'commands') || {});

const seen = Object.fromEntries(REGISTRIES.map((r) => [r, new Map()]));
const add = (reg, id, i) => { const m = seen[reg]; if (!m.has(id)) m.set(id, []); const l = m.get(id); if (l.at(-1) !== i) l.push(i); };
const latestKey = (table, i) => Object.keys(table).filter((k) => at(k) <= i).at(-1);
const unknown = new Set();
// listed by the game, but refused unless the world was made with an experiment. From tools/ingame/experiments.mjs
const EXPERIMENTS = JSON.parse(fs.readFileSync(new URL('experiments.json', import.meta.url)));
const sound = soundData(releases, RAW);
// before 1.14 there is no report of the sounds, but the list the game plays from names them all
for (const l of sound.lists) for (let i = l.from; i <= l.to; i++) if (!read(releases[i].id, 'registries')) for (const id of l.ids) add('sound_event', id, i);
releases.forEach(({ id }, i) => {
  const r = read(id, 'registries');
  if (r) {
    for (const reg of REGISTRIES) {
      let list = r[reg] ?? (reg === 'worldgen/biome' ? r.biome : reg === 'worldgen/structure' ? r['worldgen/configured_structure_feature'] ?? r['worldgen/structure_feature'] ?? r.structure_feature : undefined);
      if (!list) { unknown.add(`${reg} missing in ${id}`); continue; }
      // the collected reports leave structures out of 1.21 and 1.21.1. The jars have the same ones as 1.21.2
      if (!list.length && /structure$/.test(reg) && /^1\.21(\.1)?$/.test(id)) list = read('1.21.2', 'registries')[reg];
      if (reg === 'advancement') list = list.filter((x) => !x.startsWith('recipes/'));
      const refused = new Set((EXPERIMENTS[id]?.[reg] || '').split(' '));
      for (const x of list) if (!refused.has(bare(x))) add(reg, bare(x), i);
    }
    // before 1.21.11 game rules were not a registry, but the command tree lists them
    if (!r.game_rule) for (const g of Object.keys(read(id, 'commands').children.gamerule.children)) add('game_rule', g, i);
    return;
  }
  const rules = legacy.rules.find(([a, b]) => at(a) <= i && i <= at(b));
  if (rules) for (const g of rules[2]) add('game_rule', g, i);
  const rep = legacy.reports[id];
  if (rep) { for (const x of rep.items) add('item', x, i); for (const x of Object.keys(rep.states)) add('block', x, i); }
  for (const [reg, table] of [['item', legacy.items], ['block', legacy.blocks], ['entity_type', legacy.entities], ['mob_effect', legacy.effects], ['enchantment', legacy.enchantments], ['particle_type', legacy.particles]]) {
    if (rep && (reg === 'item' || reg === 'block')) continue;
    const k = latestKey(table, i);
    if (k) for (const x of table[k]) add(reg, x, i);
  }
});
const toRanges = (list) => { const r = []; for (const i of list) { const l = r.at(-1); if (l && l[1] === i - 1) l[1] = i; else r.push([i, i]); } return r.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(','); };
const registries = {};
for (const [reg, ids] of Object.entries(seen)) {
  const groups = {};
  for (const [id, list] of ids) (groups[toRanges(list)] ??= []).push(id);
  if (Object.keys(groups).length) registries[reg] = Object.fromEntries(Object.entries(groups).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k, v]) => [k, v.sort().join(' ')]));
}

// ---------------------------------------------------------------------------------------------- block states
const shapes = [], shapeIndex = new Map(), blockSeen = new Map();
releases.forEach(({ id }, i) => {
  const states = read(id, 'blocks') || legacy.reports[id]?.states;
  if (!states) return;
  for (const [block, [props, def]] of Object.entries(states)) {
    if (!Object.keys(props).length) continue;
    const shape = Object.entries(props).map(([k, vals]) => `${k}=${[def[k], ...vals.filter((v) => v !== def[k])].join('|')}`).join(' ');
    const s = intern(shapes, shapeIndex, shape);
    if (!blockSeen.has(block)) blockSeen.set(block, new Map());
    const m = blockSeen.get(block);
    if (!m.has(s)) m.set(s, []);
    m.get(s).push(i);
  }
});
const states = {};
for (const [block, m] of blockSeen) states[block] = [...m].map(([s, l]) => [s, toRanges(l)]);

// ---------------------------------------------------------------------------------------------- item components
const values = [], valueIndex = new Map(), comp = {};
releases.forEach(({ id }, i) => {
  const c = read(id, 'item_components');
  if (!c) return;
  for (const [item, parts] of Object.entries(c)) for (const [name, value] of Object.entries(parts)) {
    const v = intern(values, valueIndex, value);
    const slot = ((comp[item] ??= {})[bare(name)] ??= new Map());
    if (!slot.has(v)) slot.set(v, []);
    slot.get(v).push(i);
  }
});
for (const parts of Object.values(comp)) for (const [k, m] of Object.entries(parts)) parts[k] = [...m].map(([v, l]) => [v, toRanges(l)]);

// ---------------------------------------------------------------------------------------------- write
fs.mkdirSync(out, { recursive: true });
let total = 0;
const write = (name, data) => { const s = JSON.stringify(data); fs.writeFileSync(path.join(out, name), s); const z = zlib.gzipSync(s).length; total += z; console.log(name.padEnd(18), `${(s.length / 1024).toFixed(0)} kB`.padStart(9), `${(z / 1024).toFixed(0)} kB gzipped`.padStart(18)); };
write('versions.json', versions);
write('commands.json', { parsers, pool, trees });
write('registries.json', registries);
write('states.json', { shapes, blocks: states });
write('components.json', { values, items: comp });
write('flattening.json', { ...legacy.flattening, entities: legacy.renamed1_11, sounds: sound.names });
write('sounds.json', sound.sounds);
const pics = (dir) => fs.readdirSync(path.join(here, '../../assets', dir)).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();
write('icons.json', [...pics('minecraft-id'), ...pics('effects')]);
console.log(`${releases.length} releases (${releases[0].id} to ${releases.at(-1).id}), ${pool.length} command nodes, ${parsers.length} argument types, ${(total / 1024).toFixed(0)} kB gzipped in total`);
if (process.argv.includes('--verbose')) console.log([...unknown].join('\n'));

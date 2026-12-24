// Data packs: what each version calls its folders, and small files to start from.
import { zip } from './zip.js';

export const packable = (v) => v.functions === 'datapack';
export function mcmeta(v, description) {
  const at = [v.pack, v.packMinor || 0];
  return `${JSON.stringify({ pack: v.packRange ? { description, min_format: at, max_format: at } : { pack_format: v.pack, description } }, null, 2)}\n`;
}
/** 1.21 dropped the s from most folder names. */
const folder = (v, old, now) => (v.singularFolders ? now : old);
/** 26.3 writes `type` where predicates said `condition` and item modifiers said `function`. One wrong file keeps the world from loading. */
const kindKey = (v, old) => (v.since('26.3') ? 'type' : old);
const id = (v, s) => `minecraft:${s}`;

/** What can go into a pack. `dir(v)` is the folder and `make(v, ns)` the starting file. */
export const PARTS = {
  load: { name: 'Runs once', about: 'A function for /scoreboard objectives add and the like. It runs after every /reload.', since: '1.13', dir: (v) => folder(v, 'functions', 'function'), file: 'load.mcfunction', tag: 'load', make: () => 'scoreboard objectives add example dummy\n' },
  tick: { name: 'Runs every tick', about: 'A function that does the work of a repeating command block.', since: '1.13', dir: (v) => folder(v, 'functions', 'function'), file: 'tick.mcfunction', tag: 'tick', make: () => 'execute as @a[tag=!example] run say Hello from the data pack\ntag @a[tag=!example] add example\n' },
  advancement: { name: 'Advancement', about: 'Runs a function at the moment something happens. This one waits for a kill.', since: '1.13', dir: (v) => folder(v, 'advancements', 'advancement'), file: 'kill.json', make: (v, ns) => ({ criteria: { kill: { trigger: id(v, 'player_killed_entity') } }, rewards: { function: `${ns}:on_kill` } }), more: (v, ns) => ({ [`data/${ns}/${folder(v, 'functions', 'function')}/on_kill.mcfunction`]: `advancement revoke @s only ${ns}:kill\nsay Got one\n` }), use: (ns) => `advancement grant @s only ${ns}:kill` },
  loot_table: { name: 'Loot table', about: 'What a chest, a mob or /loot gives.', since: '1.13', dir: (v) => folder(v, 'loot_tables', 'loot_table'), file: 'prize.json', make: (v) => ({ pools: [{ rolls: 1, entries: [{ type: id(v, 'item'), name: id(v, 'diamond'), weight: 1 }, { type: id(v, 'item'), name: id(v, 'stick'), weight: 9 }] }] }), use: (ns, v) => (v.since('1.14') ? `loot give @s loot ${ns}:prize` : null) },
  recipe: { name: 'Recipe', about: 'Something new for the crafting table.', since: '1.13', dir: (v) => folder(v, 'recipes', 'recipe'), file: 'saddle.json', make: (v) => ({ type: id(v, 'crafting_shapeless'), ingredients: ['leather', 'leather', 'string'].map((x) => (v.since('1.21.2') ? id(v, x) : { item: id(v, x) })), result: { [v.items === 'components' ? 'id' : 'item']: id(v, 'saddle'), count: 1 } }), use: (ns) => `recipe give @s ${ns}:saddle` },
  predicate: { name: 'Predicate', about: 'A question with yes or no as the answer, for execute if predicate. This one says yes half of the time.', since: '1.15', dir: (v) => folder(v, 'predicates', 'predicate'), file: 'coin.json', make: (v) => ({ [kindKey(v, 'condition')]: id(v, 'random_chance'), chance: 0.5 }), use: (ns) => `execute if predicate ${ns}:coin run say Heads` },
  item_modifier: { name: 'Item modifier', about: 'Changes an item where it is, with /item modify.', since: '1.17', dir: (v) => folder(v, 'item_modifiers', 'item_modifier'), file: 'double.json', make: (v) => ({ [kindKey(v, 'function')]: id(v, 'set_count'), count: 2 }), use: (ns) => `item modify entity @s weapon.mainhand ${ns}:double` },
  item_tag: { name: 'Item tag', about: 'A group of items with one name, written #name in commands.', since: '1.13', dir: (v) => `tags/${folder(v, 'items', 'item')}`, file: 'wands.json', make: () => ({ values: ['minecraft:stick', 'minecraft:blaze_rod'] }), use: (ns) => `clear @s #${ns}:wands 0` },
};
/** Folders that hold more specialised things. Good to know, and best made with misode's generators. */
export const OTHERS = [['structures', 'structure', '1.13', 'Saved structures (.nbt)'], ['dimension', 'dimension', '1.16', 'Dimensions'], ['dimension_type', 'dimension_type', '1.16', 'How a dimension behaves'], ['worldgen', 'worldgen', '1.16.2', 'Biomes, features and terrain'], ['chat_type', 'chat_type', '1.19', 'How chat messages look'], ['damage_type', 'damage_type', '1.19.4', 'Kinds of damage'], ['trim_pattern', 'trim_pattern', '1.20', 'Armour trims'], ['enchantment', 'enchantment', '1.21', 'Enchantments'], ['painting_variant', 'painting_variant', '1.21', 'Paintings'], ['jukebox_song', 'jukebox_song', '1.21', 'Music discs']];

export const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'example';
/** @returns {Record<string, string>} the files of a pack with these parts in it */
export function starter(v, name, parts) {
  const ns = slug(name), out = { 'pack.mcmeta': mcmeta(v, name || ns) }, text = (x) => (typeof x === 'string' ? x : `${JSON.stringify(x, null, 2)}\n`);
  for (const k of parts) {
    const p = PARTS[k]; if (!p || !v.since(p.since)) continue;
    out[`data/${ns}/${p.dir(v)}/${p.file}`] = text(p.make(v, ns)); Object.assign(out, p.more?.(v, ns));
    if (p.tag) out[`data/minecraft/tags/${folder(v, 'functions', 'function')}/${p.tag}.json`] = text({ values: [`${ns}:${p.tag}`] });
  }
  return out;
}
/** A pack from functions alone: { load, tick, 'other/name' } → files. Used by the lessons. */
export function functionPack(v, ns, functions, json = {}) {
  const dir = folder(v, 'functions', 'function'), out = { 'pack.mcmeta': mcmeta(v, ns) };
  for (const [k, body] of Object.entries(functions)) { out[`data/${ns}/${dir}/${k}.mcfunction`] = `${body.trim()}\n`; if (k === 'load' || k === 'tick') out[`data/minecraft/tags/${dir}/${k}.json`] = `${JSON.stringify({ values: [`${ns}:${k}`] })}\n`; }
  for (const [k, body] of Object.entries(json)) { const [kind, file] = k.split('/'); out[`data/${ns}/${folder(v, `${kind}s`, kind)}/${file}.json`] = `${JSON.stringify(body, null, 2)}\n`; }
  return out;
}
export const packBytes = (files) => zip(files);

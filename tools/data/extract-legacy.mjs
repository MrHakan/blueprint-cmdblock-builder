// One-off: pulls the facts that no published report covers (everything before 1.14) out of the
// game jars, and writes tools/data/legacy.json. The result is committed, so a normal data update
// never needs the ~800 MB of old jars this reads.
//
//   node tools/data/fetch.mjs --legacy && node tools/data/extract-legacy.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readZip, findClasses } from './jar.mjs';

const RAW = process.env.BP_CACHE || '.cache/data';
const here = import.meta.dirname;
const releases = JSON.parse(fs.readFileSync(path.join(RAW, 'releases.json')));
const old = releases.filter((r) => r.date < '2019-04-23').map((r) => r.id);
const jar = (v, side) => path.join(RAW, v, `${side}.jar`);

/** Collapse per-version values into [from, to, value] runs. */
function runs(perVersion) {
  const out = [];
  for (const [v, value] of perVersion) {
    const key = JSON.stringify(value);
    const last = out[out.length - 1];
    if (last && last.key === key) last.to = v;
    else out.push({ from: v, to: v, key, value });
  }
  return out.map(({ from, to, value }) => [from, to, value]);
}

const usage = {};
for (const v of old) {
  const zip = readZip(jar(v, 'client'));
  const name = [...zip.keys()].find((n) => /lang\/en_us\.lang$/i.test(n));
  if (!name) continue;
  for (const line of zip.get(name)().toString('utf8').split(/\r?\n/)) {
    const m = line.match(/^commands\.(.+)\.usage=(.*)$/);
    if (m && m[1] !== 'generic') (usage[m[1]] ??= []).push([v, m[2].trim()]);
  }
}
for (const k of Object.keys(usage)) usage[k] = runs(usage[k]);

const rules = [];
for (const v of old) {
  const hit = findClasses(jar(v, 'server'), 'doFireTick', 'keepInventory')[0];
  if (!hit) continue;
  rules.push([v, hit[1].filter((s) => /^[a-z]+([A-Z][a-z]+)+$/.test(s)).sort()]);
}

const camel = (list) => list.filter((s) => /^[A-Z][A-Za-z]+$/.test(s) && !['Minecart', 'Mob', 'Monster', 'Type', 'Damage', 'EntityTag', 'ID', 'Skipping'].includes(s));
const entities = {};
const renamed1_11 = {};
{
  const pick = (v, ...n) => findClasses(jar(v, 'server'), ...n)[0][1];
  entities['1.7.2'] = camel(pick('1.7.2', 'MinecartCommandBlock', 'XPOrb')).sort();
  entities['1.8'] = camel([...pick('1.8.9', 'XPOrb', 'FallingSand'), ...pick('1.8.9', 'MinecartCommandBlock')]).filter((s) => s !== 'Player' && !/^[A-Z_]+$/.test(s)).sort();
  entities['1.9'] = camel(pick('1.9', 'MinecartCommandBlock', 'XPOrb')).sort();
  entities['1.10'] = camel(pick('1.10.2', 'MinecartCommandBlock', 'XPOrb')).concat('PolarBear').sort();
  // registered through a constant the table does not inline
  for (const v of ['1.9', '1.10']) entities[v].push('AreaEffectCloud');
  for (const v of ['1.11', '1.12']) {
    const s = pick(v === '1.12' ? '1.12.2' : v, 'commandblock_minecart', 'evocation_illager');
    entities[v] = [...new Set(s.filter((x) => /^[a-z]+(_[a-z]+)*$/.test(x) && !['id', 'entity', 'player'].includes(x)))].sort();
    for (let i = 0; i + 1 < s.length; i++) if (/^[a-z_]+$/.test(s[i]) && /^[A-Z][A-Za-z]+$/.test(s[i + 1]) && !['Skipping'].includes(s[i + 1])) renamed1_11[s[i + 1]] = s[i];
  }
  // minecart names live in an enum, so they never sit next to each other in the table
  Object.assign(renamed1_11, { EntityHorse: 'horse', TippedArrow: 'arrow', MinecartRideable: 'minecart', MinecartChest: 'chest_minecart', MinecartFurnace: 'furnace_minecart', MinecartTNT: 'tnt_minecart', MinecartHopper: 'hopper_minecart', MinecartSpawner: 'spawner_minecart', MinecartCommandBlock: 'commandblock_minecart' });
  const s13 = pick('1.13.2', 'command_block_minecart', 'zombie_villager', 'ghast');
  entities['1.13'] = [...new Set(s13.filter((x) => /^[a-z]+(_[a-z]+)*$/.test(x) && !['id', 'entity', 'player', 'fishing_bobber'].includes(x)))].sort();
}

const words = (v, ...n) => [...new Set(findClasses(jar(v, 'server'), ...n).pop()[1].filter((x) => /^[a-z]+(_[a-z]+)*$/.test(x)))].sort();
const effects = { '1.8': words('1.8.9', 'speed', 'saturation', 'jump_boost').filter((s) => s !== 'potion'), '1.9': words('1.12.2', 'unluck', 'levitation').filter((s) => s !== 'effect'), '1.13': words('1.13.2', 'conduit_power', 'slow_falling').filter((s) => s !== 'effect') };
const enchantments = {};

const P = path.join(RAW, 'prismarine');
const pris = (v, f) => JSON.parse(fs.readFileSync(path.join(P, v, `${f}.json`)));
const ids = (v, f) => [...new Set(pris(v, f).map((x) => x.name).filter((n) => /^[a-z0-9_]+$/.test(n)))].sort();
const items = {}, blocks = {}, particles = {};
for (const [key, dir] of [['1.7.2', '1.7'], ['1.8', '1.8'], ['1.9', '1.9'], ['1.10', '1.10'], ['1.11', '1.11'], ['1.11.1', '1.11.2'], ['1.12', '1.12']]) {
  blocks[key] = ids(dir === '1.11.2' ? '1.11' : dir, 'blocks');
  items[key] = [...new Set([...ids(dir, 'items'), ...blocks[key]])].sort();
}
for (const [key, dir] of [['1.8', '1.8'], ['1.9', '1.9'], ['1.10', '1.10'], ['1.11', '1.11']]) particles[key] = [...new Set(pris(dir, 'particles').map((x) => x.name.replace(/_$/, '')))].sort();
particles['1.13'] = words('1.13.2', 'angry_villager', 'dripping_lava');
for (const [key, dir] of [['1.8', '1.8'], ['1.9', '1.9'], ['1.11', '1.11']]) enchantments[key] = ids(dir, 'enchantments');
enchantments['1.13'] = words('1.13.2', 'impaling', 'channeling').filter((s) => s !== 'enchantment');

// 1.13.x predates the registries report, but the generator already writes command trees and block states.
const reports = {};
for (const v of ['1.13', '1.13.1', '1.13.2']) {
  const dir = path.join(RAW, v, 'out');
  if (!fs.existsSync(path.join(dir, 'reports/commands.json'))) {
    execFileSync('java', ['-cp', path.resolve(jar(v, 'server')), 'net.minecraft.data.Main', '--reports', '--output', path.resolve(dir)], { cwd: path.join(RAW, v), stdio: 'ignore' });
  }
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, 'reports', f)));
  const states = {};
  for (const [id, b] of Object.entries(read('blocks.json'))) {
    const def = b.states.find((s) => s.default) || b.states[0];
    states[id.replace('minecraft:', '')] = [b.properties || {}, def.properties || {}];
  }
  reports[v] = { commands: read('commands.json'), items: Object.keys(read('items.json')).map((s) => s.replace('minecraft:', '')), states };
}

// 1:0 -> stone, 1:1 -> granite ...; block side keeps states ("oak_log[axis=x]")
const legacy = JSON.parse(fs.readFileSync(path.join(P, 'legacy.json')));
const strip = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.replace('minecraft:', '')]));
const numeric = {};
for (const x of [...pris('1.12', 'blocks'), ...pris('1.12', 'items')]) numeric[x.id] ??= x.name;

fs.writeFileSync(path.join(here, 'legacy.json'), JSON.stringify({ usage, rules: runs(rules), entities, renamed1_11, effects, enchantments, items, blocks, particles, reports, flattening: { blocks: strip(legacy.blocks), items: strip(legacy.items), numeric } }));
console.log('wrote legacy.json', fs.statSync(path.join(here, 'legacy.json')).size);

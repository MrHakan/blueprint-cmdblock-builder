// Has the game itself read every command and file from the Learn and Tools pages, and plays some lessons.
//
//   node tools/ingame/learntest.mjs 26.4.1 [1.21.5 …]
//
// Uses the headless test server that comes with 1.21.5 and newer, like gametest.mjs. It has no players,
// so the lessons that are played use armour stands in their place.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadGame } from '../../core/index.js';
import { loadFile } from '../../core/data.js';
import { parseScript } from '../../core/script.js';
import { LESSONS, variant, lesson } from '../../ui/lessons.js';
import { PARTS, starter, functionPack } from '../../core/pack.js';
import { COUNTS, PLAIN, choices, criterion } from '../../core/stats.js';
import { selector } from '../../core/selector.js';
import { gradient, PRESETS } from '../../core/gradient.js';
import { commandsFor } from '../../core/screen.js';
import { jarFor } from './server.mjs';

const G = await loadGame(), T = await loadFile('flattening.json');
const commandsOf = (text) => parseScript(text).lines.filter((l) => l.role === 'command').map((l) => (l.item?.command ?? l.raw).trim().replace(/^\//, ''));
const put = (dir, files) => { for (const [name, text] of Object.entries(files)) { const to = path.join(dir, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); } };

function toolCommands(v) {
  const out = [];
  for (const o of [{ who: 'a', near: 1, far: 5, mode: 'adventure' }, { who: 'e', type: '!player', tags: 'a !b', sort: 'furthest', limit: 3 }, { who: 'e', type: '#skeletons', dx: 3, dy: 3, dz: 3, x: 1 }, { who: 'n', type: 'cow' }, { who: 'a', team: 'red', levelMin: 3, scores: [{ name: 'k', min: 1 }] }, { who: 'e', nbt: 'OnGround:1b', name: 'Big Bob' }]) out.push(`tag ${selector(o, v, G, T).text} add x`);
  for (const k of Object.keys(PLAIN)) out.push(`scoreboard objectives add t_${k} ${criterion(k, '', v, G, T).criterion}`);
  for (const k of Object.keys(COUNTS)) for (const x of k === 'custom' ? choices(k, v, G) : [COUNTS[k].eg]) out.push(`scoreboard objectives add t_${k}_${x} ${criterion(k, x, v, G, T).criterion}`);
  for (const [, stops] of PRESETS) out.push(...commandsFor('chat', { text: gradient('Hello "world"', stops), who: '@a' }, v, G, T).commands);
  return out.map((c) => c.replace(/^\//, ''));
}

/** Lessons that are played. Each one says `name:what` for every check that holds. */
function played(v) {
  const code = (id, i = 0) => commandsOf(variant(lesson(id).body.filter((b) => b.code)[i].code, v, G.timeline).part.text), pack = (id, ns, i = 0) => variant(lesson(id).body.filter((b) => b.files)[i].files, v, G.timeline).part.make(v, ns);
  const stand = (c) => c.replace(/@a\[/g, '@e[type=armor_stand,').replace(/@a\b(?!\[)/g, '@e[type=armor_stand]'), [setup, ...clock] = code('timer'), once = code('once').map(stand), stare = stand(code('looking')[0]).replace(/run .*/, 'run tag @s add stared');
  return {
    packs: [pack('raycast', 'ray_pack'), pack('storage', 'home_pack')],
    functions: {
      begin: ['forceload add -32 -32 48 48', 'fill -20 63 -20 40 63 40 stone', 'fill -20 64 -20 40 72 40 air', 'fill 20 64 0 30 70 0 stone',
        'summon armor_stand 25.5 64 -4.5 {Tags:["caster"],NoGravity:1b}', 'summon armor_stand 25.5 64 20.5 {Tags:["seer"],NoGravity:1b}', 'summon armor_stand 35.5 64 20.5 {Tags:["blind"],NoGravity:1b}', 'summon cow 25.5 64 26.5 {NoAI:1b}', 'summon armor_stand 0.5 64 0.5 {Tags:["walker"],NoGravity:1b}', setup, 'scoreboard objectives add dice dummy', 'scoreboard objectives add hits dummy'],
      play: ['tp @e[tag=caster] 25.5 64 -4.5 0 0', 'execute as @e[tag=caster] at @s run function ray_pack:start', 'execute if score #steps ray matches 40..50 run say raycast:stops at the wall',
        'execute as @e[tag=seer] at @s run tp @s ~ ~ ~ facing entity @e[type=cow,limit=1] eyes', 'execute as @e[tag=seer] at @s anchored eyes run rotate @s facing entity @e[type=cow,limit=1] eyes', 'tp @e[tag=blind] 35.5 64 20.5 180 0', stare, 'execute if entity @e[tag=seer,tag=stared] run say looking:sees the cow', 'execute unless entity @e[tag=blind,tag=stared] run say looking:not when facing away',
        'execute as @e[tag=caster] at @s run function home_pack:set', 'tp @e[tag=caster] 10 64 10', 'execute as @e[tag=caster] at @s run function home_pack:home', 'execute if entity @e[tag=caster,x=25,y=64,z=-5,distance=..1.5] run say storage:brought back',
        ...code('random').filter((c) => !c.startsWith('scoreboard objectives')).slice(0, 1), 'execute if score #roll dice matches 1..6 run say random:a number from 1 to 6'],
      tick: [...clock.map((c) => c.replace('say Five seconds', 'say timer:five seconds')), ...once.map((c) => c.replace('say I just walked in', 'say once:walked in'))],
    },
    expect: { 'raycast:stops at the wall': 1, 'looking:sees the cow': 1, 'looking:not when facing away': 1, 'storage:brought back': 1, 'random:a number from 1 to 6': 1, 'once:walked in': 1, 'timer:five seconds': 2 },
  };
}

async function run(id) {
  const v = G.timeline.get(id), work = path.resolve(process.env.BP_SERVERS || '.cache/servers', `learn-${id}`), packs = path.join(work, 'packs'); fs.rmSync(work, { recursive: true, force: true });
  let count = 0; const functions = {}, skipped = [];
  for (const l of LESSONS) { let i = 0; for (const b of l.body) { if (!b.code && !b.files) continue; const { part, fits } = variant(b.code || b.files, v, G.timeline), name = `${l.id}_${i++}`; if (!fits) { skipped.push(name); continue; } if (b.code) { const c = commandsOf(part.text); count += c.length; functions[name] = c.join('\n'); } else put(path.join(packs, name), part.make(v, name)); } }
  const tools = toolCommands(v); count += tools.length; functions.tools = tools.join('\n');
  put(path.join(packs, 'learn'), functionPack(v, 'learn', functions)); put(path.join(packs, 'starter'), starter(v, 'starter', Object.keys(PARTS)));
  put(path.join(packs, 'uses'), functionPack(v, 'uses', { all: Object.values(PARTS).map((p) => p.use?.('starter', v)).filter(Boolean).join('\n') }));
  const triggers = [...JSON.stringify(lesson('advancements').body.find((b) => b.list)).matchAll(/`(\w+)`/g)].map((m) => m[1]);
  put(path.join(packs, 'triggers'), Object.fromEntries([['pack.mcmeta', functionPack(v, 'triggers', {})['pack.mcmeta']], ...triggers.map((x) => [`data/triggers/advancement/${x}.json`, JSON.stringify({ criteria: { a: { trigger: `minecraft:${x}` } } })])]));
  const p = played(v); p.packs.forEach((f, i) => put(path.join(packs, `played${i}`), f));
  put(path.join(packs, 'play'), { ...functionPack(v, 'play', { load: 'schedule function play:begin 5t\nschedule function play:play 60t', begin: p.functions.begin.join('\n'), play: p.functions.play.join('\n'), tick: p.functions.tick.join('\n') }), 'data/play/test_instance/wait.json': JSON.stringify({ type: 'minecraft:function', environment: 'minecraft:default', function: 'minecraft:always_pass', structure: 'minecraft:empty', max_ticks: 1, setup_ticks: 215, required: true }) });
  const log = await new Promise((resolve, reject) => { const c = spawn(process.env.JAVA || 'java', ['-Xmx2G', '-DbundlerMainClass=net.minecraft.gametest.Main', '-jar', jarFor(id), '--packs', packs, '--tests', 'play:*', '--universe', path.join(work, 'world')], { cwd: work }); let t = ''; c.stdout.on('data', (d) => { t += d; }); c.stderr.on('data', (d) => { t += d; }); c.on('error', reject); c.on('close', () => resolve(t.split('\n').filter((l) => l.trim()))); });
  fs.writeFileSync(path.join(work, 'log.txt'), log.join('\n'));
  const trouble = log.filter((l) => /Failed to load|Couldn't (load|parse|read)|Whilst parsing|No key |Parsing error|Not a valid|Exception/.test(l)), wrong = Object.entries(p.expect).filter(([what, n]) => log.filter((l) => l.trim().endsWith(`] ${what}`)).length !== n).map(([what, n]) => `${what}: heard ${log.filter((l) => l.trim().endsWith(`] ${what}`)).length} times instead of ${n}`);
  const started = log.some((l) => /required tests passed|All \d+ required/.test(l)); if (!started) wrong.push('the test server did not finish');
  console.log(`${trouble.length || wrong.length ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${count} commands read, ${Object.keys(p.expect).length} things played${skipped.length ? `, not for this version: ${skipped.join(' ')}` : ''}${[...trouble.slice(0, 12), ...wrong].map((x) => `\n       ${x.slice(0, 300)}`).join('')}`);
  return trouble.length + wrong.length;
}
const ids = process.argv.slice(2); if (!ids.length) { console.log('Which versions? For example: node tools/ingame/learntest.mjs 26.4.1'); process.exit(2); }
let failed = 0; for (const id of ids) failed += await run(id); process.exit(failed ? 1 : 0);

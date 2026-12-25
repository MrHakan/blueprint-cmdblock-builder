// Plays a whole match of the Buckshot Roulette example in the real game and in the preview, and compares them:
// the scores after every tick, and at some moments where every block display is and how it is turned.
//
//   node tools/ingame/playtest.mjs 26.4.1 [1.21.5 …]
//
// Uses the headless test server that comes with 1.21.5 and newer, like gametest.mjs. It has no players, so husks
// sit at the table, a tag takes the place of a click, and dice are read off a counter. Both sides get the same script.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadGame } from '../../core/index.js';
import { loadFile } from '../../core/data.js';
import { loadConversion } from '../../core/convert.js';
import { compile, readGraph } from '../../core/graph.js';
import { parseScript } from '../../core/script.js';
import { layout } from '../../core/layout.js';
import { structureFile } from '../../core/files.js';
import { functionPack } from '../../core/pack.js';
import { World, stage, enter } from '../../core/sim/index.js';
import { jarFor } from './server.mjs';

const G = await loadGame(), T = await loadConversion(), graph = readGraph(await loadFile('examples/buckshot-roulette.json'));
const SCORES = ['state', 'turn', 'hp1', 'hp2', 'live', 'remaining', 'busy', 'action', 'item', 'n', 'bits'], LAST = 1700, LOOK = [15, 60, 130, 200, 290, 330, 480, 620, 790, 1000, 1300, 1690], O = { x: 1000, y: 100, z: 1000 }, SHAPE = { wrap: 24 };

/** Husks for players, tags for clicks, a counter for dice. */
function standIn(script) {
  const dice = new Set(), husk = (s) => s.replace(/@a\[/g, '@e[type=husk,').replace(/@a\b(?!\[)/g, '@e[type=husk]');
  const lines = script.split('\n').map((l) => {
    if (/^#|^\[sign/.test(l) || !l) return l;
    const click = l.match(/^(.*?)execute as @e\[tag=br26\.c\.(\w+),limit=1\] if data entity @s interaction on target .* run (.*)$/); if (click) return `${click[1]}execute as @e[type=husk,tag=press.${click[2]},scores={br26_act=0}] run ${click[3]}`;
    l = l.replace(/random value (\d+)\.\.(\d+)/, (_, a, b) => { dice.add(`${a} ${b}`); return `scoreboard players get #dice${a}_${b} br26`; });
    const at = l.lastIndexOf(' run '), cut = at < 0 ? l.search(/[a-z]+ /) : at + 5, tail = l.slice(cut); return husk(l.slice(0, cut)) + (/^(title|tellraw|give|playsound|stopsound|gamemode|clear|experience) /.test(tail) ? tail : husk(tail));
  });
  const roll = [...dice].flatMap((d) => { const [a, b] = d.split(' ').map(Number), n = `#dice${a}_${b}`; return [`scoreboard players set #size br26 ${b - a + 1}`, `scoreboard players operation ${n} br26 = #count br26`, `scoreboard players operation ${n} br26 %= #size br26`, `scoreboard players add ${n} br26 ${a}`]; });
  return `${lines.join('\n').trimEnd()}\n\n# Controller dice\nscoreboard players add #count br26 7\n${roll.join('\n')}\n`;
}
/** What is done when, in ticks after the build was placed. */
function plan() {
  const at = {}, add = (t, ...c) => (at[t] ??= []).push(...c), press = (t, who, what) => { add(t, `tag @e[type=husk,tag=${who}] add press.${what}`); add(t + 1, `tag @e[type=husk,tag=${who}] remove press.${what}`); };
  for (const [who, z] of [['A', -2.9], ['B', 3.7]]) add(10, `execute at @e[type=marker,tag=br26.origin,limit=1] run summon husk ~0.5 ~ ~${z} {Tags:["${who}"],NoAI:1b,NoGravity:1b,Silent:1b,PersistenceRequired:1b,attributes:[{id:"minecraft:max_health",base:1000d}],Health:1000f}`);
  press(20, 'A', '1_0'); press(26, 'B', '2_0'); press(32, 'A', '1_1'); press(38, 'B', '2_1'); press(46, 'A', '1_2');
  for (let k = 0, t = 280; t < LAST - 100; k++, t += 110) if (k % 3 < 2) { press(t, 'A', `slot${k % 4}`); press(t, 'B', `slot${8 + (k % 4)}`); } else { const n = k % 2 ? 4 : 5; press(t, 'A', `1_${n}`); press(t, 'B', `2_${n}`); }
  return at;
}
const PLAN = plan();

const num = (x) => (typeof x === 'number' ? x : Number(String(x).replace(/[dfbsL]$/i, '')));
const turned = ([x, y, z, w], p) => { const u = [y * p[2] - z * p[1], z * p[0] - x * p[2], x * p[1] - y * p[0]], c = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]]; return p.map((n, i) => n + 2 * (w * u[i] + c[i])); };
/** Where four corners of a display end up. The same picture can be written in several ways, its corners cannot. */
const corners = ({ t, l, s, r }, pos) => [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map((c) => turned(l, turned(r, c).map((n, i) => n * s[i])).map((n, i) => n + t[i] + pos[i])).flat();
/** Pairs every display of the game with one of the preview. The game counts in shorter numbers, so 3 mm are let through. */
function pair(game, mine) { const left = [...mine]; let miss = 0; for (const x of game) { const i = left.findIndex((y) => y.every((n, k) => Math.abs(n - x[k]) < 0.003)); if (i < 0) miss++; else left.splice(i, 1); } return miss; }

function preview(script, v) {
  const w = enter(new World({ seed: 1 }), stage(script, G, T, v, SHAPE)), rows = [], looks = {};
  const score = (n) => w.score(`#${n}`, 'br26') ?? 0, look = () => w.entities.filter((e) => e.type === 'block_display').map((e) => corners(e.morph.to, e.glide.to));
  for (let t = 1; t <= LAST; t++) { for (const c of PLAN[t] || []) if (w.exec(c, { self: null, pos: [0, 0, 0], rot: [0, 0], anchor: 'feet' }) === null && /summon/.test(c)) throw new Error(`the preview did not do: ${c}`); w.step(); rows[t] = `${SCORES.map(score).join(' ')} ${w.entities.filter((e) => !e.player && e.type !== 'husk').length}`; if (LOOK.includes(t)) looks[t] = look(); }
  return { rows, looks, unknown: [...w.unknown.keys()] };
}

async function real(script, v, id) {
  const doc = parseScript(script), p = layout(doc, v, SHAPE), work = path.resolve(process.env.BP_SERVERS || '.cache/servers', `play-${id}`), pack = path.join(work, 'packs/play'); fs.rmSync(work, { recursive: true, force: true });
  const x0 = O.x + p.min.x - 16, x1 = O.x + p.max.x + 16, z0 = O.z + p.min.z - 16, z1 = O.z + p.max.z + 16, START = 40, run = {};
  for (const [t, list] of Object.entries(PLAN)) run[`t${t}`] = list.join('\n');
  const files = functionPack(v, 'play', {
    load: [`forceload add ${x0} ${z0} ${x1} ${z1}`, 'scoreboard objectives add clock dummy', `schedule function play:begin ${START}t`].join('\n'),
    begin: [...doc.sections.filter((s) => s.kind === 'chat').flatMap((s) => s.items.map((i) => i.command)), `fill ${O.x - 12} 99 ${O.z - 30} ${O.x + 40} 99 ${O.z + 12} stone`, `place template play:build ${O.x + p.min.x} ${O.y + p.min.y} ${O.z + p.min.z}`, 'scoreboard players set #t clock 0', 'scoreboard players set #on clock 1'].join('\n'),
    // runs first in each tick, so it sees what the tick before has left
    tick: ['execute if score #on clock matches 1 run function play:each'].join('\n'),
    each: [...SCORES.map((n) => `execute store result storage play:t ${n} int 1 run scoreboard players get #${n} br26`), 'execute store result storage play:t t int 1 run scoreboard players get #t clock', 'execute store result storage play:t e int 1 if entity @e[type=!husk]', 'function play:row with storage play:t', ...LOOK.map((t) => `execute if score #t clock matches ${t} as @e[type=block_display] run function play:look with entity @s`), 'scoreboard players add #t clock 1', ...Object.keys(PLAN).map((t) => `execute if score #t clock matches ${t} run function play:t${t}`)].join('\n'),
    row: `$say row $(t) ${SCORES.map((n) => `$(${n})`).join(' ')} $(e)`, look: '$data modify storage play:l pos set value $(Pos)\n$data modify storage play:l tr set value $(transformation)\ndata modify storage play:l tr.pos set from storage play:l pos\nfunction play:say with storage play:l tr', say: '$say look $(pos) $(translation)\n$say turn $(left_rotation) $(right_rotation) $(scale)', ...run,
  });
  const put = (name, x) => { const to = path.join(pack, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, x); };
  for (const [n, x] of Object.entries(files)) put(n, x);
  const dir = Object.keys(files).find((n) => /tags\/functions?\/load\.json$/.test(n)); put((dir || 'data/minecraft/tags/function/load.json').replace('load.json', 'tick.json'), JSON.stringify({ values: ['play:tick'] })); if (!dir) put('data/minecraft/tags/function/load.json', JSON.stringify({ values: ['play:load'] }));
  put('data/play/structure/build.nbt', await structureFile(doc, v, SHAPE));
  put('data/play/test_instance/wait.json', JSON.stringify({ type: 'minecraft:function', environment: 'minecraft:default', function: 'minecraft:always_pass', structure: 'minecraft:empty', max_ticks: 1, setup_ticks: LAST + START + 20, required: true }));
  // and every command just as a player gets it, only read
  const own = compile(graph, v, G, T).script; for (const [n, x] of Object.entries(functionPack(v, 'read', { all: layout(parseScript(own), v, SHAPE).blocks.map((b) => b.command).filter(Boolean).join('\n') }))) { const to = path.join(work, 'packs/read', n); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, x); }
  const log = await new Promise((yes, no) => { let x = ''; const c = spawn(process.env.JAVA || 'java', ['-Xmx3G', '-DbundlerMainClass=net.minecraft.gametest.Main', '-jar', jarFor(id), '--packs', path.join(work, 'packs'), '--tests', 'play:*', '--universe', path.join(work, 'world')], { cwd: work }); c.stdout.on('data', (d) => (x += d)); c.stderr.on('data', (d) => (x += d)); c.on('error', no); c.on('close', () => yes(x.split('\n'))); });
  fs.writeFileSync(path.join(work, 'log.txt'), log.join('\n'));
  const rows = [], looks = {}, errors = log.filter((l) => /Failed to load|Couldn't (load|parse)|Whilst parsing|Exception/.test(l)); let t = 0, half = null; const list = (s) => [...s.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].split(',').map((x) => num(x.trim())));
  for (const l of log) {
    let m; if ((m = l.match(/\] row (\d+) (.*)$/))) { t = Number(m[1]); rows[t] = m[2].trim(); } else if ((m = l.match(/\] look (.*)$/))) half = list(m[1]);
    else if ((m = l.match(/\] turn (.*)$/)) && half) { const [a, b, s] = list(m[1]), [pos, tr] = half; (looks[t] ??= []).push(corners({ t: tr, l: a, s, r: b }, [pos[0] - O.x, pos[1] - O.y, pos[2] - O.z])); half = null; }
  }
  return { rows, looks, errors };
}

let failed = 0;
for (const id of process.argv.slice(2).filter((a) => /^\d/.test(a))) {
  const v = G.timeline.get(id), script = standIn(compile(graph, v, G, T).script), a = preview(script, v), b = await real(script, v, id);
  const other = (x, t) => t > 0 && t <= LAST && x !== a.rows[t], differ = b.rows.filter(other).length, first = b.rows.findIndex(other);
  const shown = LOOK.filter((t) => b.looks[t]).map((t) => [t, b.looks[t].length, (a.looks[t] || []).length, pair(b.looks[t], a.looks[t] || [])]);
  const states = [...new Set(b.rows.filter(Boolean).map((x) => x.split(' ')[0]))].join(' '), bad = b.errors.length || differ || shown.some((x) => x[3] || x[1] !== x[2]) || !b.rows[LAST - 5]; failed += bad ? 1 : 0;
  console.log(`${bad ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${b.rows.filter(Boolean).length} ticks, ${differ} differ; states ${states}; ${b.errors.length} commands refused${a.unknown.length ? `; not simulated: ${a.unknown.slice(0, 3).join(', ')}` : ''}`);
  console.log(`   displays, tick: game/preview, misplaced  ${shown.map(([t, n, m, x]) => `${t}: ${n}/${m}, ${x}`).join('  ')}`);
  if (differ) for (let t = Math.max(1, first - 1); t < first + 4; t++) console.log(`   ${t} game    ${b.rows[t]}\n   ${' '.repeat(String(t).length)} preview ${a.rows[t]}`);
  for (const e of b.errors.slice(0, 5)) console.log(`   ${e.slice(0, 300)}`);
}
process.exit(failed ? 1 : 0);

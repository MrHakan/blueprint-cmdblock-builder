// Builds random graphs in a real server and compares what the game says with what the cards mean.
//
//   node tools/ingame/logictest.mjs --accept-eula 1.20.4 [--from 1] [more versions…]
//
// Every graph is run twice: as a one-command, and as an exported data pack (1.13+). A third of them
// start from chat instead of from a command block (1.13+).
import fs from 'node:fs';
import path from 'node:path';
import { loadGame } from '../../core/index.js';
import { loadConversion } from '../../core/convert.js';
import { compile } from '../../core/graph.js';
import { quote } from '../../core/snbt.js';
import { parseScript } from '../../core/script.js';
import { oneCommand } from '../../core/onecommand.js';
import { functionFiles } from '../../core/files.js';
import { randomGraph, fromChat, world, meaning, tidy } from '../../tests/logic-sim.js';
import { Server } from './server.mjs';

const args = process.argv.slice(2), eula = args.includes('--accept-eula'), first = Number(args[args.indexOf('--from') + 1]) || 1;
const ids = args.filter((a, i) => /^\d+\.\d/.test(a) && args[i - 1] !== '--from');
const G = await loadGame(), T = await loadConversion(), COUNT = 48;

/** Give a graph its own names, so many can run in one world. Random picks are left to the unit tests. */
function rename(graph, p) {
  const own = (s) => String(s).replace(/tag=m,sort=random,limit=1/g, 'name=Cid').replace(/tag=m,sort=random,limit=2/g, 'tag=odd')
    .replace(/#([abc])\b/g, `#${p}$1`).replace(/tag=(!?)(m|low|odd|even|nobody)\b/g, `tag=$1${p}$2`).replace(/name=(\w+)/g, `name=${p}$1`).replace(/ (add|remove) low$/, ` $1 ${p}low`);
  return { ...graph, nodes: graph.nodes.map((n) => ({ ...n, data: Object.fromEntries(Object.entries(n.data).map(([k, x]) => [k, k === 'message' ? `${p}:${x}` : typeof x === 'string' && k !== 'text' ? own(x) : x])) })) };
}
function start(seed, p) {
  const w = world(seed);
  for (const e of w.ents) { e.name = p + e.name; e.tags = new Set([...e.tags].map((t) => p + t)); }
  ['a', 'b', 'c'].forEach((n, i) => w.scores.set(`#${p}${n}|v`, (seed >> i) % 4)); w.ents.forEach((e, i) => w.scores.set(`${e.name}|v`, (seed + i) % 4));
  return w;
}

async function run(id) {
  const v = G.timeline.get(id);
  if (!eula) { console.log(`skip ${id}: add --accept-eula if you agree to the Minecraft EULA`); return 0; }
  const list = [];
  for (let k = 0; list.length < COUNT * (v.brigadier ? 2 : 1); k++) {
    const seed = first + k, build = (p) => { const graph = rename(((g) => (v.brigadier && seed % 3 === 0 ? fromChat(g) : g))(randomGraph(seed, { size: 12 + (seed % 16), targets: v.brigadier })), p); return { p, seed, graph, r: compile(graph, v, G, T) }; };
    const g = build(`q${k}x`);
    if (g.r.issues.some((i) => !i.soft && !/Connect|only one branch|Nothing leads|Not connected/.test(i.message)) || !/say/.test(g.r.script)) continue;
    list.push(g);
    if (v.brigadier) { const f = build(`f${k}x`); f.pack = functionFiles(parseScript(f.r.script), v, { name: f.p }).files; list.push(f); }
  }
  const s = new Server(id, { eula, java: process.env.JAVA || 'java', flat: v.since('1.19') ? 'minecraft\\:flat' : 'FLAT', before: (dir) => {
    if (!v.brigadier) return;
    const pack = path.join(dir, 'world/datapacks/logic'); let files = {};
    for (const g of list) if (g.pack) files = { ...files, ...g.pack };
    for (const [name, text] of Object.entries(files)) if (!/tags\//.test(name)) { const to = path.join(pack, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }
  } });
  await s.ready();
  const P = await s.spawnPoint(), one = list.filter((g) => !g.pack), reach = v.since('1.14');
  // plots as big as each build needs, side by side in rows
  const R = reach ? 100 : 78;                          // up to 1.13 entities only move within 96 blocks of the spawn
  let x = P.x - R, z = P.z - R, tall = 0;
  for (const g of one) {
    g.build = oneCommand(parseScript(g.r.script), v, { wrap: 8 }); if (g.build.parts.length > 1) { g.skip = true; continue; }
    const { min, max } = g.build.layout, wide = max.x - Math.min(min.x, 0) + 1, deep = Math.max(max.z, 0) - min.z + 1;
    if (x + wide > P.x + R) { x = P.x - R; z += tall + 4; tall = 0; }
    if (z + deep > P.z + R) { g.skip = true; continue; }
    g.o = { x: x - Math.min(min.x, 0), z: z - min.z }; g.box = [x - 1, z - 1, x + wide + 1, z + deep + 1]; x += wide + 4; tall = Math.max(tall, deep);
  }
  if (reach) s.send(`forceload add ${P.x - 110} ${P.z - 100} ${P.x + 110} ${P.z + 100}`);
  s.send('scoreboard objectives add v dummy');
  for (const g of list) {
    const w = start(g.seed, g.p);
    for (const [k, n] of w.scores) if (k.startsWith('#')) s.send(`scoreboard players set ${k.split('|')[0]} v ${n}`);
    if (v.brigadier) for (const e of w.ents) {
      const name = v.text === 'snbt' ? `"${e.name}"` : `"{\\"text\\":\\"${e.name}\\"}"`;
      s.send(`summon armor_stand ${P.x} 120 ${P.z} {NoGravity:1b,Marker:1b,CustomName:${name},Tags:[${[...e.tags].map((t) => `"${t}"`).join(',')}]}`);
      s.send(`scoreboard players set @e[name=${e.name}] v ${w.scores.get(`${e.name}|v`)}`);
    }
  }
  for (const g of one) if (!g.skip) s.send(`fill ${g.box[0]} 99 ${g.box[1]} ${g.box[2]} 99 ${g.box[3]} glass`);
  await s.settle(600);
  for (const g of one) {
    if (g.skip) continue;
    const [part] = g.build.parts;
    s.send(v.states ? `setblock ${g.o.x} 100 ${g.o.z} command_block{Command:${quote(part.text, v)}}` : `setblock ${g.o.x} 100 ${g.o.z} command_block 0 replace {Command:${quote(part.text, v)}}`);
    s.send(`setblock ${g.o.x} 99 ${g.o.z} redstone_block`);
  }
  await s.settle(2600);
  for (const g of list) if (g.pack) s.send(`function ${g.p}:load`);
  await s.settle(300); await s.settle();
  let bad = 0, said = 0;
  for (const g of list) {
    if (g.skip) continue;
    const want = tidy(meaning(g.graph, start(g.seed, g.p))), got = tidy(s.log.map((l) => l.match(new RegExp(`\\[([^\\]]*)\\] (${g.p}:.*)$`))).filter(Boolean).map((m) => `${m[1].startsWith(g.p) ? m[1] : '@'}: ${m[2].trimEnd()}`));
    said += want.length;
    if (JSON.stringify(want) !== JSON.stringify(got)) { if (bad++ < 2) console.log(`FAIL ${id} seed ${g.seed} as a ${g.pack ? 'data pack' : `one-command, ${R - Math.max(Math.abs(g.o.x - P.x), Math.abs(g.o.z - P.z))} blocks from the edge`}\n${g.r.script}\nthe cards mean ${JSON.stringify(want)}\nthe game did   ${JSON.stringify(got)}\n`); }
  }
  console.log(`${bad ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${list.filter((g) => !g.skip).length - bad} of ${list.filter((g) => !g.skip).length} runs match, ${said} messages compared`);
  s.proc.kill('SIGKILL');
  return bad;
}
let failed = 0;
for (let i = 0; i < ids.length; i += 3) failed += (await Promise.all(ids.slice(i, i + 3).map((id) => run(id).catch((e) => { console.log(`FAIL ${id} ${e.stack.slice(0, 500)}`); return 1; })))).reduce((a, b) => a + b, 0);
process.exit(failed ? 1 : 0);

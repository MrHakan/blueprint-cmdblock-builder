// "Execute as" has to pick once, in every version that has /execute: a random pick must be the same mob
// for all commands of the card, and no marks may stay behind.
//
//   node tools/ingame/picktest.mjs --accept-eula 1.8.9 1.12.2 1.20.4
import { loadGame } from '../../core/index.js';
import { loadConversion } from '../../core/convert.js';
import { compile } from '../../core/graph.js';
import { quote } from '../../core/snbt.js';
import { parseScript } from '../../core/script.js';
import { oneCommand } from '../../core/onecommand.js';
import { Server } from './server.mjs';

const args = process.argv.slice(2), eula = args.includes('--accept-eula'), ids = args.filter((a) => !a.startsWith('--'));
const G = await loadGame(), T = await loadConversion();
async function run(id) {
  const v = G.timeline.get(id);
  if (!eula) { console.log(`skip ${id}: add --accept-eula if you agree to the Minecraft EULA`); return 0; }
  const s = new Server(id, { eula, java: process.env.JAVA || 'java', flat: v.since('1.19') ? 'minecraft\\:flat' : 'FLAT' });
  await s.ready();
  const P = await s.spawnPoint(), stand = v.since('1.11') ? 'armor_stand' : 'ArmorStand';
  if (v.since('1.13.1')) s.send(`forceload add ${P.x - 60} ${P.z - 60} ${P.x + 60} ${P.z + 60}`);
  await s.settle(300);
  for (let i = 1; i <= 9; i++) s.send(`summon ${stand} ${P.x + i} 130 ${P.z} {NoGravity:1b,${v.brigadier ? 'Tags:["who"],' : ''}CustomName:${v.text === 'snbt' ? `"S${i}"` : v.brigadier ? `"{\\"text\\":\\"S${i}\\"}"` : `"S${i}"`}}`);
  const pick = v.brigadier ? '@e[tag=who,sort=random,limit=1]' : '@r[type=armor_stand]', ROUNDS = 10;
  for (let k = 0; k < ROUNDS; k++) {
    const nodes = [{ id: 1, type: 'setup', x: 0, y: 0, data: {} }, { id: 2, type: 'execute', x: 0, y: 0, data: { as: pick, at: '@s' } }, ...[3, 4, 5, 6].map((n) => ({ id: n, type: 'say', x: 0, y: 0, data: { message: `round${k}` } }))];
    const links = [{ from: 1, out: 'Exec', to: 2, in: 'Exec' }, { from: 2, out: 'Do', to: 3, in: 'Exec' }, ...[3, 4, 5].map((n) => ({ from: n, out: 'Exec', to: n + 1, in: 'Exec' }))];
    const r = compile({ nodes, links }, v, G, T); if (r.issues.length) throw new Error(JSON.stringify(r.issues));
    const x = P.x - 45 + (k % 5) * 20, z = P.z - 30 + Math.floor(k / 5) * 40;
    s.send(`fill ${x - 3} 99 ${z - 12} ${x + 3} 99 ${z + 3} glass`);
    s.send(v.states ? `setblock ${x} 100 ${z} command_block{Command:${quote(oneCommand(parseScript(r.script), v).parts[0].text, v)}}` : `setblock ${x} 100 ${z} command_block 0 replace {Command:${quote(oneCommand(parseScript(r.script), v).parts[0].text, v)}}`);
    s.send(`setblock ${x} 99 ${z} redstone_block`);
  }
  // "At" on its own: all places are picked first, although the first command makes them stop matching
  const spots = [1, 2, 3, 4].map((i) => ({ x: P.x + i * 6, z: P.z + 45 }));
  if (v.brigadier) {
    for (const o of spots) s.send(`summon armor_stand ${o.x} 110 ${o.z} {NoGravity:1b,Tags:["spot"]}`);
    const nodes = [{ id: 1, type: 'setup', x: 0, y: 0, data: {} }, { id: 2, type: 'execute', x: 0, y: 0, data: { as: '', at: '@e[tag=spot]' } }, ...['tag @e[tag=spot] remove spot', 'setblock ~ ~3 ~ gold_block', 'setblock ~ ~4 ~ iron_block'].map((command, i) => ({ id: 3 + i, type: 'custom', x: 0, y: 0, data: { command } }))];
    const links = [[1, 'Exec', 2], [2, 'Do', 3], [3, 'Exec', 4], [4, 'Exec', 5]].map(([from, out, to]) => ({ from, out, to, in: 'Exec' }));
    const r = compile({ nodes, links }, v, G, T); if (r.issues.length) throw new Error(JSON.stringify(r.issues));
    s.send(`fill ${P.x - 3} 99 ${P.z + 33} ${P.x + 3} 99 ${P.z + 48} glass`);
    s.send(`setblock ${P.x} 100 ${P.z + 45} command_block{Command:${quote(oneCommand(parseScript(r.script), v).parts[0].text, v)}}`);
    s.send(`setblock ${P.x} 99 ${P.z + 45} redstone_block`);
  }
  await s.settle(2600);
  const n = s.log.length;
  if (v.brigadier) for (const [i, o] of spots.entries()) s.send(`execute if block ${o.x} 113 ${o.z} gold_block if block ${o.x} 114 ${o.z} iron_block run say PLACE${i}`);
  s.send(v.since('1.9') ? (v.brigadier ? 'execute if entity @e[tag=bp_as1] run say MARKED\nexecute if entity @e[tag=bp_at1] run say MARKED' : 'testfor @e[tag=bp_as1]') : 'testfor @e[score_bp_as1_min=1]');
  await s.settle();
  const placed = v.brigadier ? new Set(s.log.slice(n).map((l) => l.match(/PLACE\d/)?.[0]).filter(Boolean)).size : spots.length;
  const left = s.log.slice(n).some((l) => /MARKED|Found /.test(l)), names = Array.from({ length: ROUNDS }, (_, k) => s.log.map((l) => l.match(new RegExp(`\\[(S\\d)\\] round${k}\\s*$`))?.[1]).filter(Boolean));
  const bad = names.filter((x) => x.length !== 4 || new Set(x).size !== 1).length;
  console.log(`${bad || left || placed < spots.length ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${ROUNDS - bad} of ${ROUNDS} random picks stayed the same mob for all four commands (${names.map((x) => x[0] ?? '-').join(' ')})${v.brigadier ? `, ${placed} of ${spots.length} places kept` : ''}${left ? ', marks left behind' : ''}`);
  if (bad) console.log(s.log.filter((l) => /round|rror|expected|Unknown/.test(l)).slice(0, 5).join('\n').slice(0, 900));
  s.proc.kill('SIGKILL');
  return bad + (left ? 1 : 0) + (spots.length - placed);
}
let failed = 0;
for (let i = 0; i < ids.length; i += 3) failed += (await Promise.all(ids.slice(i, i + 3).map((id) => run(id).catch((e) => { console.log(`FAIL ${id} ${e.message.slice(0, 400)}`); return 1; })))).reduce((a, b) => a + b, 0);
process.exit(failed ? 1 : 0);

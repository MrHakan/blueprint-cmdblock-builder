// Pastes many one-commands at once, each with different clutter around the spot, and checks that every
// one builds in the right place and cleans up.
//
//   node tools/ingame/towers.mjs --accept-eula 1.14.4 [more versions…]
import { loadGame } from '../../core/index.js';
import { quote } from '../../core/snbt.js';
import { wrap } from '../../core/onecommand.js';
import { Server } from './server.mjs';

const args = process.argv.slice(2), eula = args.includes('--accept-eula'), ids = args.filter((a) => !a.startsWith('--'));
const G = await loadGame();
const rnd = (seed) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

async function run(id) {
  const v = G.timeline.get(id);
  if (!eula) { console.log(`skip ${id}: add --accept-eula if you agree to the Minecraft EULA`); return 0; }
  const s = new Server(id, { eula, java: process.env.JAVA || 'java', flat: v.since('1.19') ? 'minecraft\\:flat' : 'FLAT' });
  await s.ready();
  const P = await s.spawnPoint(), next = rnd(7), spots = [];
  if (v.since('1.13.1')) s.send(`forceload add ${P.x - 48} ${P.z - 48} ${P.x + 48} ${P.z + 48}`);
  await s.settle(300);
  for (let i = 0; i < 36; i++) {
    const o = { x: P.x - 40 + (i % 6) * 14, z: P.z - 40 + Math.floor(i / 6) * 14, near: [] };
    spots.push(o);
    s.send(`fill ${o.x - 2} 99 ${o.z - 2} ${o.x + 6} 99 ${o.z + 2} glass`);
    // the first is out in the open, the rest have a growing amount of clutter on every side
    for (let y = 100; y < 104; y++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (next() < i / 45) { o.near.push(`${dx},${y - 100},${dz}`); s.send(`setblock ${o.x + dx} ${y} ${o.z + dz} ${['glass', 'stone', 'glowstone'][Math.floor(next() * 3)]}`); }
  }
  await s.settle(400);
  const text = wrap(['setblock ~3 ~-2 ~ stone', 'setblock ~4 ~-2 ~ stone', 'setblock ~5 ~-2 ~ stone'], v);
  for (const o of spots) { s.send(v.states ? `setblock ${o.x} 100 ${o.z} command_block{Command:${quote(text, v)}}` : `setblock ${o.x} 100 ${o.z} command_block 0 replace {Command:${quote(text, v)}}`); s.send(`setblock ${o.x} 99 ${o.z} redstone_block`); }
  await s.settle(3000);
  const from = s.log.length, at = [];
  spots.forEach((o, i) => { for (const [dx, y, what] of [[3, 100, 'stone'], [4, 100, 'stone'], [5, 100, 'stone'], [0, 100, 'air'], [0, 101, 'air'], [0, 102, 'air'], [0, 103, 'air']]) { at.push([i, `${o.x + dx} ${y} ${o.z}`]); s.send(v.brigadier ? `execute if block ${o.x + dx} ${y} ${o.z} ${what} run say found the block at ${o.x + dx}, ${y}, ${o.z}` : `testforblock ${o.x + dx} ${y} ${o.z} ${what}`); } });
  s.send(v.brigadier ? `execute if entity @e[type=!item] run say LEFTOVER` : `testfor @e[type=${v.commandCart}]`);
  await s.settle();
  const seen = new Set(s.log.slice(from).map((l) => l.match(/found the block at (-?\d+), ?(-?\d+), ?(-?\d+)/i)?.slice(1).join(' ')).filter(Boolean));
  const bad = new Set(at.filter(([, p]) => !seen.has(p)).map(([i]) => i)), left = s.log.slice(from).some((l) => /LEFTOVER|Found /.test(l));
  console.log(`${bad.size || left ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${36 - bad.size} of 36 towers${left ? ', entities left behind' : ''}${bad.size ? `; first failure with blocks at ${spots[[...bad][0]].near.join(' ') || 'nothing nearby'}` : ''}`);
  s.proc.kill('SIGKILL');
  return bad.size + (left ? 1 : 0);
}
let failed = 0;
for (let i = 0; i < ids.length; i += 3) failed += (await Promise.all(ids.slice(i, i + 3).map((id) => run(id).catch((e) => { console.log(`FAIL ${id} ${e.message.slice(0, 300)}`); return 1; })))).reduce((a, b) => a + b, 0);
process.exit(failed ? 1 : 0);

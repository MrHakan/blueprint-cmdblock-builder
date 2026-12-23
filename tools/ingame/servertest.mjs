// Runs the generated builds in ordinary servers, for releases older than the game's own test runner.
//
//   node tools/ingame/servertest.mjs 1.7.2 1.7.9                 (no licence prompt in these)
//   node tools/ingame/servertest.mjs --accept-eula 1.8.9 1.12.2 1.16.5 1.20.4
//
// From 1.7.10 on, a server only starts after someone agrees to https://aka.ms/MinecraftEULA.
// Passing --accept-eula is you saying yes; nothing here does it for you.
import { loadGame } from '../../core/index.js';
import { quote } from '../../core/snbt.js';
import { blockSpec, setblock } from '../../core/layout.js';
import { stepList } from '../../core/files.js';
import { Server } from './server.mjs';
import { scenarios, judge, blockChecks } from './scenarios.mjs';

const args = process.argv.slice(2), eula = args.includes('--accept-eula'), ids = args.filter((a) => !a.startsWith('--'));
const G = await loadGame();
const moved = (cmd, o) => cmd.replace(/^setblock ~(-?\d*) ~(-?\d*) ~(-?\d*)/, (_, x, y, z) => `setblock ${o.x + Number(x || 0)} ${o.y + Number(y || 0)} ${o.z + Number(z || 0)}`);

async function run(id) {
  const v = G.timeline.get(id);
  if (!eula && v.since('1.7.10')) { console.log(`skip ${id}: this server asks you to agree to the Minecraft EULA first. Add --accept-eula if you do.`); return 0; }
  const s = new Server(id, { eula, java: process.env.JAVA || 'java', flat: v.since('1.19') ? 'minecraft\\:flat' : 'FLAT' });
  let failed = 0;
  try {
    await s.ready();
    const P = await s.spawnPoint(), list = scenarios(v).filter((x) => v.oneCommand || !x.opt.limit);
    list.forEach((sc, i) => { sc.o = { x: P.x + (i % 4) * 34 - 51, y: v.fill ? 100 : 4, z: P.z + Math.floor(i / 4) * 40 - 20 }; });
    if (v.since('1.13.1')) for (const { o } of list) s.send(`forceload add ${o.x - 17} ${o.z - 18} ${o.x + 17} ${o.z + 18}`);
    await s.settle(v.since('1.13.1') ? 800 : 0);
    if (v.fill) for (const { o } of list) s.send(`fill ${o.x - 16} ${o.y - 1} ${o.z - 17} ${o.x + 16} ${o.y - 1} ${o.z + 17} glass`);
    await s.settle(100);
    const rounds = Math.max(1, ...list.map((sc) => sc.occ?.parts.length || 1));
    for (let k = 0; k < rounds; k++) {
      for (const { o, occ, doc, opt } of list) {
        if (!v.oneCommand) { for (const l of stepList(doc, v, opt).lines) s.send(moved(l.command, o)); continue; }
        const part = occ.parts[k]; if (!part) continue;
        if (k) s.send(`setblock ${o.x} ${o.y - 1} ${o.z} glass`);
        s.send(v.states ? `setblock ${o.x} ${o.y} ${o.z} command_block{Command:${quote(part.text, v)}}` : `setblock ${o.x} ${o.y} ${o.z} command_block 0 replace {Command:${quote(part.text, v)}}`);
        s.send(`setblock ${o.x} ${o.y - 1} ${o.z} redstone_block`);
      }
      await s.settle(k === rounds - 1 ? 2000 : 1700);
    }
    // is every block there, and is the tower gone?
    const from = s.log.length;
    for (const sc of list) {
      sc.checks = v.brigadier ? blockChecks(sc, v, sc.o, `${sc.tag}:block`) : sc.plan.blocks.filter((b) => b.id !== 'wool' && !b.trigger && b.command).map((b) => { const spec = blockSpec(b, v); return { what: `${spec.id} at ${b.x},${b.y},${b.z}`, command: `testforblock ${sc.o.x + b.x} ${sc.o.y + b.y} ${sc.o.z + b.z} ${spec.id} ${v.chains ? spec.meta : -1} {Command:${quote(b.command, v)}}`, at: `${sc.o.x + b.x},${sc.o.y + b.y},${sc.o.z + b.z}` }; });
      for (const c of sc.checks) s.send(c.command);
      if (v.oneCommand) for (const dy of [0, 1, 2, 3]) s.send(v.brigadier ? `execute if block ${sc.o.x} ${sc.o.y + dy} ${sc.o.z} air run say ${sc.tag}:block clear ${dy}` : `testforblock ${sc.o.x} ${sc.o.y + dy} ${sc.o.z} air`);
      if (v.oneCommand) s.send(v.brigadier ? `execute positioned ${sc.o.x} ${sc.o.y} ${sc.o.z} if entity @e[distance=..16] run say ${sc.tag}:block leftovers` : `testfor @e[x=${sc.o.x},y=${sc.o.y},z=${sc.o.z},r=16]`);
    }
    await s.settle();
    const seen = s.log.slice(from);
    for (const sc of list) for (const b of sc.plan.blocks) {
      const at = `${sc.o.x + b.x} ${sc.o.y + b.y} ${sc.o.z + b.z}`;
      if (b.trigger) s.send(v.states ? setblock(b, v, { x: -sc.o.x, y: -sc.o.y, z: -sc.o.z }).replace(/~/g, '').replace('face=floor', 'face=floor,powered=true') : `setblock ${at} ${blockSpec(b, v).id} ${blockSpec(b, v).meta + 8}`);
      if (b.id === 'wool') s.send(`setblock ${at} redstone_block`);
    }
    await s.settle(700); await s.settle();
    for (const sc of list) {
      const { bad } = judge(s.log, sc.tag, v, { chat: v.oneCommand });
      for (const c of sc.checks) if (!seen.some((l) => (v.brigadier ? l.trimEnd().endsWith(`] ${sc.tag}:block ${c.n} ok`) : new RegExp(`found the block at ${c.at.replace(/,/g, ',\\s?')}\\b`, 'i').test(l)))) bad.push(`wrong or missing: ${c.what}`);
      if (v.oneCommand && v.brigadier && [0, 1, 2, 3].some((d) => !seen.some((l) => l.includes(`${sc.tag}:block clear ${d}`)))) bad.push('the tower was not cleaned up');
      if (v.oneCommand && v.brigadier && seen.some((l) => l.includes(`${sc.tag}:block leftovers`))) bad.push('entities were left behind');
      if (v.oneCommand && !v.brigadier && [0, 1, 2, 3].some((d) => !seen.some((l) => new RegExp(`found the block at ${sc.o.x},\\s?${sc.o.y + d},\\s?${sc.o.z}\\b`, 'i').test(l)))) bad.push('the tower was not cleaned up');
      if (bad.length) failed++;
      console.log(`${bad.length ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${sc.tag.padEnd(12)} ${sc.checks.length} blocks${sc.occ ? `, ${sc.occ.length} characters` : ''}${bad.slice(0, 8).map((b) => `\n       ${b}`).join('')}`);
    }
  } catch (e) { failed++; console.log(`FAIL ${id}  ${e.message}`); }
  await s.stop();
  return failed;
}
if (!ids.length) { console.log('Which versions? For example: node tools/ingame/servertest.mjs 1.7.2'); process.exit(2); }
let bad = 0;
for (let i = 0; i < ids.length; i += 3) bad += (await Promise.all(ids.slice(i, i + 3).map(run))).reduce((a, b) => a + b, 0);
process.exit(bad ? 1 : 0);

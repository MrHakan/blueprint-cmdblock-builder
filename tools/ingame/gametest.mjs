// Runs the generated one-commands inside the game's own headless test server (1.21.5 and newer).
//
//   node tools/ingame/gametest.mjs 26.4.1 [1.21.5 …]
//
// Needs the Java version that release asks for on PATH, or JAVA=/path/to/java. The test server ships
// with the game, has no network port and exits by itself.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadGame } from '../../core/index.js';
import { quote } from '../../core/snbt.js';
import { structureFile, functionFiles } from '../../core/files.js';
import { oneCommand } from '../../core/onecommand.js';
import { parseScript } from '../../core/script.js';
import { layout, setblock } from '../../core/layout.js';
import { jarFor } from './server.mjs';
import { scenarios, judge, blockChecks } from './scenarios.mjs';

const G = await loadGame();

async function writePack(dir, v, list) {
  const fn = path.join(dir, 'data/bp/function'), tag = path.join(dir, 'data/minecraft/tags/function'), test = path.join(dir, 'data/bp/test_instance');
  for (const d of [fn, tag, test]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(dir, 'pack.mcmeta'), JSON.stringify({ pack: v.packRange ? { description: 'bp', min_format: [v.pack, v.packMinor || 0], max_format: [v.pack, v.packMinor || 0] } : { description: 'bp', pack_format: v.pack } }));
  // keeps the server running while the builds do their thing
  fs.writeFileSync(path.join(test, 'wait.json'), JSON.stringify({ type: 'minecraft:function', environment: 'minecraft:default', function: 'minecraft:always_pass', structure: 'minecraft:empty', max_ticks: 1, setup_ticks: 260, required: true }));
  const start = [], press = [], check = [];
  list.forEach((sc, i) => {
    const o = (sc.origin = { x: 1000 + i * 48, y: 100, z: 1000 });
    start.push(`forceload add ${o.x - 20} ${o.z - 20} ${o.x + 20} ${o.z + 20}`);
    sc.checks = blockChecks(sc, v, o, `${sc.tag}:block`);
    // each part goes into a fresh command block in the same spot, as a player would do it
    sc.occ.parts.forEach((p, k) => {
      const t = 10 + k * 34, name = `${sc.tag}_${k}`;
      fs.writeFileSync(path.join(fn, `${name}.mcfunction`), `${k ? `setblock ${o.x} ${o.y - 1} ${o.z} stone\n` : `fill ${o.x - 20} ${o.y - 1} ${o.z - 20} ${o.x + 20} ${o.y - 1} ${o.z + 20} stone\n`}setblock ${o.x} ${o.y} ${o.z} command_block{Command:${quote(p.text, v)}}\nsetblock ${o.x} ${o.y - 1} ${o.z} redstone_block\n`);
      start.push(`schedule function bp:${name} ${t}t`);
    });
    for (const b of sc.plan.blocks) {
      if (b.trigger) press.push(setblock(b, v, { x: -o.x, y: -o.y, z: -o.z }).replace(/~/g, '').replace('face=floor', 'face=floor,powered=true'));
      if (b.id === 'wool') press.push(`setblock ${o.x + b.x} ${o.y + b.y} ${o.z + b.z} redstone_block`);
    }
    check.push(...sc.checks.map((c) => c.command));
    check.push(`execute if block ${o.x} ${o.y} ${o.z} air if block ${o.x} ${o.y + 1} ${o.z} air if block ${o.x} ${o.y + 2} ${o.z} air if block ${o.x} ${o.y + 3} ${o.z} air run say ${sc.tag}:block tower ok`);
    check.push(`execute positioned ${o.x} ${o.y} ${o.z} if entity @e[distance=..20] run say ${sc.tag}:block leftovers`);
  });
  // the same build as a structure file, placed by the game itself
  // (with its own lines, so what it says can be told apart)
  const copy = parseScript(list[0].src.replaceAll('north:', 'structure:')), first = { doc: copy, opt: list[0].opt, plan: layout(copy, v, list[0].opt) }, s = { x: 1000, y: 100, z: 1060 }, file = path.join(dir, 'data/bp/structure');
  fs.mkdirSync(file, { recursive: true });
  fs.writeFileSync(path.join(file, 'build.nbt'), await structureFile(first.doc, v, first.opt));
  start.push(`forceload add ${s.x - 20} ${s.z - 20} ${s.x + 20} ${s.z + 20}`, 'schedule function bp:place 20t');
  fs.writeFileSync(path.join(fn, 'place.mcfunction'), `place template bp:build ${s.x + first.plan.min.x} ${s.y + first.plan.min.y} ${s.z + first.plan.min.z}\n`);
  list[0].structure = blockChecks(first, v, s, 'structure:block');
  check.push(...list[0].structure.map((c) => c.command));
  // a spawn egg holds a falling command block; drop that block the way the egg would
  const egg = oneCommand(parseScript('# Setup\nsay egg:hatched'), v, { egg: 'bat_spawn_egg' }).parts[0].text, inside = egg.slice(egg.indexOf('entity_data=') + 12, -1);
  start.push('forceload add 1060 1060', 'fill 1050 99 1050 1070 99 1070 stone', `summon falling_block 1060 103 1060 ${inside}`, `execute positioned 1060 103 1065 run ${egg.replace('@p', '@a')}`);
  // and the data pack, as a pack of its own
  const pack = functionFiles(parseScript('# Setup\nsay pack:loaded\n\n# Controller\nkill @e[type=egg,name=nobody]\n[CCA] say pack:MUST-NOT-RUN\nsay pack:ticked\n[CCA] say pack:after\n'), v, { name: 'exported' });
  for (const [name, text] of Object.entries(pack.files)) { const to = path.join(dir, '../exported', name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }

  // a real press lasts a moment; put the button back so it can be checked again
  fs.writeFileSync(path.join(fn, 'start.mcfunction'), `gamerule ${v.since('1.21.11') ? 'spawn_mobs' : 'doMobSpawning'} false\n${start.join('\n')}\nschedule function bp:press 200t\nschedule function bp:check 190t\n`);
  fs.writeFileSync(path.join(fn, 'press.mcfunction'), `${press.join('\n')}\n`);
  fs.writeFileSync(path.join(fn, 'check.mcfunction'), `${check.join('\n')}\n`);
  fs.writeFileSync(path.join(tag, 'load.json'), JSON.stringify({ values: ['bp:start'] }));
}

async function run(id) {
  const v = G.timeline.get(id), list = scenarios(v);
  const work = path.resolve(process.env.BP_SERVERS || '.cache/servers', `gametest-${id}`);
  fs.rmSync(work, { recursive: true, force: true });
  await writePack(path.join(work, 'packs/bp'), v, list);
  const log = [];
  await new Promise((resolve, reject) => {
    const p = spawn(process.env.JAVA || 'java', ['-Xmx2G', '-DbundlerMainClass=net.minecraft.gametest.Main', '-jar', jarFor(id), '--packs', path.join(work, 'packs'), '--tests', 'bp:*', '--universe', path.join(work, 'world')], { cwd: work });
    let text = '';
    const take = (d) => { text += d; };
    p.stdout.on('data', take); p.stderr.on('data', take); p.on('error', reject);
    p.on('close', () => { log.push(...text.split('\n').filter((l) => l.trim())); resolve(); });
  });
  fs.writeFileSync(path.join(work, 'log.txt'), log.join('\n'));
  let failed = 0;
  const trouble = log.filter((l) => /Failed to load function|Couldn't (load|parse)|Whilst parsing|ERROR\].*bp:/.test(l));
  if (trouble.length) { failed++; console.log(`${id}  the test pack did not load:\n   ${trouble.slice(0, 5).join('\n   ')}`); }
  for (const sc of list) {
    const { bad } = judge(log, sc.tag, v);
    const seen = new Set(log.map((l) => l.match(new RegExp(`\\] ${sc.tag}:block (.*)$`))?.[1]?.trim()).filter(Boolean));
    for (const c of sc.checks) if (!seen.has(`${c.n} ok`)) bad.push(`wrong or missing: ${c.what}`);
    if (!seen.has('tower ok')) bad.push('the tower was not cleaned up');
    if (seen.has('leftovers')) bad.push('entities were left behind');
    if (bad.length) failed++;
    console.log(`${bad.length ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${sc.tag.padEnd(12)} ${sc.checks.length} blocks, ${sc.occ.parts.length} part${sc.occ.parts.length > 1 ? 's' : ''}, ${sc.occ.length} characters${bad.map((b) => `\n       ${b}`).join('')}`);
  }
  const said = (re) => log.filter((l) => re.test(l)).length;
  if (process.env.VERBOSE) console.log(log.filter((l) => /structure|template/i.test(l)).slice(0, 8).join('\n'));
  const extra = [
    ['structure', list[0].structure.every((c) => said(new RegExp(`\\] structure:block ${c.n} ok`))) && said(/\] structure:setup "quoted" 1/) === 1 && said(/\] structure:setup 7/) === 1 && said(/\] structure:loop A/) > 100],
    ['data pack', said(/\] pack:loaded/) === 1 && said(/\] pack:ticked/) > 100 && Math.abs(said(/\] pack:after/) - said(/\] pack:ticked/)) < 2 && !said(/\] pack:MUST-NOT-RUN/)],
    ['spawn egg', said(/\] egg:hatched/) === 1],
  ];
  for (const [name, fine] of extra) { if (!fine) failed++; console.log(`${fine ? ' ok ' : 'FAIL'} ${id.padEnd(8)} ${name}`); }
  return failed;
}

const ids = process.argv.slice(2);
if (!ids.length) { console.log('Which versions? For example: node tools/ingame/gametest.mjs 26.4.1'); process.exit(2); }
const results = await Promise.all(ids.map(run));
process.exit(results.some(Boolean) ? 1 : 0);

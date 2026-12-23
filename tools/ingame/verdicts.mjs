// Asks real releases whether every command in tests/corpus.txt parses, and stores the answers in
// tests/verdicts.json. Works for 1.21.5 and newer (see gametest.mjs).
//
//   node tools/ingame/verdicts.mjs 1.21.5 26.4.1
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadGame } from '../../core/index.js';
import { jarFor } from './server.mjs';

const G = await loadGame();
const here = import.meta.dirname, file = path.join(here, '../../tests/verdicts.json');
const corpus = fs.readFileSync(path.join(here, '../../tests/corpus.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));

async function ask(id) {
  const v = G.timeline.get(id), work = path.resolve(process.env.BP_SERVERS || '.cache/servers', `verdicts-${id}`);
  fs.rmSync(work, { recursive: true, force: true });
  const pack = path.join(work, 'packs/bp'), fn = path.join(pack, 'data/bp/function');
  fs.mkdirSync(fn, { recursive: true });
  fs.writeFileSync(path.join(pack, 'pack.mcmeta'), JSON.stringify({ pack: v.packRange ? { description: 'bp', min_format: [v.pack, v.packMinor || 0], max_format: [v.pack, v.packMinor || 0] } : { description: 'bp', pack_format: v.pack } }));
  corpus.forEach((c, i) => fs.writeFileSync(path.join(fn, `c${i}.mcfunction`), `${c}\n`));
  let text = '';
  await new Promise((resolve) => {
    const p = spawn(process.env.JAVA || 'java', ['-Xmx2G', '-DbundlerMainClass=net.minecraft.gametest.Main', '-jar', jarFor(id), '--packs', path.join(work, 'packs'), '--tests', 'minecraft:always_pass', '--universe', path.join(work, 'world')], { cwd: work });
    p.stdout.on('data', (d) => (text += d)); p.stderr.on('data', (d) => (text += d)); p.on('close', resolve);
  });
  fs.writeFileSync(path.join(work, 'log.txt'), text);
  if (!/Included folder pack bp/.test(text)) throw new Error(`${id}: the pack was not loaded\n${text.slice(-800)}`);
  const bad = new Map([...text.matchAll(/Failed to load function bp:c(\d+)\n?[\s\S]*?Whilst parsing command on line \d+: ([^\n]*)/g)].map((m) => [Number(m[1]), m[2]]));
  return Object.fromEntries(corpus.map((c, i) => [c, bad.has(i) ? bad.get(i) : true]));
}
const store = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
for (const [i, r] of (await Promise.all(process.argv.slice(2).map(ask))).entries()) store[process.argv[2 + i]] = r;
const order = Object.keys(store).sort((a, b) => G.timeline.indexOf(a) - G.timeline.indexOf(b));
fs.writeFileSync(file, `${JSON.stringify(Object.fromEntries(order.map((k) => [k, store[k]])), null, 1)}\n`);
for (const id of order) {
  const v = G.timeline.get(id); let agree = 0; const out = [];
  for (const [c, says] of Object.entries(store[id])) { const mine = G.commands.check(c, v); if (mine.ok === (says === true)) agree++; else out.push(`   ${says === true ? 'game accepts, we reject' : 'game rejects, we accept'}: ${c}\n        ${says === true ? mine.problems[0].message : says}`); }
  console.log(`${id}: agrees on ${agree} of ${Object.keys(store[id]).length}\n${out.join('\n')}`);
}

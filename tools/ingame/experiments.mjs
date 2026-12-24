// Some releases list blocks, items and mobs that only work with an experiment switched on when the world
// is made. This asks a real server which ones it refuses, for tools/data/experiments.json.
//
//   node tools/ingame/experiments.mjs --accept-eula 1.19.4 [more versions…]    prints one line of JSON per version
import { loadGame } from '../../core/index.js';
import { Server } from './server.mjs';

const args = process.argv.slice(2), eula = args.includes('--accept-eula'), ids = args.filter((a) => !a.startsWith('--')), G = await loadGame();
for (const id of ids) {
  if (!eula) { console.log(`skip ${id}: add --accept-eula if you agree to the Minecraft EULA`); continue; }
  const v = G.timeline.get(id), s = new Server(id, { eula, java: process.env.JAVA || 'java', flat: 'minecraft\\:flat' }), out = {}; await s.ready();
  for (const [reg, cmd] of [['item', (x) => `give @p ${x}`], ['block', (x) => `execute if block 0 0 0 ${x}`], ['entity_type', (x) => `summon ${x} 0 -900 0`]]) {
    const from = s.log.length; for (const x of G.reg.list(reg, v.index)) s.send(cmd(x)); await s.settle(300);
    out[reg] = [...new Set(s.log.slice(from).map((l) => l.match(/(?:Unknown (?:item|block type)|Can't find element|There is no|Unknown entity|The entity|not enabled|isn't enabled)[^']*'(?:minecraft:)?([a-z0-9_]+)/)?.[1]).filter(Boolean))].filter((x) => G.reg.has(reg, x, v.index)).sort();
  }
  console.log(JSON.stringify({ id, ...out })); s.proc.kill('SIGKILL');
}
process.exit(0);

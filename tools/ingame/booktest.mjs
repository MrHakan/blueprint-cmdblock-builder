// Types every command the codex shows for particles, game rules and attributes into a real server.
//
//   node tools/ingame/booktest.mjs --accept-eula 1.12.2 1.20.4 26.4.1
import { loadGame } from '../../core/index.js';
import { lookUp } from '../../core/book/index.js';
import { soundCommand } from '../../core/sounds.js';
import { Server } from './server.mjs';

const args = process.argv.slice(2), eula = args.includes('--accept-eula'), ids = args.filter((a) => !a.startsWith('--')), G = await loadGame();
const WRONG = /Unknown|Incorrect|Invalid|Expected|Malformed|<--\[HERE\]|[Uu]sage:|not a valid|Failed|Couldn't|Could not|Can't|must not be|Whilst|rror|No game rule|There is no|not found/, NOBODY = /No player was found|No entity was found|Player not found|player cannot be found|not visible for anybody/;

async function run(id) {
  const v = G.timeline.get(id); if (!eula) { console.log(`skip ${id}: add --accept-eula if you agree to the Minecraft EULA`); return 0; }
  const s = new Server(id, { eula, java: process.env.JAVA || 'java', flat: v.since('1.19') ? 'minecraft\\:flat' : 'FLAT' }), bad = [], sent = []; await s.ready(); await s.settle(300);
  for (const kind of ['particle_type', 'game_rule', 'attribute']) for (const name of G.reg.list(kind, v.index)) {
    if (/^(max_minecart_speed|minecartMaxSpeed)$/.test(name)) continue; // only there in worlds with an experiment
    const e = lookUp(kind, name, v), c = e.control, values = !c ? [undefined] : c.type === 'switch' ? [!c.value, c.value] : c.type === 'steps' ? [...c.list, c.value] : c.type === 'text' ? [] : [c.min, c.max, c.value];
    for (const x of values) { const cmd = typeof e.command === 'function' ? e.command(x) : e.command; if (!cmd) continue; sent.push([kind, cmd]); }
  }
  for (const name of G.reg.list('sound_event', v.index).filter((x, i) => i % 40 === 0)) for (const tone of [{}, { volume: 2.5 }, { pitch: 0.55 }]) sent.push(['sound_event', soundCommand(name, v, tone)]);
  // sent in portions, with a mark after each command, so that every answer finds its command
  for (let i = 0; i < sent.length; i += 40) { const from = s.log.length, part = sent.slice(i, i + 40); part.forEach(([, cmd], k) => { s.send(cmd); s.send(`say mark-${i + k}-`); }); await s.settle(); let k = 0, got = []; for (const l of s.log.slice(from)) { if (!l.includes(`mark-${i + k}-`)) { got.push(l); continue; } const [kind, cmd] = part[k], text = got.join('\n'); if ((WRONG.test(text) && !NOBODY.test(text)) || (kind === 'game_rule' && !text)) bad.push(`${cmd}\n     ${text.slice(0, 240)}`); got = []; k++; if (k === part.length) break; } if (k < part.length) bad.push(`no answer after ${part[k][1]}`); }
  const n = sent.length;
  console.log(`${bad.length ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${n} commands${bad.length ? `, ${bad.length} refused` : ' accepted'}${bad.slice(0, 6).map((b) => `\n   ${b}`).join('')}`); s.proc.kill('SIGKILL'); return bad.length;
}
let failed = 0; for (let i = 0; i < ids.length; i += 3) failed += (await Promise.all(ids.slice(i, i + 3).map((id) => run(id).catch((e) => { console.log(`FAIL ${id} ${e.stack.slice(0, 400)}`); return 1; })))).reduce((a, b) => a + b, 0);
process.exit(failed ? 1 : 0);

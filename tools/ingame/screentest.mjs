// Sends everything the Screen editor can make to a real server, then asks the server what it has.
//
//   LC_ALL=C.UTF-8 node tools/ingame/screentest.mjs --accept-eula 1.12.2 1.20.4 26.4.1
//
// The scoreboard also goes through a one-command, because that is how most boards get into a world.
import { loadGame } from '../../core/index.js';
import { loadConversion } from '../../core/convert.js';
import { KINDS, commandsFor, fit, textOf } from '../../core/screen.js';
import { parseScript } from '../../core/script.js';
import { oneCommand } from '../../core/onecommand.js';
import { quote } from '../../core/snbt.js';
import { Server } from './server.mjs';

const args = process.argv.slice(2), eula = args.includes('--accept-eula'), ids = args.filter((a) => !a.startsWith('--'));
const G = await loadGame(), T = await loadConversion();
const FANCY = [{ t: 'He said "it\'s' }, { t: ' ünï ğüşİ', color: '#12ab99', bold: true, italic: true }, { t: ' \\ {x}', underlined: true, obfuscated: true, hover: 'tip' }];
const WRONG = /Unknown|Incorrect|Invalid|Expected|Malformed|<--\[HERE\]|[Uu]sage:|not a valid|Failed|Couldn't|Could not|Can't|Whilst|rror/, NOBODY = /No player was found|No entity was found|player cannot be found|Player not found/;

async function run(id) {
  const v = G.timeline.get(id);
  if (!eula) { console.log(`skip ${id}: add --accept-eula if you agree to the Minecraft EULA`); return 0; }
  const s = new Server(id, { eula, java: process.env.JAVA || 'java', flat: v.since('1.19') ? 'minecraft\\:flat' : 'FLAT' });
  await s.ready(); const P = await s.spawnPoint(), bad = []; let sent = 0, checks = 0;
  if (v.since('1.14')) s.send(`forceload add ${P.x - 20} ${P.z - 20} ${P.x + 20} ${P.z + 20}`); await s.settle(400);
  const ask = async (cmd) => { const n = s.log.length; s.send(cmd); await s.settle(); return s.log.slice(n).filter((l) => !/settled-/.test(l)).map((l) => l.replace(/^\[[^\]]*\] \[[^\]]*\]: (System chat: )?/, '')).join('\n'); };
  const expect = async (what, cmd, re) => { checks++; const got = await ask(cmd); if (!re.test(got)) bad.push(`${what}: ${cmd}\n     ${got.slice(0, 200)}`); };
  for (const [kind, K] of Object.entries(KINDS)) {
    if (!v.since(K.since)) continue;
    const rich = K.make(); for (const k of Object.keys(K.texts)) if (Array.isArray(rich[k])) rich[k] = FANCY; if (kind === 'sidebar') Object.assign(rich, { id: 'fancy', rows: [...FANCY, { t: '\n\n' }, ...FANCY] }); if (kind === 'bossbar') rich.id = 'fancy'; if (kind === 'book') rich.pages = [FANCY, [{ t: 'two\nlines' }]]; if (kind === 'sign') Object.assign(rich, { at: `${P.x} 121 ${P.z + 2}`, color: 'red', glow: true, waxed: true, wood: 'birch' });
    const plain = K.make(); if (kind === 'sign') plain.at = `${P.x} 121 ${P.z}`; if (kind === 'item' && !v.brigadier) rich.ench = 'sharpness 5';
    for (const el of [plain, rich]) for (const cmd of commandsFor(kind, el, v, G, T).commands) { sent++; const got = await ask(cmd); if (WRONG.test(got) && !NOBODY.test(got)) bad.push(`${kind}: ${cmd.slice(0, 160)}\n     ${got.slice(0, 260)}`); }
  }
  // what does the server think it has?
  if (v.brigadier) { await expect('boss bar', 'bossbar get blueprint:boss value', /70/); await expect('sign', `data get block ${P.x} 121 ${P.z}`, /Welcome/); }
  const board = fit('sidebar', KINDS.sidebar.make(), v).el, last = v.since('1.20.3') ? `line${board.rows.length}` : v.brigadier ? board.names.at(-1)[1].t : textOf(board.rows.at(-1));
  const read = (name, o) => (v.brigadier ? [`scoreboard players get ${name} ${o}`, /has 1 \[/] : !v.since('1.8') ? [`scoreboard players list ${name}`, new RegExp(`\\(${o}\\)`)] : [`scoreboard players test ${name} ${o} 1 1`, /\bis in range|has been success/i]);
  await expect('scoreboard', ...read(last, 'board')); if (v.brigadier && !v.since('1.20.3')) await expect('row text', `team list board_${board.rows.length}`, new RegExp(board.names.at(-1)[1].t.replace(/\W/g, '.')));
  // the same board, out of a command block
  if (v.oneCommand) {
    const el = { ...KINDS.sidebar.make(), id: 'pasted' }, script = `# Setup\n${commandsFor('sidebar', el, v, G, T).commands.join('\n')}\n`, x = P.x + 8, z = P.z + 8; s.send(`fill ${x - 3} 99 ${z - 17} ${x + 3} 99 ${z + 3} glass`); await s.settle(300);
    for (const [i, part] of oneCommand(parseScript(script), v).parts.entries()) { void i; s.send(`setblock ${x} 100 ${z} air`); s.send(v.states ? `setblock ${x} 100 ${z} command_block{Command:${quote(part.text, v)}}` : `setblock ${x} 100 ${z} command_block 0 replace {Command:${quote(part.text, v)}}`); s.send(`setblock ${x} 99 ${z} redstone_block`); await s.settle(1700); s.send(`setblock ${x} 99 ${z} glass`); await s.settle(200); }
    await expect('scoreboard from a one-command', ...read(last, 'pasted'));
  }
  console.log(`${bad.length ? 'FAIL' : ' ok '} ${id.padEnd(8)} ${sent} commands accepted${bad.length ? ` except ${bad.length}` : ''}, ${checks} answers checked${bad.slice(0, 5).map((b) => `\n   ${b}`).join('')}`);
  s.proc.kill('SIGKILL'); return bad.length;
}
let failed = 0;
for (let i = 0; i < ids.length; i += 3) failed += (await Promise.all(ids.slice(i, i + 3).map((id) => run(id).catch((e) => { console.log(`FAIL ${id} ${e.stack.slice(0, 400)}`); return 1; })))).reduce((a, b) => a + b, 0);
process.exit(failed ? 1 : 0);

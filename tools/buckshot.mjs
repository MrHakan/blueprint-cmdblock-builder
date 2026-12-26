// Turns the generated files of KenzoNight's buckshotmc into the "Buckshot Roulette" example: one card per event.
//   node tools/buckshot.mjs <buckshotmc>/verification/slot-fix      writes data/examples/buckshot-roulette.json
// That folder is the newest whole build. generated/ is older: there START and the buttons beside it cover the ones below.
// The game's own commands are kept word for word, and two are added (see adrenaline below). Only what belongs to its installer changes: the 154 pages that
// place the blocks are dropped (the site places them), and an event is called by name instead of by coordinates.
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2]; if (!root) throw new Error('usage: node tools/buckshot.mjs <buckshotmc>/verification/slot-fix');
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const mods = read('modules.json'), install = read('installation.json').commands.map((c) => c.replace(/^execute if score #install br26 matches 1 run /, ''));
const ORIGIN = 'execute at @e[type=marker,tag=br26.origin,limit=1] run ';

// every event switches itself off, which tells where it stood
const at = new Map();
for (const [name, m] of Object.entries(mods)) for (const c of m.commands) { const p = c.match(/block (~\S+ ~\S+ ~\S+) \{auto:0b\}$/)?.[1]; if (p && !at.has(p) && ![...at.values()].includes(name)) { at.set(p, name); break; } }
const byName = (c) => c.replace(/execute at @e\[type=marker,tag=br26\.origin,limit=1\] run (data (?:merge|modify) block) (~\S+ ~\S+ ~\S+) /g, (m, what, p) => { if (!at.has(p)) throw new Error(`nothing stands at ${p}`); return `${what} {${at.get(p)}} `; }).replaceAll(' run execute ', ' ');

const NOTES = {
  heartbeat: 'Reads the clicks, keeps both players seated, and hands every request to its event',
  join: 'Takes a seat and remembers where the player came from', ready: 'Marks a player as ready', start: 'Starts a match once both are ready', round: 'New round: full charges, empty table',
  reload: 'Picks 2 to 8 hidden shells and shows how many are live', presentation: 'Leaves the shells on the table for four seconds', loading: 'Feeds the shells into the shotgun, one by one',
  draw: 'Deals three items to each side', assign: 'Decides who goes first', turn: 'Opens the turn', shoot: 'Checks a shot and picks its animation', shotanim: 'Plays the shot frame by frame',
  shotend: 'Counts the damage and decides who is next', item: 'Checks an item and does what it does', itemanim: 'Plays the item in the hand', itemend: 'Clears the item away', roundend: 'Counts the round, or ends the match',
  reset: 'Clears the table and goes back to the lobby', leave: 'Sends a player back where they came from', ui: 'Writes the board, the health bars and the buttons', status: 'Explains the controls to whoever asks', gunmove: 'Its first command is rewritten for every frame: it moves the shotgun',
};
const ITEMS = ['', 'beer', 'handcuffs', 'the magnifier', 'the hand saw', 'cigarettes', 'the burner phone', 'expired medicine', 'the inverter', 'adrenaline', 'the jammer', 'the remote'];
for (let i = 1; i <= 11; i++) NOTES[`spawn${i}`] = `Puts ${ITEMS[i]} on the table`;

// --- the setup, without the installer: what has to exist before the first tick
const keep = install.filter((c) => !/#install|#page|#blocked|#origins|#oy\b|br26\.system"/.test(c) && !/setblock .*command_block/.test(c) && !/\{auto:[01]b\}$/.test(c) && !/^kill @e\[tag=br26,/.test(c) && !/^scoreboard objectives /.test(c) && !/forceload/.test(c) && !/INSTALLED/.test(c) && !/system ready/.test(c));
const pick = (re) => { const out = keep.filter((c) => re.test(c)); for (const c of out) keep.splice(keep.indexOf(c), 1); return out.map((c) => c.replace(' run execute ', ' ')); };
const animations = pick(/^data modify storage br26:(animations|items) /), scene = pick(/run (summon|execute positioned)/), objectives = install.filter((c) => /^scoreboard objectives /.test(c)), forced = install.filter((c) => /forceload add/.test(c));
// what is said to things on the table has to wait until they are there
const later = pick(/@e\[[^\]]*tag=br26\.(?!origin)/);
const arena = [
  ...objectives, 'kill @e[tag=br26]',
  'execute align xyz positioned ~5.5 ~ ~-7.5 run summon marker ~ ~ ~ {Tags:["br26","br26.origin"]}',
  ...forced, `${ORIGIN}fill ~-4 ~-1 ~-5 ~4 ~-1 ~5 light_gray_concrete replace air`,
  ...keep, 'data merge block {animations} {auto:1b}',
];
const last = `${ORIGIN}tellraw @a[distance=..24] {text:"BUCKSHOT INSTALLED. Two players right click JOIN on opposite sides.",color:"green"}`;

// --- where the cards go: the round reads from left to right, the items hang below
const W = 380, H = 420, place = {
  arena: [0, 0], animations: [1, 0], scene: [2, 0],
  heartbeat: [0, 2], join: [1, 1], ready: [2, 1], start: [3, 1], status: [4, 1], leave: [5, 1], reset: [6, 1],
  round: [1, 2], reload: [2, 2], presentation: [3, 2], loading: [4, 2], draw: [5, 2], assign: [6, 2], turn: [7, 2], ui: [8, 2],
  shoot: [1, 3], shotanim: [2, 3], gunmove: [3, 3], shotend: [4, 3], roundend: [5, 3],
  item: [1, 4], itemanim: [2, 4], itemend: [3, 4],
};
for (let i = 1; i <= 11; i++) place[`spawn${i}`] = [(i - 1) % 6 + 1, i > 6 ? 6 : 5];
const nodes = [], add = (title, when, note, commands) => { const [cx, cy] = place[title]; nodes.push({ id: nodes.length + 1, type: 'event', x: cx * W, y: cy * H, data: { title, when, note, commands: commands.join('\n'), home: '26.2' } }); };
add('arena', 'once', 'buckshotmc by KenzoNight. Scores, the floor and the middle of the table. Runs once, when the blocks are placed', arena);
add('animations', 'called', 'Every frame of the shots and items, kept in storage', [...animations, 'data merge block {scene} {auto:1b}']);
add('scene', 'called', 'The table, the shotgun, the room and the buttons. Table and shotgun by xXgidroXx, https://block-display.com/bd/31623, BDL BY-NC', [...scene, ...later, last]);
for (const [name, m] of Object.entries(mods)) {
  let list = m.commands.map(byName);
  // the site puts "switch yourself off" in front of an event that never does so itself; these already do
  if (name === 'heartbeat') list = list.filter((c) => !/\{auto:0b\}$/.test(c));
  // Added: the choices after adrenaline stand 3.1 to 3.5 blocks from the seats, and a hand reaches 3. They come to whoever's turn it is.
  if (name === 'itemend') { const i = list.findLastIndex((c) => /summon .*"br26\.steal"/.test(c)); if (i < 0) throw new Error('no choices after adrenaline'); list.splice(i + 1, 0, ...[[1, '~-0.5'], [2, '~0.95']].map(([p, z]) => `execute if score #useditem br26 matches 9 if score #turn br26 matches ${p} as @e[tag=br26.steal] at @s run tp @s ~ ~ ${z}`)); }
  add(name, name === 'heartbeat' ? 'tick' : 'called', NOTES[name], list);
}
const file = new URL('../data/examples/buckshot-roulette.json', import.meta.url);
fs.writeFileSync(file, JSON.stringify({ version: 2, credit: 'Commands by KenzoNight (github.com/KenzoNight/buckshotmc), used with permission. Table and shotgun by xXgidroXx, "Buckshot Roulette Table" (block-display.com/bd/31623), BDL BY-NC. After Buckshot Roulette by Mike Klubnika.', nodes, links: [] }));
console.log(nodes.length, 'cards,', nodes.reduce((n, x) => n + x.data.commands.split('\n').length, 0), 'commands,', fs.statSync(file).size, 'bytes; left over in the arena:', keep.length);
console.log(keep.join('\n').slice(0, 1800));

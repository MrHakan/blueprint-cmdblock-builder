// The one-command: a stack of falling blocks and command block minecarts that lands on the block you
// paste into, builds everything, then removes itself.
import { layout, setblock } from './layout.js';
import { quote } from './snbt.js';

export const LIMIT = 32500;                       // what the command block screen accepts
const CART = { x: 0, y: 2, z: 0 };                // where the minecarts run, seen from the pasted block

/**
 * @returns {{ parts: {text,commands}[], layout, problems: string[], notes: string[], length, blocks }}
 */
export function oneCommand(doc, v, opt = {}) {
  const plan = layout(doc, v, opt);
  const out = { parts: [], layout: plan, problems: [], notes: [...plan.notes], length: 0 };
  if (!v.oneCommand) {
    out.problems.push(v.setblock ? `${v.id} cannot run a one-command: it has no /fill, and /kill only works on players, so nothing could clean up afterwards. Use the steps or the schematic.` : `${v.id} cannot place blocks by command: /setblock arrived in 1.7.2. Use the steps or the schematic.`);
    return out;
  }
  const steps = buildSteps(doc, plan, v, opt);
  if (!steps.length) return out;

  // Fill each part as far as it goes. Everything that starts running is at the end of the list, so
  // nothing fires before the last part is in the world.
  const groups = [[]], perPart = opt.perPart || v.perPart;
  for (const s of steps) {
    const g = groups.at(-1);
    if (g.length && (g.length >= perPart || wrap([...g, s], v, opt).length > (opt.limit || LIMIT))) groups.push([s]); else g.push(s);
  }
  for (const g of groups) {
    const text = wrap(g, v, opt);
    if (text.length > (opt.limit || LIMIT)) out.problems.push(`A single command is too long for a command block: ${g[0].slice(0, 60)}…`);
    out.parts.push({ text, commands: g });
  }
  if (groups.length > 1) out.notes.push(`Too long for one command block, so it is split into ${groups.length}. Put a new command block in the same spot for each part, in order.`);
  out.length = Math.max(...out.parts.map((p) => p.text.length));
  return out;
}

/** The commands the minecarts run, in order. */
export function buildSteps(doc, plan, v, opt = {}) {
  const isHead = (b) => b.command && !b.helper && b.id !== 'chain_command_block';
  const body = [], live = [];
  if (opt.quiet) live.push(`gamerule ${v.since('1.21.11') ? 'command_block_output' : 'commandBlockOutput'} false`);
  doc.sections.forEach((s, i) => {
    if (s.kind === 'chat') { live.push(...s.items.map((x) => x.command)); return; }
    const blocks = plan.blocks.filter((b) => b.section === i);
    const rank = (b) => (b.id === 'sign' || b.trigger ? 3 : isHead(b) && v.chains ? 2 : 1);
    for (const b of blocks.filter((x) => rank(x) === 1)) body.push(setblock(b, v, CART));
    for (const b of blocks.filter((x) => rank(x) > 1).sort((a, b) => rank(a) - rank(b))) live.push(setblock(b, v, CART));
  });
  for (const start of plan.start) live.push(start(CART));
  if (opt.credit) live.push(credit(v));
  return [...body, ...live];
}

function credit(v) {
  const s = v.text === 'snbt', url = 'https://patreon.com/GalSergey';
  return s
    ? `tellraw @p ["",{text:"Made with Command Block Assembler. ",color:"green"},{text:"Support GalSergey",color:"gold",click_event:{action:"open_url",url:"${url}"}}]`
    : `tellraw @p {"text":"Made with Command Block Assembler. ","color":"green","extra":[{"text":"Support GalSergey","color":"gold","clickEvent":{"action":"open_url","value":"${url}"}}]}`;
}

/** The steps every part ends with: clear the tower, then the minecarts. */
function cleanup(v) {
  if (v.chains) {
    const fill = 'fill ~ ~ ~ ~ ~-3 ~ air';
    return [
      v.states ? `setblock ~ ~1 ~ command_block{auto:1,Command:${quote(fill, v)}}` : `setblock ~ ~1 ~ command_block 0 replace {auto:1,Command:${quote(fill, v)}}`,
      v.brigadier ? `kill @e[type=${v.commandCart},distance=..1]` : `kill @e[type=${v.commandCart},r=1]`,
    ];
  }
  return [`setblock ~ ~1 ~ command_block 0 replace {Command:${quote('fill ~ ~1 ~ ~ ~-3 ~ air', v)}}`, 'setblock ~ ~2 ~ redstone_block', `kill @e[type=${v.commandCart},r=2]`];
}

const RAIL = 'activator_rail', POWER = 'redstone_block';
/** The block a falling block carries. 26.3 also takes a plain id, which is shorter. */
const carried = (block, v) => ({ id: `BlockState:${block}`, Name: `BlockState:{Name:${block}}`, Block: `Block:${block}` })[v.blockState];
const falling = (block, v) => `${carried(block, v)},Time:1`;

export function wrap(commands, v, opt = {}) {
  const all = [...commands, ...cleanup(v)], fb = v.fallingBlock;
  const cart = (c) => `id:${v.commandCart},Command:${quote(c, v)}`;
  let text;
  if (v.stack === 'passengers') {
    const list = all.map((c) => `{${cart(c)}}`).join(',');
    // Riders sat only 0.7 blocks up before 1.20.2, so the rail would land inside the redstone block. A
    // falling block between them lifts it. That one is almost out of time: it vanishes in mid-air a
    // moment later, and the rail drops onto the redstone that has landed by then. (A dying armor stand
    // is the usual spacer, but it steps aside onto any solid block nearby and takes the build with it.)
    text = v.since('1.20.2')
      ? `summon ${fb} ~ ~1 ~ {${falling(POWER, v)},Passengers:[{id:${fb},${falling(RAIL, v)}},${list}]}`
      : `summon ${fb} ~ ~2 ~ {${falling(POWER, v)},Passengers:[{id:${fb},Time:598,DropItem:0,Passengers:[{id:${fb},${falling(RAIL, v)},Passengers:[${list}]}]}]}`;
  } else {
    // Riding is written from the top of the stack down, so the first command sits deepest. In the tick
    // the rail lands, the lowest minecart is busy getting off it while the rest already run, so that
    // place goes to one without a command. The armor stand is a spacer that is gone after a second; here
    // it falls straight down.
    let stack = `{id:${v.commandCart},Riding:{id:${fb},${falling(RAIL, v)},Riding:{id:ArmorStand,Health:0f,Riding:{id:${fb},${falling(POWER, v)}}}}}`;
    for (const c of all.slice(0, -1)) stack = `{${cart(c)},Riding:${stack}}`;
    text = `summon ${v.commandCart} ~ ~1 ~ {Command:${quote(all.at(-1), v)},Riding:${stack}}`;
  }
  return opt.egg && v.chains ? spawnEgg(text, v, opt.egg) : text;
}

/** The same command inside a spawn egg: it drops a command block that runs as soon as it lands. */
function spawnEgg(command, v, egg) {
  const data = `{id:"${v.since('1.11') ? 'minecraft:' : ''}${v.fallingBlock}",${carried('command_block', v)},Time:1,DropItem:0,TileEntityData:{Command:${quote(command, v)},auto:1}}`;
  if (v.items === 'components') return `give @p ${egg}[entity_data=${data}]`;
  return v.states ? `give @p ${egg}{EntityTag:${data}}` : `give @p spawn_egg 1 0 {EntityTag:${data}}`;
}

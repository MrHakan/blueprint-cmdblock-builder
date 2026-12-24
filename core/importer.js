// Reads a one-command back into a script. Works on what this tool makes for any version, on spawn eggs,
// and on most one-commands made by similar generators.
import { Reader, parseValue, field } from './snbt.js';
import { split } from './convert.js';
import { OPPOSITE } from './layout.js';
import { WOOL as COLOURS } from './script.js';

/** The optional thank-you line, as this site writes it and as the first assembler did. */
const THANKS = /^tellraw .*(patreon\.com\/GalSergey|Made with Blueprint\. .*github\.com\/MrHakan)/;

const FACE = ['down', 'up', 'north', 'south', 'west', 'east'];
const STEP = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const LETTER = { command_block: 'I', chain_command_block: 'C', repeating_command_block: 'R' };
const key = (p) => p.join();
const add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k);

/** Parse the first {…} in some text, trying the strictest reading first. */
function tree(text, from = 0) {
  const at = text.indexOf('{', from);
  if (at < 0) return null;
  for (const mode of ['extended', 'legacy']) for (const quoteOnly of [false, true]) {
    try { const n = parseValue(new Reader(text, at), mode, { single: true, quoteOnly }); if (n.k === 'compound') return n; } catch { /* next reading */ }
  }
  return null;
}

function commandsOf(n, out = []) {
  if (!n || n.k !== 'compound') return out;
  const riding = field(n, 'Riding');
  if (riding) commandsOf(riding, out);                 // the bottom of a Riding stack runs first
  if (field(n, 'Command')) out.push(field(n, 'Command').v);
  const passengers = field(n, 'Passengers');
  if (passengers?.k === 'list') passengers.items.forEach((p) => commandsOf(p, out));
  return out;
}

/** Commands copied from several lines. Data may run on over the next line, so a line ends where its brackets do. */
function chunks(text, known) {
  const out = []; let cur = '', depth = 0, q = '';
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim(), fresh = line.replace(/^\//, ''), word = fresh.match(/^([a-z?][\w-]*)( |$)/i)?.[1];
    if (!depth && !q && (!line || line.startsWith('#'))) continue;
    if (cur && ((!depth && !q) || (word && known(word)))) { out.push(cur); cur = ''; depth = 0; q = ''; }
    cur += cur ? `\n${raw}` : fresh;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = ''; } else if (depth && (c === '"' || c === "'")) q = c;
      else if ('[{'.includes(c)) depth++; else if (']}'.includes(c)) depth = Math.max(0, depth - 1);
    }
  }
  if (cur) out.push(cur);
  return out;
}
/** What one pasted command stands for: the commands a one-command carries, or just itself. */
function unpack(command) {
  let src = command;
  // a spawn egg or a falling command block holds the real command one level further in
  for (let i = 0; i < 4; i++) {
    const n = tree(src), hidden = n && find(n, 'TileEntityData');
    if (!hidden || !field(hidden, 'Command')) break;
    src = String(field(hidden, 'Command').v).trim().replace(/^\//, '');
  }
  const inside = /^(summon|give)\b|^\{/.test(src) ? commandsOf(tree(src)).filter((c) => c && !c.startsWith('#')) : [];
  return inside.length ? inside : [src];
}

/** @param known(name) tells whether any version has a command of that name */
export function importOneCommand(text, known = (name) => /^[a-z]+$/.test(name)) {
  const list = chunks(text, known);
  if (!list.length) throw new Error('There are no commands in this text. Paste a /summon one-command, a spawn egg command, or a list of /setblock commands.');
  const commands = list.flatMap((c) => {
    const word = c.split(/\s/)[0];
    if (!c.startsWith('{') && !known(word)) throw new Error(`“${c.length > 40 ? `${c.slice(0, 40)}…` : c}” is not a Minecraft command, so nothing was imported. Paste a /summon one-command, a spawn egg command, or a list of /setblock commands.`);
    return unpack(c);
  });
  const script = rebuild(commands);
  if (!script.trim()) throw new Error('These commands only clean up after a build, so there is nothing to import.');
  return script;
}
function find(n, name) {
  if (n?.k === 'compound') { const hit = field(n, name); if (hit) return hit; for (const [, x] of n.entries) { const f = find(x, name); if (f) return f; } }
  if (n?.k === 'list') for (const x of n.items) { const f = find(x, name); if (f) return f; }
  return null;
}

function rebuild(commands) {
  const blocks = new Map(), extras = [], loose = [], powered = [];
  let order = 0, clock = false;
  for (const c of commands) {
    const t = split(c);
    if (t[0] === 'gamerule' && /^(commandBlockOutput|command_block_output)$/.test(t[1]) || THANKS.test(c)) continue;
    if (/^kill @e\[type=(command_?block_?minecart|commandblock_minecart|MinecartCommandBlock)/i.test(c) || /^execute .*run kill @e\[type=(minecraft:)?command_block_minecart/.test(c)) continue;
    if (t[0] === 'fill' && /redstone_block$/.test(c)) { clock = true; continue; }
    if (t[0] !== 'setblock') { loose.push({ order: order++, command: c }); continue; }
    const pos = t.slice(1, 4).map((x) => Number(x.replace('~', '') || 0));
    const m = (t[4] || '').match(/^(?:minecraft:)?([a-z_]+)(\[[^\]]*\])?(\{.*\})?$/s);
    if (!m) { loose.push({ order: order++, command: c }); continue; }
    const [, id, states = '', nbt] = m, meta = /^\d+$/.test(t[5]) ? Number(t[5]) : 0;
    const data = tree(nbt || t.slice(6).join(' '));
    const facing = states.match(/facing=([a-z]+)/)?.[1] || (states || nbt ? 'north' : FACE[meta & 7] || 'north');
    if (LETTER[id]) {
      const command = field(data, 'Command')?.v ?? '';
      if (/^fill ~ ~1? ?~ ~ ~-3 ~ air$/.test(command) || command === 'fill ~ ~ ~ ~ ~-3 ~ air') continue; // clears the tower
      const auto = field(data, 'auto');
      blocks.set(key(pos), { order: order++, pos, id, facing, conditional: /conditional=true/.test(states) || (!states && meta >= 8), auto: !!(auto && auto.v), command: String(command) });
    } else if (/_?sign$/.test(id)) extras.push({ kind: 'sign', pos, id, facing, wall: /wall/.test(id), lines: signLines(data) });
    else if (/button$|^lever$/.test(id)) extras.push({ kind: 'trigger', pos, id });
    else if (/wool$/.test(id)) extras.push({ kind: 'wool', pos, colour: id === 'wool' ? COLOURS[meta] : id.replace('_wool', '') });
    else if (id === 'redstone_block') powered.push(pos);
    else if (id !== 'air') loose.push({ order: order++, command: c });
  }
  if (clock) return fromClock(blocks, extras, loose);
  if ([...blocks.values()].some((b) => CLEAR.test(b.command)) && [...blocks.values()].every((b) => b.id === 'command_block')) return fromLadder(blocks, extras, loose, powered);

  // wool pads: a buried block that sets wool above itself
  for (const [k, b] of blocks) {
    const w = b.command.match(/^setblock ~ ~1 ~ (?:minecraft:)?(?:([a-z_]+)_wool|wool (\d+))$/);
    if (!w) continue;
    const above = add(b.pos, [0, 1, 0]), colour = w[1] || extras.find((e) => e.kind === 'wool' && key(e.pos) === key(above))?.colour || 'white';
    blocks.delete(k);
    for (const d of Object.values(STEP)) { const n = blocks.get(key(add(above, d))); if (n && n.pos[1] === above[1]) { n.wool = colour; n.pad = above; } }
  }
  // follow the arrows
  const fed = new Set([...blocks.values()].map((b) => key(add(b.pos, STEP[b.facing]))).filter((k) => blocks.get(k)?.id === 'chain_command_block'));
  const items = [...loose], used = new Set();
  for (const head of blocks.values()) {
    if (head.id === 'chain_command_block' && fed.has(key(head.pos))) continue;
    const chain = [];
    for (let b = head; b && !used.has(b); b = blocks.get(key(add(b.pos, STEP[b.facing])))) { if (b !== head && b.id !== 'chain_command_block') break; used.add(b); chain.push(b); }
    const front = extras.find((e) => e.kind === 'sign' && e.wall && key(e.pos) === key(add(head.pad || head.pos, STEP[OPPOSITE[head.facing]])));
    items.push({ order: head.order, chain, front });
  }
  for (const b of blocks.values()) if (!used.has(b)) items.push({ order: b.order, chain: [b] });
  return write(items.sort((a, b) => a.order - b.order), extras);
}

const DEFAULTS = { controller: 'RUA', setup: 'IUA', manual: 'IUN' };
function write(items, extras) {
  const out = []; let chat = true;
  const lane = (c) => c?.chain?.[0].pos;
  let last = null;
  for (const it of items) {
    if (!it.chain) { if (!chat) out.push('', '# In chat'); chat = true; out.push(it.command); continue; }
    const [head] = it.chain;
    const kind = head.id === 'repeating_command_block' ? 'controller' : head.auto ? 'setup' : 'manual';
    const apart = last ? Math.max(Math.abs(lane(it)[0] - last[0]), Math.abs(lane(it)[2] - last[2])) - 1 : 0;
    for (let i = 0; i < Math.max(out.length ? 1 : 0, Math.min(apart, 8)); i++) out.push('');
    last = lane(it);
    out.push({ controller: '# Controller', setup: '# Setup', manual: '# Manual' }[kind]);
    chat = false;
    if (it.front) out.push(`[${it.front.id.replace('_wall', '').replace('oak_sign', 'sign').replace('wall_sign', 'sign')}] ${it.front.lines.join(' | ')}`);
    it.chain.forEach((b, i) => {
      const top = extras.find((e) => e.kind !== 'wool' && !e.wall && key(e.pos) === key(add(b.pos, [0, 1, 0])));
      if (top?.kind === 'sign') out.push(`[${top.id.replace('oak_sign', 'sign').replace('standing_sign', 'sign')}] ${top.lines.join(' | ')}`);
      const trigger = top?.kind === 'trigger' ? `[${top.id === 'stone_button' ? 'button' : top.id}]` : '';
      const wool = b.wool ? `[${b.wool === 'white' ? 'wool' : `${b.wool}_wool`}]` : '';
      const mine = `${LETTER[b.id]}${b.conditional ? 'C' : 'U'}${b.auto ? 'A' : 'N'}`;
      const normal = i ? (trigger || wool ? 'CUN' : 'CUA') : trigger || wool ? `${DEFAULTS[kind].slice(0, 2)}N` : DEFAULTS[kind];
      out.push(`${mine === normal ? '' : `[${mine}]`}${trigger}${wool}${mine !== normal || trigger || wool ? ' ' : ''}${b.command}`);
    });
  }
  return `${out.join('\n').replace(/^\n+/, '')}\n`;
}

/** 1.8 builds: rows under a redstone line. The helpers at the ends say what kind of row it was. */
function fromClock(blocks, extras, loose) {
  const rows = new Map(), alongZ = new Set([...blocks.values()].map((b) => b.pos[0])).size <= new Set([...blocks.values()].map((b) => b.pos[2])).size;
  for (const b of blocks.values()) { const lane = alongZ ? b.pos[0] : b.pos[2]; if (!rows.has(lane)) rows.set(lane, []); rows.get(lane).push(b); }
  const items = [...loose];
  const pads = new Map();
  for (const row of rows.values()) for (const b of [...row]) { const w = b.command.match(/^setblock ~ ~1 ~ wool (\d+)$/); if (w && b.pos[1] < Math.max(...row.map((x) => x.pos[1]))) { pads.set(row, COLOURS[w[1]]); row.splice(row.indexOf(b), 1); } }
  for (const row of rows.values()) {
    row.sort((a, b) => (alongZ ? a.pos[2] - b.pos[2] : a.pos[0] - b.pos[0]));
    const on = (b) => /^fill .* redstone_block$/.test(b.command), off = (b) => /^fill .* air$/.test(b.command);
    const loop = off(row[0]) && on(row.at(-1)), starter = !loop && row.find(on);
    const real = row.filter((b) => !on(b) && !off(b));
    if (!real.length) continue;
    const chain = real.map((b, i) => ({ ...b, id: i ? 'chain_command_block' : loop ? 'repeating_command_block' : 'command_block', auto: i > 0 || !starter, conditional: false, facing: alongZ ? 'south' : 'east' }));
    if (pads.has(row)) { chain[0].wool = pads.get(row); chain[0].auto = false; }
    const trigger = starter && extras.find((e) => e.kind === 'trigger' && key(e.pos) === key(add(starter.pos, [0, 1, 0])));
    if (trigger) extras.push({ ...trigger, pos: add(chain[0].pos, [0, 1, 0]) });
    items.push({ order: Math.min(...row.map((b) => b.order)), chain, front: starter && extras.find((e) => e.kind === 'sign' && e.wall && Math.abs(e.pos[0] - starter.pos[0]) + Math.abs(e.pos[2] - starter.pos[2]) === 1) });
  }
  return write(items.sort((a, b) => a.order - b.order), extras);
}

/** 1.7 builds: every block has two helpers over it, one takes its power away and one hands it to the next. */
const CLEAR = /^setblock (~-?\d*) ~ (~-?\d*) air$/, HAND = /^setblock (~-?\d*) (~1?) (~-?\d*) redstone_block$/;
function fromLadder(blocks, extras, loose, powered) {
  const n = (s) => Number(s.replace('~', '') || 0), up = [0, 1, 0], all = [...blocks.values()];
  const over = (b) => key(add(b.pos, up)), clears = all.filter((b) => CLEAR.test(b.command));
  const cleared = new Set(clears.map((b) => { const [, x, z] = b.command.match(CLEAR); return key(add(b.pos, [n(x), 0, n(z)])); }));
  const real = new Map(all.filter((b) => cleared.has(over(b))).map((b) => [over(b), b])), next = new Map(), started = new Map();
  const helpers = new Set(clears);
  for (const b of all) {
    const m = !real.has(over(b)) && b.command.match(HAND); if (!m) continue;
    const to = real.get(key(add(b.pos, [n(m[1]), n(m[2]), n(m[3])]))); if (!to) continue;
    helpers.add(b);
    const from = m[2] === '~' && Object.values(STEP).filter((d) => !d[1]).map((d) => real.get(key(add(b.pos, d)))).find((x) => x && clears.some((c) => key(c.pos) === key(add(b.pos, add(x.pos, b.pos, -1).map((k, i) => (i === 1 ? 0 : 2 * k))))));
    if (from) next.set(from, to); else started.set(to, b);
  }
  const heads = [...new Set([...powered.map((p) => real.get(key(p))), ...started.keys()])].filter(Boolean), used = new Set(), items = [...loose];
  const follow = (head) => {
    const chain = []; let b = head;
    for (; b && !used.has(b); b = next.get(b)) { used.add(b); chain.push(b); }
    const loop = b === head, by = started.get(head);
    const built = chain.map((x, i) => ({ ...x, id: i ? 'chain_command_block' : loop ? 'repeating_command_block' : 'command_block', auto: i > 0 || !by, conditional: false }));
    const trigger = by && extras.find((e) => e.kind === 'trigger' && key(e.pos) === key(add(by.pos, up)));
    if (trigger) extras.push({ ...trigger, pos: add(built[0].pos, up) });
    items.push({ order: Math.min(...chain.map((x) => x.order)), chain: built, front: by && extras.find((e) => e.kind === 'sign' && Math.abs(e.pos[0] - by.pos[0]) + Math.abs(e.pos[2] - by.pos[2]) === 1) });
  };
  heads.forEach(follow);
  for (const b of real.values()) if (!used.has(b)) follow(b);
  for (const b of all) if (!helpers.has(b) && !used.has(b)) items.push({ order: b.order, chain: [b] });
  return write(items.sort((a, b) => a.order - b.order), extras);
}

function signLines(data) {
  const face = field(data, 'front_text'), list = face ? field(face, 'messages')?.items : [1, 2, 3, 4].map((i) => field(data, `Text${i}`));
  const lines = (list || []).map((n) => {
    if (!n) return '';
    if (n.k !== 'string') return field(n, 'text')?.v ?? '';
    try { const j = JSON.parse(n.v); return typeof j === 'string' ? j : j.text ?? ''; } catch { return n.v; }
  });
  while (lines.length && !lines.at(-1)) lines.pop();
  return lines;
}

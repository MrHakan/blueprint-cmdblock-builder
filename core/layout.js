// Places a script in the world. Coordinates are relative to the command block the player pastes into:
// x east, y up, z south. The build starts one block to the left of it, seen along the build direction.
import { quote, stringify, parseValue, Reader } from './snbt.js';
import { WOOL, replaceRefs, stopsItself } from './script.js';

const DIR = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
const LEFT = { north: 'west', west: 'south', south: 'east', east: 'north' };
export const OPPOSITE = { north: 'south', south: 'north', west: 'east', east: 'west', up: 'down', down: 'up' };
export const FACINGS = Object.keys(DIR);
const NAME = { I: 'command_block', C: 'chain_command_block', R: 'repeating_command_block' };

/**
 * @returns {{ blocks: Block[], chat: {command,line}[], start: Block[]|commands, notes: string[], size }}
 * A block is {x,y,z, id, facing?, conditional?, auto?, command?, line?, section?, helper?, lines?, wool?, …}
 */
export function layout(doc, v, { facing = 'north', wrap = 0 } = {}) {
  const f = DIR[facing], side = DIR[LEFT[facing]];
  const at = (lane, i, y = 0) => ({ x: side[0] * lane + f[0] * i, y, z: side[1] * lane + f[1] * i });
  const out = { blocks: [], chat: [], start: [], notes: [], facing, method: v.method };
  const back = OPPOSITE[facing];
  let lane = 1;

  doc.sections.forEach((s, index) => {
    if (s.kind === 'chat') { for (const i of s.items) out.chat.push({ command: i.command, line: i.line }); return; }
    if (!s.items.length) return;
    lane += out.blocks.length ? s.gap : 0;
    const ctx = { out, s, index, v, at, lane, facing, back, f, side, wrap };
    lane += (v.method === 'chain' ? chain : v.method === 'fill-clock' ? fillClock : v.method === 'relay' ? relay : plain)(ctx);
  });
  if (v.method === 'relay' && doc.sections.some((s) => s.kind === 'controller' && s.items.length > 1)) out.notes.push('1.7 has no /fill, so a controller runs its commands one per tick, in turn.');
  if (v.method === 'manual' && out.blocks.length) out.notes.push('Before 1.7.2 nothing can place blocks by command. Power these blocks with redstone, left to right.');

  const named = new Map(); for (const b of out.blocks) { const t = b.head && doc.sections[b.section].title; if (t && !named.has(t)) named.set(t, b); }
  if (named.size) for (const b of out.blocks) if (b.command) b.command = replaceRefs(b.command, (name) => (named.has(name) ? rel(b, named.get(name)) : null));

  const xs = out.blocks.map((b) => b.x), ys = out.blocks.map((b) => b.y), zs = out.blocks.map((b) => b.z);
  const span = (a) => (a.length ? [Math.min(...a), Math.max(...a)] : [0, 0]);
  out.min = { x: span(xs)[0], y: span(ys)[0], z: span(zs)[0] };
  out.max = { x: span(xs)[1], y: span(ys)[1], z: span(zs)[1] };
  out.size = { x: out.max.x - out.min.x + 1, y: out.max.y - out.min.y + 1, z: out.max.z - out.min.z + 1 };
  if (!out.blocks.length) out.size = { x: 0, y: 0, z: 0 };
  return out;
}

// ------------------------------------------------------------------------------------- 1.9+: chains
/** Lengths of the straight runs of a chain folded every `wrap` blocks. A conditional block looks at the
 *  block behind it, so neither side of a corner may be conditional; the run grows until that holds. */
export function foldRuns(items, wrap) {
  if (!wrap || wrap < 2 || items.length <= wrap) return [items.length];
  const runs = [];
  let from = 0;
  while (from < items.length) {
    let end = Math.min(from + wrap, items.length);
    while (end < items.length && (items[end - 1].conditional || items[end].conditional)) end++;
    runs.push(end - from);
    from = end;
  }
  return runs;
}

function chain({ out, s, index, v, at, lane, facing, back, wrap }) {
  const wool = s.items[0].wool ? 1 : 0;
  let items = s.items;
  if (s.kind === 'event' && !stopsItself(s)) {          // one round per call: the first thing it does is switch itself off
    const [first, ...rest] = items, off = { type: 'R', conditional: false, auto: false, command: `${v.brigadier ? 'data merge block' : 'blockdata'} ~ ~ ~ {auto:0b}`, line: s.line, helper: true };
    items = [off, first.explicit ? first : { ...first, type: 'C', auto: true }, ...rest];
  }
  const runs = foldRuns(items, wrap);
  const path = [];
  runs.forEach((n, r) => {
    const longest = r === 0 ? 0 : path.at(-1).i;
    for (let k = 0; k < n; k++) path.push({ lane: lane + r, i: r === 0 ? k + wool : r % 2 ? longest - k : longest + k, back: r % 2 === 1 });
  });
  items.forEach((item, k) => {
    const p = path[k], next = path[k + 1];
    const turn = next && next.lane !== p.lane;
    const pos = at(p.lane, p.i);
    out.blocks.push({ ...pos, id: NAME[item.type], facing: turn ? LEFT[facing] : p.back ? back : facing, conditional: item.conditional, auto: item.auto, command: item.command, line: item.line, section: index, kind: s.kind, ...(k ? {} : { head: true }), ...(item.helper ? { helper: true } : {}) });
    if (item.trigger) out.blocks.push({ ...pos, y: 1, id: item.trigger.id, trigger: true, facing: back, line: item.line, section: index });
  });
  woolPad({ out, s, index, v, at, lane });
  signs({ out, s, index, v, at, lane, facing, back, spot: (k) => path[k] });
  return Math.max(...path.map((p) => p.lane)) - lane + 1;
}

function woolPad({ out, s, index, v, at, lane }) {
  const w = s.items[0].wool;
  if (!w) return;
  const colour = w.id === 'wool' ? 'white' : w.id.replace(/_wool$/, '');
  out.blocks.push({ ...at(lane, 0), id: 'wool', colour, line: s.items[0].line, section: index });
  out.blocks.push({ ...at(lane, 0, -1), id: 'command_block', facing: 'north', conditional: false, auto: false, command: `setblock ~ ~1 ~ ${woolBlock(colour, v)}`, helper: true, line: s.items[0].line, section: index });
}
const woolBlock = (colour, v) => (v.states ? `${colour}_wool` : `wool ${WOOL.indexOf(colour)}`);

function signs({ out, s, index, at, lane, facing, back, spot }) {
  const front = s.signs.filter((g) => g.before === 0);
  front.slice(0, 1).forEach((g) => out.blocks.push({ ...at(lane, -1), id: 'sign', wood: g.id === 'sign' ? 'oak' : g.id.replace(/_sign$/, ''), wall: true, facing: back, text: g.text, line: g.line, section: index }));
  // any other sign stands on top of the block it was written above
  for (const g of [...front.slice(1), ...s.signs.filter((x) => x.before > 0)]) {
    const k = Math.min(g.before + (front.includes(g) ? front.indexOf(g) : 0), s.items.length - 1), p = spot(k);
    out.blocks.push({ ...at(p.lane, p.i, 1), id: 'sign', wood: g.id === 'sign' ? 'oak' : g.id.replace(/_sign$/, ''), wall: false, facing, text: g.text, line: g.line, section: index });
  }
}

// ------------------------------------------------------------------------------------- 1.8: fill clock
// A row of impulse blocks under a row of redstone. The first block of a loop clears the redstone, the last
// puts it back, so every block fires again next tick. /fill updates blocks in ascending order, which
// is why commands always run toward +x or +z here, whichever way the build faces.
function fillClock({ out, s, index, v, at, lane, facing, f, back }) {
  const wool = s.items[0].wool ? 1 : 0, button = s.items[0].trigger;
  const loop = s.kind === 'controller', manual = s.kind === 'manual' || button || wool;
  const n = s.items.length, up = f[0] + f[1] > 0;
  const row = [];
  const span = (first, last, block) => { // fill relative to whichever block runs it
    return (from) => { const a = at(lane, first, 1), b = at(lane, last, 1); return `fill ${rel(from, a)} ${rel(from, b)} ${block}`; };
  };
  if (loop) row.push({ helper: true, fill: 'air' });
  s.items.forEach((item) => row.push({ item }));
  if (loop) row.push({ helper: true, fill: 'redstone_block' });
  if (manual && !loop) row.push({ helper: true, fill: 'air' });
  const lead = manual ? 1 + wool : 0, len = row.length;
  const slot = (k) => lead + (up ? k : len - 1 - k);
  row.forEach((b, k) => {
    const pos = at(lane, slot(k));
    out.blocks.push({ ...pos, id: 'command_block', facing, conditional: false, auto: false, command: b.item ? b.item.command : span(lead, lead + len - 1, b.fill)(pos), line: b.item ? b.item.line : s.line, helper: b.helper, section: index, kind: s.kind });
  });
  const on = { ...at(lane, wool) };
  if (manual) {
    out.blocks.push({ ...on, id: 'command_block', facing, conditional: false, auto: false, command: span(lead, lead + len - 1, 'redstone_block')(on), helper: true, line: s.items[0].line, section: index, kind: s.kind });
    if (button) out.blocks.push({ ...on, y: 1, id: button.id, trigger: true, facing: back, line: s.items[0].line, section: index });
    woolPad({ out, s, index, v, at, lane });
  } else if (s.items[0].auto) out.start.push((from) => span(lead, lead + len - 1, 'redstone_block')(from));
  signs({ out, s, index, at, lane, facing, back, spot: () => ({ lane, i: 0 }) });
  return 1;
}

// ------------------------------------------------------------------------------------- 1.7: relay
// Without /fill a redstone block hops along the row instead. Each stop powers the command, a block that
// removes the redstone, and a block that places the next one.
function relay({ out, s, index, at, lane, facing, back }) {
  const button = s.items[0].trigger, manual = s.kind === 'manual' || button, loop = s.kind === 'controller';
  const mid = lane + 1, lead = manual ? 1 : 0, last = s.items.length - 1;
  const cb = (pos, command, extra) => out.blocks.push({ ...pos, id: 'command_block', facing, conditional: false, auto: false, command, section: index, kind: s.kind, ...extra });
  s.items.forEach((item, k) => {
    const i = lead + k, here = at(mid, i, 1);
    cb(at(mid, i), item.command, { line: item.line });
    const clear = at(mid - 1, i, 1), next = at(mid + 1, i, 1);
    cb(clear, `setblock ${rel(clear, here)} air`, { helper: true, line: item.line });
    if (k < last || loop) cb(next, `setblock ${rel(next, at(mid, k < last ? i + 1 : lead, 1))} redstone_block`, { helper: true, line: item.line });
  });
  const first = at(mid, lead, 1);
  if (manual) {
    const on = at(mid, 0);
    cb(on, `setblock ${rel(on, first)} redstone_block`, { helper: true, line: s.items[0].line });
    if (button) out.blocks.push({ ...on, y: 1, id: button.id, trigger: true, facing: back, line: s.items[0].line, section: index });
  } else if (s.items[0].auto) out.start.push((from) => `setblock ${rel(from, first)} redstone_block`);
  signs({ out, s, index, at, lane: mid, facing, back, spot: () => ({ lane: mid, i: 0 }) });
  return 3;
}

/** 1.4 – 1.6: just the command blocks, in reading order. */
function plain({ out, s, index, at, lane, facing, back }) {
  s.items.forEach((item, i) => out.blocks.push({ ...at(lane, i), id: 'command_block', facing, conditional: false, auto: false, command: item.command, line: item.line, section: index, kind: s.kind }));
  signs({ out, s, index, at, lane, facing, back, spot: (k) => ({ lane, i: k }) });
  return 2;
}

// ------------------------------------------------------------------------------------- blocks as text
const one = (n) => (n ? `~${n}` : '~');
export const rel = (from, to) => `${one(to.x - from.x)} ${one(to.y - from.y)} ${one(to.z - from.z)}`;

const META = { down: 0, up: 1, north: 2, south: 3, west: 4, east: 5 };

/** Block id + states as each version writes them: {id, states, meta, nbt}. */
export function blockSpec(b, v) {
  if (/command_block$/.test(b.id)) {
    const nbt = [`Command:${quote(b.command, v)}`, ...(b.auto && v.chains ? ['auto:1'] : [])];
    return { id: b.id, states: { ...(b.facing !== 'north' || !v.states ? { facing: b.facing } : {}), ...(b.conditional ? { conditional: 'true' } : {}) }, meta: v.chains ? META[b.facing] + (b.conditional ? 8 : 0) : 0, nbt: `{${nbt.join(',')}}` };
  }
  if (b.id === 'wool') return v.states ? { id: `${b.colour}_wool`, states: {}, meta: 0 } : { id: 'wool', states: {}, meta: WOOL.indexOf(b.colour) };
  if (b.trigger) {
    const id = b.id === 'button' ? 'stone_button' : b.id;
    // floor buttons arrived in 1.8; before that they could only hang on a wall, so 1.7 uses a lever on top
    if (v.states) return { id, states: { face: 'floor', facing: b.facing }, meta: 0 };
    const along = b.facing === 'north' || b.facing === 'south';
    return !v.since('1.8') || id === 'lever' ? { id: 'lever', states: {}, meta: along ? 5 : 6 } : { id, states: {}, meta: 5 };
  }
  if (b.id === 'sign') {
    const turn = { south: 0, west: 4, north: 8, east: 12 }[b.facing];
    const id = v.signWood ? (b.wall ? `${b.wood}_wall_sign` : `${b.wood}_sign`) : b.wall ? 'wall_sign' : v.states ? 'sign' : 'standing_sign';
    return { id, states: b.wall ? { facing: b.facing } : { rotation: String(turn) }, meta: b.wall ? META[b.facing] : turn, nbt: signNbt(b.text, v) };
  }
  return { id: b.id, states: {}, meta: 0 };
}

function component(t, v) {
  if (!/^[[{"]/.test(t)) return null;
  for (const mode of ['json', 'extended']) {
    try { const r = new Reader(t), n = parseValue(r, mode, { single: true }); r.ws(); if (r.done && (n.k !== 'string' || mode === 'json')) return n; } catch { /* plain text after all */ }
  }
  return null;
}

export function signNbt(lines, v) {
  const four = [0, 1, 2, 3].map((i) => lines[i] || '');
  const text = (t) => {
    const own = component(t, v);                     // a line may itself be a text component
    if (v.text === 'snbt') return own ? stringify(own, 'snbt', v) : quote(t, v);
    return v.since('1.8') ? quote(own ? stringify(own, 'json', v) : JSON.stringify(t), v) : quote(t, v);
  };
  if (v.signs === 'front_text') return `{front_text:{messages:[${four.map(text).join(',')}]}}`;
  return `{${four.map((t, i) => (t ? `Text${i + 1}:${text(t)}` : '')).filter(Boolean).join(',')}}`;
}

export function setblock(b, v, from) {
  const s = blockSpec(b, v), pos = rel(from, b);
  if (v.states) {
    const st = Object.entries(s.states).map(([k, x]) => `${k}=${x}`).join(',');
    return `setblock ${pos} ${s.id}${st ? `[${st}]` : ''}${s.nbt || ''}`;
  }
  if (s.nbt) return `setblock ${pos} ${s.id} ${s.meta} replace ${s.nbt}`;
  return `setblock ${pos} ${s.id}${s.meta ? ` ${s.meta}` : ''}`;
}

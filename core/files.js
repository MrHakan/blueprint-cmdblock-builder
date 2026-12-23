// Everything the build can be saved as, other than the one-command.
import { layout, blockSpec, setblock } from './layout.js';
import { parseValue, Reader } from './snbt.js';
import { T, encode, gzip } from './nbt.js';
import { zip } from './zip.js';

/** The build as separate commands, for a chat, a console or a function. Blocks that start running go last. */
export function stepList(doc, v, opt) {
  const plan = layout(doc, v, opt);
  if (!v.setblock) return { plan, lines: plan.blocks.filter((b) => b.command).map((b) => ({ at: b, command: b.command })), manual: true };
  const from = { x: 0, y: 0, z: 0 }, late = (b) => (b.id === 'sign' || b.trigger ? 2 : v.chains && b.command && !b.helper && b.id !== 'chain_command_block' ? 1 : 0);
  const lines = plan.chat.map((c) => ({ command: c.command }));
  for (const b of [...plan.blocks].sort((a, c) => late(a) - late(c))) lines.push({ command: setblock(b, v, from) });
  for (const s of plan.start) lines.push({ command: s(from) });
  return { plan, lines, manual: false };
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'build';

/** Functions instead of command blocks: files for a data pack (1.13+) or a 1.12 world folder. */
export function functionFiles(doc, v, { name = 'build' } = {}) {
  const ns = slug(name), notes = [], load = [], tick = [], extra = {};
  let manual = 0, usesFlag = false, turn = 1;
  for (const s of doc.sections) {
    if (!s.items.length) continue;
    const lines = [`# ${s.title || { chat: 'In chat', setup: 'Setup', controller: 'Controller', manual: 'Manual' }[s.kind]}`];
    s.items.forEach((item, k) => {
      const next = s.items[k + 1];
      let cmd = item.command;
      if (v.brigadier) {
        // A conditional block runs only if the one before it worked. Two scores take turns: one says how the
        // command before went, the other starts at 0 and is only raised if this one runs and works.
        const need = item.conditional && k ? `if score #ok${turn} bp_flag matches 1` : '';
        const inner = /^execute /.test(cmd) ? cmd.slice(8) : `run ${cmd}`;
        if (next?.conditional) { usesFlag = true; turn = 3 - turn; lines.push(`scoreboard players set #ok${turn} bp_flag 0`); cmd = `execute ${need ? `${need} ` : ''}store success score #ok${turn} bp_flag ${inner}`; } else if (need) cmd = `execute ${need} ${inner}`;
      } else if (item.conditional) notes.push(`Line ${item.line + 1}: functions cannot be conditional before 1.13, so this command always runs.`);
      lines.push(cmd);
    });
    if (s.kind === 'controller') tick.push(...lines, '');
    else if (s.kind === 'manual') extra[`manual_${++manual}`] = lines;
    else load.push(...lines, '');
  }
  if (usesFlag) load.unshift('scoreboard objectives add bp_flag dummy');
  if (doc.sections.some((s) => s.items.some((i) => /[~^]/.test(i.command.replace(/execute .*\b(at|positioned)\b.*/, ''))))) notes.push('Functions run at the world spawn, so ~ positions count from there and not from a command block.');
  if (doc.sections.some((s) => s.signs.length || s.items.some((i) => i.trigger || i.wool))) notes.push('Signs, buttons and wool are not part of a function. Run the manual functions yourself.');

  const files = {}, text = (l) => `${l.join('\n').trim()}\n`;
  const fns = { ...(load.length ? { load } : {}), ...(tick.length ? { tick } : {}), ...extra };
  if (v.functions === 'world') {
    for (const [k, l] of Object.entries(fns)) files[`data/functions/${ns}/${k}.mcfunction`] = text(l);
    notes.push(`Unzip into your world folder. Then run /function ${ns}:load once${tick.length ? `, and /gamerule gameLoopFunction ${ns}:tick` : ''}.`);
  } else {
    const dir = v.singularFolders ? 'function' : 'functions';
    const pack = v.packRange ? { description: name, min_format: [v.pack, v.packMinor || 0], max_format: [v.pack, v.packMinor || 0] } : { pack_format: v.pack, description: name };
    files['pack.mcmeta'] = `${JSON.stringify({ pack }, null, 2)}\n`;
    for (const [k, l] of Object.entries(fns)) files[`data/${ns}/${dir}/${k}.mcfunction`] = text(l);
    if (load.length) files[`data/minecraft/tags/${dir}/load.json`] = `${JSON.stringify({ values: [`${ns}:load`] })}\n`;
    if (tick.length) files[`data/minecraft/tags/${dir}/tick.json`] = `${JSON.stringify({ values: [`${ns}:tick`] })}\n`;
    notes.push(`Put the zip in your world's datapacks folder and run /reload.${manual ? ` Start the manual parts with /function ${ns}:manual_1.` : ''}`);
  }
  return { files, notes, name: `${ns}.zip` };
}
export const packZip = (files) => zip(files);

// ---------------------------------------------------------------------------------------- block files
const toTag = (n) => {
  switch (n.k) {
    case 'compound': return T.compound(Object.fromEntries(n.entries.map(([k, x]) => [k, toTag(x)])));
    case 'list': return T.list(n.items[0]?.k === 'compound' ? 'compound' : 'string', n.items.map(toTag));
    case 'number': return n.raw.match(/^-?\d+$/) ? T.int(n.v) : T.byte(n.v);
    case 'bool': return T.byte(n.v ? 1 : 0);
    default: return T.string(n.v);
  }
};
/** Block entity data as binary NBT, read back from the text the setblock command would use. */
function entityTag(b, v, extra = {}) {
  const spec = blockSpec(b, v);
  if (!spec.nbt) return null;
  const tree = parseValue(new Reader(spec.nbt), v.snbt, { single: v.singleQuotes, quoteOnly: v.escapes === 'quote-only' });
  const tag = toTag(tree);
  for (const e of tag.value) if (e[0] === 'auto') e[1] = T.byte(1);
  tag.value.push(...Object.entries(extra));
  return tag;
}
const TILE = { command: (v) => (v.since('1.11') ? 'minecraft:command_block' : 'Control'), sign: (v) => (v.since('1.11') ? 'minecraft:sign' : 'Sign') };
const tileId = (b, v) => TILE[b.id === 'sign' ? 'sign' : 'command'](v);

// Before 1.13 the same blocks had other state names
function oldStates(b, spec) {
  if (/command_block$/.test(b.id)) return { facing: b.facing, conditional: String(!!b.conditional) };
  if (b.id === 'wool') return { color: b.colour === 'light_gray' ? 'silver' : b.colour };
  if (b.trigger) return spec.id === 'lever' ? { facing: b.facing === 'north' || b.facing === 'south' ? 'up_z' : 'up_x' } : { facing: 'up' };
  return b.id === 'sign' ? (b.wall ? { facing: b.facing } : { rotation: String(spec.meta) }) : {};
}

/** A structure block file (.nbt). */
export async function structureFile(doc, v, opt) {
  const plan = layout(doc, v, opt), palette = [], keys = new Map(), [NAME, PROPS] = v.blockState === 'id' ? ['id', 'properties'] : ['Name', 'Properties'];
  const blocks = plan.blocks.map((b) => {
    const spec = blockSpec(b, v), props = v.states ? spec.states : oldStates(b, spec);
    const key = JSON.stringify([spec.id, props]);
    if (!keys.has(key)) { keys.set(key, palette.length); palette.push(T.compound({ [NAME]: T.string(`minecraft:${spec.id}`), ...(Object.keys(props).length ? { [PROPS]: T.compound(Object.fromEntries(Object.entries(props).map(([k, x]) => [k, T.string(x)]))) } : {}) })); }
    return T.compound({ state: T.int(keys.get(key)), pos: T.list('int', ['x', 'y', 'z'].map((a) => T.int(b[a] - plan.min[a]))), nbt: entityTag(b, v, { id: T.string(tileId(b, v)) }) || undefined });
  });
  const root = T.compound({ DataVersion: T.int(v.data), size: T.list('int', ['x', 'y', 'z'].map((a) => T.int(plan.size[a]))), palette: T.list('compound', palette), blocks: T.list('compound', blocks), entities: T.list('compound', []), ...(v.states ? {} : { version: T.int(1), author: T.string('?') }) });
  return gzip(encode(root));
}

const NUMERIC = { command_block: 137, repeating_command_block: 210, chain_command_block: 211, wall_sign: 68, standing_sign: 63, wool: 35, stone_button: 77, wooden_button: 143, lever: 69, redstone_block: 152 };

/** A WorldEdit / MCEdit file: .schem from 1.13, .schematic before. */
export async function schematicFile(doc, v, opt) {
  const plan = layout(doc, v, opt), { x: W, y: H, z: L } = plan.size;
  const cell = (b) => (b.y - plan.min.y) * W * L + (b.z - plan.min.z) * W + (b.x - plan.min.x);
  const pos = (b) => ['x', 'y', 'z'].map((a) => b[a] - plan.min[a]);
  if (v.schematic === 'sponge') {
    const palette = { 'minecraft:air': 0 }, data = new Array(W * H * L).fill(0);
    for (const b of plan.blocks) {
      const s = blockSpec(b, v), st = Object.entries({ ...(/command_block$/.test(b.id) ? { conditional: 'false', facing: b.facing } : {}), ...s.states }).map(([k, x]) => `${k}=${x}`).join(',');
      const key = `minecraft:${s.id}${st ? `[${st}]` : ''}`;
      palette[key] ??= Object.keys(palette).length; data[cell(b)] = palette[key];
    }
    const bytes = []; for (let n of data) { while (n > 127) { bytes.push((n & 127) | 128); n >>>= 7; } bytes.push(n); }
    return gzip(encode(T.compound({
      Version: T.int(2), DataVersion: T.int(v.data), Width: T.short(W), Height: T.short(H), Length: T.short(L), Offset: T.ints([plan.min.x, plan.min.y, plan.min.z]),
      PaletteMax: T.int(Object.keys(palette).length), Palette: T.compound(Object.fromEntries(Object.entries(palette).map(([k, i]) => [k, T.int(i)]))), BlockData: T.bytes(bytes),
      BlockEntities: T.list('compound', plan.blocks.map((b) => entityTag(b, v, { Id: T.string(tileId(b, v)), Pos: T.ints(pos(b)) })).filter(Boolean)),
    }), 'Schematic'));
  }
  const ids = new Array(W * H * L).fill(0), meta = new Array(W * H * L).fill(0);
  for (const b of plan.blocks) { const s = blockSpec(b, v); ids[cell(b)] = NUMERIC[s.id]; meta[cell(b)] = s.meta; }
  return gzip(encode(T.compound({
    Width: T.short(W), Height: T.short(H), Length: T.short(L), Materials: T.string('Alpha'), Blocks: T.bytes(ids), Data: T.bytes(meta), Entities: T.list('compound', []),
    WEOffsetX: T.int(plan.min.x), WEOffsetY: T.int(plan.min.y), WEOffsetZ: T.int(plan.min.z),
    TileEntities: T.list('compound', plan.blocks.map((b) => { const [x, y, z] = pos(b); return entityTag(b, v, { id: T.string(tileId(b, v)), x: T.int(x), y: T.int(y), z: T.int(z) }); }).filter(Boolean)),
  }), 'Schematic'));
}

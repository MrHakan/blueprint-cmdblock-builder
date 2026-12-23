// The builds every version has to get right, and how to tell from inside the game that it did.
import { parseScript } from '../../core/script.js';
import { oneCommand } from '../../core/onecommand.js';
import { layout, blockSpec, signNbt } from '../../core/layout.js';

const script = (t, v) => `say ${t}:chat-first

# Setup
say ${t}:setup "quoted" 1
say ${t}:setup 2
say ${t}:setup 3
say ${t}:setup 4
say ${t}:setup 5
say ${t}:setup 6
say ${t}:setup 7


# Controller
say ${t}:loop A
${v.chains ? `[CCA] say ${t}:loop cond\ntestfor-never\n[CCA] say ${t}:MUST-NOT-RUN` : `say ${t}:loop cond`}

# Manual
[sign] Press | "it's" me
[button] say ${t}:pressed
say ${t}:pressed-last

${v.since('1.8') ? `# Manual\n[red_wool] say ${t}:wool-pad\n\n` : ''}# In chat
say ${t}:chat-last
`;

export function scenarios(v, { limit } = {}) {
  const list = [];
  const add = (tag, opt) => {
    // "testfor-never" has to be a command that parses but fails
    const src = script(tag, v).replace('testfor-never', v.brigadier ? 'kill @e[type=egg,name=nobody]' : 'testfor @e[type=Egg,name=nobody]'.replace('Egg', v.since('1.11') ? 'egg' : 'ThrownEgg'));
    const doc = parseScript(src);
    list.push({ tag, src, doc, opt, plan: layout(doc, v, opt), occ: v.oneCommand ? oneCommand(doc, v, opt) : null });
  };
  for (const facing of ['north', 'south', 'east', 'west']) add(facing, { facing });
  if (v.chains) { add('wrapped', { facing: 'north', wrap: 3 }); add('wrappedeast', { facing: 'east', wrap: 4 }); }
  add('parts', { facing: 'south', limit: limit || 900 });
  return list;
}

/** What the log must and must not contain once a scenario has run, been pressed, and been padded. */
export function judge(log, tag, v, { chat = true } = {}) {
  const said = log.map((l) => l.match(new RegExp(`\\] ${tag}:(.*)$`))?.[1]?.trim()).filter(Boolean);
  const count = (s) => said.filter((x) => x === s).length, at = (s) => said.indexOf(s);
  const bad = [];
  const once = (s) => { if (count(s) !== 1) bad.push(`"${s}" ran ${count(s)}×, expected once`); };
  if (chat) { once('chat-first'); once('chat-last'); }
  once('setup "quoted" 1'); for (let i = 2; i <= 7; i++) once(`setup ${i}`);
  for (let i = 3; i <= 7; i++) if (at(`setup ${i}`) < at(`setup ${i - 1}`)) bad.push(`setup ${i} ran out of order`);
  if (count('loop A') < 5) bad.push(`the loop ran ${count('loop A')}×`);
  if (Math.abs(count('loop A') - count('loop cond')) > 1) bad.push(`loop A ${count('loop A')}× but loop cond ${count('loop cond')}×`);
  if (count('MUST-NOT-RUN')) bad.push('a conditional block ran after a failure');
  once('pressed'); once('pressed-last'); if (v.since('1.8')) once('wool-pad');
  return { bad, said };
}

/** Commands that report on every block of a build: exact id, state and command. (1.13+) */
export function blockChecks(sc, v, origin, prefix) {
  return sc.plan.blocks.filter((b) => b.id !== 'wool' && !b.trigger).map((b, i) => {
    const s = blockSpec(b, v), pos = `${origin.x + b.x} ${origin.y + b.y} ${origin.z + b.z}`;
    // before 1.20.3 the game rewrote "text" to {"text":"text"} when it stored a sign
    if (b.id === 'sign' && v.text === 'json' && !v.since('1.20.3')) {
      const old = v.brigadier && !v.since('1.14');     // 1.13 stores ' as \u0027, and null for an empty line
      s.nbt = signNbt([0, 1, 2, 3].map((i) => { const t = b.text[i] || ''; return old && !t ? '' : JSON.stringify({ text: t }); }), v);
      if (old) s.nbt = s.nbt.replace(/'/g, '\\\\u0027');
    }
    const st = Object.entries({ ...(/command_block$/.test(b.id) ? { facing: b.facing, conditional: String(!!b.conditional) } : {}), ...s.states }).map(([k, x]) => `${k}=${x}`).join(',');
    return { n: i, command: `execute if block ${pos} ${s.id}[${st}]${s.nbt?.replace(/,auto:1}$/, ',auto:1b}') || ''} run say ${prefix} ${i} ok`, what: `${s.id} at ${b.x},${b.y},${b.z}` };
  });
}

// Reads an execute command aloud: who runs it, where, and what each part does to that.
import { split } from './convert.js';

const bare = (s) => String(s ?? '').replace(/^minecraft:/, ''), words = (s) => bare(s).replace(/_/g, ' ');
const span = (r, unit = '') => { const [a, b] = r.split('..'), u = unit ? ` ${unit}` : ''; return !r.includes('..') ? `exactly ${r}${u}` : !a ? `${b}${u} or less` : !b ? `${a}${u} or more` : `${a} to ${b}${u}`; };
/** Cuts at commas that are not inside brackets or quotes. */
function commas(s) { const out = ['']; let deep = 0, q = ''; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '\\') { out[out.length - 1] += c + (s[++i] ?? ''); continue; } if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if ('[{'.includes(c)) deep++; else if (']}'.includes(c)) deep--; else if (c === ',' && !deep) { out.push(''); continue; } out[out.length - 1] += c; } return out.map((x) => x.trim()).filter(Boolean); }

/** A selector in plain words: "every zombie within 10 blocks". */
export function sayWho(text) {
  const m = String(text).match(/^@([a-z])(?:\[(.*)\])?$/s); if (!m) return text === '*' ? 'everyone with a score' : text;
  const f = commas(m[2] || '').map((p) => { const i = p.indexOf('='); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }), get = (k) => f.find(([n]) => n === k)?.[1], after = [];
  const type = get('type'), limit = get('limit'), sort = get('sort'); let thing = m[1] === 'e' || m[1] === 'n' ? 'entity' : 'player', many = thing === 'entity' ? 'entities' : 'players';
  if (type && type[0] !== '!') { thing = type[0] === '#' ? `one of ${bare(type.slice(1))}` : words(type); many = type[0] === '#' ? `of ${bare(type.slice(1))}` : `${thing}s`; }
  for (const [k, x] of f) {
    const no = x[0] === '!', y = no ? x.slice(1) : x;
    if (k === 'type' && no) after.push(`that is not a ${words(y)}`);
    else if (k === 'r') after.push(`within ${y} blocks`); else if (k === 'rm') after.push(`at least ${y} blocks away`); else if (k === 'c') after.push(`(${y} at most)`); else if (k === 'm') after.push(`in game mode ${y}`);
    else if (/^score_/.test(k)) after.push(`with ${k.replace(/^score_|_min$/g, '')} at ${y} or ${/_min$/.test(k) ? 'more' : 'less'}`);
    else if (k === 'distance') { const [a, b] = y.split('..'); after.push(!y.includes('..') ? `exactly ${y} blocks away` : !a ? `within ${b} blocks` : !b ? `at least ${a} blocks away` : `${a} to ${b} blocks away`); }
    else if (k === 'tag') after.push(!y ? (no ? 'with any tag' : 'without tags') : `${no ? 'without' : 'with'} the tag ${y}`);
    else if (k === 'team') after.push(!y ? (no ? 'in any team' : 'without a team') : `${no ? 'not in' : 'in'} team ${y}`);
    else if (k === 'gamemode') after.push(`${no ? 'not in' : 'in'} ${y} mode`); else if (k === 'name') after.push(`${no ? 'not ' : ''}called ${y.replace(/^"|"$/g, '')}`);
    else if (k === 'level') after.push(`with level ${span(y)}`); else if (k === 'scores') after.push(`with ${commas(y.slice(1, -1)).map((s) => { const [n, r] = s.split('='); return `${n} at ${span(r)}`; }).join(' and ')}`);
    else if (k === 'nbt') after.push(`${no ? 'without' : 'with'} the data ${y}`); else if (k === 'predicate') after.push(`${no ? 'failing' : 'passing'} the predicate ${y}`); else if (k === 'advancements') after.push(`with the advancements ${y}`);
  }
  if (['dx', 'dy', 'dz'].some((k) => get(k) !== undefined)) after.push('inside a box'); if (['x', 'y', 'z'].some((k) => get(k) !== undefined)) after.push(`measured from ${['x', 'y', 'z'].map((k) => get(k) ?? '~').join(' ')}`);
  const how = m[1] === 'p' || m[1] === 'n' || sort === 'nearest' ? 'nearest' : m[1] === 'r' || sort === 'random' ? 'random' : sort === 'furthest' ? 'furthest' : '', one = limit === '1' || (!limit && 'prn'.includes(m[1]));
  const start = m[1] === 's' ? 'whoever runs it' : one ? (how === 'random' ? `a random ${thing}` : how ? `the ${how} ${thing}` : `one ${thing}`) : limit ? `up to ${limit} ${how ? `${how} ` : ''}${many}` : `every ${thing}`;
  return [start, ...after].join(' ');
}
const place = (p) => { const s = p.join(' '), k = p[0][0]; if (s === '~ ~ ~') return 'the same place'; if (k === '^') { const [l, u, f] = p.map((x) => Number(x.slice(1)) || 0); return [f && `${Math.abs(f)} ${f > 0 ? 'ahead' : 'behind'}`, u && `${Math.abs(u)} ${u > 0 ? 'up' : 'down'}`, l && `${Math.abs(l)} to the ${l > 0 ? 'left' : 'right'}`].filter(Boolean).join(', ') || 'the same place'; } return p.some((x) => x[0] === '~') ? `${s} from there` : s; };
const ANSWERS = { block: 3, blocks: 9, entity: 1, score: 0, data: 0, predicate: 1, items: 0, biome: 4, dimension: 1, loaded: 3, function: 1 };
const OPS = { '=': 'equals', '<': 'is less than', '>': 'is more than', '<=': 'is at most', '>=': 'is at least' };

/** @returns null for nothing, { plain } for another command, { old } for the syntax before 1.13, or { steps, hints } */
export function explain(line) {
  const t = split(String(line || '').trim().replace(/^\//, '')).filter(Boolean); if (!t.length) return null;
  if (t[0] !== 'execute') return { plain: true, steps: [], hints: [] };
  if (/^(@|[~^\d-])/.test(t[1] || '') || (t[2] && /^[~\d-]/.test(t[2]) && !/^(positioned|facing|rotated)$/.test(t[1]))) return { old: true, steps: [], hints: [], who: sayWho(t[1]), at: t.slice(2, 5).join(' '), block: t[5] === 'detect' ? `${words(t[9])} at ${t.slice(6, 9).join(' ')}` : '', command: t.slice(t[5] === 'detect' ? 11 : 5).join(' ') };
  const steps = [], hints = [], hint = (s) => { if (!hints.includes(s)) hints.push(s); };
  let i = 1, who = 'the command block or whoever types it', where = 'where the command block or player is', moved = false, someone = false, feet = true;
  const add = (from, does) => steps.push({ part: t.slice(from, i).join(' '), does, who, where });
  const take = (n) => { const x = t.slice(i, i + n); i += n; return x; };
  while (i < t.length) {
    const from = i, k = t[i++];
    if (k === 'run') { const cmd = t.slice(i); i = t.length; add(from, cmd.length ? `Runs /${cmd[0]}` : 'The command is missing'); if (cmd[0] === 'execute') hint('run execute can be left out. The parts can follow each other directly.'); if (someone && !moved && cmd.some((x) => /^[~^]/.test(x)) && !/^(execute|say|tellraw)$/.test(cmd[0])) hint('The command uses ~ or ^, but the place never changed. Add at @s after as, unless you mean the place of the command block.'); break; }
    if (k === 'as') { const [s] = take(1); who = sayWho(s); someone = true; add(from, `Runs the rest as ${who}`); }
    else if (k === 'at') { const [s] = take(1); where = s === '@s' ? (someone ? 'where they are' : 'where whoever runs it is') : `at ${sayWho(s)}`; moved = true; add(from, s === '@s' ? 'Moves there, and looks the same way' : `Moves to ${sayWho(s)}, and looks the same way`); }
    else if (k === 'positioned') { if (t[i] === 'as') { const [, s] = take(2); where = `at ${sayWho(s)}`; add(from, `Moves to ${sayWho(s)}, but does not turn`); } else if (t[i] === 'over') { const [, s] = take(2); where = `on top of the ground (${words(s)})`; add(from, 'Moves up or down to the surface'); } else { const p = take(3); if (p.length < 3) { add(from, 'Three coordinates are needed'); break; } const w = place(p), eyes = !feet && w === 'the same place'; feet = true;
      where = !p.some((x) => /^[~^]/.test(x)) ? `at ${w}` : eyes ? `at the eyes, ${where}` : w === 'the same place' ? where : /, counted from|^moved on/.test(where) ? 'moved on from there' : `${w.replace(/ from there$/, '')}, counted from ${where.replace(/^where the command.*/, 'the start')}`; add(from, `Moves ${eyes ? 'up to the eyes' : /ahead|behind|up|down|left|right/.test(w) ? w : w === 'the same place' ? 'nowhere' : `to ${w}`}`); } moved = true; }
    else if (k === 'align') { const [a] = take(1); add(from, `Rounds ${[...(a || '')].join(', ')} down to the corner of the block`); }
    else if (k === 'anchored') { const [a] = take(1); feet = a !== 'eyes'; add(from, a === 'eyes' ? 'Measures ^ and facing from the eyes' : 'Measures from the feet again'); }
    else if (k === 'facing') { if (t[i] === 'entity') { const [, s, a] = take(3); add(from, `Turns towards the ${a || 'feet'} of ${sayWho(s)}`); } else add(from, `Turns towards ${place(take(3))}`); }
    else if (k === 'rotated') { if (t[i] === 'as') { const [, s] = take(2); add(from, `Looks the way ${s === '@s' ? 'they do' : `${sayWho(s)} does`}`); } else { const [y, x] = take(2); add(from, `Turns to ${y} sideways and ${x} up or down`); } }
    else if (k === 'in') { const [d] = take(1); where = `in ${words(d)}`; add(from, `Goes to the dimension ${words(d)}`); }
    else if (k === 'on') { const [r] = take(1); who = `the ${r} of ${who}`; someone = true; moved = false; add(from, `Switches to its ${r}, if there is one`); }
    else if (k === 'summon') { const [e] = take(1); who = `the new ${words(e)}`; someone = true; add(from, `Makes a ${words(e)} and runs the rest as it`); }
    else if (k === 'if' || k === 'unless') {
      const kind = t[i++], n = k === 'unless', only = n ? 'Stops if' : 'Goes on only if';
      if (kind === 'score') { const [a, ao, op] = take(3); if (op === 'matches') { const [r] = take(1); add(from, `${only} ${ao} of ${sayWho(a)} is ${span(r || '')}`); } else { const [b, bo] = take(2); add(from, a === b && ao === bo && op === '=' ? `${only} ${sayWho(a)} ${n ? 'already has' : 'has'} a score in ${ao}` : `${only} ${ao} of ${sayWho(a)} ${OPS[op] || op} ${bo} of ${sayWho(b)}`); } }
      else if (kind === 'entity') { const [s] = take(1); add(from, `${only} the game finds ${sayWho(s)}`); }
      else if (kind === 'block') { const p = take(3), [b] = take(1); add(from, `${only} there is ${words(b)} at ${place(p)}`); }
      else if (kind === 'items') { const at = t[i] === 'block' ? take(4) : take(2), [slot, it] = take(2); add(from, `${only} ${at[0] === 'block' ? `the block at ${place(at.slice(1))}` : sayWho(at[1])} has ${it} in ${slot}`); }
      else if (kind === 'data') { const at = t[i] === 'block' ? take(4) : take(2), [path] = take(1); add(from, `${only} ${at[0] === 'entity' ? sayWho(at[1]) : at.join(' ')} has the data ${path}`); }
      else if (kind === 'blocks') { take(9); const [m] = take(1); add(from, `${only} two areas look the same${m === 'masked' ? ', ignoring air' : ''}`); }
      else if (kind in ANSWERS) { const a = take(ANSWERS[kind]); if (kind === 'function') while (t[i] === 'with') take(3); add(from, `${only} ${{ predicate: `the predicate ${a[0]} says yes`, biome: `the biome is ${words(a[3])}`, dimension: `this is ${words(a[0])}`, loaded: 'the chunk is loaded', function: `the function ${a[0]} returns something other than 0` }[kind]}`); }
      else { i = t.length; add(from, 'This check is not known here'); }
    } else if (k === 'store') {
      const [what] = take(1), to = t[i]; let into;
      if (to === 'score') { const [, s, o] = take(3); into = `${o} of ${sayWho(s)}`; } else if (to === 'bossbar') { const [, b, f] = take(3); into = `the ${f} of the boss bar ${b}`; } else { const at = to === 'block' ? take(4) : take(2), [path] = take(3); into = `${path} in ${at[0] === 'entity' ? sayWho(at[1]) : at.slice(1).join(' ')}`; }
      add(from, `Keeps ${what === 'success' ? 'whether it worked (1 or 0)' : 'the number that comes out'} in ${into}`);
    } else { i = t.length; add(from, `${k} is not a part of execute`); }
  }
  const last = steps.at(-1); if (last && !/^(run|if|unless)\b/.test(last.part)) hint('Nothing happens yet. The command after run is missing.');
  return { steps, hints };
}

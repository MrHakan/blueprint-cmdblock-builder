// A target selector from plain answers, written the way each version wants it.
import { helpers } from './graph.js';
import { stringify } from './snbt.js';

export const WHO = [['a', 'Every player'], ['p', 'The nearest player'], ['r', 'A random player'], ['s', 'Whoever runs the command'], ['e', 'Entities'], ['n', 'The nearest entity']];
export const SORTS = ['nearest', 'furthest', 'random'];
export const MODES = ['survival', 'creative', 'adventure', 'spectator'];

const num = (x) => (x === '' || x === null || x === undefined || Number.isNaN(Number(x)) ? null : Number(x));
/** Two ends → 5, 5.., ..5 or 1..5, or null when neither is given. */
export function range(min, max) { const a = num(min), b = num(max); if (a === null && b === null) return null; return a === b ? String(a) : `${a ?? ''}..${b ?? ''}`; }
const list = (s) => String(s || '').split(/[\s,]+/).filter(Boolean);
const word = (s, v) => (/^[\w.+-]+$/.test(s) ? s : stringify(String(s), 'snbt', v));

/**
 * @param o { who, type, name, tags, team, mode, near, far, x, y, z, dx, dy, dz, levelMin, levelMax,
 *            scores: [{ name, min, max }], limit, sort, nbt }  Empty answers are left out.
 *          A leading ! on type, name, team, mode or a tag means "not".
 * @returns {{ text: string, notes: string[] }}
 */
export function selector(o, v, game, tables) {
  const notes = [], note = (t) => { if (!notes.includes(t)) notes.push(t); }, args = [], put = (k, x) => { if (x !== null && x !== undefined && x !== '') args.push(`${k}=${x}`); };
  let who = o.who || 'a', sort = o.sort || '', limit = num(o.limit);
  if (who === 'e' && !v.since('1.8')) { who = 'a'; note('Before 1.8 a command can only find players.'); }
  if (who === 's' && !v.selfSelector) { who = 'p'; note('@s arrived in 1.12. Until then @p is the closest thing.'); }
  if (who === 'n' && !v.nearestSelector) { who = v.since('1.8') ? 'e' : 'p'; limit = 1; sort = 'nearest'; note('@n arrived in 1.21. Until then it is @e with a limit of 1.'); }
  const mobs = who === 'e' || who === 'n' || who === 's', no = (s) => (/^!/.test(s) ? ['!', s.slice(1)] : ['', s]);
  if (o.type && !mobs) note('Kind is left out: this only finds players. Choose “Entities” to use it.');
  if (num(o.near) < 0 || num(o.far) < 0) note('A distance cannot be less than 0.');
  const near = num(o.near) === null ? null : Math.max(0, num(o.near)), far = num(o.far) === null ? null : Math.max(0, num(o.far));
  const teams = v.since('1.5.1'), scored = v.since('1.5');
  if (o.team && !teams) note('Teams need 1.5.1 or newer.'); if (!scored && (o.scores || []).some((x) => x.name)) note('Scores need 1.5 or newer.');
  const typed = (s) => { const [n, id] = no(String(s).trim()); if (/^#/.test(id)) { if (!v.brigadier) { note('Entity tags such as #skeletons need 1.13 or newer.'); return ''; } return n + id; } const b = id.replace(/^minecraft:/, ''); return n + (b === 'player' ? (v.since('1.11') ? b : 'Player') : helpers(v, game, tables).entity(b)); };

  for (const k of ['x', 'y', 'z']) put(k, num(o[k]));
  if (v.brigadier) {
    put('distance', range(near, far)); for (const k of ['dx', 'dy', 'dz']) put(k, num(o[k]));
    if (o.type && mobs) put('type', typed(o.type));
    if (o.name) { const [n, s] = no(o.name); put('name', n + word(s, v)); }
    for (const t of list(o.tags)) put('tag', t);
    if (o.team) put('team', o.team); if (o.mode) put('gamemode', o.mode);
    put('level', range(o.levelMin, o.levelMax));
    const s = (o.scores || []).filter((x) => x.name && range(x.min, x.max)); if (s.length) put('scores', `{${s.map((x) => `${x.name}=${range(x.min, x.max)}`).join(',')}}`);
    if (o.nbt) put('nbt', /^!?\{/.test(o.nbt) ? o.nbt : `{${o.nbt}}`);
    if (sort && who !== 's' && who !== 'n' && !(who === 'p' && sort === 'nearest') && !(who === 'r' && sort === 'random')) put('sort', sort);
    if (limit !== null && who !== 's' && who !== 'n' && !(limit === 1 && /[pr]/.test(who))) put('limit', Math.max(1, Math.round(limit)));
  } else {
    const whole = (x) => { const n = num(x); if (n !== null && n % 1) note('Before 1.13 distances are whole blocks.'); return n === null ? null : Math.round(n); };
    put('rm', whole(near)); put('r', whole(far)); if (v.since('1.8')) for (const k of ['dx', 'dy', 'dz']) put(k, whole(o[k])); else if (['dx', 'dy', 'dz'].some((k) => num(o[k]) !== null)) note('A box needs 1.8 or newer. A distance works everywhere.');
    if (o.type && mobs) put('type', typed(o.type));
    if (o.name) put('name', o.name);
    const tags = list(o.tags); if (tags.length && !v.since('1.9')) note('Tags need 1.9 or newer.'); else { if (tags.length > 1) note('Before 1.13 only one tag can be asked for at a time.'); put('tag', tags[0]); }
    if (o.team && teams) put('team', o.team);
    if (o.mode) { const [n, m] = no(o.mode); if (n) note('Before 1.13 a game mode cannot be ruled out here.'); else put('m', MODES.indexOf(m)); }
    put('lm', num(o.levelMin)); put('l', num(o.levelMax));
    for (const s of scored ? o.scores || [] : []) if (s.name) { put(`score_${s.name}_min`, num(s.min)); put(`score_${s.name}`, num(s.max)); }
    if (o.nbt) note('Before 1.13 a selector cannot look at NBT. /testfor and /scoreboard players tag can.');
    if (sort === 'random' && who !== 'r' && limit !== null) { if (who === 'e' && !o.type) note('Before 1.13 a random pick is @r, which needs a type to find anything but players.'); who = 'r'; if (o.type && v.since('1.8') && !args.some((a) => a.startsWith('type='))) put('type', typed(o.type)); }
    if (limit !== null && who !== 's' && !(limit === 1 && /[pr]/.test(who) && sort !== 'furthest')) put('c', sort === 'furthest' ? -Math.max(1, Math.round(limit)) : Math.max(1, Math.round(limit)));
    else if (sort === 'furthest' && who !== 's') note('Before 1.13 "furthest" needs a limit.');
  }
  return { text: `@${who}${args.length ? `[${args.join(',')}]` : ''}`, notes };
}

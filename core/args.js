// One reader per argument type. Each one consumes its text from a Reader, colours it through ctx.tok,
// reports ids the chosen version does not know through ctx.issue, and offers completions through ctx.hint.
import { Reader, ParseError, parseValue, quoted, field } from './snbt.js';

const COLORS = ['aqua', 'black', 'blue', 'dark_aqua', 'dark_blue', 'dark_gray', 'dark_green', 'dark_purple', 'dark_red', 'gold', 'gray', 'green', 'light_purple', 'red', 'white', 'yellow'];
const MODES = ['survival', 'creative', 'adventure', 'spectator'];
const SORTS = ['nearest', 'furthest', 'random', 'arbitrary'];
const SLOTS = ['armor.chest', 'armor.feet', 'armor.head', 'armor.legs', 'weapon', 'weapon.mainhand', 'weapon.offhand', 'container.0', 'hotbar.0', 'inventory.0', 'enderchest.0', 'horse.saddle', 'horse.chest', 'horse.0', 'villager.0'];
const CRITERIA = ['dummy', 'trigger', 'deathCount', 'playerKillCount', 'totalKillCount', 'health', 'xp', 'level', 'food', 'air', 'armor', 'minecraft.used:minecraft.carrot_on_a_stick', 'minecraft.custom:minecraft.jump', 'minecraft.mined:minecraft.stone', 'minecraft.killed:minecraft.zombie'];
const ID = /[0-9a-z_\-./:]/;

const NAMES = { item: 'item', block: 'block', entity_type: 'entity', mob_effect: 'effect', enchantment: 'enchantment', attribute: 'attribute', particle_type: 'particle', sound_event: 'sound', damage_type: 'damage type', data_component_type: 'item component', 'worldgen/biome': 'biome', 'worldgen/structure': 'structure', game_rule: 'game rule', loot_table: 'loot table', potion: 'potion' };
const nameOf = (reg) => NAMES[reg] || (reg.startsWith('tag/') ? `${nameOf(reg.slice(4))} tag` : reg.replace(/^.*\//, '').replace(/_/g, ' '));

/** "added in 1.20.5" / "gone since 1.13", worked out from the ranges an id exists in. */
export function availability(ctx, reg, id) {
  const ranges = ctx.reg.ranges(reg, id);
  if (!ranges) return null;
  const i = ctx.v.index, name = (k) => ctx.timeline.list[k].id;
  const later = ranges.find(([a]) => a > i), earlier = [...ranges].reverse().find(([, b]) => b < i);
  if (later && !earlier) return `was added in ${name(later[0])}`;
  if (earlier) return `is gone since ${name(earlier[1] + 1)}`;
  return null;
}

export function checkId(ctx, reg, id, s, e) {
  const bare = id.replace(/^minecraft:/, '');
  if (bare.includes(':')) return;                    // someone's own data pack
  if (ctx.reg.has(reg, bare, ctx.v.index) !== false) return;
  const when = availability(ctx, reg, bare);
  const Name = nameOf(reg);
  // resource packs can add sounds under any name, and the game never checks them
  if (reg === 'sound_event') return ctx.issue(s, e, when ? `${bare} ${when}` : `The game has no sound called ${bare}`, { code: when ? 'version' : 'unknown', severity: 'warning', reg, id: bare });
  if (when) ctx.issue(s, e, `${bare} ${when}`, { code: 'version', reg, id: bare });
  else ctx.issue(s, e, `There is no ${Name} called ${bare}`, { code: 'unknown', reg, id: bare, near: nearest(ctx.reg.list(reg, ctx.v.index), bare) });
}

export function nearest(list, word) {
  if (!/[a-z]/i.test(word[0] || '')) return null;
  let best = null, score = (word.length < 4 ? 1 : word.length < 9 ? 2 : 3) + 1;
  for (const x of list) {
    if (Math.abs(x.length - word.length) >= score) continue;
    const d = distance(x, word, score);
    if (d < score) { score = d; best = x; }
  }
  return best;
}
function distance(a, b, cap) {
  if (a.length === b.length) { let d = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i); if (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) return 1; }
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); low = Math.min(low, cur[j]); }
    if (low >= cap) return cap;
    prev = cur;
  }
  return prev[b.length];
}

// ------------------------------------------------------------------------------------------ building blocks
function id(r, ctx, reg, { tag = false, type = 'id' } = {}) {
  const s = r.pos;
  const isTag = tag && r.peek() === '#';
  if (r.peek() === '#' && !tag) r.fail('A #tag does not work here');
  if (isTag) r.pos++;
  const upper = r.text.slice(r.pos).match(/^[0-9A-Za-z_\-./:]+/)?.[0] || '';
  const word = r.while(ID);
  const lookup = isTag ? `tag/${reg}` : reg;
  if (reg) ctx.hint(s, r.pos, () => [...ctx.reg.list(reg, ctx.v.index), ...(tag ? ctx.reg.list(`tag/${reg}`, ctx.v.index).map((x) => `#${x}`) : [])], reg);
  if (upper.length > word.length) r.fail(`Ids are lower case: ${upper.toLowerCase()}`, s, s + upper.length, { replace: upper.toLowerCase() });
  if (!word) r.fail(reg ? `Missing ${/^[aeiou]/.test(nameOf(reg)) ? 'an' : 'a'} ${nameOf(reg)}` : 'Missing an id');
  if ((word.match(/:/g) || []).length > 1) r.fail('An id has only one :', s, r.pos);
  ctx.tok(isTag ? 'tag' : type, s, r.pos);
  if (reg) checkId(ctx, lookup, word, s, r.pos);
  return (isTag ? '#' : '') + word;
}
function number(r, ctx, { min, max, int = false, what = 'a number' } = {}) {
  const s = r.pos, w = r.while(/[0-9.\-+eE]/);
  if (!w) r.fail(r.done ? `Missing ${what}` : `Expected ${what} but found ${r.text.slice(s).match(/^\S+/)?.[0] ?? ''}`, s, s + (r.text.slice(s).match(/^\S+/)?.[0].length || 1));
  if (!/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(w) || (int && !/^-?\d+$/.test(w))) r.fail(int ? 'Expected a whole number' : 'Not a number', s, r.pos);
  const n = Number(w);
  if (min !== undefined && n < min) r.fail(`Must be ${min} or more`, s, r.pos);
  if (max !== undefined && n > max) r.fail(`Must be ${max} or less`, s, r.pos);
  ctx.tok('number', s, r.pos);
  return n;
}
function range(r, ctx, int) {
  const s = r.pos, w = r.while(/[0-9.\-+eE]/);
  const m = w.match(/^(-?\d*\.?\d+|-?\d+)?(\.\.)?(-?\d*\.?\d+|-?\d+)?$/);
  if (!w || !m || (!m[1] && !m[3])) r.fail('Expected a range such as 1..5', s, Math.max(r.pos, s + 1));
  if (int && /\d\.\d/.test(w.replace('..', ' '))) r.fail('This range needs whole numbers', s, r.pos);
  if (m[1] && m[3] && Number(m[1]) > Number(m[3])) r.fail('The range is backwards', s, r.pos);
  ctx.tok('number', s, r.pos);
}
function coords(r, ctx, n, { local = true, int = false } = {}) {
  const kinds = [];
  for (let k = 0; k < n; k++) {
    if (k) { if (r.peek() !== ' ') r.fail(`Position needs ${n} numbers`); r.pos++; }
    const s = r.pos, ch = r.peek();
    if (!ch || ch === ' ') { ctx.hint(s, r.end, () => (k ? ['~'] : [Array(n).fill('~').join(' '), ...(local && ctx.v.brigadier ? [Array(n).fill('^').join(' ')] : [])]), 'position'); r.fail(`Position needs ${n} numbers`); }
    if (ch === '~' || ch === '^') {
      if (ch === '^' && !ctx.v.brigadier) r.fail('^ positions need 1.13 or newer', s, s + 1, { code: 'version' });
      if (ch === '^' && !local) r.fail('^ does not work here', s, s + 1);
      r.pos++; kinds.push(ch);
      if (/[-+.\d]/.test(r.peek())) r.while(/[0-9.\-+]/);
      if (k === 0) ctx.hint(s, r.pos, () => [Array(n).fill(ch).join(' ')], 'position');
    } else { kinds.push('n'); number(r, { ...ctx, tok: () => {} }, { int, what: `a coordinate (${k + 1} of ${n})` }); }
    const w = r.text.slice(s, r.pos).replace(/^[~^]/, '');
    if (w && !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(w)) r.fail('Not a coordinate', s, r.pos);
    if (r.peek() && r.peek() !== ' ') r.fail('Not a coordinate', s, r.pos + 1);
    ctx.tok(ch === '~' || ch === '^' ? 'rel' : 'number', s, r.pos);
  }
  if (kinds.includes('^') && kinds.some((k) => k !== '^')) r.fail('^ cannot be mixed with ~ or plain numbers');
}
const value = (r, ctx, mode = ctx.v.snbt) => parseValue(r, mode, { token: ctx.tok, single: ctx.v.singleQuotes, quoteOnly: ctx.v.escapes === 'quote-only' });
function nbt(r, ctx) {
  if (r.peek() !== '{') r.fail('NBT starts with {');
  const summoned = /(^|[\s/])summon( \S+){4} $/.test(ctx.text?.slice(0, r.pos) || '');
  const n = value(r, ctx);
  blockStateKeys(n, ctx);
  if (summoned) entityKeys(n, ctx);
  return n;
}
/** Keys of an entity's own data that came with a version: [new, since, what it was before]. */
const ENTITY_KEYS = [
  ['attributes', '1.21', ['Attributes']],
  ['equipment', '1.21.5', ['ArmorItems', 'HandItems', 'body_armor_item', 'SaddleItem']],
  ['drop_chances', '1.21.5', ['ArmorDropChances', 'HandDropChances']],
  ['fall_distance', '1.21.5', ['FallDistance']],
];
/** The game skips a key it does not know without a word: the mob appears, but bare-handed or with its usual health. */
function entityKeys(n, ctx) {
  if (n.k !== 'compound') return;
  const say = (s, k, message, code = 'version') => ctx.issue(s, s + k.length + (/["']/.test(ctx.text[s]) ? 2 : 0), message, { code, severity: 'warning' });
  for (const [k, x, s] of n.entries) {
    for (const [now, since, before] of ENTITY_KEYS) {
      if (k === now && !ctx.v.since(since)) say(s, k, `${k} needs ${since}. Before that it is ${before.slice(0, 2).join(' and ')}`);
      if (before.includes(k) && ctx.v.since(since)) say(s, k, `${k} became ${now} in ${since}`);
    }
    if (k === 'attributes' && x.k === 'list' && ctx.v.since('1.21')) for (const a of x.items) { const id = field(a, 'id'); if (id?.k === 'string') checkId({ ...ctx, issue: (from, to, message, extra) => ctx.issue(from, to, message, { ...extra, severity: 'warning' }) }, 'attribute', id.v, id.s, id.e); }
    if (k === 'CustomName') {
      if (ctx.v.text === 'json' && x.k !== 'string') say(s, k, 'CustomName is a quoted JSON string before 1.21.5', 'text');
      if (ctx.v.text === 'snbt' && x.k === 'string' && /^\s*(\{.*\}|\[.*\]|".*")\s*$/s.test(x.v)) say(s, k, 'Since 1.21.5 this shows the JSON itself. Write CustomName without the outer quotes', 'text');
    }
    if (k === 'Passengers' && x.k === 'list') x.items.forEach((y) => entityKeys(y, ctx));
  }
}
/** {Name:…} inside a block state became {id:…} in 26.3, everywhere entities carry blocks. */
function blockStateKeys(n, ctx) {
  if (n.k === 'list') n.items.forEach((x) => blockStateKeys(x, ctx));
  if (n.k !== 'compound') return;
  for (const [k, x] of n.entries) {
    if (/^(BlockState|block_state|carriedBlockState|inBlockState|DisplayState)$/.test(k)) {
      if (x.k === 'compound') {
        const wrong = x.entries.find(([f]) => (ctx.v.blockState === 'id' ? f === 'Name' : f === 'id'));
        if (wrong) ctx.issue(wrong[2], wrong[2] + wrong[0].length, ctx.v.blockState === 'id' ? 'Name became id in 26.3' : 'id needs 26.3. Before that it is Name', { code: 'version', replace: ctx.v.blockState === 'id' ? 'id' : 'Name' });
      } else if (x.k === 'string' && ctx.v.blockState === 'Name') ctx.issue(x.s, x.e, `A plain block id here needs 26.3. Before that it is {Name:"${x.v}"}`, { code: 'version' });
    } else blockStateKeys(x, ctx);
  }
}
function oneOf(r, ctx, list, what, re = /[A-Za-z0-9_.*%=<>+\-/]/) {
  const s = r.pos, w = r.while(re);
  ctx.hint(s, r.pos, () => list, what);
  if (!list.includes(w)) r.fail(w ? `${w} is not ${what}` : `Missing ${what}`, s, Math.max(r.pos, s + 1), w && nearest(list, w) ? { replace: nearest(list, w) } : undefined);
  ctx.tok('keyword', s, r.pos);
  return w;
}

// --------------------------------------------------------------------------------------------- selectors
const NEW_KEYS = ['advancements', 'distance', 'dx', 'dy', 'dz', 'gamemode', 'level', 'limit', 'name', 'nbt', 'predicate', 'scores', 'sort', 'tag', 'team', 'type', 'x', 'x_rotation', 'y', 'y_rotation', 'z'];
const OLD_KEYS = { x: 0, y: 0, z: 0, r: 0, rm: 0, m: 0, c: 0, l: 0, lm: 0, name: 0, team: '1.5.1', type: '1.8', dx: '1.8', dy: '1.8', dz: '1.8', rx: '1.8', rxm: '1.8', ry: '1.8', rym: '1.8', tag: '1.9' };
const OLD_TO_NEW = { r: 'distance', rm: 'distance', c: 'limit', m: 'gamemode', l: 'level', lm: 'level', rx: 'x_rotation', rxm: 'x_rotation', ry: 'y_rotation', rym: 'y_rotation' };

function selector(r, ctx, { players = false, single = false } = {}) {
  const s = r.pos; r.pos++;
  const L = r.next();
  const vars = ['p', 'a', 'r', ...(ctx.v.since('1.8') ? ['e'] : []), ...(ctx.v.selfSelector ? ['s'] : []), ...(ctx.v.nearestSelector ? ['n'] : [])];
  ctx.hint(s, r.pos, () => vars.map((x) => `@${x}`), 'selector');
  if (!L || !vars.includes(L)) {
    const since = { e: '1.8', s: '1.12', n: '1.21' }[L];
    r.fail(since ? `@${L} needs ${since} or newer` : `@${L || ''} is not a selector`, s, r.pos, since ? { code: 'version' } : undefined);
  }
  ctx.tok('selector', s, r.pos);
  let limit = 'prsn'.includes(L) ? 1 : Infinity, onlyPlayers = 'par'.includes(L);
  if (r.peek() === '[') {
    const open = r.pos; r.pos++; ctx.tok('brace', open, r.pos);
    r.ws();
    while (r.peek() !== ']') {
      const ks = r.pos, k = r.while(/[A-Za-z0-9_.]/);
      ctx.hint(ks, r.pos, () => (ctx.v.brigadier ? NEW_KEYS.filter((x) => x !== 'predicate' || ctx.v.since('1.15')) : Object.keys(OLD_KEYS).filter((x) => !OLD_KEYS[x] || ctx.v.since(OLD_KEYS[x]))).map((x) => `${x}=`), 'selector option');
      if (r.done) r.fail('Missing ] to close the selector', open, open + 1);
      if (!k) r.fail(`Unexpected ${r.peek()} in the selector`);
      if (ctx.v.brigadier) {
        if (!NEW_KEYS.includes(k)) r.fail(OLD_TO_NEW[k] ? `${k}= became ${OLD_TO_NEW[k]}= in 1.13` : /^score_/.test(k) ? 'score_… became scores={…} in 1.13' : `Selectors have no option called ${k}`, ks, r.pos, { code: 'version' });
        if (k === 'predicate' && !ctx.v.since('1.15')) r.fail('predicate= needs 1.15 or newer', ks, r.pos, { code: 'version' });
      } else if (!(k in OLD_KEYS) && !/^score_./.test(k)) {
        r.fail(NEW_KEYS.includes(k) ? `${k}= needs 1.13 or newer` : `Selectors have no option called ${k}`, ks, r.pos, { code: 'version' });
      } else if (OLD_KEYS[k] && !ctx.v.since(OLD_KEYS[k])) ctx.issue(ks, r.pos, `${k}= needs ${OLD_KEYS[k]} or newer`, { code: 'version' });
      ctx.tok('key', ks, r.pos);
      r.ws(); r.need('=', `after ${k}`); r.ws();
      const found = option(r, ctx, k);
      if (k === 'limit' || k === 'c') limit = Math.abs(found);
      if (k === 'type' && /^(minecraft:)?(player|Player)$/.test(found)) onlyPlayers = true;
      r.ws();
      if (r.eat(',')) { r.ws(); continue; }
      if (r.peek() !== ']') r.fail(r.done ? 'Missing ] to close the selector' : `Expected , or ] but found ${r.peek()}`, r.done ? open : r.pos, r.done ? open + 1 : r.pos + 1);
    }
    r.pos++; ctx.tok('brace', r.pos - 1, r.pos);
  }
  if (single && limit > 1) ctx.issue(s, r.pos, 'Only one entity is allowed here. Add limit=1', { code: 'single' });
  if (players && !onlyPlayers && L !== 's') ctx.issue(s, r.pos, 'Only players are allowed here', { code: 'players' });
  return `@${L}`;
}
function option(r, ctx, k) {
  const s = r.pos;
  const neg = () => { if (r.peek() === '!') { r.pos++; ctx.tok('sign', r.pos - 1, r.pos); r.ws(); } };
  const text = (re = /[^,\]\s]/) => { const a = r.pos; if (/["']/.test(r.peek()) && ctx.v.brigadier) { const q = quoted(r, ctx.v.snbt, { single: true }); ctx.tok('string', a, r.pos); return q; } const w = r.while(re); ctx.tok('string', a, r.pos); return w; };
  switch (k) {
    case 'x': case 'y': case 'z': case 'dx': case 'dy': case 'dz': return number(r, ctx);
    case 'r': case 'rm': case 'l': case 'lm': case 'rx': case 'rxm': case 'ry': case 'rym': case 'c': return number(r, ctx, { int: true });
    case 'limit': return number(r, ctx, { int: true, min: 1 });
    case 'distance': case 'x_rotation': case 'y_rotation': return range(r, ctx);
    case 'level': return range(r, ctx, true);
    case 'sort': return oneOf(r, ctx, SORTS, 'a sort order', /[a-z]/);
    case 'gamemode': neg(); return oneOf(r, ctx, MODES, 'a game mode', /[a-z]/);
    case 'm': return text();
    case 'type': neg(); if (!ctx.v.since('1.11')) return id11(r, ctx); if (!ctx.v.since('1.14')) { const p = r.text.slice(r.pos).match(/^(minecraft:)?player(?=[\],\s])/); if (p) { ctx.tok('id', r.pos, r.pos + p[0].length); r.pos += p[0].length; return p[0]; } }   // players can be asked for, but are not on the list before 1.14
      return id(r, ctx, 'entity_type', { tag: ctx.v.brigadier });
    case 'predicate': neg(); return id(r, ctx, null);
    case 'nbt': neg(); return nbt(r, ctx);
    case 'scores': return map(r, ctx, () => range(r, ctx, true));
    case 'advancements': return map(r, ctx, () => (r.peek() === '{' ? map(r, ctx, () => oneOf(r, ctx, ['true', 'false'], 'true or false', /[a-z]/)) : oneOf(r, ctx, ['true', 'false'], 'true or false', /[a-z]/)));
    default: if (/^score_/.test(k)) return number(r, ctx, { int: true }); neg(); return text(ctx.v.brigadier ? /[0-9A-Za-z_\-.+]/ : /[^,\]]/);
  }
  function id11() { const a = r.pos, w = r.while(/[A-Za-z]/); ctx.hint(a, r.pos, () => ctx.reg.list('entity_type', ctx.v.index), 'entity'); ctx.tok('id', a, r.pos); if (w !== 'Player') checkId(ctx, 'entity_type', w, a, r.pos); return w; }
}
function map(r, ctx, read) {
  const open = r.pos; r.need('{'); ctx.tok('brace', open, r.pos); r.ws();
  while (r.peek() !== '}') {
    const s = r.pos, k = r.while(/[0-9A-Za-z_\-.+:/#]/);
    if (!k) r.fail(r.done ? 'Missing }' : `Unexpected ${r.peek()}`, r.done ? open : r.pos, r.done ? open + 1 : r.pos + 1);
    ctx.tok('key', s, r.pos); r.ws(); r.need('='); r.ws(); read(); r.ws();
    if (!r.eat(',') && r.peek() !== '}') r.fail('Expected , or }'); r.ws();
  }
  r.pos++; ctx.tok('brace', r.pos - 1, r.pos);
}
function entity(r, ctx, p) {
  if (r.peek() === '@') return selector(r, ctx, { players: p.type === 'players', single: p.amount === 'single' });
  const s = r.pos, w = r.while(/[^ \t\r\n]/);
  ctx.hint(s, r.pos, () => ['@a', '@p', '@r', ...(ctx.v.since('1.8') ? ['@e'] : []), ...(ctx.v.selfSelector ? ['@s'] : []), ...(ctx.v.nearestSelector ? ['@n'] : [])], 'target');
  if (!w) r.fail('Missing a target');
  if (/^[0-9a-fA-F]+(-[0-9a-fA-F]+){4}$/.test(w)) ctx.tok('number', s, r.pos);
  else if (/^[A-Za-z0-9_]{1,16}$/.test(w)) ctx.tok('name', s, r.pos);
  else r.fail(`${w} is not a player name or selector`, s, r.pos);
  return w;
}

// ----------------------------------------------------------------------------------------- blocks and items
function block(r, ctx, { tag = false } = {}) {
  const s = r.pos, name = id(r, ctx, 'block', { tag }).replace(/^#?minecraft:/, '');
  if (r.peek() === '[') {
    const states = name.startsWith('#') || tag && r.text[s] === '#' ? undefined : ctx.states.get(name, ctx.v.index);
    const known = ctx.reg.has('block', name, ctx.v.index) === true;
    r.pos++; ctx.tok('brace', r.pos - 1, r.pos); r.ws();
    const used = new Set();
    while (r.peek() !== ']') {
      const ks = r.pos, k = r.while(/[a-z_0-9]/);
      ctx.hint(ks, r.pos, () => Object.keys(states || {}).filter((x) => !used.has(x)).map((x) => `${x}=`), 'block state');
      if (!k) r.fail(r.done ? 'Missing ] after the block states' : `Unexpected ${r.peek()}`);
      ctx.tok('key', ks, r.pos);
      if (known && states !== undefined && !states?.[k]) ctx.issue(ks, r.pos, states ? `${name} has no state called ${k}` : `${name} has no block states`, { code: 'state' });
      used.add(k); r.ws(); r.need('=', `after ${k}`); r.ws();
      const vs = r.pos, val = r.while(/[a-z_0-9]/);
      ctx.hint(vs, r.pos, () => states?.[k] || [], 'state value');
      ctx.tok('string', vs, r.pos);
      if (states?.[k] && !states[k].includes(val)) ctx.issue(vs, Math.max(r.pos, vs + 1), `${k} is one of ${states[k].join(', ')}`, { code: 'state' });
      r.ws(); if (r.eat(',')) { r.ws(); continue; }
      if (r.peek() !== ']') r.fail(r.done ? 'Missing ] after the block states' : 'Expected , or ]');
    }
    r.pos++; ctx.tok('brace', r.pos - 1, r.pos);
  }
  if (r.peek() === '{') nbt(r, ctx);
  return name;
}
function item(r, ctx, { predicate = false } = {}) {
  const s = r.pos;
  if (predicate && r.peek() === '*' && ctx.v.items === 'components') { r.pos++; ctx.tok('keyword', s, r.pos); } else id(r, ctx, 'item', { tag: predicate });
  if (ctx.v.items === 'components') {
    if (r.peek() === '{') r.fail('Items use [components] instead of {NBT} since 1.20.5', r.pos, r.end, { code: 'version' });
    if (r.peek() === '[') components(r, ctx, predicate);
  } else {
    if (r.peek() === '[') r.fail('Item [components] need 1.20.5 or newer', r.pos, r.end, { code: 'version' });
    if (r.peek() === '{') nbt(r, ctx);
  }
}
function components(r, ctx, predicate) {
  const open = r.pos; r.pos++; ctx.tok('brace', open, r.pos); r.ws();
  while (r.peek() !== ']') {
    if (r.done) r.fail('Missing ] after the components', open, open + 1);
    if (r.eat('!')) { ctx.tok('sign', r.pos - 1, r.pos); r.ws(); }
    const s = r.pos, name = r.while(ID);
    ctx.hint(s, r.pos, () => ctx.reg.list('data_component_type', ctx.v.index).map((x) => (predicate ? x : `${x}=`)), 'data_component_type');
    if (!name) r.fail(r.done ? 'Missing ] after the components' : `Unexpected ${r.peek()}`, r.done ? open : r.pos, r.done ? open + 1 : r.pos + 1);
    ctx.tok('key', s, r.pos);
    if (!(predicate && /^(minecraft:)?count$/.test(name))) checkId(ctx, 'data_component_type', name, s, r.pos);
    r.ws();
    if (r.eat('=') || (predicate && r.eat('~'))) { r.ws(); const v = value(r, ctx); textCheck(ctx, name, v); }
    r.ws();
    if (r.eat(',') || (predicate && r.eat('|'))) { r.ws(); continue; }
    if (r.peek() !== ']') r.fail(r.done ? 'Missing ] after the components' : `Expected , or ] but found ${r.peek()}`, r.done ? open : r.pos, r.done ? open + 1 : r.pos + 1);
  }
  r.pos++; ctx.tok('brace', r.pos - 1, r.pos);
}
/** custom_name, item_name and lore hold text: a JSON string up to 1.21.4, SNBT after. */
function textCheck(ctx, name, node) {
  const bare = name.replace('minecraft:', '');
  if (bare === 'custom_model_data') {
    const fields = ctx.v.since('1.21.4');
    if (fields && node.k === 'number') ctx.issue(node.s, node.e, `Since 1.21.4 this is written {floats:[${node.v}]}`, { code: 'version' });
    if (!fields && node.k === 'compound') ctx.issue(node.s, node.e, 'Before 1.21.4 this is a plain number', { code: 'version' });
  }
  const list = bare === 'lore' && node.k === 'list' ? node.items : ['custom_name', 'item_name'].includes(bare) ? [node] : [];
  for (const n of list) {
    if (ctx.v.text === 'json') {
      if (n.k !== 'string') ctx.issue(n.s, n.e, `${bare} is a quoted JSON string before 1.21.5`, { code: 'text' });
      else if (!/^\s*["{[]/.test(n.v)) ctx.issue(n.s, n.e, `${bare} needs JSON inside the quotes, such as '"Name"'`, { code: 'text' });
    } else if (n.k === 'string' && /^\s*(\{.*\}|\[.*\]|".*")\s*$/s.test(n.v)) ctx.issue(n.s, n.e, `Since 1.21.5 this shows the JSON itself. Write ${bare} without the outer quotes`, { code: 'text', severity: 'warning' });
    else textKeys(n, ctx);
  }
}

// -------------------------------------------------------------------------------------------------- text
const EVENT_KEYS = { clickEvent: 'click_event', hoverEvent: 'hover_event' };
/** Names inside a text component that changed in 1.21.5. */
export function textKeys(n, ctx) {
  if (n.k === 'list') return n.items.forEach((x) => textKeys(x, ctx));
  if (n.k !== 'compound') return;
  for (const [k, x, s] of n.entries) {
    const old = EVENT_KEYS[k], back = Object.keys(EVENT_KEYS).find((o) => EVENT_KEYS[o] === k);
    if (old && ctx.v.text === 'snbt') ctx.issue(s, s + k.length + (ctx.text?.[s] === '"' ? 2 : 0), `${k} became ${old} in 1.21.5`, { code: 'text' });
    if (back && ctx.v.text === 'json') ctx.issue(s, s + k.length + 2, `${k} needs 1.21.5. Before that it is ${back}`, { code: 'text' });
    if (k === 'color' && x.k === 'string' && x.v.startsWith('#') && !ctx.v.since('1.16')) ctx.issue(x.s, x.e, `Colours like ${x.v} need 1.16. Before that the text keeps its usual colour`, { code: 'version', severity: 'warning' });
    if (['extra', 'with', 'separator'].includes(k)) textKeys(x, ctx);
    if (k === 'hoverEvent' || k === 'hover_event') { const c = field(x, 'contents') || field(x, 'value'); if (c) textKeys(c, ctx); }
  }
}
function component(r, ctx) {
  if (r.done) r.fail(ctx.v.text === 'json' ? 'Missing text, such as {"text":"Hello"}' : 'Missing text, such as {text:"Hello"}');
  const n = value(r, ctx, ctx.v.text === 'json' ? 'json' : 'extended');
  if (ctx.v.text === 'snbt' && n.k === 'string' && n.quoted === false && /\s/.test(r.peek())) r.fail('Text with spaces needs quotes', n.s, r.end);
  textKeys(n, ctx);
  return n;
}
function greedy(r, ctx) {
  const s = r.pos;
  if (r.done) r.fail('Missing text');
  for (const m of r.text.slice(s, r.end).matchAll(/@[a-z](?=[\s[.,!?]|$)/g)) ctx.tok('selector', s + m.index, s + m.index + 2);
  r.rest(); ctx.tok('text', s, r.pos);
}

// ------------------------------------------------------------------------------------------------ particles
const PARTICLE_ARGS = { dust: 'nnnn', dust_color_transition: 'nnnnnnn', block: 'b', falling_dust: 'b', block_marker: 'b', dust_pillar: 'b', item: 'i', sculk_charge: 'n', shriek: 'n', vibration: 'nnnn' };
function particle(r, ctx) {
  const name = id(r, ctx, 'particle_type').replace('minecraft:', '');
  if (ctx.v.items === 'components') { if (r.peek() === '{') nbt(r, ctx); return; }
  for (const kind of name === 'vibration' && !ctx.v.since('1.19') ? 'nnnnnnn' : PARTICLE_ARGS[name] || '') {
    if (!r.eat(' ')) r.fail(kind === 'b' ? `${name} needs a block after it` : kind === 'i' ? 'item needs an item after it' : `${name} needs ${name === 'vibration' ? 'the place it flies to and a time' : /dust/.test(name) ? 'numbers (red green blue size)' : 'a number'} after it`);
    if (kind === 'b') block(r, ctx); else if (kind === 'i') item(r, ctx); else number(r, ctx);
  }
}
function nbtPath(r, ctx) {
  const s = r.pos;
  let n = 0;
  while (!r.done && r.peek() !== ' ') {
    if (r.peek() === '[') { r.pos++; if (r.peek() === '{') value(r, ctx); else r.while(/[-0-9]/); r.need(']'); } else if (r.peek() === '{') value(r, ctx);
    else if (/["']/.test(r.peek())) quoted(r, ctx.v.snbt, { single: true });
    else if (n && r.peek() === '.') r.pos++;
    else { const a = r.pos; r.while(/[^\s"'[\].{}]/); if (r.pos === a) r.fail('Not an NBT path'); ctx.tok('key', a, r.pos); }
    n++;
  }
  if (r.pos === s) r.fail('Missing an NBT path');
}
function slot(r, ctx, list) {
  const s = r.pos, w = r.while(/[^ \t\r\n]/);
  ctx.hint(s, r.pos, () => list, 'slot');
  if (!w) r.fail('Missing a slot, such as weapon.mainhand');
  if (w.startsWith('slot.')) r.fail(`Slots lost their slot. prefix in 1.13`, s, r.pos, { replace: w.slice(5) });
  if (!/^(armor|weapon|container|hotbar|inventory|enderchest|horse|villager|player|mob|saddle|contents)(\.[a-z0-9*.]+)?$/.test(w)) r.fail(`There is no slot called ${w}`, s, r.pos, nearest(list, w) ? { replace: nearest(list, w) } : undefined);
  ctx.tok('keyword', s, r.pos);
}
const inline = (reg) => (r, ctx) => (/[{[]/.test(r.peek()) ? value(r, ctx) : id(r, ctx, reg));
const word = (what, type = 'name', re = /[^ \t\r\n]/) => (r, ctx) => { const s = r.pos, w = r.while(re); if (!w) r.fail(`Missing ${what}`); ctx.tok(type, s, r.pos); return w; };
const objective = (r, ctx) => { const s = r.pos, w = r.while(/[0-9A-Za-z_\-.+]/); ctx.hint(s, r.pos, () => ctx.names?.objectives || [], 'objective'); if (!w) r.fail('Missing a scoreboard objective'); ctx.tok('name', s, r.pos); };
const holder = (r, ctx, p) => {
  if (r.peek() === '@') return selector(r, ctx, { single: p.amount === 'single' });
  const s = r.pos, w = r.while(/[^ \t\r\n]/);
  ctx.hint(s, r.pos, () => ['@s', '@a', '@p', '@e', '*', ...(ctx.names?.holders || [])], 'score holder');
  if (!w) r.fail('Missing a player, selector or #name');
  ctx.tok('name', s, r.pos);
};
const resource = (tag) => (r, ctx, p) => id(r, ctx, p.registry.replace('minecraft:', ''), { tag });

// ------------------------------------------------------------------------------------------------- the table
export const PARSERS = {
  'brigadier:bool': (r, ctx) => oneOf(r, ctx, ['true', 'false'], 'true or false', /[A-Za-z]/),
  'brigadier:integer': (r, ctx, p) => number(r, ctx, { ...p, int: true, what: 'a whole number' }),
  'brigadier:long': (r, ctx, p) => number(r, ctx, { ...p, int: true, what: 'a whole number' }),
  'brigadier:float': (r, ctx, p) => number(r, ctx, p),
  'brigadier:double': (r, ctx, p) => number(r, ctx, p),
  'brigadier:string': (r, ctx, p) => {
    if (p.type === 'greedy') return greedy(r, ctx);
    const s = r.pos;
    if (p.type === 'phrase' && /["']/.test(r.peek())) { quoted(r, 'strict', { single: true }); ctx.tok('string', s, r.pos); return; }
    const w = r.while(/[0-9A-Za-z_\-.+]/); if (!w) r.fail('Missing a word'); ctx.tok('name', s, r.pos); return w;
  },
  'minecraft:entity': entity,
  'minecraft:game_profile': (r, ctx) => entity(r, ctx, { type: 'players', amount: 'multiple' }),
  'minecraft:score_holder': holder,
  'minecraft:block_pos': (r, ctx) => coords(r, ctx, 3, { int: true }),
  'minecraft:vec3': (r, ctx) => coords(r, ctx, 3),
  'minecraft:column_pos': (r, ctx) => coords(r, ctx, 2, { local: false, int: true }),
  'minecraft:vec2': (r, ctx) => coords(r, ctx, 2),
  'minecraft:rotation': (r, ctx) => coords(r, ctx, 2, { local: false }),
  'minecraft:angle': (r, ctx) => coords(r, ctx, 1, { local: false }),
  'minecraft:block_state': (r, ctx) => block(r, ctx),
  'minecraft:block_predicate': (r, ctx) => block(r, ctx, { tag: true }),
  'minecraft:item_stack': (r, ctx) => item(r, ctx),
  'minecraft:item_predicate': (r, ctx) => item(r, ctx, { predicate: true }),
  'minecraft:component': component,
  'minecraft:style': component,
  'minecraft:message': greedy,
  'minecraft:nbt_compound_tag': nbt,
  'minecraft:nbt': nbt,
  'minecraft:nbt_tag': (r, ctx) => { if (r.done) r.fail('Missing a value'); value(r, ctx); },
  'minecraft:nbt_path': nbtPath,
  'minecraft:objective': objective,
  'minecraft:objective_criteria': (r, ctx) => { const s = r.pos, w = r.while(/[^ \t\r\n]/); ctx.hint(s, r.pos, () => CRITERIA, 'criterion'); if (!w) r.fail('Missing a criterion, such as dummy'); if (!CRITERIA.slice(0, 11).includes(w) && !/^(teamkill|killedByTeam)\.[a-z_]+$/.test(w) && !/^[a-z0-9_.-]+:[a-z0-9_.\-/]+$/i.test(w)) r.fail(`${w} is not a criterion`, s, r.pos, nearest(CRITERIA, w) ? { replace: nearest(CRITERIA, w) } : undefined); ctx.tok('keyword', s, r.pos); },
  'minecraft:operation': (r, ctx) => oneOf(r, ctx, ['=', '+=', '-=', '*=', '/=', '%=', '<', '>', '><'], 'an operation', /[^ \t\r\n]/),
  'minecraft:particle': particle,
  'minecraft:scoreboard_slot': (r, ctx) => oneOf(r, ctx, ['list', 'sidebar', ...(ctx.v.since('1.20.2') ? ['below_name'] : ['belowName']), ...COLORS.map((c) => `sidebar.team.${c}`)], 'a display slot'),
  'minecraft:swizzle': (r, ctx) => { const s = r.pos, w = r.while(/[a-z]/); ctx.hint(s, r.pos, () => ['xyz', 'xz', 'y', 'x', 'z', 'xy', 'yz'], 'axes'); if (!/^(?!.*(.).*\1)[xyz]{1,3}$/.test(w)) r.fail('Expected axes such as xz', s, Math.max(r.pos, s + 1)); ctx.tok('keyword', s, r.pos); },
  'minecraft:team': word('a team', 'name', /[0-9A-Za-z_\-.+]/),
  'minecraft:item_slot': (r, ctx) => slot(r, ctx, SLOTS),
  'minecraft:item_slots': (r, ctx) => slot(r, ctx, [...SLOTS, 'armor.*', 'container.*', 'hotbar.*', 'inventory.*', 'weapon.*']),
  'minecraft:slot_source': (r, ctx) => (/[{[]/.test(r.peek()) ? value(r, ctx) : PARSERS['minecraft:item_slots'](r, ctx)),
  'minecraft:swing_animation': (r, ctx) => (/[{[]/.test(r.peek()) ? value(r, ctx) : word('an animation', 'keyword')(r, ctx)),
  'minecraft:context_int_provider': (r, ctx) => (/[{[]/.test(r.peek()) ? value(r, ctx) : /[-\d]/.test(r.peek()) ? number(r, ctx) : id(r, ctx, null)),
  'minecraft:context_float_provider': (r, ctx) => (/[{[]/.test(r.peek()) ? value(r, ctx) : /[-\d.]/.test(r.peek()) ? number(r, ctx) : id(r, ctx, null)),
  'minecraft:resource_location': (r, ctx, p, name) => id(r, ctx, ({ sound: 'sound_event' })[name] || null),
  'minecraft:function': (r, ctx) => id(r, ctx, null, { tag: true }),
  'minecraft:dimension': (r, ctx) => { const s = r.pos; ctx.hint(s, s + r.text.slice(s).match(/^\S*/)[0].length, () => ['overworld', 'the_nether', 'the_end'], 'dimension'); id(r, ctx, null); },
  'minecraft:entity_anchor': (r, ctx) => oneOf(r, ctx, ['eyes', 'feet'], 'eyes or feet', /[a-z]/),
  'minecraft:entity_summon': (r, ctx) => id(r, ctx, 'entity_type'),
  'minecraft:mob_effect': (r, ctx) => id(r, ctx, 'mob_effect'),
  'minecraft:item_enchantment': (r, ctx) => id(r, ctx, 'enchantment'),
  'minecraft:int_range': (r, ctx) => range(r, ctx, true),
  'minecraft:float_range': (r, ctx) => range(r, ctx),
  'minecraft:gamemode': (r, ctx) => oneOf(r, ctx, MODES, 'a game mode', /[a-z]/),
  'minecraft:time': (r, ctx, p) => { number(r, ctx, { min: p.min ?? undefined, what: 'a time such as 10s or 200' }); if (/[dst]/.test(r.peek())) { r.pos++; ctx.tok('number', r.pos - 1, r.pos); } },
  'minecraft:color': (r, ctx) => oneOf(r, ctx, [...COLORS, 'reset'], 'a colour', /[a-z_]/),
  'minecraft:team_color': (r, ctx) => oneOf(r, ctx, [...COLORS, 'reset'], 'a colour', /[a-z_]/),
  'minecraft:hex_color': (r, ctx) => { const s = r.pos, w = r.while(/[^ \t\r\n]/); if (!/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(w)) r.fail('Expected a hex colour such as FF8800', s, Math.max(r.pos, s + 1)); ctx.tok('number', s, r.pos); },
  'minecraft:template_mirror': (r, ctx) => oneOf(r, ctx, ['none', 'front_back', 'left_right'], 'a mirror'),
  'minecraft:template_rotation': (r, ctx) => oneOf(r, ctx, ['none', 'clockwise_90', '180', 'counterclockwise_90'], 'a rotation'),
  'minecraft:heightmap': (r, ctx) => oneOf(r, ctx, ['world_surface', 'motion_blocking', 'motion_blocking_no_leaves', 'ocean_floor'], 'a heightmap'),
  'minecraft:uuid': (r, ctx) => { const s = r.pos, w = r.while(/[0-9a-fA-F-]/); if (!/^[0-9a-fA-F]+(-[0-9a-fA-F]+){4}$/.test(w)) r.fail('Expected a UUID', s, Math.max(r.pos, s + 1)); ctx.tok('number', s, r.pos); },
  'minecraft:resource': resource(false), 'minecraft:resource_key': resource(false),
  'minecraft:resource_or_tag': resource(true), 'minecraft:resource_or_tag_key': resource(true),
  'minecraft:resource_selector': (r, ctx) => word('a pattern', 'id')(r, ctx),
  'minecraft:loot_table': inline('loot_table'), 'minecraft:loot_predicate': inline(null), 'minecraft:loot_modifier': inline(null),
  'minecraft:dialog': inline(null), 'minecraft:feature': inline('worldgen/configured_feature'),

  // ---- 1.4.2 – 1.12.2 ----
  'legacy:player': (r, ctx) => (r.peek() === '@' ? selector(r, ctx) : word('a player')(r, ctx)),
  'legacy:entity': (r, ctx) => { if (r.peek() === '@') return selector(r, ctx); const s = r.pos; ctx.hint(s, s + r.text.slice(s).match(/^\S*/)[0].length, () => ['@p', '@a', '@r', ...(ctx.v.since('1.8') ? ['@e'] : []), ...(ctx.v.selfSelector ? ['@s'] : [])], 'target'); if (/[~^\d-]/.test(r.peek()) && !/^[0-9a-f]+-/i.test(r.text.slice(s))) r.fail('Expected a player or selector'); return word('a target')(r, ctx); },
  'legacy:score_holder': (r, ctx) => holder(r, ctx, {}),
  'legacy:item': (r, ctx) => legacyId(r, ctx, 'item'),
  'legacy:block': (r, ctx) => legacyId(r, ctx, 'block'),
  'legacy:block_data': (r, ctx) => { const s = r.pos, w = r.while(/[^ \t\r\n]/); if (!/^(-?\d+|\*|[a-z_]+(=[a-z0-9_]+(,[a-z_]+=[a-z0-9_]+)*)?)$/.test(w) || (/[a-z*]/.test(w) && (!ctx.v.since('1.11') || !/[=*]|^default$/.test(w)))) r.fail(ctx.v.since('1.11') ? 'Expected a data value or states such as facing=north' : 'Expected a data value (0-15)', s, Math.max(r.pos, s + 1)); ctx.tok('number', s, r.pos); },
  'legacy:nbt': (r, ctx) => nbt(r, ctx),
  'legacy:json': component,
  'legacy:int': (r, ctx) => number(r, ctx, { int: true, what: 'a whole number' }),
  'legacy:int_or_any': (r, ctx) => { if (r.peek() === '*') { r.pos++; ctx.tok('number', r.pos - 1, r.pos); } else number(r, ctx, { int: true }); },
  'legacy:xp': (r, ctx) => { const s = r.pos, w = r.while(/[^ \t\r\n]/); if (!/^-?\d+[lL]?$/.test(w)) r.fail('Expected an amount such as 100 or 5L', s, Math.max(r.pos, s + 1)); ctx.tok('number', s, r.pos); },
  'legacy:number': (r, ctx) => number(r, ctx),
  'legacy:bool': (r, ctx) => oneOf(r, ctx, ['true', 'false'], 'true or false', /[^ \t\r\n]/),
  'legacy:pos': (r, ctx) => coords(r, ctx, 3),
  'legacy:coord': (r, ctx) => coords(r, ctx, 1),
  'legacy:rotation': (r, ctx) => coords(r, ctx, 2),
  'legacy:word': word('a word'),
  'legacy:sound': (r, ctx) => { const s = r.pos, w = r.while(/[^ \t\r\n]/); ctx.hint(s, r.pos, () => ctx.reg.list('sound_event', ctx.v.index), 'sound'); if (!w) r.fail('Missing a sound'); ctx.tok('id', s, r.pos); checkId(ctx, 'sound_event', w.replace('minecraft:', ''), s, r.pos); },
  'legacy:greedy': greedy,
  'legacy:gamemode': (r, ctx) => oneOf(r, ctx, [...MODES.slice(0, ctx.v.since('1.8') ? 4 : 3), ...'0123'.slice(0, ctx.v.since('1.8') ? 4 : 3), 's', 'c', 'a', ...(ctx.v.since('1.8') ? ['sp'] : [])], 'a game mode', /[^ \t\r\n]/),
  'legacy:difficulty': (r, ctx) => oneOf(r, ctx, ['peaceful', 'easy', 'normal', 'hard', '0', '1', '2', '3', 'p', 'e', 'n', 'h'], 'a difficulty', /[^ \t\r\n]/),
  'legacy:gamerule': (r, ctx) => { const s = r.pos, w = r.while(/[^ \t\r\n]/); ctx.hint(s, r.pos, () => ctx.reg.list('game_rule', ctx.v.index), 'game rule'); if (!w) r.fail('Missing a game rule'); ctx.tok('keyword', s, r.pos); checkId(ctx, 'game_rule', w, s, r.pos); },
  'legacy:entity_type': (r, ctx) => { const s = r.pos, w = r.while(ctx.v.since('1.11') ? /[a-z_:]/ : /[A-Za-z]/); ctx.hint(s, r.pos, () => ctx.reg.list('entity_type', ctx.v.index), 'entity'); if (!w) r.fail('Missing an entity'); ctx.tok('id', s, r.pos); checkId(ctx, 'entity_type', w, s, r.pos); },
  'legacy:effect': (r, ctx) => legacyId(r, ctx, 'mob_effect', '1.8'),
  'legacy:enchantment': (r, ctx) => legacyId(r, ctx, 'enchantment', '1.8'),
  'legacy:particle': (r, ctx) => { const s = r.pos, w = r.while(/[^ \t\r\n]/); ctx.hint(s, r.pos, () => ctx.reg.list('particle_type', ctx.v.index), 'particle'); if (!w) r.fail('Missing a particle'); ctx.tok('id', s, r.pos); checkId(ctx, 'particle_type', w.replace(/_\d.*$/, ''), s, r.pos); },
  'legacy:clone_mode': (r, ctx) => oneOf(r, ctx, ['normal', 'move', 'force'], 'a clone mode', /[^ \t\r\n]/),
  'legacy:masked_mode': (r, ctx) => oneOf(r, ctx, ['all', 'masked'], 'all or masked', /[^ \t\r\n]/),
  'legacy:stat': (r, ctx) => oneOf(r, ctx, ['AffectedBlocks', 'AffectedEntities', 'AffectedItems', 'QueryResult', 'SuccessCount'], 'a statistic', /[^ \t\r\n]/),
  'legacy:operation': (r, ctx) => oneOf(r, ctx, ['=', '+=', '-=', '*=', '/=', '%=', '<', '>', '><'], 'an operation', /[^ \t\r\n]/),
};
/** Numeric ids always work before the flattening; names need the version that introduced them. */
function legacyId(r, ctx, reg, namesSince = '1.7.2') {
  const s = r.pos;
  if (/^\d+(\s|$)/.test(r.text.slice(s, r.end))) { r.while(/\d/); ctx.tok('number', s, r.pos); return; }
  if (!ctx.v.since(namesSince)) r.fail(`${nameOf(reg)[0].toUpperCase()}${nameOf(reg).slice(1)} names need ${namesSince}. Use the number instead`, s, s + Math.max(1, r.text.slice(s).match(/^\S*/)[0].length), { code: 'version' });
  id(r, ctx, reg);
  if (r.peek() === '[') r.fail('Block states go after a space, as data values, before 1.13', r.pos, r.end, { code: 'version' });
  if (r.peek() === '{') r.fail('NBT goes at the end of the command before 1.13', r.pos, r.end, { code: 'version' });
}

export { Reader, ParseError };

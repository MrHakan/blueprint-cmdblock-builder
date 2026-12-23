// Two independent ways to run a graph, for the tests:
//   meaning()  walks the cards and does what they say
//   simulate() runs the script the compiler wrote, command by command, like the game does
// They share nothing but the little world here, so a mistake in the compiler shows up as a difference.
import { parseScript } from '../core/script.js';

export const rng = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

export function world(seed = 1) {
  const names = ['Ann', 'Bob', 'Cid', 'Dot', 'Eve'];
  return { scores: new Map(), objectives: new Set(['v']), log: [], pick: rng(seed), ents: names.map((name, i) => ({ name, tags: new Set(['m', ...(i % 2 ? ['odd'] : ['even']), ...(i < 2 ? ['low'] : [])]), alive: true })) };
}
const get = (w, who, o) => w.scores.get(`${who.name ?? who}|${o}`);
const set = (w, who, o, n) => { if (!w.objectives.has(o)) return false; w.scores.set(`${who.name ?? who}|${o}`, n); return true; };
const inRange = (n, r) => { if (n === undefined) return false; if (!r.includes('..')) return n === Number(r); const [a, b] = r.split('..'); return (a === '' || n >= Number(a)) && (b === '' || n <= Number(b)); };

function select(w, sel, self) {
  if (!sel.startsWith('@')) return [sel];
  if (sel.startsWith('@a')) return [];                 // no players are online in the tests
  const opts = (sel.match(/\[(.*)\]/)?.[1] || '').split(',').filter(Boolean).map((o) => o.split(/=(.*)/));
  let list = sel.startsWith('@s') ? (self ? [self] : []) : w.ents.filter((e) => e.alive);
  for (const [k, x] of opts) if (k === 'tag') list = x[0] === '!' ? list.filter((e) => !e.tags.has(x.slice(1))) : list.filter((e) => e.tags.has(x)); else if (k === 'name') list = list.filter((e) => e.name === x);
  const limit = opts.find(([k]) => k === 'limit')?.[1];
  if (opts.some(([k, x]) => k === 'sort' && x === 'random')) { list = [...list]; const out = []; while (list.length && out.length < Number(limit ?? 99)) out.push(list.splice(Math.floor(w.pick() * list.length), 1)[0]); return out; }
  return limit ? list.slice(0, Number(limit)) : list;
}
/** The handful of commands the tests use. @returns whether it worked */
function act(w, cmd, self) {
  const t = cmd.split(' ');
  if (t[0] === 'say') { w.log.push(`${self?.name ?? '@'}: ${t.slice(1).join(' ')}`); return true; }
  if (t[0] === 'kill') { const l = select(w, t[1], self); l.forEach((e) => { e.alive = false; }); return l.length > 0; }
  if (t[0] === 'tag') { let n = 0; for (const e of select(w, t[1], self)) { const had = e.tags.has(t[3]); if (t[2] === 'add' ? !had : had) { n++; t[2] === 'add' ? e.tags.add(t[3]) : e.tags.delete(t[3]); } } return n > 0; }
  if (t[0] === 'scoreboard' && t[1] === 'objectives') { const had = w.objectives.has(t[3]); w.objectives.add(t[3]); return !had; }
  if (t[0] === 'scoreboard') { const l = select(w, t[3], self); let n = 0; for (const e of l) { const x = Number(t[5]); if (set(w, e, t[4], t[2] === 'set' ? x : (get(w, e, t[4]) ?? 0) + (t[2] === 'add' ? x : -x))) n++; } return n > 0; }
  throw new Error(`the test world does not know: ${cmd}`);
}
function holds(w, kind, what, self) {
  if (kind === 'entity') return select(w, what, self).length > 0;
  const [who, o, , r] = what.split(' '); const l = select(w, who, self); return l.length === 1 && inRange(get(w, l[0], o), r);
}

// ------------------------------------------------------------------------------------------ the script, as the game runs it
/** @param haltedStores whether "store success" writes 0 when a condition later in the command stops it */
export function simulate(script, w, { haltedStores = false } = {}) {
  const doc = parseScript(script);
  if (doc.problems.length) throw new Error(doc.problems[0].message);
  const command = (cmd, self) => (cmd.startsWith('execute ') ? execute(cmd.slice(8), self) : act(w, cmd, self));
  function execute(src, self) {
    const t = src.split(' '); let ctx = [{ self, stores: [] }], i = 0, last = false; const all = [];
    const write = (c, ok) => { for (const [who, o] of c.stores) for (const e of who) set(w, e, o, ok ? 1 : 0); };
    while (i < t.length) {
      const word = t[i++];
      if (word === 'as') { const s = t[i++]; ctx = ctx.flatMap((c) => select(w, s, c.self).map((e) => ({ ...c, self: e }))); last = false; } else if (word === 'at') { const s = t[i++]; ctx = ctx.flatMap((c) => select(w, s, c.self).map(() => c)); last = false; } else if (word === 'positioned') i += 3;
      else if (word === 'store') { i += 2; const s = t[i++], o = t[i++]; ctx = ctx.map((c) => ({ ...c, stores: [...c.stores, [select(w, s, c.self), o]] })); all.push(...ctx); } else if (word === 'if' || word === 'unless') {
        const kind = t[i++], n = kind === 'entity' ? 1 : 4, what = t.slice(i, i + n).join(' '); i += n;
        const pass = ctx.map((c) => holds(w, kind, what, c.self) === (word === 'if'));
        if (i >= t.length) { ctx.forEach((c, k) => write(c, pass[k])); return pass.some(Boolean); }
        if (haltedStores) ctx.forEach((c, k) => { if (!pass[k]) write(c, false); });
        ctx = ctx.filter((_, k) => pass[k]); last = false;
      } else if (word === 'run') { const cmd = t.slice(i).join(' '); let any = false; for (const c of ctx) { const ok = command(cmd, c.self); write(c, ok); any ||= ok; } return any; } else throw new Error(`the test world does not know execute ${word}`);
    }
    void last; return ctx.length > 0;
  }
  for (const s of doc.sections) { let before = false; for (const it of s.items) { before = it.conditional && !before ? false : command(it.source, null); } }
  return w.log;
}

// ------------------------------------------------------------------------------------------ the cards, as they read
export function meaning(graph, w) {
  const node = (id) => graph.nodes.find((n) => n.id === id), next = (id, out) => graph.links.filter((l) => l.from === id && l.out === out).map((l) => node(l.to));
  const fill = (s, vars) => String(s).replace(/\$\((\w+)\)/g, (_, k) => vars.get(k));
  // `who` is everyone the line runs for, each as {self, by}: a target, and the target it was picked by.
  // A dead mob takes no further part, and neither does anyone it had picked.
  const alive = (x) => !x || (x.self.alive && alive(x.by));
  // `worked` remembers, per one of them, how the last command went
  // Cards both branches run into come after the choice, for everyone at once.
  const onward = (n) => next(n.id, { if_condition: 'After', loop: 'Completed' }[n.type] || 'Exec')[0] || (n.type === 'if_condition' ? meeting(n) : undefined);
  /** Is there any command down this line? Nobody is picked for an empty Execute card. */
  const commands = (n, seen = new Set()) => { if (!n || seen.has(n)) return false; seen.add(n); if (n.type === 'say' || n.type === 'custom') return true; if (n.type === 'loop' && !n.data.iterations) return commands(next(n.id, 'Completed')[0], seen); return graph.links.filter((l) => l.from === n.id).some((l) => commands(node(l.to), seen)); };
  function meeting(n) {
    const [y] = next(n.id, 'True'), [z] = next(n.id, 'False');
    for (let a = y; a; a = onward(a)) for (let b = z; b; b = onward(b)) if (a === b) return a;
    return undefined;
  }
  function line(n, who, vars, state, until) {
    for (; n && n !== until; n = next(n.id, { if_condition: 'After', loop: 'Completed' }[n.type] || 'Exec')[0]) {
      const d = n.data;
      switch (n.type) {
        case 'say': case 'custom': {
          const cmd = n.type === 'say' ? `say ${fill(d.message, vars)}` : fill(d.command, vars), before = state.worked; state.worked = new Map();
          for (const x of who.filter(alive)) state.worked.set(x, d.conditional && !before?.get(x) ? false : act(w, cmd, x?.self));
          break;
        }
        case 'note': break;
        case 'variable_set': vars.set(d.name, fill(d.value, vars)); break;
        case 'if_condition': {
          const [word, kind] = d.conditionType.split(' '), what = fill(d.condition, vars), yes = [], no = [];
          for (const x of who) if (alive(x)) (holds(w, kind, what, x?.self) === (word === 'if') ? yes : no).push(x);
          const shared = meeting(n);
          for (const [list, pin] of [[yes, 'True'], [no, 'False']]) for (const t of next(n.id, pin)) line(t, list, new Map(vars), { worked: null }, shared);
          if (shared) line(shared, who, new Map(vars), { worked: null }, next(n.id, 'After').length ? undefined : until);
          state.worked = null; break;
        }
        case 'loop': { const name = d.variable, old = vars.get(name); for (let i = 1; i <= d.iterations; i++) { vars.set(name, String(i)); for (const t of next(n.id, 'Loop Body')) line(t, who, vars, state); } old === undefined ? vars.delete(name) : vars.set(name, old); break; }
        case 'execute': { if (!next(n.id, 'Do').some((t) => commands(t))) { state.worked = null; break; } const list = who.filter(alive).flatMap((x) => select(w, d.as, x?.self).map((self) => ({ self, by: x }))); for (const t of next(n.id, 'Do')) line(t, list, new Map(vars), { worked: null }); state.worked = null; break; }
        case 'sequence': for (const pin of ['Then 0', 'Then 1', 'Then 2', 'Then 3']) for (const t of next(n.id, pin)) line(t, who, vars, state); return;
      }
    }
  }
  for (const s of graph.nodes.filter((n) => ['setup', 'chat_command'].includes(n.type)).sort((a, b) => a.y - b.y)) line(next(s.id, 'Exec')[0], [null], new Map(), { worked: null });
  return w.log;
}

/** The order among targets of one command is the game's business; sort each run of the same message. */
export function tidy(log) { const out = []; let run = []; const flush = () => { out.push(...run.sort()); run = []; }; for (const l of log) { if (run.length && run[0].replace(/^.*?: /, '') !== l.replace(/^.*?: /, '')) flush(); run.push(l); } flush(); return out; }

// ------------------------------------------------------------------------------------------ random graphs
/** The same graph, started from chat instead of from a command block. */
export const fromChat = (g) => ({ ...g, nodes: g.nodes.map((n) => (n.type === 'setup' ? { ...n, type: 'chat_command', data: { command: 'scoreboard players set #started v 1' } } : n)) });
/** A graph with nested choices, loops, targets, variables and branches that meet again. */
export function randomGraph(seed, { size = 14, targets = true } = {}) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], nodes = [], links = []; let id = 0, left = size, texts = 0;
  const add = (type, data = {}) => { const n = { id: ++id, type, x: id * 10, y: id * 10, data }; nodes.push(n); return n; };
  const link = (a, out, b) => links.push({ from: a.id, out, to: b.id, in: 'Exec' });
  const who = ['#a', '#b', '#c'];
  /** Build a line and return [first, last] so callers can join lines up. */
  function line(depth, inside, vars, many) {
    let first = null, last = null, lastPin = 'Exec', any = false;
    const n = 1 + Math.floor(r() * 4);
    const put = (x, pin = 'Exec') => { if (last) link(last, lastPin, x); else first = x; last = x; lastPin = pin; };
    for (let i = 0; i < n && left > 0; i++) {
      left--; const k = r(), cond = any && r() < 0.3;
      if (k < 0.3 || depth > 3) { put(add('say', { message: `m${++texts}${vars.length && r() < 0.6 ? ` $(${pick(vars)})` : ''}`, conditional: cond })); any = true; } else if (k < 0.58) {
        const t = inside && r() < 0.6 ? '@s' : pick(who);
        const cmd = pick([`scoreboard players add ${t} v ${1 + Math.floor(r() * 3)}`, `scoreboard players remove ${t} v ${1 + Math.floor(r() * 3)}`, `scoreboard players set ${t} v ${Math.floor(r() * 5)}`, 'kill @e[tag=nobody]', ...(targets ? [`tag ${inside ? '@s' : '@e[tag=low]'} remove low`, `tag ${inside ? '@s' : '@e[tag=even]'} add low`, ...(inside && r() < 0.25 ? ['kill @s'] : [])] : [])]);
        put(add('custom', { command: cmd, conditional: cond })); any = true;
      } else if (k < 0.8) {
        const t = inside && r() < 0.7 ? '@s' : pick(who), ent = targets && r() < 0.3;
        const c = add('if_condition', { conditionType: `${r() < 0.75 ? 'if' : 'unless'} ${ent ? 'entity' : 'score'}`, condition: ent ? (inside ? '@s[tag=low]' : '@e[tag=low]') : `${t} v matches ${pick(['1..', '..2', '3..', '2', '..0'])}` });
        const y = r() < 0.9 ? line(depth + 1, inside, vars, many) : null, z = r() < 0.6 ? line(depth + 1, inside, vars, many) : null;
        put(c, 'After'); any = false;
        if (y?.first) link(c, 'True', y.first); if (z?.first) link(c, 'False', z.first);
        if (y?.first && z?.first && y.open && z.open && r() < 0.5) { left--; const j = add('say', { message: `join${++texts}` }); link(y.last, y.pin, j); link(z.last, z.pin, j); }
      } else if (k < 0.87) { const v = `i${depth}`, l = add('loop', { iterations: Math.floor(r() * 4), variable: v }), b = line(depth + 1, inside, [...vars, v], many); if (b.first) link(l, 'Loop Body', b.first); put(l, 'Completed'); any = false; } else if (k < 0.96 && targets && !many) {
        const [sel, multi] = pick([['@e[tag=low]', true], ['@e[tag=m]', true], ['@e[tag=odd]', true], ['@e[tag=m,sort=random,limit=1]', false], ['@e[tag=m,sort=random,limit=2]', true], ['@e[name=Bob]', true]]);
        const e = add('execute', { as: sel, at: r() < 0.6 ? '@s' : '' }), b = line(depth + 1, true, vars, multi); if (b.first) link(e, 'Do', b.first); put(e); any = false;
      } else if (k < 0.98) { put(add('note', { text: 'a note' })); } else { const v = `x${++texts}`; put(add('variable_set', { name: v, value: `val${texts}` })); vars = [...vars, v]; any = false; }
    }
    return { first, last, pin: lastPin, open: !!last };
  }
  for (let s = 0; s < 2 && (s === 0 || left > 0); s++) { const e = add('setup'); const l = line(0, false, [], false); if (l.first) link(e, 'Exec', l.first); }
  return { version: 2, nodes, links };
}

// Checks, colours and completes a command against the command tree of one version.
import { Reader, ParseError, PARSERS, nearest } from './args.js';

export class CommandSet {
  constructor(raw, registries, states, timeline) {
    Object.assign(this, { raw, reg: registries, states, timeline, seen: new Map() });
  }
  root(v) { return this.raw.pool[this.raw.trees[v.index]]; }
  names(v) { return Object.keys(this.root(v).c || {}); }
  has(name, v) { return !!this.root(v).c?.[name]; }

  /** First and last version whose tree has this command, as release ids. */
  span(name) {
    const hits = this.raw.trees.map((t, i) => (this.raw.pool[t].c?.[name] !== undefined ? i : -1)).filter((i) => i >= 0);
    return hits.length ? [hits[0], hits.at(-1)] : null;
  }

  /**
   * @returns {{ok:boolean, tokens:[string,number,number][], problems:{start,end,message,severity,...}[]}}
   */
  check(text, v, names) {
    // the same lines are checked over and over: once per keystroke, and in every version for the scale
    const key = `${v.index} ${text}`, known = this.seen.get(key);
    if (known) return known;
    const out = this.examine(text, v, names);
    if (this.seen.size > 60000) this.seen.clear();
    this.seen.set(key, out);
    return out;
  }
  examine(text, v, names) {
    const run = new Run(this, text, v, names);
    const start = text.startsWith('/') ? 1 : 0;
    const out = run.command(start);
    const problems = out.issues.map((i) => ({ severity: 'error', ...i }));
    if (out.error) problems.push({ severity: 'error', start: out.error.start, end: Math.max(out.error.end, out.error.start + 1), message: out.error.message, ...out.error.fix });
    return { ok: !problems.some((p) => p.severity === 'error'), tokens: out.tokens, problems };
  }

  /** Completions at the end of `text`: { from, to, items:[string], kind }. */
  complete(text, v, names) {
    const run = new Run(this, text, v, names);
    run.hints = [];
    run.command(text.startsWith('/') ? 1 : 0);
    if (!run.hints.length) return null;
    const from = Math.max(...run.hints.map((h) => h.from));
    const typed = text.slice(from).toLowerCase().replace(/^(#?)minecraft:/, '$1');
    const seen = new Set(), items = [];
    for (const h of run.hints.filter((h) => h.from === from)) for (const x of h.list()) {
      if (seen.has(x) || x.toLowerCase() === typed) continue;
      const at = x.toLowerCase().indexOf(typed);
      if (at < 0) continue;
      seen.add(x); items.push([at === 0 ? 0 : /[_.#/]/.test(x[at - 1]) ? 1 : 2, x, h.kind]);
    }
    items.sort((a, b) => a[0] - b[0]);
    return items.length ? { from, to: text.length, items: items.map(([, label, kind]) => ({ label, kind })) } : null;
  }

  /** Every way to write a command, for the reference panel: ["give <targets> <item> [<count>]", …]. */
  usage(name, v, max = 40) {
    const { pool, parsers } = this.raw, lines = [];
    const show = (n, label) => (n.p === undefined ? label : `<${label}>`);
    const walk = (i, prefix, depth) => {
      const n = pool[i];
      if (lines.length >= max) return;
      if (n.r !== undefined && !n.c) { lines.push(`${prefix} …`); return; }
      const kids = Object.entries(n.c || {});
      if (n.x || !kids.length) lines.push(prefix);
      if (depth > 9) return;
      const literals = kids.filter(([, k]) => pool[k].p === undefined && !pool[k].c && pool[k].x);
      if (literals.length > 1) { if (lines.length < max) lines.push(`${prefix} (${literals.map(([l]) => l).join('|')})`); }
      for (const [label, k] of kids) { if (literals.length > 1 && literals.some(([l]) => l === label)) continue; walk(k, `${prefix} ${show(pool[k], label)}`, depth + 1); }
    };
    const start = this.root(v).c?.[name];
    if (start === undefined) return [];
    const top = pool[start];
    if (top.r) { return [`${name} … (same as ${top.r})`]; }
    void parsers;
    walk(start, name, 0);
    return lines;
  }
}

class Run {
  constructor(set, text, v, names) {
    Object.assign(this, { set, text, v, names, hints: null, steps: 0 });
    this.pool = set.raw.pool; this.parsers = set.raw.parsers;
    this.top = set.raw.trees[v.index];
  }

  context(tokens, issues) {
    return {
      v: this.v, reg: this.set.reg, states: this.set.states, timeline: this.set.timeline, names: this.names, text: this.text,
      tok: (type, s, e) => { if (e > s) tokens.push([type, s, e]); },
      issue: (start, end, message, extra) => issues.push({ start, end, message, ...extra }),
      hint: (from, to, list, kind) => { if (this.hints && to >= this.text.length) this.hints.push({ from, list, kind }); },
    };
  }

  command(pos) {
    const m = this.text.slice(pos).match(/^\S*/)[0];
    this.hint(pos, pos + m.length, () => Object.keys(this.pool[this.top].c), 'command');
    if (!m) return { tokens: [], issues: [], error: new ParseError('Missing a command', pos, pos + 1) };
    const next = this.pool[this.top].c?.[m];
    if (next === undefined) return { tokens: [], issues: [], error: this.unknown(m, pos) };
    const rest = this.walk(next, pos + m.length);
    return { ...rest, tokens: [['command', pos, pos + m.length], ...rest.tokens] };
  }
  hint(from, to, list, kind) { if (this.hints && to >= this.text.length) this.hints.push({ from, list, kind }); }

  unknown(name, pos) {
    const span = this.set.span(name), id = (i) => this.set.timeline.list[i].id;
    if (span) return new ParseError(span[0] > this.v.index ? `/${name} was added in ${id(span[0])}` : `/${name} is gone since ${id(span[1] + 1)}`, pos, pos + name.length, { code: 'version' });
    const near = nearest(this.set.names(this.v), name);
    return new ParseError(`There is no command called ${name}`, pos, pos + name.length, near ? { replace: near } : undefined);
  }

  /** Match everything after `pos` against the children of node `i`. */
  walk(i, pos) {
    if (++this.steps > 4000) return { tokens: [], issues: [], error: new ParseError('Too complicated to check', pos) };
    let node = this.pool[i];
    if (node.r === '') return this.after(pos, 'a command', () => this.command(pos + 1));
    const ends = !!node.x;
    if (node.r) node = this.pool[this.pool[this.top].c[node.r]];
    if (this.v.brigadier === false && this.parsers[node.p]?.t === 'legacy:command') return this.done(node, pos);
    if (pos >= this.text.length || (!this.hints && !this.text.slice(pos).trim())) {
      if (ends || node.x) return { tokens: [], issues: [] };
      return { tokens: [], issues: [], error: new ParseError(`Missing ${this.expect(node)}`, pos, pos + 1) };
    }
    if (this.text[pos] !== ' ') return { tokens: [], issues: [], error: new ParseError('Expected a space here', pos, pos + 1) };
    const at = pos + 1;
    const word = this.text.slice(at).match(/^\S*/)[0];
    const kids = Object.entries(node.c || {});
    const literals = kids.filter(([, k]) => this.pool[k].p === undefined).map(([l]) => l);
    if (literals.length) this.hint(at, at + word.length, () => literals.filter((l) => !(l.startsWith('minecraft:') && node.c[l.slice(10)] !== undefined)), 'keyword');

    const hit = node.c?.[word];
    if (hit !== undefined && this.pool[hit].p === undefined) {
      const rest = this.walk(hit, at + word.length);
      return { ...rest, tokens: [['keyword', at, at + word.length], ...rest.tokens] };
    }
    if (!kids.length) return { tokens: [], issues: [], error: new ParseError('The command should end here', pos, this.text.length) };

    let best = null;
    for (const [name, k] of kids) {
      const p = this.parsers[this.pool[k].p];
      if (!p) continue;
      const tokens = [], issues = [];
      const r = new Reader(this.text, at);
      let result;
      try {
        if (p.t === 'legacy:command') result = this.command(this.text[at] === '/' ? at + 1 : at);
        else {
          const parse = PARSERS[p.t];
          if (!parse) { r.word(); tokens.push(['name', at, r.pos]); } else parse(r, this.context(tokens, issues), p, name);
          result = this.walk(k, r.pos);
        }
        result = { ...result, tokens: [...tokens, ...result.tokens], issues: [...issues, ...result.issues] };
      } catch (e) {
        if (!(e instanceof ParseError)) throw e;
        result = { tokens, issues, error: e };
      }
      if (!best || better(result, best)) best = result;
      if (!best.error && !hard(best)) break;
    }
    if (best?.error && literals.length && best.error.start <= at + word.length && !best.tokens.length) {
      const near = nearest(literals, word);
      const e = word ? `Expected ${this.expect(node)} but found ${word}` : `Missing ${this.expect(node)}`;
      best = { ...best, error: new ParseError(kids.length === literals.length || !best.error.fix ? e : best.error.message, at, at + Math.max(1, word.length), near ? { replace: near } : best.error.fix) };
    }
    if (!best) {
      const near = word && nearest(literals, word);
      const other = word && this.literalSpan(node, word);
      return { tokens: [], issues: [], error: new ParseError(other || (word ? `Expected ${this.expect(node)} but found ${word}` : `Missing ${this.expect(node)}`), at, at + Math.max(1, word.length), near ? { replace: near } : other ? { code: 'version' } : undefined) };
    }
    return best;
  }
  done(node, pos) { return pos >= this.text.length ? { tokens: [], issues: [] } : { tokens: [], issues: [], error: new ParseError('The command should end here', pos, this.text.length) }; }
  after(pos, what, go) {
    if (pos >= this.text.length) return { tokens: [], issues: [], error: new ParseError(`Missing ${what}`, pos, pos + 1) };
    if (this.text[pos] !== ' ') return { tokens: [], issues: [], error: new ParseError('Expected a space here', pos, pos + 1) };
    return go();
  }
  /** A game rule used under its old or new name is the common case of a keyword from another version. */
  literalSpan(node, word) {
    if (!this.pool[this.pool[this.top].c.gamerule] || node !== this.pool[this.pool[this.top].c.gamerule]) return null;
    const ranges = this.set.reg.ranges('game_rule', word.replace('minecraft:', ''));
    if (!ranges) return null;
    const id = (i) => this.set.timeline.list[i].id, i = this.v.index;
    return ranges[0][0] > i ? `${word} was added in ${id(ranges[0][0])}` : ranges.at(-1)[1] < i ? `${word} is gone since ${id(ranges.at(-1)[1] + 1)}` : null;
  }
  expect(node) {
    const names = Object.entries(node.c || {}).map(([l, k]) => (this.pool[k].p === undefined ? l : `<${l}>`));
    if (!names.length) return 'the end of the command';
    return names.length > 6 ? `${names.slice(0, 5).join(', ')} or ${names.length - 5} others` : names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0];
  }
}
function better(a, b) {
  if (!a.error !== !b.error) return !a.error;
  if (a.error) return a.error.start > b.error.start;
  return hard(a) < hard(b);
}
const hard = (r) => r.issues.filter((i) => i.severity !== 'warning').length;

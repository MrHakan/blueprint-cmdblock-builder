// Reader for the text formats Minecraft commands are made of, and a parser for SNBT and JSON that
// follows the rules of the chosen version.

/** Not an Error on purpose: checking a script in 96 versions makes a great many of these, and each would record where it came from. */
export class ParseError {
  constructor(message, start, end = start, fix) { this.message = message; this.start = start; this.end = Math.max(end, start); this.fix = fix; }
  toString() { return this.message; }
}

export class Reader {
  constructor(text, pos = 0, end = text.length) { this.text = text; this.pos = pos; this.end = end; }
  get done() { return this.pos >= this.end; }
  peek(o = 0) { const i = this.pos + o; return i < this.end ? this.text[i] : ''; }
  next() { return this.pos < this.end ? this.text[this.pos++] : ''; }
  ws() { while (this.pos < this.end && /[ \t\r\n\f]/.test(this.text[this.pos])) this.pos++; }
  while(re) { const s = this.pos; while (this.pos < this.end && re.test(this.text[this.pos])) this.pos++; return this.text.slice(s, this.pos); }
  word() { return this.while(/[^ \t\r\n]/); }
  rest() { const s = this.text.slice(this.pos, this.end); this.pos = this.end; return s; }
  eat(ch) { if (this.peek() === ch) { this.pos++; return true; } return false; }
  need(ch, what) { if (!this.eat(ch)) this.fail(this.done ? `Missing ${ch}${what ? ` ${what}` : ''}` : `Expected ${ch}${what ? ` ${what}` : ''} but found ${this.peek()}`); }
  fail(message, start = this.pos, end = Math.min(this.end, this.pos + 1), fix) { throw new ParseError(message, start, end, fix); }
}

const UNQUOTED = /[0-9A-Za-z_\-.+]/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[bslfdBSLFD]?$/;
const NUMBER_NEW = /^[+-]?(?:0[xX][0-9a-fA-F_]+(?:[usUS]?[bslBSL])?|0[bB][01_]+(?:[usUS]?[bslBSL])?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?(?:[usUS]?[bslBSL]|[fdFD])?)$/;

/**
 * Parse one value. Returns a plain tree:
 *   {k:'compound', entries:[[key,node]…]} {k:'list', items} {k:'array', type, items}
 *   {k:'string', v, quoted} {k:'number', v, raw} {k:'bool', v} {k:'null'}
 * Every node has s/e offsets into the text. `mode` is 'json', 'legacy', 'strict' or 'extended'.
 */
export function parseValue(r, mode, opt = {}, depth = 0) {
  const tok = opt.token || (() => {});
  if (depth > 512) r.fail('Nested too deeply');
  r.ws();
  const s = r.pos, ch = r.peek();
  if (!ch) r.fail('Missing a value here');
  const done = (n) => { n.s = s; n.e = r.pos; return n; };

  if (ch === '{') {
    r.pos++; tok('brace', s, r.pos);
    const entries = [];
    r.ws();
    while (r.peek() !== '}') {
      if (r.done) r.fail('Missing } to close this', s, s + 1);
      const ks = r.pos;
      let key;
      if (r.peek() === '"' || (r.peek() === "'" && (mode === 'extended' || opt.single))) key = quoted(r, mode, opt);
      else if (r.peek() === "'") r.fail(mode === 'json' ? 'JSON needs double quotes' : 'Single quotes need 1.14 or newer');
      else if (mode === 'json') r.fail(`JSON keys need double quotes${/\w/.test(r.peek()) ? `: "${r.text.slice(r.pos).match(/^\w*/)[0]}"` : ''}`, ks, ks + Math.max(1, r.text.slice(r.pos).match(/^\w*/)[0].length));
      else key = mode === 'legacy' ? r.while(/[^:{}[\],\s"]/) : r.while(UNQUOTED);
      if (!key && r.pos === ks) r.fail(r.peek() === ',' ? 'Extra comma' : 'Missing a key');
      tok('key', ks, r.pos);
      r.ws(); r.need(':', 'after the key'); r.ws();
      entries.push([key, parseValue(r, mode, opt, depth + 1), ks]);
      r.ws();
      if (r.eat(',')) { r.ws(); if (r.peek() === '}' && mode !== 'extended' && mode !== 'legacy') r.fail('Extra comma before }', r.pos - 1, r.pos); } else if (r.peek() !== '}') r.fail(r.done ? 'Missing } to close this' : `Expected , or } but found ${r.peek()}`, r.done ? s : r.pos, r.done ? s + 1 : r.pos + 1);
    }
    r.pos++; tok('brace', r.pos - 1, r.pos);
    return done({ k: 'compound', entries });
  }

  if (ch === '[') {
    r.pos++;
    let type = null;
    if (mode !== 'json' && /[BIL]/.test(r.peek()) && r.peek(1) === ';') { type = r.peek(); r.pos += 2; }
    tok('brace', s, r.pos);
    const items = [];
    r.ws();
    while (r.peek() !== ']') {
      if (r.done) r.fail('Missing ] to close this', s, s + 1);
      if (mode === 'legacy') { const m = r.text.slice(r.pos, r.end).match(/^\d+\s*:/); if (m) r.pos += m[0].length; }  // [0:"a",1:"b"]
      items.push(parseValue(r, mode, opt, depth + 1));
      r.ws();
      if (r.eat(',')) { r.ws(); if (r.peek() === ']' && mode !== 'extended' && mode !== 'legacy') r.fail('Extra comma before ]', r.pos - 1, r.pos); } else if (r.peek() !== ']') r.fail(r.done ? 'Missing ] to close this' : `Expected , or ] but found ${r.peek()}`, r.done ? s : r.pos, r.done ? s + 1 : r.pos + 1);
    }
    r.pos++; tok('brace', r.pos - 1, r.pos);
    return done(type ? { k: 'array', type, items } : { k: 'list', items });
  }

  if (ch === '"' || ch === "'") {
    if (ch === "'" && mode === 'json') r.fail('JSON needs double quotes, not single quotes');
    if (ch === "'" && mode !== 'extended' && !opt.single) r.fail('Single quotes need 1.14 or newer');
    const v = quoted(r, mode, opt);
    tok('string', s, r.pos);
    return done({ k: 'string', v, quoted: true });
  }

  if (mode === 'json') {
    const w = r.while(/[^\s,\]}:]/);
    if (w === 'true' || w === 'false') { tok('bool', s, r.pos); return done({ k: 'bool', v: w === 'true' }); }
    if (w === 'null') return done({ k: 'null' });
    if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(w)) { tok('number', s, r.pos); return done({ k: 'number', v: Number(w), raw: w }); }
    r.fail(w ? `JSON text needs quotes: "${w}"` : `Unexpected ${r.peek()}`, s, Math.max(r.pos, s + 1));
  }

  let w = mode === 'legacy' ? r.while(/[^,\]}]/).trimEnd() : r.while(UNQUOTED);
  if (mode === 'legacy') r.pos = s + w.length;
  if (!w) r.fail(`Unexpected ${r.peek()}`);
  if (mode === 'extended' && r.peek() === '(' && /^(bool|uuid)$/.test(w)) {
    r.pos++; const arg = parseValue(r, mode, opt, depth + 1); r.ws(); r.need(')');
    return done({ k: 'call', name: w, arg });
  }
  if ((mode === 'extended' ? NUMBER_NEW : NUMBER).test(w)) { tok('number', s, r.pos); return done({ k: 'number', v: parseFloat(w.replace(/_/g, '')), raw: w }); }
  if (w === 'true' || w === 'false') { tok('bool', s, r.pos); return done({ k: 'bool', v: w === 'true' }); }
  tok('string', s, r.pos);
  return done({ k: 'string', v: w, quoted: false });
}

export function quoted(r, mode, opt = {}) {
  const q = r.next(), s = r.pos - 1;
  let out = '';
  while (true) {
    if (r.done) r.fail(`Missing closing ${q}`, s, s + 1);
    const c = r.next();
    if (c === q) return out;
    if (c !== '\\') { out += c; continue; }
    if (r.done) r.fail(`Missing closing ${q}`, s, s + 1);
    const e = r.next();
    if (mode === 'legacy') { out += e === '"' || (e === '\\' && !opt.quoteOnly) ? e : `\\${e}`; if (e === '\\' && opt.quoteOnly && r.peek() === '"') { out = `${out.slice(0, -1)}${r.next()}`; } continue; }
    if (e === q || e === '\\' || (mode !== 'strict' && (e === '"' || e === "'"))) { out += e; continue; }
    if (mode === 'json' || mode === 'extended') {
      const simple = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '/': '/', s: ' ' }[e];
      if (simple !== undefined && !(mode === 'json' && e === 's') && !(mode === 'extended' && e === '/')) { out += simple; continue; }
      const len = { u: 4, x: mode === 'extended' ? 2 : 0, U: mode === 'extended' ? 8 : 0 }[e];
      if (len) {
        const hex = r.text.slice(r.pos, r.pos + len);
        if (!new RegExp(`^[0-9a-fA-F]{${len}}$`).test(hex)) r.fail(`\\${e} needs ${len} hex digits`, r.pos - 2, r.pos + len);
        r.pos += len; out += String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)); continue;
      }
      if (mode === 'extended' && e === 'N' && r.peek() === '{') { r.while(/[^}]/); r.next(); out += '?'; continue; }
    }
    r.fail(`\\${e} is not an escape this version understands`, r.pos - 2, r.pos);
  }
}

// ------------------------------------------------------------------------------------------- writing

/** Quote a string so the given version reads it back unchanged, using the shorter kind of quote when allowed. */
export function quote(text, v) {
  if (v.escapes === 'quote-only') return `"${text.replace(/"/g, '\\"')}"`;
  const esc = (q) => q + text.replace(/\\/g, '\\\\').replaceAll(q, `\\${q}`).replace(/\n/g, v.snbt === 'extended' ? '\\n' : '\n') + q;
  const dbl = esc('"');
  if (!v.singleQuotes) return dbl;
  const sgl = esc("'");
  return sgl.length < dbl.length ? sgl : dbl;
}

const SAFE = /^[A-Za-z_][0-9A-Za-z_\-.+]*$/;

/** Turn a parse tree (or a plain JS value) back into text. `mode` is 'json' or 'snbt'. */
export function stringify(n, mode, v) {
  if (n === null || n === undefined) return 'null';
  if (typeof n === 'string') return mode === 'json' ? JSON.stringify(n) : quote(n, v);
  if (typeof n === 'number' || typeof n === 'boolean') return String(n);
  if (Array.isArray(n)) return `[${n.map((x) => stringify(x, mode, v)).join(',')}]`;
  const key = (k) => (mode === 'json' ? JSON.stringify(k) : SAFE.test(k) && !/^(true|false)$/.test(k) ? k : quote(k, v));
  switch (n.k) {
    case 'compound': return `{${n.entries.map(([k, x]) => `${key(k)}:${stringify(x, mode, v)}`).join(',')}}`;
    case 'list': return `[${n.items.map((x) => stringify(x, mode, v)).join(',')}]`;
    case 'array': return `[${n.type};${n.items.map((x) => stringify(x, mode, v)).join(',')}]`;
    case 'string': return mode === 'json' ? JSON.stringify(n.v) : n.quoted === false && SAFE.test(n.v) ? n.v : quote(n.v, v);
    case 'number': return mode === 'json' ? String(n.v) : n.raw;
    case 'bool': return String(n.v);
    case 'null': return mode === 'json' ? 'null' : '""';
    case 'call': return `${n.name}(${stringify(n.arg, mode, v)})`;
  }
  return `{${Object.entries(n).filter(([, x]) => x !== undefined).map(([k, x]) => `${key(k)}:${stringify(x, mode, v)}`).join(',')}}`;
}

export const field = (n, name) => (n?.k === 'compound' ? n.entries.find(([k]) => k === name)?.[1] : undefined);

/** Tree → plain JS, for the places that only want to read values. */
export function plain(n) {
  switch (n?.k) {
    case 'compound': return Object.fromEntries(n.entries.map(([k, x]) => [k, plain(x)]));
    case 'list': case 'array': return n.items.map(plain);
    case 'null': case undefined: return null;
    case 'call': return plain(n.arg);
    default: return n.v;
  }
}

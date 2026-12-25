// The script editor: a plain textarea on top of a painted copy of the text. Undo, selection, touch and
// screen readers all stay native; the paint underneath carries colours, underlines and the gutter.
import { h } from './dom.js';
import { parseScript, checkScript, namesIn, KINDS } from '../core/script.js';

const HEADINGS = ['# In chat', '# Setup', '# Controller', '# Manual', '# Event'];
const MODIFIERS = ['[RUA]', '[RUN]', '[CUA]', '[CCA]', '[CUN]', '[IUA]', '[IUN]', '[ICA]', '[button]', '[lever]', '[sign]', '[wool]', '[red_wool]', '[birch_sign]', '[polished_blackstone_button]'];
const NAMES = { I: 'Impulse', C: 'Chain', R: 'Repeating' };

export class ScriptEditor {
  constructor(root, { suggest, onChange, onCaret }) {
    Object.assign(this, { suggest, onChange, onCaret });
    this.paint = h('div', { class: 'ed-paint', 'aria-hidden': 'true' });
    this.area = h('textarea', { class: 'ed-text', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'Script', wrap: 'soft',
      placeholder: 'say Hello from chat\n\n# Setup\nscoreboard objectives add points dummy\n\n# Controller\neffect give @a speed 2 0 true\n\n# Manual\n[button] give @p diamond' });
    this.scroll = root.appendChild(h('div', { class: 'ed-scroll' }, h('div', { class: 'ed-in' }, this.paint, this.area)));
    this.cache = []; this.lit = new Set();
    this.area.addEventListener('input', () => { this.changed(); this.complete(); });
    this.area.addEventListener('keydown', (e) => this.key(e));
    this.area.addEventListener('blur', () => setTimeout(() => this.suggest.hide(), 120));
    this.area.addEventListener('click', () => { this.suggest.hide(); this.caretMoved(); });
    document.addEventListener('selectionchange', () => { if (document.activeElement === this.area) this.caretMoved(); });
    new ResizeObserver(() => { if (!this.draw()) this.fit(); }).observe(this.scroll);
    // a long script is coloured where one looks. Elsewhere the lines are there as plain text, which wraps the same
    this.eye = new IntersectionObserver((list) => { for (const { target: el, isIntersecting: on } of list) if (el.isConnected && el.lit !== on) { el.lit = on; on ? this.lit.add(el) : this.lit.delete(el); this.fill(el); } else if (!el.isConnected) this.lit.delete(el); }, { root: this.scroll, rootMargin: '600px 0px' });
  }

  get value() { return this.area.value; }
  /** Replace the text. With `keep`, the browser's own undo still reaches the old version. */
  set(text, { keep = false } = {}) {
    if (text === this.area.value) return;
    // typing goes to whatever has the focus, and a hidden box cannot take it
    if (keep) { this.area.focus(); if (document.activeElement === this.area) { this.area.select(); if (document.execCommand('insertText', false, text)) return; } }
    this.area.value = text; this.changed(true);
  }
  setVersion(game, v, text = this.area.value) { this.game = game; this.v = v; this.cache = []; if (text !== this.area.value) this.area.value = text; this.render(); }

  changed(quiet) { this.render(); if (!quiet) this.onChange(this.area.value); else this.onChange(this.area.value, true); }

  render() {
    if (!this.game) return;
    const text = this.area.value;
    this.doc = parseScript(text); this.names = namesIn(text);
    this.problems = checkScript(this.doc, this.game, this.v, { names: this.names });
    const byLine = new Map();
    for (const p of this.problems) { if (!byLine.has(p.line)) byLine.set(p.line, []); byLine.get(p.line).push(p); }
    this.byLine = byLine; this.stale = true; this.draw();
  }
  /** Paints the lines again if they changed and can be seen. @returns whether it did */
  draw() {
    if (!this.stale || !this.scroll.clientHeight) return false; this.stale = false;
    const { byLine } = this, long = this.doc.lines.length > 400, gone = (el) => { if (this.long) { this.eye.unobserve(el); this.lit.delete(el); } }; if (!!this.long !== long) { for (const el of this.paint.children) gone(el); this.paint.replaceChildren(); this.cache = []; this.long = long; }
    let el = this.paint.firstElementChild;
    this.doc.lines.forEach((info, i) => {
      const mine = byLine.get(i) || [], it = info.item;
      const gutter = it ? (info.kind === 'chat' ? 'chat' : this.v.chains ? `${it.type}${it.conditional ? 'C' : ''}` : 'I') : info.role === 'sign' ? 'sign' : '';
      const key = long ? `${info.role} ${info.kind} ${gutter} ${i} ${mine.map((p) => `${p.start}-${p.end}-${p.severity}`)} ${info.raw}` : JSON.stringify([info.raw, info.role, info.kind, gutter, i, info.colours, info.tokens, mine.map((p) => [p.start, p.end, p.severity])]);
      const next = el?.nextElementSibling;
      if (!el || (long ? el.key : this.cache[i]) !== key) {
        const fresh = this.line(info, mine, gutter, i, !long); if (long) { fresh.key = key; this.eye.observe(fresh); } else this.cache[i] = key;
        if (el) { gone(el); el.replaceWith(fresh); } else this.paint.append(fresh);
      } else if (el.lit) this.fill(el);
      el = next;
    });
    while (this.paint.children.length > this.doc.lines.length) { gone(this.paint.lastChild); this.paint.lastChild.remove(); }
    this.cache.length = long ? 0 : this.doc.lines.length;
    this.fit(); this.mark(); return true;
  }

  line(info, problems, gutter, i, lit) {
    const el = h('div', { class: `ln ${info.role}${info.kind ? ` k-${info.kind}` : ''}${problems.some((p) => p.severity === 'error') ? ' bad' : ''}` }); el.i = i; el.gutter = gutter; el.lit = lit;
    return this.fill(el);
  }
  fill(el) {
    const n = el.i + 1, { gutter } = el, info = this.doc.lines[el.i], problems = this.byLine.get(el.i) || []; if (!info) return el; el.replaceChildren();
    const label = gutter && gutter !== 'sign' ? h('i', { class: `cb ${gutter}` }) : null;
    el.append(h('span', { class: 'gut' }, n ? h('b', {}, String(n)) : null, label));
    if (!el.lit) { el.append(info.raw || '\u200b'); return el; }
    const cuts = new Set([0, info.raw.length]);
    const spans = [...(info.tokens || []), ...(info.colours || [])];
    for (const [, s, e] of spans) { cuts.add(Math.min(s, info.raw.length)); cuts.add(Math.min(e, info.raw.length)); }
    for (const p of problems) { cuts.add(Math.min(p.start, info.raw.length)); cuts.add(Math.min(p.end, info.raw.length)); }
    const at = [...cuts].sort((a, b) => a - b);
    if (!info.raw) el.append('\u200b');
    for (let i = 0; i + 1 < at.length; i++) {
      const [s, e] = [at[i], at[i + 1]], hit = spans.filter(([, a, b]) => a <= s && e <= b).pop(), bad = problems.find((p) => p.start <= s && e <= p.end);
      const cls = `${hit ? `t-${hit[0]}` : ''}${bad ? ` u-${bad.severity}` : ''}`.trim();
      el.append(cls ? h('span', { class: cls }, info.raw.slice(s, e)) : info.raw.slice(s, e));
    }
    if (problems.some((p) => p.start >= info.raw.length)) el.append(h('span', { class: 'u-error end' }, ' '));
    return el;
  }

  fit() { this.area.style.height = '0'; const need = Math.max(this.paint.offsetHeight, this.scroll.clientHeight - 2); this.area.style.height = `${need}px`; }

  caretMoved() { this.mark(); this.onCaret?.(this.caretLine()); }
  caretLine() { return this.area.value.slice(0, this.area.selectionStart).split('\n').length - 1; }
  mark() { const n = this.caretLine(); if (this.marked !== this.paint.children[n]) { this.marked?.classList.remove('here'); this.marked = this.paint.children[n]; } this.marked?.classList.add('here'); }
  /** What the caret's line is, in words. */
  describe(line = this.caretLine()) {
    const info = this.doc?.lines[line];
    const p = this.problems?.find((x) => x.line === line);
    if (p) return { text: p.message, tone: p.severity };
    if (!info) return { text: '' };
    if (info.role === 'heading') return { text: `${KINDS[info.kind].name}: ${KINDS[info.kind].does.toLowerCase()}` };
    if (info.item && info.kind === 'chat') return { text: 'Runs once, without a command block' };
    if (info.item && !this.v.chains) return { text: { setup: 'Runs once, in order', controller: this.v.method === 'manual' ? 'Needs a redstone clock you build yourself' : 'Runs again and again on a redstone clock', manual: 'Runs in order once powered' }[info.kind] };
    if (info.item) return { text: `${NAMES[info.item.type]}, ${info.item.conditional ? 'conditional' : 'unconditional'}, ${info.item.auto ? 'always active' : 'needs redstone'}` };
    if (info.role === 'sign') return { text: 'Sign text. Start a new line with |' };
    return { text: '' };
  }

  goto(line, start, end = start) {
    this.draw();
    const lines = this.area.value.split('\n'), from = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
    this.area.focus({ preventScroll: true });
    this.area.setSelectionRange(from + Math.min(start, lines[line]?.length ?? 0), from + Math.min(end, lines[line]?.length ?? 0));
    this.paint.children[line]?.scrollIntoView({ block: 'nearest' });
    this.caretMoved();
  }
  replace(line, start, end, text) { this.goto(line, start, end); if (!document.execCommand('insertText', false, text)) { this.area.setRangeText(text, this.area.selectionStart, this.area.selectionEnd, 'end'); this.changed(); } }

  key(e) {
    if (this.suggest.key(e)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === ' ') { e.preventDefault(); this.complete(true); } else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); this.duplicate(); } else if (mod && e.key === '/') { e.preventDefault(); this.comment(); } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); this.move(e.key === 'ArrowUp' ? -1 : 1); }
  }
  rows() { const t = this.area.value, a = this.area.selectionStart, b = this.area.selectionEnd, s = t.lastIndexOf('\n', a - 1) + 1; let e = t.indexOf('\n', b); if (e < 0) e = t.length; return { t, a, b, s, e, block: t.slice(s, e) }; }
  swap(s, e, text, a, b) { this.area.setSelectionRange(s, e); if (!document.execCommand('insertText', false, text)) { this.area.setRangeText(text, s, e); this.changed(); } this.area.setSelectionRange(a, b); this.caretMoved(); }
  duplicate() { const { a, b, s, e, block } = this.rows(); this.swap(s, e, `${block}\n${block}`, a + block.length + 1, b + block.length + 1); }
  comment() { const { a, s, e, block } = this.rows(), on = block.split('\n').every((l) => /^\s*#: /.test(l) || !l.trim()); const out = block.split('\n').map((l) => (l.trim() ? (on ? l.replace('#: ', '') : `#: ${l}`) : l)).join('\n'); this.swap(s, e, out, Math.max(s, a + (on ? -3 : 3)), Math.max(s, a + (on ? -3 : 3))); }
  move(d) {
    const { t, a, b, s, e, block } = this.rows();
    if (d < 0) { if (!s) return; const p = t.lastIndexOf('\n', s - 2) + 1, above = t.slice(p, s - 1); this.swap(p, e, `${block}\n${above}`, a - above.length - 1, b - above.length - 1); } else { if (e >= t.length) return; let q = t.indexOf('\n', e + 1); if (q < 0) q = t.length; const below = t.slice(e + 1, q); this.swap(s, q, `${below}\n${block}`, a + below.length + 1, b + below.length + 1); }
  }

  complete(force) {
    const pos = this.area.selectionStart, before = this.area.value.slice(0, pos), start = before.lastIndexOf('\n') + 1, text = before.slice(start), next = this.area.value[pos];
    if (next && /[A-Za-z0-9_]/.test(next)) return this.suggest.hide();
    let from = start, items = null;
    if (/^#\s?[a-z ]*$/i.test(text)) items = HEADINGS.filter((x) => x.toLowerCase().startsWith(text.toLowerCase()) && x !== text).map((label) => ({ label }));
    else if (/^(\[[^\]]*\])*\[[^\]]*$/.test(text)) { from = start + text.lastIndexOf('['); const t = text.slice(text.lastIndexOf('[')).toLowerCase(); items = MODIFIERS.filter((x) => x.toLowerCase().startsWith(t)).map((label) => ({ label })); } else if (!text.trimStart().startsWith('#')) {
      const lead = text.match(/^(\s*(\[[^\]]*\])*\s*)/)[0], cmd = text.slice(lead.length);
      if (cmd || force) { const r = this.game.commands.complete(cmd, this.v, this.names); if (r && (force || r.to > r.from || /[ [=,:]$/.test(cmd))) { from = start + lead.length + r.from; items = r.items; } }
    }
    if (!items?.length) return this.suggest.hide();
    this.suggest.show(items, this.caretBox(from), (it) => {
      this.area.setSelectionRange(from, pos);
      if (!document.execCommand('insertText', false, it.label)) { this.area.setRangeText(it.label, from, pos, 'end'); this.changed(); }
      if (/[=:[]$/.test(it.label)) this.complete(true);
    });
  }
  /** Where a character sits on screen, read off the painted copy. */
  caretBox(pos) {
    const before = this.area.value.slice(0, pos), line = before.split('\n').length - 1, col = pos - (before.lastIndexOf('\n') + 1), el = this.paint.children[line];
    let left = col; const range = document.createRange(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement.closest('.gut')) continue;
      if (left <= n.length) { range.setStart(n, left); range.setEnd(n, Math.min(n.length, left + 1)); const r = range.getClientRects()[0] || range.getBoundingClientRect(); return { x: r.left, y: r.top, bottom: r.bottom }; }
      left -= n.length;
    }
    const r = el.getBoundingClientRect(); return { x: r.left + 60, y: r.top, bottom: r.bottom };
  }
}

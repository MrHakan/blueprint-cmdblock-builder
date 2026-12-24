// Shared by Learn and Tools: text with links in it, and commands in colour.
import { h, copy } from './dom.js';
import { parseScript, checkScript, namesIn } from '../core/script.js';

const where = (to) => (to[0] === '#' ? { href: `#learn/${to.slice(1)}` } : to.startsWith('tool:') ? { href: `#tools/${to.slice(5)}` } : { href: to, target: '_blank', rel: 'noopener' });
/** `code`, **strong** and [label](link) → elements */
export const rich = (text) => text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).filter(Boolean).map((s) => {
  if (s[0] === '`') return h('code', {}, s.slice(1, -1)); if (s.startsWith('**')) return h('strong', {}, s.slice(2, -2));
  const m = s.match(/^\[([^\]]+)\]\(([^)]+)\)$/); return m ? h('a', where(m[2]), m[1]) : s;
});
export const out = (label, url) => h('a', { href: url, target: '_blank', rel: 'noopener' }, label);

function painted(raw, spans) {
  const cuts = new Set([0, raw.length]); for (const [, s, e] of spans) { cuts.add(Math.min(s, raw.length)); cuts.add(Math.min(e, raw.length)); }
  const at = [...cuts].sort((a, b) => a - b);
  return at.slice(0, -1).map((s, i) => { const e = at[i + 1], hit = spans.filter(([, a, b]) => a <= s && e <= b).pop(); return hit ? h('span', { class: `t-${hit[0]}` }, raw.slice(s, e)) : raw.slice(s, e); });
}
/** A script in the colours of the editor. */
export function script(text, game, v) {
  const doc = parseScript(text.trimEnd()); checkScript(doc, game, v, { names: namesIn(text) });
  return h('pre', { class: 'scode learncode' }, doc.lines.map((l) => h('span', { class: `cl ${l.role}${l.kind ? ` k-${l.kind}` : ''}` }, painted(l.raw, [...l.tokens, ...(l.colours || [])]), '\n')));
}
/** Plain commands, one per line, such as a function file. */
export function commands(text, game, v) { return h('pre', { class: 'scode learncode' }, text.trimEnd().split('\n').map((l) => h('span', { class: `cl${l[0] === '#' ? ' comment' : ''}` }, l && l[0] !== '#' && l[0] !== '$' ? painted(l, game.commands.check(l, v).tokens) : l, '\n'))); }
export const copyButton = (text, label = 'Copy') => h('button', { onclick: (e) => copy(typeof text === 'function' ? text() : text, e.currentTarget) }, label);

// The completion list that drops down under a caret or a field.
import { h, clear, icon } from './dom.js';

export class Suggest {
  constructor() {
    this.el = document.body.appendChild(h('div', { class: 'suggest', role: 'listbox', id: 'suggest', hidden: true }));
    this.el.addEventListener('mousedown', (e) => { e.preventDefault(); const row = e.target.closest('[data-i]'); if (row) this.accept(Number(row.dataset.i)); });
    addEventListener('resize', () => this.hide());
  }
  get open() { return !this.el.hidden; }
  /** @param items [{label, kind}] @param at {x, y, bottom} in the window */
  show(items, at, pick) {
    this.items = items.slice(0, 200); this.pick = pick; this.i = 0;
    if (!this.items.length) return this.hide();
    clear(this.el, this.items.map((it, i) => h('div', { class: 'opt', role: 'option', 'data-i': String(i) }, icon(it.kind, it.label), h('span', {}, it.label))));
    this.el.classList.toggle('pics', ['item', 'block', 'entity_type', 'mob_effect'].includes(this.items[0].kind));
    this.el.hidden = false;
    const w = this.el.offsetWidth, tall = this.el.offsetHeight;
    this.el.style.left = `${Math.max(8, Math.min(at.x, innerWidth - w - 8))}px`;
    this.el.style.top = `${at.bottom + tall + 8 > innerHeight && at.y - tall > 0 ? at.y - tall - 4 : at.bottom + 4}px`;
    this.mark();
  }
  hide() { this.el.hidden = true; this.pick = null; }
  mark() { [...this.el.children].forEach((c, i) => { c.classList.toggle('on', i === this.i); c.setAttribute('aria-selected', String(i === this.i)); }); this.el.children[this.i]?.scrollIntoView({ block: 'nearest' }); }
  accept(i = this.i) { const it = this.items?.[i], pick = this.pick; this.hide(); if (it && pick) pick(it); }
  /** @returns true when the key was used */
  key(e) {
    if (!this.open) return false;
    const n = this.items.length;
    if (e.key === 'ArrowDown') this.i = (this.i + 1) % n; else if (e.key === 'ArrowUp') this.i = (this.i + n - 1) % n; else if (e.key === 'PageDown') this.i = Math.min(n - 1, this.i + 8); else if (e.key === 'PageUp') this.i = Math.max(0, this.i - 8);
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); this.accept(); return true; } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.hide(); return true; } else return false;
    e.preventDefault(); this.mark(); return true;
  }
}

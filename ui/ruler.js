// The version scale: one mark per release, coloured by whether the current build works there.
import { h, clear } from './dom.js';

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const niceDate = (d) => { const [y, m, day] = d.split('-').map(Number); return `${day} ${MONTH[m - 1]} ${y}`; };
const minor = (id) => (id.startsWith('1.') ? id.split('.').slice(0, 2) : id.split('.').slice(0, 2)).join('.');

export class Ruler {
  constructor(root, timeline, { onPick }) {
    Object.assign(this, { timeline, onPick, compat: [] });
    const n = timeline.list.length;
    this.at = (i) => `${((i + 0.5) / n) * 100}%`;
    this.ticks = timeline.list.map((v, i) => h('i', { class: i === 0 || minor(v.id) !== minor(timeline.list[i - 1].id) ? 'major' : '', style: { left: this.at(i) } }));
    const labels = timeline.list.map((v, i) => (i === 0 || minor(v.id) !== minor(timeline.list[i - 1].id) ? h('span', { class: 'lab', style: { left: this.at(i) } }, minor(v.id)) : null)).filter(Boolean);
    const eras = timeline.eras.map((e) => h('div', { class: 'era', style: { left: `${(e.start / n) * 100}%`, width: `${((e.end - e.start + 1) / n) * 100}%` }, title: `${e.name} (${e.from}): ${e.note}` }, h('span', {}, e.name)));
    this.cursor = h('div', { class: 'cursor' });
    this.tip = h('div', { class: 'rtip', hidden: true });
    this.scale = h('div', { class: 'scale', role: 'slider', tabindex: '0', 'aria-label': 'Minecraft version', 'aria-valuemin': '0', 'aria-valuemax': String(n - 1) }, h('div', { class: 'eras' }, eras), h('div', { class: 'ticks' }, this.ticks), h('div', { class: 'labels' }, labels), this.cursor, this.tip);
    this.labels = labels; this.eras = eras;
    this.select = h('select', { 'aria-label': 'Minecraft version', onchange: () => this.pick(Number(this.select.value)) }, [...timeline.eras].reverse().map((e) => h('optgroup', { label: `${e.from} and up: ${e.name}` }, timeline.list.map((v, i) => [v, i]).filter(([, i]) => i >= e.start && i <= e.end).reverse().map(([v, i]) => h('option', { value: String(i) }, v.id)))));
    this.big = h('span', { class: 'big' }); this.sub = h('span', { class: 'sub' }); this.verdict = h('p', { class: 'verdict' });
    root.append(h('label', { class: 'readout' }, h('span', { class: 'cap' }, 'Java Edition'), this.big, this.sub, this.select), h('div', { class: 'scalewrap' }, this.scale, this.verdict));

    const index = (e) => { const r = this.scale.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))); };
    this.scale.addEventListener('pointerdown', (e) => { this.scale.setPointerCapture(e.pointerId); this.drag = true; this.pick(index(e)); });
    this.scale.addEventListener('pointermove', (e) => { const i = index(e); if (this.drag) this.pick(i); this.hover(i); });
    this.scale.addEventListener('pointerup', () => { this.drag = false; });
    this.scale.addEventListener('pointercancel', () => { this.drag = false; });
    this.scale.addEventListener('pointerleave', () => { this.tip.hidden = true; });
    this.scale.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -8, PageUp: 8, Home: -n, End: n }[e.key];
      if (step) { e.preventDefault(); this.pick(Math.max(0, Math.min(n - 1, this.index + step))); }
    });
    new ResizeObserver(() => this.thin()).observe(this.scale);
  }
  /** Drop labels that would run into each other. */
  thin() { for (const e of this.eras) { e.firstChild.hidden = false; e.firstChild.hidden = e.scrollWidth > e.clientWidth; } let edge = -99; for (const l of [...this.labels].reverse()) { l.hidden = false; } const keep = []; for (const l of [...this.labels].reverse()) { const r = l.getBoundingClientRect(); if (edge === -99 || r.right + 5 < edge) { edge = r.left; keep.push(l); } } for (const l of this.labels) l.hidden = !keep.includes(l); }
  pick(i) { if (i !== this.index) this.onPick(i); }
  show(i) {
    this.index = i;
    const v = this.timeline.list[i], era = this.timeline.eras.find((e) => e.start <= i && i <= e.end);
    this.big.textContent = v.id; this.sub.textContent = `${niceDate(v.date)}`;
    this.select.value = String(i); this.cursor.style.left = this.at(i);
    this.scale.setAttribute('aria-valuenow', String(i)); this.scale.setAttribute('aria-valuetext', `${v.id}, ${era.name}`);
  }
  hover(i) {
    const v = this.timeline.list[i], c = this.compat[i];
    clear(this.tip, h('b', {}, v.id), ` ${niceDate(v.date)}, ${this.timeline.eras.find((e) => e.start <= i && i <= e.end).name}`, c?.problems ? h('span', { class: 'no' }, c.first) : null);
    this.tip.hidden = false; this.tip.style.left = this.at(i);
    this.tip.classList.toggle('left', i > this.timeline.list.length * 0.7); this.tip.classList.toggle('right', i < this.timeline.list.length * 0.3);
  }
  /** @param compat per version {problems: n, first: message} or null for an empty script */
  paint(compat) {
    this.compat = compat || [];
    this.ticks.forEach((t, i) => { t.classList.toggle('ok', !!compat && !compat[i].problems); t.classList.toggle('no', !!compat && !!compat[i].problems); });
    if (!compat) { this.verdict.textContent = 'Drag along the scale to pick a version. The marks show where your build works.'; this.verdict.className = 'verdict'; return; }
    const runs = []; compat.forEach((c, i) => { if (c.problems) return; const l = runs.at(-1); if (l && l[1] === i - 1) l[1] = i; else runs.push([i, i]); });
    const id = (i) => this.timeline.list[i].id, now = compat[this.index], count = compat.filter((c) => !c.problems).length;
    const say = runs.map(([a, b]) => (a === b ? id(a) : `${id(a)} to ${id(b)}`));
    this.verdict.className = `verdict ${now.problems ? 'no' : 'ok'}`;
    clear(this.verdict, count === compat.length ? 'Works in every version since command blocks were added.' : count ? [`Works in ${say.length > 2 ? `${say.slice(0, 2).join(', ')} and ${say.length - 2} more ${say.length === 3 ? 'stretch' : 'stretches'}` : say.join(' and ')}`, h('span', {}, ` (${count} of ${compat.length} releases)`)] : 'Some lines do not work in any single version.', now.problems && count ? h('span', { class: 'why' }, ` In ${id(this.index)}: ${now.first}`) : null);
  }
}

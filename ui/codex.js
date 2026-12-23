// Look anything up: which versions have it, what it looks like there, how a command is written.
import { h, clear, icon, debounce } from './dom.js';
import { loadFile, Components } from '../core/data.js';

const KINDS = [['command', 'Commands'], ['item', 'Items'], ['block', 'Blocks'], ['entity_type', 'Entities'], ['mob_effect', 'Effects'], ['enchantment', 'Enchantments'], ['attribute', 'Attributes'], ['game_rule', 'Game rules'], ['particle_type', 'Particles'], ['data_component_type', 'Components'], ['damage_type', 'Damage types'], ['potion', 'Potions'], ['worldgen/biome', 'Biomes'], ['worldgen/structure', 'Structures'], ['sound_event', 'Sounds'], ['tag/item', 'Item tags'], ['tag/block', 'Block tags'], ['tag/entity_type', 'Entity tags']];

export class Codex {
  constructor(root, { game, onUse, onVersion }) {
    Object.assign(this, { game, onUse, onVersion, kind: 'command', query: '', only: true, limit: 120 });
    this.input = h('input', { type: 'search', placeholder: 'Search everything, for example copper', 'aria-label': 'Search the codex', oninput: debounce(() => { this.query = this.input.value.trim().toLowerCase().replace(/^\/|minecraft:/g, '').replace(/ /g, '_'); this.limit = 120; this.render(); }, 80) });
    this.filter = h('input', { type: 'checkbox', checked: true, onchange: () => { this.only = this.filter.checked; this.render(); } });
    this.kinds = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Kind' }, KINDS.map(([k, name]) => h('button', { 'data-k': k, onclick: () => { this.kind = k; this.limit = 120; this.render(); } }, name, h('span', {}))));
    this.list = h('div', { class: 'entries' });
    this.detail = h('aside', { class: 'entry', 'aria-live': 'polite' });
    this.onlyText = h('span', {});
    root.append(h('div', { class: 'cbar' }, this.input, h('label', { class: 'check' }, this.filter, this.onlyText)), h('div', { class: 'cgrid' }, this.kinds, this.list, this.detail));
    // commands behave like one more registry
    const T = game.commands.raw.trees, pool = game.commands.raw.pool, m = new Map();
    T.forEach((t, i) => { for (const c of Object.keys(pool[t].c)) { if (!m.has(c)) m.set(c, []); const r = m.get(c), l = r.at(-1); if (l && l[1] === i - 1) l[1] = i; else r.push([i, i]); } });
    this.commands = [...m];
  }
  all(kind) { return kind === 'command' ? this.commands : this.game.reg.every(kind); }
  find(kind) {
    const i = this.v.index, q = this.query;
    const hit = this.all(kind).filter(([id, r]) => (!q || id.includes(q)) && (!this.only || r.some(([a, b]) => a <= i && i <= b)));
    return hit.sort((a, b) => (q ? (a[0].startsWith(q) ? 0 : 1) - (b[0].startsWith(q) ? 0 : 1) : 0) || (a[0] < b[0] ? -1 : 1));
  }
  setVersion(v) { this.v = v; this.onlyText.textContent = `Only what ${v.id} has`; if (this.shown) this.render(); }
  open() { this.shown = true; this.render(); }

  render() {
    const counts = new Map(KINDS.map(([k]) => [k, this.find(k)]));
    if (this.query && !counts.get(this.kind).length) { const other = KINDS.find(([k]) => counts.get(k).length); if (other) this.kind = other[0]; }
    [...this.kinds.children].forEach((b) => { const n = counts.get(b.dataset.k).length; b.setAttribute('aria-pressed', String(b.dataset.k === this.kind)); b.lastChild.textContent = n.toLocaleString('en'); b.classList.toggle('none', !n); });
    const hits = counts.get(this.kind), n = this.game.timeline.list.length;
    clear(this.list,
      hits.length ? hits.slice(0, this.limit).map(([id, r]) => h('button', { class: 'row1', 'aria-pressed': String(this.sel?.id === id && this.sel.kind === this.kind), onclick: () => { this.sel = { kind: this.kind, id, r }; this.render(); } }, icon(this.kind, id), h('span', { class: 'id' }, id), h('span', { class: 'life', title: this.life(r) }, r.map(([a, b]) => h('i', { style: { left: `${(a / n) * 100}%`, width: `${((b - a + 1) / n) * 100}%` } })), h('u', { style: { left: `${((this.v.index + 0.5) / n) * 100}%` } })))) : h('p', { class: 'hint' }, this.only ? `Nothing in ${this.v.id} matches. Clear "Only what ${this.v.id} has" to search every version.` : 'Nothing matches in any version.'),
      hits.length > this.limit && h('button', { class: 'more', onclick: () => { this.limit += 300; this.render(); } }, `Show more (${(hits.length - this.limit).toLocaleString('en')} left)`));
    this.show();
  }
  life(r) { const id = (i) => this.game.timeline.list[i].id, end = this.game.timeline.list.length - 1; return r.map(([a, b]) => (b === end ? (a === 0 ? 'In every version' : `Since ${id(a)}`) : a === b ? `Only in ${id(a)}` : `${id(a)} to ${id(b)}`)).join(', '); }

  async show() {
    const s = this.sel;
    if (!s) { clear(this.detail, h('p', { class: 'hint' }, 'Pick an entry to see when it was added, how to write it, and what it can do.')); return; }
    const { game, v } = this, has = s.r.some(([a, b]) => a <= v.index && v.index <= b);
    const base = [h('h3', {}, icon(s.kind, s.id), s.kind === 'command' ? `/${s.id}` : s.id), h('p', {}, this.life(s.r), has ? '' : h('span', { class: 'no' }, `. Not in ${v.id}. `), !has && h('button', { class: 'link', onclick: () => this.onVersion(this.closest(s.r)) }, `Go to ${game.timeline.list[this.closest(s.r)].id}`))];
    const extra = [];
    if (has && s.kind === 'command') {
      const u = game.commands.usage(s.id, v);
      extra.push(h('h4', {}, `How to write it in ${v.id}`), h('ul', { class: 'usage' }, u.map((l) => h('li', {}, h('code', {}, `/${l}`)))), h('button', { onclick: () => this.onUse(`${s.id} `) }, 'Add to the script'));
    }
    if (has && s.kind === 'block') { const st = game.states.get(s.id, v.index); if (st) extra.push(h('h4', {}, 'Block states'), h('dl', { class: 'kv' }, Object.entries(st).map(([k, vals]) => [h('dt', {}, k), h('dd', {}, vals.map((x, i) => h('code', { class: i ? '' : 'def', title: i ? '' : 'Default' }, x)))]))); }
    const use = { item: `give @p ${s.id}`, block: v.setblock && `setblock ~ ~1 ~ ${s.id}`, entity_type: v.setblock && `summon ${s.id} ~ ~1 ~`, mob_effect: v.brigadier ? `effect give @p ${s.id} 30` : `effect @p ${s.id} 30`, game_rule: `gamerule ${s.id} `, particle_type: v.since('1.8') && `particle ${s.id} ~ ~1 ~ 0.3 0.3 0.3 0 10`, sound_event: v.since('1.9') && `playsound ${s.id} master @a` }[s.kind];
    if (has && use) extra.push(h('button', { onclick: () => this.onUse(use) }, 'Add to the script'), h('code', { class: 'line' }, use));
    clear(this.detail, base, extra);
    if (has && s.kind === 'item' && v.items === 'components') {
      const wait = h('p', { class: 'hint' }, 'Loading its components…'); this.detail.append(wait);
      try {
        this.comp ??= new Components(await loadFile('components.json'));
        if (this.sel !== s) return;
        const c = Object.entries(this.comp.get(s.id, v.index)).filter(([, x]) => !(x && typeof x === 'object' && !Object.keys(x).length));
        wait.replaceWith(h('h4', {}, `Components it has by default in ${v.id}`), h('dl', { class: 'kv' }, c.map(([k, x]) => [h('dt', {}, k), h('dd', {}, h('code', {}, JSON.stringify(x, null, 1)))])));
      } catch { wait.textContent = 'Its components could not be loaded. Check the connection and pick it again.'; }
    }
  }
  closest(r) { const i = this.v.index; return r.map(([a, b]) => (i < a ? a : b)).sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0]; }
}

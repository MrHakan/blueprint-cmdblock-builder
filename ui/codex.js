// Look anything up: which versions have it, what it looks like there, how a command is written.
import { h, clear, icon, debounce } from './dom.js';
import { loadFile, Components } from '../core/data.js';
import { modernName, dataValues } from '../core/looks.js';
import { readState } from '../core/model.js';
import { Film, limits } from './stage.js';
import { scenes, hush, play, voice, can } from './sound.js';
import { loadSounds, soundNow, soundCommand } from '../core/sounds.js';
import { lookUp, nameNow } from '../core/book/index.js';
import { Viewer, stock, blockMesh, itemMesh, entityMesh, pictureMesh, sceneMesh, hasBaby, UNSEEN, STAND_IN } from './viewer.js';

const KINDS = [['command', 'Commands'], ['item', 'Items'], ['block', 'Blocks'], ['entity_type', 'Entities'], ['mob_effect', 'Effects'], ['enchantment', 'Enchantments'], ['attribute', 'Attributes'], ['game_rule', 'Game rules'], ['particle_type', 'Particles'], ['data_component_type', 'Components'], ['damage_type', 'Damage types'], ['potion', 'Potions'], ['worldgen/biome', 'Biomes'], ['worldgen/structure', 'Structures'], ['sound_event', 'Sounds'], ['tag/item', 'Item tags'], ['tag/block', 'Block tags'], ['tag/entity_type', 'Entity tags']];

/** Kinds that look like something. The rest are only words. */
const SEEN = new Set(['item', 'block', 'entity_type', 'mob_effect', 'potion', 'enchantment', 'worldgen/biome', 'worldgen/structure', 'particle_type', 'game_rule', 'attribute']);
const big = (x) => (typeof x === 'number' ? x.toLocaleString('en', { maximumFractionDigits: 4 }) : String(x));

export class Codex {
  constructor(root, { game, tables, onUse, onVersion }) {
    Object.assign(this, { game, tables, onUse, onVersion, kind: 'command', query: '', only: true, limit: 120 });
    this.input = h('input', { type: 'search', placeholder: 'Search everything, for example copper', 'aria-label': 'Search the codex', oninput: debounce(() => { this.query = this.input.value.trim().toLowerCase().replace(/^\/|minecraft:/g, '').replace(/ /g, '_'); this.limit = 120; this.render(); }, 80) });
    this.filter = h('input', { type: 'checkbox', checked: true, onchange: () => { this.only = this.filter.checked; this.render(); } });
    this.kinds = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Kind' }, KINDS.map(([k, name]) => h('button', { 'data-k': k, onclick: () => { this.kind = k; this.limit = 120; this.render(); } }, name, h('span', {}))));
    this.list = h('div', { class: 'entries' });
    this.detail = h('aside', { class: 'entry', 'aria-live': 'polite' });
    this.onlyText = h('span', {});
    root.append(h('div', { class: 'cbar' }, this.input, h('label', { class: 'check' }, this.filter, this.onlyText)), h('div', { class: 'cgrid' }, this.kinds, this.list, this.detail));
    this.canvas = h('canvas', { tabindex: '0', role: 'img', 'aria-label': '3D preview. Drag or use the arrow keys to turn it.' });
    this.words = h('canvas', { class: 'words', 'aria-hidden': 'true' }); this.play = h('button', { class: 'play', hidden: true, onclick: () => { const f = this.viewer?.film; if (!f) return; f.playing = !f.playing; this.showPlay(); if (!f.playing) hush(); } });
    this.ear = h('button', { class: 'ear', hidden: true, onclick: () => { scenes.on = !scenes.on; this.listen(); } }); this.ear.innerHTML = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M1 6v4h3l4 3V3L4 6z"/><path class="waves" fill="none" stroke="currentColor" stroke-width="1.5" d="M10.2 5.6q1.6 2.4 0 4.8M12.4 3.8q3 4.2 0 8.4"/><path class="mute" fill="none" stroke="currentColor" stroke-width="1.5" d="m10.5 6 4 4m0-4-4 4"/></svg>';
    this.slice = h('input', { type: 'range', min: '1', 'aria-label': 'Show only the layers up to here', oninput: debounce(() => this.cutScene(), 40) });
    this.baby = h('input', { type: 'checkbox', onchange: () => this.preview() });
    this.hint = h('p', { class: 'shint' }); this.sliceRow = h('label', { class: 'cut', hidden: true }, h('span', {}, 'Cut off above'), this.slice); this.babyRow = h('label', { class: 'check', hidden: true }, this.baby, 'Baby');
    this.stage = h('figure', { class: 'stage' }, this.canvas, this.words, h('span', { class: 'busy', hidden: true }), h('button', { class: 'grow', title: 'Bigger or smaller', 'aria-label': 'Bigger or smaller preview', onclick: () => root.classList.toggle('large') }, '⤢'), this.play, this.ear, h('figcaption', {}, this.sliceRow, this.babyRow, this.hint));
    // commands behave like one more registry
    const T = game.commands.raw.trees, pool = game.commands.raw.pool, m = new Map();
    T.forEach((t, i) => { for (const c of Object.keys(pool[t].c)) { if (!m.has(c)) m.set(c, []); const r = m.get(c), l = r.at(-1); if (l && l[1] === i - 1) l[1] = i; else r.push([i, i]); } });
    this.commands = [...m];
  }
  all(kind) { return kind === 'command' ? this.commands : this.game.reg.every(kind); }
  find(kind) {
    const i = this.v.index, q = this.query;
    const hit = this.all(kind).filter(([id, r]) => (!q || id.toLowerCase().includes(q) || (kind === 'sound_event' && this.says(id, i).includes(q))) && (!this.only || r.some(([a, b]) => a <= i && i <= b)));
    return hit.sort((a, b) => (q ? (a[0].startsWith(q) ? 0 : 1) - (b[0].startsWith(q) ? 0 : 1) : 0) || (a[0] < b[0] ? -1 : 1));
  }
  /** Sounds are also found by what their subtitle says, such as "zombie groans". */
  says(id, i) { return this.sounds?.get(id, i)?.say.toLowerCase().replace(/ /g, '_') || ''; }
  setVersion(v) { this.v = v; this.onlyText.textContent = `Only what ${v.id} has`; if (this.shown) this.render(); }
  open() { this.shown = true; this.render(); if (this.viewer?.film) this.listen(); }
  /** The codex is no longer on the page: nothing should go on sounding. */
  close() { this.shown = false; hush(); const f = this.viewer?.film; if (f) f.sound = null; }

  pick(kind, id, r) {
    hush(); this.sel = { kind, id, r }; this.state = {}; this.data = null; this.value = undefined; this.tone = null; this.baby.checked = false; this.render(); this.onPick?.(`${kind}/${id}`);
    if (matchMedia('(max-width: 860px)').matches) this.detail.scrollIntoView();       // on a phone it stands under the list
  }
  /** Open an entry from an address such as item/diamond_sword. */
  go(path) {
    const kind = KINDS.map(([k]) => k).filter((k) => path === k || path.startsWith(`${k}/`)).sort((a, b) => b.length - a.length)[0]; if (!kind) return;
    const id = path.slice(kind.length + 1), hit = id && this.all(kind).find(([x]) => x === id); this.kind = kind;
    if (hit && !(this.sel?.kind === kind && this.sel.id === id)) this.pick(kind, id, hit[1]); else this.render();
    if (hit) this.reveal();
  }
  /** Bring the chosen entry into view in the list, which starts out with only its first rows. */
  reveal() {
    const s = this.sel, place = () => this.find(s.kind).findIndex(([x]) => x === s.id);
    if (place() < 0 && this.query) { this.query = this.input.value = ''; this.render(); }
    const at = place(); if (at < 0) return;                                            // this version does not have it
    if (at >= this.limit) { this.limit = at + 60; this.render(); }
    const go = () => {
      const row = this.list.querySelector('[aria-pressed=true]')?.getBoundingClientRect(), box = this.list.getBoundingClientRect(); if (!row) return;
      if (row.top < box.top || row.bottom > box.bottom) this.list.scrollTop += row.top - box.top - (box.height - row.height) / 2;
    };
    go(); requestAnimationFrame(() => requestAnimationFrame(go));                      // rows out of sight only have a guessed height until they are drawn
  }
  /** The first version whose commands know this kind of thing by name. */
  begins(kind) { this.starts ??= new Map(); if (!this.starts.has(kind)) this.starts.set(kind, Math.min(...this.all(kind).flatMap(([, r]) => r.map(([a]) => a)))); return this.starts.get(kind); }

  render() {
    if (this.kind === 'sound_event' && !this.sounds) loadSounds().then((S) => { if (!this.sounds) { this.sounds = S; if (this.query) this.render(); } }).catch(() => {});
    const counts = new Map(KINDS.map(([k]) => [k, this.find(k)]));
    if (this.query && !counts.get(this.kind).length) { const other = KINDS.find(([k]) => counts.get(k).length); if (other) this.kind = other[0]; }
    [...this.kinds.children].forEach((b) => { const n = counts.get(b.dataset.k).length; b.setAttribute('aria-pressed', String(b.dataset.k === this.kind)); b.lastChild.textContent = this.only && this.v.index < this.begins(b.dataset.k) ? '–' : n.toLocaleString('en'); b.classList.toggle('none', !n); });
    const hits = counts.get(this.kind), n = this.game.timeline.list.length;
    clear(this.list,
      hits.length ? hits.slice(0, this.limit).map(([id, r]) => h('button', { class: 'row1', 'aria-pressed': String(this.sel?.id === id && this.sel.kind === this.kind), onclick: () => { this.pick(this.kind, id, r); if (this.kind === 'sound_event') this.hear(); } }, icon(this.kind, id), h('span', { class: 'id' }, id), h('span', { class: 'life', title: this.life(r) }, r.map(([a, b]) => h('i', { style: { left: `${(a / n) * 100}%`, width: `${((b - a + 1) / n) * 100}%` } })), h('u', { style: { left: `${((this.v.index + 0.5) / n) * 100}%` } })))) : this.only && this.v.index < this.begins(this.kind) ? h('p', { class: 'hint' }, `Commands in ${this.v.id} do not use names for this, so there is no list. That starts with ${this.game.timeline.list[this.begins(this.kind)].id}. `, h('button', { class: 'link', onclick: () => this.onVersion(this.begins(this.kind)) }, `Go to ${this.game.timeline.list[this.begins(this.kind)].id}`)) : h('p', { class: 'hint' }, this.only ? `Nothing in ${this.v.id} matches. Clear "Only what ${this.v.id} has" to search every version.` : 'Nothing matches in any version.'),
      hits.length > this.limit && h('button', { class: 'more', onclick: () => { this.limit += 300; this.render(); } }, `Show more (${(hits.length - this.limit).toLocaleString('en')} left)`));
    this.show();
  }
  life(r) { const id = (i) => this.game.timeline.list[i].id, end = this.game.timeline.list.length - 1; return r.map(([a, b]) => (b === end ? (a === 0 ? 'In every version' : `Since ${id(a)}`) : a === b ? `Only in ${id(a)}` : `${id(a)} to ${id(b)}`)).join(', '); }

  async show() {
    const s = this.sel;
    if (!s) { clear(this.detail, h('p', { class: 'hint' }, 'Pick an entry to see which versions know it, how to write it, and what it can do.')); return; }
    const { game, v } = this, has = s.r.some(([a, b]) => a <= v.index && v.index <= b);
    const base = [h('h3', {}, icon(s.kind, s.id), s.kind === 'command' ? `/${s.id}` : s.id), h('p', {}, s.kind === 'command' ? this.life(s.r) : `Commands know this name: ${this.life(s.r).replace(/^[SIO]/, (c) => c.toLowerCase())}`, has ? '' : h('span', { class: 'no' }, `. Not in ${v.id}. `), !has && h('button', { class: 'link', onclick: () => this.onVersion(this.closest(s.r)) }, `Go to ${game.timeline.list[this.closest(s.r)].id}`))];
    const extra = [], book = lookUp(s.kind, s.id, v), about = book && h('p', { class: 'what' }, book.text); if (book?.control && this.value === undefined) this.value = book.control.value;
    if (book?.control) extra.push(this.dial(book, has));
    const today = (x) => (s.kind === 'sound_event' ? soundNow(x, this.tables) : nameNow(s.kind, x)), name = s.kind === 'sound_event' ? today(s.id) : book?.name;
    const other = name ? this.all(s.kind).filter(([x]) => x !== s.id && today(x) === name) : [];
    if (other.length) base.push(h('p', { class: 'aka' }, 'Other names: ', other.map(([x, r], i) => [i ? ', ' : '', h('button', { class: 'link', title: this.life(r), onclick: () => { this.sel = { kind: s.kind, id: x, r }; this.value = undefined; this.render(); } }, x), ` (${this.life(r).toLowerCase()})`])));
    if (s.kind === 'sound_event') extra.push(this.tune(s, has));
    if (book?.sound) extra.push(h('p', { class: 'aka' }, 'The particle itself is silent. In the game this sound goes with it: ', h('button', { class: 'link', onclick: () => { const r = this.all('sound_event').find(([x]) => x === book.sound)[1]; if (!r.some(([a, b]) => a <= v.index && v.index <= b)) this.only = this.filter.checked = false; hush(); this.query = this.input.value = ''; this.kind = 'sound_event'; this.tone = null; this.sel = { kind: 'sound_event', id: book.sound, r }; this.render(); this.reveal(); this.hear(); } }, book.sound)));
    if (has && s.kind === 'command') {
      const u = game.commands.usage(s.id, v);
      extra.push(h('h4', {}, `How to write it in ${v.id}`), this.ways(u), h('button', { onclick: () => this.onUse(`${s.id} `) }, 'Add to the script'));
    }
    const st = has && s.kind === 'block' ? game.states.get(s.id, v.index) : null, old = !v.brigadier && (s.kind === 'block' || s.kind === 'item') ? dataValues(s.kind, s.id, this.tables) : [];
    if (st && v.brigadier) extra.push(h('h4', {}, 'Block states'), h('dl', { class: 'kv' }, Object.entries(st).map(([k, vals]) => [h('dt', {}, k), h('dd', {}, vals.map((x, i) => h('button', { class: `val${i ? '' : ' def'}`, title: i ? '' : 'Default', 'aria-pressed': String((this.state[k] ?? vals[0]) === x), onclick: () => { this.state = { ...this.state, [k]: x }; if (!i) delete this.state[k]; this.show(); } }, x)))])));
    if (old.length > 1) extra.push(h('h4', {}, 'Data values'), h('div', { class: 'vals' }, old.map(([m, name]) => h('button', { class: 'val', title: `Called ${name} since 1.13`, 'aria-pressed': String((this.data ?? old[0][0]) === m), onclick: () => { this.data = m; this.show(); } }, `${m} `, h('span', {}, name.replace(/\[.*/, '').replace(/_/g, ' '))))));
    const chosen = st && v.brigadier ? Object.entries(this.state).map((e) => e.join('=')).join(',') : '';
    const use = { item: `give @p ${s.id}${this.data ? ` 1 ${this.data}` : ''}`, 'worldgen/biome': v.since('1.19') ? `locate biome ${s.id}` : v.since('1.16') && `locatebiome ${s.id}`, 'worldgen/structure': v.since('1.19') ? `place structure ${s.id}` : v.since('1.11') && `locate ${s.id}`, block: v.setblock && `setblock ~ ~1 ~ ${s.id}${chosen ? `[${chosen}]` : this.data ? ` ${this.data}` : ''}`, entity_type: v.setblock && `summon ${s.id} ~ ~1 ~`, mob_effect: v.brigadier ? `effect give @p ${s.id} 30` : `effect @p ${s.id} 30`, particle_type: book?.command, }[s.kind];
    if (has && use) extra.push(h('button', { onclick: () => this.onUse(use) }, 'Add to the script'), h('code', { class: 'line' }, use));
    const seen = SEEN.has(s.kind) && !(s.kind === 'worldgen/biome' && s.id === 'the_void');
    clear(this.detail, base, about, seen && (!book || book.scene) && this.stage, extra); if (book?.scene) this.act(book); else if (seen && !book) this.preview();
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
  /** Every form of a command. Where there are many, the ones that start alike fold into one line. */
  ways(lines) {
    const row = (l) => h('li', {}, h('code', {}, `/${l}`)), groups = new Map();
    if (lines.length <= 40) return h('ul', { class: 'usage' }, lines.map(row));
    for (const l of lines) { const k = l.split(' ').slice(0, 2).join(' '); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
    return h('ul', { class: 'usage' }, [...groups].map(([k, ls]) => (ls.length < 4 ? ls.map(row) : h('li', {}, h('details', {}, h('summary', {}, h('code', {}, `/${k} …`), ` ${ls.length} ways`), h('ul', { class: 'usage' }, ls.map(row)))))));
  }
  /** What can be chosen for a rule or an attribute: the scene and the command follow it. */
  dial(book, has) {
    const s = this.sel, c = book.control, line = h('code', { class: 'line' }), text = () => book.command(this.value), give = h('button', { onclick: () => this.onUse(text()) }, 'Add to the script'), chips = [];
    const pick = (x) => { this.value = x; hush(); if (this.viewer?.film && this.shownKey === `${s.kind} ${s.id}`) { this.viewer.film.set(x); } mark(); }, mark = () => { line.textContent = text() || ''; chips.forEach(([b, x]) => b.setAttribute('aria-pressed', String(x === this.value))); if (out) out.textContent = big(this.value); };
    const chip = (x, name) => { const b = h('button', { class: `val${x === c.value ? ' def' : ''}`, title: x === c.value ? 'Usual' : '', onclick: () => pick(x) }, name); chips.push([b, x]); return b; }; let out = null, tool;
    if (c.type === 'switch') tool = [chip(true, 'true'), chip(false, 'false')]; else if (c.type === 'steps') tool = c.list.map((x) => chip(x, big(x)));
    else if (c.type === 'text') tool = [h('input', { type: 'text', value: this.value, 'aria-label': 'Value', oninput: (e) => pick(e.target.value) })]; else { out = h('output', {}); const slide = h('input', { type: 'range', min: String(c.min), max: String(c.max), step: String(c.step), 'aria-label': `Value of ${s.id}`, oninput: () => pick(Number(slide.value)) }); slide.value = String(this.value); tool = [slide, out, chip(c.value, `Usual: ${big(c.value)}`)]; }
    const span = h('p', { class: 'hint' }); limits().then((m) => { const l = (s.kind === 'game_rule' ? m.rules : m.attributes)[book.name]; if (!l) return; const lo = l[1], hi = l[2]; if (s.kind === 'attribute') span.textContent = `${l[3] === null ? `Usual: ${big(l[0])}, but every mob has its own.` : `Usual for players: ${big(l[3])}.`} Allowed: ${big(lo)} to ${big(hi)}.`; else if (l.length > 1) span.textContent = `Usual: ${big(l[0])}. Allowed: ${hi >= 2147483647 ? `${big(lo)} or more` : `${big(lo)} to ${big(hi)}`}.`; }).catch(() => {});
    mark(); return h('div', { class: 'dial' }, h('div', { class: `tool ${c.type}`, role: 'group', 'aria-label': 'Try a value' }, tool), has && text() ? [give, line] : [], span);
  }
  /** The version whose sounds are played: this one, or the closest that has the sound. */
  heardIn(s) { return s.r.some(([a, b]) => a <= this.v.index && this.v.index <= b) ? this.v.index : this.closest(s.r); }
  /** Plays the picked sound, or one take of it. */
  async hear(take) {
    const s = this.sel, tone = (this.tone ??= { volume: 1, pitch: 1 }); hush();
    try {
      this.sounds ??= await loadSounds(); if (this.sel !== s) return; const t = take || this.sounds.pick(s.id, this.heardIn(s)); if (!t?.url) return; const a = await play(t, tone); if (!a || this.sel !== s) return;
      const show = (on) => { const box = this.detail.querySelector('.heard'); if (!box) return; box.classList.toggle('on', on); for (const b of box.querySelectorAll('[data-take]')) b.setAttribute('aria-pressed', String(on && b.dataset.take === t.name)); const main = box.querySelector('.go'); if (main) main.textContent = on ? '■ Stop' : '▶ Play'; };
      show(true); const bar = () => { const x = this.detail.querySelector('.heard i'); if (x) x.style.width = `${a.duration ? (a.currentTime / a.duration) * 100 : 0}%`; if (!a.paused && !a.ended) requestAnimationFrame(bar); else if (x) x.style.width = '0'; }; bar(); this.running = a; a.addEventListener('ended', () => { if (this.running === a) { this.running = null; show(false); } });
    } catch (e) { const p = this.detail.querySelector('.heard .why'); if (p) { p.hidden = false; p.textContent = can() ? 'The sound could not be loaded from Mojang\'s server. Check the connection and try again.' : 'This browser cannot play the game\'s sound files (Ogg Vorbis).'; } }
  }
  /** Everything about one sound: its subtitle, its takes, how loud and how high. */
  tune(s, has) {
    const v = this.v, box = h('div', { class: 'heard' }), tone = (this.tone ??= { volume: 1, pitch: 1 }), line = h('code', { class: 'line' }), text = () => soundCommand(s.id, v, tone);
    const far = h('span', {}), slide = (key, name, min, max, step) => { const out = h('output', {}), i = h('input', { type: 'range', min, max, step, 'aria-label': name, oninput: () => { tone[key] = Number(i.value); mark(); }, onchange: () => this.hear() }); i.value = String(tone[key]); return [h('label', {}, h('span', {}, name), i, out), () => { out.textContent = String(tone[key]); }]; }, [vol, m1] = slide('volume', 'Volume', '0.1', '4', '0.1'), [pit, m2] = slide('pitch', 'Pitch', '0.5', '2', '0.05');
    const mark = () => { m1(); m2(); line.textContent = text(); far.textContent = tone.volume > 1 ? `Not louder above 1, but heard ${Math.round(16 * tone.volume)} blocks away instead of 16.` : ''; }; mark();
    loadSounds().then((S) => {
      this.sounds = S; if (this.sel !== s || !box.isConnected) return; const i = this.heardIn(s), e = S.get(s.id, i), plays = e?.plays || [];
      if (!plays.length) { box.replaceChildren(h('p', { class: 'hint' }, 'The game has this sound, but plays nothing for it.')); return; }
      const takes = plays.length > 1 ? h('div', { class: 'vals', role: 'group', 'aria-label': 'Takes' }, plays.map((p, k) => { const last = p.name.split('/').at(-1), more = [p.name, p.volume !== 1 && `volume ${p.volume}`, p.pitch !== 1 && `pitch ${p.pitch}`, p.weight !== 1 && `${p.weight} times as likely`].filter(Boolean).join(', '); return h('button', { class: 'val', 'data-take': p.name, title: more, 'aria-label': `Play take ${k + 1}: ${more}`, 'aria-pressed': 'false', onclick: () => this.hear(p.event ? S.pick(p.event, i) : p) }, last); })) : null;
      box.replaceChildren(...[h('p', { class: 'what' }, e.say ? `“${e.say}”` : 'It has no subtitle.'), h('div', { class: 'row' }, h('button', { class: 'go', onclick: () => (this.running ? hush() : this.hear()) }, this.running ? '■ Stop' : '▶ Play'), h('span', { class: 'hint' }, plays.length > 1 ? `${plays.length} takes. The game picks one each time.` : plays[0].stream ? 'One long recording.' : 'One take.')), h('b', { class: 'bar' }, h('i', {})), takes, vol, pit, h('p', { class: 'hint' }, far, i !== v.index ? ` Played as in ${this.game.timeline.get(i).id}.` : ''), h('p', { class: 'hint why', role: 'status', hidden: true })].filter(Boolean));
    }).catch(() => { box.replaceChildren(h('p', { class: 'hint' }, 'The list of sounds could not be loaded. Check the connection and pick it again.')); });
    box.append(h('p', { class: 'hint' }, 'Loading its takes…')); const give = v.since('1.6.1') && has;
    return [box, give && h('button', { onclick: () => this.onUse(text()) }, 'Add to the script'), give && line, h('p', { class: 'hint' }, 'Sounds are played from Mojang\'s own server.')];
  }
  /** Turns the sound of the running scene on or off, as the reader left it. */
  listen() {
    const f = this.viewer?.film; this.ear.hidden = !f || !f.audible; const on = scenes.on; this.ear.classList.toggle('off', !on); this.ear.setAttribute('aria-pressed', String(on)); this.ear.setAttribute('aria-label', on ? 'Turn the sound off' : 'Turn the sound on'); this.ear.title = on ? 'Turn the sound off' : 'Turn the sound on'; if (!f) return; f.sound = null;
    if (on) voice(this.game.timeline.latest.index).then((say) => { if (this.viewer?.film === f && scenes.on && this.shown) f.sound = say; }).catch(() => {});
  }
  showPlay() { this.listen(); const f = this.viewer?.film; this.play.hidden = !f; if (!f) return; this.play.textContent = f.playing ? '❚❚' : '▶'; this.play.setAttribute('aria-label', f.playing ? 'Pause the preview' : 'Play the preview'); }
  /** Plays the scene of a particle, a rule or an attribute. */
  async act(book) {
    const s = this.sel, key = `${s.kind} ${s.id}`, busy = this.stage.querySelector('.busy'), say = (t) => { busy.textContent = t; busy.hidden = !t; }; if (this.shownKey === key && this.viewer?.film) return; this.stage.classList.add('wait'); const mine = (this.turn = (this.turn || 0) + 1), late = () => mine !== this.turn;
    this.viewer ??= new Viewer(this.canvas); if (!this.viewer.ok) { this.stage.classList.add('off'); return say('The 3D preview needs WebGL 2, which this browser does not offer.'); }
    const wait = setTimeout(() => { if (!late()) say('Loading the preview…'); }, 150), latest = this.game.timeline.latest;
    try {
      const film = new Film(this.viewer, { scene: book.scene, canvas: this.words, value: this.value, states: (id) => this.game.states.get(id, latest.index) }); await film.load(); if (late()) return film.drop(); clearTimeout(wait); say(''); this.stage.classList.remove('wait'); this.stage.classList.remove('off'); film.value = this.value; film.start(); this.shownKey = this.stage.dataset.shown = key; this.scene = null; this.sliceRow.hidden = this.babyRow.hidden = true; this.showPlay();
      const notes = []; if (s.kind === 'particle_type') notes.push('This is what the command below shows, run again and again.'); if (this.v.index !== latest.index && s.kind === 'particle_type') notes.push(`Drawn as it looks in ${latest.id}.`); this.hint.textContent = notes.join(' '); this.hint.hidden = !notes.length;
    } catch (e) { if (late()) return; clearTimeout(wait); console.error(e); this.stage.classList.add('off'); say('The preview could not be loaded. Check the connection and pick it again.'); }
  }
  /** Fill the stage with whatever is picked. Quick clicks are fine: only the last one is shown. */
  async preview() {
    const s = this.sel, { v, tables } = this, mine = (this.turn = (this.turn || 0) + 1), key = `${s.kind} ${s.id}`, keep = this.shownKey === key, late = () => mine !== this.turn;
    this.viewer ??= new Viewer(this.canvas); const busy = this.stage.querySelector('.busy'), say = (t) => { busy.textContent = t; busy.hidden = !t; };
    if (!this.viewer.ok) { this.stage.classList.add('off'); return say('The 3D preview needs WebGL 2, which this browser does not offer.'); }
    this.stage.classList.toggle('wait', !keep);           // nothing of the last entry stays while this one loads
    const wait = setTimeout(() => { if (!late()) say('Loading the preview…'); }, 150), notes = []; let mesh = null, name = modernName(s.kind, s.id, v, tables), view = {}, scene = false, baby = false;
    try {
      if (this.data !== null && this.data !== undefined && !v.brigadier) name = dataValues(s.kind, s.id, tables).find(([m]) => m === this.data)?.[1] || name;
      const { raw } = await stock();
      switch (s.kind) {
        case 'item': mesh = await itemMesh(name.replace(/\[.*/, '')); view = { yaw: 0.45, pitch: 0.3 }; break;
        case 'potion': mesh = await itemMesh('potion', { colours: { potion: raw.potions[s.id] ?? 0xf800f8 } }); view = { yaw: 0.45, pitch: 0.3 }; break;
        case 'enchantment': mesh = await itemMesh('enchanted_book'); view = { yaw: 0.45, pitch: 0.3 }; notes.push('Every enchantment looks the same as a book.'); break;
        case 'mob_effect': mesh = await pictureMesh(new URL(`../assets/effects/${s.id}.png`, import.meta.url).href); view = { yaw: 0.45, pitch: 0.3 }; break;
        case 'block': { const [id, given] = readState(name), all = this.game.states.get(id, this.game.timeline.latest.index) || {}, first = Object.fromEntries(Object.entries(all).map(([k, x]) => [k, x[0]])); mesh = await blockMesh(id, { ...first, ...given, ...(v.brigadier ? this.state : {}) }); name = id; break; }
        case 'entity_type': baby = await hasBaby(name); if (UNSEEN[name]) notes.push(UNSEEN[name]); else mesh = await entityMesh(name, { baby: baby && this.baby.checked }); if (STAND_IN[name]) notes.push(STAND_IN[name]); view = { yaw: 0.5, pitch: 0.2 }; break;
        default: scene = s.kind === 'worldgen/biome' ? 'biome' : 'structure'; mesh = await sceneMesh(scene, name).catch(() => null); view = { yaw: 0.7, pitch: 0.62 };
      }
      if (late()) return; clearTimeout(wait); say(mesh ? '' : notes[0] || 'There is no preview for this one.'); this.stage.classList.toggle('off', !mesh);
      await this.viewer.show(mesh, { keep, ...view }); if (late()) return; this.stage.classList.remove('wait'); if (!keep && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.viewer.spin = true;
      this.shownKey = this.stage.dataset.shown = key; this.showPlay(); this.scene = scene && mesh ? [scene, name] : null; this.sliceRow.hidden = !this.scene; this.babyRow.hidden = !baby;
      if (this.scene && !keep) { this.slice.max = mesh.scene.sy; this.slice.value = mesh.scene.sy; }
      const sky = mesh?.scene?.sky ?? mesh?.scene?.fog; this.canvas.style.background = sky === undefined ? '' : `linear-gradient(#${sky.toString(16).padStart(6, '0')}, #${(mesh.scene.fog ?? sky).toString(16).padStart(6, '0')})`;
      const latest = this.game.timeline.latest; if (mesh && name.replace(/\[.*/, '') !== s.id && !['potion', 'enchantment'].includes(s.kind)) notes.push(`Drawn as ${name.replace(/\[.*/, '')}, its name in ${latest.id}.`); else if (mesh && v.index !== latest.index) notes.push(`Drawn as it looks in ${latest.id}.`);
      if (scene === 'biome') notes.unshift('A real piece of this biome, 32 blocks wide.');
      this.hint.textContent = mesh ? notes.join(' ') : ''; this.hint.hidden = !this.hint.textContent;
    } catch (e) { if (late()) return; clearTimeout(wait); console.error(e); this.stage.classList.add('off'); say('The preview could not be loaded. Check the connection and pick it again.'); }
  }
  async cutScene() { if (!this.scene) return; const mine = ++this.turn, mesh = await sceneMesh(...this.scene, { top: Number(this.slice.value) }); if (mine !== this.turn) return; const { lo, hi } = this.viewer.mesh; Object.assign(mesh, { lo, hi }); await this.viewer.show(mesh, { keep: true }); }
  closest(r) { const i = this.v.index; return r.map(([a, b]) => (i < a ? a : b)).sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0]; }
}

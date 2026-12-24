// The screen editor: type and paint text right on a picture of the game, then put it into the blueprint.
import { h, clear, toast, copy, icon } from './dom.js';
import { GameFont, css } from './font.js';
import { Viewer, sceneMesh } from './viewer.js';
import { KINDS, COLOURS, STYLES, BAR_COLOURS, BAR_STYLES, fit, commandsFor, findIn, tidy, textOf, lines } from '../core/screen.js';

const PLACES = [['plains', 'Plains'], ['cherry_grove', 'Cherry grove'], ['desert', 'Desert'], ['snowy_taiga', 'Snowy taiga'], ['badlands', 'Badlands'], ['warm_ocean', 'Warm ocean'], ['crimson_forest', 'Crimson forest'], ['the_end', 'The End'], ['lush_caves', 'Lush caves']];
const RUNS = { setup: 'once, when it is placed', controller: 'every tick', manual: 'when a button is pressed', chat: 'once, from chat' };
const HUD = ['title', 'actionbar', 'bossbar', 'sidebar', 'chat'], STYLE_NAMES = { bold: ['B', 'Bold'], italic: ['I', 'Italic'], underlined: ['U', 'Underlined'], strikethrough: ['S', 'Struck through'], obfuscated: ['?', 'Scrambled'] };
const ONE_LINE = new Set(['title.title', 'title.subtitle', 'actionbar.text', 'bossbar.text', 'sidebar.title', 'item.name']);
const clone = (x) => structuredClone(x);

export class ScreenEditor {
  /**
   * @param api.state() what is remembered with the project   @param api.save()   @param api.script()
   * @param api.put(runs, kind, el, commands) adds to the blueprint and returns a link to it
   * @param api.replace(link, kind, el, commands)   @param api.linked(link) is it still there?
   */
  constructor(root, api) {
    Object.assign(this, api, { api, kind: 'title', part: 'title', page: 0, seed: 0, spots: [] });
    this.back = h('canvas', { class: 'sback', 'aria-hidden': 'true' }); this.canvas = h('canvas', { class: 'sfront', role: 'img', 'aria-label': 'Game preview. Click a text to edit it.' });
    // the text box is where typing really happens, so selecting, copying, undoing and phone keyboards all work
    this.box = h('textarea', { class: 'sbox', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'Text' });
    this.stage = h('div', { class: 'sstage' }, this.back, this.canvas);
    this.list = h('div', { class: 'slist', role: 'group', 'aria-label': 'What to make' }); this.found = h('div', { class: 'sfound' });
    this.bar = h('div', { class: 'sbar', role: 'toolbar', 'aria-label': 'Text style' }); this.side = h('div', { class: 'sside' }); this.out = h('div', { class: 'sout' });
    root.append(h('div', { class: 'sleft' }, this.list, this.found), h('div', { class: 'smid' }, this.stage, h('label', { class: 'stype' }, this.boxName = h('span', {}), this.box), this.bar, this.out), this.side);
    this.box.addEventListener('input', () => this.typed()); for (const e of ['select', 'keyup', 'pointerup', 'focus', 'blur']) this.box.addEventListener(e, () => this.moved());
    document.addEventListener('selectionchange', () => { if (document.activeElement === this.box) this.moved(); });
    this.box.addEventListener('keydown', (e) => { const s = (e.ctrlKey || e.metaKey) && { b: 'bold', i: 'italic', u: 'underlined' }[e.key.toLowerCase()]; if (s) { e.preventDefault(); this.paint({ [s]: !this.now()[s] }); } if (e.key === 'Enter' && ONE_LINE.has(`${this.kind}.${this.part}`)) e.preventDefault(); });
    let from = null; const c = this.canvas;
    c.addEventListener('pointerdown', (e) => { const hit = this.hit(e); if (!hit) return; e.preventDefault(); if (hit.kind !== this.kind || hit.part !== this.part) { this.pick(hit.kind, hit.part); this.draw(); } const i = this.letter(e); from = i; this.box.focus({ preventScroll: true }); this.box.setSelectionRange(i, i); this.moved(); c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => { if (from === null) { c.style.cursor = this.hit(e) ? 'text' : ''; return; } const i = this.letter(e); this.box.setSelectionRange(Math.min(from, i), Math.max(from, i), i < from ? 'backward' : 'forward'); this.moved(); });
    c.addEventListener('pointerup', () => { from = null; }); c.addEventListener('dblclick', () => { const t = this.box.value, i = this.box.selectionStart, a = t.slice(0, i).search(/\S+$/), b = t.slice(i).search(/\s|$/); this.box.setSelectionRange(a < 0 ? i : a, i + b); this.moved(); });
    new ResizeObserver(() => this.draw()).observe(this.stage);
    setInterval(() => { if (!this.shown || document.hidden) return; this.seed++; if (document.activeElement === this.box || this.moving) this.draw(); }, 500);
  }
  get els() { const s = this.api.state(); s.els ??= Object.fromEntries(Object.entries(KINDS).map(([k, K]) => [k, K.make()])); s.links ??= {}; s.runs ??= {}; s.hide ??= []; s.place ??= 'plains'; return s.els; }
  get el() { return this.els[this.kind]; }
  runs(part = this.part) { return this.kind === 'book' ? this.el.pages[this.page] : this.el[part]; }
  setRuns(r) { if (this.kind === 'book') this.el.pages[this.page] = r; else this.el[this.part] = r; }

  setVersion(v) { this.v = v; if (this.shown) this.render(); }
  async open() {
    this.shown = true; void this.els; this.render();
    if (!this.font) try { this.font = await GameFont.load(); this.draw(); } catch { toast('The game font could not be loaded. Check the connection and open this again.', { tone: 'bad' }); }
    this.backdrop();
  }
  close() { this.shown = false; }
  /** Show something in the editor: a kind to start on, or what a card or a script line holds. */
  load(kind, el, link) { this.els[kind] = { ...KINDS[kind].make(), ...clone(el) }; this.api.state().links[kind] = link || null; const st = this.api.state(); st.hide = st.hide.filter((k) => k !== kind); this.pick(kind, Object.keys(KINDS[kind].texts).find((p) => kind !== 'title' || textOf(el[p])) || Object.keys(KINDS[kind].texts)[0]); this.api.save(); }

  async backdrop() {
    const st = this.api.state(); if (this.placeShown === st.place) return; this.viewer ??= new Viewer(this.back, { fixed: { eye: [16, 20, 31], yaw: 0, pitch: 0.12, fov: 1.15 }, spin: false }); if (!this.viewer.ok) return;
    const want = (this.placeShown = st.place); let mesh; try { mesh = await sceneMesh('biome', want); } catch { this.placeShown = null; return; } if (want !== st.place) return;
    const sc = mesh.scene, at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= sc.sx || y >= sc.sy || z >= sc.sz ? 'air' : sc.p[sc.ids[(y * sc.sz + z) * sc.sx + x]]), open = (s) => /^(air|water|short_grass|fern|bush|seagrass|dandelion|poppy|azure|pink_petals|leaf_litter|snow\[)/.test(s);
    // stand on some edge of the piece, where one can see furthest across it and still has ground below
    let best = null; const N = sc.sx, half = N / 2; for (let side = 0; side < 4; side++) { const yaw = (side * Math.PI) / 2, sn = Math.round(Math.sin(yaw)), cs = Math.round(Math.cos(yaw)); for (let i = 4; i < N - 4; i += 2) {
      const ex = half + (i - half + 0.5) * cs + (half - 1.5) * sn, ez = half - (i - half + 0.5) * sn + (half - 1.5) * cs; let gy = sc.sy - 1; while (gy > 0 && (open(at(Math.floor(ex), gy, Math.floor(ez))) || /leaves/.test(at(Math.floor(ex), gy, Math.floor(ez))))) gy--; const ey = gy + 3.6; let score = 0;
      for (const a of [-0.55, -0.3, 0, 0.3, 0.55]) for (const p of [-0.12, 0.02, 0.2, 0.35]) { const dx = -Math.sin(yaw + a), dz = -Math.cos(yaw + a); let d = 0; while (d < 24 && open(at(Math.floor(ex + dx * d), Math.floor(ey - p * d), Math.floor(ez + dz * d)))) d += 0.7; score += p > 0.1 && d >= 24 ? -12 : Math.min(d, 14); }
      if (!best || score > best.score) best = { score, eye: [ex, ey, ez], yaw }; } }
    const sky = sc.sky ?? sc.fog ?? 0x7ba4ff, c = [16, 8, 0].map((s) => ((sky >> s) & 255) / 255); this.viewer.fixed = { eye: best.eye, yaw: best.yaw, pitch: 0.1, fov: 1.15, fog: [...c, 0.85], far: 42 };
    this.back.style.background = `linear-gradient(#${sky.toString(16).padStart(6, '0')} 20%, #${(sc.fog ?? sky).toString(16).padStart(6, '0')} 62%)`; await this.viewer.show(mesh);
  }

  pick(kind, part) { this.kind = kind; this.part = part && KINDS[kind].texts[part] ? part : Object.keys(KINDS[kind].texts)[0]; this.page = Math.min(this.page, (this.el.pages?.length || 1) - 1); this.pen = null; this.render(); }

  // ---------------------------------------------------------------------------------------- the panels
  render() {
    const st = this.api.state(), { v } = this; void this.els;
    clear(this.list, Object.entries(KINDS).map(([k, K]) => h('div', { class: 'srow' }, h('button', { 'aria-pressed': String(k === this.kind), class: v.since(K.since) ? '' : 'none', onclick: () => this.pick(k) }, K.name), HUD.includes(k) && h('input', { type: 'checkbox', checked: !st.hide.includes(k), title: 'Show it in the preview', 'aria-label': `Show ${K.name} in the preview`, onchange: (e) => { st.hide = e.target.checked ? st.hide.filter((x) => x !== k) : [...st.hide, k]; this.api.save(); this.draw(); } }))));
    const found = findIn(this.api.script()); clear(this.found, found.length > 0 && [h('h4', {}, 'In your script'), found.slice(0, 12).map((f) => h('button', { class: 'sget', title: f.lines.join('\n'), onclick: () => { this.load(f.kind, f.el, { lines: f.lines }); toast(`Line ${f.at + 1} is open for editing`); } }, h('b', {}, KINDS[f.kind].name), ` ${textOf(f.kind === 'title' ? (textOf(f.el.title) ? f.el.title : f.el.subtitle) : f.el.text).slice(0, 40)}`))]);
    this.syncBox(); this.options(); this.style(); this.result(); this.draw();
  }
  syncBox() { const t = textOf(this.runs()); if (this.box.value !== t) this.box.value = t; const one = ONE_LINE.has(`${this.kind}.${this.part}`); this.box.rows = one ? 1 : Math.min(6, Math.max(2, t.split('\n').length)); this.boxName.textContent = KINDS[this.kind].texts[this.part]; this.was = t; }
  changed(all) { this.api.save(); if (all) this.render(); else { this.result(); this.draw(); } }

  options() {
    const { el, kind, v } = this, st = this.api.state();
    const line = (name, input, more) => h('label', { class: 'sopt' }, h('span', {}, name), input, more);
    const text = (k, o = {}) => h('input', { type: 'text', value: el[k], spellcheck: 'false', ...o, oninput: (e) => { el[k] = e.target.value; this.changed(); } });
    const num = (k, min, max) => h('input', { type: 'number', min, max, value: el[k], oninput: (e) => { el[k] = Number(e.target.value); this.changed(); } });
    const tick = (k, name) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: el[k], onchange: (e) => { el[k] = e.target.checked; this.changed(); } }), name);
    const pickOf = (k, list) => h('select', { onchange: (e) => { el[k] = e.target.value; this.changed(); } }, list.map((x) => { const [a, b] = Array.isArray(x) ? x : [x, x.replace(/_/g, ' ')]; return h('option', { value: a, selected: a === el[k] }, b); }));
    const who = el.who !== undefined && line(kind === 'item' || kind === 'book' ? 'Who gets it' : 'Who sees it', text('who', { list: 'swho' }));
    const own = {
      title: () => [line('Fade in', num('fadeIn', 0, 200), 'ticks'), line('Stay', num('stay', 0, 1200), 'ticks'), line('Fade out', num('fadeOut', 0, 200), 'ticks'), h('p', { class: 'hint' }, `20 ticks are one second. This one is visible for ${((el.fadeIn + el.stay + el.fadeOut) / 20).toFixed(1)} seconds.`)],
      actionbar: () => h('p', { class: 'hint' }, 'It fades after two seconds. Run it every tick to keep it visible.'),
      bossbar: () => [line('Colour', pickOf('color', BAR_COLOURS)), line('Notches', pickOf('style', BAR_STYLES.map((s) => [s, s === 'progress' ? 'none' : s.slice(8)]))), line('Value', num('value', 0, 1e6)), line('Out of', num('max', 1, 1e6)), h('input', { type: 'range', min: 0, max: el.max, value: el.value, 'aria-label': 'Value', oninput: (e) => { el.value = Number(e.target.value); this.changed(); } }), line('Name in commands', text('id'))],
      sidebar: () => [tick('numbers', 'Show the numbers on the right'), line('Name in commands', text('id')), h('p', { class: 'hint' }, 'Write one row per line. Leave a line empty for a gap.')],
      chat: () => this.link(),
      sign: () => [line('Wood', pickOf('wood', ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove', 'cherry', 'pale_oak', 'bamboo', 'crimson', 'warped', 'poplar'].filter((w) => w === 'oak' || (v.signWood && this.game.reg.has('block', `${w}_sign`, v.index))))), line('Dye', pickOf('color', Object.keys(COLOURS))), tick('glow', 'Glowing letters'), tick('waxed', 'Waxed, so nobody can change it'), line('Where', text('at'))],
      item: () => [line('Item', text('item', { list: 'sitems' })), line('Count', num('count', 1, 99)), h('label', { class: 'sopt tall' }, h('span', {}, 'Enchantments, one per line'), h('textarea', { rows: 3, spellcheck: 'false', placeholder: 'sharpness 5', oninput: (e) => { el.ench = e.target.value; this.changed(); } }, el.ench)), tick('unbreakable', 'Unbreakable'), h('datalist', { id: 'sitems' }, this.game.reg.list('item', v.index).map((i) => h('option', { value: i })))],
      book: () => [line('Title', text('title', { maxlength: 32 })), line('Author', text('author')), h('div', { class: 'spages' }, h('button', { disabled: this.page === 0, onclick: () => { this.page--; this.render(); } }, '‹'), h('span', {}, `Page ${this.page + 1} of ${el.pages.length}`), h('button', { disabled: this.page >= el.pages.length - 1, onclick: () => { this.page++; this.render(); } }, '›'), h('button', { disabled: el.pages.length >= 100, onclick: () => { el.pages.splice(++this.page, 0, []); this.changed(true); } }, 'Add page'), el.pages.length > 1 && h('button', { onclick: () => { el.pages.splice(this.page, 1); this.page = Math.max(0, this.page - 1); this.changed(true); } }, 'Remove'))],
    }[kind]();
    const texts = Object.entries(KINDS[kind].texts);
    clear(this.side, texts.length > 1 && h('div', { class: 'sparts', role: 'group', 'aria-label': 'Which text' }, texts.map(([k, name]) => h('button', { 'aria-pressed': String(k === this.part), onclick: () => this.pick(kind, k) }, name.replace(/,.*/, '')))), who, own,
      h('datalist', { id: 'swho' }, ['@a', '@p', '@r', ...(v.selfSelector ? ['@s'] : []), '@a[distance=..10]'].map((x) => h('option', { value: x }))),
      h('hr', {}), line('Behind it', h('select', { onchange: (e) => { st.place = e.target.value; this.api.save(); this.backdrop(); } }, PLACES.map(([a, b]) => h('option', { value: a, selected: a === st.place }, b)))), h('button', { class: 'quiet', onclick: () => { this.els[kind] = KINDS[kind].make(); st.links[kind] = null; this.page = 0; this.changed(true); } }, 'Start over with the sample'));
  }
  /** What clicking and hovering the selected letters does. Only chat can do that. */
  link() {
    const now = this.now(), act = now.click?.action || '', set = (o) => { this.paint(o, { keepPanel: true }); };
    this.linkRow = h('div', { class: 'slink' }, h('p', { class: 'hint' }, 'Select letters in the text, then choose what happens when a player clicks them.'),
      h('label', { class: 'sopt' }, h('span', {}, 'On click'), h('select', { onchange: (e) => { set({ click: e.target.value ? { action: e.target.value, value: this.now().click?.value || '' } : undefined }); this.options(); } }, [['', 'nothing'], ['run_command', 'run a command'], ['suggest_command', 'write into the chat box'], ['open_url', 'open a website'], ['copy_to_clipboard', 'copy a text']].map(([a, b]) => h('option', { value: a, selected: a === act }, b)))),
      act && h('label', { class: 'sopt' }, h('span', {}, { open_url: 'Address', copy_to_clipboard: 'Text' }[act] || 'Command'), h('input', { type: 'text', value: now.click.value, placeholder: act === 'open_url' ? 'https://' : '/say hi', oninput: (e) => set({ click: { action: act, value: e.target.value } }) })),
      h('label', { class: 'sopt' }, h('span', {}, 'On hover, show'), h('input', { type: 'text', value: now.hover || '', oninput: (e) => set({ hover: e.target.value || undefined }) })));
    return this.linkRow;
  }

  // ---------------------------------------------------------------------------------------- styling
  /** Letters with their looks, one entry per UTF-16 unit, so places match the text box. */
  letters() { return this.runs().flatMap((r) => { const { t, ...s } = r; return Array.from({ length: t.length }, (_, i) => ({ c: t[i], s })); }); }
  fromLetters(list) { return tidy(list.map(({ c, s }) => ({ ...s, t: c }))); }
  span() { const { selectionStart: a, selectionEnd: b } = this.box; return [a, b]; }
  now() { if (this.pen) return this.pen; const l = this.letters(), [a, b] = this.span(); return l[a === b ? Math.max(0, a - 1) : a]?.s || l[0]?.s || {}; }
  moved() { const [a, b] = this.span(), k = `${a},${b},${this.kind},${this.part}`; if (k === this.spanWas) return; this.spanWas = k; this.pen = null; this.style(); if (this.kind === 'chat' && this.linkRow && !this.side.contains(document.activeElement)) { const n = this.link; const old = this.linkRow; old.replaceWith(n.call(this)); } this.draw(); }
  typed() {
    let t = this.box.value; if (ONE_LINE.has(`${this.kind}.${this.part}`) && /\n/.test(t)) { const p = this.box.selectionStart; t = t.replace(/\s*\n\s*/g, ' '); this.box.value = t; this.box.setSelectionRange(p, p); }
    const old = this.letters(), was = this.was; let a = 0; while (a < was.length && a < t.length && was[a] === t[a]) a++; let z = 0; while (z < was.length - a && z < t.length - a && was[was.length - 1 - z] === t[t.length - 1 - z]) z++;
    const s = this.pen || old[a - 1]?.s || old[a]?.s || {}, { click, hover, ...plain } = s, inside = old[a]?.s === s; void click; void hover;
    this.setRuns(this.fromLetters([...old.slice(0, a), ...[...t.slice(a, t.length - z)].flatMap((c) => c.split('')).map((c) => ({ c, s: inside ? s : plain })), ...old.slice(old.length - z)])); this.was = t; const one = ONE_LINE.has(`${this.kind}.${this.part}`); if (!one) this.box.rows = Math.min(6, Math.max(2, t.split('\n').length)); this.changed();
  }
  /** Change the look of the selection, or of all of it when nothing is selected. With only a caret in the text, new letters get it. */
  paint(o, { keepPanel } = {}) {
    const [a, b] = this.span(), l = this.letters(); if (a === b && document.activeElement === this.box && a > 0 && a < l.length) { this.pen = this.clean({ ...this.now(), ...o }); this.style(); return; }
    const [from, to] = a === b ? [0, l.length] : [a, b]; for (let i = from; i < to; i++) l[i] = { c: l[i].c, s: this.clean({ ...l[i].s, ...o }) };
    if (!l.length) this.pen = this.clean({ ...this.now(), ...o }); this.setRuns(this.fromLetters(l)); this.changed(); this.style(); if (!keepPanel) this.box.focus({ preventScroll: true });
  }
  clean(s) { return Object.fromEntries(Object.entries(s).filter(([, x]) => x !== undefined && x !== false && x !== '')); }
  fade(from, to) { const [a, b] = this.span(), l = this.letters(), [x, y] = a === b ? [0, l.length] : [a, b], rgb = (c) => [1, 3, 5].map((i) => parseInt(css(c).slice(i, i + 2), 16)), p = rgb(from), q = rgb(to); for (let i = x; i < y; i++) { const k = y - x > 1 ? (i - x) / (y - x - 1) : 0; l[i] = { c: l[i].c, s: { ...l[i].s, color: `#${p.map((n, j) => Math.round(n + (q[j] - n) * k).toString(16).padStart(2, '0')).join('')}` } }; } this.setRuns(this.fromLetters(l)); this.changed(); this.style(); }
  style() {
    const s = this.now(), hex = this.v.since('1.16'), custom = s.color?.startsWith('#') ? s.color : css(s.color || 'white'); this.fadeTo ??= ['#ff5555', '#ffff55'];
    if (this.bar.contains(document.activeElement) && document.activeElement.type === 'color') return;
    clear(this.bar, h('div', { class: 'sgroup' }, STYLES.map((k) => h('button', { class: `sst ${k}`, title: STYLE_NAMES[k][1], 'aria-label': STYLE_NAMES[k][1], 'aria-pressed': String(!!s[k]), onmousedown: (e) => e.preventDefault(), onclick: () => this.paint({ [k]: !s[k] }) }, STYLE_NAMES[k][0]))),
      h('div', { class: 'sgroup swatches' }, Object.keys(COLOURS).map((c) => h('button', { style: { background: COLOURS[c] }, title: c.replace(/_/g, ' '), 'aria-label': c.replace(/_/g, ' '), 'aria-pressed': String(s.color === c), onmousedown: (e) => e.preventDefault(), onclick: () => this.paint({ color: c }) })), h('button', { class: 'nocol', title: 'No colour of its own', 'aria-label': 'No colour of its own', 'aria-pressed': String(!s.color), onmousedown: (e) => e.preventDefault(), onclick: () => this.paint({ color: undefined }) }, '×')),
      hex && h('div', { class: 'sgroup' }, h('label', { class: 'spick' }, 'Any colour', h('input', { type: 'color', value: custom, oninput: (e) => this.paint({ color: e.target.value }, { keepPanel: true }) }))),
      hex && h('div', { class: 'sgroup' }, h('button', { title: 'Blend from the first colour to the second', onmousedown: (e) => e.preventDefault(), onclick: () => this.fade(...this.fadeTo) }, 'Blend'), [0, 1].map((i) => h('input', { type: 'color', value: this.fadeTo[i], 'aria-label': i ? 'Blend to' : 'Blend from', oninput: (e) => { this.fadeTo[i] = e.target.value; this.fade(...this.fadeTo); } }))));
  }

  // ---------------------------------------------------------------------------------------- into the blueprint
  result() {
    const st = this.api.state(), r = commandsFor(this.kind, this.el, this.v, this.game, this.tables), run = st.runs[this.kind] || KINDS[this.kind].runs, link = st.links[this.kind], linked = link && this.api.linked(link); this.made = r;
    const add = (again) => { const l = again ? this.api.replace(link, this.kind, clone(this.el), r.commands) : this.api.put(run, this.kind, clone(this.el), r.commands); if (l) { st.links[this.kind] = l; this.api.save(); } this.render(); };
    clear(this.out, r.missing ? h('p', { class: 'swarn' }, `${r.missing} You are on ${this.v.id}.`) : [
      h('div', { class: 'sadd' }, linked ? [h('button', { class: 'primary', onclick: () => add(true) }, 'Update in blueprint'), h('button', { onclick: () => add(false) }, 'Add as a new one')] : h('button', { class: 'primary', onclick: () => add(false) }, 'Add to blueprint'),
        h('label', {}, 'Runs ', h('select', { onchange: (e) => { st.runs[this.kind] = e.target.value; this.api.save(); } }, Object.entries(RUNS).map(([a, b]) => h('option', { value: a, selected: a === run }, b)))), h('button', { onclick: (e) => copy(r.commands.map((c) => `/${c}`).join('\n'), e.target) }, r.commands.length > 1 ? 'Copy commands' : 'Copy command')),
      r.notes.map((n) => h('p', { class: 'swarn' }, n)), h('pre', { class: 'scode' }, r.commands.join('\n'))]);
  }

  // ---------------------------------------------------------------------------------------- the picture
  draw() { if (!this.queued) { this.queued = true; requestAnimationFrame(() => { this.queued = false; this.picture(); }); } }
  picture() {
    const c = this.canvas, W = c.clientWidth, H = c.clientHeight, dpr = Math.min(3, devicePixelRatio || 1), F = this.font; if (!W || !F || !this.shown) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    // whole pixels look best, but a small stage would then hold less than the game's own window does
    const whole = Math.max(1, Math.round((W * dpr) / 427)), s = (W * dpr) / whole < 410 ? (W * dpr) / 427 : whole, g = c.getContext('2d'), w = Math.floor(c.width / s), hh = Math.floor(c.height / s), st = this.api.state(), els = this.els; this.unit = s / dpr; this.spots = []; this.moving = false;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false; g.setTransform(s, 0, 0, s, 0, 0);
    const big = !HUD.includes(this.kind), show = (k) => (k === this.kind || !st.hide.includes(k)) && this.v.since(KINDS[k].since);
    // hotbar, hearts, food: the frame everybody knows
    F.sprite(g, 'hotbar', w / 2 - 91, hh - 22); F.sprite(g, 'hotbar_selection', w / 2 - 92, hh - 23); F.sprite(g, 'experience_bar_background', w / 2 - 91, hh - 29); for (let i = 0; i < 10; i++) { F.sprite(g, 'heart/container', w / 2 - 91 + i * 8, hh - 39); F.sprite(g, 'heart/full', w / 2 - 91 + i * 8, hh - 39); F.sprite(g, 'food_empty', w / 2 + 82 - i * 8, hh - 39); F.sprite(g, 'food_full', w / 2 + 82 - i * 8, hh - 39); } if (!big) F.sprite(g, 'crosshair', w / 2 - 7, hh / 2 - 7);
    if (!big) for (const k of HUD) if (show(k)) { g.save(); this[`p_${k}`](g, F, w, hh, fit(k, els[k], this.v).el); g.restore(); }
    if (big && this.v.since(KINDS[this.kind].since)) { g.fillStyle = 'rgba(16,16,16,.55)'; g.fillRect(0, 0, w + 1, hh + 1); this.spots = []; this[`p_${this.kind}`](g, F, w, hh, fit(this.kind, this.el, this.v).el); }
  }
  /** Draw one line of an editable text, remember where its letters are, and show caret and selection. */
  line(g, F, kind, part, runs, start, x, y, o = {}, k = 1) {
    const mine = kind === this.kind && part === this.part, n = runs.reduce((a, r) => a + r.t.length, 0), m = g.getTransform(), focus = mine && document.activeElement === this.box, [a, b] = this.span(); if (runs.some((r) => r.obfuscated)) this.moving = true;
    const wide = F.width(runs), pre = [x]; { let p = x; for (const r of runs) for (const ch of r.t) { p += F.advance(ch, r.bold); for (let i = 0; i < ch.length; i++) pre.push(p); } }
    if (mine && a !== b) { const p = Math.max(0, a - start), q = Math.min(n, b - start); if (q > p || (a <= start && b > start + n)) { g.fillStyle = 'rgba(80,140,255,.65)'; g.fillRect(pre[Math.min(p, n)] - 0.5, y - 1, (pre[Math.max(p, q)] ?? x) - pre[Math.min(p, n)] + (n ? 0 : 3), 10); } }
    F.draw(g, runs, x, y, { seed: this.seed, ...o });
    if (focus && a === b && a >= start && a <= start + n && this.seed % 2 === 0) { g.fillStyle = o.caret || '#fff'; g.fillRect(pre[a - start] - 0.5, y - 1, 1, 10); }
    this.spots.push({ kind, part, start, n, xs: pre.map((p) => m.e + p * m.a), x0: m.e + (x - 3) * m.a, x1: m.e + (x + Math.max(wide, 20) + 3) * m.a, y0: m.f + (y - 1) * m.d, y1: m.f + (y + 9) * m.d });
    if (mine && !focus) { g.strokeStyle = 'rgba(255,217,122,.9)'; g.lineWidth = 0.5 / k; g.setLineDash([2 / k, 2 / k]); g.strokeRect(x - 2, y - 2, Math.max(wide, 20) + 4, 12); g.setLineDash([]); }
  }
  /** Texts with several lines: each line knows where it starts in the text box. */
  each(runs, fn) { let at = 0; lines(runs).forEach((l, i) => { fn(l, at, i); at += textOf(l).length + 1; }); }

  p_title(g, F, w, hh, e) { g.translate(Math.floor(w / 2), Math.floor(hh / 2)); g.save(); g.scale(4, 4); this.line(g, F, 'title', 'title', e.title, 0, -Math.floor(F.width(e.title) / 2), -10, {}, 4); g.restore(); if (textOf(e.subtitle) || (this.kind === 'title' && this.part === 'subtitle')) { g.scale(2, 2); this.line(g, F, 'title', 'subtitle', e.subtitle, 0, -Math.floor(F.width(e.subtitle) / 2), 5, {}, 2); } }
  p_actionbar(g, F, w, hh, e) { this.line(g, F, 'actionbar', 'text', e.text, 0, Math.floor(w / 2) - Math.floor(F.width(e.text) / 2), hh - 72); }
  p_bossbar(g, F, w, hh, e) { const x = Math.floor(w / 2) - 91, n = Math.floor((e.value / e.max) * 182), notch = e.style !== 'progress'; F.sprite(g, `bar/${e.color}_background`, x, 12); if (notch) F.sprite(g, `bar/${e.style}_background`, x, 12); if (n) { F.sprite(g, `bar/${e.color}_progress`, x, 12, n); if (notch) F.sprite(g, `bar/${e.style}_progress`, x, 12, n); } this.line(g, F, 'bossbar', 'text', e.text, 0, Math.floor(w / 2) - Math.floor(F.width(e.text) / 2), 3); }
  p_sidebar(g, F, w, hh, e) {
    const N = e.rows.length, score = (i) => (e.numbers ? String(N - i) : ''), sw = (i) => (e.numbers ? F.width([{ t: score(i) }]) : 0), tw = F.width(e.title), wide = Math.max(tw, ...e.rows.map((r, i) => F.width(r) + (e.numbers ? F.width([{ t: ': ' }]) + sw(i) : 0))), bottom = Math.floor(hh / 2) + Math.floor((N * 9) / 3), left = w - wide - 3, right = w - 1, head = bottom - N * 9;
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(left - 2, head - 10, right - left + 2, 9); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(left - 2, head - 1, right - left + 2, bottom - head + 1);
    this.line(g, F, 'sidebar', 'title', e.title, 0, left + Math.floor(wide / 2) - Math.floor(tw / 2), head - 9, { shadow: false }); const raw = lines(this.els.sidebar.rows); let at = 0;
    e.rows.forEach((r, i) => { this.line(g, F, 'sidebar', 'rows', r, at, left, bottom - (N - i) * 9, { shadow: false }); at += textOf(raw[i] || []).length + 1; if (e.numbers) F.draw(g, [{ t: score(i), color: 'red' }], right - sw(i), bottom - (N - i) * 9, { shadow: false }); });
  }
  /** Break long lines like the chat and the book do: at spaces when there are any. */
  wrap(F, runs, max) {
    const out = []; this.each(runs, (l, at) => { const cs = l.flatMap((r) => { const { t, ...s } = r; return [...t].map((c) => ({ c, s, w: F.advance(c, r.bold) })); }); let from = 0, pos = at; if (!cs.length) out.push([[], at]);
      while (from < cs.length) { let w = 0, i = from, cut = -1; while (i < cs.length && w + cs[i].w <= max) { if (cs[i].c === ' ') cut = i; w += cs[i].w; i++; } if (i < cs.length && cut > from) i = cut + 1; if (i === from) i++; const p = cs.slice(from, i); out.push([tidy(p.map((x) => ({ ...x.s, t: x.c }))), pos]); pos += p.reduce((n, x) => n + x.c.length, 0); from = i; } }); return out;
  }
  p_chat(g, F, w, hh, e) { const rows = this.wrap(F, e.text, 320), y0 = hh - 40 - rows.length * 9; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, y0, 328, rows.length * 9); rows.forEach(([r, at], i) => this.line(g, F, 'chat', 'text', r, at, 4, y0 + i * 9)); const [a] = this.span(), hover = this.kind === 'chat' && this.letters()[Math.min(a, this.letters().length - 1)]?.s.hover; if (hover) this.tip(g, F, [[{ t: hover }]], 14, y0 - 16); }
  p_sign(g, F, w, hh, e) {
    g.translate(Math.floor(w / 2), Math.floor(hh / 2) - 12); g.save(); const k = 3.9 * 1.4; g.scale(k, k); F.sprite(g, `sign/${e.wood}`, -12, -13); g.restore(); g.scale(1.4, 1.4); g.translate(0, -26); let at = 0; const raw = lines(this.els.sign.text);
    e.lines.forEach((l, i) => { const base = e.glow && e.color === 'black' ? '#f0ebcc' : COLOURS[e.color]; this.line(g, F, 'sign', 'text', l, at, -Math.floor(F.width(l) / 2), i * 10 - 20, { shadow: false, base, caret: '#000' }, 1.4); at += textOf(raw[i] || []).length + 1; });
  }
  tip(g, F, rows, x, y) { const w = Math.max(...rows.map((r) => F.width(r))), hh = rows.length === 1 ? 8 : 10 + (rows.length - 1) * 10; F.frame(g, 'tooltip/background', x - 12, y - 12, w + 24, hh + 24); F.frame(g, 'tooltip/frame', x - 12, y - 12, w + 24, hh + 24); rows.forEach((r, i) => F.draw(g, r, x, y + (i ? 2 + i * 10 : 0))); }
  p_item(g, F, w, hh, e) {
    const words = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), roman = (n) => (n < 11 ? ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] : String(n)), named = textOf(e.name), rare = e.ench.length ? 'aqua' : 'white';
    const name = named ? e.name : [{ t: words(e.item.replace(/^minecraft:/, '')) }], ench = e.ench.map(([id, l]) => [{ t: `${words(id)} ${roman(l)}`.trim(), color: /curse/.test(id) ? 'red' : 'gray' }]), rest = e.unbreakable ? [[{ t: 'Unbreakable', color: 'blue' }]] : [];
    const rows = [name, ...ench, ...e.lore, ...rest], wide = Math.max(60, ...rows.map((r) => F.width(r))), tall = rows.length === 1 ? 8 : 10 + (rows.length - 1) * 10, x = Math.floor(w / 2 - wide / 2) + 14, y = Math.floor(hh / 2 - tall / 2);
    F.frame(g, 'tooltip/background', x - 12, y - 12, wide + 24, tall + 24); F.frame(g, 'tooltip/frame', x - 12, y - 12, wide + 24, tall + 24);
    const im = this.itemPic(e.item); if (im) { g.fillStyle = '#8b8b8b'; g.fillRect(x - 54, y - 6, 36, 36); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - 52, y - 4, 32, 32); g.drawImage(im, x - 52, y - 4, 32, 32); }
    this.line(g, F, 'item', 'name', name, 0, x, y, { base: rare }); if (!named) this.spots.at(-1).n = 0; let at = 0; const raw = lines(this.els.item.lore); ench.forEach((r, i) => F.draw(g, r, x, y + 12 + i * 10));
    (e.lore.length ? e.lore : this.kind === 'item' && this.part === 'lore' ? [[]] : []).forEach((r, i) => { this.line(g, F, 'item', 'lore', r, at, x, y + 12 + (ench.length + i) * 10, { base: this.v.since('1.14') ? 'dark_purple' : 'dark_purple' }); at += textOf(raw[i] || []).length + 1; }); rest.forEach((r, i) => F.draw(g, r, x, y + 12 + (ench.length + e.lore.length + i) * 10));
  }
  itemPic(id) { const b = id.replace(/^minecraft:/, ''); if (this.pic?.id !== b) { const src = icon('item', b).querySelector('img')?.src, im = src ? new Image() : null; this.pic = { id: b, im }; if (im) { im.onload = () => this.draw(); im.src = src; } } const im = this.pic.im; return im?.complete && im.naturalWidth ? im : null; }
  p_book(g, F, w, hh, e) {
    const x = Math.floor(w / 2) - 96, y = Math.max(2, Math.floor(hh / 2) - 92); F.sprite(g, 'book', x, y); const n = `Page ${this.page + 1} of ${e.pages.length}`; F.draw(g, [{ t: n, color: 'black' }], x + 148 - F.width([{ t: n }]), y + 16, { shadow: false });
    this.wrap(F, e.pages[this.page] || [], 114).slice(0, 14).forEach(([r, at], i) => this.line(g, F, 'book', 'text', r, at, x + 36, y + 30 + i * 9, { shadow: false, base: 'black', caret: '#000' }));
  }

  // ---------------------------------------------------------------------------------------- the pointer
  where(e) { const r = this.canvas.getBoundingClientRect(), k = this.canvas.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; }
  hit(e) { const [x, y] = this.where(e); return this.spots.findLast((s) => x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1); }
  letter(e) { const [x, y] = this.where(e), mine = this.spots.filter((s) => s.kind === this.kind && s.part === this.part); if (!mine.length) return 0; const s = mine.reduce((a, b) => (Math.abs((a.y0 + a.y1) / 2 - y) <= Math.abs((b.y0 + b.y1) / 2 - y) ? a : b)); let i = 0; for (let k = 1; k <= s.n; k++) if (Math.abs(s.xs[k] - x) < Math.abs(s.xs[i] - x)) i = k; return s.start + i; }
}

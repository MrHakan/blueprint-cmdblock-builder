// The node editor. Fields live on the cards themselves, so there is no separate inspector to look at.
import { h, clear, icon, toast } from './dom.js';
import { KINDS, textOf } from '../core/screen.js';
import { css } from './font.js';
import { NODES, GROUPS, defaults, canLink, pinType, compile, calls } from '../core/graph.js';
import { asChecked } from '../core/script.js';

/** Pins keep the names old files use; people see these. */
const PINS = { Command: 'as text', Output: 'as text', Exec: 'Then', True: 'Yes', False: 'No', 'Loop Body': 'Each time', Completed: 'Afterwards', 'Then 0': 'First', 'Then 1': 'Second', 'Then 2': 'Third', 'Then 3': 'Fourth' };
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, props, ...kids) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) el.setAttribute(k, v); el.append(...kids); return el; };

export class GraphView {
  constructor(root, { game, tables, suggest, onChange }) {
    Object.assign(this, { game, tables, suggest, onChange, graph: { version: 2, nodes: [], links: [] }, sel: new Set(), pan: [40, 20], zoom: 1, undo: [], redo: [], cards: new Map() });
    this.svg = s('svg', { class: 'wires' });
    this.layer = h('div', { class: 'cards-layer' });
    this.world = h('div', { class: 'world' }, this.svg, this.layer);
    this.board = h('div', { class: 'board', tabindex: '0', 'aria-label': 'Node graph' }, this.world);
    this.empty = h('div', { class: 'gempty' }, h('p', {}, 'Start with a card from When, then connect commands to it.'), h('button', { class: 'primary', onclick: () => this.starter() }, 'Add a first pair of cards'));
    this.search = h('input', { type: 'search', placeholder: 'Find a card', 'aria-label': 'Find a card', oninput: () => this.palette() });
    this.list = h('div', { class: 'plist' });
    this.side = h('aside', { class: 'palette' }, this.search, this.list);
    this.bar = h('div', { class: 'gtools' },
      h('button', { title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: () => this.back() }, '↶'), h('button', { title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo', onclick: () => this.forward() }, '↷'),
      h('button', { title: 'Zoom out', 'aria-label': 'Zoom out', onclick: () => this.zoomBy(0.8) }, '−'), h('button', { title: 'Zoom in', 'aria-label': 'Zoom in', onclick: () => this.zoomBy(1.25) }, '+'), h('button', { onclick: () => this.fit() }, 'Fit'), h('button', { onclick: () => this.tidy() }, 'Tidy up'));
    this.banner = h('div', { class: 'gbanner', hidden: true });
    root.append(this.side, h('div', { class: 'gmain' }, this.board, this.bar, this.empty, this.banner));
    this.wire();
  }

  // ------------------------------------------------------------------------------------ state
  setVersion(v) { this.v = v; this.palette(); this.rebuild(true); }
  load(graph, { fit = true } = {}) { this.graph = graph; this.sel.clear(); this.undo = []; this.redo = []; this.rebuild(); if (fit) requestAnimationFrame(() => this.fit()); }
  snapshot() { return JSON.stringify(this.graph); }
  /** Run a change so it can be undone, then recompile. */
  edit(fn, tag) {
    const now = this.snapshot();
    if (!(tag && tag === this.lastTag && Date.now() - this.lastAt < 1200)) { this.undo.push(now); if (this.undo.length > 100) this.undo.shift(); }
    this.lastTag = tag; this.lastAt = Date.now(); this.redo = [];
    fn(); this.commit();
  }
  commit() { this.called = null; this.result = compile(this.graph, this.v, this.game, this.tables); this.paintIssues(); this.empty.hidden = this.graph.nodes.length > 0; const events = this.graph.nodes.filter((n) => n.type === 'event'); if (events.length) { for (const n of events) { const t = this.cards.get(n.id)?.querySelector('h3'), name = n.data.title || NODES.event.title; if (t && t.textContent !== name) t.textContent = name; } this.wires(); } this.onChange(this.graph, this.result); }
  back() { if (!this.undo.length) return; this.redo.push(this.snapshot()); this.graph = JSON.parse(this.undo.pop()); this.lastTag = null; this.rebuild(); this.commit(); }
  forward() { if (!this.redo.length) return; this.undo.push(this.snapshot()); this.graph = JSON.parse(this.redo.pop()); this.rebuild(); this.commit(); }
  nextId() { return Math.max(0, ...this.graph.nodes.map((n) => n.id)) + 1; }
  node(id) { return this.graph.nodes.find((n) => n.id === id); }

  add(type, x, y, data = {}) { const n = { id: this.nextId(), type, x: Math.round(x), y: Math.round(y), data: { ...defaults(type), ...data } }; this.graph.nodes.push(n); this.card(n); return n; }
  link(from, out, to, inn) {
    const a = this.node(from), b = this.node(to);
    if (!a || !b || a === b || !canLink(pinType(a.type, 'out', out), pinType(b.type, 'in', inn))) return false;
    if (pinType(b.type, 'in', inn) === 'call') {        // an event is switched on by a command, so that is what a wire writes
      const name = String(b.data.title || '').trim(); if (!name || calls(this.graph).some((c) => c.from === from && c.to === to && !c.asked)) return true;
      a.data.commands = `${String(a.data.commands || '').trimEnd()}\ndata merge block {${name}} {auto:1b}`.trim(); a.data.home ??= this.v.since('1.13') ? this.v.id : undefined; return true;
    }
    const exec = pinType(b.type, 'in', inn) === 'exec';
    // a value goes into one place at a time, a line of commands leaves from one place at a time
    this.graph.links = this.graph.links.filter((l) => !(exec ? l.from === from && l.out === out : l.to === to && l.in === inn));
    this.graph.links.push({ from, out, to, in: inn });
    return true;
  }
  remove(ids) { this.graph.nodes = this.graph.nodes.filter((n) => !ids.has(n.id)); this.graph.links = this.graph.links.filter((l) => !ids.has(l.from) && !ids.has(l.to)); this.sel.clear(); this.rebuild(); }
  duplicate() {
    if (!this.sel.size) return;
    this.edit(() => {
      const map = new Map(), old = [...this.sel];
      for (const id of old) { const n = this.node(id); map.set(id, this.add(n.type, n.x + 40, n.y + 40, structuredClone(n.data)).id); }
      for (const l of [...this.graph.links]) if (map.has(l.from) && map.has(l.to)) this.graph.links.push({ from: map.get(l.from), out: l.out, to: map.get(l.to), in: l.in });
      this.sel = new Set(map.values()); this.rebuild();
    });
  }
  starter() { this.edit(() => { const a = this.add('manual', 60, 80), b = this.add('give', 380, 80); this.link(a.id, 'Exec', b.id, 'Exec'); this.rebuild(); }); this.fit(); }

  // ------------------------------------------------------------------------------------ cards
  /** @param same only the version is another one. An event has the same fields in each, so its card can stay */
  rebuild(same) {
    this.called = null; const stay = new Map(); if (same === true) for (const n of this.graph.nodes) if (n.type === 'event' && this.cards.has(n.id)) stay.set(n.id, this.cards.get(n.id));
    for (const [id, el] of this.cards) if (stay.get(id) !== el) el.remove(); this.cards.clear(); for (const n of this.graph.nodes) if (stay.has(n.id)) this.cards.set(n.id, stay.get(n.id)); else this.card(n); this.empty.hidden = this.graph.nodes.length > 0; if (this.v) { this.result = compile(this.graph, this.v, this.game, this.tables); this.paintIssues(); } this.wires(); }

  card(n) {
    const def = NODES[n.type], el = h('article', { class: `card g-${def.group} c-${n.type}`, 'data-id': String(n.id), style: { left: `${n.x}px`, top: `${n.y}px` } });
    const linked = (pin) => this.graph.links.some((l) => l.to === n.id && l.in === pin);
    const pin = (dir, name, type) => h('span', { class: `pin ${dir} p-${type}`, 'data-dir': dir, 'data-pin': name, 'data-type': type, title: PINS[name] || name });
    const execIn = def.in.find(([, t]) => t === 'exec'), outs = def.out, first = outs[0]?.[1] === 'exec' && outs.filter(([, t]) => t === 'exec').length === 1 ? outs[0] : null;
    el.append(h('header', {}, execIn && pin('in', execIn[0], 'exec'), h('h3', { title: def.title }, (n.type === 'event' && n.data.title) || def.title), h('span', { class: 'flag', hidden: true }, '!'), h('button', { class: 'del', title: 'Delete this card', 'aria-label': `Delete ${def.title}`, onclick: () => this.edit(() => this.remove(new Set([n.id]))) }, '×'), first && pin('out', first[0], 'exec')));
    const body = h('div', { class: 'cbody' }), done = new Set();
    const PAIR = { Target: 'target', Message: 'message', Text: 'text', Item: 'item', Count: n.type === 'loop' ? 'iterations' : 'count', Position: 'position', NBT: 'nbt', From: 'from', To: 'to', Command: 'command', Condition: n.data.condition ? 'condition' : { entity: 'entity', block: 'position' }[String(n.data.conditionType || 'if score').split(' ')[1]] || 'who', As: 'as', At: 'at', Vehicle: 'vehicle', Value: 'value' };
    for (const f of def.fields) {
      if (f.show && !f.show({ ...defaults(n.type), ...n.data })) continue;
      const inn = def.in.find(([name, t]) => t !== 'exec' && PAIR[name] === f.name);
      if (inn) done.add(inn[0]);
      body.append(this.field(n, f, inn && pin('in', inn[0], inn[1]), inn && linked(inn[0])));
    }
    for (const [name, type] of def.in) if (type !== 'exec' && !done.has(name)) body.append(h('div', { class: 'f only' }, pin('in', name, type), h('span', { class: 'fl' }, name)));
    for (const o of outs) if (o !== first) body.append(h('div', { class: 'f outrow' }, h('span', { class: 'fl' }, PINS[o[0]] || o[0]), pin('out', o[0], o[1])));
    el.append(body);
    if (this.sel.has(n.id)) el.classList.add('sel');
    this.cards.get(n.id)?.remove(); this.cards.set(n.id, el); this.layer.append(el);
    return el;
  }

  field(n, f, pin, off) {
    const v = this.v, val = n.data[f.name] ?? f.default, id = `n${n.id}-${f.name}`;
    const set = (x) => this.edit(() => { n.data[f.name] = x; }, id);
    if (off) return h('div', { class: 'f linked' }, pin, h('span', { class: 'fl' }, f.label), h('span', { class: 'from' }, 'connected'));
    const late = f.since && v && !v.since(f.since);
    let ctl;
    if (f.type === 'screen') {                          // made on the Screen page; the card only shows what it is
      const K = KINDS[val] || KINDS.title, el = n.data.el || K.make(), first = Object.keys(K.texts).map((k) => (Array.isArray(el[k]) ? el[k] : null)).find((r) => r && textOf(r).trim()) || el.pages?.[0] || [];
      return h('div', { class: 'f screenf' }, h('b', {}, K.name), h('p', { class: 'peek' }, first.map((r) => h('span', { style: { color: css(r.color || 'white'), fontWeight: r.bold ? '600' : '', fontStyle: r.italic ? 'italic' : '' } }, r.t.replace(/\n+/g, ' / ')))), h('button', { onclick: () => this.onScreen?.(n) }, 'Edit on screen'));
    }
    if (f.type === 'bool') return h('label', { class: 'f bool' }, pin, h('input', { type: 'checkbox', checked: !!val, onchange: (e) => set(e.target.checked) }), h('span', { class: 'fl' }, f.label, late && h('small', {}, ` ${f.since}+`)));
    if (f.type === 'select') { const list = f.options.map((o) => (Array.isArray(o) ? o : [o, o || 'Any'])); if (val && !list.some(([k]) => k === val)) list.push([val, String(val).replace(/_/g, ' ')]); ctl = h('select', { id, onchange: (e) => { set(e.target.value); if (NODES[n.type].fields.some((x) => x.show)) this.rebuild(); } }, list.map(([k, name]) => h('option', { value: k, selected: k === val }, name))); } else if (f.type === 'number') ctl = h('input', { id, type: 'number', value: String(val), min: f.min, max: f.max, step: f.step, oninput: (e) => { if (e.target.value !== '') set(Number(e.target.value)); } });
    else if (f.type === 'command' || f.type === 'area') { ctl = h('textarea', { id, rows: f.type === 'area' ? '2' : '3', spellcheck: 'false', value: String(val), oninput: (e) => { set(e.target.value); if (f.type === 'command') this.suggestIn(e.target); }, onkeydown: (e) => this.suggest.key(e), onblur: () => setTimeout(() => this.suggest.hide(), 120) }); } else {
      ctl = h('input', { id, type: 'text', spellcheck: 'false', placeholder: f.hint, value: String(val), oninput: (e) => { set(e.target.value); if (f.type === 'registry') { this.registry(e.target, f); pic?.replaceWith((pic = icon(f.reg, e.target.value))); } if (f.type === 'target') this.targets(e.target); }, onfocus: (e) => { if (f.type === 'registry') { e.target.select(); this.registry(e.target, f, true); } }, onkeydown: (e) => this.suggest.key(e), onblur: () => setTimeout(() => this.suggest.hide(), 120) });
    }
    let pic = f.type === 'registry' && ['item', 'block', 'entity_type', 'mob_effect'].includes(f.reg) ? icon(f.reg, val) : null;
    return h('div', { class: `f ${f.type}${late ? ' late' : ''}` }, pin, h('label', { class: 'fl', for: id }, f.label, late && h('small', {}, ` ${f.since}+`)), h('div', { class: 'ctl' }, pic, ctl));
  }
  boxOf(el) { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, bottom: r.bottom }; }
  put(el, text) { el.value = text; el.dispatchEvent(new Event('input')); this.suggest.hide(); }
  registry(el, f, all) {
    const q = all ? '' : el.value.toLowerCase().replace('minecraft:', ''), list = this.game.reg.list(f.reg, this.v.index), hit = list.filter((x) => x.toLowerCase().includes(q)).sort((a, b) => (a.toLowerCase().startsWith(q) ? 0 : 1) - (b.toLowerCase().startsWith(q) ? 0 : 1));
    this.suggest.show(hit.slice(0, 150).map((label) => ({ label, kind: f.reg })), this.boxOf(el), (it) => this.put(el, ['item', 'block'].includes(f.reg) && this.v.brigadier ? `minecraft:${it.label}` : it.label));
  }
  targets(el) { const r = this.game.commands.complete(`${this.v.since('1.8') ? 'kill' : 'testfor'} ${el.value}`, this.v); if (!r) return this.suggest.hide(); const cut = r.from - (this.v.since('1.8') ? 5 : 8); this.suggest.show(r.items, this.boxOf(el), (it) => this.put(el, el.value.slice(0, cut) + it.label)); }
  suggestIn(el) { const text = el.value.slice(0, el.selectionStart), r = this.game.commands.complete(text, this.v); if (!r || !(r.to > r.from || /[ [=,:]$/.test(text))) return this.suggest.hide(); this.suggest.show(r.items, this.boxOf(el), (it) => this.put(el, text.slice(0, r.from) + it.label + el.value.slice(text.length))); }

  paintIssues() {
    const by = new Map(), soft = new Map(); for (const i of this.result.issues) { const m = i.soft ? soft : by; m.set(i.node, [...(m.get(i.node) || []), i.message]); }
    // problems in the written commands belong to the card that wrote them
    const first = new Map(), texts = this.result.script.split('\n'); for (const [line, id] of this.result.lines) { const text = texts[line]; if (first.has(id) || !text || /^#|^\[sign\]/.test(text)) continue; const bad = this.game.commands.check(asChecked(text.replace(/^(\[[^\]]*\])+\s*/, '')), this.v).problems.find((p) => p.severity === 'error'); if (bad) first.set(id, bad.message); }
    for (const [id, el] of this.cards) {
      const list = [...(by.get(id) || [])]; if (first.has(id) && !list.length) list.push(first.get(id));
      const flag = el.querySelector('.flag'); flag.hidden = !list.length; flag.title = list.join('\n'); el.classList.toggle('bad', list.length > 0);
      let note = el.querySelector('.why'); const hint = soft.get(id)?.[0]; if (list.length || hint) { if (!note) el.append((note = h('p', { class: 'why' }))); note.textContent = list[0] || hint; note.classList.toggle('soft', !list.length); } else note?.remove();
    }
  }
  focusLine(line) { const id = this.result?.lines.get(line); if (id === undefined) return; this.sel = new Set([id]); this.marks(); const n = this.node(id), r = this.board.getBoundingClientRect(); this.pan = [r.width / 2 - (n.x + 120) * this.zoom, r.height / 2 - (n.y + 60) * this.zoom]; this.move(); }
  /** Lights the cards whose commands have just run in the game preview. */
  glow(lines) { const on = new Set(); if (lines) for (const l of lines) { const id = this.result?.lines.get(l); if (id !== undefined) on.add(id); } for (const [id, el] of this.cards) el.classList.toggle('run', on.has(id)); }
  marks() { for (const [id, el] of this.cards) el.classList.toggle('sel', this.sel.has(id)); this.trace(); }

  // ------------------------------------------------------------------------------------ wires
  pinAt(id, dir, name) {
    const p = this.cards.get(id)?.querySelector(`.pin.${dir}[data-pin="${CSS.escape(name)}"]`), n = this.node(id);
    if (!p || !n) return null;
    let x = p.offsetWidth / 2, y = p.offsetHeight / 2; for (let e = p; e && !e.classList.contains('card'); e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
    return [n.x + x, n.y + y];
  }
  curve([ax, ay], [bx, by]) { const d = Math.max(40, Math.abs(bx - ax) * 0.45); return `M${ax},${ay} C${ax + d},${ay} ${bx - d},${by} ${bx},${by}`; }
  wires() {
    this.svg.replaceChildren(...this.graph.links.map((l) => {
      const a = this.pinAt(l.from, 'out', l.out), b = this.pinAt(l.to, 'in', l.in); if (!a || !b) return '';
      const type = pinType(this.node(l.from).type, 'out', l.out), d = this.curve(a, b), g = s('g', { class: `wire p-${type}` }, s('path', { d, class: 'fat' }), s('path', { class: 'cut', d: `M${(a[0] + b[0]) / 2 - 5},${(a[1] + b[1]) / 2 - 5} l10,10 m0,-10 l-10,10` }), s('path', { d }));
      g.addEventListener('click', () => this.edit(() => { this.graph.links = this.graph.links.filter((x) => x !== l); this.rebuild(); }));
      g.append(s('title', {}, 'Click to disconnect'));
      return g;
    }).filter(Boolean));
    // events call each other from their commands. These lines follow what is written there
    this.called ??= calls(this.graph); if (!this.called.length) return; const name = (id) => this.node(id).data.title;
    this.svg.prepend(...this.called.map((c) => { const a = this.pinAt(c.from, 'out', 'Calls'), b = this.pinAt(c.to, 'in', 'Called'); return a && b ? s('g', { class: `wire p-call${c.asked ? ' asked' : ''}`, 'data-from': c.from, 'data-to': c.to }, s('path', { d: this.curve(a, b) })) : ''; }).filter(Boolean)); this.trace();
  }

  /** Brings out the calls of the chosen cards among all the others. */
  trace() { const on = this.sel.size > 0; for (const g of this.svg.querySelectorAll('.p-call')) { const its = this.sel.has(Number(g.dataset.from)) || this.sel.has(Number(g.dataset.to)); g.classList.toggle('its', on && its); g.classList.toggle('dim', on && !its); } }

  // ------------------------------------------------------------------------------------ moving around
  move() { this.world.style.transform = `translate(${this.pan[0]}px,${this.pan[1]}px) scale(${this.zoom})`; this.board.style.setProperty('--gx', `${this.pan[0]}px`); this.board.style.setProperty('--gy', `${this.pan[1]}px`); this.board.style.setProperty('--gs', `${24 * this.zoom}px`); const far = this.zoom < 0.45; if (far) for (const el of this.cards.values()) { const t = el.querySelector('h3'); t.style.setProperty('--n', String(Math.max(5, t.textContent.length))); } this.board.classList.toggle('far', far); }
  toWorld(e) { const r = this.board.getBoundingClientRect(); return [(e.clientX - r.left - this.pan[0]) / this.zoom, (e.clientY - r.top - this.pan[1]) / this.zoom]; }
  zoomBy(k, at) { const r = this.board.getBoundingClientRect(), [x, y] = at || [r.width / 2, r.height / 2], z = Math.max(0.12, Math.min(1.8, this.zoom * k)); this.pan = [x - ((x - this.pan[0]) * z) / this.zoom, y - ((y - this.pan[1]) * z) / this.zoom]; this.zoom = z; this.move(); }
  fit() {
    if (!this.graph.nodes.length) return; const r = this.board.getBoundingClientRect(); if (!r.width) return;
    const b = this.graph.nodes.map((n) => { const c = this.cards.get(n.id); return [n.x, n.y, n.x + (c?.offsetWidth || 250), n.y + (c?.offsetHeight || 120)]; });
    const x0 = Math.min(...b.map((k) => k[0])), y0 = Math.min(...b.map((k) => k[1])), x1 = Math.max(...b.map((k) => k[2])), y1 = Math.max(...b.map((k) => k[3]));
    if (r.width < 600) {                                // a phone cannot show it all at a size one can read: start at the first card
      const [a, b0] = [...b].sort((p, q) => p[1] - q[1] || p[0] - q[0])[0]; this.zoom = Math.max(0.8, Math.min(1, (r.width - 40) / (x1 - x0))); this.pan = [20 - a * this.zoom, 56 - b0 * this.zoom]; return this.move();
    }
    this.zoom = Math.max(0.12, Math.min(1, (r.width - 110) / (x1 - x0), (r.height - 110) / (y1 - y0))); this.pan = [(r.width - (x1 - x0) * this.zoom) / 2 - x0 * this.zoom, 60 + (r.height - 110 - (y1 - y0) * this.zoom) / 2 - y0 * this.zoom]; this.move();
  }
  /** Lines of commands left to right, the values they use underneath. */
  tidy() { if (this.graph.nodes.length) this.edit(() => { this.arrange(); this.rebuild(); }); this.fit(); }
  /** Show a graph someone else made. Looking at it changes nothing, so nobody is told. */
  draw(graph) { this.load(graph, { fit: false }); this.arrange(); this.rebuild(); requestAnimationFrame(() => this.fit()); }
  arrange() {
    const depth = new Map(), order = [], exec = (l) => pinType(this.node(l.from).type, 'out', l.out) === 'exec', tall = (n) => (this.cards.get(n.id)?.offsetHeight || 140) + 34;
    const visit = (n, d) => { if ((depth.get(n.id) ?? -1) >= d || d > 60) return; depth.set(n.id, d); if (!order.includes(n)) order.push(n); for (const l of this.graph.links.filter((x) => x.from === n.id && exec(x))) visit(this.node(l.to), d + 1); };
    let base = 40;
    for (const start of this.graph.nodes.filter((n) => NODES[n.type].group !== 'data' && !this.graph.links.some((l) => l.to === n.id && exec(l))).sort((a, b) => a.y - b.y)) {
      const before = order.length; visit(start, 0); const lane = order.slice(before), PER = 4, last = Math.max(...lane.map((n) => depth.get(n.id)));
      // long lines fold into rows of four
      for (let row = 0; row <= Math.floor(last / PER); row++) {
        const fill = new Map(), here = lane.filter((n) => Math.floor(depth.get(n.id) / PER) === row);
        for (const n of here) { const d = depth.get(n.id) % PER; n.x = 40 + (d + (row ? 0.18 : 0)) * 290; n.y = fill.get(d) ?? base; fill.set(d, n.y + tall(n)); }
        for (const n of here) { for (const l of this.graph.links.filter((x) => x.to === n.id && !exec(x))) { const m = this.node(l.from); if (depth.has(m.id) || NODES[m.type].group !== 'data') continue; const d = Math.max(0, (depth.get(n.id) % PER) - 1); depth.set(m.id, depth.get(n.id)); m.x = 40 + (d + (row ? 0.18 : 0)) * 290; m.y = fill.get(d) ?? base; fill.set(d, m.y + tall(m)); } }
        base = Math.max(base, ...fill.values());
      }
      base += 26;
    }
  }

  wire() {
    const board = this.board; let act = null;
    board.addEventListener('wheel', (e) => { if (e.target.closest('textarea') && document.activeElement === e.target) return; e.preventDefault(); const r = board.getBoundingClientRect(); if (e.ctrlKey || !e.shiftKey) this.zoomBy(Math.exp(-e.deltaY * 0.0014), [e.clientX - r.left, e.clientY - r.top]); else { this.pan[0] -= e.deltaY; this.move(); } }, { passive: false });
    board.addEventListener('contextmenu', (e) => e.preventDefault());
    board.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && e.target.closest('.wire')) return;   // a captured pointer would keep the click from the wire
      const pin = e.target.closest('.pin'), card = e.target.closest('.card');
      if (pin && e.button === 0) {
        e.preventDefault(); const id = Number(card.dataset.id); let from = { id, dir: pin.dataset.dir, pin: pin.dataset.pin, type: pin.dataset.type };
        const old = from.dir === 'in' && this.graph.links.find((l) => l.to === id && l.in === from.pin);
        if (old) { this.edit(() => { this.graph.links = this.graph.links.filter((l) => l !== old); this.rebuild(); }); from = { id: old.from, dir: 'out', pin: old.out, type: pinType(this.node(old.from).type, 'out', old.out) }; }
        act = { kind: 'wire', from, path: this.svg.appendChild(s('path', { class: `drag p-${from.type}` })) };
        board.classList.add('wiring'); this.possible(from);
      } else if (card && e.button === 0) {
        const id = Number(card.dataset.id);
        if (e.shiftKey) { this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); } else if (!this.sel.has(id)) this.sel = new Set([id]);
        this.marks();
        if (e.target.closest('input,select,textarea,button,label')) return;
        act = { kind: 'move', at: this.toWorld(e), before: this.snapshot(), start: [...this.sel].map((k) => [this.node(k), this.node(k).x, this.node(k).y]) };
      } else if (e.button === 1 || e.button === 2 || !e.shiftKey) { act = { kind: 'pan', at: [e.clientX, e.clientY], moved: 0 }; board.classList.add('panning'); } else { const w = this.toWorld(e); act = { kind: 'box', at: w, el: this.layer.appendChild(h('div', { class: 'box' })) }; }
      board.setPointerCapture(e.pointerId);
      if (!e.target.closest('input,select,textarea')) board.focus({ preventScroll: true });
    });
    board.addEventListener('pointermove', (e) => {
      if (!act) return;
      if (act.kind === 'pan') { const dx = e.clientX - act.at[0], dy = e.clientY - act.at[1]; act.moved += Math.abs(dx) + Math.abs(dy); this.pan[0] += dx; this.pan[1] += dy; act.at = [e.clientX, e.clientY]; this.move(); } else if (act.kind === 'move') { const [x, y] = this.toWorld(e); act.moved = true; for (const [n, a, b] of act.start) { n.x = Math.round((a + x - act.at[0]) / 4) * 4; n.y = Math.round((b + y - act.at[1]) / 4) * 4; const c = this.cards.get(n.id); c.style.left = `${n.x}px`; c.style.top = `${n.y}px`; } this.wires(); } else if (act.kind === 'wire') { const p = this.pinAt(act.from.id, act.from.dir, act.from.pin), w = this.toWorld(e); if (p) act.path.setAttribute('d', act.from.dir === 'out' ? this.curve(p, w) : this.curve(w, p)); } else if (act.kind === 'box') { const [x, y] = this.toWorld(e), [a, b] = act.at; Object.assign(act.el.style, { left: `${Math.min(a, x)}px`, top: `${Math.min(b, y)}px`, width: `${Math.abs(x - a)}px`, height: `${Math.abs(y - b)}px` }); act.r = [Math.min(a, x), Math.min(b, y), Math.max(a, x), Math.max(b, y)]; }
    });
    const up = (e) => {
      if (!act) return; const a = act; act = null; board.classList.remove('panning', 'wiring');
      if (a.kind === 'pan' && a.moved < 4 && e.button !== 2) { this.sel.clear(); this.marks(); }
      if (a.kind === 'move' && a.moved) { this.undo.push(a.before); this.redo = []; this.commit(); }
      if (a.kind === 'box') { a.el.remove(); if (a.r) for (const n of this.graph.nodes) { const c = this.cards.get(n.id); if (n.x < a.r[2] && n.x + c.offsetWidth > a.r[0] && n.y < a.r[3] && n.y + c.offsetHeight > a.r[1]) this.sel.add(n.id); } this.marks(); }
      if (a.kind === 'wire') {
        a.path.remove(); for (const p of this.layer.querySelectorAll('.pin.can')) p.classList.remove('can');
        const el = document.elementFromPoint(e.clientX, e.clientY), card = el?.closest?.('.card'), f = a.from; let pin = el?.closest?.('.pin');
        // letting go anywhere on a card connects to the first pin that fits
        if (card && (!pin || pin.dataset.dir === f.dir)) pin = [...card.querySelectorAll(`.pin.${f.dir === 'out' ? 'in' : 'out'}`)].find((p) => (f.dir === 'out' ? canLink(f.type, p.dataset.type) : canLink(p.dataset.type, f.type)));
        if (pin && card && Number(card.dataset.id) !== f.id) { const id = Number(card.dataset.id); this.edit(() => { const ok = f.dir === 'out' ? this.link(f.id, f.pin, id, pin.dataset.pin) : this.link(id, pin.dataset.pin, f.id, f.pin); this.rebuild(); if (!ok) toast('Those two do not fit together'); }); } else if (!card && board.contains(el)) this.quick(e, f);
      }
    };
    board.addEventListener('pointerup', up); board.addEventListener('pointercancel', up);
    board.addEventListener('dblclick', (e) => { if (!e.target.closest('.card')) this.quick(e); });
    board.addEventListener('keydown', (e) => {
      if (e.target.closest('input,textarea,select')) return; const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if ((k === 'delete' || k === 'backspace') && this.sel.size) { e.preventDefault(); const ids = new Set(this.sel); this.edit(() => this.remove(ids)); } else if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? this.forward() : this.back(); } else if (mod && k === 'y') { e.preventDefault(); this.forward(); } else if (mod && k === 'd') { e.preventDefault(); this.duplicate(); } else if (mod && k === 'a') { e.preventDefault(); this.sel = new Set(this.graph.nodes.map((n) => n.id)); this.marks(); } else if (e.key.startsWith('Arrow') && this.sel.size) { e.preventDefault(); const d = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key]; this.edit(() => { for (const id of this.sel) { const n = this.node(id); n.x += d[0]; n.y += d[1]; const c = this.cards.get(id); c.style.left = `${n.x}px`; c.style.top = `${n.y}px`; } this.wires(); }, 'nudge'); }
    });
    board.addEventListener('dragover', (e) => e.preventDefault());
    board.addEventListener('drop', (e) => { const type = e.dataTransfer.getData('text/x-node'); if (!type) return; e.preventDefault(); const [x, y] = this.toWorld(e); this.place(type, x - 30, y - 16); });
    this.move();
  }
  possible(f) { for (const p of this.layer.querySelectorAll('.pin')) { const fits = p.dataset.dir !== f.dir && Number(p.closest('.card').dataset.id) !== f.id && (f.dir === 'out' ? canLink(f.type, p.dataset.type) : canLink(p.dataset.type, f.type)); p.classList.toggle('can', fits); } }

  place(type, x, y, from) {
    let made;
    this.edit(() => {
      made = this.add(type, x, y);
      if (from) { const def = NODES[type], pin = (from.dir === 'out' ? def.in : def.out).find(([, t]) => (from.dir === 'out' ? canLink(from.type, t) : canLink(t, from.type))); if (pin) from.dir === 'out' ? this.link(from.id, from.pin, made.id, pin[0]) : this.link(made.id, pin[0], from.id, from.pin); }
      this.sel = new Set([made.id]); this.rebuild();
    });
    this.board.focus({ preventScroll: true });
    return made;
  }
  /** The nearest place to (x, y) where a new card covers no other one. */
  spot(x, y) {
    const W = 246, H = 150, taken = this.graph.nodes.map((n) => [n.x, n.y, this.cards.get(n.id)?.offsetWidth || W, this.cards.get(n.id)?.offsetHeight || H]);
    const free = (a, b) => taken.every(([c, d, w, k]) => a + W + 16 <= c || c + w + 16 <= a || b + H + 16 <= d || d + k + 16 <= b);
    for (let r = 0; r < 40; r++) for (const [i, j] of [[0, r], [r, 0], [-r, 0], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) if (free(x + i * 66, y + j * 42)) return [x + i * 66, y + j * 42];
    return [x, y];
  }
  /** A small menu at the pointer: only the cards that fit the line being dragged. */
  quick(e, from) {
    const [x, y] = this.toWorld(e), fits = ([, def]) => !from || (from.dir === 'out' ? def.in : def.out).some(([, t]) => (from.dir === 'out' ? canLink(from.type, t) : canLink(t, from.type)));
    const items = Object.entries(NODES).filter(fits).map(([type, def]) => ({ label: def.title, type }));
    this.suggest.show(items, { x: e.clientX, y: e.clientY, bottom: e.clientY }, (it) => this.place(it.type, x, y - 16, from));
    const off = (ev) => { if (!this.suggest.el.contains(ev.target)) { this.suggest.hide(); removeEventListener('pointerdown', off, true); } }; addEventListener('pointerdown', off, true);
    const keys = (ev) => { if (!this.suggest.open) return removeEventListener('keydown', keys, true); if (this.suggest.key(ev)) ev.stopPropagation(); }; addEventListener('keydown', keys, true);
  }
  palette() {
    if (!this.v) return; const q = this.search.value.toLowerCase();
    clear(this.list, Object.entries(GROUPS).map(([g, name]) => {
      const rows = Object.entries(NODES).filter(([, d]) => d.group === g && (!q || `${d.title} ${d.about} ${d.type}`.toLowerCase().includes(q)));
      return rows.length ? [h('h4', {}, name), rows.map(([type, d]) => { const late = d.since && !this.v.since(d.since); return h('button', { class: `pnode g-${g}`, draggable: 'true', disabled: false, title: [d.about, late ? `Needs ${d.since} or newer` : ''].filter(Boolean).join('\n'), ondragstart: (e) => e.dataTransfer.setData('text/x-node', type), onclick: () => { const r = this.board.getBoundingClientRect(); const near = this.sel.size === 1 && this.node([...this.sel][0]); const free = near && NODES[near.type].out.find(([p, t]) => t === 'exec' && !this.graph.links.some((l) => l.from === near.id && l.out === p)), takes = NODES[type].in.some(([, t]) => t === 'exec'); if (free && takes && type !== 'note') this.place(type, ...this.spot(near.x + 300, near.y), { id: near.id, dir: 'out', pin: free[0], type: 'exec' }); else this.place(type, ...this.spot((r.width / 2 - this.pan[0]) / this.zoom - 120, (r.height / 2 - this.pan[1]) / this.zoom - 60)); } }, h('span', {}, d.title), late && h('small', {}, `${d.since}+`)); })] : null;
    }));
  }
  /** Ask what to do when script and graph have gone different ways. */
  ask(text, actions) { this.banner.hidden = !text; clear(this.banner, h('p', {}, text), actions?.map(([name, fn, main]) => h('button', { class: main ? 'primary' : '', onclick: () => { this.banner.hidden = true; fn(); } }, name))); }
}

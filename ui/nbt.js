// Opens NBT files as a tree. Nothing leaves the browser: files are read, changed and saved right here.
import { h, clear, pickFile, download, toast, debounce } from './dom.js';
import { copyButton } from './prose.js';
import * as N from '../core/nbt-file.js';

const SIGN = ['', 'b', 's', 'i', 'L', 'f', 'd', '[B]', '"', '[ ]', '{ }', '[I]', '[L]'], PAGE = 200, ADD = [8, 3, 1, 2, 4, 5, 6, 10, 9, 7, 11, 12];
const EMPTY = { 7: [], 8: '', 9: [], 10: [], 11: [], 12: [], 4: 0n }, fresh = (t) => ({ t, v: Array.isArray(EMPTY[t]) ? [] : EMPTY[t] ?? 0, ...(t === 9 && { of: 0 }) });
const INNER = { 7: 1, 11: 3, 12: 4 };

export class NbtTool {
  constructor({ version }) {
    this.version = version; this.el = h('div', { class: 'nbt' });
    this.el.addEventListener('dragover', (e) => { e.preventDefault(); this.el.classList.add('drop'); }); this.el.addEventListener('dragleave', () => this.el.classList.remove('drop'));
    this.el.addEventListener('drop', (e) => { e.preventDefault(); this.el.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (f) this.load(f); });
    this.start();
  }
  start() {
    const box = h('textarea', { class: 'sbox wrap', rows: '5', spellcheck: 'false', 'aria-label': 'SNBT', placeholder: '{Health:20f,Tags:["boss"]}' });
    clear(this.el, h('div', { class: 'dropzone' }, h('p', {}, 'Drop a file here: level.dat, a player from playerdata, a structure (.nbt), a schematic, or a region (.mca).'), h('button', { class: 'primary', onclick: async () => { const f = await pickFile(); if (f) this.load(f); } }, 'Choose a file'), h('p', { class: 'hint' }, 'The file stays on your computer. Make a copy before you change a world, and close the world first.')),
      h('h3', {}, 'Or paste data as text'), box, h('div', { class: 'row' }, h('button', { onclick: () => { try { this.use({ ...N.fromText(box.value), file: 'data.nbt' }); } catch (e) { toast(e.message, { tone: 'bad' }); } } }, 'Show as a tree')));
  }
  async load(f) {
    try {
      if (f.size > 256e6) throw new Error('This file is too large for a browser.');
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (/\.mc[ar]$/.test(f.name)) return this.region(bytes, f.name);
      this.use({ ...(await N.open(bytes)), file: f.name });
    } catch (e) { toast(`${f.name} could not be opened. ${e.message}`, { tone: 'bad' }); }
  }
  /** A region is a box of up to 1024 chunks. They can be read here, but not written back. */
  region(bytes, name) {
    const all = N.chunks(bytes, name), list = h('div', { class: 'chunks' }), find = h('input', { type: 'search', placeholder: 'Block x z, for example 100 -250', 'aria-label': 'Find the chunk of a block', oninput: debounce(() => show(), 60) });
    const show = () => { const m = find.value.match(/-?\d+/g)?.map(Number), hits = m?.length >= 2 ? all.filter((c) => c.x === Math.floor(m[0] / 16) && c.z === Math.floor(m.at(-1) / 16)) : all; clear(list, hits.length ? hits.map((c) => h('button', { onclick: async () => { try { this.use({ ...(await N.chunk(bytes, c)), file: `chunk.${c.x}.${c.z}.nbt`, back: () => this.region(bytes, name) }); } catch (e) { toast(e.message, { tone: 'bad' }); } } }, `${c.x}, ${c.z}`)) : h('p', { class: 'hint' }, 'That block is not in this file, or its chunk was never made.')); };
    show(); clear(this.el, h('div', { class: 'nbar' }, h('b', {}, name), h('span', { class: 'hint' }, `${all.length} chunks`), h('button', { onclick: () => this.start() }, 'Close')), find, list);
  }
  use(doc) { this.doc = doc; this.open = new Set([doc.root]); this.more = new Map(); this.sel = null; this.query = ''; this.show(); }

  show() {
    const d = this.doc, find = h('input', { type: 'search', placeholder: 'Find a name or value', 'aria-label': 'Find a name or value', onkeydown: (e) => { if (e.key === 'Enter') this.find(find.value.trim().toLowerCase()); } });
    this.tree = h('div', { class: 'tree', role: 'tree', 'aria-label': d.file }); this.foot = h('div', { class: 'nfoot' });
    clear(this.el, h('div', { class: 'nbar' }, h('b', {}, d.file), find, h('button', { onclick: () => this.find(find.value.trim().toLowerCase()) }, 'Find next'), copyButton(() => N.toText(d.root, { v: this.version() }), 'Copy as text'), h('button', { class: 'primary', onclick: async () => { try { download(d.file, await N.save(d)); toast(`${d.file} downloaded`); } catch (e) { toast(e.message, { tone: 'bad' }); } } }, 'Save'), h('button', { onclick: () => (d.back ? d.back() : this.start()) }, d.back ? 'Back to the chunks' : 'Close')), this.tree, this.foot);
    this.draw();
  }
  draw() { clear(this.tree, this.rows(this.doc.root, [], null)); this.detail(); }
  kids(n) { return n.t === 10 ? n.v.map(([k, x]) => [k, x]) : n.t === 9 ? n.v.map((x, i) => [i, x]) : n.v.map((x, i) => [i, { t: INNER[n.t], v: x, bare: true }]); }
  rows(n, path, parent) {
    const leaf = N.isLeaf(n), open = this.open.has(n), key = path.at(-1), size = N.sizeOf(n), here = { n, path, parent };
    const chosen = this.sel && (n.bare ? this.sel.parent === parent && this.sel.path.at(-1) === key : this.sel.n === n), pick = () => { this.sel = here; if (!leaf && size) { if (open) this.open.delete(n); else this.open.add(n); } this.draw(); };
    const label = h('button', { class: 'node', role: 'treeitem', 'aria-expanded': leaf || !size ? null : String(open), 'aria-selected': String(!!chosen), style: { paddingLeft: `${8 + path.length * 18}px` }, onclick: pick }, h('i', {}, leaf || !size ? '' : open ? '▾' : '▸'), h('span', { class: `ty t${n.t}`, title: N.NAMES[n.t] }, SIGN[n.t]), key !== undefined && h('span', { class: 't-key' }, String(key)), h('span', { class: leaf ? `t-${n.t === 8 ? 'string' : 'number'}` : 'cnt' }, leaf ? N.leafText(n).slice(0, 160) : key === undefined && !path.length ? this.doc.name || 'the whole file' : `${size}`));
    if (leaf || !open) return [label];
    const max = this.more.get(n) || PAGE, kids = this.kids(n);
    return [label, kids.slice(0, max).map(([k, x]) => this.rows(x, [...path, k], n)), kids.length > max && h('button', { class: 'link nmore', style: { marginLeft: `${26 + path.length * 18}px` }, onclick: () => { this.more.set(n, max + PAGE * 5); this.draw(); } }, `Show more of ${kids.length}`)];
  }
  /** Walks on from the chosen place, so pressing it again goes to the next one. */
  find(q) {
    if (!q) return; const hits = [], walk = (n, path, parent, up) => { const k = path.at(-1); if (path.length && ((typeof k === 'string' && k.toLowerCase().includes(q)) || (N.isLeaf(n) && N.leafText(n).toLowerCase().includes(q)))) hits.push({ n, path, parent, up }); if (n.t === 9 || n.t === 10) for (const [x, y] of this.kids(n)) walk(y, [...path, x], n, [...up, n]); };
    walk(this.doc.root, [], null, []); if (!hits.length) return toast(`Nothing here is called or says ${q}`);
    const at = this.query === q ? hits.findIndex((x) => x.n === this.sel?.n) : -1, next = hits[(at + 1) % hits.length]; this.query = q; this.sel = next; for (const p of next.up) this.open.add(p); next.up.forEach((p, i) => { const pos = this.kids(p).findIndex(([k]) => k === next.path[i]); if (pos >= (this.more.get(p) || PAGE)) this.more.set(p, pos + 20); });
    this.draw(); this.tree.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'center' }); toast(`${hits.indexOf(next) + 1} of ${hits.length}`);
  }
  change(say, back) { this.draw(); toast(say, { undo: () => { back(); this.draw(); } }); }
  detail() {
    const s = this.sel; if (!s) return clear(this.foot, h('p', { class: 'hint' }, 'Choose a line to see its path, change it or remove it.'));
    const { n, path, parent } = s, key = path.at(-1), leaf = N.isLeaf(n), root = !path.length, bits = [];
    const err = h('p', { class: 'swarn', hidden: true }), fail = (e) => { err.hidden = false; err.textContent = e.message; };
    if (leaf) {
      const box = h(n.t === 8 ? 'textarea' : 'input', { ...(n.t === 8 ? { rows: '2' } : { type: 'text' }), spellcheck: 'false', 'aria-label': 'Value', onkeydown: (e) => { if (e.key === 'Enter' && (n.t !== 8 || e.ctrlKey || e.metaKey)) { e.preventDefault(); set(); } } }); box.value = N.leafText(n);
      const set = () => { try { const x = N.leaf(n.t, box.value), old = n.v; if (n.bare) { parent.v[key] = x.v; s.n = { ...n, v: x.v }; this.change('Changed', () => { parent.v[key] = old; s.n = n; }); } else { n.v = x.v; this.change('Changed', () => { n.v = old; }); } } catch (e) { fail(e); } };
      bits.push(h('label', { class: 'tf' }, h('span', {}, `Value (${N.NAMES[n.t]})`), box), h('button', { class: 'primary', onclick: set }, 'Change'));
    }
    if (parent?.t === 10) { const name = h('input', { type: 'text', value: key, 'aria-label': 'Name' }); bits.push(h('label', { class: 'tf' }, h('span', {}, 'Name'), name), h('button', { onclick: () => { const to = name.value, e = parent.v.find((x) => x[1] === n); if (parent.v.some((x) => x !== e && x[0] === to)) return fail(new Error(`${to} is already there.`)); e[0] = to; s.path = [...path.slice(0, -1), to]; this.change('Renamed', () => { e[0] = key; s.path = path; }); } }, 'Rename')); }
    if (n.t === 10 || n.t === 9 || INNER[n.t]) {
      const only = INNER[n.t] || (n.t === 9 && n.v.length ? n.v[0].t : 0), type = h('select', { 'aria-label': 'Type' }, (only ? [only] : ADD).map((t) => h('option', { value: String(t) }, N.NAMES[t]))), name = n.t === 10 && h('input', { type: 'text', placeholder: 'name', 'aria-label': 'Name of the new value' });
      bits.push(h('label', { class: 'tf' }, h('span', {}, 'Add'), h('div', { class: 'pair' }, name, type)), h('button', { onclick: () => { const t = Number(type.value), x = fresh(t); if (name && !name.value) return fail(new Error('Give it a name first.')); if (name && n.v.some(([k]) => k === name.value)) return fail(new Error(`${name.value} is already there.`)); n.v.push(n.t === 10 ? [name.value, x] : n.t === 9 ? x : x.v); if (n.t === 9) n.of = t; this.open.add(n); if (n.v.length > (this.more.get(n) || PAGE)) this.more.set(n, n.v.length); this.sel = { n: INNER[n.t] ? { ...x, bare: true } : x, path: [...path, name ? name.value : n.v.length - 1], parent: n }; this.change('Added', () => { n.v.pop(); this.sel = s; }); } }, 'Add'));
    }
    if (!root) bits.push(h('button', { onclick: () => { const at = parent.t === 10 ? parent.v.findIndex((x) => x[1] === n) : key, [gone] = parent.v.splice(at, 1); this.sel = null; this.change(`${key} removed`, () => parent.v.splice(at, 0, gone)); } }, 'Remove'), copyButton(() => N.toText(n, { v: this.version() }), 'Copy as text'));
    clear(this.foot, !root && h('p', { class: 'npath' }, h('code', {}, N.pathOf(path)), copyButton(N.pathOf(path), 'Copy path')), h('div', { class: 'nedit' }, bits), err);
  }
}

// Everything the build can leave the page as.
import { h, clear, copy, download, toast } from './dom.js';
import { oneCommand, LIMIT } from '../core/onecommand.js';
import { stepList, functionFiles, packZip, structureFile, schematicFile } from '../core/files.js';

const TABS = [['one', 'One command'], ['steps', 'Steps'], ['pack', 'Data pack'], ['files', 'Files']];
const fileName = (s) => (s || 'build').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'build';

export class Output {
  constructor(root, { game, onOption }) {
    Object.assign(this, { game, onOption, tab: 'one', part: 0 });
    this.tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Export' }, TABS.map(([id, name]) => h('button', { role: 'tab', id: `tab-${id}`, 'aria-controls': 'out', 'data-tab': id, onclick: () => { this.tab = id; this.render(); } }, name)));
    this.body = h('div', { class: 'outbox', id: 'out', role: 'tabpanel' });
    root.append(this.tabs, this.body);
  }
  update(ctx) { this.ctx = ctx; this.render(); }
  /** The longest part, for the title block. */
  length() { return this.result?.length || 0; }

  compute(ctx) { this.result = ctx.doc.sections.length ? oneCommand(ctx.doc, ctx.v, ctx.opt) : null; return this.result; }

  render() {
    const { ctx } = this;
    if (!ctx) return;
    [...this.tabs.children].forEach((b) => { const on = b.dataset.tab === this.tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    this.body.setAttribute('aria-labelledby', `tab-${this.tab}`);
    if (!ctx.doc.sections.length) { clear(this.body, h('p', { class: 'hint' }, 'Write a command first. The result shows up here as you type.')); return; }
    const errors = ctx.errors ? h('p', { class: 'warnbar' }, `${ctx.errors} ${ctx.errors === 1 ? 'line does' : 'lines do'} not work in ${ctx.v.id}.${this.tab === 'one' && !this.result?.parts.length ? '' : ` The build still comes out, but ${ctx.errors === 1 ? 'that command' : 'those commands'} will fail.`}`) : null;
    clear(this.body, errors, this[this.tab]());
  }
  notes(list) { return list.length ? h('ul', { class: 'notes' }, list.map((n) => h('li', {}, n))) : null; }
  toggle(key, label, extra) { const { opt } = this.ctx; return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!opt[key], onchange: (e) => this.onOption(key, e.target.checked ? extra ?? true : null) }), label); }

  one() {
    const { v, opt } = this.ctx, r = this.result;
    if (r.problems.length && !r.parts.length) return [h('p', { class: 'hint' }, r.problems[0]), h('div', { class: 'row' }, h('button', { onclick: () => { this.tab = 'steps'; this.render(); } }, 'Show the steps'), h('button', { onclick: () => { this.tab = 'files'; this.render(); } }, 'Get the schematic'))];
    this.part = Math.min(this.part, r.parts.length - 1);
    const p = r.parts[this.part], many = r.parts.length > 1, pct = Math.min(100, (p.text.length / LIMIT) * 100);
    const eggs = this.game.reg.list('item', v.index).filter((x) => /spawn_egg$/.test(x));
    return [
      many && h('div', { class: 'parts', role: 'group', 'aria-label': 'Parts' }, r.parts.map((_, i) => h('button', { 'aria-pressed': String(i === this.part), onclick: () => { this.part = i; this.render(); } }, `Part ${i + 1}`))),
      h('textarea', { class: 'result', readonly: true, rows: '5', spellcheck: 'false', 'aria-label': 'One command', value: p.text, onfocus: (e) => e.target.select() }),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: (e) => copy(p.text, e.currentTarget) }, many ? `Copy part ${this.part + 1}` : 'Copy command'),
        h('div', { class: 'meter', title: `A command block holds ${LIMIT.toLocaleString('en')} characters` }, h('i', { style: { width: `${pct}%` } })), h('span', { class: 'count' }, `${p.text.length.toLocaleString('en')} / ${LIMIT.toLocaleString('en')}`)),
      h('p', { class: 'hint' }, opt.egg ? 'Run this in chat or a command block to get the egg. Use the egg on open ground and it builds everything.' : ['Paste it into an ', h('b', {}, 'impulse command block'), ' on open ground and power it. ', h('button', { class: 'link', onclick: (e) => copy(v.brigadier ? '/give @s command_block' : '/give @p command_block', e.currentTarget) }, 'Copy /give command_block')]),
      h('div', { class: 'opts' }, this.toggle('quiet', 'Hide command messages in chat'), v.chains && h('span', { class: 'egg' }, this.toggle('egg', 'As a spawn egg', v.states ? 'bat_spawn_egg' : 'spawn_egg'), opt.egg && v.states && h('select', { 'aria-label': 'Which egg', onchange: (e) => this.onOption('egg', e.target.value) }, eggs.map((x) => h('option', { value: x, selected: x === opt.egg }, x.replace(/_spawn_egg$/, '').replace(/_/g, ' '))))), this.toggle('credit', 'Thank MrHakan in chat')),
      this.notes([...r.problems, ...r.notes]),
    ];
  }

  steps() {
    const { doc, v, opt, name } = this.ctx, { lines, manual, plan } = stepList(doc, v, opt), text = lines.map((l) => l.command).join('\n');
    return [
      h('p', { class: 'hint' }, manual ? `${v.id} cannot place blocks by command. Put down ${lines.length} command block${lines.length === 1 ? '' : 's'} as drawn and type one command into each.` : 'The same build as separate commands. Run them in order while standing where the build should start.'),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: (e) => copy(text, e.currentTarget) }, 'Copy all'), v.functions && h('button', { onclick: () => download(`${fileName(name)}.mcfunction`, `${text}\n`, 'text/plain') }, 'Download .mcfunction')),
      h('ol', { class: 'steps' }, lines.map((l) => h('li', {}, h('button', { title: 'Copy this step', onclick: (e) => { copy(l.command); const b = e.currentTarget; b.classList.add('done'); } }, manual ? h('span', { class: 'pos' }, `${l.at.x}, ${l.at.y}, ${l.at.z}`) : null, h('code', {}, l.command))))),
      this.notes(plan.notes),
    ];
  }

  pack() {
    const { doc, v, name } = this.ctx;
    if (!v.functions) return h('p', { class: 'hint' }, `Functions arrived in 1.12, so there is no data pack for ${v.id}.`);
    const { files, notes, name: zipName } = functionFiles(doc, v, { name: name || 'build' });
    return [
      h('p', { class: 'hint' }, 'The same commands as functions, without any command blocks.'),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { download(zipName, packZip(files), 'application/zip'); toast(`${zipName} downloaded`); } }, `Download ${zipName}`)),
      h('div', { class: 'files' }, Object.entries(files).map(([f, t]) => h('details', {}, h('summary', {}, f), h('pre', {}, t)))),
      this.notes(notes),
    ];
  }

  files() {
    const { doc, v, opt, name } = this.ctx, base = fileName(name);
    const save = async (make, file) => { try { download(file, await make()); toast(`${file} downloaded`); } catch (e) { toast(`Could not write the file: ${e.message}`, { tone: 'bad' }); } };
    const ext = v.schematic === 'sponge' ? 'schem' : 'schematic';
    return h('div', { class: 'cards' },
      v.structureFile && h('div', { class: 'fcard' }, h('h3', {}, 'Structure'), h('p', {}, `For the game's own structure blocks. Put it in the world's ${v.since('26.1') ? 'generated/minecraft/structure' : v.brigadier ? 'generated/minecraft/structures' : 'structures'} folder and load it by name.`), h('button', { onclick: () => save(() => structureFile(doc, v, opt), `${base}.nbt`) }, `Download ${base}.nbt`)),
      h('div', { class: 'fcard' }, h('h3', {}, 'Schematic'), h('p', {}, v.schematic === 'sponge' ? 'For WorldEdit and other building mods.' : 'For MCEdit and older WorldEdit.'), h('button', { onclick: () => save(() => schematicFile(doc, v, opt), `${base}.${ext}`) }, `Download ${base}.${ext}`)),
      v.method === 'fill-clock' || v.method === 'relay' ? h('p', { class: 'hint' }, 'Loops do not start by themselves in this version. After pasting, place a redstone block above the first helper block.') : null);
  }
}

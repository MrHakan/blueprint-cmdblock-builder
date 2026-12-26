// Wires the pieces together. One project object is the truth; every view is painted from it.
import { h, $, clear, setPictures, debounce, store, toast, dialog, download, copy, pickFile } from './dom.js';
import { loadGame } from '../core/index.js';
import { loadFile } from '../core/data.js';
import { loadConversion, convertScript, canConvert } from '../core/convert.js';
import { breaks } from '../core/script.js';
import { weigh as weighAll } from '../core/weigh.js';
import { graphFromScript, readGraph } from '../core/graph.js';
import { importOneCommand } from '../core/importer.js';
import { pack, unpack } from '../core/share.js';
import { Suggest } from './suggest.js';
import { ScriptEditor } from './editor.js';
import { GraphView } from './graph-view.js';
import { Drawing } from './drawing.js';
import { Output } from './output.js';
import { Ruler } from './ruler.js';
import { Codex } from './codex.js';
import { ScreenEditor } from './screen.js';
import { KINDS, findLines, insertInto, replaceIn } from '../core/screen.js';
import { EXAMPLES } from './examples.js';
import { Learn } from './learn.js';
import { Tools } from './tools.js';
import { Play } from './play.js';

const SAVE = 'blueprint.project', PREFS = 'blueprint.prefs';
const prefs = store.get(PREFS, {});
const setTheme = (t) => { document.documentElement.dataset.theme = t; prefs.theme = t; store.set(PREFS, prefs); };
document.documentElement.dataset.theme = prefs.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'white' : 'blue');

const [game, tables, pictures] = await Promise.all([loadGame(), loadConversion(), loadFile('icons.json')]).catch((e) => {
  clear($('#loading'), h('p', {}, `The version data could not be loaded (${e.message}).`), h('p', {}, location.protocol === 'file:' ? 'Open this through a web server: run npm start and go to http://localhost:3000.' : 'Check the connection and reload.'));
  throw e;
});
const { timeline } = game;
setPictures(pictures);

// ------------------------------------------------------------------------------------------ the project
const blank = () => ({ name: '', version: timeline.latest.id, script: '', graph: null, facing: 'north', wrap: 0, quiet: null, egg: null, credit: null, drawn: false, mirror: false, screen: null, guide: null });
const project = Object.assign(blank(), await firstProject());
if (!timeline.has(project.version)) project.version = timeline.latest.id;
let v = timeline.get(project.version), view = 'script';

/** Links beat saved work, saved work beats what the old site left behind. */
async function firstProject() {
  const hash = location.hash.slice(1), old = new URLSearchParams(location.search);
  if (hash.startsWith('p=')) { try { const p = await unpack(hash.slice(2)); history.replaceState(null, '', location.pathname); shared = true; return fromShare(p); } catch (e) { setTimeout(() => toast(e.message, { tone: 'bad' }), 300); } }
  if (old.has('share')) { setTimeout(() => toast('Links from the old site kept their text on a server that is gone. New links hold the whole build.'), 300); history.replaceState(null, '', location.pathname + location.hash); }
  const saved = store.get(SAVE);
  if (saved?.script !== undefined) return saved;
  const text = store.get('cba_blueprint_sync')?.commands || store.get('command_blocks')?.myInput || store.get('galLab')?.myInput;
  const graph = store.get('blueprint_graph');
  if (text || graph?.nodes?.length) { const p = { script: typeof text === 'string' ? text : '' }; try { if (graph?.nodes?.length) p.graph = readGraph(graph); } catch { /* keep the text */ } setTimeout(() => toast('Your work from the previous version is here'), 400); return p; }
  const first = EXAMPLES.find((x) => x.text); return { name: first.name, script: first.text };   // something small to start from
}
var shared;
const toShare = () => ({ n: project.name || undefined, v: project.version, s: project.script, f: project.facing === 'north' ? undefined : project.facing, w: project.wrap || undefined, g: project.graph && project.drawn ? project.graph : undefined });
function fromShare(p) { const out = { name: String(p.n || ''), version: String(p.v || ''), script: String(p.s || ''), facing: ['north', 'south', 'east', 'west'].includes(p.f) ? p.f : 'north', wrap: Math.max(0, Number(p.w) || 0) }; if (p.g) try { out.graph = readGraph(p.g); out.drawn = true; } catch { /* the script is enough */ } return out; }
const save = debounce(() => { if (!store.set(SAVE, project)) toast('The browser is out of space, so this is not being saved. Download the project instead.', { tone: 'bad' }); }, 400);

// ------------------------------------------------------------------------------------------ the pieces
const suggest = new Suggest();
const editor = new ScriptEditor($('#editor'), { suggest, onChange: (text, quiet) => { if (text === project.script) return; project.script = text; if (!quiet) { project.drawn = false; } changed(); }, onCaret: () => status() });
const graph = new GraphView($('#graph'), { game, tables, suggest, onChange: (g, r) => { project.graph = g; project.drawn = true; project.mirror = false; project.script = r.script; editor.set(r.script); changed(); } });
const drawing = new Drawing($('#drawing'), { onPick: (b) => { if (view === 'graph') graph.focusLine(b.line); else { show('script'); editor.goto(b.line, 0, 0); } }, onFacing: (f) => { project.facing = f; changed(); }, onWrap: (n) => { project.wrap = n; changed(); } });
const output = new Output($('#output'), { game, onOption: (k, x) => { project[k] = x; changed(); } });
const ruler = new Ruler($('#ruler'), timeline, { onPick: (i) => setVersion(timeline.list[i].id) });
const codex = new Codex($('#codex'), { game, tables, onVersion: (i) => setVersion(timeline.list[i].id), onUse: (cmd) => { const text = project.script.replace(/\n*$/, '\n'); show('script'); editor.set(`${text === '\n' ? '' : text}${cmd}\n`, { keep: true }); const n = editor.value.split('\n').length - 2; editor.goto(n, 999); } });
codex.onPick = (path) => address('codex', path);

/** The Screen page. What it makes goes into the graph when the build is drawn as one, and into the script otherwise. */
const inGraph = () => project.drawn && project.graph?.nodes?.length;
const EVENT = { setup: 'setup', controller: 'controller', manual: 'manual', chat: 'chat_command' };
const screen = new ScreenEditor($('#screen'), {
  game, tables, state: () => (project.screen ??= {}), save: () => save(), script: () => project.script,
  linked: (l) => (l.node ? !!inGraph() && graph.node(l.node)?.type === 'screen' : !inGraph() && findLines(project.script, l.lines) >= 0),
  put(runs, kind, el, commands) {
    if (inGraph()) {
      let made; graph.edit(() => { const y = Math.max(0, ...graph.graph.nodes.map((n) => n.y)) + 300, a = graph.add(EVENT[runs], 60, y, runs === 'chat' ? {} : { title: KINDS[kind].name }), b = graph.add('screen', 380, y, { kind, el }); graph.link(a.id, 'Exec', b.id, 'Exec'); made = b.id; graph.rebuild(); });
      toast(`${KINDS[kind].name} added to the graph`, { action: ['Show it', () => { show('graph'); graph.focusLine([...graph.result.lines].find(([, id]) => id === made)?.[0]); }] }); return { node: made };
    }
    const r = insertInto(project.script, runs, commands, KINDS[kind].name); write(r, `${KINDS[kind].name} added to the script`); return { lines: r.lines };
  },
  replace(link, kind, el, commands) {
    if (link.node) { graph.edit(() => { graph.node(link.node).data = { kind, el }; graph.rebuild(); }); toast(`${KINDS[kind].name} updated in the graph`); return link; }
    const r = replaceIn(project.script, link.lines, commands); if (!r) return null; write(r, `${KINDS[kind].name} updated in the script`); return { lines: r.lines };
  },
});
function write(r, message) { const before = project.script; project.drawn = false; project.script = r.script; editor.set(r.script, { keep: true }); changed(); toast(message, { action: ['Show it', () => { show('script'); editor.goto(r.at, 0, 0); }], undo: () => { project.script = before; editor.set(before, { keep: true }); changed(); if (view === 'screen') screen.render(); } }); }
const learn = new Learn($('#learn'), { game, on: {
  version: (id) => setVersion(id), open: (p) => { open(p, `Opened ${p.name}`); show('script'); },
  add: (text, name) => { const old = project.script.trimEnd(); write({ script: `${old ? `${old}\n\n` : ''}${text.trimEnd()}\n`, at: old ? old.split('\n').length + 1 : 0 }, `${name} added to the script`); } } });
const tools = new Tools($('#tools'), { game, tables, suggest, on: {
  version: (id) => setVersion(id), script: () => project.script, screen: (kind, el) => { screen.load(kind, el, null); show('screen'); },
  put: (runs, commands, name) => write(insertInto(project.script, runs, commands, name), `${name} added to the script`) } });
const play = new Play($('#play'), { game, tables, onRun: (lines) => { if (view === 'graph' && inGraph()) graph.glow(lines); }, onSize: () => { if (view === 'play') { sight = 'game'; show(small); } else show('play'); } });
/** Beside the editor there is room for the drawing or for the game. */
let sight = 'drawing', small = 'script', anew = false;
function look(what = sight) {
  sight = what; for (const b of $('#sight').children) b.setAttribute('aria-pressed', String(b.dataset.sight === sight));
  const on = view === 'play' || (sight === 'game' && (view === 'script' || view === 'graph')); play.size.textContent = view === 'play' ? 'Beside the editor' : 'Full view'; play.size.title = view === 'play' ? 'Put it back next to the script or the graph' : 'Use the whole window'; $('#drawing').classList.toggle('gaming', on); if (on) play.open(); else { play.close(); graph.glow(); if (undrawn) paintDrawing(); }
}
for (const b of $('#sight').children) b.addEventListener('click', () => look(b.dataset.sight));
graph.onScreen = (n) => { screen.load(KINDS[n.data.kind] ? n.data.kind : 'title', n.data.el || {}, { node: n.id }); show('screen'); };

// ------------------------------------------------------------------------------------------ painting
const options = () => ({ facing: project.facing, wrap: project.wrap, quiet: project.quiet, credit: project.credit, egg: project.egg && v.chains ? (v.states && game.reg.has('item', project.egg, v.index) !== true ? 'bat_spawn_egg' : project.egg) : null });
/** The game goes on first. What is out of sight waits until someone looks at it. */
let unpainted = false, undrawn = false;
function paint() {
  play.update({ script: project.script, v, facing: project.facing, wrap: project.wrap, guide: project.guide, fresh: anew }); anew = false;
  if (view === 'play') unpainted = true; else if (editor.doc.lines.length > 400) restSoon(); else paintRest(); problems(); status();
}
const restSoon = debounce(() => { if (view === 'play') unpainted = true; else paintRest(); }, 90);
function paintDrawing() { const r = output.result; undrawn = false; drawing.show(r ? r.layout : { blocks: [], size: { x: 0, y: 0, z: 0 } }, { name: project.name, v, length: r?.length, facing: project.facing, wrap: project.wrap }); }
function paintRest() {
  unpainted = false; const doc = editor.doc, errors = new Set(editor.problems.filter((p) => p.severity === 'error').map((p) => p.line)).size;
  const ctx = { doc, v, opt: options(), name: project.name, errors };
  output.compute(ctx); output.update(ctx);
  if ($('#drawing').classList.contains('gaming')) undrawn = true; else paintDrawing();
}
const paintSoon = debounce(paint, 60);
/** Try the build in all 96 releases. A short one is done here in a moment, a long one goes to a worker, which is sent home afterwards. */
let compat = null, weighing = 0, worker = null, fired = 0;
const weigh = debounce(async () => {
  const mine = ++weighing, job = { script: project.script, drawn: project.drawn && project.graph };
  if (!editor.doc.sections.length) { ruler.paint(null); compat = null; return problems(); }
  const done = (out) => { if (!out || mine !== weighing) return; compat = out; ruler.paint(compat); problems(); };
  if (editor.doc.lines.length > 400 && window.Worker) try {
    clearTimeout(fired); worker ??= new Worker(new URL('./weigh-worker.js', import.meta.url), { type: 'module' });
    const answer = await new Promise((yes, no) => { worker.onmessage = ({ data }) => { if (data.id === mine) data.error ? no(new Error(data.error)) : yes(data.out); }; worker.onerror = no; worker.postMessage({ id: mine, job }); });
    fired = setTimeout(() => { worker?.terminate(); worker = null; }, 8000); return done(answer);
  } catch { worker?.terminate(); worker = null; if (mine !== weighing) return; }
  let since = performance.now(); done(await weighAll(job, { game, tables }, async () => { if (performance.now() - since > 14) { await new Promise((r) => setTimeout(r)); since = performance.now(); } return mine === weighing; }));
}, 160);
function changed() { save(); paintSoon(); weigh(); }

function setVersion(id) {
  project.version = id; v = timeline.get(id);
  ruler.show(v.index); graph.setVersion(v); codex.setVersion(v); screen.setVersion(v); learn.setVersion(v); tools.setVersion(v);
  const other = anew || !weighing; if (project.drawn && project.graph) project.script = graph.result.script;
  editor.setVersion(game, v, project.script); paint(); save();
  // where a build works does not depend on the version one is looking at
  if (other) weigh(); if (compat) ruler.paint(compat);
}

// ------------------------------------------------------------------------------------------ problems and status
const list = $('#problems');
function problems() {
  // a misspelt word is no sign of another version, even where an older one would not have noticed it
  const all = editor.problems, foreign = all.filter((p) => breaks(p) && (p.code === 'version' || p.code === 'text' || !(p.replace || p.near))), rows = all.slice(0, 60);
  const home = foreign.length && compat ? bestHome() : null;
  const rewrite = home && canConvert(game, home, v) && h('button', { class: 'primary', hidden: true, onclick: () => convert(home) }, `Rewrite it for ${v.id}`);
  if (rewrite) convertScript(project.script, game, home, v).then((r) => { rewrite.hidden = !r.changes.length; });   // offered only when it would change something
  list.hidden = !all.length;
  clear(list,
    home && h('div', { class: 'offer' }, h('p', {}, `This script looks like it was written for ${home.id}.`), rewrite, h('button', { onclick: () => setVersion(home.id) }, `Switch to ${home.id}`)),
    rows.map((p) => h('div', { class: `prob ${p.severity}` }, h('button', { class: 'where', onclick: () => { if (view === 'graph') graph.focusLine(p.line); else editor.goto(p.line, p.start, p.end); } }, h('b', {}, `Line ${p.line + 1}`), h('span', {}, p.message)), (p.replace || p.near) && view === 'script' && h('button', { class: 'link', onclick: () => editor.replace(p.line, p.start, p.end, p.replace || p.near) }, `Use ${p.replace || p.near}`))),
    all.length > rows.length && h('p', { class: 'hint' }, `and ${all.length - rows.length} more`));
}
/** The release this script was most likely written for: where the fewest lines fail, closest to here. */
function bestHome() {
  let best = v.index; const far = (i) => Math.abs(i - v.index);
  compat.forEach((c, i) => { const d = c.problems - compat[best].problems; if (d < 0 || (d === 0 && best !== v.index && far(i) < far(best))) best = i; });
  return best === v.index ? null : timeline.get(best);
}
async function convert(from) {
  const before = project.script, r = await convertScript(before, game, from, v);
  if (!r.changes.length) { toast(`There is no automatic rewrite for these lines. ${r.left[0]?.message ?? ''}`, { tone: 'bad' }); return; }
  show('script'); editor.set(r.text, { keep: true });
  toast(`Rewrote ${r.changes.length} ${r.changes.length === 1 ? 'command' : 'commands'} for ${v.id}${r.left.length ? `. ${r.left.length} still ${r.left.length === 1 ? 'needs' : 'need'} you` : ''}`, { undo: () => editor.set(before, { keep: true }) });
  dialog(`Rewritten for ${v.id}`, [
    h('div', { class: 'diff' }, r.changes.map((c) => h('div', {}, h('p', {}, h('b', {}, `Line ${c.line + 1}`), c.notes.length ? ` ${c.notes.join('. ')}.` : ''), h('del', {}, c.before), h('ins', {}, c.after)))),
    r.left.length ? [h('h3', {}, 'Left for you'), h('ul', {}, r.left.map((l) => h('li', {}, h('b', {}, `Line ${l.line + 1}: `), l.message)))] : null], { wide: true });
}
const stat = $('#status');
function status() {
  const n = editor.caretLine(), d = editor.describe(n); drawing.select(view === 'script' ? n : undefined);
  clear(stat, h('span', { class: d.tone || '' }, d.text || (matchMedia('(hover: none)').matches ? 'Suggestions show up as you type' : 'Ctrl+Space suggests, Alt+↑ and Alt+↓ move a line')), h('span', { class: 'ln-no' }, `Line ${n + 1}`));
}

// ------------------------------------------------------------------------------------------ views
const PAGES = { learn, tools };
/** Lessons and tools have addresses of their own, such as #learn/once, so they can be linked to. */
const route = () => location.hash.match(/^#(script|graph|play|screen|codex|learn|tools)(?:\/([\w/.-]+))?$/);
const address = (name, sub) => history.replaceState(null, '', name === 'script' ? location.pathname : `#${name}${sub ? `/${sub}` : ''}`);
function show(name, sub) {
  if (name !== view) scrollTo(0, 0);                     // on a phone the page itself scrolls
  if (name === 'script' || name === 'graph') small = name;
  view = name; document.body.dataset.view = name;
  for (const b of document.querySelectorAll('[data-view-tab]')) b.setAttribute('aria-selected', String(b.dataset.viewTab === name));
  for (const p of document.querySelectorAll('[data-view-panel]')) p.hidden = p.dataset.viewPanel !== name;
  if (unpainted && name !== 'play') paintRest(); suggest.hide(); look();
  if (name === 'codex') { codex.open(); if (sub) codex.go(sub); } else codex.close();
  if (name === 'screen') screen.open(); else screen.close();
  for (const [k, p] of Object.entries(PAGES)) if (k === name) p.open(sub); else p.close();
  address(name, PAGES[name] ? PAGES[name].id : name === 'codex' && codex.sel ? `${codex.sel.kind}/${codex.sel.id}` : '');
  if (name === 'script') { editor.fit(); status(); }
  if (name === 'graph') {
    const has = project.graph?.nodes?.length;
    if (project.mirror) { if (pictured !== project.script) redraw(); } else if (!project.drawn && project.script.trim()) {
      if (!has) redraw(); else graph.ask('The script was edited after this graph was drawn.', [['Redraw from the script', redraw, true], ['Keep the graph, replace the script', () => graph.commit()]]);
    } else graph.ask('');
    requestAnimationFrame(() => { graph.wires(); graph.fit(); });
  }
  if (name === 'play' && matchMedia('(max-width: 860px)').matches) $('#drawing').scrollIntoView();   // under the version ruler, which stays on top
  problems();
}
/** Until someone changes a card, the graph is only a picture of the script, and the script stays as it is. */
let pictured = null;
function redraw() { graph.draw(graphFromScript(project.script)); Object.assign(project, { graph: graph.graph, drawn: false, mirror: true }); pictured = project.script; graph.ask(''); save(); }
for (const b of document.querySelectorAll('[data-view-tab]')) b.addEventListener('click', () => show(b.dataset.viewTab));

// ------------------------------------------------------------------------------------------ the top bar
const nameBox = $('#name');
nameBox.addEventListener('input', () => { project.name = nameBox.value; changed(); });
function open(p, message) {
  const before = structuredClone(project); anew = true; compat = null; ruler.paint(null);
  Object.assign(project, blank(), p); if (!timeline.has(project.version)) project.version = v.id;
  nameBox.value = project.name; v = timeline.get(project.version);
  graph.v = v; graph.load(project.graph || { version: 2, nodes: [], links: [] }); editor.v = v; editor.game = game; editor.set(project.script); setVersion(project.version); show(view === 'graph' || view === 'play' ? view : 'script');
  if (message) toast(message, { undo: () => open(before) });
}
$('#new').addEventListener('click', () => open({ version: v.id }, 'Started a new project'));
$('#save').addEventListener('click', () => { const file = `${(project.name || 'build').replace(/[^\w-]+/g, '-').toLowerCase()}.blueprint.json`; download(file, JSON.stringify({ app: 'blueprint', ...project }, null, 1), 'application/json'); toast(`${file} downloaded`); });
$('#open').addEventListener('click', async () => {
  const f = await pickFile('.json,.txt,.mcfunction'); if (!f) return; const text = await f.text();
  try {
    if (!/^\s*\{/.test(text)) return open({ name: f.name.replace(/\.\w+$/, ''), script: text, version: v.id }, `Opened ${f.name}`);
    const j = JSON.parse(text);
    if (j.app === 'blueprint' || typeof j.script === 'string') return open({ ...j, graph: j.graph ? readGraph(j.graph) : null }, `Opened ${f.name}`);
    const g = readGraph(j); graph.load(g); open({ name: f.name.replace(/\.\w+$/, ''), graph: g, drawn: true, version: v.id }, `Opened ${f.name}`); show('graph'); graph.commit();
  } catch (e) { toast(`${f.name} could not be opened. ${e.message}`, { tone: 'bad' }); }
});
$('#share').addEventListener('click', async (e) => { const button = e.currentTarget, url = `${location.origin}${location.pathname}#p=${await pack(toShare())}`; await copy(url, button); toast(url.length > 8000 ? 'Link copied. It is long, so some chats may cut it off. A project file is safer.' : 'Link copied. The whole build is inside it.'); });
/** The version someone had before an example that needs another one, to go back to with the next example. */
let lent = null;
$('#examples').addEventListener('click', () => {
  const mine = lent?.to === v.id ? timeline.get(lent.from) : v, names = [...new Set(EXAMPLES.map((x) => x.name))];
  const fits = (x, w) => w.index >= timeline.indexOf(x.from) && w.index <= timeline.indexOf(x.to || timeline.latest.id);
  const d = dialog('Examples', h('div', { class: 'exgrid' }, names.map((name) => {
    // the same example may be written in more than one way: take the one for this version, or the newest
    const ways = EXAMPLES.filter((x) => x.name === name), x = ways.find((w) => fits(w, mine)) || ways.at(-1), to = ways.at(-1).to, want = fits(x, mine) ? mine.id : x.to || timeline.latest.id;
    return h('button', { class: 'ex', onclick: async () => {
      d.close(); let made = { script: x.text };
      if (x.graph) try { made = { graph: readGraph(structuredClone(await loadFile(x.graph))), drawn: true, wrap: x.wrap || 0, guide: x.guide || null }; if (x.play) sight = 'game'; if (view !== 'play') show('graph'); } catch (e) { return toast(`${name} could not be opened. ${e.message}`, { tone: 'bad' }); }
      const before = v.id; lent = want === mine.id ? null : { from: mine.id, to: want };
      open({ name, ...made, version: want }, `Opened ${name}${want === mine.id ? (want === before ? '' : ` and went back to ${want}`) : `. It does not work in ${mine.id}, so the version is now ${want}`}`);
    } }, h('b', {}, name), h('span', {}, x.about), x.by && h('span', { class: 'exby' }, x.by), h('small', {}, to ? `${ways[0].from} to ${to}` : `${ways[0].from} and up`));
  })), { wide: true });
});
$('#import').addEventListener('click', () => {
  const box = h('textarea', { rows: '9', spellcheck: 'false', 'aria-label': 'One command', placeholder: 'summon falling_block ~ ~1 ~ {…}' }), err = h('p', { class: 'warnbar', hidden: true });
  const d = dialog('Import a one-command', [h('p', {}, 'Paste a one-command, a spawn egg command, or a list of /setblock commands. It is taken apart into sections you can edit.'), box, err, h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { try { const script = importOneCommand(box.value, (name) => !!game.commands.span(name)); d.close(); open({ script, version: v.id }, 'Imported'); show('script'); } catch (e) { err.hidden = false; err.textContent = e.message; } } }, 'Import'))]);
  box.focus();
});
$('#theme').addEventListener('click', () => { setTheme(document.documentElement.dataset.theme === 'blue' ? 'white' : 'blue'); drawing.draw(); });
$('#about').addEventListener('click', () => dialog('About', [
  h('p', {}, 'Write command block builds as text or as a graph, and take them to any version of Minecraft: Java Edition since command blocks were added in 1.4.2.'),
  h('p', {}, 'New to this? Start with ', h('a', { href: '#learn/blocks', onclick: (e) => e.target.closest('dialog').close() }, 'the first lesson'), '. The lessons owe a lot to the wiki of ', h('a', { href: 'https://minecraftcommands.github.io/wiki/', target: '_blank', rel: 'noopener' }, 'r/MinecraftCommands'), ' and to the ', h('a', { href: 'https://minecraft.wiki/', target: '_blank', rel: 'noopener' }, 'Minecraft Wiki'), '.'),
  h('p', {}, 'The script format and the original Command Block Assembler are by ', h('a', { href: 'https://www.reddit.com/user/GalSergey', target: '_blank', rel: 'noopener' }, 'GalSergey'), '. You can support them on ', h('a', { href: 'https://www.patreon.com/GalSergey', target: '_blank', rel: 'noopener' }, 'Patreon'), ' or look at ', h('a', { href: 'https://modrinth.com/user/GalSergey', target: '_blank', rel: 'noopener' }, 'their data packs'), '. Thank you to Mr. Papaveraceae for the support.'),
  h('p', {}, 'The Buckshot Roulette example is ', h('b', {}, 'buckshotmc'), ' by ', h('a', { href: 'https://github.com/KenzoNight', target: '_blank', rel: 'noopener' }, 'KenzoNight'), ', used with permission. Its table and shotgun are animated from ', h('a', { href: 'https://block-display.com/bd/31623', target: '_blank', rel: 'noopener' }, 'Buckshot Roulette Table'), ' by xXgidroXx, under ', h('a', { href: 'https://block-display.com/bdl-licenses', target: '_blank', rel: 'noopener' }, 'BDL BY-NC'), ', so it may not be used commercially. Buckshot Roulette itself is a game by Mike Klubnika.'),
  h('h3', {}, 'The script'), h('pre', { class: 'cheat' }, '# In chat          runs once, no command block\n# Setup            runs once when placed\n# Controller       runs every tick\n# Manual           runs when powered\n# Event name       waits for another section\n\n[RUA] [CCA] [IUN]  Repeating/Chain/Impulse,\n                   Conditional/Unconditional,\n                   Always active/Needs redstone\n[button] [lever]   put one on top\n[sign] a | b | c   sign on the front\n[red_wool]         pad for a redstone block\n\nBlank lines before a heading leave a gap.\nOther lines starting with # are notes.'),
  h('p', { class: 'hint' }, 'Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.')]));
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); $('#save').click(); } });

// ------------------------------------------------------------------------------------------ go
nameBox.value = project.name;
editor.game = game; editor.v = v; editor.area.value = project.script; graph.v = v;
if (project.graph) graph.load(project.graph, { fit: false });
setVersion(project.version);
$('#loading').remove(); document.body.classList.add('ready');
{ const r = route(); show(r ? r[1] : 'script', r?.[2]); }
if (shared) toast('Opened from a link');
addEventListener('hashchange', async () => { const r = route(); if (r) return show(r[1], r[2]); if (!location.hash.startsWith('#p=')) return; try { const p = fromShare(await unpack(location.hash.slice(3))); history.replaceState(null, '', location.pathname); open(p, 'Opened from a link'); } catch (e) { toast(e.message, { tone: 'bad' }); } });
window.blueprint = { game, project, editor, graph, drawing, output, screen, learn, tools, play, setVersion, show };

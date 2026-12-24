// The Tools page: small helpers that all speak the language of the chosen version.
import { h, clear, debounce, download } from './dom.js';
import { TOOLS, LINKS } from './links.js';
import { out, commands, copyButton } from './prose.js';
import { NbtTool } from './nbt.js';
import { selector, WHO, SORTS, MODES } from '../core/selector.js';
import { explain } from '../core/explain.js';
import { criterion, choices, unitOf, objectiveName, COUNTS, PLAIN } from '../core/stats.js';
import { gradient, PRESETS } from '../core/gradient.js';
import { commandsFor, textOf } from '../core/screen.js';
import { toTicks, fromTicks, clockOf, circle, lookRange, place } from '../core/numbers.js';
import { PARTS, OTHERS, starter, slug, packable, packBytes } from '../core/pack.js';

const SAMPLE = 'execute as @a at @s if block ~ ~-1 ~ gold_block run effect give @s speed 2 1';
const field = (label, ...kids) => h('label', { class: 'tf' }, h('span', {}, label), kids);
export const choose = (list, value, on, props = {}) => { const s = h('select', { ...props, onchange: () => on(s.value) }, list.map((x) => { const [k, name] = Array.isArray(x) ? x : [x, x]; return h('option', { value: k }, name); })); s.value = value; return s; };

export class Tools {
  /** @param on { version(id), put(kind, commands, name), screen(kind, el), script() } */
  constructor(root, { game, tables, suggest, on }) {
    Object.assign(this, { game, tables, suggest, on, id: TOOLS[0].id });
    this.nav = h('nav', { class: 'lnav', 'aria-label': 'Tools' }); this.page = h('div', { class: 'toolpage' });
    root.append(h('div', { class: 'lside' }, this.nav), h('div', { class: 'lpage' }, this.page));
    this.data = { selector: { who: 'a', scores: [{}] }, explain: { text: SAMPLE }, stats: { kind: 'used', id: '' }, gradient: { text: 'Welcome to the server', stops: [...PRESETS[0][1]], per: 1, as: 'chat', bold: false, italic: false }, numbers: { time: '1m 30s', radius: 5, gap: 1, angle: 20, x: 100, z: -250, day: 6000 }, pack: { name: 'My pack', parts: ['load', 'tick'] } };
    this.files = new NbtTool({ version: () => this.v });
  }
  setVersion(v) { this.v = v; if (this.shown) this.render(); }
  open(id) { if (TOOLS.some((t) => t.id === id)) { if (id !== this.id) this.page.parentElement.scrollTop = 0; this.id = id; } this.shown = true; this.render(); }
  close() { this.shown = false; }
  render() {
    const t = TOOLS.find((x) => x.id === this.id);
    clear(this.nav, TOOLS.map((x) => h('a', { href: `#tools/${x.id}`, 'aria-current': x === t ? 'page' : null }, x.name)));
    clear(this.page, h('header', {}, h('h2', {}, t.name), h('p', { class: 'lead' }, t.about)), this[t.id](this.data[t.id]));
  }

  /** Commands as a result, with what one can do with them. */
  result(cmds, { kind = 'manual', name, notes = [], more } = {}) {
    return [h('div', { 'aria-live': 'polite' }, commands(cmds.join('\n'), this.game, this.v)), notes.map((n) => h('p', { class: 'swarn' }, n)), h('div', { class: 'row' }, copyButton(cmds.join('\n')), h('button', { onclick: () => this.on.put(kind, cmds, name) }, 'Add to my script'), more)];
  }
  /** A field for an id, with the list of what this version has. */
  idField(reg, value, on, placeholder = '') {
    const list = () => (typeof reg === 'function' ? reg() : this.game.reg.list(reg, this.v.index));
    const input = h('input', { type: 'text', value, placeholder, autocomplete: 'off', spellcheck: 'false', role: 'combobox', 'aria-controls': 'suggest', oninput: () => { on(input.value.trim()); offer(); }, onfocus: () => offer(), onblur: () => this.suggest.hide(), onkeydown: (e) => this.suggest.key(e) });
    const offer = () => { const no = input.value[0] === '!' ? '!' : '', q = input.value.replace(/^!?(minecraft:)?/, '').toLowerCase().replace(/ /g, '_'), all = list().filter((x) => x.toLowerCase().includes(q)).sort((a, b) => (a.toLowerCase().startsWith(q) ? 0 : 1) - (b.toLowerCase().startsWith(q) ? 0 : 1)); const r = input.getBoundingClientRect(); this.suggest.show(all.length === 1 && all[0] === q ? [] : all.map((label) => ({ label, kind: typeof reg === 'string' ? reg : '' })), { x: r.left, y: r.top, bottom: r.bottom }, (it) => { input.value = no + it.label; on(input.value); }); };
    return input;
  }

  selector(o) {
    const res = h('div', { class: 'tres' }), v = this.v;
    const show = () => {
      const { text, notes } = selector(o, v, this.game, this.tables), test = v.brigadier ? `execute as ${text} run say Here I am` : v.since('1.8') ? `execute ${text} ~ ~ ~ say Here I am` : `tell ${text} The selector found you`;
      const bad = this.game.commands.check(test, v).problems.find((p) => p.severity === 'error');
      clear(res, h('pre', { class: 'scode big', 'aria-live': 'polite' }, text), bad && h('p', { class: 'swarn' }, bad.message), notes.map((n) => h('p', { class: 'swarn' }, n)), h('div', { class: 'row' }, copyButton(text), h('button', { onclick: () => this.on.put('manual', [test], 'Selector test') }, 'Add a test to my script')), h('p', { class: 'hint' }, 'The test lets everyone it finds say so in chat.'));
    };
    const set = (k) => (x) => { o[k] = x; show(); }, box = (k, props = {}) => { const i = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', value: o[k] ?? '', oninput: () => set(k)(i.value.trim()), ...props }); return i; }, num = (k, label) => box(k, { inputmode: 'decimal', 'aria-label': label, placeholder: label, class: 'n' });
    const rows = h('div', { class: 'tscores' }), scores = () => clear(rows, o.scores.map((s, i) => { const part = (k, label, cls) => { const x = h('input', { type: 'text', value: s[k] ?? '', placeholder: label, 'aria-label': `Score ${i + 1}: ${label}`, class: cls, oninput: () => { s[k] = x.value.trim(); show(); } }); return x; }; return h('div', { class: 'pair' }, part('name', 'objective', ''), part('min', 'from', 'n'), part('max', 'to', 'n')); }), h('button', { class: 'link', onclick: () => { o.scores.push({}); scores(); } }, 'Another score'));
    scores(); show();
    const any = ['', 'any'], who = choose(WHO, o.who, set('who'));      // only entities have a kind, so asking for one picks them
    return h('div', { class: 'two' }, h('div', { class: 'tform' },
      field('Who', who), field('Kind', this.idField('entity_type', o.type || '', (x) => { if (x && ['a', 'p', 'r'].includes(o.who)) who.value = o.who = 'e'; set('type')(x); }, 'zombie, or !player for all but')),
      h('div', { class: 'tf' }, h('span', {}, 'Distance'), h('div', { class: 'pair' }, num('near', 'from'), num('far', 'to'))),
      field('Tags', box('tags', { placeholder: 'boss !dead' })), field('Name', box('name')), field('Team', box('team')),
      field('Game mode', choose([any, ...MODES, ...MODES.map((m) => [`!${m}`, `not ${m}`])], o.mode || '', set('mode'))),
      h('div', { class: 'tf' }, h('span', {}, 'Level'), h('div', { class: 'pair' }, num('levelMin', 'from'), num('levelMax', 'to'))),
      h('div', { class: 'tf' }, h('span', {}, 'Scores'), rows),
      h('div', { class: 'tf' }, h('span', {}, 'Measured from'), h('div', { class: 'pair' }, num('x', 'x'), num('y', 'y'), num('z', 'z'))),
      h('div', { class: 'tf' }, h('span', {}, 'Box'), h('div', { class: 'pair' }, num('dx', 'dx'), num('dy', 'dy'), num('dz', 'dz'))),
      field('At most', num('limit', 'everyone')), field('Pick', choose([any, ...SORTS], o.sort || '', set('sort'))), field('Data', box('nbt', { placeholder: '{OnGround:1b}' }))), res);
  }

  explain(o) {
    const res = h('div', { class: 'tres' }), v = this.v, box = h('textarea', { class: 'sbox wrap', rows: '4', spellcheck: 'false', 'aria-label': 'An execute command', oninput: debounce(() => { o.text = box.value; show(); }, 80) });
    const show = () => {
      const text = o.text.trim().replace(/^(\[[^\]]*\]\s*)+/, '').replace(/^\//, ''), e = explain(text); if (!e) return clear(res, h('p', { class: 'hint' }, 'Paste a command that starts with execute.'));
      const bad = this.game.commands.check(text, v).problems.find((p) => p.severity === 'error');
      clear(res, bad && h('p', { class: 'warnbar' }, `In ${v.id}: ${bad.message}`), e.plain && h('p', { class: 'hint' }, 'This is not an execute command, so it simply runs once, as and where the command block or player is.'),
        e.old && h('p', {}, `This is the way execute was written before 1.13. For ${e.who}, at ${e.at === '~ ~ ~' ? 'the place where they are' : `${e.at} counted from them`}${e.block ? `, if there is ${e.block}` : ''}, it runs `, h('code', {}, e.command), '.'),
        e.steps.length > 0 && h('div', { class: 'tablebox' }, h('table', {}, h('thead', {}, h('tr', {}, ['Part', 'What it does', 'Runs as', 'Runs at'].map((x) => h('th', {}, x)))), h('tbody', {}, e.steps.map((s, i) => { const before = e.steps[i - 1]; return h('tr', {}, h('td', {}, h('code', {}, s.part)), h('td', {}, s.does), h('td', { class: before?.who === s.who ? 'same' : '' }, s.who), h('td', { class: before?.where === s.where ? 'same' : '' }, s.where)); })))),
        e.hints.map((x) => h('p', { class: 'swarn' }, x)));
    };
    box.value = o.text; show();
    const mine = [...new Set(this.on.script().split('\n').map((l) => l.trim().replace(/^(\[[^\]]*\]\s*)+/, '')).filter((l) => l.startsWith('execute ')))].slice(0, 8);
    return [box, res, mine.length > 0 && h('div', { class: 'mine' }, h('h3', {}, 'From your script'), mine.map((l) => h('button', { class: 'sget', title: l, onclick: () => { box.value = o.text = l; show(); box.scrollIntoView({ block: 'nearest' }); } }, l)))];
  }

  stats(o) {
    const res = h('div', { class: 'tres' }), v = this.v, count = COUNTS[o.kind];
    const show = () => {
      const id = o.id || count?.eg, c = criterion(o.kind, id, v, this.game, this.tables); if (c.missing) return clear(res, h('p', { class: 'warnbar' }, c.missing));
      const name = objectiveName(o.kind, id, v), cmds = [`scoreboard objectives add ${name} ${c.criterion}`], bad = this.game.commands.check(cmds[0], v).problems.find((p) => p.severity === 'error'), unit = o.kind === 'custom' && unitOf(id);
      clear(res, this.result([...cmds, `scoreboard objectives setdisplay sidebar ${name}`], { kind: 'setup', name: `Count ${name.replace(/_/g, ' ')}`, notes: bad ? [bad.message] : [] }), h('p', { class: 'hint' }, PLAIN[o.kind]?.about, { cm: 'Counted in centimetres: 100 is one block.', ticks: 'Counted in ticks: 20 is one second.', tenths: 'Counted in tenths of a health point: 20 is one heart.' }[unit], ' The second line shows it on the right of the screen.'));
    };
    show();
    const kinds = [...Object.entries(COUNTS).map(([k, x]) => [k, x.name]), ...Object.keys(PLAIN).map((k) => [k, k])];
    return h('div', { class: 'two' }, h('div', { class: 'tform' }, field('Count', choose(kinds, o.kind, (k) => { o.kind = k; o.id = ''; this.render(); })), count && field('Which', this.idField(o.kind === 'custom' ? () => choices('custom', v, this.game) : count.reg, o.id, (x) => { o.id = x; show(); }, count.eg))), res);
  }

  gradient(o) {
    const res = h('div', { class: 'tres' }), look = h('p', { class: 'glow' }), stops = h('div', { class: 'stops' }), v = this.v;
    const show = () => {
      const runs = gradient(o.text, o.stops, { per: o.per, ...(o.bold && { bold: true }), ...(o.italic && { italic: true }) });
      clear(look, runs.map((r) => h('span', { style: { color: r.color, fontWeight: r.bold ? 700 : 400, fontStyle: r.italic ? 'italic' : 'normal' } }, r.t)));
      if (!textOf(runs)) return clear(res, h('p', { class: 'hint' }, 'Write something first.'));
      const el = o.as === 'title' ? { title: runs, subtitle: [], fadeIn: 10, stay: 70, fadeOut: 20, who: '@a' } : o.as === 'item' ? { item: 'diamond_sword', count: 1, name: runs, lore: [], who: '@p' } : { text: runs, who: '@a' };
      const r = commandsFor(o.as, el, v, this.game, this.tables); if (r.missing) return clear(res, h('p', { class: 'warnbar' }, r.missing));
      const long = Math.max(...r.commands.map((c) => c.length)); clear(res, this.result(r.commands, { name: 'Gradient', notes: [...r.notes, long > 256 && `${long} letters are too many for chat, which stops at 256. A command block takes it.`].filter(Boolean), more: h('button', { onclick: () => this.on.screen(o.as, el) }, 'Edit on the Screen page') }));
    };
    const paint = () => clear(stops, o.stops.map((c, i) => { const x = h('input', { type: 'color', value: c, 'aria-label': `Colour ${i + 1}`, oninput: () => { o.stops[i] = x.value; show(); } }); return h('span', { class: 'stop' }, x, o.stops.length > 2 && h('button', { class: 'link', 'aria-label': `Remove colour ${i + 1}`, onclick: () => { o.stops.splice(i, 1); paint(); show(); } }, '✕')); }), o.stops.length < 8 && h('button', { onclick: () => { o.stops.push(o.stops[0]); paint(); show(); } }, 'Add a colour'));
    const text = h('input', { type: 'text', value: o.text, maxlength: '120', 'aria-label': 'Text', oninput: () => { o.text = text.value; show(); } }), per = h('input', { type: 'number', min: '1', max: '20', value: String(o.per), class: 'n', oninput: () => { o.per = Math.max(1, Math.min(20, Math.round(Number(per.value)) || 1)); show(); } });
    paint(); show();
    return [look, h('div', { class: 'two' }, h('div', { class: 'tform' }, field('Text', text), h('div', { class: 'tf' }, h('span', {}, 'Colours'), stops), h('div', { class: 'tf' }, h('span', {}, 'Ready made'), h('div', { class: 'presets' }, PRESETS.map(([name, c]) => h('button', { title: name, 'aria-label': name, style: { background: `linear-gradient(90deg in oklab, ${c.join(', ')})` }, onclick: () => { o.stops = [...c]; paint(); show(); } })))), field('Letters per colour', per), h('div', { class: 'tf' }, h('span', {}, 'Style'), h('div', { class: 'pair' }, ['bold', 'italic'].map((k) => { const x = h('input', { type: 'checkbox', checked: o[k], onchange: () => { o[k] = x.checked; show(); } }); return h('label', { class: 'check' }, x, k); }))), field('Use it as', choose([['chat', 'Chat message'], ['title', 'Title'], ['item', 'Item name']], o.as, (x) => { o.as = x; show(); }))), res)];
  }

  numbers(o) {
    const v = this.v, card = (title, inputs, work) => { const res = h('div', { class: 'cardres', 'aria-live': 'polite' }), show = () => clear(res, work()); const el = h('section', { class: 'numcard' }, h('h3', {}, title), h('div', { class: 'pair' }, inputs.map(([k, label, wide]) => { const x = h('input', { type: 'text', value: String(o[k]), class: wide ? '' : 'n', inputmode: wide ? 'text' : 'decimal', oninput: () => { o[k] = x.value; show(); } }); return h('label', {}, h('span', {}, label), x); })), res); show(); return el; };
    const n = (k) => Number(String(o[k]).replace(',', '.')), line = (label, value, code) => h('p', {}, `${label} `, code ? [h('code', {}, value), ' ', copyButton(value)] : h('b', {}, value)), oops = (t) => h('p', { class: 'swarn' }, t), ok = (...k) => k.every((x) => Number.isFinite(n(x)) && String(o[x]).trim());
    return h('div', { class: 'numcards' },
      card('Time and ticks', [['time', 'Time, such as 1m 30s, 2.5s or 40', true]], () => { const t = toTicks(o.time); return t === null ? oops('Write a time such as 5s, 2m or 1h 30m. A number alone means ticks.') : [line('In ticks', t.toLocaleString('en')), line('That is', fromTicks(t)), v.brigadier ? line('In a score', `matches ${t}..`, true) : line('In a score', `score_timer_min=${t}`, true)]; }),
      card('Time of day', [['day', 'Ticks']], () => (ok('day') ? [line('The clock says', clockOf(n('day'))), line('Set it with', `time set ${Math.max(0, Math.round(n('day')))}`, true), h('p', { class: 'hint' }, 'Day 0 starts at 6:00. Noon is 6000, sunset about 12000, midnight 18000.')] : oops('Write a number.'))),
      card('A circle of dots', [['radius', 'Radius'], ['gap', 'Blocks between dots']], () => { if (!ok('radius', 'gap') || n('radius') <= 0 || n('gap') <= 0) return oops('Both have to be more than 0.'); const c = circle(n('radius'), n('gap')); return [line('Dots', `${c.steps}, ${c.gap} apart`), line('Turn each time by', `${c.turn}°`), v.brigadier && line('Turn', `tp @s ~ ~ ~ ~${c.turn} ~`, true), v.brigadier && line('Dot', `particle flame ^ ^ ^${n('radius')} 0 0 0 0 1`, true), h('p', { class: 'hint' }, 'See the lesson ', h('a', { href: '#learn/circle' }, 'Circles and spinning things'), '.')]; }),
      card('Looking at something', [['angle', 'Degrees off centre']], () => (ok('angle') && n('angle') > 0 && n('angle') <= 180 ? [line('Test for', `distance=..${lookRange(n('angle'))}`, true), h('p', { class: 'hint' }, 'For the command in the lesson ', h('a', { href: '#learn/looking' }, 'Looking at something'), ', which takes a step of one block.')] : oops('Between 0 and 180.'))),
      card('Chunks and the Nether', [['x', 'x'], ['z', 'z']], () => { if (!ok('x', 'z')) return oops('Write two numbers.'); const p = place(n('x'), n('z')); return [line('Chunk', `${p.chunk.join(', ')}, and in it ${p.inChunk.join(', ')}`), line('It spans', `${p.from.join(', ')} to ${p.to.join(', ')}`), line('Saved in', p.region), line('From the Overworld, in the Nether at', p.nether.join(', ')), line('From the Nether, in the Overworld at', p.overworld.join(', ')), v.brigadier && v.id !== '1.13' && line('Keep it loaded', `forceload add ${Math.floor(n('x'))} ${Math.floor(n('z'))}`, true)]; }));
  }

  pack(o) {
    const v = this.v; if (!packable(v)) return h('p', { class: 'warnbar' }, `Data packs need 1.13 or newer. ${v.id} does not know them. `, h('button', { class: 'link', onclick: () => this.on.version('1.13') }, 'Switch to 1.13'));
    const res = h('div', { class: 'tres' }), show = () => {
      const files = starter(v, o.name, o.parts), ns = slug(o.name), uses = o.parts.map((k) => (v.since(PARTS[k].since) ? [PARTS[k].name, PARTS[k].use?.(ns, v)] : [])).filter(([, c]) => c);
      clear(res, Object.entries(files).map(([n, body], i) => h('details', { class: 'file', open: i > 0 && i < 4 }, h('summary', {}, n), n.endsWith('.mcfunction') ? commands(body, this.game, v) : h('pre', { class: 'scode learncode' }, body))),
        h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => download(`${ns}-${v.id}.zip`, packBytes(files), 'application/zip') }, `Download for ${v.id}`)), h('p', { class: 'hint' }, 'Put the file into the datapacks folder of the world and type /reload. There is no need to unpack it.'),
        uses.length > 0 && [h('h3', {}, 'Try it in the game'), uses.map(([name, c]) => h('p', { class: 'use' }, `${name}: `, h('code', {}, `/${c}`), ' ', copyButton(`/${c}`)))]);
    };
    const name = h('input', { type: 'text', value: o.name, maxlength: '40', oninput: () => { o.name = name.value; show(); } }); show();
    const rest = OTHERS.filter(([, , since]) => v.since(since));
    return h('div', { class: 'two' }, h('div', { class: 'tform' }, field('Name', name), h('div', { class: 'parts' }, Object.entries(PARTS).map(([k, p]) => { const has = v.since(p.since), x = h('input', { type: 'checkbox', checked: has && o.parts.includes(k), disabled: !has, onchange: () => { o.parts = Object.keys(PARTS).filter((y) => (y === k ? x.checked : o.parts.includes(y))); show(); } }); return h('label', { class: 'part' }, x, h('span', {}, h('b', {}, p.name), h('small', {}, has ? p.about : `Needs ${p.since} or newer.`))); })),
      h('p', { class: 'hint' }, `To turn a whole build into a pack, write it as a script and choose the data pack in the export.`),
      rest.length > 0 && h('details', { class: 'others' }, h('summary', {}, 'Other folders in a data pack'), h('dl', { class: 'kv' }, rest.map(([old, now, , about]) => [h('dt', {}, h('code', {}, v.singularFolders ? now : old)), h('dd', {}, about)])), h('p', { class: 'hint' }, 'The forms for these are at ', out('misode’s generators', 'https://misode.github.io/'), '.'))), res);
  }

  nbt() { return this.files.el; }
  links() { return h('div', { class: 'elsewhere' }, LINKS.map((g) => h('section', {}, h('h3', {}, g.name), h('ul', {}, g.links.map(([name, url, about]) => h('li', {}, out(name, url), h('span', {}, about))))))); }
}

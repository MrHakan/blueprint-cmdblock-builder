// Things players see on their screen, kept in one form and written the way each version wants them.
//
// Text is a list of runs: { t: 'Hello', color: 'gold' or '#ff8800', bold, italic, underlined, strikethrough,
// obfuscated, click: {action, value}, hover: 'text' }. Lines are separated by a newline inside t.
import { stringify, Reader, parseValue, plain as plainOf } from './snbt.js';
import { blockSpec } from './layout.js';
import { helpers } from './graph.js';
import { split } from './convert.js';

export const COLOURS = { black: '#000000', dark_blue: '#0000aa', dark_green: '#00aa00', dark_aqua: '#00aaaa', dark_red: '#aa0000', dark_purple: '#aa00aa', gold: '#ffaa00', gray: '#aaaaaa', dark_gray: '#555555', blue: '#5555ff', green: '#55ff55', aqua: '#55ffff', red: '#ff5555', light_purple: '#ff55ff', yellow: '#ffff55', white: '#ffffff' };
export const STYLES = ['bold', 'italic', 'underlined', 'strikethrough', 'obfuscated'];
export const BAR_COLOURS = ['pink', 'blue', 'red', 'green', 'yellow', 'purple', 'white'], BAR_STYLES = ['progress', 'notched_6', 'notched_10', 'notched_12', 'notched_20'];
const T = (t, o = {}) => ({ t, ...o });

/** What each thing starts out as, where it runs when it is added, and the texts one can type into. */
export const KINDS = {
  title: { name: 'Title', since: '1.8', runs: 'manual', texts: { title: 'Title', subtitle: 'Subtitle' }, make: () => ({ title: [T('WELCOME', { color: 'gold', bold: true })], subtitle: [T('to my world', { color: 'yellow' })], fadeIn: 10, stay: 70, fadeOut: 20, who: '@a' }) },
  actionbar: { name: 'Action bar', since: '1.11', runs: 'controller', texts: { text: 'Text above the hotbar' }, make: () => ({ text: [T('Press the button to '), T('start', { color: 'green', bold: true })], who: '@a' }) },
  bossbar: { name: 'Boss bar', since: '1.13', runs: 'setup', texts: { text: 'Name' }, make: () => ({ id: 'boss', text: [T('The final battle', { color: 'light_purple' })], color: 'purple', style: 'notched_10', value: 70, max: 100, who: '@a' }) },
  sidebar: { name: 'Scoreboard', since: '1.5', runs: 'setup', texts: { title: 'Heading', rows: 'Rows, one per line' }, make: () => ({ id: 'board', title: [T('MY SERVER', { color: 'yellow', bold: true })], rows: [T('Rank: '), T('Hero', { color: 'gold' }), T('\nCoins: '), T('1250', { color: 'yellow' }), T('\n\n'), T('play.example.com', { color: 'aqua' })], numbers: false }) },
  chat: { name: 'Chat message', since: '1.7.2', runs: 'manual', texts: { text: 'Message' }, make: () => ({ text: [T('[Quest] ', { color: 'gold' }), T('Find the lost key. '), T('[Accept]', { color: 'green', bold: true, click: { action: 'run_command', value: '/say accepted' }, hover: 'Click to accept' })], who: '@a' }) },
  sign: { name: 'Sign', since: '1.7.2', runs: 'setup', texts: { text: 'Four lines' }, make: () => ({ wood: 'oak', text: [T('\nWelcome', { color: 'dark_blue', bold: true }), T('\nthis way →')], color: 'black', glow: false, waxed: false, at: '~ ~1 ~' }) },
  item: { name: 'Item', since: '1.4.2', runs: 'manual', texts: { name: 'Name', lore: 'Description, one line each' }, make: () => ({ item: 'diamond_sword', count: 1, name: [T('Dragonslayer', { color: 'light_purple', bold: true })], lore: [T('Forged in fire', { color: 'gray' })], ench: 'sharpness 5\nunbreaking 3', unbreakable: false, who: '@p' }) },
  book: { name: 'Book', since: '1.7.2', runs: 'manual', texts: { text: 'Page' }, make: () => ({ title: 'My story', author: 'Me', pages: [[T('Chapter 1', { bold: true, color: 'dark_red' }), T('\n\nOnce upon a time…')]], who: '@p' }) },
};

// ------------------------------------------------------------------------------------------------ text
const key = (r) => JSON.stringify([r.color, ...STYLES.map((s) => !!r[s]), r.click, r.hover]);
/** Joins neighbours that look the same, and drops empty ones. */
export function tidy(runs) { const out = []; for (const r of runs || []) { if (!r.t) continue; const l = out.at(-1); if (l && key(l) === key(r)) l.t += r.t; else out.push({ ...r }); } return out; }
export const textOf = (runs) => (runs || []).map((r) => r.t).join('');
/** Cuts at every newline. */
export function lines(runs) { const out = [[]]; for (const r of runs || []) r.t.split('\n').forEach((t, i) => { if (i) out.push([]); if (t) out.at(-1).push({ ...r, t }); }); return out; }
const rgb = (c) => { const h = (COLOURS[c] || c || '#ffffff').slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
export function nearest(c) { if (COLOURS[c]) return c; const a = rgb(c); return Object.keys(COLOURS).map((n) => { const b = rgb(n); return [n, 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2]; }).sort((x, y) => x[1] - y[1])[0][0]; }

/** One run as a text component, with only what differs from its surroundings. */
function part(r, v) {
  const o = { text: r.t }; if (r.color) o.color = r.color; for (const s of STYLES) if (r[s]) o[s] = true;
  const snbt = v.text === 'snbt';
  if (r.click?.value) { let { action, value } = r.click; if (action === 'run_command' && !value.startsWith('/')) value = `/${value}`; if (snbt) o.click_event = { action, [{ open_url: 'url', copy_to_clipboard: 'value' }[action] || 'command']: value }; else o.clickEvent = { action, value }; }
  if (r.hover) { if (snbt) o.hover_event = { action: 'show_text', value: r.hover }; else o.hoverEvent = { action: 'show_text', value: v.since('1.16') ? { text: r.hover } : r.hover }; }
  return o;
}
/** Runs → component. `root` is what the game would otherwise add by itself, such as italics on item names. */
export function component(runs, v, root = {}) {
  const list = tidy(runs).map((r) => part(r, v)), has = Object.keys(root).length;
  if (!list.length) return has ? { text: '' } : '';
  if (list.length === 1) { const o = { ...root, ...list[0] }; return Object.keys(o).length === 1 && v.text === 'snbt' ? o.text : { text: o.text, ...o }; }
  return { text: '', ...root, extra: list };
}
const write = (runs, v, root) => { const c = component(runs, v, root); return stringify(v.text === 'json' && typeof c === 'string' ? { text: c } : c, v.text, v); };

/** A component someone wrote → runs. Things that are not plain text, such as scores, come back as null. */
export function readText(src) {
  let node = null; for (const mode of ['json', 'extended']) { try { const r = new Reader(src), n = parseValue(r, mode, { single: true }); r.ws(); if (r.done) { node = plainOf(n); break; } } catch { /* try the next one */ } }
  if (node === null || node === undefined) return null; const out = []; let ok = true;
  const walk = (n, up) => {
    if (typeof n === 'string' || typeof n === 'number' || typeof n === 'boolean') { out.push({ ...up, t: String(n) }); return; }
    if (Array.isArray(n)) { const [a, ...rest] = n, st = typeof a === 'object' ? style(a, up) : up; walk(a, up); rest.forEach((x) => walk(x, st)); return; }
    if (!n || n.text === undefined) { ok = false; return; }
    const st = style(n, up); if (n.text !== '') out.push({ ...st, t: String(n.text) }); (n.extra || []).forEach((x) => walk(x, st));
  };
  const style = (n, up) => {
    const o = { ...up }; if (n.color) o.color = n.color; for (const s of STYLES) if (n[s] !== undefined) { if (n[s] === true || n[s] === 'true' || n[s] === 1) o[s] = true; else delete o[s]; }
    const c = n.click_event || n.clickEvent, h = n.hover_event || n.hoverEvent; if (c) o.click = { action: c.action, value: String(c.value ?? c.command ?? c.url ?? '') }; if (h?.action === 'show_text') { const x = h.value ?? h.contents; o.hover = typeof x === 'string' ? x : x?.text ?? ''; } return o;
  };
  walk(node, {}); return ok ? tidy(out) : null;
}

// ------------------------------------------------------------------------------------------------ what a version can show
const id16 = (s, d) => (String(s || '').replace(/[^\w.+-]/g, '_').slice(0, 13) || d);
/**
 * The same thing, reduced to what version `v` can do. The preview and the commands both use this,
 * so what you see is what you get.
 * @returns {{ el, notes: string[], missing?: string }}
 */
export function fit(kind, el, v) {
  const K = KINDS[kind], notes = [], note = (t) => { if (!notes.includes(t)) notes.push(t); };
  if (!v.since(K.since)) return { el, notes, missing: `${K.name === 'Item' ? 'Items' : K.name} needs ${K.since} or newer.` };
  const fix = (runs) => tidy((runs || []).map((r) => {
    const o = { ...r }; if (/^#/.test(o.color || '') && !v.since('1.16')) { o.color = nearest(o.color); note('Before 1.16 there are only the 16 named colours, so the closest one is used.'); }
    if (o.click?.action === 'copy_to_clipboard' && !v.since('1.15')) { delete o.click; note('Copying to the clipboard needs 1.15 or newer.'); } return o;
  }));
  // an empty row before 1.20.3: something small and dark, because no old font has a letter without ink
  const dot = (seen) => { note('Before 1.20.3 an empty row shows a faint dot.'); const d = [...'.,\'`·:;~-^'].find((c) => !seen.has(c)) || '.'; seen.add(d); return [T(d, { color: 'black' })]; };
  const bare = (runs) => runs.map((r) => ({ t: r.t })), e = structuredClone(el); for (const k of Object.keys(K.texts)) if (Array.isArray(e[k])) e[k] = fix(e[k]);
  switch (kind) {
    case 'sidebar': {
      e.id = id16(e.id, 'board'); let rows = lines(e.rows); while (rows.length > 1 && !rows.at(-1).length) rows.pop(); if (rows.length > 15) { rows = rows.slice(0, 15); note('The sidebar shows 15 rows at most.'); }
      if (!v.since('1.20.3')) { if (!e.numbers) note('The red numbers can only be hidden since 1.20.3.'); e.numbers = true; }
      if (!v.brigadier) {
        const max = v.since('1.8') ? 40 : 16, seen = new Set(); if (e.title.some((r) => r.color || STYLES.some((s) => r[s]))) note('Before 1.13 the heading has no colours.');
        const head = textOf(e.title); if (head.length > 32) note('Before 1.13 the heading can have 32 characters.'); e.title = [T(head.slice(0, 32))];
        rows = rows.map((r) => {
          const col = r.find((x) => x.color && x.t.trim())?.color; if (r.some((x) => (x.color || '') !== (r[0].color || '') || STYLES.some((s) => x[s]))) note('Before 1.13 each row has one colour and no bold or italic.');
          let t = textOf(r).trimEnd(); if (!t) return dot(seen); if (/ /.test(t)) note('Before 1.13 a row cannot have spaces in it, so they become _.'); t = t.replace(/ /g, '_'); if (t.length > max) { t = t.slice(0, max); note(`In ${v.id} a row can have ${max} characters.`); }
          for (let k = 2; seen.has(t); k++) t = `${t.slice(0, max - 1 - String(k).length).replace(/_\d*$/, '')}_${k}`; seen.add(t); return [T(t, col ? { color: col } : {})];
        });
      } else if (!v.since('1.20.3')) {
        // Every row needs a name the game can print. One of its own words does that job, and the rest stands around it.
        const seen = new Set(); e.names = [];
        rows = rows.map((r) => {
          if (!textOf(r).trim()) { const d = dot(seen); e.names.push([[], d[0], []]); return d; }
          let best = null; r.forEach((x, i) => { const lossy = STYLES.some((k) => x[k]) || /^#/.test(x.color || '') ? 1 : 0; for (const m of x.t.matchAll(/[^ \t]+/g)) for (let from = 0; from < Math.min(m[0].length, 12); from++) for (const to of new Set([Math.min(m[0].length, from + 40), from + 1])) { const w = m[0].slice(from, to), cost = lossy * 100 + from * 3 + (m[0].length - to) * 3; if (/^[@#*]/.test(w) || seen.has(w) || (best && best.cost <= cost)) continue; best = { cost, lossy, i, w, at: m.index + from }; } });
          if (!best) { const d = dot(seen); note('One row is too much like another one, so it is left out.'); e.names.push([[], d[0], []]); return d; }
          if (best.lossy) note('Before 1.20.3 one word in each row can only have a named colour.'); seen.add(best.w); const x = r[best.i], { t, ...look } = x, word = T(best.w, x.color ? { color: nearest(x.color) } : {}), pre = tidy([...r.slice(0, best.i), { ...look, t: t.slice(0, best.at) }]), post = tidy([{ ...look, t: t.slice(best.at + best.w.length) }, ...r.slice(best.i + 1)]);
          e.names.push([pre, word, post]); return [...pre, word, ...post];
        });
      }
      e.rows = rows; break;
    }
    case 'bossbar': e.id = String(e.id || 'boss').toLowerCase().replace(/[^a-z0-9_.:/-]/g, '_'); if (!e.id.includes(':')) e.id = `blueprint:${e.id}`; e.max = Math.max(1, Math.round(e.max) || 100); e.value = Math.max(0, Math.min(e.max, Math.round(e.value) || 0)); break;
    case 'sign': { let four = lines(e.text).slice(0, 4); if (lines(e.text).length > 4) note('A sign has four lines.'); while (four.length < 4) four.push([]); if (!v.since('1.8')) { four = four.map(bare); note('Before 1.8 signs have no colours.'); } e.lines = four; if (!v.since('1.14') && e.color !== 'black') { e.color = 'black'; note('Signs can be dyed since 1.14. Colour the letters instead.'); } if (!v.since('1.17') && e.glow) { e.glow = false; note('Glowing signs need 1.17 or newer.'); } if (!v.since('1.20') && e.waxed) { e.waxed = false; note('Waxed signs need 1.20 or newer.'); } break; }
    case 'item': { e.lore = lines(e.lore); if (e.lore.length === 1 && !e.lore[0].length) e.lore = []; if (v.items === 'numeric') { if (textOf(e.name) || e.lore.length || String(e.ench || '').trim() || e.unbreakable) note('Before 1.7.2 a command can only give plain items: no name, no description and no enchantments.'); e.name = []; e.lore = []; e.ench = ''; e.unbreakable = false; } if (!v.brigadier && [e.name, ...e.lore].some((r) => r.some((x) => x.color || STYLES.some((s) => x[s])))) { e.name = bare(e.name); note('Before 1.13 item names have no colours in a command.'); } if (!v.since('1.14')) e.lore = e.lore.map(bare); e.ench = parseEnch(e.ench); break; }
    case 'book': e.pages = (e.pages || [[]]).map(fix); if (!v.since('1.8')) { e.pages = e.pages.map((p) => [T(textOf(p).replace(/\s*\n+\s*/g, ' '))]); note('Before 1.8 book pages have no colours, and a command cannot start a new line.'); } if (String(e.title).length > 32) { e.title = String(e.title).slice(0, 32); note('A book title can have 32 characters.'); } break;
  }
  return { el: e, notes };
}
const parseEnch = (s) => String(s || '').split(/[\n,]+/).map((x) => x.trim().replace(/^minecraft:/, '').match(/^([\w:]+)[\s:=]*(\d+)?$/)).filter(Boolean).map((m) => [m[1], Math.max(1, Math.min(255, Number(m[2]) || 1))]);

// ------------------------------------------------------------------------------------------------ commands
/** @returns {{ commands: string[], notes: string[], missing?: string }} */
export function commandsFor(kind, source, v, game, tables) {
  const { el: e, notes, missing } = fit(kind, source, v); if (missing) return { commands: [], notes, missing };
  const out = [], who = e.who || '@a', t = (runs, root) => write(runs, v, root), h = helpers(v, game, tables);
  switch (kind) {
    case 'title': out.push(`title ${who} times ${n(e.fadeIn)} ${n(e.stay)} ${n(e.fadeOut)}`); if (textOf(e.subtitle)) out.push(`title ${who} subtitle ${t(e.subtitle)}`); out.push(`title ${who} title ${t(e.title)}`); break;
    case 'actionbar': out.push(`title ${who} actionbar ${t(e.text)}`); break;
    case 'chat': if (v.since('1.8')) out.push(`tellraw ${who} ${t(e.text)}`); else for (const l of lines(e.text)) out.push(`tellraw ${who} ${t(l)}`); break;
    case 'bossbar': out.push(`bossbar add ${e.id} ${t(e.text)}`, `bossbar set ${e.id} color ${e.color}`, `bossbar set ${e.id} style ${e.style}`, `bossbar set ${e.id} max ${e.max}`, `bossbar set ${e.id} value ${e.value}`, `bossbar set ${e.id} players ${who}`); break;
    case 'sidebar': {
      const N = e.rows.length, o = e.id; out.push(v.brigadier ? `scoreboard objectives add ${o} dummy ${t(e.title)}` : `scoreboard objectives add ${o} dummy ${textOf(e.title)}`.trimEnd());
      if (!e.numbers) out.push(`scoreboard objectives modify ${o} numberformat blank`); out.push(`scoreboard objectives setdisplay sidebar ${o}`);
      e.rows.forEach((r, i) => {
        const score = N - i;
        if (v.since('1.20.3')) out.push(`scoreboard players set line${i + 1} ${o} ${score}`, `scoreboard players display name line${i + 1} ${o} ${t(r)}`);
        else if (v.brigadier) { const [pre, word, post] = e.names[i], team = `${o}_${i + 1}`; out.push(`team add ${team}`); if (word.color) out.push(`team modify ${team} color ${word.color}`); if (pre.length) out.push(`team modify ${team} prefix ${t(pre)}`); if (post.length) out.push(`team modify ${team} suffix ${t(post)}`); out.push(`team join ${team} ${word.t}`, `scoreboard players set ${word.t} ${o} ${score}`); }
        // Older still, the row is the name itself.
        else { const row = textOf(r), team = `${o}_${i + 1}`; if (r[0].color) out.push(`scoreboard teams add ${team}`, `scoreboard teams option ${team} color ${r[0].color}`, `scoreboard teams join ${team} ${row}`); out.push(`scoreboard players set ${row} ${o} ${score}`); if (/^[@#*]/.test(row)) notes.push(`In ${v.id} a row cannot start with ${row[0]}.`); }
      });
      break;
    }
    case 'sign': {
      const wood = v.signWood && game.reg.has('block', `${e.wood}_sign`, v.index) !== false ? e.wood : 'oak'; if (wood !== e.wood) notes.push(`${v.id} has no ${e.wood.replace(/_/g, ' ')} signs, so this one is oak.`);
      const b = blockSpec({ id: 'sign', wood, wall: false, facing: 'south', text: e.lines.map((l) => (l.length ? (v.since('1.8') ? stringify(asObject(component(l, v)), 'json', v) : textOf(l)) : '')) }, v); let nbt = b.nbt;
      if (v.signs === 'front_text') { const more = [e.color !== 'black' && `color:${e.color}`, e.glow && 'has_glowing_text:1b'].filter(Boolean); if (more.length) nbt = nbt.replace('{front_text:{', `{front_text:{${more.join(',')},`); if (e.waxed) nbt = nbt.replace(/\}$/, ',is_waxed:1b}'); } else { const more = [e.color !== 'black' && `Color:"${e.color}"`, e.glow && 'GlowingText:1b'].filter(Boolean); if (more.length) nbt = nbt === '{}' ? `{${more.join(',')}}` : nbt.replace('{', `{${more.join(',')},`); }
      out.push(v.states ? `setblock ${e.at} ${b.id}${nbt}` : `setblock ${e.at} ${b.id} ${b.meta} replace ${nbt}`); break;
    }
    case 'item': {
      const flat = (r) => ({ rich: component(r, v, { italic: false }), plain: textOf(r) });
      out.push(`give ${who} ${h.item({ id: `minecraft:${e.item.replace(/^minecraft:/, '')}`, name: textOf(e.name) ? flat(e.name) : null, lore: e.lore.map(flat), enchantments: e.ench, unbreakable: e.unbreakable }, n(e.count) || 1)}`); break;
    }
    case 'book': {
      const page = (p) => { const c = asObject(component(p, v)); return v.text === 'snbt' ? stringify(component(p, v), 'snbt', v) : v.since('1.8') ? stringify(stringify(c, 'json', v), 'snbt', v) : stringify(textOf(p), 'snbt', v); };
      const body = `title:${stringify(String(e.title || 'Book'), 'snbt', v)},author:${stringify(String(e.author || '?'), 'snbt', v)},pages:[${e.pages.map(page).join(',')}]`;
      out.push(v.items === 'components' ? `give ${who} written_book[written_book_content={${body}}]` : v.brigadier ? `give ${who} written_book{${body}}` : `give ${who} written_book 1 0 {${body}}`); break;
    }
  }
  return { commands: out, notes };
}
const asObject = (c) => (typeof c === 'string' ? { text: c } : c), n = (x) => Math.max(0, Math.round(Number(x)) || 0);

/** Recognise a command from a script, so it can be edited on the screen: {kind, el} or null. */
export function fromCommand(line) {
  const w = split(line.trim().replace(/^\//, '')); let m;
  const rest = (k) => w.slice(k).join(' ');
  if (w[0] === 'title' && (m = { title: 'title', subtitle: 'subtitle', actionbar: 'actionbar' }[w[2]])) { const r = readText(rest(3)); if (!r) return null; return m === 'actionbar' ? { kind: 'actionbar', el: { ...KINDS.actionbar.make(), text: r, who: w[1] } } : { kind: 'title', el: { ...KINDS.title.make(), title: [], subtitle: [], [m]: r, who: w[1] }, part: m }; }
  if (w[0] === 'title' && w[2] === 'times') return { kind: 'title', el: { fadeIn: Number(w[3]), stay: Number(w[4]), fadeOut: Number(w[5]), who: w[1] }, part: 'times' };
  if (w[0] === 'tellraw') { const r = readText(rest(2)); return r && { kind: 'chat', el: { ...KINDS.chat.make(), text: r, who: w[1] } }; }
  return null;
}
/** Everything in a script that can be edited on the screen. Title lines that follow each other belong together. */
export function findIn(script) {
  const out = []; let last = null;
  script.split('\n').forEach((line, i) => {
    const m = line.match(/^((?:\[[^\]]*\])*\s*)(.*)$/), hit = /^\/?(title|tellraw) /.test(m[2]) ? fromCommand(m[2]) : null;
    if (!hit) { if (line.trim()) last = null; return; }
    if (hit.kind === 'title' && last?.kind === 'title' && last.el.who === hit.el.who && !last.parts.includes(hit.part)) { if (hit.part === 'times') Object.assign(last.el, hit.el); else last.el[hit.part] = hit.el[hit.part]; last.parts.push(hit.part); last.lines.push(line); return; }
    last = { kind: hit.kind, el: hit.part === 'times' ? { ...KINDS.title.make(), title: [], subtitle: [], ...hit.el } : hit.el, parts: [hit.part], at: i, lines: [line] }; out.push(last);
  });
  return out.filter((x) => x.kind !== 'title' || textOf(x.el.title) || textOf(x.el.subtitle));
}

// ------------------------------------------------------------------------------------------------ in and out of a script
const HEAD = { setup: '# Setup', controller: '# Controller', manual: '# Manual', chat: '# In chat' }, IS_HEAD = /^#\s?(in chat|setup|controller|command blocks?|manual)\b/i;
/** Where these lines stand in the script, one after the other. -1 when someone changed or removed them. */
export function findLines(script, wanted) { const all = script.split('\n'); for (let i = 0; i + wanted.length <= all.length; i++) if (wanted.every((l, k) => all[i + k] === l)) return i; return -1; }
/**
 * Adds commands to a script. A button gets a section of its own; the rest joins a section that already runs that way.
 * @returns {{ script: string, lines: string[], at: number }} the lines as they now stand in the script
 */
export function insertInto(script, runs, commands, name = '') {
  const all = script.replace(/\s+$/, '').split('\n'); if (all.length === 1 && !all[0]) all.length = 0;
  if (runs !== 'manual') {
    const want = { setup: /^#\s?setup\b/i, controller: /^#\s?(controller|command blocks?)\b/i, chat: /^#\s?in chat\b/i }[runs], heads = all.map((l, i) => [l, i]).filter(([l]) => IS_HEAD.test(l)), hit = heads.findLast(([l]) => want.test(l));
    if (hit) { let end = heads.find(([, i]) => i > hit[1])?.[1] ?? all.length; while (end > hit[1] + 1 && !all[end - 1].trim()) end--; all.splice(end, 0, ...commands); return { script: `${all.join('\n')}\n`, lines: commands, at: end }; }
  }
  const made = runs === 'manual' ? commands.map((c, i) => (i ? c : `[button] ${c}`)) : commands, head = `${HEAD[runs]}${name && runs !== 'chat' ? ` ${name}` : ''}`;
  if (runs === 'chat') { const rest = all.length ? ['', ...all] : []; return { script: `${[head, ...made, ...rest].join('\n')}\n`, lines: made, at: 1 }; }
  const at = all.length + (all.length ? 2 : 1); return { script: `${[...all, ...(all.length ? [''] : []), head, ...made].join('\n')}\n`, lines: made, at };
}
/** Swaps lines that were added earlier for new ones. What stood in front of the first command, such as [button], stays. */
export function replaceIn(script, old, commands) {
  const at = findLines(script, old); if (at < 0) return null; const front = old[0].match(/^((?:\[[^\]]*\])*\s*)/)[1], made = commands.map((c, i) => (i ? c : front + c)), all = script.split('\n'); all.splice(at, old.length, ...made); return { script: all.join('\n'), lines: made, at };
}

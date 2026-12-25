// The text format: section headings, one command per line, [modifiers] in front.
//
//   # Controller
//   [button] say hi
//
// parseScript() turns it into sections of placed things; checkScript() adds colours and problems for
// one version. Nothing here knows about coordinates; that is layout.js.

export const KINDS = {
  chat: { name: 'In chat', does: 'Runs once, without a command block' },
  setup: { name: 'Setup', does: 'Runs once, as soon as it is placed' },
  controller: { name: 'Controller', does: 'Runs every tick' },
  manual: { name: 'Manual', does: 'Runs when you power it' },
  event: { name: 'Event', does: 'Waits until another section switches it on' },
};
const HEADING = /^#\s?(in chat|setup|controller|command blocks?|manual|event)\b\s*[:\-–]?\s*(.*)$/i;
const KIND_OF = (h) => (/^command/i.test(h) ? 'controller' : /^in chat/i.test(h) ? 'chat' : h.toLowerCase());
export const readHeading = (line) => { const m = line.trim().match(HEADING); return m ? { kind: KIND_OF(m[1]), title: m[2] } : null; };
export const headingKind = (line) => readHeading(line)?.kind ?? null;

const FIRST = { setup: { type: 'I', auto: true }, controller: { type: 'R', auto: true }, manual: { type: 'I', auto: false }, event: { type: 'R', auto: false } };

/** `data merge block {turn} {auto:1b}`: a section's name in braces stands for the place of its first block, seen
 *  from the block that runs the command. layout.js fills in the numbers. */
const REF = /((?:^|\s)(?:block|blockdata|blocks|setblock|positioned)\s)\{([A-Za-z_][^{}:"'=,]*)\}/g;
export const replaceRefs = (command, fn) => (command.includes(' {') ? command.replace(REF, (m, lead, name) => { const to = fn(name.trim()); return to === null || to === undefined ? m : lead + to; }) : command);
export const refsIn = (command) => (command.includes(' {') ? [...command.matchAll(REF)].map((m) => ({ name: m[2].trim(), start: m.index + m[1].length, end: m.index + m[0].length })) : []);
/** The names of the sections a command switches on. */
export const callsIn = (command) => (/\bauto:\s*(1|true)/.test(command) ? refsIn(command).map((r) => r.name) : []);
/** Does this section say itself when to stop? If not, layout.js puts a block in front that does. */
export const stopsItself = (s) => s.items.some((i) => /\bauto:\s*(0|false)/.test(i.command) && (/\bblock(?:data)? ~ ~ ~ /.test(i.command) || refsIn(i.command).some((r) => r.name === s.title)));

export function parseScript(text) {
  const sections = [], problems = [], lines = [];
  let section = null, blanks = 0;
  const open = (kind, line, title) => { section = { kind, line, title, gap: 0, items: [], signs: [] }; sections.push(section); return section; };

  text.replace(/\r/g, '').split('\n').forEach((raw, line) => {
    // not trim(): a command may end in a blank letter that is part of a name
    const lead = raw.match(/^[ \t\r]*/)[0].length, src = raw.slice(lead).replace(/[ \t\r]+$/, '');
    const info = { line, raw, role: 'blank', tokens: [] };
    lines.push(info);
    if (!src) { blanks++; return; }

    const h = src.match(HEADING);
    if (h) {
      const gap = blanks; blanks = 0;
      const had = sections.some((s) => s.kind !== 'chat' && s.items.length);
      open(KIND_OF(h[1]), line, h[2]).gap = had ? gap : 0;
      info.role = 'heading'; info.kind = section.kind;
      return;
    }
    if (src.startsWith('#')) { info.role = 'comment'; return; }
    blanks = 0;
    if (!section) open('chat', -1, '');

    // [modifiers] sit at the very start, glued together
    const item = { line, type: null, conditional: false, auto: null };
    let at = 0;
    while (src[at] === '[') {
      const end = src.indexOf(']', at);
      if (end < 0) { problems.push({ line, start: lead + at, end: lead + src.length, severity: 'error', message: 'Missing ] after the modifier' }); break; }
      const name = src.slice(at + 1, end).trim();
      const span = { line, start: lead + at, end: lead + end + 1, severity: 'error' };
      const low = name.toLowerCase();
      info.tokens.push(['modifier', lead + at, lead + end + 1]);
      if (/^[rci][uc][an]$/.test(low)) { item.type = low[0].toUpperCase(); item.conditional = low[1] === 'c'; item.auto = low[2] === 'a'; item.explicit = span; }
      else if (/(^|_)button$/.test(low) || low === 'lever') item.trigger = { id: low, span };
      else if (/(^|_)sign$/.test(low)) item.sign = { id: low, span };
      else if (/(^|_)wool$/.test(low)) item.wool = { id: low, span };
      else problems.push({ ...span, message: `[${name}] is not a modifier. Use [RUA]-style block settings, a [button], [lever], [sign] or [wool]` });
      at = end + 1;
    }
    item.mods = src.slice(0, at);
    while (src[at] === ' ') at++;
    let body = src.slice(at);
    item.written = body;
    let col = lead + at;

    if (item.sign) {
      info.role = 'sign'; info.kind = section.kind;
      const sign = { ...item.sign, line, text: body.split('|').map((s) => s.trim()), before: section.items.length };
      info.tokens.push(['text', col, col + body.length]);
      if (sign.text.length > 4) problems.push({ line, start: col, end: col + body.length, severity: 'error', message: 'A sign has four lines' });
      if (section.kind === 'chat') problems.push({ ...item.sign.span, message: 'A sign needs a command block to hang on. Put it under # Manual, # Controller or # Setup' });
      else section.signs.push(sign);
      return;
    }
    if (body.startsWith('/')) { body = body.slice(1); col++; }
    if (!body) { problems.push({ line, start: 0, end: raw.length, severity: 'error', message: 'Missing a command after the modifier' }); return; }
    info.role = 'command'; info.kind = section.kind;

    if (section.kind === 'chat') {
      const bad = item.explicit || item.trigger?.span || item.wool?.span;
      if (bad) problems.push({ ...bad, message: 'Block settings do nothing under # In chat. These commands run without a command block' });
    }
    const first = !section.items.length;
    const base = first ? FIRST[section.kind] || { type: 'C', auto: true } : { type: 'C', auto: true };
    item.type ??= base.type;
    item.auto ??= base.auto;
    if (item.trigger || item.wool) item.auto = false;
    item.source = body; item.col = col;
    item.command = nearestPlayer(body);
    info.item = item;
    if (item.wool && !first) problems.push({ ...item.wool.span, message: '[wool] goes on the first command of a section' });
    section.items.push(item);
  });
  return { sections: sections.filter((s) => s.items.length || s.signs.length), problems, lines, all: sections };
}

/** Command blocks and the build's minecarts are not players, so a leading @s means "whoever is nearest". */
export function nearestPlayer(command) {
  const first = command.search(/@[a-z]/);
  if (first < 0 || command[first + 1] !== 's' || /^execute\b/.test(command)) return command;
  return `${command.slice(0, first)}@p${command.slice(first + 2)}`;
}

/** Names the script defines itself, so they can be offered back as completions. */
export function namesIn(text) {
  return {
    objectives: [...new Set([...text.matchAll(/scoreboard objectives add ([\w\-+.]+)/g)].map((m) => m[1]))],
    holders: [...new Set([...text.matchAll(/(?:^|\s)([#$][\w\-+.]+)(?=\s)/g)].map((m) => m[1]).filter((n) => !/^#(minecraft|setup|manual|controller|event)$/i.test(n)))],
  };
}

const LEVEL = { error: 0, warning: 1 };
/** Does this problem mean the build does not do its job in that version? Some of those the game itself
 *  lets pass, such as a colour it does not know yet, so they are only warnings while you write. */
export const breaks = (p) => p.severity === 'error' || p.code === 'version' || p.code === 'text';
/** A command as it is checked: a section's name reads like the position it stands for, and is as long. */
export const asChecked = (src) => replaceRefs(src, (n) => `~${'0'.repeat(Math.max(0, n.length - 3))} ~ ~`);
/** Problems and colours for every line, in one version. */
export function checkScript(doc, game, v, { colours = true, names } = {}) {
  const problems = doc.problems.map((p) => ({ ...p }));
  const put = (line, start, end, message, extra = {}) => problems.push({ line, start, end, message, severity: 'error', ...extra });
  const titles = new Set(doc.sections.map((s) => s.title).filter(Boolean));
  for (const info of doc.lines) {
    if (!info.item) continue;
    const src = info.item.source, refs = refsIn(src), res = game.commands.check(refs.length ? asChecked(src) : src, v, names);
    for (const r of refs) {
      const at = [info.line, r.start + info.item.col, r.end + info.item.col];
      if (!titles.has(r.name)) put(...at, `No section is called ${r.name}`);
      else if (info.kind === 'chat') put(...at, 'A section name only works in a command block, because it counts from there');
      else if (/^execute\b.*\s(at|positioned|align|in|summon)\s/.test(src.slice(0, r.start).replace(/ positioned $/, ' '))) put(...at, `{${r.name}} counts from this command block, so nothing before it may move the command`);
    }
    if (colours) info.colours = res.tokens.map(([t, s, e]) => [t, s + info.item.col, e + info.item.col]);
    for (const p of res.problems) problems.push({ ...p, line: info.line, start: p.start + info.item.col, end: Math.min(p.end + info.item.col, Math.max(info.raw.length, p.start + info.item.col + 1)) });
  }
  for (const s of doc.sections) {
    if (s.kind === 'chat') continue;
    if (s.kind === 'event' && !v.chains && s.line >= 0) put(s.line, 0, doc.lines[s.line].raw.length, 'Events need 1.9 or newer: older command blocks cannot be switched on by a command', { code: 'version' });
    s.items.forEach((item, k) => {
      const at = item.explicit;
      if (!v.chains) {
        if (item.conditional) put(at.line, at.start, at.end, 'Conditional command blocks need 1.9 or newer', { code: 'version' });
        if (at && ((item.type === 'C' && k === 0) || (item.type !== 'C' && k > 0) || (item.type === 'R' && s.kind !== 'controller' && s.kind !== 'event'))) put(at.line, at.start, at.end, 'Block types cannot be mixed before 1.9. The section decides how the commands run', { code: 'version' });
        if (item.trigger && k > 0) put(item.trigger.span.line, item.trigger.span.start, item.trigger.span.end, 'Before 1.9 only the first command of a section can have a button', { code: 'version' });
        if (item.wool && v.index < game.timeline.indexOf('1.8')) put(item.wool.span.line, item.wool.span.start, item.wool.span.end, '[wool] needs 1.8 or newer', { code: 'version' });
      } else {
        if (item.conditional && k === 0) put(at.line, at.start, at.end, 'Nothing comes before this block, so it can never be conditional', { severity: 'warning' });
        if (item.type === 'C' && k === 0) put(at.line, at.start, at.end, 'A chain block needs another command block pointing into it', { severity: 'warning' });
      }
      const block = (span, id, what) => { const reg = v.states ? id : /button$/.test(id) ? ({ stone_button: id, wooden_button: id })[id] : id; if (!reg || (v.states && game.reg.has('block', id, v.index) === false)) put(span.line, span.start, span.end, `${v.id} has no ${what} called ${id}`, { code: 'version' }); };
      if (item.trigger && item.trigger.id !== 'button') block(item.trigger.span, item.trigger.id, 'block');
      if (item.wool && item.wool.id !== 'wool') { const c = item.wool.id.replace(/_wool$/, ''); if (!WOOL.includes(c)) put(item.wool.span.line, item.wool.span.start, item.wool.span.end, `There is no ${c} wool`); }
    });
    for (const g of s.signs) {
      if (g.id !== 'sign' && !v.signWood) put(g.span.line, g.span.start, g.span.end, 'Coloured signs need 1.14 or newer. Use [sign]', { code: 'version' });
      else if (g.id !== 'sign' && game.reg.has('block', g.id, v.index) === false) put(g.span.line, g.span.start, g.span.end, `${v.id} has no sign called ${g.id}`, { code: 'version' });
      if (!s.items.length) put(g.span.line, g.span.start, g.span.end, 'Add a command after the sign, so it has a block to hang on');
    }
  }
  return problems.sort((a, b) => a.line - b.line || a.start - b.start || LEVEL[a.severity] - LEVEL[b.severity]);
}
export const WOOL = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];

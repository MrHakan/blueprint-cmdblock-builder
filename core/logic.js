// Writes a plan (commands, choices, "as someone") as command block lines.
//
// The rules it keeps, whatever the commands inside do to the world:
//   * A question is asked once. Its answer is written to a scoreboard, and every command of both
//     branches looks at the answer, never at the question again. One branch runs, never both.
//   * "Execute as" picks its targets once. They get a tag, and every command goes to the tagged ones.
//   * Inside "Execute as", answers are kept per target: a yes for one is not a yes for the next.
//   * "Only if the one before worked" looks at the command right before it on the same line of cards,
//     never at a helper line, and inside "Execute as" at whether it worked for that same target.
// When a version cannot keep one of these, the card says so instead of quietly doing something else.
//
// Plan steps: {k:'cmd', node, text, conditional, block?} {k:'note', node, text}
//             {k:'if', node, word, kind, what, yes:[…], no:[…]} {k:'as', node, as, at, positioned, rotated, body:[…]}

const YES = 'matches 1', NO = 'matches 0';
const GLOBAL = '#bp';                                  // who holds an answer that belongs to nobody in particular
export const OBJECTIVE = { answer: 'bp_if', worked: 'bp_ok', target: 'bp_as', place: 'bp_at' };

/** Does this selector pick at most one? */
export function picksOne(sel) {
  if (!sel || !sel.startsWith('@')) return true;       // a player name, or nobody new
  const limit = sel.match(/[[,]\s*(?:limit|c)=(-?\d+)/)?.[1];
  if (limit !== undefined) return Math.abs(Number(limit)) === 1;
  return 'prsn'.includes(sel[1]);
}
/** Will this selector find the same ones again after some commands have run? */
const steady = (sel) => !sel || !sel.startsWith('@') || sel === '@a' || sel === '@s';
// @r with a type could pick any entity before 1.13
const onlyPlayers = (sel) => 'pa'.includes(sel[1]) || (sel[1] === 'r' && !/type=/.test(sel)) || /type=(minecraft:)?player\b/i.test(sel);
const noPlayers = (sel) => 'enr'.includes(sel[1]) && /type=(?!!)(?!(minecraft:)?player\b)/i.test(sel) ;

/**
 * @param say(node, message, soft?) reports a problem on a card
 * @returns {{lines: {text, node, mods, note?}[], needs: Set<string>}} mods is '' or '[CCA]' or a block setting
 */
export function writePlan(steps, v, { kind, say }) {
  const needs = new Set(), modern = v.brigadier, chat = kind === 'chat';
  const quiet = () => {};

  // ---- one command under everything that applies to it. `on` is a list of {text} fragments, outermost first
  const under = (on, cmd) => {
    const c = cmd.replace(/^\//, '');
    if (!on.length) return cmd;
    if (!modern) return on.reduceRight((inner, f) => `execute ${f.text} ${inner}`, c);
    const p = on.map((f) => f.text).join(' ');
    return /^execute /.test(c) ? `execute ${p} ${c.slice(8)}` : `execute ${p} run ${c}`;
  };
  const noFlags = (on) => on.filter((f) => !f.flag);
  const hasFlag = (on) => on.some((f) => f.flag);

  function write(list, ctx, tell) {
    const out = [];
    let before = ctx.before || null;                   // the command a conditional one may look at
    const put = (text, node, mods = '', more) => out.push({ text, node, mods, ...more });
    list.forEach((s, i) => {
      const next = list.slice(i + 1).find((x) => x.k !== 'note'), wanted = next?.k === 'cmd' && next.conditional;
      if (s.k === 'note') { out.push({ note: true, text: s.text, node: s.node }); return; }
      if (s.k === 'cmd') before = command(s, wanted, before, ctx, put, tell);
      else {
        if (s.k === 'if') choice(s, ctx, put, tell); else asSomeone(s, ctx, put, tell);
        before = null;
      }
    });
    return out;
  }

  // ------------------------------------------------------------------------------------------ commands
  function command(s, wanted, before, ctx, put, tell) {
    let depends = s.conditional;
    if (depends && !before) { tell(s.node, 'No command comes right before this one on its line, so there is nothing for it to depend on'); depends = false; }
    // In the open, a conditional chain block does exactly this. Inside Execute it would ask whether the
    // command worked for anyone, and in chat there are no blocks at all, so there it is written out.
    const written = modern && (ctx.each || chat);
    if (!written) {
      if (depends && ctx.each) tell(s.node, 'Before 1.13, this looks at whether the command worked for anyone, not for each one', true);
      if (depends && ctx.places) tell(s.node, 'This looks at whether the command worked at any of the places, not at each one', true);
      if (depends && chat) { tell(s.node, 'Before 1.13, commands in chat cannot depend on each other'); depends = false; }
      if (depends && !v.chains) { tell(s.node, 'Conditional commands need 1.9 or newer'); depends = false; }
      flagged(ctx, under(ctx.on, s.text), s.node, depends, put, s.mods);
      return { plain: true };
    }
    const on = depends ? [...ctx.on, { text: `if score ${ctx.holder} ${before.score} ${YES}` }] : ctx.on;
    if (!wanted) { put(under(on, s.text), s.node, s.mods); return { score: null, plain: true }; }
    // two scores take turns, so a skipped command never leaves the answer of an older one standing
    const score = `${OBJECTIVE.worked}${before?.score === `${OBJECTIVE.worked}1` ? 2 : 1}`;
    needs.add(score);
    put(under(noFlags(ctx.on), `scoreboard players set ${ctx.holder} ${score} 0`), s.node);
    put(under([...on, { text: `store success score ${ctx.holder} ${score}` }], s.text), s.node, s.mods);
    return { score };
  }

  /** Before 1.13 an answer cannot be part of /execute; a test block goes in front instead. */
  function flagged(ctx, text, node, depends, put, mods = '') {
    if (modern || !ctx.old || depends) { put(text, node, depends ? '[CCA]' : mods); return; }
    put(`scoreboard players test ${GLOBAL} ${ctx.old.score} ${ctx.old.is} ${ctx.old.is}`, node);
    put(text, node, '[CCA]');
  }

  // ------------------------------------------------------------------------------------------ choices
  const flipWord = (w) => (w === 'if' ? 'unless' : 'if');
  const simple = (what) => !/ (if|unless|run|as|at|store|in|on|positioned|rotated|facing|align|anchored|summon) /.test(` ${what} `);

  function choice(s, ctx, put, tell) {
    if (!s.yes.some(real) && !s.no.some(real)) { tell(s.node, 'Connect a command to Yes or No'); return; }
    if (!modern) return oldChoice(s, ctx, put, tell);
    if (ctx.places) tell(s.node, 'Execute runs this at several places, but the answer can only be remembered per target. Fill in "As" on that card');
    const ask = `${s.word} ${s.kind} ${s.what}`;

    // a single command needs no memory: the question is asked once anyway
    const [only, word] = s.no.some(real) ? (s.yes.some(real) ? [null] : [s.no, flipWord(s.word)]) : [s.yes, s.word];
    if (only && (word === s.word || simple(s.what))) {
      const saved = new Set(needs), trial = write(only, { ...ctx, on: [...ctx.on, { text: `${word} ${s.kind} ${s.what}`, flag: true }], before: null }, quiet);
      if (trial.filter((l) => !l.note).length === 1) { for (const l of write(only, { ...ctx, on: [...ctx.on, { text: `${word} ${s.kind} ${s.what}`, flag: true }], before: null }, tell)) put(l.text, l.node, l.mods, l.note && { note: true }); return; }
      needs.clear(); saved.forEach((n) => needs.add(n));
    }

    const score = `${OBJECTIVE.answer}${ctx.ifs + 1}`, base = noFlags(ctx.on);
    needs.add(score);
    // inside another branch the question may not be asked at all, and then neither answer may hold
    if (hasFlag(ctx.on)) put(under(base, `scoreboard players set ${ctx.holder} ${score} -1`), s.node);
    put(`execute ${[...ctx.on.map((f) => f.text), `store success score ${ctx.holder} ${score}`, ask].join(' ')}`, s.node);
    for (const [branch, is] of [[s.yes, YES], [s.no, NO]]) {
      for (const l of write(branch, { ...ctx, ifs: ctx.ifs + 1, on: [...base, { text: `if score ${ctx.holder} ${score} ${is}`, flag: true }], before: null }, tell)) put(l.text, l.node, l.mods, l.note && { note: true });
    }
  }

  /** 1.9 – 1.12: ask with a test command, and let a conditional block write the answer down. */
  function oldChoice(s, ctx, put, tell) {
    if (!v.chains) return void tell(s.node, 'If needs 1.9 or newer, where command blocks can depend on each other');
    if (chat) return void tell(s.node, 'Before 1.13, If needs command blocks. Put it under Setup, Every tick or When powered');
    if (ctx.on.length) return void tell(s.node, 'Before 1.13, If cannot be used inside Execute as');
    const ask = oldQuestion(s);
    if (!ask) return void tell(s.node, `Before 1.13, If can check for entities, blocks and "matches" scores, but not this (${s.kind} ${s.what})`);
    const score = `${OBJECTIVE.answer}${ctx.ifs + 1}`, [yes, no] = s.word === 'if' ? [1, 0] : [0, 1];
    needs.add(score);
    if (ctx.old) { put(`scoreboard players set ${GLOBAL} ${score} -1`, s.node); flagged(ctx, `scoreboard players set ${GLOBAL} ${score} ${no}`, s.node, false, put); } else put(`scoreboard players set ${GLOBAL} ${score} ${no}`, s.node);
    flagged(ctx, ask, s.node, false, put);
    put(`scoreboard players set ${GLOBAL} ${score} ${yes}`, s.node, '[CCA]');
    for (const [branch, is] of [[s.yes, 1], [s.no, 0]]) for (const l of write(branch, { ...ctx, ifs: ctx.ifs + 1, old: { score, is }, before: null }, tell)) put(l.text, l.node, l.mods, l.note && { note: true });
  }
  function oldQuestion({ kind, what }) {
    if (!simple(what)) return null;
    if (kind === 'entity') return `testfor ${what}`;
    if (kind === 'block') { const m = what.match(/^(\S+ \S+ \S+) ([a-z_:0-9]+)$/); return m && `testforblock ${m[1]} ${m[2]}`; }
    if (kind === 'score') { const m = what.match(/^(\S+) (\S+) matches (-?\d+)?(\.\.)?(-?\d+)?$/); if (!m || (!m[3] && !m[5])) return null; const [lo, hi] = m[4] ? [m[3] ?? '*', m[5] ?? '*'] : [m[3], m[3]]; return `scoreboard players test ${m[1]} ${m[2]} ${lo} ${hi}`; }
    return null;
  }

  // ------------------------------------------------------------------------------------------ as someone
  function asSomeone(s, ctx, put, tell) {
    if (!s.body.some(real)) return;
    const { as, at } = s, whom = as || (modern ? '' : at || '@p');
    if (!modern) {
      if (as && at && at !== '@s') tell(s.node, 'Before 1.13, Execute always moves to the target. "At" cannot be someone else');
      if (as && !at) tell(s.node, 'Before 1.13, Execute also moves to the target', true);
      if (as === '@s' || (!as && at === '@s')) return void tell(s.node, '@s has nobody to stand for here');
    }
    const place = (who, where) => (modern ? [who && `as ${who}`, where && `at ${where}`, s.positioned && `positioned ${s.positioned}`, s.rotated && `rotated ${s.rotated}`].filter(Boolean).join(' ') : `${who} ${s.positioned || '~ ~ ~'}`);
    const inner = (who, where) => ({
      ...ctx, before: null, on: [...ctx.on, ...(place(who, where) ? [{ text: place(who, where) }] : [])], ases: ctx.ases + 1,
      holder: as && modern ? '@s' : ctx.holder, each: ctx.each || !!whom, many: ctx.many || (!!whom && !picksOne(whom)),
      places: (ctx.places && !as) || (modern && !!at && at !== '@s' && !picksOne(at)),
    });
    const copy = (lines) => { for (const l of lines) put(l.text, l.node, l.mods, l.note && { note: true }); };

    const saved = new Set(needs), count = write(s.body, inner(whom, at), quiet).filter((l) => !l.note).length;
    needs.clear(); saved.forEach((n) => needs.add(n));
    const loose = count > 1 && !steady(whom), looseAt = modern && count > 1 && !steady(at) && at !== whom;
    // Several commands, and the targets could change in between: mark them first. That only works when
    // there is one set of targets, not a set for each target of a card further out.
    if ((loose && (ctx.many || ctx.places)) || (looseAt && (ctx.many || ctx.places || !picksOne(whom)))) {
      tell(s.node, 'This picks targets for each of several others, so every command looks them up again. If a command here changes who fits, the next one sees the change', true);
      return copy(write(s.body, inner(whom, at), tell));
    }
    const undo = [];
    const mark = (sel, name, on) => {
      const byScore = !v.since('1.9'), all = onlyPlayers(sel) ? ['@a'] : noPlayers(sel) ? ['@e'] : ['@e', '@a'];
      const has = (base) => (byScore ? `${base}[score_${name}_min=1]` : `${base}[tag=${name}]`);
      if (byScore) needs.add(name);
      flagged(ctx, under(on, modern ? `tag ${sel} add ${name}` : byScore ? `scoreboard players set ${sel} ${name} 1` : `scoreboard players tag ${sel} add ${name}`), s.node, false, put);
      // players who died on the way are only found by @a, and would still be marked next time
      for (const base of all) undo.push(modern ? `tag ${has(base)} remove ${name}` : byScore ? `scoreboard players reset ${has(base)} ${name}` : `scoreboard players tag ${has(base)} remove ${name}`);
      return has(all[0]);
    };
    const who = loose ? mark(whom, `${OBJECTIVE.target}${ctx.ases + 1}`, ctx.on) : whom;
    const where = looseAt ? mark(at, `${OBJECTIVE.place}${ctx.ases + 1}`, who ? [...ctx.on, { text: `as ${who}` }] : ctx.on) : at;
    copy(write(s.body, { ...inner(who, where), many: ctx.many || (!!whom && !picksOne(whom)), places: (ctx.places && !as) || (modern && !!at && at !== '@s' && !picksOne(at)) }, tell));
    for (const cmd of undo) put(cmd, s.node);
  }

  const lines = write(steps, { on: [], holder: GLOBAL, each: false, many: false, places: false, ifs: 0, ases: 0 }, say);
  return { lines, needs };
}
/** Does a step lead to at least one command? */
function real(s) { return s.k === 'cmd' || (s.k === 'if' && (s.yes.some(real) || s.no.some(real))) || (s.k === 'as' && s.body.some(real)); }

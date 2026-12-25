// Puts a script into a world: what the preview page and the tests both need.
import { layout } from '../layout.js';
import { parseScript, checkScript, breaks, namesIn } from '../script.js';
import { rewriter } from '../convert.js';
import { World } from './world.js';

/** Before 1.13 commands were written so differently that they are read through the site's own converter. */
export function dialect(game, tables, v) { const last = game.timeline.latest; return v.brigadier ? { dialect: v, modern: null } : { dialect: last, modern: rewriter(game, tables, v, last) }; }
/** @returns what World.load wants. Lines that do not work in this version are named, and do nothing there either. */
export function stage(script, game, tables, v, { facing = 'north', wrap = 32, doc = parseScript(script) } = {}) {
  const bad = new Map(); for (const p of checkScript(doc, game, v, { colours: false, names: namesIn(script) })) if (breaks(p) && !bad.has(p.line)) bad.set(p.line, p.message);
  return { doc, layout: layout(doc, v, { facing, wrap }), v, bad, ...dialect(game, tables, v) };
}
export function enter(world, st) { const lines = new Map(); for (const [line, m] of st.bad) lines.set(line, m); world.load(st); world.broken = [...lines].map(([line, message]) => ({ line, message })); return world; }
export { World };

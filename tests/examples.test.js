import test from 'node:test';
import assert from 'node:assert/strict';
import { game } from './helpers.js';
import { EXAMPLES } from '../ui/examples.js';
import { parseScript, checkScript, breaks } from '../core/script.js';
import { compile, readGraph } from '../core/graph.js';
import { loadConversion } from '../core/convert.js';
import { loadFile } from '../core/data.js';

const tables = await loadConversion();
/** The script of an example in a version: as written, or what its graph becomes there. */
async function writer(x) { if (!x.graph) return () => x.text; const g = readGraph(await loadFile(x.graph)); return (v) => compile(g, v, game, tables).script; }

test('every example works in exactly the versions it claims', async () => {
  for (const x of EXAMPLES) {
    const write = await writer(x), bad = (v) => checkScript(parseScript(write(v)), game, v, { colours: false }).find(breaks), works = game.timeline.all().map((v) => !bad(v));
    const from = game.timeline.indexOf(x.from), to = x.to ? game.timeline.indexOf(x.to) : works.length - 1;
    works.forEach((w, i) => { if (i >= from && i <= to) assert.ok(w, `${x.name} fails in ${game.timeline.list[i].id}: ${bad(game.timeline.all()[i])?.message}`); });
    assert.ok(!works[from - 1] || from === 0, `${x.name} already works in ${game.timeline.list[from - 1]?.id}`);
    assert.ok(!works[to + 1], `${x.name} still works in ${game.timeline.list[to + 1]?.id}`);
  }
});
test('the big examples have no loose ends', async () => {
  for (const x of EXAMPLES.filter((e) => e.graph)) { const r = compile(readGraph(await loadFile(x.graph)), game.timeline.latest, game, tables); assert.deepEqual(r.issues, [], x.name); assert.equal(parseScript(r.script).problems.length, 0, x.name); }
});

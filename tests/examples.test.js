import test from 'node:test';
import assert from 'node:assert/strict';
import { game } from './helpers.js';
import { EXAMPLES } from '../ui/examples.js';
import { parseScript, checkScript } from '../core/script.js';

test('every example works in exactly the versions it claims', () => {
  for (const x of EXAMPLES) {
    const doc = parseScript(x.text), works = game.timeline.all().map((v) => !checkScript(doc, game, v, { colours: false }).some((p) => p.severity === 'error'));
    const from = game.timeline.indexOf(x.from), to = x.to ? game.timeline.indexOf(x.to) : works.length - 1;
    works.forEach((w, i) => { if (i >= from && i <= to) assert.ok(w, `${x.name} fails in ${game.timeline.list[i].id}: ${checkScript(doc, game, game.timeline.get(i)).find((p) => p.severity === 'error')?.message}`); });
    assert.ok(!works[from - 1] || from === 0, `${x.name} already works in ${game.timeline.list[from - 1]?.id}`);
  }
});

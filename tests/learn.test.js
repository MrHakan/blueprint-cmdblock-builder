import test from 'node:test';
import assert from 'node:assert/strict';
import { game, V, ok, why } from './helpers.js';
import { LESSONS, GROUPS, lesson, variant } from '../ui/lessons.js';
import { TOOLS, LINKS } from '../ui/links.js';
import { parseScript, checkScript, namesIn } from '../core/script.js';
import { explain, sayWho } from '../core/explain.js';

const T = game.timeline, span = (x) => [T.indexOf(x.from), x.to ? T.indexOf(x.to) : T.list.length - 1];
const blocks = (kind) => LESSONS.flatMap((l) => l.body.filter((b) => b[kind]).map((b) => [l, b[kind]]));

test('every script in a lesson works in exactly the versions it claims', () => {
  for (const [l, parts] of blocks('code')) for (const x of parts) {
    const doc = parseScript(x.text), names = namesIn(x.text), [a, b] = span(x); assert.ok(a >= 0 && b >= a, `${l.id}: ${x.from} to ${x.to}`); assert.equal(doc.problems.length, 0, l.id);
    const bad = (v) => checkScript(doc, game, v, { colours: false, names }).find((p) => p.severity === 'error');
    for (let i = a; i <= b; i++) { const p = bad(T.get(i)); assert.ok(!p, `${l.id} in ${T.list[i].id}, line ${p?.line + 1}: ${p?.message}`); }
    if (a > 0 && !x.because && !parts.some((y) => y !== x && span(y)[1] === a - 1)) assert.ok(bad(T.get(a - 1)), `${l.id} from ${x.from} already works in ${T.list[a - 1].id}`);
  }
});

test('the versions of a lesson do not overlap', () => {
  for (const kind of ['code', 'files']) for (const [l, parts] of blocks(kind)) { for (const x of parts) for (const id of [x.from, x.to]) assert.ok(!id || T.has(id), `${l.id}: ${id}`); const s = parts.map(span).sort((a, b) => a[0] - b[0]); s.forEach(([a], i) => assert.ok(!i || a > s[i - 1][1], l.id)); }
});

test('every data pack in a lesson has commands and files its versions know', () => {
  for (const [l, parts] of blocks('files')) for (const x of parts) for (let [i, b] = span(x); i <= b; i++) {
    const v = T.get(i), files = x.make(v, 'my_pack'); assert.ok(files['pack.mcmeta']);
    for (const [name, body] of Object.entries(files)) {
      if (!name.endsWith('.mcfunction')) { JSON.parse(body); continue; }
      const inside = [...body.matchAll(/function my_pack:(\w+)/g)].map((m) => m[1]); for (const f of inside) assert.ok(files[name.replace(/\w+\.mcfunction$/, `${f}.mcfunction`)], `${l.id}: ${f} is missing`);
      for (const line of body.trim().split('\n')) if (!line.startsWith('$')) assert.ok(ok(line, v.id), `${l.id} in ${v.id}: ${line}\n  ${why(line, v.id)[0]}`);
    }
  }
});

test('links inside lessons lead somewhere', () => {
  const seen = new Set();
  for (const l of LESSONS) {
    assert.ok(!seen.has(l.id), l.id); seen.add(l.id); assert.ok(GROUPS[l.group] && l.title && l.about && l.source.length, l.id);
    const text = JSON.stringify(l.body);
    for (const [, to] of text.matchAll(/\]\(([^)]+)\)/g)) assert.ok(/^https:\/\//.test(to) || (to[0] === '#' && lesson(to.slice(1))) || TOOLS.some((t) => `tool:${t.id}` === to), `${l.id}: ${to}`);
    for (const b of l.body) if (b.try) assert.ok(TOOLS.some((t) => t.id === b.try[1]), `${l.id}: ${b.try[1]}`);
    assert.equal((text.match(/`/g) || []).length % 2, 0, `${l.id} has an open code mark`);
  }
  for (const g of LINKS) for (const [name, url, about] of g.links) assert.ok(name && about && /^https?:\/\//.test(url), name);
});

test('a lesson shows the part for the version, or the nearest one', () => {
  const parts = lesson('selectors').body.find((b) => b.code).code;
  assert.equal(variant(parts, V('1.12.2'), T).part.to, '1.12.2'); assert.ok(variant(parts, V('26.4.1'), T).fits);
  const old = variant(parts, V('1.4.2'), T); assert.ok(!old.fits); assert.equal(old.part.from, '1.8');
});

test('execute is explained step by step', () => {
  const e = explain('/execute as @a[distance=..5,tag=!done] at @s if block ~ ~-1 ~ gold_block run give @s diamond 1');
  assert.deepEqual(e.steps.map((s) => s.part), ['as @a[distance=..5,tag=!done]', 'at @s', 'if block ~ ~-1 ~ gold_block', 'run give @s diamond 1']);
  assert.match(e.steps[0].who, /every player within 5 blocks without the tag done/); assert.notEqual(e.steps[1].where, e.steps[0].where); assert.equal(e.hints.length, 0);
  assert.match(explain('execute as @a run setblock ~ ~ ~ stone').hints[0], /at @s/);
  assert.match(explain('execute if score #a b matches 3.. run say hi').steps[0].does, /3 or more/);
  assert.match(explain('execute store result score #n x if entity @a').steps[1].does, /every player/);
  assert.ok(explain('execute @a ~ ~ ~ say hi').old); assert.ok(explain('say hi').plain); assert.equal(explain(''), null);
  assert.equal(sayWho('@e[type=zombie,limit=1,sort=nearest]'), 'the nearest zombie');
  for (const [, parts] of blocks('code')) for (const x of parts) for (const l of x.text.split('\n')) { const c = l.replace(/^(\[[^\]]*\]\s*)+/, ''); if (c.startsWith('execute ')) assert.ok(explain(c).old || explain(c).steps.every((s) => s.does), c); }
});

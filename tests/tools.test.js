import test from 'node:test';
import assert from 'node:assert/strict';
import { game, V, ok, why } from './helpers.js';
import { loadFile } from '../core/data.js';
import { selector, range } from '../core/selector.js';
import { criterion, choices, objectiveName, COUNTS, PLAIN } from '../core/stats.js';
import { gradient, mix, PRESETS } from '../core/gradient.js';
import { commandsFor, textOf } from '../core/screen.js';
import { toTicks, fromTicks, clockOf, circle, lookRange, lookAngle, place } from '../core/numbers.js';
import * as N from '../core/nbt-file.js';
import { PARTS, starter, slug, functionPack } from '../core/pack.js';

const tables = await loadFile('flattening.json');
const all = game.timeline.all();
const good = (cmd, v) => assert.ok(ok(cmd, v.id), `${v.id}: ${cmd}\n  ${why(cmd, v.id)[0]}`);

test('a selector is valid in every version, whatever is asked for', () => {
  const asks = [
    { who: 'a' }, { who: 'p' }, { who: 's' }, { who: 'n', type: 'zombie' }, { who: 'r', limit: 2 },
    { who: 'a', near: 2, far: 10 }, { who: 'a', far: 0.5 }, { who: 'e', type: 'zombie', far: 20, limit: 3, sort: 'nearest' },
    { who: 'e', type: '!player', tags: 'boss, !dead' }, { who: 'e', type: 'zombie', limit: 1, sort: 'random' }, { who: 'e', type: 'creeper', limit: 2, sort: 'furthest' },
    { who: 'a', mode: 'creative' }, { who: 'a', mode: '!spectator' }, { who: 'a', team: 'red', levelMin: 5, levelMax: 30 },
    { who: 'a', scores: [{ name: 'kills', min: 1, max: 5 }, { name: 'deaths', min: '', max: 3 }] }, { who: 'a', x: 1, y: 64, z: -8, dx: 5, dy: 3, dz: 5 },
    { who: 'e', type: 'item', nbt: 'OnGround:1b' }, { who: 'e', type: '#skeletons' },
  ];
  for (const v of all) for (const o of asks) good(`tp ${selector(o, v, game, tables).text} ~ ~1 ~`, v);
});

test('a selector says the same thing in old and new words', () => {
  const o = { who: 'a', near: 1, far: 5, mode: 'adventure', scores: [{ name: 'k', min: 2, max: '' }] };
  assert.equal(selector(o, V('1.12.2'), game, tables).text, '@a[rm=1,r=5,m=2,score_k_min=2]');
  assert.equal(selector(o, V('1.13'), game, tables).text, '@a[distance=1..5,gamemode=adventure,scores={k=2..}]');
  assert.equal(selector({ who: 'n', type: 'cow' }, V('1.20'), game, tables).text, '@e[type=cow,sort=nearest,limit=1]');
  assert.equal(selector({ who: 'n', type: 'cow' }, V('1.21'), game, tables).text, '@n[type=cow]');
  assert.equal(selector({ who: 'e', type: 'cow' }, V('1.8'), game, tables).text, '@e[type=Cow]');
  assert.match(selector({ who: 's' }, V('1.11'), game, tables).notes[0], /1\.12/);
  assert.equal(range('', ''), null); assert.equal(range(0, 0), '0'); assert.equal(range(0, ''), '0..');
});

test('every criterion offered can be used', () => {
  for (const v of all) for (const kind of [...Object.keys(PLAIN), ...Object.keys(COUNTS)]) {
    const c = criterion(kind, COUNTS[kind]?.eg, v, game, tables);
    if (c.criterion) good(`scoreboard objectives add ${objectiveName(kind, COUNTS[kind]?.eg, v)} ${c.criterion}`, v); else assert.ok(c.missing, `${v.id} ${kind}`);
  }
  for (const id of ['1.8', '1.12.2', '1.13', '1.20.4', '26.4.1']) for (const x of choices('custom', V(id), game)) good(`scoreboard objectives add x ${criterion('custom', x, V(id), game, tables).criterion}`, V(id));
});

test('statistics are spelled the way their version does', () => {
  const c = (id, k, x) => criterion(k, x, V(id), game, tables).criterion;
  assert.equal(c('1.12.2', 'custom', 'jump'), 'stat.jump'); assert.equal(c('1.13', 'custom', 'jump'), 'minecraft.custom:minecraft.jump');
  assert.equal(c('1.12.2', 'mined', 'stone'), 'stat.mineBlock.minecraft.stone'); assert.equal(c('1.21', 'mined', 'stone'), 'minecraft.mined:minecraft.stone');
  assert.equal(c('1.12.2', 'killed', 'zombie'), 'stat.killEntity.Zombie');
  assert.equal(objectiveName('used', 'carrot_on_a_stick', V('1.17')), 'carrot_on_a_stic'); assert.equal(objectiveName('used', 'carrot_on_a_stick', V('1.18')), 'used_carrot_on_a_stick');
});

test('a gradient keeps the text, its ends and its brightness', () => {
  const r = gradient('Hello big world', ['#ff0000', '#0000ff']);
  assert.equal(textOf(r), 'Hello big world'); assert.equal(r[0].color, '#ff0000'); assert.equal(r.at(-1).color, '#0000ff');
  assert.ok(gradient('Hello big world', ['#ff0000', '#0000ff'], { per: 4 }).length < r.length);
  assert.equal(textOf(gradient('😀 ok', ['red', 'blue'])), '😀 ok'); assert.deepEqual(gradient('', ['red', 'blue']), []);
  assert.equal(mix(['#123456', '#abcdef'], 0), '#123456'); assert.equal(mix(['#123456'], 0.4), '#123456');
  for (const v of all) if (v.since('1.8')) for (const [, stops] of PRESETS) for (const c of commandsFor('chat', { text: gradient('Welcome home', stops), who: '@a' }, v, game, tables).commands) good(c, v);
});

test('sums', () => {
  assert.equal(toTicks('1m 30s'), 1800); assert.equal(toTicks('2.5s'), 50); assert.equal(toTicks('40'), 40); assert.equal(toTicks('1 hour'), 72000); assert.equal(toTicks('soon'), null); assert.equal(toTicks(''), null);
  assert.equal(fromTicks(1800), '1 min 30 s'); assert.equal(fromTicks(0), '0 s'); assert.equal(fromTicks(5), '0.25 s');
  assert.equal(clockOf(0), '6:00'); assert.equal(clockOf(6000), '12:00'); assert.equal(clockOf(18000), '0:00');
  assert.deepEqual(circle(5, 1), { steps: 32, turn: 11.25, gap: 0.982 });
  assert.ok(Math.abs(lookAngle(lookRange(20)) - 20) < 0.1);
  assert.deepEqual(place(-1, 100).chunk, [-1, 6]); assert.deepEqual(place(-1, 100).inChunk, [15, 4]); assert.equal(place(-1, 600).region, 'r.-1.1.mca'); assert.deepEqual(place(-9, 80).nether, [-2, 10]);
});

const SAMPLE = '{zero:0b,no:false,a:1b,b:-2s,c:3,d:9223372036854775807L,e:0.1f,f:0.1d,g:"it\'s \\"ok\\" 😀",h:[B;1b,2b],i:[I;1,-2],j:[L;1L,-5L],k:[],l:[{x:1},{x:2}],m:{},"odd key":["a","b"]}';
test('an NBT file survives being written and read, as bytes and as text', async () => {
  const file = N.fromText(SAMPLE), bytes = await N.save(file);
  assert.equal(N.packed(bytes), 'gzip');
  const back = await N.open(bytes);
  assert.equal(N.toText(back.root), N.toText(file.root));
  assert.equal(N.toText(N.fromText(N.toText(file.root, { pad: 2 })).root), N.toText(file.root));
  assert.deepEqual(N.write(back), N.write(file));
  assert.match(N.toText(back.root), /^\{zero:0b,no:0b,a:1b,.*d:9223372036854775807L,e:0\.1f,f:0\.1d/);
  assert.equal(N.toText(N.fromText('{a:0b1,b:0b101s,c:0xFF,d:0B,e:0xFFub,f:1_000,g:-7,h:1e3,i:2.5f,j:7d,k:.5}').root), '{a:1,b:5s,c:255,d:0b,e:-1b,f:1000,g:-7,h:1000.0d,i:2.5f,j:7.0d,k:0.5d}');
});

test('an NBT file that is not one says so', async () => {
  await assert.rejects(N.open(new Uint8Array([1, 2, 3, 4])), /not a Java Edition NBT file/);
  await assert.rejects(N.open((await N.save(N.fromText(SAMPLE))).slice(0, 40)), /damaged|middle/);
  const raw = N.write(N.fromText(SAMPLE)); assert.throws(() => N.read(raw.slice(0, 60)), /middle/);
  assert.throws(() => N.leaf(1, '200'), /-128 to 127/); assert.throws(() => N.leaf(3, '1.5'), /whole/); assert.throws(() => N.leaf(4, '9223372036854775808'), /too large/);
  assert.equal(N.pathOf(['Inventory', 0, 'tag', 'my key', 'a.b']), 'Inventory[0].tag."my key"."a.b"');
});

test('chunks are found inside a region file', async () => {
  const body = await new Response(new Blob([N.write(N.fromText('{xPos:33,Status:"full"}'))]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const region = new Uint8Array(12288), d = new DataView(region.buffer); d.setUint32(4, (2 << 8) | 1); d.setUint32(8192, body.byteLength + 1); d.setUint8(8196, 2); region.set(new Uint8Array(body), 8197);
  const [c, ...rest] = N.chunks(region, 'r.1.-1.mca'); assert.equal(rest.length, 0); assert.deepEqual([c.x, c.z], [33, -32]);
  assert.equal(N.toText((await N.chunk(region, c)).root), '{xPos:33,Status:"full"}');
});

test('a starter pack uses the folders and commands of its version', () => {
  for (const v of all) {
    if (v.functions !== 'datapack') continue;
    const files = starter(v, 'My Pack!', Object.keys(PARTS)), names = Object.keys(files);
    assert.ok(names.every((n) => n === 'pack.mcmeta' || /^data\/[a-z0-9_.-]+\/[a-z0-9_/.-]+$/.test(n)), names.join('\n'));
    assert.equal(names.some((n) => n.includes('/functions/')), !v.singularFolders, v.id);
    for (const [n, body] of Object.entries(files)) { if (n.endsWith('.mcfunction')) for (const l of body.trim().split('\n')) good(l, v); else JSON.parse(body); }
    for (const p of Object.values(PARTS)) { const c = v.since(p.since) && p.use?.('my_pack', v); if (c && !/predicate/.test(c)) good(c, v); }
  }
  const coin = (id) => Object.keys(JSON.parse(Object.entries(starter(V(id), 'x', ['predicate'])).find(([n]) => n.endsWith('coin.json'))[1]))[0];
  assert.equal(coin('26.2'), 'condition'); assert.equal(coin('26.3'), 'type');
  assert.equal(slug('Köy & Co'), 'k_y_co'); assert.equal(slug(''), 'example');
  assert.ok(functionPack(V('1.20'), 'x', { load: 'say hi' })['data/minecraft/tags/functions/load.json']);
});

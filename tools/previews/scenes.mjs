// Cuts a small piece out of the worlds worlds.mjs made: the most typical spot of every biome, and every structure.
//
//   node tools/previews/scenes.mjs biomes|structures <unpacked client jar> [only this one]
import fs from 'node:fs';
import path from 'node:path';
import { World } from './anvil.mjs';
import { readPng } from './png.mjs';
import { readState } from '../../core/model.js';
import { loadGame } from '../../core/index.js';

const [what, JAR, only, part] = process.argv.slice(2), IN = process.env.BP_PREVIEWS || '.cache/previews', ROOT = new URL('../../', import.meta.url).pathname;
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/3d/models.json'))), solid = new Set(raw.solid);
const places = JSON.parse(fs.readFileSync(path.join(IN, `places-${what}.json`))), out = path.join(ROOT, 'data/3d', what === 'biomes' ? 'biome' : 'structure'); fs.mkdirSync(out, { recursive: true });
const AIR = /^(air|cave_air|void_air)$/, idOf = (s) => { const i = s.indexOf('['); return i < 0 ? s : s.slice(0, i); };

const G = await loadGame(), NOW = G.timeline.latest.index;
// only the properties that change how a block looks
const matters = new Map();
function looks(s) {
  const [id, given] = readState(s), all = G.states.get(id, NOW); if (!all) return s;
  const st = { ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v[0]])), ...given };          // a saved world leaves out what is at its default
  if (!matters.has(id)) { const b = raw.states[id], set = new Set(['level']); if (b?.v) for (const k of Object.keys(b.v)) k.split(',').forEach((x) => set.add(x.split('=')[0])); if (b?.m) { const w = (o) => { if (!o) return; for (const [k, v] of Object.entries(o)) k === 'OR' || k === 'AND' ? v.forEach(w) : set.add(k); }; b.m.forEach((p) => w(p.w)); } for (const k of Object.keys(raw.special[id] || {})) k.split(',').forEach((x) => set.add(x.split('=')[0])); for (const k of Object.keys(raw.tints)) if (k.startsWith(`${id}[`)) Object.keys(readState(k)[1]).forEach((x) => set.add(x)); if (id === 'redstone_wire') set.add('power'); matters.set(id, set); }
  const keep = Object.entries(st).filter(([k, v]) => matters.get(id).has(k) || (k === 'waterlogged' && v === 'true')); return keep.length ? `${id}[${keep.map((x) => x.join('=')).join(',')}]` : id;
}

function encode(size, get, extra) {
  const [sx, sy, sz] = size, pal = ['air'], idx = new Map([['air', 0]]), ids = new Uint16Array(sx * sy * sz), full = new Uint8Array(sx * sy * sz);
  for (let y = 0, i = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++, i++) { let s = get(x, y, z); s = !s || AIR.test(s) ? 'air' : looks(s); if (!idx.has(s)) { idx.set(s, pal.length); pal.push(s); } ids[i] = idx.get(s); full[i] = s !== 'air' && solid.has(idOf(s)) && !/leaves/.test(s) ? 1 : 0; }
  // what is buried on all sides is never seen: repeat its neighbour, which packs better
  const at = (x, y, z) => (y < 0 ? 1 : x < 0 || z < 0 || y >= sy || x >= sx || z >= sz ? 0 : full[(y * sz + z) * sx + x]);
  for (let y = 0, i = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++, i++) if (full[i] && i && full[i - 1] && at(x - 1, y, z) && at(x + 1, y, z) && at(x, y - 1, z) && at(x, y + 1, z) && at(x, y, z - 1) && at(x, y, z + 1)) ids[i] = ids[i - 1];
  const count = new Map(); for (const i of ids) count.set(i, (count.get(i) || 0) + 1);
  const order = [...count.keys()].sort((a, b) => count.get(b) - count.get(a)), to = new Map(order.map((o, i) => [o, i])); let b = '';
  for (let i = 0; i < ids.length;) { let n = 1; while (i + n < ids.length && ids[i + n] === ids[i]) n++; const id = to.get(ids[i]); b += id < 86 ? String.fromCharCode(40 + id) : String.fromCharCode(126 + Math.floor((id - 86) / 86), 40 + ((id - 86) % 86)); if (n > 1) b += [...(n - 1).toString(5)].map((c) => String.fromCharCode(35 + Number(c))).join(''); i += n; }
  return JSON.stringify({ s: size, p: order.map((o) => pal[o]), b, ...extra });
}

// ---------------------------------------------------------------- biomes
const map = (n) => readPng(fs.readFileSync(path.join(JAR, `assets/minecraft/textures/colormap/${n}.png`))), maps = what === 'biomes' ? { grass: map('grass'), foliage: map('foliage'), dry_foliage: map('dry_foliage') } : null;
const hex = (v) => (typeof v === 'string' ? parseInt(v.replace('#', ''), 16) : v) & 0xffffff;
function colours(b) {
  const j = JSON.parse(fs.readFileSync(path.join(JAR, `data/minecraft/worldgen/biome/${b}.json`))), e = j.effects || {}, a = j.attributes || {}, t = Math.min(1, Math.max(0, j.temperature)), d = Math.min(1, Math.max(0, j.downfall)) * t;
  const from = (n) => { const im = maps[n], i = (Math.floor((1 - d) * 255) * im.w + Math.floor((1 - t) * 255)) * 4; return (im.data[i] << 16) | (im.data[i + 1] << 8) | im.data[i + 2]; };
  let grass = e.grass_color !== undefined ? hex(e.grass_color) : from('grass');
  if (e.grass_color_modifier === 'dark_forest') grass = ((grass & 0xfefefe) + 0x28340a) >> 1; if (e.grass_color_modifier === 'swamp') grass = 0x6a7039;
  const attr = (n) => { const v = a[`minecraft:visual/${n}`]; return v === undefined ? undefined : hex(v?.value ?? v); };
  return { c: { grass, foliage: e.foliage_color !== undefined ? hex(e.foliage_color) : from('foliage'), dry_foliage: e.dry_foliage_color !== undefined ? hex(e.dry_foliage_color) : from('dry_foliage'), water: hex(e.water_color ?? 0x3f76e4) }, sky: attr('sky_color'), fog: attr('fog_color'), temp: j.temperature, rain: j.has_precipitation };
}
const CAVES = /^(lush_caves|dripstone_caves|deep_dark|sulfur_caves|ice_caves)$/, SPECIAL = { lush_caves: /moss|azalea|cave_vines|dripleaf|spore|clay|glow/, dripstone_caves: /dripstone/, deep_dark: /sculk/, sulfur_caves: /sulfur|cinnabar/, ice_caves: /ice|snow/ };
/** What a biome is known for, so that the piece shows it. */
const KNOWN = { cherry_grove: /cherry/, crimson_forest: /crimson_stem|nether_wart_block|shroomlight/, warped_forest: /warped_stem|warped_wart_block|shroomlight/, soul_sand_valley: /soul_s|bone_block|basalt/, forest: /_log/, birch_forest: /birch_log/, dark_forest: /dark_oak_log|mushroom/, savanna: /acacia_log/, taiga: /spruce_log/, snowy_taiga: /spruce_log/, plains: /oak_log|dandelion|poppy|oxeye|tulip|cornflower|azure/, flower_forest: /tulip|allium|poppy|dandelion|oxeye|cornflower|lily/, sunflower_plains: /sunflower/, wooded_badlands: /oak_log/, windswept_forest: /spruce_log|oak_log/, grove: /spruce_log/, meadow: /cornflower|dandelion|poppy|allium|oxeye/, desert: /cactus|dead_bush/, badlands: /terracotta|cactus|dead_bush/, dappled_forest: /poplar|log/, jungle: /jungle_log/, sparse_jungle: /jungle_log/, bamboo_jungle: /bamboo/, ice_spikes: /packed_ice/, stony_shore: /^stone$|gravel/, snowy_plains: /spruce_log|short_grass/ };
const SHORE = /^(beach|snowy_beach|stony_shore|river|frozen_river|swamp|mangrove_swamp|mushroom_fields)$/;

/** Looks at the same biome in every world there is, and keeps the best piece. */
function biome(b) {
  const tries = fs.readdirSync(IN).filter((f) => /^places-biomes\d*\.json$/.test(f)).map((f) => [f.match(/\d*(?=\.json)/)[0], JSON.parse(fs.readFileSync(path.join(IN, f)))[b]]).filter((t) => t[1]).map(([n, p]) => spot(b, p, `world-biomes${n}`)).filter(Boolean);
  const top = tries.sort((a, c) => c.score - a.score)[0]; if (!top) return console.log('no spot', b);
  const [size, get, extra] = top.cut(), t = encode(size, get, extra); fs.writeFileSync(path.join(out, `${b}.json`), t); console.log(b.padEnd(28), size.join('x').padEnd(10), `${Math.round(top.mine * 100)}% own`, `${(t.length / 1024).toFixed(1)} kB`, top.world);
}
function spot(b, p, world) {
  const w = new World(path.join(IN, world, 'dimensions/minecraft', p.dim, 'region')), N = 32, X = p.x - 48, Z = p.z - 48, S = 96, lo = p.dim === 'overworld' ? -64 : 0, hi = p.dim === 'overworld' ? 256 : p.dim === 'the_nether' ? 122 : 200;
  const grid = new Array(S * S * (hi - lo)), at = (x, y, z) => { const i = ((y - lo) * S + z) * S + x; return (grid[i] ??= w.block(X + x, y, Z + z)); }, air = (s) => AIR.test(s), hard = (s) => solid.has(idOf(s)) && !/leaves|log|wood|stem|hyphae|wart_block|mushroom_block/.test(s);
  let best = null; const inside = CAVES.test(b) || p.dim === 'the_nether';
  if (!inside) {
    const top = new Int16Array(S * S), tall = new Int16Array(S * S), own = new Uint8Array(S * S);
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) { let y = hi - 1; while (y > lo && air(at(x, y, z))) y--; tall[z * S + x] = y; while (y > lo && !hard(at(x, y, z))) y--; top[z * S + x] = y; own[z * S + x] = w.biome(X + x, Math.max(y + 1, p.dim === 'overworld' ? 50 : y), Z + z) === b ? 1 : 0; }
    for (let z = 0; z + N <= S; z += 4) for (let x = 0; x + N <= S; x += 4) {
      let mine = 0, a = 999, c = -999, t = -999, land = 0, known = 0, dry = 0; const kinds = new Map();
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (z + j) * S + x + i; mine += own[k]; if (top[k] > lo) { a = Math.min(a, top[k]); c = Math.max(c, top[k]); land++; if (top[k] >= 62) dry++; if (KNOWN[b]) for (let y = top[k]; y <= Math.min(tall[k], top[k] + 24); y++) if (KNOWN[b].test(idOf(at(x + i, y, z + j)))) known++; } t = Math.max(t, tall[k]); for (let y = top[k]; y <= Math.min(tall[k], top[k] + 2); y++) { const s = idOf(at(x + i, y, z + j)); kinds.set(s, (kinds.get(s) || 0) + 1); } }
      if (!land) continue; let score = (mine / (N * N)) * 100 + Math.min(14, kinds.size) * 2 - Math.max(0, c - a - 9) * 1.6 - (land < N * N * 0.3 ? 40 : 0) + Math.min(45, known / 3) + (SHORE.test(b) ? 45 * (1 - Math.abs(dry / (N * N) - 0.6)) : 0) + (b === 'the_end' ? (kinds.get('obsidian') || 0) / 3 : 0) + (b === 'end_highlands' ? Math.min(30, (kinds.get('chorus_plant') || 0) * 3) : 0);
      if (!best || score > best.score) best = { score, x, z, y0: Math.max(lo, a - 3), y1: Math.min(hi - 1, t + 1), mine: mine / (N * N) };
    }
  } else {
    const H = CAVES.test(b) ? 26 : 34;
    for (let y = p.dim === 'the_nether' ? 27 : lo + 4; y + H < (p.dim === 'the_nether' ? 100 : 60); y += 5) for (let z = 0; z + N <= S; z += 8) for (let x = 0; x + N <= S; x += 8) {
      let open = 0, mine = 0, own = 0, n = 0, floor = 0; for (let j = 1; j < N; j += 3) for (let i = 1; i < N; i += 3) { if (hard(at(x + i, y, z + j)) || hard(at(x + i, y + 1, z + j))) floor++; for (let k = 2; k < H; k += 3) { const s = at(x + i, y + k, z + j); n++; if (!hard(s) && !/lava|water/.test(s)) open++; if (SPECIAL[b]?.test(s) || KNOWN[b]?.test(idOf(s))) own++; } mine += w.biome(X + x + i, y + 8, Z + z + j) === b ? 1 : 0; }
      const cols = 121, share = open / n, score = (mine / cols) * 100 + Math.min(share, 0.6) * 90 + (floor / cols) * 45 + Math.min(60, (own / n) * 700) - (share < 0.2 ? 60 : 0); if (!best || score > best.score) best = { score, x, z, y0: y - 2, y1: y + H, mine: mine / cols };
    }
  }
  if (!best) return null; const { x, z, y0, y1 } = best;
  return { ...best, world, cut: () => {
  const size = [N, Math.min(64, y1 - y0 + 1), N], extra = colours(b);
  // Below ground, the rock is cut off level a little above the floor, like in a floor plan. What grows there stays.
  let cut = 999; if (inside) { const open = Array.from({ length: 20 }, (_, k) => { let n = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (!hard(at(x + i, y0 + k, z + j))) n++; return n; }), most = Math.max(...open); cut = open.findIndex((n) => n >= most * 0.8) + (p.dim === 'the_nether' ? 4 : 5); let used = 0; for (let j = 0; j < size[1]; j++) for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { const s = at(x + i, y0 + j, z + k); if (!air(s) && !(j > cut && hard(s))) used = j; } size[1] = used + 1; }
  return [size, (i, j, k) => { const s = at(x + i, y0 + j, z + k); return j > cut && hard(s) ? 'air' : s; }, extra];
  } };
}

// ---------------------------------------------------------------- structures
function structure(b, p, world = 'world-structures') {
  const w = new World(path.join(IN, world, 'dimensions/minecraft/overworld/region')), r = p.r, base = (y) => (y === -64 ? 'bedrock' : y <= 66 ? 'stone' : y <= 69 ? 'dirt' : y === 70 ? 'grass_block[snowy=false]' : 'air'), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let n = 0;
  const S = 2 * r + 2, X = p.x - r - 1, Z = p.z - r - 1, diff = (x, y, z) => { const s = w.block(X + x, y, Z + z), s0 = base(y); if (y === 70 && idOf(s) === 'grass_block') return null; return s === s0 || (AIR.test(s) && s0 === 'air') ? null : s; };
  const layers = []; for (let y = -64; y < 200; y++) { let c = 0; for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) { const s = diff(x, y, z); if (!s || AIR.test(s)) continue; c++; lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); lo[2] = Math.min(lo[2], z); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); hi[2] = Math.max(hi[2], z); } layers.push(c); n += c; }
  if (!n) return console.log('empty', b);
  const above = layers.slice(70 + 64 + 1).reduce((a, c) => a + c, 0), ground = above > n * 0.25 && lo[1] < 74 && !/^(end_city|nether_fossil)$/.test(b); if (ground) { for (const i of [0, 2]) { lo[i] = Math.max(0, lo[i] - 2); hi[i] = Math.min(S - 1, hi[i] + 2); } lo[1] = Math.min(lo[1], 69); }
  const size = [0, 1, 2].map((i) => hi[i] - lo[i] + 1), t = encode(size, (x, y, z) => { const yy = y + lo[1], s = diff(x + lo[0], yy, z + lo[2]); return s || (ground && yy <= 70 && !(yy < 69 && lo[1] < 66) ? base(yy) : 'air'); }, {});
  fs.writeFileSync(path.join(out, `${b}.json`), t); console.log(b.padEnd(34), size.join('x').padEnd(13), `${n} blocks`, `${(t.length / 1024).toFixed(1)} kB`, ground ? 'on ground' : '');
}
if (what === 'structures' && fs.existsSync(path.join(IN, 'places-structuressea.json'))) for (const [b, p] of Object.entries(JSON.parse(fs.readFileSync(path.join(IN, 'places-structuressea.json'))))) places[b] = { ...p, world: 'world-structuressea' };
const [i, of] = (part || '0/1').split('/').map(Number);
Object.entries(places).filter(([b], k) => (only && only !== 'all' ? b === only : k % of === i)).forEach(([b, p]) => { try { if (what === 'biomes') biome(b); else structure(b, p, p.world); } catch (e) { console.log('FAIL', b, e.stack.slice(0, 300)); } });

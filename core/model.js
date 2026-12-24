// From the game's model files to plain faces. No drawing here, so it runs in tests too.
//
// A face is { p: [12 numbers, four corners], uv: [8, in texels], t: texture, n: direction it faces,
//             c: side it may be hidden by, i: tint or undefined, s: shaded?, g: glows? }
const DIRS = { d: [0, -1, 0], u: [0, 1, 0], n: [0, 0, -1], s: [0, 0, 1], w: [-1, 0, 0], e: [1, 0, 0] };
export const SIDES = Object.keys(DIRS);
const name = (v) => (Math.abs(v[1]) > 0.7 ? (v[1] < 0 ? 'd' : 'u') : Math.abs(v[2]) > Math.abs(v[0]) ? (v[2] < 0 ? 'n' : 's') : v[0] < 0 ? 'w' : 'e');
/** Corners of each side of a box in the order the texture runs: top left, bottom left, bottom right, top right. */
const CORNERS = {
  d: (a, b) => [a[0], a[1], b[2], a[0], a[1], a[2], b[0], a[1], a[2], b[0], a[1], b[2]], u: (a, b) => [a[0], b[1], a[2], a[0], b[1], b[2], b[0], b[1], b[2], b[0], b[1], a[2]],
  n: (a, b) => [b[0], b[1], a[2], b[0], a[1], a[2], a[0], a[1], a[2], a[0], b[1], a[2]], s: (a, b) => [a[0], b[1], b[2], a[0], a[1], b[2], b[0], a[1], b[2], b[0], b[1], b[2]],
  w: (a, b) => [a[0], b[1], a[2], a[0], a[1], a[2], a[0], a[1], b[2], a[0], b[1], b[2]], e: (a, b) => [b[0], b[1], b[2], b[0], a[1], b[2], b[0], a[1], a[2], b[0], b[1], a[2]],
};
const UV = { d: (a, b) => [a[0], 16 - b[2], b[0], 16 - a[2]], u: (a, b) => [a[0], a[2], b[0], b[2]], n: (a, b) => [16 - b[0], 16 - b[1], 16 - a[0], 16 - a[1]], s: (a, b) => [a[0], 16 - b[1], b[0], 16 - a[1]], w: (a, b) => [a[2], 16 - b[1], b[2], 16 - a[1]], e: (a, b) => [16 - b[2], 16 - b[1], 16 - a[2], 16 - a[1]] };

function turn(p, axis, deg, o = [8, 8, 8], scale = 1) {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), out = p.slice(), [i, j] = { x: [1, 2], y: [2, 0], z: [0, 1] }[axis];
  for (let k = 0; k < p.length; k += 3) { const a = (p[k + i] - o[i]) * scale, b = (p[k + j] - o[j]) * scale; out[k + i] = a * c - b * s + o[i]; out[k + j] = a * s + b * c + o[j]; }
  return out;
}
const normalOf = (p) => { const a = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], b = [p[9] - p[0], p[10] - p[1], p[11] - p[2]], n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n) || 1; return n.map((x) => x / l); };

export class Models {
  constructor(raw) { this.raw = raw; this.baked = new Map(); this.solid = new Set(raw.solid); }

  /** Everything a model says once its parents have been read. */
  resolve(id) { const textures = {}; let elements = null; for (let m = this.raw.models[id], n = id; m; n = m.p, m = this.raw.models[n]) { for (const [k, v] of Object.entries(m.t || {})) textures[k] ??= v; elements ??= m.e; if (n === 'item/generated' || m.p === 'builtin/generated') return { textures, flat: true }; } return { textures, elements: elements || [] }; }
  flat(id) { return !!this.resolve(id).flat; }

  faces(id, rx = 0, ry = 0, lock = 0, rz = 0) {
    const key = `${id} ${rx} ${ry} ${lock} ${rz}`; if (this.baked.has(key)) return this.baked.get(key);
    const { textures, elements = [] } = this.resolve(id), out = [];
    const tex = (t) => { for (let i = 0; t?.startsWith('#') && i < 9; i++) t = textures[t.slice(1)]; return t && !t.startsWith('#') ? t : null; };
    for (const e of elements) for (const [d, f] of Object.entries(e.f)) {
      const t = tex(f.t[0] === '#' || f.t.includes('/') ? f.t : `#${f.t}`); if (!t) continue;
      let p = CORNERS[d](e.a, e.b); const [u0, v0, u1, v1] = f.uv || UV[d](e.a, e.b);
      let uv = [u0, v0, u0, v1, u1, v1, u1, v0]; for (let r = (f.r || 0) / 90; r > 0; r--) uv = [...uv.slice(2), ...uv.slice(0, 2)];
      if (e.r) {
        const o = e.r.origin || [8, 8, 8];
        if (e.r.axis) { p = turn(p, e.r.axis, e.r.angle, o, e.r.rescale ? 1 / Math.cos((e.r.angle * Math.PI) / 180) : 1); } else for (const a of ['x', 'y', 'z']) if (e.r[a]) p = turn(p, a, e.r[a], o);
      }
      if (rx) p = turn(p, 'x', -rx); if (ry) p = turn(p, 'y', -ry); if (rz) p = turn(p, 'z', -rz);
      const n = normalOf(p), side = name(n), c = f.c && (() => { let q = DIRS[f.c].map((x) => x + 8); if (rx) q = turn(q, 'x', -rx); if (ry) q = turn(q, 'y', -ry); if (rz) q = turn(q, 'z', -rz); return name(q.map((x) => x - 8)); })();
      if (lock && (rx || ry)) uv = uv.flatMap((_, i) => (i % 2 ? [] : locked(side, p, i / 2)));
      out.push({ p: p.map((x) => x / 16), uv, t, n: side, nv: n, c, i: f.i, s: e.s !== 0, g: e.l ? 1 : 0 });
    }
    this.baked.set(key, out); return out;
  }

  /** Which models draw a block in some state. `state` is {facing: 'north', …}; missing ones take the default. */
  pick(id, state, seed = 0) {
    const s = this.raw.states[id]; if (!s) return [];
    const one = (list) => list[list.length > 1 ? seed % list.length : 0];
    if (s.v) { const hit = Object.entries(s.v).find(([k]) => !k || k.split(',').every((x) => { const [a, b] = x.split('='); return state[a] === b; })); return hit ? [one(hit[1])] : []; }
    const ok = (w) => (w.OR ? w.OR.some(ok) : w.AND ? w.AND.every(ok) : Object.entries(w).every(([k, v]) => { const no = String(v)[0] === '!', l = String(v).replace('!', '').split('|'); return l.includes(state[k]) !== no; }));
    return s.m.filter((p) => !p.w || ok(p.w)).map((p) => one(p.a));
  }
  has(id) { return !!this.raw.states[id]; }

  /** Faces of a block, with colours filled in. `colours` is {grass, foliage, dry_foliage, water}. */
  block(id, state = {}, { colours = PLAINS, seed = 0 } = {}) {
    const tints = this.tints(id, state), out = [];
    for (const m of this.pick(id, state, seed)) for (const f of this.faces(...m)) out.push(f.i === undefined ? f : { ...f, tint: colour(tints?.[f.i] ?? tints?.[0], colours) });
    return out;
  }
  tints(id, state) { const t = this.raw.tints; if (id === 'redstone_wire') return [t.redstone_wire[Number(state.power) || 0]]; if (t[id]) return t[id]; const k = Object.keys(state).sort().map((x) => `${x}=${state[x]}`).join(','); return t[`${id}[${k}]`]; }
  /** Parts drawn by code: [{shape, at: matrix}] */
  special(id, state = {}) { const s = this.raw.special[id]; if (!s) return []; const hit = Object.entries(s).find(([k]) => !k || k.split(',').every((x) => { const [a, b] = x.split('='); return state[a] === undefined || state[a] === b; })); return (hit?.[1] || []).map(([shape, ...at]) => ({ shape, at })); }
}
function locked(side, p, k) { const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2]; return { d: [x, 16 - z], u: [x, z], n: [16 - x, 16 - y], s: [x, 16 - y], w: [z, 16 - y], e: [16 - z, 16 - y] }[side]; }
export const PLAINS = { grass: 0x91bd59, foliage: 0x77ab2f, dry_foliage: 0xa17448, water: 0x3f76e4, potion: 0x385dc6 };
export const colour = (t, colours) => (typeof t === 'string' ? colours[t] ?? PLAINS[t] : t);

/** "oak_log[axis=y]" → ['oak_log', {axis: 'y'}] */
export function readState(s) { const i = s.indexOf('['); return i < 0 ? [s, {}] : [s.slice(0, i), Object.fromEntries(s.slice(i + 1, -1).split(',').map((x) => x.split('=')))]; }

/** The outline of a flat item, one texel thick, as the game builds it. `solid(x, y)` says where the picture is. */
export function extrude(w, h, solid) {
  const out = [], z0 = 7.5, z1 = 8.5, sx = 16 / w, sy = 16 / h, q = (p, uv, n, sheet) => out.push({ p: p.map((x) => x / 16), uv, n, nv: DIRS[n], s: true, sheet });
  q(CORNERS.s([0, 0, z0], [16, 16, z1]), [0, 0, 0, h, w, h, w, 0], 's', true); q(CORNERS.n([0, 0, z0], [16, 16, z1]), [w, 0, w, h, 0, h, 0, 0], 'n', true);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y)) continue; const a = [x * sx, 16 - (y + 1) * sy, z0], b = [(x + 1) * sx, 16 - y * sy, z1], uv = [x + 0.1, y + 0.1, x + 0.1, y + 0.9, x + 0.9, y + 0.9, x + 0.9, y + 0.1];
    if (!solid(x, y - 1)) q(CORNERS.u(a, b), uv, 'u'); if (!solid(x, y + 1)) q(CORNERS.d(a, b), uv, 'd'); if (!solid(x - 1, y)) q(CORNERS.w(a, b), uv, 'w'); if (!solid(x + 1, y)) q(CORNERS.e(a, b), uv, 'e');
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ scenes
const NEXT = { d: [0, -1, 0], u: [0, 1, 0], n: [0, 0, -1], s: [0, 0, 1], w: [-1, 0, 0], e: [1, 0, 0] };
const hash = (x, y, z) => { let h = Math.imul(x, 3129871) ^ Math.imul(z, 116129781) ^ y; h = Math.imul(h ^ (h >>> 15), 42317861); return (h ^ (h >>> 13)) >>> 0; };
const FLUID = { water: ['block/water_still', 'block/water_flow'], lava: ['block/lava_still', 'block/lava_flow'] };
const WET = /^(kelp|kelp_plant|seagrass|tall_seagrass|bubble_column)$/;

/** Read a scene file: {s: [x, y, z], p: palette, b: run-length text}. */
export function readScene(j) {
  const [sx, sy, sz] = j.s, ids = new Uint16Array(sx * sy * sz); let i = 0;
  for (let k = 0; k < j.b.length;) { let id = j.b.charCodeAt(k++) - 40, n = 0, c; if (id >= 86) { id = 86 + (id - 86) * 86 + j.b.charCodeAt(k++) - 40; } while (k < j.b.length && (c = j.b.charCodeAt(k)) < 40) { n = n * 5 + (c - 35); k++; } ids.fill(id, i, i += n + 1); }
  return { ...j, sx, sy, sz, ids };
}
/** All visible faces of a scene, with soft shadows in the corners. Calls face(f, x, y, z, light) for each. */
export function sceneFaces(models, sc, { colours = PLAINS, face, special, top = sc.sy }) {
  const { sx, sz, ids } = sc, sy = Math.min(top, sc.sy), at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? -1 : ids[(y * sz + z) * sx + x]);
  const P = sc.p.map((s) => { const [id, st] = readState(s), fluid = id === 'lava' ? 'lava' : id === 'water' || st.waterlogged === 'true' || WET.test(id) ? 'water' : null; return { id, st, fluid, level: id === 'water' || id === 'lava' ? Number(st.level) || 0 : 0, air: /^(air|cave_air|void_air)$/.test(id), solid: models.solid.has(id) && !/leaves/.test(id), glassy: /glass|^ice$|frosted_ice|slime_block|honey_block/.test(id), leaves: /leaves/.test(id), cache: new Map() }; });
  const solid = (x, y, z) => { const i = at(x, y, z); return i >= 0 && P[i].solid; };
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const b = P[ids[(y * sz + z) * sx + x]]; if (b.air) continue;
    const hidden = (d) => { const [a, c, e] = NEXT[d], n = at(x + a, y + c, z + e); if (n < 0) return d === 'd' && !sc.whole; const o = P[n]; return o.solid || (b.glassy && o.id === b.id) || (b.leaves && o.leaves); };
    if (b.solid && SIDES.every(hidden)) continue;
    if (!FLUID[b.id]) {
      const seed = hash(x, y, z); let list = b.cache.get(seed & 15); if (!list) b.cache.set(seed & 15, (list = models.block(b.id, b.st, { colours, seed: seed & 15 })));
      for (const f of list) { if (f.c && hidden(f.c)) continue; face(f, x, y, z, f.s && f.c ? corners(f, x, y, z) : null); }
      if (special) for (const p of models.special(b.id, b.st)) special(p, x, y, z);
    }
    if (b.fluid) liquid(b, x, y, z);
  }
  function corners(f, x, y, z) {
    const n = NEXT[f.n], out = [];
    for (let k = 0; k < 4; k++) {
      const q = [0, 1, 2].map((i) => (n[i] ? n[i] : f.p[k * 3 + i] > 0.5 ? 1 : -1)), t = [0, 1, 2].filter((i) => !n[i]);
      const a = [...q], b = [...q]; a[t[0]] = 0; b[t[1]] = 0;
      const o = [a, b].map((v) => solid(x + v[0], y + v[1], z + v[2])), c = solid(x + q[0], y + q[1], z + q[2]);
      out.push(1 - (o[0] && o[1] ? 3 : o[0] + o[1] + c) * 0.17);
    }
    return out;
  }
  function liquid(b, x, y, z) {
    const same = (n) => n >= 0 && P[n].fluid === b.fluid, above = same(at(x, y + 1, z)), top = above ? 1 : b.level ? Math.max(0.12, (8 - b.level) / 9) : 8 / 9, tint = b.fluid === 'water' ? colours.water : undefined, [still, flow] = FLUID[b.fluid];
    for (const d of SIDES) {
      const [a, c, e] = NEXT[d], n = at(x + a, y + c, z + e); if (same(n) || (d === 'd' && n < 0 && !sc.whole) || (d !== 'u' && n >= 0 && P[n].solid)) continue; if (d === 'u' && above) continue;
      const p = CORNERS[d]([0, 0, 0], [16, top * 16, 16]).map((q) => q / 16), side = d !== 'u' && d !== 'd';
      face({ p, uv: side ? [0, 16 - top * 16, 0, 16, 16, 16, 16, 16 - top * 16] : [0, 0, 0, 16, 16, 16, 16, 0], t: side ? flow : still, n: d, nv: DIRS[d], tint, s: true, wet: b.fluid === 'water' }, x, y, z, null);
    }
  }
}

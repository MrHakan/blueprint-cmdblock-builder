// Draws blocks, items, mobs and pieces of the world with the game's own models. WebGL 2, no library.
import { Models, readScene, readState, sceneFaces, extrude, PLAINS, colour } from '../core/model.js';
import { loadFile } from '../core/data.js';

const SHADE = { u: 1, d: 0.5, n: 0.8, s: 0.8, w: 0.6, e: 0.6 };
const L = [[0.16, 0.81, -0.57], [-0.16, 0.81, 0.57]];
const lit = (n) => Math.min(1, 0.42 + 0.62 * L.reduce((s, l) => s + Math.max(0, l[0] * n[0] + l[1] * n[1] + l[2] * n[2]), 0));
const url = (p) => new URL(`../assets/3d/${p}`, import.meta.url).href;
const picture = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error(`Could not load ${src}`)); im.src = src; });

// ------------------------------------------------------------------------------- what every viewer shares
let shared = null;
/** Models, texture sheet and mob shapes. Loaded the first time something is shown. */
export function stock() {
  return (shared ??= (async () => {
    const [raw, sheet, moving] = await Promise.all([loadFile('3d/models.json'), picture(url('sheet.png')), picture(url('moving.png'))]);
    const c = document.createElement('canvas'); c.width = sheet.width; c.height = sheet.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(sheet, 0, 0);
    const film = document.createElement('canvas'); film.width = moving.width; film.height = moving.height; film.getContext('2d', { willReadFrequently: true }).drawImage(moving, 0, 0);
    return { models: new Models(raw), raw, sheet, canvas: c, ctx: g, film, pixels: g.getImageData(0, 0, c.width, c.height).data };
  })().catch((e) => { shared = null; throw e; }));
}
/** Where a texture sits on the sheet: x, y, width, height in texels, and 1 = see-through. */
const spot = (raw, t) => { const s = raw.sprites[t]; if (!s) return null; const big = s.length > 3; return { x: s[0] * 16, y: s[1] * 16, f: s[2] || 0, w: big ? s[3] : 16, h: big ? s[4] : 16 }; };

// ------------------------------------------------------------------------------- collecting faces
export class Mesh {
  constructor() { this.parts = new Map(); this.lo = [1e9, 1e9, 1e9]; this.hi = [-1e9, -1e9, -1e9]; this.moving = new Set(); }
  /** `full` textures have no holes, so their edges are never cut away. */
  part(tex, blend, both, full) { const k = `${tex}|${blend ? 1 : 0}|${both ? 1 : 0}|${full ? 1 : 0}`; if (!this.parts.has(k)) this.parts.set(k, { tex, blend, both, full, v: [], n: 0 }); return this.parts.get(k); }
  /** Four corners, texture places from 0 to 1, a colour and light per corner. */
  quad(part, p, uv, rgb, light, measure = true) {
    const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
    for (let k = 0; k < 4; k++) { const l = light[k] ?? light[0]; part.v.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], uv[k * 2], uv[k * 2 + 1], (r * l) / 255, (g * l) / 255, (b * l) / 255); if (measure) for (let i = 0; i < 3; i++) { const x = p[k * 3 + i]; if (x < this.lo[i]) this.lo[i] = x; if (x > this.hi[i]) this.hi[i] = x; } }
    part.n++;
  }
}
const move = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const shift = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const times = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };

function addFace(mesh, S, f, at, ao) {
  const s = spot(S.raw, f.t); if (!s) return; const W = S.sheet.width, H = S.sheet.height, sx = s.w / 16, sy = s.h / 16, e = 0.02;
  if (S.raw.frames[f.t]) mesh.moving.add(f.t);
  const uv = []; for (let k = 0; k < 8; k += 2) { const u = Math.max(e, Math.min(s.w - e, f.uv[k] * sx)), v = Math.max(e, Math.min(s.h - e, f.uv[k + 1] * sy)); uv.push((s.x + u) / W, (s.y + v) / H); }
  let p = f.p; if (at) { p = []; for (let k = 0; k < 12; k += 3) p.push(...move(at, f.p[k], f.p[k + 1], f.p[k + 2])); if (turnsOver(at)) { p = [3, 2, 1, 0].flatMap((k) => p.slice(k * 3, k * 3 + 3)); uv.reverse(); for (let k = 0; k < 8; k += 2) [uv[k], uv[k + 1]] = [uv[k + 1], uv[k]]; ao = ao && [...ao].reverse(); } }
  const l = f.g || !f.s ? 1 : at && at[15] === 1 && at[0] !== 1 ? lit(rotate(at, f.nv)) : SHADE[f.n]; mesh.quad(mesh.part('sheet', s.f & 1, f.wet, !s.f), p, uv, f.tint ?? 0xffffff, ao ? ao.map((a) => a * l) : [l], !f.sheet);
}
/** Mirrored, so that front and back trade places? */
const turnsOver = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
const rotate = (m, n) => { const v = [m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]], l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

/** Shapes the game draws with code. Numbers are packed as thousandths and 1/4096 of the texture. */
function addShape(mesh, shape, at) {
  for (const m of shape.m) {
    const part = mesh.part(m.t || 'white', m.b, true);
    for (let i = 0; i + 20 <= m.v.length; i += 20) {
      const p = [], uv = []; for (let k = 0; k < 4; k++) { const o = i + k * 5; let q = [m.v[o] / 1000, m.v[o + 1] / 1000, m.v[o + 2] / 1000]; if (at) q = move(at, ...q); p.push(...q); uv.push(m.v[o + 3] / 4096, m.v[o + 4] / 4096); }
      const a = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], b = [p[9] - p[0], p[10] - p[1], p[11] - p[2]], n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n) || 1;
      mesh.quad(part, p, uv, m.c ?? 0xffffff, [m.g ? 1 : lit(n.map((x) => x / l))]);
    }
  }
}

// ------------------------------------------------------------------------------- things to show
const HALVES = { upper: 1, lower: -1 }, STEP = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
/** A block as it stands in the world. Doors, beds and tall plants come with their other half. */
export async function blockMesh(id, state, { colours } = {}) {
  const S = await stock(), mesh = new Mesh(); if (!S.models.has(id)) return null;
  const put = async (st, x, y, z) => {
    const text = `${id}[${Object.entries(st).map((e) => e.join('=')).join(',')}]`, special = []; const at = shift(x, y, z);
    sceneFaces(S.models, { sx: 1, sy: 1, sz: 1, p: [text], ids: [0], whole: true }, { colours, face: (f, a, b, c, ao) => addFace(mesh, S, f, at, ao), special: (p) => special.push(p) });
    if (special.length) { const { shapes } = await loadFile('3d/entities.json'); for (const p of special) addShape(mesh, shapes[p.shape], times(at, p.at)); }
  };
  await put(state, 0, 0, 0);
  if (HALVES[state.half] && !/trapdoor|stairs/.test(id)) await put({ ...state, half: state.half === 'upper' ? 'lower' : 'upper' }, 0, -HALVES[state.half], 0);
  if (state.part && STEP[state.facing]) { const [a, b] = STEP[state.facing], s = state.part === 'foot' ? 1 : -1; await put({ ...state, part: state.part === 'foot' ? 'head' : 'foot' }, a * s, 0, b * s); }
  return mesh;
}
function flatItem(mesh, S, layers, tints, colours, at) {
  layers.forEach((t, i) => {
    const s = spot(S.raw, t); if (!s) return; const solid = (x, y) => x >= 0 && y >= 0 && x < s.w && y < s.h && S.pixels[((s.y + y) * S.sheet.width + s.x + x) * 4 + 3] > 25, tint = tints?.[i] === undefined ? undefined : colour(tints[i], colours);
    for (const f of extrude(s.w, s.h, solid)) addFace(mesh, S, { ...f, uv: f.uv.map((u, k) => (u * 16) / (k % 2 ? s.h : s.w)), t, tint, s: true }, i ? times(at || shift(0, 0, 0), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 + i * 0.012, 0, 0, 0, -i * 0.006, 1]) : at);
  });
}
export async function itemMesh(id, { colours = PLAINS, at = null, into = null } = {}) {
  const S = await stock(), list = S.raw.items[id], mesh = into || new Mesh(); if (!list) return null;
  for (const p of list) {
    const m = p.at ? (at ? times(at, p.at) : p.at) : at;
    if (p.special !== undefined) { const { shapes } = await loadFile('3d/entities.json'); if (shapes[p.special]) addShape(mesh, shapes[p.special], m); continue; }
    const r = S.models.resolve(p.model);
    if (r.flat) flatItem(mesh, S, Object.keys(r.textures).filter((k) => /^layer\d/.test(k)).sort().map((k) => r.textures[k]), p.tints, colours, m);
    else for (const f of S.models.faces(p.model)) addFace(mesh, S, f.i === undefined ? f : { ...f, tint: colour(p.tints?.[f.i] ?? 0xffffff, colours) }, m);
  }
  return mesh;
}
/** Mobs that are only an item or a block in the game, and what they are shown with here. */
const AS_ITEM = { egg: 'egg', ender_pearl: 'ender_pearl', experience_bottle: 'experience_bottle', eye_of_ender: 'ender_eye', fireball: 'fire_charge', small_fireball: 'fire_charge', firework_rocket: 'firework_rocket', snowball: 'snowball', splash_potion: 'splash_potion', lingering_potion: 'lingering_potion', ice_ball: 'ice_ball', item: 'diamond', item_display: 'diamond_sword', ominous_item_spawner: 'ominous_trial_key', painting: 'painting' };
const AS_BLOCK = { falling_block: 'sand', block_display: 'grass_block', item_frame: 'item_frame', glow_item_frame: 'glow_item_frame' };
export const UNSEEN = { area_effect_cloud: 'An area effect cloud is only visible as particles.', interaction: 'An interaction entity is invisible. Players can only click it.', marker: 'A marker is invisible and only has a position.', text_display: 'A text display shows floating text.' };
export const STAND_IN = { item: 'Shown with a diamond.', item_display: 'Shown with a diamond sword.', block_display: 'Shown with a grass block.', falling_block: 'Shown with sand.' };
export async function entityMesh(id, { baby } = {}) {
  if (AS_ITEM[id]) return itemMesh(AS_ITEM[id]); if (AS_BLOCK[id]) return blockMesh(AS_BLOCK[id], AS_BLOCK[id] === 'grass_block' ? { snowy: 'false' } : { map: 'false' });
  const [{ entities }, S] = await Promise.all([loadFile('3d/entities.json'), stock()]), s = entities[baby ? `${id}#baby` : id]; if (!s) return null;
  const mesh = new Mesh(); addShape(mesh, s);
  for (const b of s.blocks || []) { const [block, st] = readState(b.block); for (const f of S.models.block(block, st)) addFace(mesh, S, f, b.at); for (const p of S.models.special(block, st)) addShape(mesh, (await loadFile('3d/entities.json')).shapes[p.shape], times(b.at, p.at)); }
  return mesh;
}
export const hasBaby = async (id) => !!(await loadFile('3d/entities.json')).entities[`${id}#baby`];
/** A picture with thickness, for effects. */
export async function pictureMesh(src) {
  const im = await picture(src), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const px = g.getImageData(0, 0, im.width, im.height).data;
  const mesh = new Mesh(), part = mesh.part(`url:${src}`, false, false);
  for (const f of extrude(im.width, im.height, (x, y) => x >= 0 && y >= 0 && x < im.width && y < im.height && px[(y * im.width + x) * 4 + 3] > 25)) mesh.quad(part, f.p, f.uv.map((u, k) => u / (k % 2 ? im.height : im.width)), 0xffffff, [SHADE[f.n]]);
  return mesh;
}
export async function sceneMesh(kind, id, { top } = {}) {
  const [S, j] = await Promise.all([stock(), loadFile(`3d/${kind}/${id}.json`)]), sc = readScene(j), mesh = new Mesh(), later = [];
  sceneFaces(S.models, sc, { colours: { ...PLAINS, ...j.c }, top, face: (f, x, y, z, ao) => addFace(mesh, S, f, shift(x, y, z), ao), special: (p, x, y, z) => later.push([p, shift(x, y, z)]) });
  if (later.length) { const { shapes } = await loadFile('3d/entities.json'); for (const [p, at] of later) addShape(mesh, shapes[p.shape], times(at, p.at)); }
  mesh.scene = sc; return mesh;
}
/** Blocks at given places: Map of "x,y,z" → block. The middle of block 0 is at 0. Needs what `stock` and entities.json hold. */
export function gridMesh(grid, S, shapes) {
  const at = [...grid.keys()].map((k) => k.split(',').map(Number)), mesh = new Mesh(); if (!at.length) return mesh;
  const lo = [0, 1, 2].map((i) => Math.min(...at.map((p) => p[i]))), [sx, sy, sz] = [0, 1, 2].map((i) => Math.max(...at.map((p) => p[i])) - lo[i] + 1), ids = new Uint16Array(sx * sy * sz), p = ['air'], known = new Map();
  let n = 0; for (const text of grid.values()) { if (!known.has(text)) known.set(text, p.push(text) - 1); const [x, y, z] = at[n++]; ids[((y - lo[1]) * sz + z - lo[2]) * sx + x - lo[0]] = known.get(text); }
  sceneFaces(S.models, { sx, sy, sz, p, ids, whole: true }, { face: (f, x, y, z, ao) => addFace(mesh, S, f, shift(x + lo[0] - 0.5, y + lo[1], z + lo[2] - 0.5), ao), special: (q, x, y, z) => addShape(mesh, shapes[q.shape], times(shift(x + lo[0] - 0.5, y + lo[1], z + lo[2] - 0.5), q.at)) });
  return mesh;
}

// ------------------------------------------------------------------------------- the canvas
const VS = `#version 300 es
in vec3 p; in vec2 t; in vec4 c; uniform mat4 m, w; uniform vec3 eye; centroid out vec2 uv; centroid out vec4 col; out float far;
void main() { vec4 at = w * vec4(p, 1.); gl_Position = m * at; uv = t; col = c; far = distance(at.xyz, eye); }`;
const FS = `#version 300 es
precision highp float; centroid in vec2 uv; centroid in vec4 col; in float far; uniform sampler2D s; uniform float blend; uniform vec4 fog, tint, over; uniform float fogEnd; out vec4 o;
void main() { vec4 c = texture(s, uv); if (blend > -.5 && c.a < (blend > .5 ? .01 : .4)) discard; vec3 k = mix(c.rgb / max(c.a, .001) * col.rgb * tint.rgb, over.rgb, over.a); if (fogEnd > 0.) k = mix(k, fog.rgb, smoothstep(fogEnd * .45, fogEnd, far) * fog.a); float a = blend > .5 ? c.a * col.a * tint.a : 1.; o = vec4(k * a, a); }`;

export class Viewer {
  /** @param opts.spin turn slowly until someone takes hold of it */
  constructor(canvas, { spin = true, fixed = null, onDraw = null } = {}) {
    Object.assign(this, { canvas, fixed, onDraw, yaw: 0.6, pitch: 0.42, zoom: 1, pan: [0, 0], textures: new Map(), parts: [], tick: 0 });
    this.spin = spin && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false })); if (!gl) return;
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; }, pr = (this.program = gl.createProgram());
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); ['p', 't', 'c'].forEach((n, i) => gl.bindAttribLocation(pr, i, n)); gl.linkProgram(pr);
    this.u = Object.fromEntries(['m', 'w', 'eye', 's', 'blend', 'fog', 'fogEnd', 'tint', 'over'].map((n) => [n, gl.getUniformLocation(pr, n)]));
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.textures.clear(); if (this.film) this.film.restore(); else if (this.mesh) this.show(this.mesh, { keep: true }); });
    if (!fixed) this.controls(); new ResizeObserver(() => this.draw()).observe(canvas);
    let last = 0; const step = (now) => { this.raf = requestAnimationFrame(step); if (!canvas.isConnected || !canvas.offsetParent || document.hidden) { last = now; return; } const dt = Math.min(60, now - last); last = now; if (this.film?.step(dt)) this.dirty = true; if (this.spin && !this.held && this.mesh) { this.yaw += dt * 0.00035; this.dirty = true; } if (now - this.tick > 100) { this.tick = now; if (this.animate(now)) this.dirty = true; } if (this.dirty) { this.dirty = false; this.paint(); } }; this.raf = requestAnimationFrame(step);
  }
  get ok() { return !!this.gl; }
  controls() {
    const c = this.canvas, held = new Map(); let pinch = 0;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); held.set(e.pointerId, [e.clientX, e.clientY]); this.held = true; this.spin = false; pinch = 0; });
    c.addEventListener('pointermove', (e) => {
      const was = held.get(e.pointerId); if (!was) return; const dx = e.clientX - was[0], dy = e.clientY - was[1]; held.set(e.pointerId, [e.clientX, e.clientY]);
      if (held.size === 2) { const [a, b] = [...held.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoom = Math.max(0.4, Math.min(12, (this.zoom * d) / pinch)); pinch = d; } else if (e.shiftKey || e.buttons === 4 || e.buttons === 2) { this.pan[0] += dx; this.pan[1] += dy; } else { this.yaw -= dx * 0.009; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dy * 0.008)); }
      this.draw();
    });
    const up = (e) => { held.delete(e.pointerId); this.held = held.size > 0; pinch = 0; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.4, Math.min(12, this.zoom * Math.exp(-e.deltaY * 0.0015))); this.draw(); }, { passive: false });
    c.addEventListener('dblclick', () => { this.reset(); this.draw(); });
    c.addEventListener('keydown', (e) => { const k = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key]; if (k) { this.spin = false; this.yaw += k[0]; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + k[1])); } else if (e.key === '+' || e.key === '=') this.zoom = Math.min(12, this.zoom * 1.2); else if (e.key === '-') this.zoom = Math.max(0.4, this.zoom / 1.2); else return; e.preventDefault(); this.draw(); });
  }
  reset({ yaw = 0.6, pitch = 0.42 } = {}) { this.yaw = yaw; this.pitch = pitch; this.zoom = 1; this.pan = [0, 0]; }
  draw() { this.dirty = true; }

  async show(mesh, { keep = false, yaw, pitch } = {}) {
    if (!this.gl) return; const S = await stock(); this.film?.stop(); this.film = null; if (!keep) this.reset({ yaw, pitch });
    this.drop(this.parts); this.mesh = mesh; this.parts = []; this.moving = mesh ? [...mesh.moving].map((t) => ({ t, at: spot(S.raw, t), f: S.raw.frames[t], last: -1 })) : [];
    if (mesh) this.parts = this.upload(mesh, S); this.draw(); return Promise.all(this.parts.map((p) => p.tex.ready));
  }
  /** Gives the pictures back to the graphics card. They are loaded again when something needs them. */
  free() { for (const t of this.textures.values()) this.gl.deleteTexture(t.id); this.textures.clear(); }
  drop(parts) { const gl = this.gl; for (const p of parts) { gl.deleteVertexArray(p.vao); gl.deleteBuffer(p.buf); gl.deleteBuffer(p.idx); } }
  /** Puts a mesh on the graphics card. See-through parts come last. */
  upload(mesh, S, usage) {
    const gl = this.gl, out = [];
    for (const p of mesh.parts.values()) {
      const vao = gl.createVertexArray(), buf = gl.createBuffer(), idx = gl.createBuffer(), n = p.n, ix = n * 4 > 65535 ? new Uint32Array(n * 6) : new Uint16Array(n * 6);
      for (let i = 0; i < n; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p.v), usage || gl.STATIC_DRAW);
      [[0, 3, 0], [1, 2, 12], [2, 3, 20]].forEach(([a, size, off]) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, 32, off); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
      out.push({ vao, buf, idx, v: usage ? new Float32Array(p.v) : null, count: n * 6, type: ix instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, blend: p.blend, both: p.both, full: p.full, tex: this.texture(p.tex, S) });
    }
    return out.sort((a, b) => (a.blend ? 1 : 0) - (b.blend ? 1 : 0));
  }
  texture(name, S) {
    if (this.textures.has(name)) return this.textures.get(name);
    const gl = this.gl, o = { id: gl.createTexture() }; this.textures.set(name, o);
    const fill = (im, mips) => { gl.bindTexture(gl.TEXTURE_2D, o.id); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); if (mips) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4); gl.generateMipmap(gl.TEXTURE_2D); } gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.NEAREST_MIPMAP_LINEAR : gl.NEAREST); this.draw(); };
    if (name === 'sheet') { fill(S.canvas, true); o.ready = null; } else if (name === 'white') { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.fillStyle = '#ccd2ff'; g.fillRect(0, 0, 1, 1); fill(c); } else { const c = document.createElement('canvas'); c.width = c.height = 1; fill(c); o.ready = picture(name.startsWith('url:') ? name.slice(4) : url(name === 'particles' ? 'particles.png' : `skin/${name}.png`)).then((im) => fill(im, false), () => {}); }
    return o;
  }
  /** Water, lava, fire: put the next frame on the sheet. */
  animate(now) {
    if (!this.moving?.length || !shared || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const gl = this.gl, t = this.textures.get('sheet'); if (!t) return false; let any = false;
    shared.then((S) => {
      const g = S.film.getContext('2d', { willReadFrequently: true });
      for (const m of this.moving) {
        const [x, y, frames, time] = m.f, tick = Math.floor(now / 50); let i;
        if (typeof frames === 'number') i = Math.floor(tick / time) % frames; else { const all = frames.reduce((n, f) => n + f[1], 0); let r = tick % all; i = frames.find((f) => (r -= f[1]) < 0)?.[0] ?? 0; }
        if (i === m.last) continue; m.last = i; any = true;
        gl.bindTexture(gl.TEXTURE_2D, t.id); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, m.at.x, m.at.y, gl.RGBA, gl.UNSIGNED_BYTE, g.getImageData(x, y + i * m.at.h, m.at.w, m.at.h));
      }
      if (any) { gl.generateMipmap(gl.TEXTURE_2D); this.draw(); }
    });
    return false;
  }

  /** @returns the matrix that puts the world on the canvas, and where the eye is */
  camera(W, H) {
    if (this.fixed) return look(this.fixed.eye, this.fixed.yaw, this.fixed.pitch, this.fixed.fov || 1.2, W / H, 0.05, 400);
    const { lo, hi } = this.mesh, mid = lo.map((x, i) => (x + hi[i]) / 2), size = lo.map((x, i) => hi[i] - x), fov = 0.5, r = Math.max(0.4, Math.hypot(...size) / 2), cp = Math.cos(this.pitch), dir = [Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp];
    // as close as the corners allow
    let need = 0; const right = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)], up = [-Math.sin(this.yaw) * Math.sin(this.pitch), cp, -Math.cos(this.yaw) * Math.sin(this.pitch)], tan = Math.tan(fov / 2);
    if (!this.film && (this.spin || this.held || this.near === undefined || this.nearOf !== this.mesh)) { this.nearOf = this.mesh; for (let a = 0; a < 6.3; a += 0.5) for (let k = 0; k < 8; k++) { const q = [0, 1, 2].map((i) => ((k >> i) & 1 ? 0.5 : -0.5) * size[i]), rx = q[0] * Math.cos(a) - q[2] * Math.sin(a), rz = q[0] * Math.sin(a) + q[2] * Math.cos(a), v = q[1] * Math.cos(0.42) - rz * Math.sin(0.42), z = q[1] * Math.sin(0.42) + rz * Math.cos(0.42); need = Math.max(need, z + Math.abs(rx) / (tan * Math.min(1, W / H) ** 0 * (W / H)), z + Math.abs(v) / tan); } this.near = need * 1.08; }
    if (this.film) { const at = this.film.home; if (!at.near || at.wide !== W / H) { const [cy, sy, cq, sq] = [Math.cos(at.yaw), Math.sin(at.yaw), Math.cos(at.pitch), Math.sin(at.pitch)]; let far = 0; for (let k = 0; k < 8; k++) { const q = [0, 1, 2].map((i) => ((k >> i) & 1 ? 0.5 : -0.5) * size[i]), x = q[0] * cy - q[2] * sy, b = q[0] * sy + q[2] * cy; far = Math.max(far, b * cq + q[1] * sq + Math.max(Math.abs(x) / (tan * (W / H)), Math.abs(q[1] * cq - b * sq) / tan / 0.92)); } at.near = far * 1.04; at.wide = W / H; } this.near = at.near; }
    const d = Math.max(this.near, this.film ? 0 : r * 0.6) / this.zoom, per = (2 * d * tan) / H, eye = mid.map((x, i) => x + dir[i] * d - right[i] * this.pan[0] * per + up[i] * this.pan[1] * per);
    return look(eye, this.yaw, this.pitch, fov, W / H, this.film ? 0.2 : Math.max(0.02, d - r * 2.5), d + r * 2.5);
  }
  /** Where the next parts go and what colour falls on them. */
  place(at = HERE, tint = PLAIN, over = NONE) { const gl = this.gl; gl.uniformMatrix4fv(this.u.w, false, at); gl.uniform4fv(this.u.tint, tint); gl.uniform4fv(this.u.over, over); }
  stamp(p, faded = false) {
    const gl = this.gl, blend = p.blend || faded; gl.uniform1f(this.u.blend, blend ? 1 : p.full ? -1 : 0); if (blend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND); gl.depthMask(!blend || (p.both && !faded)); if (p.both) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
    gl.bindTexture(gl.TEXTURE_2D, p.tex.id); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.count, p.type, 0);
  }
  paint() {
    const { gl, canvas: c } = this; if (!gl || this.lost || !this.mesh) return; const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr); if (!W || !H) return;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const { m, eye } = this.camera(W, H); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.u.m, false, m); gl.uniform3fv(this.u.eye, eye); gl.uniform1i(this.u.s, 0); const fog = this.fixed?.fog; gl.uniform4fv(this.u.fog, fog || [0, 0, 0, 0]); gl.uniform1f(this.u.fogEnd, fog ? this.fixed.far || 40 : 0); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.place();
    if (this.film) this.film.paint({ m, eye, W, H, dpr }); else for (const p of this.parts) this.stamp(p);
    gl.depthMask(true); gl.bindVertexArray(null); this.onDraw?.();
  }
}
const HERE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], PLAIN = [1, 1, 1, 1], NONE = [0, 0, 0, 0];
/** A perspective view from `eye`. Yaw 0 looks north, pitch goes down. */
function look(eye, yaw, pitch, fov, aspect, near, far) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), r = [cy, 0, -sy], u = [-sy * sp, cp, -cy * sp], b = [sy * cp, sp, cy * cp], f = 1 / Math.tan(fov / 2), dot = (a) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2];
  const V = [r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -dot(r), -dot(u), -dot(b), 1], P = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  return { m: times(P, V), eye };
}

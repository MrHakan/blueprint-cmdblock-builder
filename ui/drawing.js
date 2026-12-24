// The build, drawn block by block with the game's own textures. Orthographic, so each face is one
// affine transform and the 2D canvas is all it takes.
import { h, clear } from './dom.js';
import { FACINGS } from '../core/layout.js';

const V = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const TITLES = { command_block: 'Impulse', chain_command_block: 'Chain', repeating_command_block: 'Repeating' };
const METHOD = { chain: 'Chain of blocks', 'fill-clock': 'Fill clock', relay: 'Redstone relay', manual: 'Wired by hand' };

export class Drawing {
  constructor(root, { onPick, onFacing, onWrap }) {
    Object.assign(this, { onPick, yaw: -0.62, pitch: 0.62, zoom: 1, pan: [0, 0], images: new Map(), frame: 0 });
    this.canvas = h('canvas', { role: 'img', 'aria-label': 'Drawing of the build' });
    this.label = h('div', { class: 'blabel', hidden: true });
    this.facing = h('div', { class: 'compass', role: 'group', 'aria-label': 'Build direction' }, FACINGS.map((f) => h('button', { 'data-f': f, title: `Build towards the ${f}`, onclick: () => onFacing(f) }, f[0].toUpperCase())));
    this.wrap = h('input', { type: 'number', min: '2', max: '64', step: '1', title: 'From 2 to 64. Leave it empty for one long row', 'aria-label': 'Start a new row after this many blocks', oninput: () => { const n = parseInt(this.wrap.value, 10); if (!(n < 2 || n > 64)) onWrap(n || 0); }, onchange: () => { const n = parseInt(this.wrap.value, 10), good = n ? Math.min(64, Math.max(2, n)) : 0; this.wrap.value = good || ''; onWrap(good); } });
    this.block = h('dl', { class: 'titleblock' });
    this.empty = h('p', { class: 'dempty' }, 'Your build is drawn here. Add a heading such as # Controller and a command under it.');
    root.append(this.canvas, this.empty, this.label, h('div', { class: 'dtools' }, h('div', { class: 'tool' }, h('span', {}, 'Build towards'), this.facing), h('label', { class: 'tool fold' }, h('span', {}, 'New row after'), this.wrap, h('span', {}, 'blocks'))), this.block);
    const c = this.canvas; let last = null, moved = 0;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY, e.shiftKey || e.button === 1]; moved = 0; });
    c.addEventListener('pointermove', (e) => {
      if (last) { const dx = e.clientX - last[0], dy = e.clientY - last[1]; moved += Math.abs(dx) + Math.abs(dy); if (last[2]) { this.pan[0] += dx; this.pan[1] += dy; } else { this.yaw += dx * 0.01; this.pitch = Math.max(0.12, Math.min(1.5, this.pitch + dy * 0.008)); } last = [e.clientX, e.clientY, last[2]]; this.draw(); } else this.hover(e);
    });
    c.addEventListener('pointerup', (e) => { const click = last && moved < 5; last = null; if (click) { const b = this.hit(e); if (b?.line !== undefined) this.onPick(b); } });
    c.addEventListener('pointercancel', () => { last = null; });
    c.addEventListener('pointerleave', () => { this.over = null; this.label.hidden = true; this.draw(); });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.3, Math.min(5, this.zoom * Math.exp(-e.deltaY * 0.0015))); this.draw(); }, { passive: false });
    c.addEventListener('dblclick', () => { this.zoom = 1; this.pan = [0, 0]; this.yaw = -0.62; this.pitch = 0.62; this.draw(); });
    new ResizeObserver(() => this.draw()).observe(root);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => { if (document.hidden || !this.plan?.blocks.length) return; this.frame = (this.frame + 1) % 4; this.draw(); }, 500);
  }

  image(name) {
    let im = this.images.get(name);
    if (!im) { im = new Image(); im.onload = () => this.draw(); im.onerror = () => { im.broken = true; }; im.src = `assets/blocks/${name}.png`; this.images.set(name, im); }
    return im.complete && im.naturalWidth && !im.broken ? im : null;
  }

  show(plan, { name, v, length, facing, wrap }) {
    this.plan = plan; this.spot = v.oneCommand ? 'paste here' : v.setblock ? 'stand here' : '';
    [...this.facing.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === facing)));
    if (document.activeElement !== this.wrap) this.wrap.value = wrap || '';
    this.wrap.placeholder = 'off'; this.wrap.closest('label').hidden = !v.chains;
    const n = plan.blocks.filter((b) => b.command).length, s = plan.size, row = (k, x) => [h('dt', {}, k), h('dd', {}, x)];
    this.empty.hidden = plan.blocks.length > 0; this.block.hidden = !plan.blocks.length;
    clear(this.block, row('Project', name || 'Untitled'), row('For', `Java ${v.id}`), row('Method', METHOD[v.method]), row('Size', `${s.x} × ${s.y} × ${s.z}`), row('Blocks', `${n} command${n === 1 ? '' : 's'}`), row('Length', length ? `${length.toLocaleString('en')} chars` : 'n/a'));
    this.draw();
  }
  select(line) { if (line !== this.line) { this.line = line; this.draw(); } }

  axes() {
    const { yaw, pitch } = this, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fwd = [sy * cp, -sp, -cy * cp];               // where the camera looks
    const right = [cy, 0, sy], up = cross(right, fwd);
    return { fwd, right, up };
  }
  draw() { if (!this.queued) { this.queued = true; requestAnimationFrame(() => { this.queued = false; this.paint(); }); } }

  paint() {
    const c = this.canvas, W = c.clientWidth, H = c.clientHeight, dpr = devicePixelRatio || 1;
    if (!W || !this.plan) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d'), css = getComputedStyle(c), ink = css.getPropertyValue('--ink').trim(), line = css.getPropertyValue('--line').trim(), pencil = css.getPropertyValue('--mark').trim();
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = false;
    const { fwd, right, up } = this.axes(), { min, max, blocks } = this.plan;
    if (!blocks.length) return;
    const lo = [Math.min(min.x, 0), Math.min(min.y, 0), Math.min(min.z, 0)], hi = [Math.max(max.x, 0) + 1, Math.max(max.y, 0) + 1, Math.max(max.z, 0) + 1];
    const mid = lo.map((v, i) => (v + hi[i]) / 2);
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]].map((v, k) => v - mid[k]));
    const xs = corners.map((p) => dot(p, right)), ys = corners.map((p) => dot(p, up));
    const room = 100, scale = Math.min((W - 50) / (Math.max(...xs) - Math.min(...xs) || 1), (H - room) / (Math.max(...ys) - Math.min(...ys) || 1), 64) * this.zoom;
    const cx = W / 2 + this.pan[0], cyy = (H - 40) / 2 + this.pan[1];
    const P = (p) => [cx + dot([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]], right) * scale, cyy - dot([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]], up) * scale];
    this.quads = [];

    // ground, ruled like drafting paper
    g.strokeStyle = line; g.lineWidth = 1;
    const G = [Math.floor(lo[0]) - 2, Math.floor(lo[2]) - 2, Math.ceil(hi[0]) + 2, Math.ceil(hi[2]) + 2];
    g.beginPath();
    for (let x = G[0]; x <= G[2]; x++) { g.moveTo(...P([x, 0, G[1]])); g.lineTo(...P([x, 0, G[3]])); }
    for (let z = G[1]; z <= G[3]; z++) { g.moveTo(...P([G[0], 0, z])); g.lineTo(...P([G[2], 0, z])); }
    g.globalAlpha = 0.45; g.stroke(); g.globalAlpha = 1;

    // where the player pastes
    const cube = [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]].map(P);
    const ghost = () => { g.save(); g.lineWidth = 1; g.setLineDash([4, 4]); g.strokeStyle = ink; g.globalAlpha = 0.8; g.beginPath(); for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) { g.moveTo(...cube[a]); g.lineTo(...cube[b]); } g.stroke(); g.restore(); };

    const list = blocks.map((b) => ({ b, d: dot([b.x + 0.5, b.y + (b.trigger ? 0.1 : 0.5), b.z + 0.5], fwd) }));
    list.push({ ghost: true, d: dot([0.5, 0.5, 0.5], fwd) });
    list.sort((a, b) => b.d - a.d);
    for (const it of list) if (it.ghost) { if (this.spot) ghost(); } else this.cube(g, it.b, { P, fwd, scale, dpr, ink, pencil });

    g.font = '11px "Departure Mono", monospace'; g.fillStyle = ink; g.textAlign = 'center';
    const gx = cube.reduce((n, p) => n + p[0], 0) / 8, gy = Math.max(...cube.map((p) => p[1])); g.globalAlpha = 0.9; if (this.spot) g.fillText(this.spot, gx, gy + 15);
    const n0 = P([G[2] - 0.5, 0, G[1] + 0.2]); g.fillText('N', ...n0); g.globalAlpha = 1;
  }

  cube(g, b, { P, fwd, scale, dpr, pencil }) {
    const cb = /command_block$/.test(b.id);
    let box = [0, 0, 0, 1, 1, 1], tex;
    if (cb) tex = (n) => { const f = V[b.facing], base = b.id; if (dot(n, f) > 0.5) return `${base}_front`; if (dot(n, f) < -0.5) return `${base}_back`; return `${base}_${b.conditional ? 'conditional' : 'side'}`; };
    else if (b.id === 'wool') tex = () => `${b.colour}_wool`;
    else if (b.trigger) { const lever = b.id === 'lever', side = b.facing === 'north' || b.facing === 'south'; box = lever ? [0.31, 0, 0.25, 0.69, 0.19, 0.75] : side ? [0.31, 0, 0.375, 0.69, 0.125, 0.625] : [0.375, 0, 0.31, 0.625, 0.125, 0.69]; const w = b.id.replace(/_button$/, ''); tex = () => (lever ? 'cobblestone' : /stone|^button$/.test(w) ? 'stone' : `${w}_planks`); } else if (b.id === 'sign') {
      const f = V[b.facing]; box = b.wall ? [f[0] < 0 ? 0.875 : 0, 0.28, f[2] < 0 ? 0.875 : 0, f[0] > 0 ? 0.125 : 1, 0.78, f[2] > 0 ? 0.125 : 1] : f[0] ? [0.45, 0.4, 0, 0.55, 0.9, 1] : [0, 0.4, 0.45, 1, 0.9, 0.55];
      tex = () => `${b.wood}_planks`;
    }
    const on = b.line !== undefined && b.line === this.line, over = this.over === b;
    for (const [name, n] of Object.entries(V)) {
      if (dot(n, fwd) >= -1e-6) continue;
      let u = name === 'up' || name === 'down' ? [0, 0, -1] : [0, 1, 0];
      if (cb) { const f = V[b.facing]; if (Math.abs(dot(n, f)) < 0.5) u = f; }
      const r = cross(u, n), size = [box[3] - box[0], box[4] - box[1], box[5] - box[2]], half = [size[0] / 2, size[1] / 2, size[2] / 2];
      const mid = [b.x + box[0] + half[0], b.y + box[1] + half[1], b.z + box[2] + half[2]];
      const hw = Math.abs(dot(r, half)), hh = Math.abs(dot(u, half)), hn = Math.abs(dot(n, half));
      const pt = (a, k) => P([0, 1, 2].map((i) => mid[i] + n[i] * hn + r[i] * hw * a + u[i] * hh * k));
      const o = pt(-1, 1), x = pt(1, 1), y = pt(-1, -1), z = pt(1, -1);
      const im = this.image(tex(n));
      g.setTransform(((x[0] - o[0]) / 16) * dpr, ((x[1] - o[1]) / 16) * dpr, ((y[0] - o[0]) / 16) * dpr, ((y[1] - o[1]) / 16) * dpr, o[0] * dpr, o[1] * dpr);
      if (im) { const fr = im.naturalHeight > im.naturalWidth ? this.frame % (im.naturalHeight / im.naturalWidth) : 0, sw = im.naturalWidth; const px = Math.max(1, sw * (cb || b.id === 'wool' ? 1 : hw * 2)), py = Math.max(1, sw * (cb || b.id === 'wool' ? 1 : hh * 2)); g.drawImage(im, 0, fr * sw, px, py, 0, 0, 16.08, 16.08); } else { g.fillStyle = '#7a8fa6'; g.fillRect(0, 0, 16.08, 16.08); }
      const shade = name === 'up' ? 0 : name === 'north' || name === 'south' ? 0.16 : 0.32;
      if (shade) { g.fillStyle = `rgba(4,18,40,${shade})`; g.fillRect(0, 0, 16.08, 16.08); }
      if (b.helper && cb) { g.fillStyle = 'rgba(160,190,220,.34)'; g.fillRect(0, 0, 16.08, 16.08); }
      if (over) { g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(0, 0, 16.08, 16.08); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (on) { g.strokeStyle = pencil; g.lineWidth = Math.max(2, scale / 16); g.lineJoin = 'round'; g.beginPath(); g.moveTo(...o); g.lineTo(...x); g.lineTo(...z); g.lineTo(...y); g.closePath(); g.stroke(); }
      this.quads.push({ b, q: [o, x, z, y] });
    }
  }

  hit(e) {
    const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    for (let i = (this.quads?.length || 0) - 1; i >= 0; i--) {
      const { b, q } = this.quads[i]; let inside = true, sign = 0;
      for (let k = 0; k < 4 && inside; k++) { const [ax, ay] = q[k], [bx, by] = q[(k + 1) % 4], c = (bx - ax) * (y - ay) - (by - ay) * (x - ax); if (sign && Math.sign(c) !== sign) inside = false; sign ||= Math.sign(c); }
      if (inside) return b;
    }
    return null;
  }
  hover(e) {
    const b = this.hit(e);
    if (b !== this.over) { this.over = b; this.draw(); }
    this.canvas.style.cursor = b ? 'pointer' : 'grab';
    this.label.hidden = !b;
    if (!b) return;
    const kind = TITLES[b.id] ? `${b.helper ? 'Helper: ' : ''}${TITLES[b.id]}${b.conditional ? ', conditional' : ''}${b.auto ? '' : ', needs redstone'}` : b.id === 'sign' ? 'Sign' : b.id === 'wool' ? 'Redstone goes here' : b.id === 'lever' ? 'Lever' : 'Button';
    clear(this.label, h('b', {}, kind), h('span', {}, b.command || (b.text ? b.text.join(' / ') : '')));
    const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    this.label.style.left = `${Math.min(x + 14, r.width - this.label.offsetWidth - 8)}px`; this.label.style.top = `${Math.min(y + 14, r.height - this.label.offsetHeight - 8)}px`;
  }
}

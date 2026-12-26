// The game preview: runs the build in a small world and lets you walk around in it. It keeps running while the
// version changes, and it lets go of what it holds once nobody has looked at it for a while.
import { h, clear, dialog } from './dom.js';
import { World, stage, enter } from '../core/sim/index.js';
import { Viewer } from './viewer.js';
import { Show } from './show.js';
import { voice, hush, scenes, can } from './sound.js';

const TICK = 50, REST = 20000, KEYS = { KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', KeyD: 'right', ArrowLeft: 'turnL', ArrowRight: 'turnR', Space: 'jump', ShiftLeft: 'run', ShiftRight: 'run' };
const D = Math.PI / 180, near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class Play {
  /** @param o.onRun gets the script lines that have just run, a few times a second  @param o.onSize someone wants it large or small */
  constructor(root, { game, tables, onRun, onSize }) {
    Object.assign(this, { root, game, tables, onRun, keys: new Set(), speed: 1, paused: false, on: false, acc: 0, hot: new Set(), who: 0, vy: 0 });
    this.gl = h('canvas', { class: 'pgl', 'aria-hidden': 'true' }); this.glass = h('canvas', { class: 'pglass' });
    this.field = h('div', { class: 'pfield', tabindex: '0', role: 'application', 'aria-label': 'Game preview. Walk with W, A, S and D, turn with the arrow keys, press Enter to use what is in front of you.' }, this.gl, this.glass);
    const button = (name, title, onclick, more = {}) => h('button', { title, 'aria-label': title, onclick, ...more }, name);
    this.go = button('', 'Pause', () => this.pause(!this.paused), { class: 'icon' });
    this.speeds = h('div', { class: 'seg', role: 'group', 'aria-label': 'Speed' }, [0.25, 1, 4].map((n) => button(`${n === 0.25 ? '¼' : n}×`, n === 1 ? 'Normal speed' : n < 1 ? 'Slow motion' : 'Four times as fast', () => { this.speed = n; this.bar(); }, { 'data-n': n })));
    this.names = h('div', { class: 'seg', role: 'group', 'aria-label': 'Which player you are' });
    this.view = h('div', { class: 'seg', role: 'group', 'aria-label': 'Camera' }, [['Eyes', false, 'See through the eyes of the player'], ['Behind', true, 'See the player from behind']].map(([n, b, t]) => button(n, t, () => { this.show && (this.show.behind = b); this.behind = b; this.bar(); this.viewer?.draw(); }, { 'data-b': String(b) })));
    this.noise = button('Sound', 'Play sounds. They come from Mojang’s server', () => { scenes.on = !scenes.on; this.bar(); }, { hidden: !can() });
    this.size = button('Full view', 'Use the whole window', () => onSize(), { class: 'atend' }); this.odd = button('', 'What the preview leaves out', () => this.explain(), { class: 'link', hidden: true });
    this.note = h('div', { class: 'pnote', role: 'status', hidden: true }); this.clock = h('span', { class: 'pclock' }); this.hint = h('p', { class: 'phint', hidden: true });
    this.pad = h('div', { class: 'ppad', 'aria-hidden': 'true' }, [['▲', 'ahead'], ['◀', 'left'], ['▼', 'back'], ['▶', 'right']].map(([t, k]) => { const b = h('button', { class: `d-${k}`, tabindex: '-1' }, t); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.keys.add(k); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => this.keys.delete(k)); return b; }));
    root.append(this.field, h('div', { class: 'pbar', role: 'toolbar', 'aria-label': 'Game preview' }, this.go, button('Restart', 'Start again in a fresh world', () => this.restart()), this.speeds, this.names, this.view, this.noise, this.size, this.hint), this.note, this.pad, h('p', { class: 'pfoot' }, this.clock, this.odd, h('span', { class: 'phelp' }, matchMedia('(hover: none)').matches ? 'Drag to look, tap to use' : 'Drag to look, WASD to walk, click to use, right click to hit')));
    this.hands(); this.bar();
  }

  // ---- what to run
  /** @param job.script  @param job.v the version  @param job.guide where to stand and how to begin: { tag, at, say }  @param job.fresh another build: start over */
  update(job) { if (job.fresh) this.leave(); this.job = job; if (this.on) this.refresh(); }
  refresh({ force = false } = {}) {
    const { script, v, facing, wrap } = this.job || {}; if (!v || !this.show) return; const key = JSON.stringify([v.id, facing, wrap, script]); if (key === this.key && !force) return;
    const st = stage(script, this.game, this.tables, v, { facing, wrap }), old = this.world, moved = old && this.ranIn !== v.id; if (this.voiced !== v.id) { this.voiced = v.id; this.say = null; voice(v.index).then((f) => { if (this.voiced === v.id) this.say = f; }).catch(() => {}); }
    this.key = key; this.empty = !st.layout.blocks.length && !st.doc.sections.length;
    // a version that cannot run this build must not spoil the game that is going on
    if (old && moved && !force && st.bad.size > old.broken.length) { this.frozen = { id: v.id, n: st.bad.size, first: [...st.bad.values()][0] }; return this.bar(); }
    this.frozen = null; if (!old) this.begin(st); else enter(old, st); this.ranIn = v.id; this.show.stale = true; this.bar(); this.viewer.draw();
  }
  begin(st) {
    const b = st.layout.blocks.filter((x) => Math.hypot(x.x, x.z) < 12), x = b.length ? b.reduce((n, q) => n + q.x, 0) / b.length + 0.5 : 0.5, z = b.length ? Math.max(...b.map((q) => q.z)) + 5.5 : 4.5;
    const w = (this.world = new World({ spawn: [x, 0, z], seed: (Math.random() * 2 ** 31) | 0 })); for (const p of w.players) { p.rot = [180, 14]; p.glide.rot = p.glide.was = p.rot; } enter(w, st); this.who = 0; this.vy = 0; this.acc = 0; this.begun = false; this.start = [...w.players[0].pos]; this.show.watch(w, w.players[0]); this.show.behind = !!this.behind;
  }
  restart() { this.leave(); this.pause(false); this.refresh({ force: true }); this.field.focus({ preventScroll: true }); }
  leave() { this.show?.watch(null, null); this.world?.close(); this.world = null; this.key = null; this.frozen = null; this.ranIn = null; this.hot.clear(); hush(); }

  // ---- open and closed
  async open() {
    this.on = true; clearTimeout(this.resting); this.root.hidden = false;
    if (!this.viewer) { this.viewer = new Viewer(this.gl, { fixed: {}, spin: false }); if (!this.viewer.ok) { clear(this.note, h('p', {}, 'The game preview needs WebGL 2, which this browser does not offer.')); this.note.hidden = false; return; } }
    if (!this.viewer.ok) return; if (!this.show) { const show = (this.coming ??= new Show(this.viewer, { canvas: this.glass, states: (id) => this.game.states.get(id, this.game.timeline.latest.index) })); clear(this.note, h('p', {}, 'Loading the models…')); this.note.hidden = false; try { await (this.loading ??= show.load()); } catch (e) { this.loading = null; clear(this.note, h('p', {}, `The models could not be loaded. ${e.message}`)); return; } if (!this.show) { this.show = show; show.step = (dt) => this.step(dt); show.roof = (half) => this.roof(half); } }
    if (!this.on) return; this.show.start(); this.refresh(); this.bar(); this.viewer.draw();
  }
  close() {
    if (!this.on) return; this.on = false; this.root.hidden = true; this.keys.clear(); hush(); clearTimeout(this.resting);
    // coming back soon should go on at once. After a while the graphics card gets its memory back, and only the world stays
    this.resting = setTimeout(() => { if (this.on || !this.show) return; this.show.drop(); this.viewer.film = null; this.viewer.mesh = null; this.viewer.free(); this.gl.width = this.gl.height = this.glass.width = this.glass.height = 1; }, REST);
  }

  // ---- time
  pause(yes) { this.paused = yes; if (yes) hush(); this.bar(); }
  step(dt) {
    const w = this.world; if (!w || !this.on) return false; const { show } = this; if (this.keys.has('turnL') || this.keys.has('turnR')) { const e = w.players[this.who]; this.turn(e, (this.keys.has('turnR') ? 1 : -1) * dt * 0.12, 0); }
    if (this.paused || this.frozen) return this.keys.size > 0; this.acc += dt * this.speed; const from = performance.now(); let n = 0;
    while (this.acc >= TICK) { this.acc -= TICK; this.tick(); if (++n > 7 || performance.now() - from > 28) { this.acc = Math.min(this.acc, TICK - 1); break; } }
    show.part = this.acc / TICK; return true;
  }
  tick() {
    const w = this.world, me = w.players[this.who], { show } = this; show.was = [...me.pos]; if (me.alive) this.walk(me, show.was); w.step(); show.tick(); this.hear(w, me); for (const l of w.hot) this.hot.add(l);
    if (w.time === 12) this.settle(w, me); if (w.time % 4 === 0) { this.onRun?.(this.hot); this.hot.clear(); } if (w.time % 10 === 0) this.count();
  }
  /** The build has just set something up some way off: go and stand in front of it, or where its maker says. */
  settle(w, me) {
    const g = this.job.guide, to = g && w.tagged(g.tag)[Symbol.iterator]().next().value; if (to) { w.players.forEach((p, i) => { const s = g.at[i]; if (s) w.move(p, s.slice(0, 3).map((n, k) => n + to.pos[k]), s.slice(3)); }); this.show.was = [...me.pos]; return; }
    if (near(me.pos, this.start) > 0.5) return; const seen = w.entities.filter((e) => !e.player && !/^(marker|interaction|area_effect_cloud)$/.test(e.type)); if (!seen.length) return;
    const mid = [0, 2].map((i) => seen.reduce((n, e) => n + e.pos[i], 0) / seen.length), r = Math.min(9, Math.max(...seen.map((e) => Math.hypot(e.pos[0] - mid[0], e.pos[2] - mid[1])))); if (Math.hypot(me.pos[0] - mid[0], me.pos[2] - mid[1]) < r + 4) return;
    w.players.forEach((p, i) => { const s = i ? -1 : 1; w.move(p, [mid[0] + i * 0.8, 0, mid[1] + s * (r + 1.6)], [i ? 0 : 180, 14]); }); this.show.was = [...me.pos];
  }
  hear(w, me) {
    if (!scenes.on) return; for (const e of w.events) { if (e.k === 'hush') hush(); if (e.k !== 'sound' || (e.to && e.to !== me)) continue; let loud = e.volume ?? 1; if (e.at) loud *= Math.max(0, 1 - near(e.at, me.pos) / 16); if (loud > 0.02) this.say?.({ id: e.id, volume: Math.min(1, loud), pitch: e.pitch ?? 1 }); }
  }

  // ---- the player
  turn(e, yaw, pitch) { e.rot = [((((e.rot[0] + yaw + 180) % 360) + 360) % 360) - 180, Math.max(-89, Math.min(89, e.rot[1] + pitch))]; this.world.dirty.add(e); this.viewer.draw(); }
  walk(e) {
    const w = this.world, k = this.keys, g = w.attr(e, 'gravity'), x = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0), z = (k.has('ahead') ? 1 : 0) - (k.has('back') ? 1 : 0), ghost = e.mode === 'spectator'; let [px, py, pz] = e.pos;
    const free = (a, b, c) => ghost || (!w.solid(a, b + 0.1, c) && !w.solid(a, b + 1.5, c)), ground = w.solid(px, py - 0.02, pz) && !ghost;
    if (x || z) { const y = e.rot[0] * D, l = Math.hypot(x, z), s = ((k.has('run') ? 0.281 : 0.216) * (w.attr(e, 'movement_speed') / 0.1)) / l, dx = (-Math.sin(y) * z - Math.cos(y) * x) * s, dz = (Math.cos(y) * z - Math.sin(y) * x) * s, r = 0.3; let hit = false; if (free(px + dx + Math.sign(dx) * r, py, pz)) px += dx; else hit = true; if (free(px, py, pz + dz + Math.sign(dz) * r)) pz += dz; else hit = true; if (hit && ground && !w.solid(px + dx * 4, py + 1.1, pz + dz * 4)) this.vy = 0.42; }
    if (ghost) { py = Math.max(0, py + (k.has('jump') ? 0.3 : 0)); this.vy = 0; } else if (ground && this.vy <= 0) { this.vy = k.has('jump') ? 0.42 : 0; } else if (g && !e.vehicle) this.vy = (this.vy - g) * 0.98; else this.vy = 0;
    if (this.vy) { py += this.vy; if (this.vy < 0 && w.solid(px, py, pz)) { py = Math.floor(py) + 1; this.vy = 0; } } if (px !== e.pos[0] || py !== e.pos[1] || pz !== e.pos[2]) w.move(e, [px, py, pz]);
  }
  be(i) { const w = this.world; if (!w) return; this.who = i; this.vy = 0; this.show.me = w.players[i]; this.show.was = [...w.players[i].pos]; this.show.stale = true; this.bar(); this.viewer.draw(); }
  aim(x, y) {
    const { show, world } = this, me = show.me, from = show.eye(), extra = show.behind ? near(from, [me.pos[0], me.pos[1] + me.eye, me.pos[2]]) : 0, wide = me.mode === 'creative' ? [5, 5] : [4.5, 3], hit = world.aim(from, show.ray(x, y), { reach: 40, near: 40, not: me }); if (hit) hit.near = hit.d - extra <= wide[hit.entity ? 1 : 0]; return hit;
  }
  /** Can something be done with what stands there? */
  useful(hit) { return hit && (hit.entity ? hit.entity.type === 'interaction' : hit.block && (/_button$|^button$|^lever$/.test(hit.id) || (hit.block.kind === 'manual' && hit.block.cb))); }
  use(x, y, left) {
    const w = this.world; if (!w || this.frozen) return; const hit = this.aim(x, y); if (!hit) return; if (this.useful(hit) && !this.begun) { this.begun = true; this.bar(); } if (this.paused) this.pause(false);
    if (!hit.near) { if (this.useful(hit)) this.tell('Too far away. Walk closer to use it.'); return; } const mob = hit.entity && hit.entity.type !== 'interaction'; w.click(this.show.me, hit, left || mob); this.viewer.draw();
  }
  hands() {
    const f = this.field; let held = null, moved = 0, last = 0; const spot = (e) => { const r = f.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2]; };
    f.addEventListener('pointerdown', (e) => { f.focus({ preventScroll: true }); f.setPointerCapture(e.pointerId); held = [e.clientX, e.clientY]; moved = 0; });
    f.addEventListener('pointermove', (e) => { if (!this.world) return; if (held) { const dx = e.clientX - held[0], dy = e.clientY - held[1]; held = [e.clientX, e.clientY]; moved += Math.abs(dx) + Math.abs(dy); if (moved > 4) this.turn(this.show.me, -dx * 0.22, -dy * 0.22); return; } if (e.timeStamp - last < 45) return; last = e.timeStamp; const hit = this.aim(...spot(e)); this.show.hover = hit; f.style.cursor = this.useful(hit) ? 'pointer' : ''; this.viewer.draw(); });
    f.addEventListener('pointerup', (e) => { const click = held && moved < 5; held = null; if (click) this.use(...spot(e), e.button === 2); }); f.addEventListener('pointercancel', () => { held = null; }); f.addEventListener('pointerleave', () => { if (this.show) this.show.hover = null; }); f.addEventListener('contextmenu', (e) => e.preventDefault());
    f.addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; const k = KEYS[e.code]; if (k) this.keys.add(k); else if (e.code === 'Enter' || e.code === 'KeyE') this.use(0, 0, false); else if (e.code === 'KeyP') this.pause(!this.paused); else if (e.code === 'KeyQ' && this.world) this.be((this.who + 1) % this.world.players.length); else return; e.preventDefault(); this.viewer?.draw(); });
    f.addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) this.keys.delete(k); }); f.addEventListener('blur', () => this.keys.clear());
  }

  // ---- around it
  /** How far the buttons reach down over the middle of the picture, in its own pixels. @param half half the width that must stay clear */
  roof(half) {
    const f = this.field.getBoundingClientRect(), k = this.glass.width / (f.width || 1), mid = f.x + f.width / 2; let low = 0;
    for (const b of this.root.querySelectorAll('.pbar > :not([hidden])')) { const r = b.getBoundingClientRect(); if (r.width && r.right > mid - half / k && r.left < mid + half / k) low = Math.max(low, r.bottom - f.y); }
    return low * k;
  }
  tell(text) { clearTimeout(this.told); clear(this.note, h('p', {}, text)); this.note.hidden = false; this.told = setTimeout(() => this.bar(), 2200); }
  bar() {
    const w = this.world, z = this.frozen; this.go.textContent = this.paused ? '▶' : '❚❚'; this.go.title = this.paused ? 'Go on (P)' : 'Pause (P)'; this.go.setAttribute('aria-label', this.paused ? 'Go on' : 'Pause');
    for (const b of this.speeds.children) b.setAttribute('aria-pressed', String(Number(b.dataset.n) === this.speed)); for (const b of this.view.children) b.setAttribute('aria-pressed', String((b.dataset.b === 'true') === !!this.behind)); this.noise.setAttribute('aria-pressed', String(scenes.on));
    clear(this.names, w && w.players.map((p, i) => h('button', { 'aria-pressed': String(i === this.who), title: `Be ${p.name} (Q switches)`, onclick: () => { this.be(i); this.field.focus({ preventScroll: true }); } }, p.name)));
    clear(this.note, z ? [h('p', {}, h('b', {}, `This build does not run in ${z.id}. `), `${z.n.toLocaleString('en')} ${z.n === 1 ? 'command does' : 'commands do'} not work there: ${z.first.replace(/\.?$/, '.')} The game waits here and goes on in a version that can run it.`), h('button', { onclick: () => this.refresh({ force: true }) }, 'Run it anyway')] : this.on && this.empty && h('p', {}, 'Nothing to run yet. Write a command under a heading such as # Controller.'));
    const say = !this.begun && !z && w && this.job?.guide?.say; this.hint.hidden = !say; this.hint.textContent = say || ''; this.note.hidden = !this.note.childNodes.length; this.root.classList.toggle('frozen', !!z); this.count();
  }
  count() { const w = this.world; if (!w) { this.clock.textContent = ''; this.odd.hidden = true; return; } this.clock.textContent = `${this.ranIn} · ${(w.time / 20).toFixed(1)} s · ${w.entities.length} entities`; const n = w.unknown.size + w.broken.length; this.odd.hidden = !n; this.odd.textContent = `${n} left out`; }
  explain() {
    const w = this.world; if (!w) return; dialog('What the preview leaves out', [
      w.broken.length > 0 && [h('h3', {}, `Commands that do not work in ${this.ranIn}`), h('ul', {}, w.broken.slice(0, 20).map((b) => h('li', {}, h('b', {}, `Line ${b.line + 1}: `), b.message)))],
      w.unknown.size > 0 && [h('h3', {}, 'Not simulated here'), h('ul', {}, [...w.unknown].slice(0, 20).map(([m, n]) => h('li', {}, `${m}${n > 1 ? ` (${n.toLocaleString('en')} times)` : ''}`)))],
      h('p', { class: 'hint' }, 'Mobs have no mind of their own here. They fall, take damage and go where commands send them.')]);
  }
}

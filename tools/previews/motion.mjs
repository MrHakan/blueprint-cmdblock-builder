// Particles for the codex: what the game should run, and what it drew as small files.
//
//   node tools/previews/motion.mjs recipes <recipes.json>                       what DumpMotion.java should run
//   node tools/previews/motion.mjs build <unpacked client jar> <motion.json>    files from what it wrote
import fs from 'node:fs';
import path from 'node:path';
import { readPng, writePng } from './png.mjs';
import { PARTICLES, heightOf } from '../../core/book/particles.js';
import { Models } from '../../core/model.js';

const [what, a, b] = process.argv.slice(2), ROOT = new URL('../../', import.meta.url).pathname, OUT = path.join(ROOT, 'data/3d/motion');
if (what === 'recipes') {
  const M = new Models(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/3d/models.json')))), pics = {}, out = { _pics: pics };
  const picture = (model) => { const t = M.resolve(model).textures; let x = t.particle || t.layer0; for (let i = 0; i < 9 && x?.[0] === '#'; i++) x = t[x.slice(1)]; return x; };
  for (const [id, p] of Object.entries(PARTICLES)) {
    out[id] = { opt: p.opt, spread: p.spread, speed: p.speed, count: p.count, y: heightOf(p), water: /^water/.test(p.stage), takes: p.every >= 30 ? 2 : p.every >= 10 ? 4 : p.count >= 4 ? 6 : 10 };
    const block = p.opt.match(/block_state:"(\w+)"/)?.[1]; if (block) pics[block] = block === 'barrier' ? 'item/barrier' : picture(M.pick(block, { axis: 'y', snowy: 'false' })[0][0]);
  }
  for (const i of ['apple', 'slime_ball', 'cobweb']) pics[i] = picture(M.raw.items[i][0].model);
  fs.writeFileSync(a, JSON.stringify(out));
} else {
  const T = path.join(a, 'assets/minecraft/textures'), dump = JSON.parse(fs.readFileSync(b)), list = [], mark = (name, file, cut) => { const im = readPng(fs.readFileSync(file)), meta = fs.existsSync(`${file}.mcmeta`) ? JSON.parse(fs.readFileSync(`${file}.mcmeta`)).animation : null, frames = meta ? im.h / im.w : 1; list.push({ name, im, w: im.w, h: im.h, ...cut, frames, time: meta?.frametime || 1 }); };
  for (const n of dump.sprites) mark(n, path.join(T, `${n}.png`));
  mark('sun', path.join(T, 'environment/celestial/sun.png')); for (const f of fs.readdirSync(path.join(T, 'environment/celestial/moon'))) if (/full/.test(f)) mark('moon', path.join(T, 'environment/celestial/moon', f));
  list.push({ name: 'white', im: { w: 4, h: 4, data: new Uint8ClampedArray(64).fill(255) }, w: 4, h: 4, frames: 1, time: 1 }); for (let i = 0; i < 10; i++) mark(`crack${i}`, path.join(T, `block/destroy_stage_${i}.png`));
  // the sky pictures are black where they are clear
  for (const s of list) if (/^(sun|moon)$/.test(s.name)) { const d = s.im.data; for (let i = 0; i < d.length; i += 4) { const a = Math.max(d[i], d[i + 1], d[i + 2]); d[i + 3] = Math.min(d[i + 3], a); for (let k = 0; a && k < 3; k++) d[i + k] = (d[i + k] * 255) / a; } }
  const order = [...list].sort((p, q) => q.h - p.h || q.w - p.w), W = 512; let x = 0, y = 0, row = 0; for (const s of order) { if (x + s.w > W) { x = 0; y += row; row = 0; } s.at = [x, y]; x += s.w; row = Math.max(row, s.h); }
  const sheet = { w: W, h: y + row, data: new Uint8ClampedArray(W * (y + row) * 4) };
  for (const s of list) for (let j = 0; j < s.h; j++) sheet.data.set(s.im.data.subarray(j * s.im.w * 4, (j * s.im.w + s.w) * 4), ((s.at[1] + j) * W + s.at[0]) * 4);
  fs.writeFileSync(path.join(ROOT, 'assets/3d/particles.png'), writePng(sheet));
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true }); let bytes = 0;
  const attributes = dump.attributes, rules = dump.rules, sprites = {}, index = list.map((s) => [...s.at, s.w, s.h / s.frames, ...(s.frames > 1 ? [s.frames, s.time] : [])]); list.forEach((s, i) => { if (i >= dump.sprites.length) sprites[s.name] = i; });
  fs.writeFileSync(path.join(ROOT, 'data/3d/motion.json'), JSON.stringify({ sheet: [W, sheet.h], at: index, names: sprites, rules, attributes }));
  for (const [id, takes] of Object.entries(dump.particles)) { const t = JSON.stringify(takes); bytes += t.length; fs.writeFileSync(path.join(OUT, `${id}.json`), t); }
  console.log(Object.keys(dump.particles).length, 'particles', (bytes / 1024).toFixed(0), 'kB;', list.length, 'pictures', W, 'x', sheet.h, ';', Object.keys(rules).length, 'rules', Object.keys(attributes).length, 'attributes');
}

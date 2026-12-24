// The book behind the codex: for every particle, game rule and attribute what it does, and a small scene.
import { particleOf, particleCommand } from './particles.js';
import { SCENES } from './places.js';
import { PARTICLE_NOISE } from './noises.js';
import { ruleOf, ruleName } from './rules.js';
import { attributeOf, attributeCommand, bareAttribute } from './attributes.js';

export { moment, heard } from './stage.js';

/** What an entry is called today. The same thing had other names before. */
export const nameNow = (kind, id) => (kind === 'particle_type' ? particleOf(id)?.name : kind === 'game_rule' ? ruleName(id) : kind === 'attribute' ? bareAttribute(id) : null);

/** @returns { name, text, command, scene, control } or null: its name today, what `control` lets the reader choose. */
export function lookUp(kind, id, v) {
  if (kind === 'particle_type') {
    const p = particleOf(id); if (!p) return null; const command = v.since('1.7.2') ? particleCommand(id, v) : null, noise = PARTICLE_NOISE[p.name]; if (!p.name) return { text: p.text, command };
    if (p.name === 'elder_guardian') return { name: p.name, text: p.text, command, sound: noise?.id, scene: { loop: 60, still: 15, view: { lo: [-1.5, -1, -1.5], hi: [1.5, 2.2, 1.5] }, draw(s) { s.dark(0.8, 0x0d2f44, 0x1b4a5c).floor('prismarine', 2).sound(noise.id, 1); if (s.t < 34) s.face = s.t / 34; } } };
    const place = SCENES[p.stage];
    return { name: p.name, text: p.text, command, sound: noise?.id, scene: { still: 60, particles: true, draw(s) { place(s); s.emit(p.name, 0, 0, 0, { raw: true, every: p.every, plain: /target:|destination:/.test(p.opt), from: -40 }); if (noise) s.beat(noise.id, Math.ceil(41 / p.every) * p.every - 40, Math.max(1, Math.round(noise.every / p.every)) * p.every); } } };
  }
  if (kind === 'game_rule') { const r = ruleOf(id); return r && { name: ruleName(id), text: r.text, scene: r.scene, control: r.control, command: (x) => `gamerule ${id} ${x}` }; }
  if (kind === 'attribute') { const a = attributeOf(id); return a && { name: bareAttribute(id), text: a.text, scene: a.scene, control: a.control, command: (x) => attributeCommand(id, x) }; }
  return null;
}

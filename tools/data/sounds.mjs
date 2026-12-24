// Every sound of every version since 1.6.1: which files it plays, how loud, and what its subtitle says.
// The files themselves stay on Mojang's server. Only their addresses (SHA-1 names) are written down.
import fs from 'node:fs';
import path from 'node:path';

const bare = (s) => String(s).replace(/^minecraft:/, '');
const num = (x, d) => (x === undefined || x === d ? '' : String(Math.round(x * 1000) / 1000));

/** Names that no shared file gives away, or gives away wrongly. A name that is not in the lists stops the build. */
const BY_HAND = {
  1.9: {
    'mob.cat.hitt': 'entity.cat.hurt', 'note.bass': 'block.note.bass', 'random.door_open': 'block.wooden_door.open', 'random.door_close': 'block.wooden_door.close', 'mob.guardian.idle': 'entity.guardian.ambient', 'random.pop': 'entity.item.pickup', 'random.click': 'ui.button.click', 'random.bow': 'entity.arrow.shoot', 'random.bowhit': 'entity.arrow.hit', 'random.explode': 'entity.generic.explode', 'random.break': 'entity.item.break', 'random.fizz': 'block.fire.extinguish', 'random.eat': 'entity.generic.eat', 'random.drink': 'entity.generic.drink', 'random.splash': 'entity.generic.splash', 'random.orb': 'entity.experience_orb.pickup', 'random.levelup': 'entity.player.levelup', 'random.anvil_break': 'block.anvil.destroy', 'random.anvil_land': 'block.anvil.land', 'random.anvil_use': 'block.anvil.use',
    'random.wood_click': 'block.wood_button.click_on', 'game.tnt.primed': 'entity.tnt.primed', 'creeper.primed': 'entity.creeper.primed', 'game.neutral.swim': 'entity.generic.swim', 'game.neutral.swim.splash': 'entity.generic.splash', 'game.potion.smash': 'entity.splash_potion.break', 'liquid.water': 'block.water.ambient', 'liquid.lava': 'block.lava.ambient', 'liquid.lavapop': 'block.lava.pop', 'fire.fire': 'block.fire.ambient', 'fire.ignite': 'item.flintandsteel.use', 'minecart.inside': 'entity.minecart.inside', 'minecart.base': 'entity.minecart.riding', 'portal.portal': 'block.portal.ambient', 'portal.travel': 'block.portal.travel', 'portal.trigger': 'block.portal.trigger', 'tile.piston.in': 'block.piston.contract', 'tile.piston.out': 'block.piston.extend',
    'ambient.weather.rain': 'weather.rain', 'game.player.hurt': 'entity.player.hurt', 'game.player.die': 'entity.player.death', 'game.hostile.hurt': 'entity.hostile.hurt', 'game.hostile.die': 'entity.hostile.death', 'game.neutral.hurt': 'entity.generic.hurt', 'game.neutral.die': 'entity.generic.death', 'gui.button.press': 'ui.button.click', 'mob.endermen.portal': 'entity.endermen.teleport', 'mob.wither.shoot': 'entity.wither.shoot', 'mob.ghast.fireball': 'entity.ghast.shoot', 'mob.zombie.wood': 'entity.zombie.attack_door_wood', 'mob.zombie.metal': 'entity.zombie.attack_iron_door', 'mob.zombie.woodbreak': 'entity.zombie.break_door_wood', 'random.chestopen': 'block.chest.open', 'random.chestclosed': 'block.chest.close', 'mob.irongolem.throw': 'entity.irongolem.attack', 'mob.irongolem.walk': 'entity.irongolem.step', 'mob.horse.wood': 'entity.horse.step_wood', 'mob.horse.leather': 'entity.horse.saddle', 'mob.horse.armor': 'entity.horse.armor', 'mob.chicken.plop': 'entity.chicken.egg', 'mob.magmacube.big': 'entity.magmacube.squish', 'mob.magmacube.small': 'entity.small_magmacube.squish', 'mob.slime.big': 'entity.slime.squish', 'mob.slime.small': 'entity.small_slime.squish', 'mob.slime.attack': 'entity.slime.attack',
  },
  1.13: { 'block.wood_pressureplate.click_off': 'block.wooden_pressure_plate.click_off', 'block.wood_pressureplate.click_on': 'block.wooden_pressure_plate.click_on', 'entity.lingeringpotion.throw': 'entity.lingering_potion.throw', 'entity.illusion_illager.cast_spell': 'entity.illusioner.cast_spell', 'entity.parrot.imitate.enderdragon': 'entity.parrot.imitate.ender_dragon', 'entity.parrot.imitate.evocation_illager': 'entity.parrot.imitate.evoker', 'entity.parrot.imitate.illusion_illager': 'entity.parrot.imitate.illusioner', 'entity.parrot.imitate.magmacube': 'entity.parrot.imitate.magma_cube', 'entity.parrot.imitate.vindication_illager': 'entity.parrot.imitate.vindicator', 'entity.small_slime.jump': 'entity.slime.jump_small', 'entity.small_magmacube.squish': 'entity.magma_cube.squish_small', 'entity.small_slime.squish': 'entity.slime.squish_small' },
  1.16: { 'entity.zombie_pigman.ambient': 'entity.zombified_piglin.ambient', 'entity.zombie_pigman.angry': 'entity.zombified_piglin.angry', 'entity.zombie_pigman.death': 'entity.zombified_piglin.death', 'entity.zombie_pigman.hurt': 'entity.zombified_piglin.hurt', 'music.nether': 'music.nether.nether_wastes' },
};
/** Words that mean the same in old and new names. */
const ALIKE = { say: 'ambient', idle: 'ambient', die: 'death', hit: 'hurt', dig: 'break', bark: 'ambient', big: 'squish', scream: 'scream', breathe: 'ambient', moan: 'ambient', panting: 'pant', endermen: 'enderman', irongolem: 'iron_golem', zombiepig: 'zombie_pigman', zpig: 'angry', step: 'step', cloth: 'wool', note: 'note_block', enderdragon: 'ender_dragon', evocation_illager: 'evoker', vindication_illager: 'vindicator', illusion_illager: 'illusioner', snowman: 'snow_golem', bobber: 'fishing_bobber', firework: 'firework_rocket', enderpearl: 'ender_pearl', magmacube: 'magma_cube', slime: 'slime_block', wood_button: 'wooden_button', waterlily: 'lily_pad', armorstand: 'armor_stand', itemframe: 'item_frame', leashknot: 'leash_knot', lightning: 'lightning_bolt', entity: 'item' };
const words = (s) => new Set(s.split(/[._]/).flatMap((w) => [w, ...(ALIKE[w] || '').split('_')]).filter(Boolean));
/** How well a name and its files fit another one. */
function likeness(a, A, b, B) { let same = 0; for (const f of A) if (B.has(f)) same++; if (!same) return 0; const p = words(a), q = words(b); let w = 0; for (const x of p) if (q.has(x)) w++; return same / (A.size + B.size - same) + w / Math.max(p.size, q.size); }

export function soundData(releases, RAW) {
  const json = (f) => { const p = path.join(RAW, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p)) : null; };
  // versions that share an asset index sound the same
  const lists = []; releases.forEach(({ id }, i) => { const a = json(`${id}/version.json`)?.assetIndex?.id; if (!a || i < releases.findIndex((r) => r.id === '1.6.1')) return; const old = a === 'legacy' && id !== '1.7.2', key = old ? 'names' : a; if (lists.at(-1)?.key !== key) lists.push({ key, a, old, from: i }); lists.at(-1).to = i; });
  const lang = {}; for (const f of fs.readdirSync(path.join(RAW, 'assets')).filter((x) => /^lang-.*\.json$/.test(x)).sort((a, b) => releases.findIndex((r) => `lang-${r.id}.json` === a) - releases.findIndex((r) => `lang-${r.id}.json` === b))) Object.assign(lang, json(`assets/${f}`));

  const files = new Map(), events = new Map(), names = {}; let last = null;
  for (const l of lists) {
    const { objects } = json(`assets/${l.a}.json`), root = l.old ? 'sound/' : objects['minecraft/sounds.json'] ? 'minecraft/sounds/' : 'sounds/'; let table;
    // 1.6 had no list: the folders are the name, and numbers at the end are other takes of the same sound
    if (l.old) { table = {}; for (const f of Object.keys(objects)) if (f.startsWith(root) && f.endsWith('.ogg')) { const n = f.slice(root.length, -4); (table[n.replace(/\d+$/, '').replaceAll('/', '.')] ??= { sounds: [] }).sounds.push(n); } } else table = json(`assets/${l.a}-sounds.json`);
    l.table = {};
    for (const [id, e] of Object.entries(table)) {
      const plays = []; for (let s of e.sounds || []) { if (typeof s === 'string') s = { name: s }; const n = bare(s.name); if (s.type !== 'event') { const o = objects[`${root}${n}.ogg`]; if (!o) continue; if (!files.has(n)) files.set(n, []); const h = files.get(n); if (h.at(-1)?.[0] !== o.hash) h.push([o.hash, l.from]); } plays.push([`${s.type === 'event' ? '@' : ''}${n}`, num(s.volume, 1), num(s.pitch, 1), num(s.weight, 1), s.stream ? '1' : '']); }
      l.table[id] = { plays, say: lang[e.subtitle] || '' };
    }
    // what became of the names that are gone, and what new names were called before
    if (last) {
      const A = last.table, B = l.table, v = releases[l.from].id, hand = BY_HAND[v] || {}, set = (t) => new Map(Object.entries(t).map(([k, e]) => [k, new Set(e.plays.map((p) => p[0]))])), a = set(A), b = set(B), up = {}, down = {};
      const best = (id, from, to, fresh) => { let top = 0, name = null; for (const [k, f] of to) { const x = likeness(id, from.get(id), k, f) + (fresh(k) ? 0.4 : 0); if (x > top && x > (fresh(k) ? 0.5 : 0.9)) { top = x; name = k; } } return name; };
      for (const id of a.keys()) if (!b.has(id)) { const to = hand[id] || best(id, a, b, (k) => !a.has(k)); if (to) { if (!b.has(to)) throw new Error(`${v}: ${id} cannot become ${to}`); up[id] = to; } }
      for (const id of Object.keys(hand)) if (!a.has(id) || b.has(id)) throw new Error(`${v}: ${id} did not go away`);
      const back = Object.entries(up).reduce((o, [k, x]) => ((o[x] ??= []).push(k), o), {});
      for (const id of b.keys()) if (!a.has(id)) { const to = back[id]?.sort((x, y) => (hand[y] === id) - (hand[x] === id) || likeness(id, b.get(id), y, a.get(y)) - likeness(id, b.get(id), x, a.get(x)))[0] || (Object.keys(up).length > 20 ? best(id, b, a, (k) => !b.has(k)) : null); if (to) down[id] = to; }
      if (Object.keys(up).length) names[v] = { up, down };
    }
    last = l;
  }
  // subtitles came with 1.9; an older or renamed sound takes the words of the name it has now
  const later = (id, i) => { for (const [v, m] of Object.entries(names)) if (releases.findIndex((r) => r.id === v) > i && m.up[id]) id = m.up[id]; return id; };
  const order = [...files.keys()].sort(), at = new Map(order.map((f, i) => [f, i])), says = [], sayAt = new Map(), defs = [], defAt = new Map(), intern = (list, map, x) => { if (!map.has(x)) { map.set(x, list.length); list.push(x); } return map.get(x); };
  for (const l of lists) for (const [id, e] of Object.entries(l.table)) {
    const say = e.say || last.table[later(id, l.from)]?.say || '', key = `${intern(says, sayAt, say)} ${intern(defs, defAt, e.plays.map(([n, ...x]) => [n[0] === '@' ? n : at.get(n), ...x].join(':').replace(/:+$/, '')).join(' '))}`;
    if (!events.has(id)) events.set(id, []); const r = events.get(id), z = r.at(-1); if (z && z[2] === key && z[1] === l.from - 1) z[1] = l.to; else r.push([l.from, l.to, key]);
  }
  const code = (h) => Buffer.from(h, 'hex').toString('base64').slice(0, 27);
  return {
    names, lists: lists.map((l) => ({ from: l.from, to: l.to, ids: Object.keys(l.table) })),
    sounds: { says, plays: defs, files: Object.fromEntries(order.map((n) => [n, files.get(n).map(([h, i]) => `${i}${code(h)}`.padStart(29, '0')).join('')])), events: Object.fromEntries([...events].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, r]) => [id, r.map(([a, b, k]) => `${a}-${b} ${k}`).join(',')])) },
  };
}

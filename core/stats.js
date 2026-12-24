// What a scoreboard objective can count by itself, and what that is called in each version.
import { helpers } from './graph.js';

/** Statistics that come in one flavour per block, item or entity. `old` is the name from 1.8 to 1.12. */
export const COUNTS = {
  mined: { name: 'Blocks mined', reg: 'block', old: 'mineBlock', eg: 'stone', say: 'mined' },
  used: { name: 'Items used', reg: 'item', old: 'useItem', eg: 'carrot_on_a_stick', say: 'used' },
  crafted: { name: 'Items crafted', reg: 'item', old: 'craftItem', eg: 'bread', say: 'crafted' },
  broken: { name: 'Tools worn out', reg: 'item', old: 'breakItem', eg: 'iron_pickaxe', say: 'broken' },
  picked_up: { name: 'Items picked up', reg: 'item', old: 'pickup', since: '1.9', eg: 'diamond', say: 'picked_up' },
  dropped: { name: 'Items dropped', reg: 'item', old: 'drop', since: '1.9', eg: 'dirt', say: 'dropped' },
  killed: { name: 'Mobs killed', reg: 'entity_type', old: 'killEntity', eg: 'zombie', say: 'killed' },
  killed_by: { name: 'Killed by a mob', reg: 'entity_type', old: 'entityKilledBy', eg: 'creeper', say: 'killed_by' },
  custom: { name: 'Everything else', reg: 'custom_stat', old: '', eg: 'jump', say: 'stat' },
};
/** Criteria that are not statistics. */
export const PLAIN = {
  dummy: { since: '1.5', about: 'Changes only when a command changes it.' },
  trigger: { since: '1.8', about: 'Players may change it themselves with /trigger, even without cheats.' },
  deathCount: { since: '1.5', about: 'Goes up when the player dies.' },
  playerKillCount: { since: '1.5', about: 'Goes up when the player kills another player.' },
  totalKillCount: { since: '1.5', about: 'Goes up when the player kills anything.' },
  health: { since: '1.5', about: 'The health of the player, 20 when full. Only the game can change it.', fixed: true },
  food: { since: '1.9', about: 'The food level, 20 when full. Only the game can change it.', fixed: true },
  air: { since: '1.9', about: 'Air left under water, 300 when full. Only the game can change it.', fixed: true },
  armor: { since: '1.9', about: 'Armour points, 20 for full diamond. Only the game can change it.', fixed: true },
  level: { since: '1.9', about: 'The experience level. Only the game can change it.', fixed: true },
  xp: { since: '1.9', about: 'All experience points collected. Only the game can change it.', fixed: true },
};
// every one of these is there in 1.8 already
const OLD = 'animalsBred boatOneCm climbOneCm crouchOneCm damageDealt damageTaken deaths diveOneCm drop fallOneCm fishCaught flyOneCm horseOneCm jump leaveGame minecartOneCm mobKills pigOneCm playOneMinute playerKills sprintOneCm swimOneCm talkedToVillager timeSinceDeath tradedWithVillager walkOneCm'.split(' ');
const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** The ids one can choose from. Distances are counted in centimetres and times in ticks. */
export function choices(kind, v, game) {
  if (kind !== 'custom') return game.reg.list(COUNTS[kind].reg, v.index);
  if (!v.brigadier) return OLD.map(snake).sort();
  const at = game.reg.covered.custom_stat; let i = v.index; while (!at.has(i) && i < game.timeline.list.length - 1) i++;
  return game.reg.list('custom_stat', i);
}
export const unitOf = (id) => (/_one_cm$/.test(id) ? 'cm' : /^(play_time|play_one_minute|time_since|sneak_time|total_world_time)/.test(id) ? 'ticks' : /^damage_/.test(id) ? 'tenths' : '');

/** @returns {{ criterion?: string, missing?: string }} */
export function criterion(kind, id, v, game, tables) {
  if (PLAIN[kind]) return v.since(PLAIN[kind].since) ? { criterion: kind } : { missing: `${kind} needs ${PLAIN[kind].since} or newer.` };
  const k = COUNTS[kind], b = String(id || k.eg).trim().replace(/^minecraft:/, '');
  if (!v.since('1.8')) return { missing: 'This page knows the names of statistics from 1.8 on.' };
  if (!v.brigadier) {
    if (kind === 'custom') return { criterion: `stat.${b.replace(/_([a-z])/g, (_, c) => c.toUpperCase())}` };
    if (k.since && !v.since(k.since)) return { missing: `${k.name} needs ${k.since} or newer.` };
    return { criterion: kind.startsWith('killed') ? `stat.${k.old}.${/[A-Z]/.test(b) ? b : helpers({ ...v, since: (x) => x !== '1.11' && v.since(x) }, game, tables).entity(b)}` : `stat.${k.old}.minecraft.${b}` };
  }
  return { criterion: `minecraft.${kind}:minecraft.${b.replace(':', '.')}` };
}
/** A name for the objective. Before 1.18 it could have 16 letters at most, so the longer ones lose their beginning or end. */
export function objectiveName(kind, id, v) {
  const clean = (s) => s.replace(/^minecraft:/, '').replace(/[^\w.+-]/g, '_'), b = clean(id || ''), full = PLAIN[kind] ? kind : kind === 'custom' ? b : `${kind}_${b}`;
  if (v.since('1.18') || full.length <= 16) return full || 'count';
  return (b.length <= 16 ? b : b.slice(0, 16)).replace(/_+$/, '');
}

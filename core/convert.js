// Rewrites commands for another version. Each rule belongs to the release that forced the change; going
// from A to B applies the rules in between, forwards or backwards. Whatever still does not parse
// afterwards is reported, never hidden.
import { Reader, parseValue, stringify, field } from './snbt.js';
import { loadFile } from './data.js';
import { soundName } from './sounds.js';
import { parseScript } from './script.js';

let tables;
export const loadConversion = async () => (tables ??= await loadFile('flattening.json'));

/** Split on spaces, keeping brackets and quotes together. */
export function split(text) {
  const out = []; let cur = '', depth = 0, q = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === '\\') cur += text[++i] ?? ''; else if (c === q) q = ''; continue; }
    if ((c === '"' || c === "'") && (depth || !cur || /[=:[{,]$/.test(cur))) { q = c; cur += c; continue; }
    if ('[{('.includes(c)) depth++; else if (']})'.includes(c)) depth = Math.max(0, depth - 1);
    if (c === ' ' && !depth) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

const GAME_RULES = { announceAdvancements: 'show_advancement_messages', commandBlocksEnabled: 'command_blocks_work', commandModificationBlockLimit: 'max_block_modifications', doDaylightCycle: 'advance_time', doEntityDrops: 'entity_drops', doImmediateRespawn: 'immediate_respawn', doInsomnia: 'spawn_phantoms', doLimitedCrafting: 'limited_crafting', doMobLoot: 'mob_drops', doMobSpawning: 'spawn_mobs', doPatrolSpawning: 'spawn_patrols', doTileDrops: 'block_drops', doTraderSpawning: 'spawn_wandering_traders', doVinesSpread: 'spread_vines', doWardenSpawning: 'spawn_wardens', doWeatherCycle: 'advance_weather', maxCommandChainLength: 'max_command_sequence_length', maxCommandForkCount: 'max_command_forks', naturalRegeneration: 'natural_health_regeneration', snowAccumulationHeight: 'max_snow_accumulation_height', spawnRadius: 'respawn_radius', spawnerBlocksEnabled: 'spawner_blocks_work' };
const INVERTED_RULES = { disableElytraMovementCheck: 'elytra_movement_check', disablePlayerMovementCheck: 'player_movement_check', disableRaids: 'raids' };
const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const flip = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [b, a]));

const ENTITIES_13 = { commandblock_minecart: 'command_block_minecart', ender_crystal: 'end_crystal', evocation_fangs: 'evoker_fangs', evocation_illager: 'evoker', eye_of_ender_signal: 'eye_of_ender', fireworks_rocket: 'firework_rocket', illusion_illager: 'illusioner', snowman: 'snow_golem', villager_golem: 'iron_golem', vindication_illager: 'vindicator', xp_bottle: 'experience_bottle', xp_orb: 'experience_orb' };
const PARTICLES_13 = { explode: 'poof', largeexplode: 'explosion', hugeexplosion: 'explosion_emitter', fireworksSpark: 'firework', wake: 'fishing', suspended: 'underwater', depthsuspend: 'underwater', magicCrit: 'enchanted_hit', largesmoke: 'large_smoke', spell: 'effect', instantSpell: 'instant_effect', mobSpell: 'entity_effect', mobSpellAmbient: 'ambient_entity_effect', witchMagic: 'witch', dripWater: 'dripping_water', dripLava: 'dripping_lava', angryVillager: 'angry_villager', happyVillager: 'happy_villager', townaura: 'mycelium', enchantmenttable: 'enchant', snowballpoof: 'item_snowball', slime: 'item_slime', mobappearance: 'elder_guardian', dragonbreath: 'dragon_breath', endRod: 'end_rod', damageIndicator: 'damage_indicator', sweepAttack: 'sweep_attack', totem: 'totem_of_undying', snowshovel: 'item_snowball' };
const ENCHANT = { 0: 'protection', 1: 'fire_protection', 2: 'feather_falling', 3: 'blast_protection', 4: 'projectile_protection', 5: 'respiration', 6: 'aqua_affinity', 7: 'thorns', 8: 'depth_strider', 9: 'frost_walker', 10: 'binding_curse', 16: 'sharpness', 17: 'smite', 18: 'bane_of_arthropods', 19: 'knockback', 20: 'fire_aspect', 21: 'looting', 22: 'sweeping', 32: 'efficiency', 33: 'silk_touch', 34: 'unbreaking', 35: 'fortune', 48: 'power', 49: 'punch', 50: 'flame', 51: 'infinity', 61: 'luck_of_the_sea', 62: 'lure', 70: 'mending', 71: 'vanishing_curse' };
const EFFECT = [, 'speed', 'slowness', 'haste', 'mining_fatigue', 'strength', 'instant_health', 'instant_damage', 'jump_boost', 'nausea', 'regeneration', 'resistance', 'fire_resistance', 'water_breathing', 'invisibility', 'blindness', 'night_vision', 'hunger', 'weakness', 'poison', 'wither', 'health_boost', 'absorption', 'saturation', 'glowing', 'levitation', 'luck', 'unluck'];
const MODE = { 0: 'survival', 1: 'creative', 2: 'adventure', 3: 'spectator', s: 'survival', c: 'creative', a: 'adventure', sp: 'spectator' };
const DIFFICULTY = { 0: 'peaceful', 1: 'easy', 2: 'normal', 3: 'hard', p: 'peaceful', e: 'easy', n: 'normal', h: 'hard' };

const bare = (s) => s.replace(/^minecraft:/, '');
const read = (text, mode) => { try { const r = new Reader(text), n = parseValue(r, mode, { single: true }); r.ws(); return r.done ? n : null; } catch { return null; } };
const obj = (entries) => ({ k: 'compound', entries });
const str = (v) => ({ k: 'string', v, quoted: true });
const num = (v, raw = String(v)) => ({ k: 'number', v, raw });
const rename = (n, map) => { for (const e of n.entries) if (map[e[0]]) e[0] = map[e[0]]; return n; };
const walk = (n, fn) => { if (!n) return; fn(n); if (n.k === 'compound') n.entries.forEach(([, x]) => walk(x, fn)); if (n.k === 'list') n.items.forEach((x) => walk(x, fn)); };

export class Converter {
  constructor(game, tables, from, to) { Object.assign(this, { game, tables, from, to, up: to.index >= from.index }); }
  crosses(id) { const i = this.game.timeline.indexOf(id); return this.up ? this.from.index < i && i <= this.to.index : this.to.index < i && i <= this.from.index; }

  /** @returns {{command, notes: string[], problems}} */
  run(command) {
    this.notes = [];
    const before = this.game.commands.check(command, this.from), direct = this.game.commands.check(command, this.to);
    let out = command;
    // a command written for some third version: leave it if it already works in the new one
    if (!(direct.ok && !before.ok)) { try { out = this.command(command); } catch (e) { this.notes.push(`Could not rewrite this one: ${e.message}`); out = command; } }
    if (out !== command && direct.ok && !direct.problems.length && !this.game.commands.check(out, this.to).ok) out = command;
    return { command: out, notes: out === command ? [] : [...new Set(this.notes)], problems: this.game.commands.check(out, this.to).problems };
  }
  note(s) { this.notes.push(s); }

  command(text) {
    const slash = text.startsWith('/') ? '/' : '';
    let t = split(text.slice(slash.length));
    if (this.up) {
      if (this.crosses('1.11')) t = this.ids11(t);
      if (this.crosses('1.13')) return slash + this.flatten(t).join(' ');
    } else if (this.crosses('1.13')) return t[0] === 'playsound' && !/\[/.test(t[3] || '') ? slash + this.sound(t).join(' ') : text;       // nothing maps new /execute back onto the old one reliably
    return slash + this.modern(t).join(' ');
  }

  // ------------------------------------------------------------------------------- 1.13 and later, both ways
  modern(t) {
    const c = t[0], up = this.up;
    if (c === 'playsound' || c === 'stopsound') return this.sound(t).map((x, i) => (i === 1 && c === 'playsound' ? x : this.word(x)));
    if (c === 'execute' || c === 'return') {
      const run = t.indexOf('run');
      if (run > 0) return [...t.slice(0, run).map((x) => this.word(x)), 'run', ...this.modern(t.slice(run + 1))];
      return t.map((x) => this.word(x));
    }
    if (this.crosses('1.17')) {
      if (up && c === 'replaceitem') { const n = t[1] === 'entity' ? 4 : 6; this.note('/replaceitem became /item replace in 1.17'); t = ['item', 'replace', ...t.slice(1, n), 'with', ...t.slice(n)]; }
      else if (!up && c === 'item' && t[1] === 'replace' && t.includes('with')) { this.note('/item replace was /replaceitem before 1.17'); t = ['replaceitem', ...t.slice(2, t.indexOf('with')), ...t.slice(t.indexOf('with') + 1)]; }
    }
    if (this.crosses('1.19')) {
      if (up && c === 'locatebiome') t = ['locate', 'biome', ...t.slice(1)];
      else if (up && c === 'locate' && t.length === 2) { t = ['locate', 'structure', /^(minecraft:)?village$/.test(t[1]) ? '#village' : t[1]]; this.note('/locate asks what to look for since 1.19'); } else if (up && c === 'placefeature') t = ['place', 'feature', ...t.slice(1)];
      else if (!up && c === 'locate' && t[1] === 'biome') t = ['locatebiome', ...t.slice(2)];
      else if (!up && c === 'locate' && t[1] === 'structure') t = ['locate', bare(t[2]).replace('#', '')];
    }
    if (this.crosses('1.20.2') && c === 'scoreboard' && t[2] === 'setdisplay') t = t.map((x) => (up && x === 'belowName' ? 'below_name' : !up && x === 'below_name' ? 'belowName' : x));
    if (this.crosses('1.21') && c === 'attribute' && t[3] === 'modifier') {
      const OP = { add: 'add_value', multiply_base: 'add_multiplied_base', multiply: 'add_multiplied_total' };
      if (up && t[4] === 'add' && OP[t[8]]) { this.note('Attribute modifiers have one id instead of a UUID and a name since 1.21'); t = [...t.slice(0, 5), t[6].toLowerCase().replace(/[^a-z0-9_.-]/g, '_') || 'modifier', t[7], OP[t[8]]]; }
      else if (!up && t[4] === 'add' && flip(OP)[t[7]]) { const id = bare(t[5]).replace(':', '_'); t = [...t.slice(0, 5), uuidFor(id), id, t[6], flip(OP)[t[7]]]; this.note('Attribute modifiers need a UUID before 1.21, so one was made from the id'); }
    }
    if (this.crosses('1.21.2') && c === 'attribute') {
      const now = up ? t[2]?.replace(/^(minecraft:)?(generic|player|zombie|horse)\./, '$1') : this.oldAttribute(t[2]);
      if (now && now !== t[2]) { this.note(up ? 'Attribute names lost their generic. prefix in 1.21.2' : 'Attribute names have a prefix before 1.21.2'); t = [...t]; t[2] = now; }
    }
    if (this.crosses('1.21.11')) {
      if (c === 'gamerule' && t[1]) t = this.gamerule(t);
      if (c === 'worldborder' && (t[1] === 'set' || t[1] === 'add') && /^\d+$/.test(t[3])) { this.note('/worldborder counts ticks instead of seconds since 1.21.11'); t = [...t]; t[3] = String(up ? t[3] * 20 : Math.round(t[3] / 20)); }
    }
    if (c === 'particle' && this.crosses('1.20.5')) t = this.particle(t);
    if (c === 'summon' && t[4]) t[4] = this.nbt(t[4]);
    if (c === 'data' && t[2] === 'entity') t = this.data(t);
    const text = c === 'tellraw' ? 2 : c === 'title' && /^(title|subtitle|actionbar)$/.test(t[2]) ? 3 : 0;
    if (text && t.length > text) return [...t.slice(0, text).map((x) => this.word(x)), this.text(t.slice(text).join(' '))];
    return t.map((x) => this.word(x));
  }

  /** /data names a place inside an entity, so the rules for its NBT apply to the path as well. */
  data(t) {
    const at = t[1] === 'merge' ? 0 : 4; t = [...t]; if (!at || !t[at]) return t;
    if (this.crosses('26.3')) {
      const now = t[at].replace(/\b(BlockState|block_state|carriedBlockState|inBlockState|DisplayState)\.(\w+)/, (m, a, b) => `${a}.${(this.up ? { Name: 'id', Properties: 'properties' } : { id: 'Name', properties: 'Properties' })[b] || b}`);
      if (now !== t[at]) { t[at] = now; this.note(this.up ? 'Block states say id instead of Name since 26.3' : 'Block states say Name instead of id before 26.3'); }
    }
    if (this.crosses('1.21.5') && /^(CustomName|text)$/.test(t[at]) && t[5] === 'set' && t[6] === 'value') {
      const n = read(t.slice(7).join(' '), this.from.snbt), now = n && (this.up ? n.k === 'string' && this.jsonToText(n.v) : str(this.textToJson(n)));
      if (now) { t = [...t.slice(0, 7), stringify(now, 'snbt', this.to)]; this.note('Names inside NBT are written directly instead of as quoted JSON since 1.21.5'); }
    }
    return t;
  }

  /** Sounds got new names in 1.9 and 1.13, and a category in 1.9. */
  sound(t) {
    const at = t[0] === 'playsound' ? 1 : 3; t = [...t];
    if (t[at]) { const name = bare(t[at]), now = soundName(name, this.from, this.to, this.tables, this.game); if (now !== name) { this.note(`The sound ${name} is called ${now} in ${this.to.id}`); t[at] = now; } }
    if (at === 1 && this.crosses('1.9')) { if (this.up) { if (t.length > 2) t.splice(2, 0, 'master'); this.note('/playsound asks for a category since 1.9'); } else { t.splice(2, 1); if (t.length < 3) t[2] = '@p'; this.note('/playsound has no category before 1.9'); } }
    return t;
  }

  /** Item stacks, block entity data and entity names wherever they turn up in a command. */
  word(x) {
    let out = x;
    if (this.crosses('1.16')) out = out.replace(this.up ? /\bzombie_pigman\b/g : /\bzombified_piglin\b/g, this.up ? 'zombified_piglin' : 'zombie_pigman');
    if (this.crosses('1.20.5')) {
      const it = this.up && out.match(/^([a-z0-9_:.#]+)(\{.*\})$/s), ot = !this.up && out.match(/^([a-z0-9_:.#]+)(\[.*\])$/s);
      if (it && this.game.reg.ranges('item', bare(it[1])) && !this.game.states.get(bare(it[1]), this.from.index)) { const n = read(it[2], 'strict'); if (n) { this.note('Item {NBT} became [components] in 1.20.5'); out = it[1] + this.toComponents(n); } }
      else if (ot && !this.game.states.get(bare(ot[1]), this.from.index)) { const n = this.fromComponents(ot[2]); if (n) { this.note('Item [components] were {NBT} before 1.20.5'); out = ot[1] + n; } }
    } else if (this.crosses('1.21.5') && /^[a-z0-9_:.*#]+\[/.test(out)) out = this.componentText(out);
    if (/^[a-z0-9_:.#]*(\[[^\]]*\])?\{/.test(out) || out.startsWith('{')) { const i = out.indexOf('{'); if (/^\{[A-Za-z_"]/.test(out.slice(i))) out = out.slice(0, i) + this.nbt(out.slice(i)); }
    return out;
  }

  nbt(text) {
    const n = read(text, this.from.snbt);
    if (!n) return text;
    let hit = false;
    if (this.crosses('26.3')) walk(n, (x) => {
      if (x.k !== 'compound') return;
      for (const e of x.entries) if (/^(BlockState|block_state|carriedBlockState|inBlockState|DisplayState)$/.test(e[0])) {
        if (!this.up && e[1].k === 'string') { e[1] = obj([['Name', e[1]]]); hit = true; } else if (e[1].k === 'compound') { rename(e[1], this.up ? { Name: 'id', Properties: 'properties' } : { id: 'Name', properties: 'Properties' }); hit = true; }
      }
    });
    if (hit) this.note(this.up ? 'Block states say id instead of Name since 26.3' : 'Block states say Name instead of id before 26.3');
    walk(n, (x) => { if (x.k === 'compound') for (const e of x.entries) if (e[0] === 'Command' && e[1].k === 'string') { const inner = new Converter(this.game, this.tables, this.from, this.to).run(e[1].v); if (inner.command !== e[1].v) { e[1] = str(inner.command); this.notes.push(...inner.notes); hit = true; } } });
    if (this.crosses('1.21.5')) for (const key of ['CustomName', 'text']) { const e = n.entries.find(([k]) => k === key); if (e) { const now = this.up ? (e[1].k === 'string' && this.jsonToText(e[1].v)) : str(this.textToJson(e[1])); if (now) { e[1] = now; hit = true; this.note('Names inside NBT are written directly instead of as quoted JSON since 1.21.5'); } } }
    return hit ? stringify(n, 'snbt', this.to) : text;
  }

  // ------------------------------------------------------------------------------- text
  text(src) {
    if (!this.crosses('1.21.5')) return src;
    const n = read(src, this.up ? 'json' : 'extended');
    if (!n) return src;
    this.note(this.up ? 'Text is written as SNBT since 1.21.5' : 'Text is written as JSON before 1.21.5');
    this.events(n);
    return stringify(n, this.up ? 'snbt' : 'json', this.to);
  }
  jsonToText(json) { const n = read(json, 'json'); if (!n) return null; this.events(n); return n; }
  textToJson(n) { this.events(n); return stringify(n, 'json', this.to); }
  events(n) {
    const CLICK = { open_url: 'url', run_command: 'command', suggest_command: 'command', change_page: 'page', copy_to_clipboard: 'value', open_file: 'path' };
    walk(n, (x) => {
      if (x.k !== 'compound') return;
      for (const e of x.entries) {
        if (e[0] === (this.up ? 'clickEvent' : 'click_event') && e[1].k === 'compound') {
          e[0] = this.up ? 'click_event' : 'clickEvent';
          const action = field(e[1], 'action')?.v, key = CLICK[action];
          for (const f of e[1].entries) { if (this.up && f[0] === 'value' && key) { f[0] = key; if (key === 'page') f[1] = num(Number(f[1].v)); } else if (!this.up && f[0] === key) { f[0] = 'value'; f[1] = str(String(f[1].v)); } }
        }
        if (e[0] === (this.up ? 'hoverEvent' : 'hover_event') && e[1].k === 'compound') {
          e[0] = this.up ? 'hover_event' : 'hoverEvent';
          const action = field(e[1], 'action')?.v, c = field(e[1], 'contents');
          if (this.up && action !== 'show_text' && c?.k === 'compound') e[1] = obj([['action', str(action)], ...c.entries.map(([k, v]) => [action === 'show_entity' ? ({ type: 'id', id: 'uuid' })[k] || k : k, v])]);
          else for (const f of e[1].entries) if (this.up && f[0] === 'contents') f[0] = 'value';
        }
      }
    });
  }

  // ------------------------------------------------------------------------------- game rules and attributes
  gamerule(t) {
    const name = bare(t[1]), out = [...t];
    if (this.up) {
      if (name === 'doFireTick') { this.note('doFireTick became fire_spread_radius_around_player in 1.21.11 (0 turns fire spread off)'); return ['gamerule', 'fire_spread_radius_around_player', ...(t[2] ? [t[2] === 'false' ? '0' : '128'] : [])]; }
      const now = GAME_RULES[name] || INVERTED_RULES[name] || (/[A-Z]/.test(name) ? snake(name) : name);
      if (now === name) return t;
      out[1] = now;
      if (INVERTED_RULES[name] && t[2]) out[2] = t[2] === 'true' ? 'false' : 'true';
    } else {
      const old = flip(GAME_RULES)[name] || flip(INVERTED_RULES)[name] || this.game.reg.list('game_rule', this.to.index).find((r) => snake(r) === name);
      if (!old) return t;
      out[1] = old;
      if (flip(INVERTED_RULES)[name] && t[2]) out[2] = t[2] === 'true' ? 'false' : 'true';
    }
    this.note(`Game rule ${name} is called ${out[1]} ${this.up ? 'since' : 'before'} 1.21.11`);
    return out;
  }
  oldAttribute(name) { const b = bare(name || ''); return this.game.reg.list('attribute', this.game.timeline.indexOf('1.21')).find((x) => x.replace(/^[a-z]+\./, '') === b) || (['max_health', 'follow_range', 'knockback_resistance', 'movement_speed', 'flying_speed', 'attack_damage', 'attack_knockback', 'attack_speed', 'armor', 'armor_toughness', 'luck'].includes(b) ? `generic.${b}` : name); }

  particle(t) {
    if (this.up && (t[1] === 'dust' || t[1] === 'minecraft:dust') && t.length > 5) { this.note('Particle settings moved into {…} in 1.20.5'); const f = (x) => (/\./.test(x) ? x : `${x}.0`); return ['particle', `dust{color:[${t.slice(2, 5).map(f)}],scale:${f(t[5])}}`, ...t.slice(6)]; }
    if (this.up && /^(minecraft:)?(block|falling_dust|block_marker)$/.test(t[1])) { this.note('Particle settings moved into {…} in 1.20.5'); return ['particle', `${t[1]}{block_state:"${bare(t[2]).replace(/\[.*/, '')}"}`, ...t.slice(3)]; }
    if (!this.up && this.crosses('1.20.5') && /\{/.test(t[1])) {
      const at = t[1].indexOf('{'), name = t[1].slice(0, at), n = read(t[1].slice(at), this.from.snbt); if (!n) return t;
      const c = field(n, 'color'), b = field(n, 'block_state'), id = b?.k === 'compound' ? (field(b, 'Name') || field(b, 'id'))?.v : b?.v;
      this.note('Particle settings moved into {…} in 1.20.5');
      return ['particle', name, ...(bare(name) === 'dust' && c?.items ? [...c.items.map((x) => String(x.v)), String(field(n, 'scale')?.v ?? 1)] : id ? [bare(String(id))] : []), ...t.slice(2)];
    }
    return t;
  }

  // ------------------------------------------------------------------------------- items: NBT ↔ components
  toComponents(n) {
    const out = [], left = [], put = (k, x) => out.push(`${k}=${stringify(x, 'snbt', this.to)}`);
    const text = (s) => (this.to.text === 'snbt' ? this.jsonToText(s) || str(s) : str(s));
    const levels = (l) => obj(l.items.map((e) => [bare(String(field(e, 'id')?.v ?? '')).replace(/^sweeping$/, 'sweeping_edge'), num(field(e, 'lvl')?.v ?? 1)]));
    const blocks = (l) => obj([['blocks', l]]);
    for (const [k, x] of n.entries) switch (k) {
      case 'Damage': put('damage', num(x.v)); break;
      case 'Unbreakable': if (x.v) out.push('unbreakable={}'); break;
      case 'RepairCost': put('repair_cost', num(x.v)); break;
      case 'CustomModelData': out.push(this.to.since('1.21.4') ? `custom_model_data={floats:[${x.v}]}` : `custom_model_data=${x.v}`); break;
      case 'Enchantments': put('enchantments', levels(x)); break;
      case 'StoredEnchantments': put('stored_enchantments', levels(x)); break;
      case 'CanPlaceOn': put('can_place_on', blocks(x)); break;
      case 'CanDestroy': put('can_break', blocks(x)); break;
      case 'EntityTag': out.push(`entity_data=${this.nbt(stringify(x, 'snbt', this.from))}`); break;
      case 'BlockEntityTag': out.push(`block_entity_data=${this.nbt(stringify(x, 'snbt', this.from))}`); break;
      case 'BlockStateTag': put('block_state', x); break;
      case 'Potion': put('potion_contents', obj([['potion', x]])); break;
      case 'SkullOwner': put('profile', x.k === 'string' ? obj([['name', x]]) : rename(x, { Name: 'name', Id: 'id' })); break;
      case 'HideFlags': this.note('HideFlags has no single replacement. Use tooltip_display instead'); break;
      case 'display':
        for (const [d, y] of x.entries) {
          if (d === 'Name') put('custom_name', text(y.v)); else if (d === 'Lore') put('lore', { k: 'list', items: y.items.map((s) => text(s.v)) }); else if (d === 'color') put('dyed_color', num(y.v)); else left.push([d, y]);
        } break;
      case 'AttributeModifiers': put('attribute_modifiers', { k: 'list', items: x.items.map((m, i) => { const g = (f) => field(m, f), op = ['add_value', 'add_multiplied_base', 'add_multiplied_total'][g('Operation')?.v ?? 0], type = bare(String(g('AttributeName')?.v ?? '')); return obj([['type', str(this.to.since('1.21.2') ? type.replace(/^[a-z]+\./, '') : type)], ...(this.to.since('1.21') ? [['id', str(`modifier_${i + 1}`)]] : [['name', str(g('Name')?.v ?? 'modifier')], ['uuid', g('UUID') || { k: 'array', type: 'I', items: [1, 2, 3, i + 4].map((q) => num(q)) }]]), ['amount', g('Amount') || num(0)], ['operation', str(op)], ...(g('Slot') ? [['slot', g('Slot')]] : [])]); }) }); break;
      default: left.push([k, x]);
    }
    if (left.length) put('custom_data', obj(left));
    return out.length ? `[${out.join(',')}]` : '';
  }
  fromComponents(src) {
    const parts = components(src);
    if (!parts) return null;
    const out = [], display = [];
    const text = (n) => (this.from.text === 'snbt' ? this.textToJson(n) : n.v);
    const list = (n) => { const l = field(n, 'levels') || n; return { k: 'list', items: l.entries.map(([id, lvl]) => obj([['id', str(id === 'sweeping_edge' ? 'sweeping' : id)], ['lvl', num(lvl.v, `${lvl.v}s`)]])) }; };
    for (const [name, value] of parts) {
      const n = read(value, this.from.snbt); if (!n) return null;
      switch (bare(name)) {
        case 'damage': out.push(['Damage', num(n.v)]); break;
        case 'unbreakable': out.push(['Unbreakable', num(1, '1b')]); break;
        case 'repair_cost': out.push(['RepairCost', num(n.v)]); break;
        case 'custom_model_data': out.push(['CustomModelData', num(n.k === 'number' ? n.v : field(n, 'floats')?.items[0]?.v ?? 0)]); break;
        case 'enchantments': out.push(['Enchantments', list(n)]); break;
        case 'stored_enchantments': out.push(['StoredEnchantments', list(n)]); break;
        case 'custom_name': display.push(['Name', str(text(n))]); break;
        case 'lore': display.push(['Lore', { k: 'list', items: n.items.map((x) => str(text(x))) }]); break;
        case 'dyed_color': display.push(['color', num(n.v ?? field(n, 'rgb')?.v)]); break;
        case 'entity_data': out.push(['EntityTag', n]); break;
        case 'block_entity_data': out.push(['BlockEntityTag', n]); break;
        case 'custom_data': out.push(...n.entries); break;
        case 'potion_contents': out.push(['Potion', field(n, 'potion') || n]); break;
        default: this.note(`${bare(name)} has no counterpart before 1.20.5 and was left out`);
      }
    }
    if (display.length) out.unshift(['display', obj(display)]);
    return out.length ? stringify(obj(out), 'snbt', this.to) : '';
  }
  componentText(x) {
    const i = x.indexOf('['), parts = components(x.slice(i));
    if (!parts) return x;
    let hit = false;
    const out = parts.map(([name, value]) => {
      const b = bare(name);
      if (!['custom_name', 'item_name', 'lore'].includes(b)) return value === null ? name : `${name}=${value}`;
      const n = read(value, this.from.snbt); if (!n) return `${name}=${value}`;
      const one = (y) => (this.up ? (y.k === 'string' && this.jsonToText(y.v)) || y : str(this.textToJson(y)));
      hit = true;
      return `${name}=${stringify(b === 'lore' ? { k: 'list', items: n.items.map(one) } : one(n), 'snbt', this.to)}`;
    });
    if (hit) this.note(this.up ? 'Item names are written directly instead of as quoted JSON since 1.21.5' : 'Item names are quoted JSON before 1.21.5');
    return `${x.slice(0, i)}[${out.join(',')}]`;
  }

  // ------------------------------------------------------------------------------- up to 1.11: entity names
  ids11(t) {
    const E = this.tables.entities, swap = (x) => (E[x] ? (this.note(`${x} is called ${E[x]} since 1.11`), E[x]) : x);
    return t.map((x, i) => (t[0] === 'summon' && i === 1 ? swap(x) : x.replace(/(type=!?)([A-Z][A-Za-z]+)/g, (_, a, b) => a + (b === 'Player' ? 'player' : swap(b))).replace(/(\bid:"?)([A-Z][A-Za-z]+)/g, (_, a, b) => a + swap(b))));
  }

  // ------------------------------------------------------------------------------- 1.13: the flattening
  flatten(t) {
    const S = (x) => (x?.startsWith('@') ? this.selector(x) : x), c = t[0];
    const done = (out, why) => { if (why) this.note(why); const saved = this.from; this.from = this.game.timeline.get('1.13'); const r = this.modern(out); this.from = saved; return r; };
    const item = (from) => { const [id, count, data, ...tag] = t.slice(from); return [this.item(id, data, tag.join(' ')), ...(count && count !== '1' ? [count] : count ? ['1'] : [])]; };
    switch (c) {
      case 'execute': {
        const who = S(t[1]), pos = t.slice(2, 5);
        let rest = t.slice(5); const parts = ['as', who, 'at', '@s'];
        if (pos.some((p) => p !== '~')) parts.push('positioned', ...pos);
        if (rest[0] === 'detect') { parts.push('if', 'block', ...rest.slice(1, 4), this.block(rest[4], rest[5])); rest = rest.slice(6); }
        this.note('/execute is written as … at … run … since 1.13');
        const inner = this.flatten(split(rest.join(' ').replace(/^\//, '')));
        return ['execute', ...parts, ...(inner[0] === 'execute' ? inner.slice(1) : ['run', ...inner])];
      }
      case 'give': return done(['give', S(t[1]), ...item(2)]);
      case 'clear': { const [id, data, max, ...tag] = t.slice(2); return done(['clear', ...(t[1] ? [S(t[1])] : []), ...(id ? [this.item(id, data === '-1' ? undefined : data, tag.join(' '))] : []), ...(max && max !== '-1' ? [max] : [])]); }
      case 'replaceitem': { const n = t[1] === 'entity' ? 4 : 6; return done(['replaceitem', t[1], ...t.slice(2, n).map((x) => S(x).replace(/^slot\./, '')), ...item(n)]); }
      case 'setblock': return done(['setblock', ...t.slice(1, 4), this.block(t[4], t[5], t.slice(7).join(' ')), ...(t[6] && t[6] !== 'replace' ? [t[6]] : [])]);
      case 'fill': { const tail = t[9] === 'replace' ? ['replace', ...(t[10] ? [this.block(t[10], t[11])] : [])] : t[9] ? [t[9]] : []; return done(['fill', ...t.slice(1, 7), this.block(t[7], t[8], t[9] === 'replace' ? '' : t.slice(10).join(' ')), ...tail]); }
      case 'testforblock': return done(['execute', 'if', 'block', ...t.slice(1, 4), this.block(t[4], t[5], t.slice(6).join(' '))], '/testforblock became /execute if block in 1.13');
      case 'testforblocks': return done(['execute', 'if', 'blocks', ...t.slice(1, 10), t[10] || 'all'], '/testforblocks became /execute if blocks in 1.13');
      case 'testfor': return done(['execute', 'if', 'entity', t[2] ? this.selector(t[1], [`nbt=${t.slice(2).join(' ')}`]) : S(t[1])], '/testfor became /execute if entity in 1.13');
      case 'entitydata': return done(['data', 'merge', 'entity', this.one(S(t[1])), t.slice(2).join(' ')], '/entitydata became /data merge entity in 1.13');
      case 'blockdata': return done(['data', 'merge', 'block', ...t.slice(1)], '/blockdata became /data merge block in 1.13');
      case 'effect': {
        if (t[2] === 'clear') return done(['effect', 'clear', S(t[1])], '/effect has give and clear since 1.13');
        const e = EFFECT[t[2]] || t[2];
        return done(t[3] === '0' ? ['effect', 'clear', S(t[1]), e] : ['effect', 'give', S(t[1]), e, ...t.slice(3)], '/effect has give and clear since 1.13');
      }
      case 'enchant': return done(['enchant', S(t[1]), ENCHANT[t[2]] || t[2], ...t.slice(3)]);
      case 'gamemode': case 'defaultgamemode': return done([c, MODE[t[1]] || t[1], ...t.slice(2).map(S)]);
      case 'difficulty': return done([c, DIFFICULTY[t[1]] || t[1]]);
      case 'xp': { const L = /l$/i.test(t[1]); return done(['experience', 'add', S(t[2] || '@s'), t[1].replace(/l$/i, ''), L ? 'levels' : 'points'], '/xp became /experience add in 1.13'); }
      case 'toggledownfall': this.note('/toggledownfall is gone since 1.13. This turns the weather to clear'); return ['weather', 'clear'];
      case 'summon': return done(['summon', ENTITIES_13[bare(t[1])] || t[1], ...t.slice(2, 5), ...(t[5] ? [this.entityNbt(t.slice(5).join(' '))] : [])]);
      case 'particle': if (t[1] === 'reddust') {
        // with count 0 the spread was the colour, and red 0 meant 1
        const [dx, dy, dz, speed = '0', count] = t.slice(5, 10).map(Number), own = count === 0 && speed > 0, c = own ? [dx * speed || 1, dy * speed, dz * speed].map((x) => String(Math.round(Math.max(0, Math.min(1, x)) * 1000) / 1000)) : ['1', '0', '0'];
        return done(['particle', 'dust', ...c, '1', ...t.slice(2, 5), ...(own ? ['0', '0', '0', '0', '1'] : [...t.slice(5, 9), t[9] || '1']), ...(t[10] ? [t[10]] : []), ...(t[11] ? [S(t[11])] : [])], 'reddust is called dust since 1.13, and its colour is written out');
      }
      return done(['particle', PARTICLES_13[t[1]] || t[1], ...t.slice(2, 9), ...(t[9] ? [t[9]] : t.length === 9 ? ['0'] : []), ...(t[10] ? [t[10]] : []), ...(t[11] ? [S(t[11])] : [])]);
      case 'playsound': case 'stopsound': return done(this.sound(t).map((x, i) => (i === 1 && c === 'playsound' ? x : S(x))));
      case 'time': return done(t);
      case 'title': return done([c, S(t[1]), t[2], ...(t[3] ? [t.slice(3).join(' ')] : [])]);
      case 'function': if (t[2]) return done(['execute', t[2], 'entity', S(t[3]), 'run', 'function', t[1]]); return done(t);
      case 'scoreboard': return done(this.scoreboard(t, S));
      case 'recipe': case 'advancement': return done(t.map(S));
      default: return done(t.map(S));
    }
  }
  scoreboard(t, S) {
    if (t[1] === 'teams') {
      this.note('/scoreboard teams became /team in 1.13');
      const a = t[2];
      if (a === 'option') return ['team', 'modify', t[3], t[4] === 'friendlyfire' ? 'friendlyFire' : t[4], ...t.slice(5)];
      if (a === 'leave') return ['team', 'leave', ...(t.length > 3 ? t.slice(3).map(S) : ['@s'])];
      if (a === 'add' && t[4]) return ['team', 'add', t[3], JSON.stringify(t.slice(4).join(' '))];
      return ['team', a, ...t.slice(3).map(S)];
    }
    if (t[1] === 'objectives' && t[2] === 'add') return ['scoreboard', 'objectives', 'add', t[3], this.criterion(t[4]), ...(t[5] ? [JSON.stringify(t.slice(5).join(' '))] : [])];
    if (t[2] === 'tag') { this.note('/scoreboard players tag became /tag in 1.13'); return ['tag', t[6] ? this.selector(t[3], [`nbt=${t.slice(6).join(' ')}`]) : S(t[3]), t[4], ...(t[5] ? [t[5]] : [])]; }
    if (t[2] === 'test') { this.note('/scoreboard players test became /execute if score in 1.13'); const lo = t[5] === '*' ? '' : t[5], hi = !t[6] || t[6] === '*' ? '' : t[6]; return ['execute', 'if', 'score', this.one(S(t[3])), t[4], 'matches', lo === hi ? lo : `${lo}..${hi}`]; }
    if (/^(set|add|remove)$/.test(t[2]) && t[6]) return ['scoreboard', 'players', t[2], this.selector(t[3], [`nbt=${t.slice(6).join(' ')}`]), t[4], t[5]];
    return t.map(S);
  }
  criterion(c) {
    const m = c.match(/^stat\.(.*)$/); if (!m) return c;
    const [kind, ...rest] = m[1].split('.'), id = rest.join(':');
    const map = { mineBlock: 'mined', useItem: 'used', craftItem: 'crafted', breakItem: 'broken', pickup: 'picked_up', drop: 'dropped', killEntity: 'killed', entityKilledBy: 'killed_by' };
    this.note('Statistic criteria were renamed in 1.13');
    return map[kind] ? `minecraft.${map[kind]}:minecraft.${bare(id)}` : `minecraft.custom:minecraft.${snake(kind)}`;
  }

  selector(x, extra = []) {
    const m = x.match(/^(@[a-z])(?:\[(.*)\])?$/s);
    if (!m) return x;
    const old = {}, order = [];
    for (const p of (m[2] || '').split(',').filter(Boolean)) { const i = p.indexOf('='); old[p.slice(0, i).trim()] = p.slice(i + 1).trim(); order.push(p.slice(0, i).trim()); }
    if (!order.length && !extra.length) return x;
    const out = [], range = (min, max) => (min !== undefined && min === max ? min : `${min ?? ''}..${max ?? ''}`), scores = {};
    for (const k of order) {
      const v = old[k], s = k.match(/^score_(.+?)(_min)?$/);
      if (s) { (scores[s[1]] ??= {})[s[2] ? 'min' : 'max'] = v; continue; }
      switch (k) {
        case 'r': out.push(`distance=${range(old.rm, v)}`); break; case 'rm': if (old.r === undefined) out.push(`distance=${v}..`); break;
        case 'l': out.push(`level=${range(old.lm, v)}`); break; case 'lm': if (old.l === undefined) out.push(`level=${v}..`); break;
        case 'rx': out.push(`x_rotation=${range(old.rxm, v)}`); break; case 'rxm': if (old.rx === undefined) out.push(`x_rotation=${v}..`); break;
        case 'ry': out.push(`y_rotation=${range(old.rym, v)}`); break; case 'rym': if (old.ry === undefined) out.push(`y_rotation=${v}..`); break;
        case 'c': out.push(`limit=${Math.abs(v)}`); if (!/^@[pr]/.test(x)) out.push(`sort=${v < 0 ? 'furthest' : 'nearest'}`); break;
        case 'm': { const n = v.startsWith('!') ? '!' : ''; const g = MODE[v.replace('!', '')] || v.replace('!', ''); if (g !== '-1') out.push(`gamemode=${n}${g}`); break; }
        case 'type': { const n = v.startsWith('!') ? '!' : '', id = v.replace('!', ''); out.push(`type=${n}${ENTITIES_13[id] || id}`); break; }
        default: out.push(`${k}=${v}`);
      }
    }
    if (Object.keys(scores).length) out.push(`scores={${Object.entries(scores).map(([k, r]) => `${k}=${range(r.min, r.max)}`).join(',')}}`);
    this.note('Selector options were renamed in 1.13');
    // @r[type=…] could pick any entity; now that is @e with a random sort
    const base = m[1] === '@r' && old.type && !/player/i.test(old.type) ? (out.push('sort=random', ...(old.c ? [] : ['limit=1'])), '@e') : m[1];
    return `${base}[${[...out, ...extra].join(',')}]`;
  }
  one(sel) { return /^@[ae]/.test(sel) && !/limit=/.test(sel) ? (sel.endsWith(']') ? `${sel.slice(0, -1)},limit=1]` : `${sel}[limit=1]`) : sel; }

  block(id = '', data = '0', tag = '') {
    const name = bare(id), F = this.tables;
    const numeric = /^\d+$/.test(name) ? name : Object.keys(F.numeric).find((k) => F.numeric[k] === name && k < 256);
    const plain = [0, 1, 2, 3, 4, 5].map((m) => F.blocks[`${numeric}:${m}`]).find(Boolean);
    let out;
    if (/^-?\d+$/.test(data) || data === '*') {
      const meta = data === '-1' || data === '*' ? null : data;
      out = F.blocks[`${numeric}:${meta ?? 0}`] ?? plain?.replace(/\[.*/, '') ?? name;
      if (meta === null) out = out.replace(/\[.*/, '');
    } else { out = (plain ?? name).replace(/\[.*/, ''); const keep = data === 'default' ? '' : data; if (keep) out += `[${keep}]`; }
    if (bare(out).replace(/\[.*/, '') !== name || out.includes('[')) this.note('Blocks have their own names and states instead of data values since 1.13');
    return this.trimStates(out) + (tag ? this.blockNbt(tag) : '');
  }
  /** Drop the states that are at their default anyway. */
  trimStates(b) {
    const m = b.match(/^([^[]+)\[(.*)\]$/); if (!m) return b;
    const st = this.game.states.get(bare(m[1]), this.game.timeline.indexOf('1.13'));
    const keep = m[2].split(',').filter((p) => { const [k, v] = p.split('='); return st?.[k] && st[k][0] !== v; });
    return keep.length ? `${m[1]}[${keep.join(',')}]` : m[1];
  }
  blockNbt(tag) {
    const n = read(tag, 'legacy'); if (!n) return tag;
    walk(n, (x) => { if (x.k === 'compound') for (const e of x.entries) if (e[0] === 'Command' && e[1].k === 'string') { const up = new Converter(this.game, this.tables, this.from, this.to).run(e[1].v); e[1] = str(up.command); this.notes.push(...up.notes); } });
    return stringify(n, 'snbt', this.game.timeline.get('1.13'));
  }
  entityNbt(tag) { return this.blockNbt(tag); }

  item(id = '', data, tag = '') {
    const F = this.tables, name = bare(id), numeric = /^\d+$/.test(name) ? name : Object.keys(F.numeric).find((k) => F.numeric[k] === name);
    const damageable = this.game.reg.ranges('item', name) && /_(sword|pickaxe|axe|shovel|hoe|helmet|chestplate|leggings|boots)$|^(bow|shears|fishing_rod|flint_and_steel|shield|elytra|carrot_on_a_stick)$/.test(name);
    let out = damageable ? name : (data === undefined ? F.items[`${numeric}:0`] : F.items[`${numeric}:${data}`]) ?? F.items[`${numeric}:0`] ?? name;
    if (out !== name) this.note('Items have their own names instead of data values since 1.13');
    const n = tag ? read(tag, 'legacy') : obj([]);
    if (!n) return out + tag;
    if (damageable && data > 0) n.entries.push(['Damage', num(Number(data))]);
    for (const e of n.entries) {
      if (e[0] === 'ench' || e[0] === 'StoredEnchantments') { if (e[0] === 'ench') e[0] = 'Enchantments'; for (const x of e[1].items) for (const f of x.entries) if (f[0] === 'id' && ENCHANT[f[1].v]) f[1] = str(ENCHANT[f[1].v]); this.note('Enchantments go by name instead of number since 1.13'); }
      if (e[0] === 'display') for (const f of e[1].entries) { if (f[0] === 'Name') f[1] = str(JSON.stringify({ text: f[1].v })); if (f[0] === 'Lore') f[1].items = f[1].items.map((s) => str(JSON.stringify({ text: s.v }))); }
    }
    return out + (n.entries.length ? stringify(n, 'snbt', this.game.timeline.get('1.14')) : '');
  }
}

/** Rewrites single commands for another version and remembers the answers. Releases with no rule between them
 *  share them: only sounds are looked up release by release. */
const RULES = ['1.9', '1.11', '1.13', '1.14', '1.16', '1.17', '1.19', '1.19.4', '1.20.2', '1.20.3', '1.20.5', '1.21', '1.21.2', '1.21.4', '1.21.5', '1.21.11', '26.1', '26.3'];
export function rewriter(game, tables, from, to) {
  if (!canConvert(game, from, to)) return (c) => c;
  const conv = new Converter(game, tables, from, to), span = RULES.filter((id) => game.timeline.has(id) && conv.crosses(id)).join(), all = (game.rewritten ??= new Map());
  const book = (key) => { if (!all.has(key)) { if (all.size > 40) all.delete(all.keys().next().value); all.set(key, new Map()); } return all.get(key); };
  const shared = book(`${from.id} ${conv.up} ${span}`), mine = book(`${from.id} ${to.id}`);
  return (command) => { const known = /sound /.test(command) ? mine : shared; let r = known.get(command); if (r === undefined) known.set(command, (r = conv.run(command).command)); return r; };
}

/** [a=1,b={…}] → [[a,'1'],[b,'{…}']] */
function components(src) {
  const inner = src.slice(1, -1), out = [];
  let depth = 0, q = '', from = 0;
  for (let i = 0; i <= inner.length; i++) {
    const c = inner[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '"' || c === "'") q = c; else if ('[{'.includes(c)) depth++; else if (']}'.includes(c)) depth--;
    if (c === undefined || (c === ',' && !depth)) { const p = inner.slice(from, i).trim(); if (p) { const e = p.indexOf('='); out.push(e < 0 ? [p, null] : [p.slice(0, e).trim(), p.slice(e + 1).trim()]); } from = i + 1; }
  }
  return out;
}
function uuidFor(s) { let h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x7f4a7c15]; for (const c of s) h = h.map((x, i) => Math.imul(x ^ (c.charCodeAt(0) + i), 0x01000193) >>> 0); const x = h.map((n) => n.toString(16).padStart(8, '0')).join(''); return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-a${x.slice(17, 20)}-${x.slice(20, 32)}`; }

/** New /execute, selectors and block states have no dependable way back, so nothing is rewritten to before 1.13. */
export const canConvert = (game, from, to) => to.index >= from.index || to.brigadier || !from.brigadier;

/** Convert every command in a script, leaving headings, comments, spacing and modifiers as they are. */
export async function convertScript(text, game, from, to) {
  const conv = new Converter(game, await loadConversion(), from, to), doc = parseScript(text), lines = text.replace(/\r/g, '').split('\n'), changes = [], left = [];
  for (const info of doc.lines) {
    if (!info.item) continue;
    const src = info.item.source, r = conv.run(src);
    if (r.command !== src) { lines[info.line] = info.raw.slice(0, info.item.col) + r.command; changes.push({ line: info.line, before: src, after: r.command, notes: r.notes }); }
    const hard = r.problems.filter((p) => p.severity === 'error');
    if (hard.length) left.push({ line: info.line, command: r.command, message: hard[0].message });
  }
  return { text: lines.join('\n'), changes, left };
}

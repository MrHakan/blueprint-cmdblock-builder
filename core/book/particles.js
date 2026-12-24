// What every particle is, and a command that shows it well. The preview plays exactly this command:
// tools/previews/DumpMotion.java lets the game run it and writes down what it draws.
//
//   text, options as written after the name, [spread x y z], speed, count, ticks between commands, stage
// What stands on the stage, and how far above the ground the particles start there.
export const PLACES = { villager: 2.1, soul_air: 1.4, stone: 1.1, campfire: 0.6, campfire_hay: 0.6, cherry: 2.95, oak: 2.95, pale_oak: 2.95, poplar_red: 2.95, poplar_orange: 2.95, poplar_yellow: 2.95, composter: 1.05, torch: 0.7, copper_torch: 0.7, soul_torch: 0.7, zombie: 1.2, dripstone: 3.1, ceiling: 2.95, crying: 2.95, beehive: 2.95, sand_above: 2.95, spore_blossom: 3.1, redstone: 0.3, pot: 1.2, sniffer_egg: 0.5, lightning_rod: 1.1, enchanting: 1.3, end_rod: 1, bee: 1.6, pond: 0.05, sulfur: 0.1, flowers: 0.5, cow: 1.5, baby_cow: 1, slime: 0.1, sulfur_cube: 0.1, ground: 0.05, fire: 0.7, lava: 0.05, mycelium: 0.1, conduit: 1.3, note_block: 1.2, nether_portal: 1.2, respawn_anchor: 1.05, copper: 0.5, sculk: 0.1, sculk_catalyst: 1.15, shrieker: 0.6, candle: 0.55, panda: 0.7, powder_snow: 0.6, warden: 1.6, soul_sand: 0.1, trial_spawner: 1, trial_spawner_ominous: 1, vault: 0.6, sculk_sensor: 0.6, crafter: 1.05, witch: 2.2, llama: 1.6, water_squid: 1.2, water_glow_squid: 1.2, water_dolphin: 1.2 };
/** Height above the ground at which the command is run. */
export const heightOf = (p) => PLACES[p.stage] ?? 1;

const P = (text, opt, spread, speed, count, every, stage = '') => ({ text, opt, spread, speed, count, every, stage });

export const PARTICLES = {
  angry_villager: P('Grey storm clouds. They appear above a villager you hit, and above two villagers who find no bed for a baby.', '', [0.5, 0.3, 0.5], 0, 3, 12, 'villager'),
  ash: P('Fine dark ash that drifts down. It fills the air of the soul sand valley.', '', [1.5, 1, 1.5], 0, 6, 3, 'soul_air'),
  block: P('Crumbs of a block, as when you break it or run over it. You choose the block.', '{block_state:"stone"}', [0.3, 0.3, 0.3], 0.1, 12, 14, 'stone'),
  block_crumble: P('Crumbs of a block that fall straight down. A creaking falls apart like this. You choose the block.', '{block_state:"pale_oak_wood"}', [0.3, 0.6, 0.3], 0.1, 10, 12, ''),
  block_marker: P('A flat picture of a block that stays in place for four seconds. Holding a barrier shows hidden barriers this way.', '{block_state:"barrier"}', [0, 0, 0], 0, 1, 82, ''),
  bubble: P('Small bubbles that rise in water and burst at the surface. Splashing, swimming and guardians make them. They vanish at once outside water.', '', [0.6, 0.4, 0.6], 0.1, 4, 3, 'water'),
  bubble_column_up: P('The fast bubbles of a bubble column above soul sand. They only live in water.', '{pop_chance:0.5}', [0.3, 0.1, 0.3], 0.1, 4, 2, 'water_soul'),
  bubble_pop: P('A bubble at the moment it bursts.', '', [0.5, 0.3, 0.5], 0.02, 3, 4, ''),
  campfire_cosy_smoke: P('A slow, tall column of smoke, from a campfire. With count 0 the three numbers give the direction.', '', [0, 1, 0], 0.07, 0, 6, 'campfire'),
  campfire_signal_smoke: P('The much taller smoke of a campfire on a hay bale, which can be seen from far away.', '', [0, 1, 0], 0.07, 0, 6, 'campfire_hay'),
  cherry_leaves: P('Pink petals that sail down from cherry leaves.', '', [1.2, 0.1, 1.2], 0, 1, 5, 'cherry'),
  cloud: P('White puffs, also seen when a wet sponge dries in the Nether or an illusioner vanishes.', '', [0.3, 0.2, 0.3], 0.05, 6, 6, ''),
  composter: P('Green sparkles above a composter when something is added.', '', [0.4, 0.1, 0.4], 0, 4, 6, 'composter'),
  copper_fire_flame: P('The green flame of copper torches and copper fire.', '', [0.15, 0.1, 0.15], 0.01, 2, 4, 'copper_torch'),
  crimson_spore: P('Red spores in the air of the crimson forest.', '', [1.5, 1, 1.5], 0, 5, 3, 'crimson'),
  crit: P('Brown stars for a critical hit, and behind a fully drawn arrow.', '', [0.3, 0.4, 0.3], 0.4, 10, 12, 'zombie'),
  current_down: P('Bubbles that whirl downwards above a magma block in water. They only live in water.', '{radius:0.4}', [0.2, 0.1, 0.2], 0, 3, 2, 'water_magma'),
  damage_indicator: P('Dark hearts that fly off a mob when you hurt it. More damage makes more of them.', '', [0.2, 0.3, 0.2], 0.2, 5, 12, 'zombie'),
  dolphin: P('Blue sparkles behind the fins of a dolphin that swims fast.', '', [0.6, 0.3, 0.6], 0.01, 4, 3, 'water_dolphin'),
  dragon_breath: P('Purple breath of the ender dragon. The first number is how strongly it is blown.', '{power:1.0}', [0.4, 0.1, 0.4], 0.02, 5, 3, 'end'),
  dripping_dripstone_lava: P('A lava drop that forms under pointed dripstone with lava above it.', '', [0, 0, 0], 0, 1, 30, 'dripstone'),
  dripping_dripstone_water: P('A water drop that forms under pointed dripstone.', '', [0, 0, 0], 0, 1, 26, 'dripstone'),
  dripping_honey: P('A honey drop that hangs from a full beehive before it falls.', '', [0.2, 0, 0.2], 0, 1, 20, 'beehive'),
  dripping_lava: P('A lava drop that hangs from a ceiling with lava above it, then falls.', '', [0.3, 0, 0.3], 0, 1, 18, 'ceiling'),
  dripping_obsidian_tear: P('A purple drop from crying obsidian.', '', [0.3, 0, 0.3], 0, 1, 20, 'crying'),
  dripping_water: P('A water drop that hangs from a ceiling with water above it, from wet leaves or a wet sponge, then falls.', '', [0.3, 0, 0.3], 0, 1, 12, 'ceiling'),
  dust: P('Coloured dust. Redstone makes it red; in a command you choose any colour and size.', '{color:[1.0,0.1,0.1],scale:1.0}', [0.3, 0.3, 0.3], 0, 5, 4, 'redstone'),
  dust_color_transition: P('Dust that changes from one colour to another while it fades. Sculk sensors use it.', '{from_color:[0.1,0.9,1.0],to_color:[1.0,0.2,0.7],scale:1.5}', [0.3, 0.3, 0.3], 0, 5, 4, ''),
  dust_pillar: P('Block crumbs thrown up in a pillar, as when a mace smashes the ground. You choose the block.', '{block_state:"grass_block"}', [0.4, 0, 0.4], 0.15, 14, 16, ''),
  dust_plume: P('Small dust puffs above a decorated pot when an item goes in.', '', [0, 0, 0], 0, 7, 16, 'pot'),
  effect: P('Swirls of a broken splash potion, in any colour.', '{color:[0.4,0.8,1.0],power:1.0}', [0.3, 0.2, 0.3], 0.1, 5, 3, ''),
  egg_crack: P('Pieces of shell when a sniffer egg cracks.', '', [0.4, 0.4, 0.4], 0, 5, 8, 'sniffer_egg'),
  elder_guardian: P('The face of an elder guardian that jumps at the whole screen. It is not at a place in the world, so everyone who receives it sees it right in front of them.', '', [0, 0, 0], 0, 1, 50, 'screen'),
  electric_spark: P('White sparks, when lightning hits a copper lightning rod.', '', [0.3, 0.4, 0.3], 0.3, 6, 6, 'lightning_rod'),
  enchant: P('Letters that fly from bookshelves into an enchanting table. They end where the command says.', '', [0.6, 0.6, 0.6], 1, 4, 3, 'enchanting'),
  enchanted_hit: P('Blue stars for a hit with an enchanted weapon.', '', [0.3, 0.4, 0.3], 0.4, 10, 12, 'zombie'),
  end_rod: P('White lights that float off an end rod and fade slowly.', '', [0.1, 0.2, 0.1], 0.03, 2, 4, 'end_rod'),
  entity_effect: P('Swirls around someone with a potion effect, in any colour.', '{color:[0.8,0.3,1.0,1.0]}', [0.4, 0.6, 0.4], 0, 2, 3, 'player'),
  explosion: P('One big cloud of a small explosion.', '', [0.3, 0.3, 0.3], 0, 1, 14, ''),
  explosion_emitter: P('A whole explosion: it makes many explosion clouds for a moment. TNT and creepers use it.', '', [0, 0, 0], 0, 1, 36, ''),
  falling_dripstone_lava: P('A lava drop on its way down from dripstone.', '', [0, 0, 0], 0, 1, 14, 'dripstone'),
  falling_dripstone_water: P('A water drop on its way down from dripstone.', '', [0, 0, 0], 0, 1, 12, 'dripstone'),
  falling_dust: P('Dust that trickles from a block like sand which is about to fall. You choose the block.', '{block_state:"sand"}', [0.4, 0, 0.4], 0, 2, 4, 'sand_above'),
  falling_honey: P('A honey drop on its way down.', '', [0.2, 0, 0.2], 0, 1, 14, 'beehive'),
  falling_lava: P('A lava drop on its way down.', '', [0.3, 0, 0.3], 0, 1, 10, 'ceiling'),
  falling_nectar: P('Pollen that falls from a bee that has visited a flower.', '', [0.2, 0, 0.2], 0, 1, 6, 'bee'),
  falling_obsidian_tear: P('A purple drop on its way down from crying obsidian.', '', [0.3, 0, 0.3], 0, 1, 12, 'crying'),
  falling_spore_blossom: P('Green spores that fall from a spore blossom.', '', [0.3, 0, 0.3], 0, 1, 5, 'spore_blossom'),
  falling_water: P('A water drop on its way down.', '', [0.3, 0, 0.3], 0, 2, 5, 'ceiling'),
  firefly: P('Little lights that wander around firefly bushes at night.', '', [1.2, 0.5, 1.2], 0.02, 1, 8, 'firefly'),
  firework: P('White sparks behind a flying firework rocket.', '', [0.1, 0.1, 0.1], 0.08, 5, 5, ''),
  fishing: P('The trail of a fish that swims towards your fishing hook.', '', [0.3, 0, 0.3], 0.05, 4, 3, 'pond'),
  flame: P('A small flame. Torches, furnaces, spawners and magma cubes have it.', '', [0.15, 0.1, 0.15], 0.01, 2, 4, 'torch'),
  flash: P('The bright flash when a firework goes off, in any colour.', '{color:[1.0,0.9,0.5,1.0]}', [0, 0, 0], 0, 1, 16, ''),
  freezing: P('Cold swirls around someone with the freezing effect.', '', [0.4, 0.6, 0.4], 0, 2, 4, 'player'),
  geyser: P('A complete geyser, as from potent sulfur under water: a plume, a base and clouds.', '{water_blocks:2}', [0, 0, 0], 0, 1, 60, 'sulfur'),
  geyser_base: P('The spray at the foot of a geyser.', '{water_blocks:1,burst_impulse_base:1.5}', [0, 0, 0], 0, 3, 8, 'sulfur'),
  geyser_plume: P('The tall jet of a geyser. More water makes it higher.', '{water_blocks:1}', [0, 0, 0], 0, 2, 6, 'sulfur'),
  geyser_poof: P('The cloud a geyser throws out.', '{water_blocks:1,burst_impulse_base:2.0}', [0, 0, 0], 0, 3, 8, 'sulfur'),
  glow: P('Turquoise sparkles around a glow squid.', '', [0.5, 0.4, 0.5], 0, 3, 5, 'water_glow_squid'),
  glow_squid_ink: P('Glowing ink of a glow squid that was hurt.', '', [0.2, 0.2, 0.2], 0.08, 8, 12, 'water_glow_squid'),
  gust: P('One ring of wind, from a wind charge.', '', [0.2, 0.2, 0.2], 0, 1, 12, ''),
  gust_emitter_large: P('A big burst of wind: many gusts for a moment, as from a wind charge that hits something.', '', [0, 0, 0], 0, 1, 34, ''),
  gust_emitter_small: P('A small burst of wind, as from the wind charge of a breeze.', '', [0, 0, 0], 0, 1, 26, ''),
  happy_villager: P('Green sparkles: bone meal on plants, a trade with a villager, a baby that is fed.', '', [0.5, 0.4, 0.5], 0, 4, 6, 'flowers'),
  heart: P('Red hearts for animals in love and for taming.', '', [0.5, 0.3, 0.5], 0, 2, 9, 'cow'),
  infested: P('Small bits around someone with the infested effect.', '', [0.4, 0.6, 0.4], 0, 2, 4, 'player'),
  instant_effect: P('Bright swirls of a potion that works at once, such as healing, in any colour.', '{color:[1.0,0.3,0.4],power:1.0}', [0.3, 0.2, 0.3], 0.1, 5, 3, ''),
  item: P('Crumbs of an item, as when you eat it or a tool breaks. You choose the item.', '{item:"apple"}', [0.1, 0.1, 0.1], 0.08, 8, 12, ''),
  item_cobweb: P('Crumbs of cobweb, around someone with the weaving effect.', '', [0.3, 0.4, 0.3], 0.05, 5, 8, ''),
  item_slime: P('Green crumbs when a slime lands.', '', [0.3, 0, 0.3], 0.1, 8, 14, 'slime'),
  landing_honey: P('A honey drop that lies on the ground for a while.', '', [0.6, 0, 0.6], 0, 1, 14, 'ground'),
  landing_lava: P('A lava drop that lies on the ground for a while.', '', [0.6, 0, 0.6], 0, 1, 10, 'ground'),
  landing_obsidian_tear: P('A purple drop that lies on the ground for a while.', '', [0.6, 0, 0.6], 0, 1, 12, 'ground'),
  large_smoke: P('Thick dark smoke from fire, blazes and furnace minecarts.', '', [0.2, 0.1, 0.2], 0.01, 2, 4, 'fire'),
  lava: P('Sparks that jump out of lava and leave a trail of smoke.', '', [0.3, 0, 0.3], 0, 1, 8, 'lava'),
  mycelium: P('Tiny grey specks over mycelium, and behind the wings of a phantom.', '', [0.8, 0.1, 0.8], 0, 4, 3, 'mycelium'),
  nautilus: P('Shells that fly into an active conduit.', '', [0.6, 0.6, 0.6], 1, 2, 5, 'conduit'),
  note: P('A music note above a note block or jukebox. With count 0, the first number is the pitch and gives the colour, from 0 to 1.', '', [0.4, 0, 0], 1, 0, 12, 'note_block'),
  noxious_gas: P('One puff of the gas that rises from potent sulfur.', '', [0.4, 0.1, 0.4], 0.02, 2, 6, 'sulfur'),
  noxious_gas_cloud: P('A spreading cloud of gas from potent sulfur. It makes many puffs.', '', [0, 0, 0], 0, 1, 50, 'sulfur'),
  ominous_spawning: P('Blue lights that fly to the spot where an ominous trial spawner drops an item.', '', [0.4, 0.4, 0.4], 1, 3, 4, ''),
  orange_poplar_leaves: P('Orange leaves that fall from poplars.', '', [1.2, 0.1, 1.2], 0, 1, 5, 'poplar_orange'),
  pale_oak_leaves: P('Pale leaves that sink slowly in the pale garden.', '', [1.2, 0.1, 1.2], 0, 1, 5, 'pale_oak'),
  pause_mob_growth: P('Shown above a baby animal when a golden dandelion stops it from growing up.', '', [0.3, 0.2, 0.3], 0, 1, 5, 'baby_cow'),
  poof: P('White smoke puffs when a mob dies and after an explosion.', '', [0.4, 0.3, 0.4], 0.05, 8, 14, ''),
  portal: P('Purple specks that are drawn towards a point. Nether portals, endermen and ender chests have them.', '', [0.4, 0.5, 0.4], 0.6, 5, 2, 'nether_portal'),
  raid_omen: P('Swirls around someone with the raid omen effect.', '', [0.4, 0.6, 0.4], 0, 1, 5, 'player'),
  rain: P('The small splash of a raindrop on the ground.', '', [1.2, 0, 1.2], 0, 5, 2, 'ground'),
  red_poplar_leaves: P('Red leaves that fall from poplars.', '', [1.2, 0.1, 1.2], 0, 1, 5, 'poplar_red'),
  reset_mob_growth: P('Shown above a baby animal when a golden dandelion lets it grow up again.', '', [0.3, 0.2, 0.3], 0, 1, 5, 'baby_cow'),
  reverse_portal: P('Purple specks that fly outwards, above a charged respawn anchor.', '', [0.2, 0.1, 0.2], 0.05, 4, 3, 'respawn_anchor'),
  scrape: P('Turquoise sparkles when an axe scrapes the rust off copper.', '', [0.5, 0.5, 0.5], 0.3, 6, 10, 'copper'),
  sculk_charge: P('The charge that runs over sculk while it spreads. The number turns the picture.', '{roll:0.0}', [0.5, 0, 0.5], 0, 2, 7, 'sculk'),
  sculk_charge_pop: P('The charge of sculk at the moment it vanishes.', '', [0.4, 0.1, 0.4], 0.02, 4, 8, 'sculk'),
  sculk_soul: P('A soul that rises from a sculk catalyst when a mob dies nearby.', '', [0.2, 0, 0.2], 0.03, 2, 14, 'sculk_catalyst'),
  shriek: P('Rings that rise from a sculk shrieker. The number is how many ticks the ring waits.', '{delay:0}', [0, 0, 0], 0, 1, 8, 'shrieker'),
  small_flame: P('The tiny flame of a candle.', '', [0, 0, 0], 0, 1, 12, 'candle'),
  small_gust: P('Small rings of wind around someone with the wind charged effect.', '', [0.4, 0.5, 0.4], 0, 1, 5, 'player'),
  smoke: P('Thin dark smoke from torches, furnaces, brewing stands and lit TNT.', '', [0.1, 0.1, 0.1], 0.01, 2, 4, 'torch'),
  sneeze: P('Green drops when a baby panda sneezes.', '', [0.1, 0.1, 0.1], 0.03, 4, 14, 'panda'),
  snowflake: P('Snowflakes around someone who walks through powder snow.', '', [0.4, 0.4, 0.4], 0.03, 3, 4, 'powder_snow'),
  sonic_boom: P('One ring of a warden’s sonic boom. The warden sends a line of them.', '', [0, 0, 0], 0, 1, 18, 'warden'),
  soul: P('A small soul that rises when you run over soul sand with soul speed.', '', [0.3, 0, 0.3], 0.03, 2, 10, 'soul_sand'),
  soul_fire_flame: P('The blue flame of soul fire and soul torches.', '', [0.15, 0.1, 0.15], 0.01, 2, 4, 'soul_torch'),
  spit: P('What a llama spits at those who annoy it.', '', [0.1, 0.1, 0.1], 0.05, 5, 12, 'llama'),
  splash: P('Drops when something falls into water, on a boat, or off a wet wolf.', '', [0.4, 0, 0.4], 0.1, 8, 6, 'pond'),
  spore_blossom_air: P('Green specks that hang in the air around a spore blossom.', '', [1.5, 0.8, 1.5], 0, 5, 3, 'spore_blossom'),
  squid_ink: P('Black ink of a squid that was hurt.', '', [0.2, 0.2, 0.2], 0.08, 8, 12, 'water_squid'),
  sulfur_bubbles: P('Yellow bubbles in water above potent sulfur.', '', [0.5, 0.1, 0.5], 0, 2, 5, 'water_sulfur'),
  sulfur_cube_goo: P('Yellow crumbs when a sulfur cube lands.', '', [0.3, 0, 0.3], 0.1, 8, 14, 'sulfur_cube'),
  sweep_attack: P('The white arc of a sword sweep.', '', [0, 0, 0], 0, 1, 12, 'zombie'),
  tinted_leaves: P('Leaves that fall from trees, in any colour.', '{color:[0.4,0.75,0.2,1.0]}', [1.2, 0.1, 1.2], 0, 1, 5, 'oak'),
  totem_of_undying: P('Green and yellow sparks that burst from someone a totem of undying has saved.', '', [0.2, 0.3, 0.2], 0.5, 12, 14, 'player'),
  trail: P('A dot that flies to a place you choose, in a colour you choose. A creaking heart answers with it.', '{target:[0.5,3.0,0.5],color:[1.0,0.5,0.1],duration:20}', [0.8, 0.1, 0.8], 0, 2, 4, ''),
  trial_omen: P('Swirls around someone with the trial omen effect.', '', [0.4, 0.6, 0.4], 0, 1, 5, 'player'),
  trial_spawner_detection: P('Small orange flames that rise when a trial spawner notices a player.', '', [0.4, 0, 0.4], 0, 3, 5, 'trial_spawner'),
  trial_spawner_detection_ominous: P('The same in blue, for an ominous trial spawner.', '', [0.4, 0, 0.4], 0, 3, 5, 'trial_spawner_ominous'),
  underwater: P('Blue specks that drift in the water of oceans.', '', [1, 0.8, 1], 0, 5, 3, 'water'),
  vault_connection: P('Lights that fly from a vault to a player who may open it.', '', [0.4, 0.4, 0.4], 1, 3, 4, 'vault'),
  vibration: P('A signal that flies to a place in a number of ticks. Sculk sensors receive it.', '{destination:{type:"block",pos:[1,3,0]},arrival_in_ticks:20}', [0, 0, 0], 0, 1, 22, 'sculk_sensor'),
  warped_spore: P('Turquoise spores in the air of the warped forest.', '', [1.5, 1, 1.5], 0, 5, 3, 'warped'),
  wax_off: P('White sparkles when an axe takes the wax off copper.', '', [0.5, 0.5, 0.5], 0.3, 6, 10, 'copper'),
  wax_on: P('Orange sparkles when honeycomb waxes copper.', '', [0.5, 0.5, 0.5], 0.3, 6, 10, 'copper'),
  white_ash: P('Light ash that whirls through the basalt deltas.', '', [1.5, 1, 1.5], 0, 6, 3, 'basalt'),
  white_smoke: P('Thin white smoke, from crafters and from a dried ghast.', '', [0.1, 0.1, 0.1], 0.02, 3, 5, 'crafter'),
  witch: P('Purple sparkles above a witch.', '', [0.2, 0.2, 0.2], 0, 2, 4, 'witch'),
  yellow_poplar_leaves: P('Yellow leaves that fall from poplars.', '', [1.2, 0.1, 1.2], 0, 1, 5, 'poplar_yellow'),
};

/** Names from other versions → [today's name, options if they differ, what to add to the text] */
export const OLD_PARTICLES = {
  angryVillager: ['angry_villager'], happyVillager: ['happy_villager'], blockcrack: ['block'], blockdust: ['block', '', 'These crumbs fly the way you send them.'], dripLava: ['dripping_lava'], dripWater: ['dripping_water'], droplet: ['rain'], enchantmenttable: ['enchant'], explode: ['poof'], fireworksSpark: ['firework'], hugeexplosion: ['explosion_emitter'], largeexplode: ['explosion'], iconcrack: ['item'], instantSpell: ['instant_effect'], spell: ['effect'], largesmoke: ['large_smoke'], magicCrit: ['enchanted_hit'], mobSpell: ['entity_effect'], mobSpellAmbient: ['entity_effect', '', 'This one is fainter, as from a beacon.'], ambient_entity_effect: ['entity_effect', '', 'This one is fainter, as from a beacon.'], mobappearance: ['elder_guardian'], reddust: ['dust'], slime: ['item_slime'], snowballpoof: ['item', '{item:"snowball"}', 'Crumbs of a snowball that hit something.'], item_snowball: ['item', '{item:"snowball"}', 'Crumbs of a snowball that hit something.'], snowshovel: ['snowflake', '', 'White bits when you dig snow.'], suspended: ['underwater'], depthsuspend: ['mycelium', '', 'Grey specks that nothing in the game uses.'], townaura: ['mycelium'], wake: ['fishing'], witchMagic: ['witch'], barrier: ['block_marker', '{block_state:"barrier"}'], light: ['block_marker', '{block_state:"light"}', 'Shows a hidden light block.'], damageIndicator: ['damage_indicator'], dragonbreath: ['dragon_breath'], endRod: ['end_rod'], sweepAttack: ['sweep_attack'], fallingdust: ['falling_dust'], totem: ['totem_of_undying'], gust_emitter: ['gust_emitter_large'], gust_dust: ['gust', '', 'Dust of a gust of wind.'], dripping_cherry_leaves: ['cherry_leaves'], falling_cherry_leaves: ['cherry_leaves'], landing_cherry_leaves: ['cherry_leaves'], footstep: [null, '', 'Footprints on the ground. They were removed in 1.13.'], take: [null, '', 'Meant for picking up items. A command shows nothing.'],
};
export function particleOf(id) { const [name, opt, more] = PARTICLES[id] ? [id] : OLD_PARTICLES[id] || []; const p = PARTICLES[name]; return p ? { ...p, name, opt: opt || p.opt, text: more && !/^(This|These)/.test(more) ? more : more ? `${p.text} ${more}` : p.text } : more ? { name: null, text: more } : null; }

/** How a particle with its options is written in version `v`. */
export function particleCommand(id, v) {
  const p = particleOf(id); if (!p?.name) return `particle ${id} ~ ~1 ~ 0.3 0.3 0.3 0 10`; const y = heightOf(p);
  const num = (x) => String(Math.round(x * 1000) / 1000), tail = [...p.spread, p.speed, p.count].map(num).join(' '), list = (k) => (p.opt.match(new RegExp(`${k}:\\[([^\\]]*)\\]`))?.[1] || '').split(',').map(Number), word = (k) => p.opt.match(new RegExp(`${k}:"([^"]*)"`))?.[1];
  if (v.brigadier) {
    let opt = '';
    if (v.since('1.20.5')) { const names = { effect: '1.21.9', instant_effect: '1.21.9', dragon_breath: '1.21.9', flash: '1.21.9', bubble_column_up: '26.3', current_down: '26.3' }; opt = p.opt && !(names[id] && !v.since(names[id])) ? p.opt : ''; if (!v.since('26.3')) opt = opt.replace(/block_state:"(\w+)"/, 'block_state:{Name:"$1"}'); if (['barrier', 'light', 'item_snowball', 'ambient_entity_effect'].includes(id)) opt = ''; } else switch (id) {
      case 'block': case 'falling_dust': case 'block_marker': opt = ` ${word('block_state')}`; break;
      case 'item': opt = ` ${word('item')}`; break;
      case 'dust': opt = ` ${list('color').map(num).join(' ')} 1`; break;
      case 'dust_color_transition': opt = ` ${list('from_color').map(num).join(' ')} 1.5 ${list('to_color').map(num).join(' ')}`; break;
      case 'sculk_charge': opt = ' 0'; break; case 'shriek': opt = ' 0'; break;
      case 'vibration': opt = v.since('1.19') ? ' 1 3 0 20' : ' 0 1 0 1 3 0 20'; break;
      default:
    }
    return `particle ${id}${opt} ~ ~${y} ~ ${tail}`;
  }
  const count = Math.max(1, p.count);
  if (['iconcrack', 'blockcrack', 'blockdust', 'fallingdust'].includes(id)) { const n = { iconcrack: 260, blockcrack: 1, blockdust: 1, fallingdust: 12 }[id]; return v.since('1.9') ? `particle ${id} ~ ~${y} ~ ${p.spread.join(' ')} ${p.speed} ${count} normal @a ${n}` : `particle ${id}_${n}${id === 'iconcrack' || v.since('1.8') ? '' : '_0'} ~ ~${y} ~ ${p.spread.join(' ')} ${p.speed} ${count}`; }
  return `particle ${id} ~ ~${y} ~ ${p.spread.join(' ')} ${p.speed} ${count}`;
}

// Ready-made builds. `from` and `to` are the versions the text works in as written; the tests check it.
// One with a `graph` instead of text is a file in data/examples, drawn as cards.
export const EXAMPLES = [
  { name: 'Buckshot Roulette', from: '1.20.2', about: 'A whole game for two at one table: shotgun, items, score. 37 cards on the graph, one for every event. Play it right here.', by: 'buckshotmc by KenzoNight, table model by xXgidroXx (BDL BY-NC)', graph: 'examples/buckshot-roulette.json', wrap: 24, play: true,
    guide: { tag: 'br26.origin', at: [[0.5, 0, -2.9, 0, 24], [0.5, 0, 3.7, 180, 24]], say: 'Click JOIN, press Q to be the other player and JOIN there too. Then READY on both sides, and START.' } },
  { name: 'The Hollow King', from: '1.21.5', about: 'A boss fight in three phases, with guards, a boss bar and a reward. 150 cards on the graph.', graph: 'examples/hollow-king.json', play: true },
  { name: 'Random button', from: '1.20.2', about: 'One button, five possible outcomes.', text: `# In chat
scoreboard objectives add rnd dummy

# Manual Roll
[sign] | Press for a | random result
[polished_blackstone_button] execute store result score #roll rnd run random value 1..5
execute if score #roll rnd matches 1 run say You rolled a one
execute if score #roll rnd matches 2 run say You rolled a two
execute if score #roll rnd matches 3 run say You rolled a three
execute if score #roll rnd matches 4 run say You rolled a four
execute if score #roll rnd matches 5 run say Jackpot!
` },
  { name: 'Spring boots', from: '1.20.5', to: '1.21.4', about: 'Boots with a name of their own: whoever wears them jumps high and lands softly.', text: `# In chat
give @p golden_boots[custom_name='{"text":"Spring Boots","color":"gold","italic":false}',custom_data={spring:1b},unbreakable={}]

# Controller Boots
execute as @a[nbt={Inventory:[{Slot:100b,components:{"minecraft:custom_data":{spring:1b}}}]}] run effect give @s jump_boost 1 3 true
execute as @a[nbt={Inventory:[{Slot:100b,components:{"minecraft:custom_data":{spring:1b}}}]}] run effect give @s slow_falling 1 0 true
` },
  { name: 'Lucky mining', from: '1.13', about: 'Counts mined stone and pays out every hundred.', text: `# Setup
scoreboard objectives add mined minecraft.mined:minecraft.stone
scoreboard objectives setdisplay sidebar mined

# Controller Pay out
execute as @a[scores={mined=100..}] at @s run playsound minecraft:entity.player.levelup master @s
execute as @a[scores={mined=100..}] run give @s minecraft:diamond 1
scoreboard players remove @a[scores={mined=100..}] mined 100
` },
  { name: 'Safe zone', from: '1.13', about: 'Clears zombies, skeletons and creepers around a marked spot and tells you when you enter.', text: `# In chat
summon minecraft:armor_stand ~ ~ ~5 {Tags:["safezone"],Invisible:1b,Marker:1b,NoGravity:1b}

# Controller Safe zone
execute at @e[tag=safezone] run kill @e[type=minecraft:zombie,distance=..20]
execute at @e[tag=safezone] run kill @e[type=minecraft:skeleton,distance=..20]
execute at @e[tag=safezone] run kill @e[type=minecraft:creeper,distance=..20]
execute at @e[tag=safezone] as @a[distance=..20,tag=!inzone] run title @s actionbar {"text":"You are safe here","color":"green"}
execute at @e[tag=safezone] run tag @a[distance=..20] add inzone
execute at @e[tag=safezone] run tag @a[distance=21..] remove inzone
` },
  { name: 'Day keeper', from: '1.13', to: '1.21.10', about: 'A lever that holds the sun at noon.', text: `# Manual Hold noon
[sign] Always | noon
[lever] gamerule doDaylightCycle false
time set noon
weather clear

# Manual Let time pass
[sign] Normal | days
[lever] gamerule doDaylightCycle true
` },
  { name: 'Day keeper', from: '1.21.11', about: 'A lever that holds the sun at noon.', text: `# Manual Hold noon
[sign] Always | noon
[lever] gamerule advance_time false
time set noon
weather clear

# Manual Let time pass
[sign] Normal | days
[lever] gamerule advance_time true
` },
  { name: 'Chained checks', from: '1.9', to: '1.12.2', about: 'Conditional blocks: each step only runs if the one before it worked.', text: `# Controller Toll gate
testfor @p[r=3]
[CCA] clear @p gold_ingot 0 1
[CCA] setblock ~ ~3 ~ redstone_block
[CCA] tellraw @p {"text":"Thank you, come through","color":"gold"}
` },
  { name: 'Classic launch pad', from: '1.8', to: '1.8.9', about: 'Old-school /execute with detect.', text: `# Controller Launch pad
execute @a ~ ~ ~ detect ~ ~-1 ~ wool 5 effect @p 8 1 20 true
execute @a ~ ~ ~ detect ~ ~-1 ~ wool 5 playsound random.bow @p
` },
  { name: 'Welcome board', from: '1.4.2', about: 'As simple as it gets. Works in every version.', text: `# Setup Greeting
say Welcome to the map
say Read the rules before you start

# Manual Weather
[button] weather clear
time set day
` },
];

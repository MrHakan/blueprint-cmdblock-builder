// The Learn page. Every script here is checked against all versions by tests/learn.test.js, so a
// lesson cannot promise something its version does not have.
//
// A body is a list of: 'a paragraph', { list: [] }, { table: [head, ...rows] }, { note: '' },
// { code: [{ from, to, text, because }] } for a script (`because` is why it starts there when the
// checker cannot tell), { files: [{ from, to, make(v, ns) }] } for a data pack,
// and { try: [label, tool] }. In a text, `code`, **strong** and [label](link) work, where a link is a
// web address, #lesson or tool:name.
import { functionPack, starter } from '../core/pack.js';

const WIKI = 'https://minecraft.wiki/w/', MC = 'https://minecraftcommands.github.io/wiki/';
const wiki = (page, label) => [label || `${page.replace(/_/g, ' ')}, Minecraft Wiki`, WIKI + page];
const faq = (page, label) => [`${label}, r/MinecraftCommands`, `${MC}${page}`];

export const GROUPS = ['Start here', 'Notice what players do', 'Build something', 'Data packs', 'Keep it healthy'];

export const LESSONS = [
  // ------------------------------------------------------------------------------------ start here
  { id: 'blocks', group: 0, title: 'The three command blocks', about: 'Impulse, chain and repeating, and what the switches on them do.', source: [wiki('Command_Block')], body: [
    'A command block runs one command. Which of the three you place decides **when** it runs.',
    { table: [['Block', 'Runs', 'Use it for'], ['Impulse (orange)', 'Once, each time it gets power', 'Buttons, levers, one-off actions'], ['Repeating (violet)', '20 times a second while it is on', 'Checks that never stop'], ['Chain (teal)', 'Right after the block that points into it', 'Every step after the first']] },
    'An arrow on the block shows which way it points. A line of chain blocks after an impulse or repeating block runs from start to end within the same tick, always in that order.',
    'Two switches matter. **Always active** means it needs no redstone. **Conditional** means it only runs when the block behind it succeeded.',
    { code: [{ from: '1.9', text: '# Manual Try it\n[sign] Press | me\n[button] say One\nsay Two\nkill @e[name=Nobody]\n[CCA] say You will not see this\nsay Three\n' }] },
    'The third command finds nobody to remove, so it fails, and the conditional block after it stays quiet. The last one is not conditional and runs anyway.',
    { note: 'Chain and repeating blocks arrived in 1.9. In older versions this site builds a clock out of redstone for you, and conditional blocks do not exist.' },
  ] },
  { id: 'coordinates', group: 0, title: 'Coordinates: numbers, ~ and ^', about: 'Three ways to say where, and when to use which.', source: [wiki('Coordinates')], body: [
    { table: [['Written', 'Means', 'Example'], ['`10 64 -5`', 'This exact spot in the world', 'A shop that never moves'], ['`~ ~1 ~`', 'Counted from where the command runs', 'One block above'], ['`^ ^ ^5`', 'Counted along the line of sight: left, up, forward', 'Five blocks ahead']] },
    'In a command block, `~ ~ ~` is the block itself. In chat it is you. After `at @s` in an execute command it is that player or mob.',
    { code: [{ from: '1.13', text: '# Manual Hop forward\n[button] execute as @p at @s run tp @s ^ ^ ^5\n\n# Manual Hop up\n[button] execute as @p at @s run tp @s ~ ~10 ~\n' }, { from: '1.4.2', to: '1.12.2', text: '# Manual Hop up\n[button] tp @p ~ ~10 ~\n' }] },
    { note: '`^` needs 1.13 or newer. `~` and `^` cannot be mixed in one position.' },
    'Worlds are saved in chunks of 16 by 16 blocks, and nothing runs in a chunk that is not loaded. One block in the Nether is eight in the Overworld.', { try: ['Work out chunks and Nether positions', 'numbers'] },
  ] },
  { id: 'selectors', group: 0, title: 'Choosing players and mobs', about: '@a, @p, @s, @e and the filters in square brackets.', source: [wiki('Target_selectors')], body: [
    { table: [['Selector', 'Finds'], ['`@a`', 'Every player, also those who just died'], ['`@p`', 'The nearest player'], ['`@r`', 'A random player'], ['`@s`', 'Whoever runs the command (1.12 and newer)'], ['`@e`', 'Everything alive or lying around: mobs, items, armour stands and players'], ['`@n`', 'The nearest of those (1.21 and newer)']] },
    'Filters go in square brackets, separated by commas, without spaces around the outside. All of them have to be true.',
    { code: [{ from: '1.13', text: '# Manual Clean up\n[button] kill @e[type=zombie,distance=..20]\nkill @e[type=item,distance=..20]\neffect give @a[gamemode=survival,distance=..20] regeneration 5 1\n' }, { from: '1.11', to: '1.12.2', text: '# Manual Clean up\n[button] kill @e[type=zombie,r=20]\nkill @e[type=item,r=20]\neffect @a[m=0,r=20] regeneration 5 1\n' }, { from: '1.8', to: '1.10.2', text: '# Manual Clean up\n[button] kill @e[type=Zombie,r=20]\nkill @e[type=Item,r=20]\neffect @a[m=0,r=20] regeneration 5 1\n' }] },
    'A `!` turns a filter around: `type=!player` is everything but players. `distance=..5` is up to five blocks, `5..` is five or more, `3..5` is in between.',
    { try: ['Put a selector together', 'selector'] },
  ] },
  { id: 'execute', group: 0, title: 'Who runs it, and where', about: 'as, at, and why one without the other goes wrong.', source: [wiki('Commands/execute', 'Execute, Minecraft Wiki'), faq('questions/commandcontext', 'Command context')], body: [
    'Every command has **someone** who runs it and **somewhere** it runs. `execute` changes these before the real command starts.',
    { table: [['Part', 'Changes'], ['`as @a`', 'Who. Runs once for each player, and `@s` is that player'], ['`at @s`', 'Where. `~ ~ ~` and `distance=` now count from there'], ['`positioned 0 64 0`', 'Where, but not who'], ['`if` / `unless`', 'Nothing. It stops when the answer is wrong'], ['`run`', 'What comes after is the command itself']] },
    'The classic mistake is `as` without `at`. The command belongs to the player, but still happens at the command block:',
    { code: [{ from: '1.13', text: '# Manual Wrong place\n[sign] Fireworks at | the block\n[button] execute as @a run summon firework_rocket ~ ~2 ~\n\n# Manual Right place\n[sign] Fireworks at | each player\n[button] execute as @a at @s run summon firework_rocket ~ ~2 ~\n' }, { from: '1.11', to: '1.12.2', text: '# Manual Fireworks at each player\n[button] execute @a ~ ~ ~ summon fireworks_rocket ~ ~2 ~\n' }, { from: '1.8', to: '1.10.2', text: '# Manual Fireworks at each player\n[button] execute @a ~ ~ ~ summon FireworksRocketEntity ~ ~2 ~\n' }] },
    { note: 'Before 1.13 execute always did both at once: `execute @a ~ ~ ~ command`.' },
    'The parts work from left to right, so the order matters. `at @s as @a` is not the same as `as @a at @s`.',
    { try: ['Take an execute command apart', 'explain'] },
  ] },
  { id: 'scores', group: 0, title: 'Scores are your variables', about: 'Remember numbers, do sums and compare them.', source: [wiki('Scoreboard'), faq('questions/scorecompare', 'Comparing scores')], body: [
    'An **objective** is a column of numbers with a name. Every player and mob can have a number in it, and so can names you make up. A made-up name that starts with `#` never shows on the sidebar, which makes it a good variable.',
    { code: [{ from: '1.13', text: '# Setup\nscoreboard objectives add coins dummy\n\n# Manual Earn\n[sign] Get | a coin\n[button] scoreboard players add @p coins 1\nexecute as @p if score @s coins matches 10.. run say I am rich\n\n# Manual Add everyone up\n[button] scoreboard players set #total coins 0\nscoreboard players operation #total coins += @a coins\nexecute if score #total coins > @p coins run say Together we have more\n' }, { from: '1.8', to: '1.12.2', text: '# Setup\nscoreboard objectives add coins dummy\n\n# Manual Earn\n[button] scoreboard players add @p coins 1\nexecute @p[score_coins_min=10] ~ ~ ~ say I am rich\n' }] },
    'Scores are whole numbers up to 2,147,483,647. Division rounds down, so multiply before you divide.',
    'An objective can also count by itself, for example blocks mined, jumps or deaths.', { try: ['See everything that can be counted', 'stats'] },
  ] },
  { id: 'tags', group: 0, title: 'Tags are sticky notes', about: 'Mark a player or mob and find it again later.', source: [wiki('Commands/tag', 'Tag, Minecraft Wiki')], body: [
    'A tag is a word attached to a player or mob. It is the simplest way to remember a yes or no, and it stays until you take it off, even after a restart.',
    { code: [{ from: '1.13', text: '# In chat\nsummon armor_stand ~ ~ ~ {Tags:["boss_spot"],Marker:1b,Invisible:1b}\n\n# Manual Join red\n[sign] Join | team red\n[button] tag @p remove blue\ntag @p add red\n\n# Manual Start the fight\n[button] execute at @e[tag=boss_spot] run summon zombie ~ ~ ~\neffect give @a[tag=red] strength 30 0\n' }, { from: '1.11', to: '1.12.2', text: '# In chat\nsummon armor_stand ~ ~ ~ {Tags:["boss_spot"],Marker:1b,Invisible:1b}\n\n# Manual Join red\n[button] scoreboard players tag @p add red\n\n# Manual Start the fight\n[button] execute @e[tag=boss_spot] ~ ~ ~ summon zombie ~ ~ ~\neffect @a[tag=red] strength 30 0\n' }] },
    'An invisible armour stand with a tag marks a place without writing down coordinates. From 1.17 on, a `marker` does the same and costs even less.',
  ] },
  { id: 'data', group: 0, title: 'NBT and item components', about: 'The curly braces, the square brackets, and what changed in 1.20.5.', source: [wiki('NBT_format'), wiki('Data_component_format')], body: [
    '**NBT** is the data the game saves about everything: `{Health:20f,Tags:["boss"]}`. A letter after a number is its type: `1b` byte, `2s` short, `3` int, `4L` long, `5.0f` float, `6.0d` double. Capital letters count.',
    'Up to 1.20.4 items keep their data in NBT too. Since 1.20.5 they have **components** instead, in square brackets. This is the change that broke most old give commands.',
    { code: [{ from: '1.21.5', text: '# In chat\ngive @p diamond_sword[custom_name={text:"Frostbite",color:"aqua",italic:false},enchantments={sharpness:5},unbreakable={}]\n' }, { from: '1.20.5', to: '1.21.4', text: '# In chat\ngive @p diamond_sword[custom_name=\'{"text":"Frostbite","color":"aqua","italic":false}\',enchantments={levels:{"minecraft:sharpness":5}},unbreakable={}]\n' }, { from: '1.14', to: '1.20.4', text: '# In chat\ngive @p diamond_sword{display:{Name:\'{"text":"Frostbite","color":"aqua","italic":false}\'},Enchantments:[{id:"minecraft:sharpness",lvl:5s}],Unbreakable:1b}\n' }, { from: '1.13', to: '1.13.2', text: '# In chat\ngive @p diamond_sword{display:{Name:"{\\"text\\":\\"Frostbite\\",\\"color\\":\\"aqua\\",\\"italic\\":false}"},Enchantments:[{id:"minecraft:sharpness",lvl:5s}],Unbreakable:1b}\n' }, { from: '1.7.2', to: '1.12.2', text: '# In chat\ngive @p diamond_sword 1 0 {display:{Name:"Frostbite"},ench:[{id:16s,lvl:5s}],Unbreakable:1b}\n' }] },
    'You never have to type these by hand. The Screen tab makes items, and the version ruler at the top shows where a command stops working.',
    'To see the data of something, use `/data get entity @s` (1.13 and newer). Files such as `level.dat` hold the same kind of data.', { try: ['Look inside an NBT file', 'nbt'] },
  ] },
  { id: 'text', group: 0, title: 'Coloured and clickable text', about: 'Text components in tellraw, title, signs and names.', source: [wiki('Text_component_format')], body: [
    'Chat, titles, books, signs and item names all use the same format. A piece of text can have a colour, a style, and something that happens on a click.',
    { code: [{ from: '1.21.5', text: '# Manual Message\n[button] tellraw @a [{text:"[Quest] ",color:"gold"},{text:"Start",color:"#55ff99",bold:true,click_event:{action:"run_command",command:"/trigger quest"}}]\n' }, { from: '1.16', to: '1.21.4', text: '# Manual Message\n[button] tellraw @a [{"text":"[Quest] ","color":"gold"},{"text":"Start","color":"#55ff99","bold":true,"clickEvent":{"action":"run_command","value":"/trigger quest"}}]\n' }, { from: '1.7.2', to: '1.15.2', text: '# Manual Message\n[button] tellraw @a [{"text":"[Quest] ","color":"gold"},{"text":"Start","color":"green","bold":true,"clickEvent":{"action":"run_command","value":"/trigger quest"}}]\n' }] },
    { list: ['Colours like `#55ff99` need 1.16. Before that there are sixteen names.', 'In 1.21.5 `clickEvent` became `click_event`, and the quotes around names became optional.', 'Players without cheats can click `/trigger`, but not most other commands.'] },
    { try: ['Make a gradient', 'gradient'] },
  ] },

  // ------------------------------------------------------------------------------------ notice
  { id: 'once', group: 1, title: 'Do something once, not 20 times a second', about: 'Greet a player when they enter an area, and only then.', source: [faq('questions/runonce', 'Run a command once')], body: [
    'A repeating block that checks an area fires every tick the player stands there. The cure is a tag: act on players **without** it, then hand it out, then take it back when they leave.',
    { code: [{ from: '1.13', text: '# Controller Entrance\nexecute as @a[x=0,y=64,z=0,distance=..6,tag=!inside] run say I just walked in\ntag @a[x=0,y=64,z=0,distance=..6] add inside\ntag @a[x=0,y=64,z=0,distance=6.01..] remove inside\n' }, { from: '1.9', to: '1.12.2', text: '# Controller Entrance\nexecute @a[x=0,y=64,z=0,r=6,tag=!inside] ~ ~ ~ say I just walked in\nscoreboard players tag @a[x=0,y=64,z=0,r=6] add inside\nscoreboard players tag @a[x=0,y=64,z=0,rm=7] remove inside\n' }] },
    'The order is the whole trick. If the tag came first, nobody would be left without it by the time the message runs.',
    'For a box instead of a ball, use one corner and a size: `x=0,y=60,z=0,dx=10,dy=5,dz=10`.',
    { note: 'The same three steps work for anything that lasts: holding an item, sneaking, standing on a block.' },
  ] },
  { id: 'join', group: 1, title: 'A player joins', about: 'Tell a first visit from coming back.', source: [faq('questions/playerjoin', 'Detect a player joining')], body: [
    'Someone new has no tags at all, so a missing tag means a first visit. For everyone else, the game counts how often a player has **left**. The number goes up while they are away, and you see it the moment they return.',
    { code: [{ from: '1.13', text: '# Setup\nscoreboard objectives add left minecraft.custom:minecraft.leave_game\n\n# Controller Welcome\nexecute as @a[tag=!known] run say I am new here\ngive @a[tag=!known] bread 16\ntag @a[tag=!known] add known\nexecute as @a[scores={left=1..}] run say I am back\nscoreboard players reset @a[scores={left=1..}] left\n' }, { from: '1.9', to: '1.12.2', text: '# Setup\nscoreboard objectives add left stat.leaveGame\n\n# Controller Welcome\nexecute @a[tag=!known] ~ ~ ~ say I am new here\ngive @a[tag=!known] bread 16\nscoreboard players tag @a[tag=!known] add known\nexecute @a[score_left_min=1] ~ ~ ~ say I am back\nscoreboard players reset @a[score_left_min=1] left\n' }] },
  ] },
  { id: 'death', group: 1, title: 'A player dies or respawns', about: 'One objective, and two selectors that see different things.', source: [faq('questions/playerdeaths', 'Detect player deaths')], body: [
    'An objective with the criterion `deathCount` goes up by itself. The useful part: `@a` finds players who are lying on the death screen, and `@e[type=player]` only finds the living. So the first tells you about the death, the second about the respawn.',
    { code: [{ from: '1.13', text: '# Setup\nscoreboard objectives add died deathCount\n\n# Controller Death and return\nexecute as @a[scores={died=1..},tag=!dead] run say Ouch\ntag @a[scores={died=1..}] add dead\neffect give @e[type=player,tag=dead] resistance 5 4\nscoreboard players reset @e[type=player,tag=dead] died\ntag @e[type=player,tag=dead] remove dead\n' }, { from: '1.8', to: '1.12.2', text: '# Setup\nscoreboard objectives add died deathCount\n\n# Controller Death\nexecute @a[score_died_min=1] ~ ~ ~ say Ouch\nscoreboard players set @a[score_died_min=1] died 0\n' }] },
    { note: 'With immediate respawn switched on, the player is already back at their spawn when the command runs. From 1.19 on, `LastDeathLocation` in the player data remembers where it happened.' },
  ] },
  { id: 'kills', group: 1, title: 'A player kills something', about: 'Count kills, pay for them, and know the limits.', source: [faq('questions/playerkills', 'Detect kills'), faq('questions/mobdeaths', 'Detect mob deaths')], body: [
    { code: [{ from: '1.13', text: '# Setup\nscoreboard objectives add zombies minecraft.killed:minecraft.zombie\n\n# Controller Reward\nexecute as @a[scores={zombies=1..}] run give @s emerald 1\nscoreboard players remove @a[scores={zombies=1..}] zombies 1\n' }, { from: '1.8', to: '1.12.2', because: 'statistics had numbers instead of names', text: '# Setup\nscoreboard objectives add zombies stat.killEntity.Zombie\n\n# Controller Reward\ngive @a[score_zombies_min=1] emerald 1\nscoreboard players remove @a[score_zombies_min=1] zombies 1\n' }] },
    'Taking away 1 instead of resetting matters: with two kills in the same tick, the player is paid twice.',
    'Statistics know the kind of mob, but not which one it was. To ask for a name, a tag or a place, you need an [advancement](#advancements) with the trigger `player_killed_entity`.',
  ] },
  { id: 'click', group: 1, title: 'A right click', about: 'Carrots on sticks, and the entity made for clicking.', source: [faq('questions/itemclick', 'Item click detection'), wiki('Interaction')], body: [
    'The game counts each use of a carrot on a stick, even when there is no pig around. Give yours a mark, so ordinary ones do nothing.',
    { code: [{ from: '1.20.5', text: '# In chat\ngive @p carrot_on_a_stick[custom_data={wand:1b}]\n\n# Setup\nscoreboard objectives add click minecraft.used:minecraft.carrot_on_a_stick\n\n# Controller Wand\nexecute as @a[scores={click=1..}] at @s if items entity @s weapon.mainhand *[custom_data~{wand:1b}] run effect give @s speed 3 2\nscoreboard players reset @a[scores={click=1..}] click\n' }, { from: '1.13', to: '1.20.4', text: '# In chat\ngive @p carrot_on_a_stick{wand:1b}\n\n# Setup\nscoreboard objectives add click minecraft.used:minecraft.carrot_on_a_stick\n\n# Controller Wand\nexecute as @a[scores={click=1..},nbt={SelectedItem:{tag:{wand:1b}}}] at @s run effect give @s speed 3 2\nscoreboard players reset @a[scores={click=1..}] click\n' }, { from: '1.8', to: '1.12.2', text: '# Setup\nscoreboard objectives add click stat.useItem.minecraft.carrot_on_a_stick\n\n# Controller Wand\neffect @a[score_click_min=1] speed 3 2\nscoreboard players reset @a[score_click_min=1] click\n' }] },
    'To make a **place** clickable, 1.19.4 has the interaction entity: an invisible box that remembers who touched it.',
    { code: [{ from: '1.19.4', text: '# In chat\nsummon interaction ~ ~ ~ {Tags:["bell"],width:1.2f,height:1.2f}\n\n# Controller Bell\nexecute as @e[type=interaction,tag=bell] on target run say I rang the bell\nexecute as @e[type=interaction,tag=bell] run data remove entity @s interaction\n' }] },
    { note: '`on target` is the last player who right-clicked, `on attacker` the last who hit it. Press F3+B to see the box.' },
  ] },
  { id: 'holding', group: 1, title: 'Holding or wearing your own item', about: 'Recognise one special stick among all sticks.', source: [faq('questions/detectitem', 'Detect an item'), faq('questions/customitemtag', 'Custom item data')], body: [
    'Names can be copied on an anvil. A mark in the data cannot, so give your item one and look for that.',
    { code: [{ from: '1.20.5', text: '# In chat\ngive @p stick[custom_data={torch:1b}]\n\n# Controller Night sight\nexecute as @a if items entity @s weapon.* *[custom_data~{torch:1b}] run effect give @s night_vision 11 0 true\n' }, { from: '1.13', to: '1.20.4', text: '# In chat\ngive @p stick{torch:1b}\n\n# Controller Night sight\neffect give @a[nbt={SelectedItem:{tag:{torch:1b}}}] night_vision 11 0 true\n' }] },
    { table: [['Where', '1.20.5 and newer', 'Before'], ['Either hand', '`weapon.*`', '`SelectedItem` is only the main hand'], ['On the head', '`armor.head`', '`Inventory:[{Slot:103b}]`'], ['Anywhere on them', '`container.*`', '`Inventory:[{…}]`']] },
    { note: 'Night vision flickers in its last ten seconds. Eleven seconds, renewed every tick, never gets there.' },
  ] },
  { id: 'looking', group: 1, title: 'Looking at something', about: 'One command that knows if a player faces a mob or a spot.', source: [faq('questions/lookat', 'Looking at something')], body: [
    'The idea: from the player, take one step towards the target. Then take one step **back** along the line of sight. Whoever looks straight at the target ends up where they started.',
    { code: [{ from: '1.13', text: '# Controller Stare\nexecute as @a at @s anchored eyes facing entity @e[type=cow,distance=..20,limit=1,sort=nearest] eyes anchored feet positioned ^ ^ ^1 rotated as @s positioned ^ ^ ^-1 if entity @s[distance=..0.35] run title @s actionbar "Moo"\n' }] },
    'The last distance is how exact the player has to be. 0.35 allows about 20 degrees to each side, 0.1 about 6.', { try: ['Turn degrees into a distance', 'numbers'] },
    { note: 'This looks through walls. To stop at the first block, use a [raycast](#raycast).' },
  ] },

  // ------------------------------------------------------------------------------------ build
  { id: 'random', group: 2, title: 'Random numbers', about: 'Dice, drops and surprises, in every version.', source: [faq('questions/randomnumber', 'Random numbers')], body: [
    { code: [{ from: '1.20.2', text: '# Setup\nscoreboard objectives add dice dummy\n\n# Manual Roll\n[button] execute store result score #roll dice run random value 1..6\nexecute if score #roll dice matches 6 run say A six!\nexecute if score #roll dice matches ..5 run say No luck\n' }, { from: '1.16', to: '1.20.1', because: 'UUID was two numbers', text: '# Setup\nscoreboard objectives add dice dummy\nscoreboard players set #six dice 6\n\n# Manual Roll\n[button] summon area_effect_cloud ~ ~ ~ {Tags:["dice"]}\nexecute store result score #roll dice run data get entity @e[type=area_effect_cloud,tag=dice,limit=1] UUID[0]\nkill @e[type=area_effect_cloud,tag=dice]\nscoreboard players operation #roll dice %= #six dice\nexecute if score #roll dice matches 5 run say A six!\nexecute if score #roll dice matches ..4 run say No luck\n' }] },
    'Before 1.20.2 there is no command for this. But every entity gets a random id when it appears, and the rest of a division by six turns that into a number from 0 to 5.',
    'To pick one of several **things**, you need no number at all: give each a tag and take one with `@e[tag=prize,sort=random,limit=1]`. Before 1.13 that is `@r[type=ArmorStand,tag=prize]`.',
  ] },
  { id: 'timer', group: 2, title: 'Timers and delays', about: 'Every five seconds, or five seconds from now.', source: [faq('questions/blockdelay', 'Delays')], body: [
    'A tick is a twentieth of a second. Add 1 to a score each tick, and at 100 five seconds have passed.',
    { code: [{ from: '1.13', text: '# Setup\nscoreboard objectives add timer dummy\n\n# Controller Every 5 seconds\nscoreboard players add #clock timer 1\nexecute if score #clock timer matches 100.. run say Five seconds\nexecute if score #clock timer matches 100.. run scoreboard players set #clock timer 0\n' }, { from: '1.9', to: '1.12.2', text: '# Setup\nscoreboard objectives add timer dummy\n\n# Controller Every 5 seconds\nscoreboard players add #clock timer 1\nscoreboard players test #clock timer 100\n[CCA] say Five seconds\n[CCA] scoreboard players set #clock timer 0\n' }] },
    'Use `@a` instead of `#clock` and every player has a timer of their own, for example for a cooldown.',
    'In a data pack, `schedule function my_pack:later 5s` (1.14 and newer) waits for you. It forgets who started it, so `@s` is nobody when it runs.',
    { try: ['Turn seconds into ticks', 'numbers'] },
  ] },
  { id: 'shop', group: 2, title: 'A shop with a button', about: 'Take payment only when there is enough of it.', source: [faq('questions/shop', 'Shops'), faq('questions/amountitems', 'Counting items')], body: [
    '`clear` with an amount of 0 removes nothing and reports how many there are. Store that in a score, and the rest is a comparison.',
    { code: [{ from: '1.13', text: '# Setup\nscoreboard objectives add emeralds dummy\n\n# Manual Sword\n[sign] | Sword | 5 emeralds\n[button] execute as @p store result score @s emeralds run clear @s emerald 0\nexecute as @p unless score @s emeralds matches 5.. run title @s actionbar "You need 5 emeralds"\nexecute as @p if score @s emeralds matches 5.. run give @s diamond_sword 1\nexecute as @p if score @s emeralds matches 5.. run clear @s emerald 5\n' }] },
    '`@p[scores={emeralds=5..}]` would be a mistake here. It means the nearest player **who has five**, so someone further away could end up paying.',
  ] },
  { id: 'count', group: 2, title: 'How many players are there?', about: 'Start when enough people are ready.', source: [faq('questions/numplayers', 'Counting players')], body: [
    { code: [{ from: '1.13', text: '# Setup\nscoreboard objectives add count dummy\n\n# Controller Lobby\nexecute store result score #ready count if entity @a[x=0,y=64,z=0,distance=..10]\nexecute if score #ready count matches 4.. run title @a actionbar "Starting"\nexecute unless score #ready count matches 4.. run title @a actionbar "Waiting for four players"\n' }, { from: '1.8', to: '1.12.2', text: '# Setup\nscoreboard objectives add count dummy\n\n# Controller Lobby\nscoreboard players set #ready count 0\nexecute @a[x=0,y=64,z=0,r=10] ~ ~ ~ scoreboard players add #ready count 1\n' }] },
    '`execute store result … if entity` counts what the selector finds. The same line counts mobs in an arena, or items on the floor.',
  ] },
  { id: 'circle', group: 2, title: 'Circles and spinning things', about: 'Turn a little, look ahead, place a dot.', source: [faq('questions/makecircle', 'Making a circle')], body: [
    'There is no sine or cosine in commands, and you do not need any. Something that turns on the spot always has its circle straight ahead.',
    { code: [{ from: '1.13', text: '# In chat\nsummon armor_stand ~ ~ ~ {Tags:["spin"],Marker:1b,Invisible:1b,NoGravity:1b}\n\n# Controller Ring\nexecute as @e[tag=spin] at @s run tp @s ~ ~ ~ ~11.25 ~\nexecute at @e[tag=spin] run particle flame ^ ^1 ^5 0 0 0 0 1\nexecute at @e[tag=spin] run particle flame ^ ^1 ^-5 0 0 0 0 1\n' }] },
    'Swap the particle for `setblock ^ ^ ^10 stone` and it draws a round wall. The larger the circle, the smaller the turn, or there will be gaps.', { try: ['Find the right turn', 'numbers'] },
  ] },
  { id: 'raycast', group: 2, title: 'Raycast: what is in front of me?', about: 'A function that walks along your line of sight.', source: [faq('questions/raycast', 'Raycasting')], body: [
    'Start at the eyes. Is this air? Then take a small step forward and ask again. A function that calls itself does all of it within one tick.',
    { files: [{ from: '1.13', make: (v, ns) => functionPack(v, ns, { load: 'scoreboard objectives add ray dummy', tick: `execute as @a at @s run function ${ns}:start`, start: `scoreboard players set #steps ray 0\nexecute anchored eyes positioned ^ ^ ^ anchored feet run function ${ns}:step`, step: `scoreboard players add #steps ray 1\nexecute unless block ~ ~ ~ air run particle flame ~ ~ ~ 0 0 0 0 1\nexecute if block ~ ~ ~ air if score #steps ray matches ..300 positioned ^ ^ ^0.1 run function ${ns}:step` }) }] },
    { list: ['`#steps` is the emergency brake. Someone looking at the sky would never hit anything. 300 steps of 0.1 are 30 blocks.', 'The line with `unless block` is where you put your own command. `~ ~ ~` is the point that was hit.', 'To hit mobs, add a line such as `execute as @e[type=!player,distance=..1] run damage @s 4` (1.19.4 and newer).'] },
    { note: 'Smaller steps are more exact and cost more. Run it on a click, not for everybody in every tick, once you know it works.' },
  ] },
  { id: 'link', group: 2, title: 'My pet, not yours', about: 'Connect a mob to its player with a number.', source: [faq('questions/linkentity', 'Linking entities'), faq('questions/findsamescoreentity', 'Finding the same score')], body: [
    'Give each player a number of their own. This one line does it, also for people who join later:',
    { code: [{ from: '1.13', text: '# Setup\nscoreboard objectives add id dummy\n\n# Controller Numbers\nexecute as @a unless score @s id = @s id store result score @s id run scoreboard players add #next id 1\n' }] },
    'Whoever has no score yet is not even equal to themselves, which is what `unless` looks for. Now copy the number to the mob, and compare.',
    { files: [{ from: '1.13', make: (v, ns) => functionPack(v, ns, { load: 'scoreboard objectives add id dummy', tick: `execute as @a unless score @s id = @s id store result score @s id run scoreboard players add #next id 1\nexecute as @a at @s run function ${ns}:follow`, adopt: 'summon armor_stand ~ ~ ~ {Tags:["pet","new"],Small:1b,NoGravity:1b}\nscoreboard players operation @e[tag=new] id = @s id\ntag @e[tag=new] remove new', follow: 'tag @s add me\nexecute as @e[tag=pet] if score @s id = @p[tag=me] id run tp @s ~ ~2 ~\ntag @s remove me' }) }] },
    { note: 'Run `/function my_pack:adopt` to get one. From 1.19.4 on, tamed animals and arrows know their player already: `execute as @e[type=wolf] on owner run …`' },
  ] },

  // ------------------------------------------------------------------------------------ data packs
  { id: 'functions', group: 3, title: 'From command blocks to functions', about: 'The same commands as text files, without a single block.', source: [wiki('Function_(Java_Edition)', 'Functions, Minecraft Wiki'), wiki('Data_pack')], body: [
    'A function is a text file with one command per line and no `/` in front. A data pack is the folder around it. It goes into `datapacks` in the world folder, and `/reload` reads it again.',
    { files: [{ from: '1.13', make: (v, ns) => starter(v, ns, ['load', 'tick']) }] },
    { table: [['Command block', 'Data pack'], ['Setup', 'A function in the tag `load`'], ['Repeating block with a chain', 'A function in the tag `tick`'], ['Conditional block', '`execute if … run function …`'], ['Button', '`/function` or `/trigger`']] },
    'If nothing happens, the pack has a typing mistake somewhere. The game log names the file and the line. A function with one bad line does not load at all.',
    { note: 'In 1.21 the folders lost their s: `functions` became `function`. Both this lesson and the export below the script use the right one for your version.' },
    { try: ['Start a data pack', 'pack'] },
  ] },
  { id: 'advancements', group: 3, title: 'Advancements as alarm bells', about: 'React to an event instead of asking every tick.', source: [wiki('Advancement_definition', 'Advancement definition, Minecraft Wiki'), faq('questions/playerkills', 'Detect kills')], body: [
    'An advancement without a title or icon is invisible. What is left is a trigger and a reward, and the reward can be a function. It runs as the player, right when it happens.',
    { files: [{ from: '1.13', make: (v, ns) => starter(v, ns, ['advancement']) }] },
    'An advancement is granted only once, so the function takes it away again first. After that it is ready for the next time.',
    { list: ['`player_killed_entity` and `entity_killed_player`', '`inventory_changed` for picking something up', '`item_used_on_block` for a click on a block', '`consume_item` for eating and drinking', '`player_interacted_with_entity` for a click on a mob', '`tick` for everybody, all the time'] },
    'Every trigger can carry conditions: which item, which mob, which place. [misode’s generator](https://misode.github.io/advancement/) shows them all as a form.',
  ] },
  { id: 'loot', group: 3, title: 'Loot tables and predicates', about: 'Weighted prizes, and questions you can reuse.', source: [wiki('Loot_table'), wiki('Predicate')], body: [
    'A **loot table** is a lottery. Each entry has a weight, and this one gives a stick nine times out of ten and a diamond otherwise. A **predicate** is a saved question that `execute if predicate` can ask.',
    { files: [{ from: '1.15', make: (v, ns) => starter(v, ns, ['loot_table', 'predicate']) }] },
    'Give the prize with `/loot give @s loot my_pack:prize`. Put it in a chest with `LootTable:"my_pack:prize"` in the data of the block, and it is drawn when the first player opens it.',
    { note: 'In 26.3 `condition` in predicates and `function` in item modifiers both became `type`. A file from an older guide does more harm than doing nothing: the world does not load with it.' },
    'To change what a mob drops, make a file with the same name as the one in the game, for example `data/minecraft/loot_table/entities/zombie.json`. The originals are on [mcasset.cloud](https://mcasset.cloud/).',
  ] },
  { id: 'storage', group: 3, title: 'Storage and macros', about: 'Keep any kind of data, and fill it into a command.', source: [wiki('Command_storage_format'), wiki('Function_(Java_Edition)', 'Macros, Minecraft Wiki')], body: [
    'Scores hold whole numbers. **Storage** holds everything else: texts, lists, positions. Since 1.20.2 a line in a function that starts with `$` can fill such values in, wherever you like.',
    { files: [{ from: '1.20.2', make: (v, ns) => functionPack(v, ns, { load: `data merge storage ${ns}:home {x:0,y:100,z:0}`, set: `execute store result storage ${ns}:home x int 1 run data get entity @s Pos[0]\nexecute store result storage ${ns}:home y int 1 run data get entity @s Pos[1]\nexecute store result storage ${ns}:home z int 1 run data get entity @s Pos[2]`, home: `function ${ns}:go with storage ${ns}:home`, go: '$tp @s $(x) $(y) $(z)' }) }] },
    '`set` remembers where you stand and `home` brings you back. Without macros, a position from a number needs a detour: write it into the `Pos` of a mob and teleport to that.',
    { note: 'The game reads a macro line anew for each new set of values. For something that runs all the time, keep macros small.' },
  ] },
  { id: 'tickorder', group: 3, title: 'What happens within a tick', about: 'The order the game works in, and the bugs it explains.', source: [['Tick order, misode', 'https://gist.github.com/misode/77ee37217a69a3c74032679d8084d6c6']], body: [
    'Twenty times a second the server goes through the same list. This is the order in recent versions:',
    { steps: ['Functions in the tag `load`, after a reload', 'Functions in the tag `tick`', 'For each dimension: world border and weather', 'Time moves on, then functions from `/schedule` run', 'Scheduled blocks, and with them **command blocks**', 'Mobs spawn', 'Entities, the oldest first: movement, damage, deaths', 'Block entities such as hoppers and furnaces', 'What players did: clicks, blocks, attacks, chests', 'The players themselves: items used up, pickups, health and level scores'] },
    'A few things follow from this:',
    { list: ['A `tick` function always runs before command blocks. When you mix both, the function sees last tick’s work of the blocks.', 'Clicks come near the end, so a score that counts them is seen by your function in the **next** tick.', 'The scores for `health`, `food` and `xp` are written last. After damage they are one step behind.', 'An advancement runs its function right in the middle of all this, at the moment of the event. Nothing is quicker.'] },
  ] },
  { id: 'resources', group: 3, title: 'Resource packs: new looks', about: 'Your own model for one stick, and where to find the rest.', source: [wiki('Resource_pack'), wiki('Items_model_definition', 'Item models, Minecraft Wiki')], body: [
    'A data pack changes what happens, a **resource pack** what players see and hear. The item needs a number or a name that the pack knows:',
    { code: [{ from: '1.21.4', because: 'the files in the pack were different', text: '# In chat\ngive @p stick[item_model="my_pack:wand"]\n' }, { from: '1.20.5', to: '1.21.3', text: '# In chat\ngive @p stick[custom_model_data=1]\n' }, { from: '1.14', to: '1.20.4', because: 'models could not look at it', text: '# In chat\ngive @p stick{CustomModelData:1}\n' }] },
    { list: ['From 1.21.4 on, `assets/my_pack/items/wand.json` says which model to use.', 'Before that, `assets/minecraft/models/item/stick.json` lists `overrides` for each number.', 'Models are easiest in [Blockbench](https://www.blockbench.net), and the small files in [misode’s generators](https://misode.github.io/).', 'Look at the originals on [mcasset.cloud](https://mcasset.cloud/) first. Nearly everything is a small change to one of them.'] },
    { note: 'F3+T loads resource packs again without a restart.' }, { try: ['More on models, fonts, sounds and shaders', 'links'] },
  ] },

  // ------------------------------------------------------------------------------------ healthy
  { id: 'lag', group: 4, title: 'Keep the server quick', about: 'What costs time, and what only looks as if it did.', source: [faq('optimising', 'Optimising')], body: [
    'A tick has 50 milliseconds for everything. A hundred simple commands are nothing. A few careless ones are plenty.',
    { list: ['**Stop when nobody is there.** Check once whether a player is in the arena, and run the rest only then.', '**Slow down.** Most checks are just as good twice a second. See [timers](#timer).', '**Narrow selectors.** `@e` alone walks through every entity in the world. Add `type=`, `distance=` and `limit=`.', '**Leave NBT for last.** `nbt=` makes the game write down the whole mob before it can compare. Tags and scores cost next to nothing.', '**Do not fill or clone on a clock.** Each changed block is sent to every player.', '**No redstone clocks.** A repeating block is lighter than any of them.'] },
    { code: [{ from: '1.13', text: '# Controller Arena\nexecute unless entity @a[x=0,y=64,z=0,distance=..30] run kill @e[type=zombie,x=0,y=64,z=0,distance=..30]\nexecute if entity @a[x=0,y=64,z=0,distance=..30] run effect give @e[type=zombie,x=0,y=64,z=0,distance=..30] speed 2 1 true\n' }] },
    'Switch off the chat messages of command blocks too, for the sake of your chat:',
    { code: [{ from: '1.21.11', text: '# In chat\ngamerule command_block_output false\n' }, { from: '1.4.2', to: '1.21.10', text: '# In chat\ngamerule commandBlockOutput false\n' }] },
  ] },
  { id: 'debug', group: 4, title: 'When nothing happens', about: 'Find the broken part in a few steps.', source: [faq('debugging', 'Debugging')], body: [
    { steps: ['Look at the ruler at the top. Is the command green in **your** version? Most broken commands from the internet are simply too old or too new.', 'Paste the command into chat. Chat shows the mistake in red, a command block only in its last line.', 'Is the block running at all? Put `say test` in it.', 'Is it where it should be? The chunk has to be loaded. `/forceload add ~ ~` (1.13.1 and newer) keeps it that way.', 'Take the command apart from the back. Replace what comes after `run` by `say hi`. If that works, the conditions are fine.', 'Does the selector find anything? `/execute as @e[…] run say here` lets each one answer.'] },
    'To watch a score while you play, put it on the sidebar:',
    { code: [{ from: '1.5.1', text: '# In chat\nscoreboard objectives add test dummy\nscoreboard objectives setdisplay sidebar test\n' }] },
    { list: ['F3+B shows hitboxes, and with them invisible things.', 'Curly quotes “like these” from a word processor never work. Use a plain text editor.', 'On a server, `enable-command-block` in `server.properties` has to be `true`. From 1.21.9 on it is a game rule instead.', 'In a data pack, look in the game log after `/reload`.'] },
    { try: ['Have an execute command explained', 'explain'] },
  ] },
];
export const lesson = (id) => LESSONS.find((x) => x.id === id);
/** The part of a code or files block that fits a version, or the closest one. */
export function variant(list, v, timeline) {
  const at = (x) => [timeline.indexOf(x.from), x.to ? timeline.indexOf(x.to) : timeline.list.length - 1];
  const fits = list.find((x) => { const [a, b] = at(x); return a <= v.index && v.index <= b; }); if (fits) return { part: fits, fits: true };
  const far = (x) => { const [a, b] = at(x); return Math.min(Math.abs(a - v.index), Math.abs(b - v.index)); };
  return { part: [...list].sort((a, b) => far(a) - far(b))[0], fits: false };
}

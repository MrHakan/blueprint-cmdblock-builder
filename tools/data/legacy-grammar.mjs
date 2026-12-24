// Command syntax for 1.4.2 – 1.12.2, before the game had a machine-readable command tree.
//
// Which commands exist was checked by asking real 1.4.7, 1.5.2, 1.6.x and 1.7.2 servers. The syntax of
// each line is the game's own usage string (see `usage` in legacy.json) with a type written on every
// argument, so it can be turned into the same kind of tree that 1.13+ publishes.
//
//   <name:type>   required       [name:type]   optional
//   a|b|c         one keyword    {x}           repeatable forms are spelled out as separate lines
//
// Types resolve in core/args.js under the "legacy:" prefix unless they contain a dot-free core name there.
const V = (range, ...lines) => ({ range: range.split('-').map((s) => s.trim()), lines });

export const LEGACY_GRAMMAR = [
  // --- players and world -------------------------------------------------------------------------
  V('1.4.2-1.12.2', 'xp <amount:xp> [player:player]'),
  V('1.4.2-1.6.4', 'give <player:player> <item:item> [amount:int] [data:int]'),
  V('1.7.2-1.12.2', 'give <player:player> <item:item> [amount:int] [data:int] [dataTag:nbt]'),
  V('1.4.2-1.7.10', 'clear <player:player> [item:item] [data:int]'),
  V('1.8-1.12.2', 'clear [player:player] [item:item] [data:int] [maxCount:int] [dataTag:nbt]'),
  V('1.4.2-1.12.2', 'time set day|night', 'time set|add <value:int>'),
  V('1.8-1.12.2', 'time query daytime|gametime'),
  V('1.9-1.12.2', 'time query day'),
  V('1.4.2-1.12.2', 'say <message:greedy>', 'me <action:greedy>', 'tell|w|msg <player:player> <message:greedy>'),
  V('1.4.2-1.12.2', 'gamemode <mode:gamemode> [player:player]', 'defaultgamemode <mode:gamemode>', 'difficulty <difficulty:difficulty>'),
  V('1.4.2-1.12.2', 'help [page:greedy]', 'gamerule', 'gamerule <rule:gamerule> [value:word]'),
  V('1.4.2-1.12.2', 'weather clear|rain|thunder [seconds:int]'),
  V('1.4.2-1.12.2', 'toggledownfall', 'seed'),
  V('1.4.2-1.7.10', 'tp <destination:entity>', 'tp <target:entity> <destination:entity>', 'tp <pos:pos>', 'tp <target:entity> <pos:pos>'),
  V('1.8-1.12.2', 'tp <destination:entity>', 'tp <target:entity> <destination:entity>', 'tp <pos:pos> [rotation:rotation]', 'tp <target:entity> <pos:pos> [rotation:rotation]'),
  V('1.10-1.12.2', 'teleport <target:entity> <pos:pos> [rotation:rotation]'),
  V('1.4.2-1.12.2', 'spawnpoint [player:player] [pos:pos]'),
  V('1.7.2-1.12.2', 'setworldspawn [pos:pos]'),
  V('1.4.4-1.12.2', 'enchant <player:player> <enchantment:enchantment> [level:int]'),
  V('1.5.1-1.7.10', 'effect <player:player> clear', 'effect <player:player> <effect:effect> [seconds:int] [amplifier:int]'),
  V('1.8-1.12.2', 'effect <player:entity> clear', 'effect <player:entity> <effect:effect> [seconds:int] [amplifier:int] [hideParticles:bool]'),
  V('1.4.2-1.7.10', 'kill'),
  V('1.8-1.12.2', 'kill [target:entity]'),
  V('1.6.1-1.12.2', 'spreadplayers <x:coord> <z:coord> <spreadDistance:number> <maxRange:number> <respectTeams:bool> <targets:greedy>'),
  V('1.6.1-1.8.9', 'playsound <sound:sound> <player:player> [pos:pos] [volume:number] [pitch:number] [minimumVolume:number]'),
  V('1.9-1.12.2', 'playsound <sound:sound> master|music|record|weather|block|hostile|neutral|player|ambient|voice <player:player> [pos:pos] [volume:number] [pitch:number] [minimumVolume:number]'),
  V('1.9.3-1.12.2', 'stopsound <player:player> [source:word] [sound:sound]'),
  V('1.5.1-1.7.10', 'testfor <player:player>'),
  V('1.8-1.12.2', 'testfor <player:entity> [dataTag:nbt]'),
  V('1.7.2-1.12.2', 'tellraw <player:player> <message:json>'),
  V('1.8-1.10.2', 'title <player:player> title|subtitle <text:json>'),
  V('1.11-1.12.2', 'title <player:player> title|subtitle|actionbar <text:json>'),
  V('1.8-1.12.2', 'title <player:player> clear|reset', 'title <player:player> times <fadeIn:int> <stay:int> <fadeOut:int>'),
  V('1.8-1.12.2', 'trigger <objective:word> add|set <value:int>'),
  V('1.7.2-1.7.10', 'achievement give <stat:word> [player:player]'),
  V('1.8-1.11.2', 'achievement give|take <stat:word> [player:player]'),
  V('1.8-1.12.2',
    'worldborder get', 'worldborder set|add <size:number> [seconds:int]', 'worldborder center <x:coord> <z:coord>',
    'worldborder damage buffer|amount <value:number>', 'worldborder warning time|distance <value:int>'),

  // --- blocks and entities -----------------------------------------------------------------------
  V('1.7.2-1.10.2', 'summon <entity:entity_type> [pos:pos] [dataTag:nbt]'),
  V('1.11-1.12.2', 'summon <entity:entity_type> [pos:pos] [dataTag:nbt]'),
  V('1.7.2-1.12.2',
    'setblock <pos:pos> <block:block> [dataValue:block_data] destroy|keep|replace [dataTag:nbt]', 'setblock <pos:pos> <block:block> [dataValue:block_data]',
    'testforblock <pos:pos> <block:block> [dataValue:block_data] [dataTag:nbt]'),
  V('1.8-1.12.2',
    'fill <from:pos> <to:pos> <block:block> [dataValue:block_data]',
    'fill <from:pos> <to:pos> <block:block> <dataValue:block_data> destroy|hollow|keep|outline [dataTag:nbt]',
    'fill <from:pos> <to:pos> <block:block> <dataValue:block_data> replace [replaceBlock:block] [replaceData:block_data]',
    'clone <begin:pos> <end:pos> <destination:pos>',
    'clone <begin:pos> <end:pos> <destination:pos> masked|replace [cloneMode:clone_mode]',
    'clone <begin:pos> <end:pos> <destination:pos> filtered [cloneMode:clone_mode] [block:block] [data:block_data]',
    'testforblocks <begin:pos> <end:pos> <destination:pos> [mode:masked_mode]',
    'blockdata <pos:pos> <dataTag:nbt>', 'entitydata <entity:entity> <dataTag:nbt>',
    'replaceitem entity <selector:entity> <slot:word> <item:item> [amount:int] [data:int] [dataTag:nbt]',
    'replaceitem block <pos:pos> <slot:word> <item:item> [amount:int] [data:int] [dataTag:nbt]',
    'stats entity <selector:entity> clear <stat:stat>', 'stats entity <selector:entity> set <stat:stat> <holder:score_holder> <objective:word>',
    'stats block <pos:pos> clear <stat:stat>', 'stats block <pos:pos> set <stat:stat> <holder:score_holder> <objective:word>',
    'execute <entity:entity> <pos:pos> detect <blockPos:pos> <block:block> <data:block_data> <command:command>',
    'execute <entity:entity> <pos:pos> <command:command>'),
  V('1.8-1.8.9', 'particle <name:particle> <pos:pos> <xd:number> <yd:number> <zd:number> <speed:number> [count:int] [mode:word]'),
  V('1.9-1.12.2', 'particle <name:particle> <pos:pos> <xd:number> <yd:number> <zd:number> <speed:number> [count:int] [mode:word] [player:player] [params:greedy]'),
  V('1.11-1.12.2', 'locate <feature:word>'),

  // --- scoreboard --------------------------------------------------------------------------------
  V('1.5.1-1.12.2',
    'scoreboard objectives list', 'scoreboard objectives add <name:word> <criteria:word> [displayName:greedy]', 'scoreboard objectives remove <name:word>',
    'scoreboard objectives setdisplay <slot:word> [objective:word]',
    'scoreboard players list [name:score_holder]',
    'scoreboard teams list [name:word]', 'scoreboard teams add <name:word> [displayName:greedy]', 'scoreboard teams remove|empty <name:word>',
    'scoreboard teams join <team:word> [players:greedy]', 'scoreboard teams leave [players:greedy]'),
  V('1.5.1-1.7.10', 'scoreboard players set|add|remove <player:score_holder> <objective:word> <score:int>', 'scoreboard players reset <player:score_holder>'),
  V('1.8-1.12.2',
    'scoreboard players set|add|remove <player:score_holder> <objective:word> <score:int> [dataTag:nbt]', 'scoreboard players reset <player:score_holder> [objective:word]',
    'scoreboard players enable <player:score_holder> <trigger:word>', 'scoreboard players test <player:score_holder> <objective:word> <min:int_or_any> [max:int_or_any]',
    'scoreboard players operation <target:score_holder> <targetObjective:word> <operation:operation> <source:score_holder> <objective:word>'),
  V('1.9-1.12.2', 'scoreboard players tag <player:score_holder> add|remove <tag:word> [dataTag:nbt]', 'scoreboard players tag <player:score_holder> list'),
  V('1.5.1-1.6.4', 'scoreboard teams option <team:word> friendlyfire|color <value:word>'),
  V('1.7.2-1.7.10', 'scoreboard teams option <team:word> friendlyfire|color|seeFriendlyInvisibles <value:word>'),
  V('1.8-1.8.9', 'scoreboard teams option <team:word> friendlyfire|color|seeFriendlyInvisibles|nametagVisibility|deathMessageVisibility <value:word>'),
  V('1.9-1.12.2', 'scoreboard teams option <team:word> friendlyfire|color|seeFriendlyInvisibles|nametagVisibility|deathMessageVisibility|collisionRule <value:word>'),

  // --- 1.12 data ---------------------------------------------------------------------------------
  V('1.12-1.12.2',
    'advancement grant|revoke <player:player> everything', 'advancement grant|revoke <player:player> until|from|through <advancement:word>',
    'advancement grant|revoke <player:player> only <advancement:word> [criterion:word]', 'advancement test <player:player> <advancement:word> [criterion:word]',
    'function <name:word>', 'function <name:word> if|unless <selector:entity>', 'recipe give|take [player:player] <name:word>', 'reload'),

  // --- server administration (valid commands, though command blocks cannot run them) -------------
  V('1.4.2-1.12.2',
    'ban <name:word> [reason:greedy]', 'ban-ip <address:word> [reason:greedy]', 'pardon <name:word>', 'pardon-ip <address:word>', 'banlist [type:word]',
    'kick <player:player> [reason:greedy]', 'op <player:word>', 'deop <player:word>', 'whitelist on|off|list|reload', 'whitelist add|remove <player:word>',
    'debug start|stop', 'list', 'save-all [flush:word]', 'save-on', 'save-off', 'stop', 'publish'),
  V('1.6.4-1.12.2', 'setidletimeout <minutes:int>'),
];

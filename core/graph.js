// The node graph. Nodes describe what should happen; compile() writes it as script in the syntax of the
// chosen version, so the same graph works for 1.8 and for the latest release.
import { stringify } from './snbt.js';
import { parseScript, readHeading, callsIn } from './script.js';
import { rewriter } from './convert.js';
import { writePlan } from './logic.js';
import { commandsFor, KINDS } from './screen.js';

const EXEC = 'exec', TEXT = 'string', SEL = 'selector', POS = 'position', NUM = 'number', NBT = 'nbt', ITEM = 'item', PART = 'component', CALL = 'call';
export const GROUPS = {
  event: 'When', flow: 'Flow', command: 'Commands', data: 'Values',
};
const io = (ins, outs = [['Command', TEXT]]) => ({ in: [['Exec', EXEC], ...ins], out: [['Exec', EXEC], ...outs] });
const f = (name, label, type, def, more = {}) => ({ name, label, type, default: def, ...more });
const START = [f('title', 'Name', 'text', ''), f('sign', 'Sign text', 'text', '', { hint: 'Lines split by |' }), f('trigger', 'Start with', 'select', '', { options: [['', 'Nothing extra'], ['button', 'Button'], ['lever', 'Lever'], ['wool', 'Wool pad']] })];
const TARGET = (d = '@a') => f('target', 'Who', 'target', d);
// what a script had around a command that has no card of its own; only there when there is something in it
const ABOVE = f('above', 'Lines above it', 'area', '', { show: (d) => /\S/.test(d.above || '') });
const MODS = f('mods', 'Block settings', 'text', '', { show: (d) => !!d.mods });
const COND = f('conditional', 'Only if the command before it worked', 'bool', false, { since: '1.9' });

export const NODES = {
  // --- when
  setup: { title: 'Setup', group: 'event', about: 'Runs once, as soon as the build is placed.', in: [], out: [['Exec', EXEC]], fields: [...START.slice(0, 2), ABOVE] },
  controller: { title: 'Every tick', group: 'event', about: 'Runs 20 times a second.', in: [], out: [['Exec', EXEC]], fields: [...START.slice(0, 2), ABOVE] },
  manual: { title: 'When powered', group: 'event', about: 'Runs when you press a button or power it with redstone.', in: [], out: [['Exec', EXEC]], fields: [START[0], START[1], { ...START[2], default: 'button' }, ABOVE] },
  chat_command: { title: 'In chat', group: 'event', about: 'Runs once while building, without leaving a command block.', in: [['Exec', EXEC], ['Command', TEXT]], out: [['Exec', EXEC]], fields: [MODS, f('command', 'Command', 'command', ''), ABOVE, { ...ABOVE, name: 'under', label: 'Lines under the heading', show: (d) => /\S/.test(d.under || '') }] },
  command_block: { title: 'Command block', group: 'event', about: 'One block with its own settings. Without a line coming in, it starts a new chain.', in: [['Exec', EXEC], ['Command', TEXT]], out: [['Exec', EXEC], ['Output', TEXT]],
    fields: [f('command', 'Command', 'command', ''), f('blockType', 'Block', 'select', 'Repeating', { options: ['Impulse', 'Chain', 'Repeating'] }), f('conditional', 'Conditional', 'bool', false), f('needsRedstone', 'Needs redstone', 'bool', false), ABOVE, { ...ABOVE, name: 'under', label: 'Lines under the heading', show: (d) => /\S/.test(d.under || '') }] },

  event: { title: 'Event', group: 'event', about: 'A chain with a name. It waits until another card switches it on, then runs once, or every tick until it switches itself off.', in: [['Called', CALL]], out: [['Calls', CALL]],
    fields: [f('title', 'Name', 'text', 'my_event'), f('when', 'Runs', 'select', 'called', { options: [['called', 'When called'], ['tick', 'Every tick'], ['once', 'Once, when placed'], ['build', 'Once, while building']] }), f('note', 'What it does', 'text', ''), f('commands', 'Commands', 'lines', '', { hint: 'One per line' })] },

  // --- flow
  if_condition: { title: 'If', group: 'flow', about: 'Asks once, then runs Yes or No, never both. Then goes on with After.', in: [['Exec', EXEC], ['Condition', TEXT]], out: [['True', EXEC], ['False', EXEC], ['After', EXEC]],
    fields: [f('conditionType', 'Check', 'select', 'if score', { options: [['if score', 'A score'], ['if entity', 'Someone or something is there'], ['if block', 'A block'], ['if data', 'NBT data (1.13+)'], ['if predicate', 'A predicate (1.15+)']] }),
      f('who', 'Whose', 'target', '@p', { show: (d) => / score/.test(d.conditionType) && !d.condition }), f('objective', 'Objective', 'text', 'points', { show: (d) => / score/.test(d.conditionType) && !d.condition }),
      f('compare', 'Is', 'select', 'min', { options: [['min', 'at least'], ['max', 'at most'], ['is', 'exactly'], ['between', 'between'], ['>', 'more than the score of'], ['<', 'less than the score of'], ['=', 'the same as the score of']], show: (d) => / score/.test(d.conditionType) && !d.condition }),
      f('amount', 'Value', 'text', '5', { show: (d) => / score/.test(d.conditionType) && !d.condition, hint: '5, or 1 to 9' }),
      f('entity', 'Who', 'target', '@a[distance=..5]', { show: (d) => / entity/.test(d.conditionType) && !d.condition }),
      f('position', 'Where', 'text', '~ ~-1 ~', { show: (d) => / block/.test(d.conditionType) && !d.condition }), f('block', 'Is', 'registry', 'minecraft:stone', { reg: 'block', show: (d) => / block/.test(d.conditionType) && !d.condition }),
      f('condition', 'As written', 'text', '', { hint: 'after "execute if …"', show: (d) => !!d.condition || /data|predicate|items/.test(d.conditionType) })] },
  execute: { title: 'Execute as', group: 'flow', about: 'Picks its targets once, then runs every command in Do as each of them.', in: [['Exec', EXEC], ['As', SEL], ['At', SEL], ['Run', TEXT]], out: [['Do', EXEC], ['Exec', EXEC], ['Command', TEXT]],
    fields: [f('as', 'As', 'target', '@a'), f('at', 'At', 'target', '@s'), f('positioned', 'Positioned', 'text', '', { hint: '~ ~1 ~' }), f('rotated', 'Rotated', 'text', '', { since: '1.13' })] },
  loop: { title: 'Repeat', group: 'flow', about: 'Writes its body out several times. $(i) counts 1, 2, 3…', in: [['Exec', EXEC], ['Count', NUM]], out: [['Loop Body', EXEC], ['Completed', EXEC]], fields: [f('iterations', 'Times', 'number', 5, { min: 1, max: 200 }), f('variable', 'Counter name', 'text', 'i')] },
  sequence: { title: 'Sequence', group: 'flow', about: 'Follows Then 0 to its end, then Then 1, and so on.', in: [['Exec', EXEC]], out: [['Then 0', EXEC], ['Then 1', EXEC], ['Then 2', EXEC], ['Then 3', EXEC]], fields: [] },
  variable_set: { title: 'Set variable', group: 'flow', about: 'Remembers a value while the script is written. Use it as $(name) in any field.', in: [['Exec', EXEC], ['Value', TEXT]], out: [['Exec', EXEC]], fields: [f('name', 'Name', 'text', 'myVar'), f('value', 'Value', 'text', '')] },
  note: { title: 'Note', group: 'flow', about: 'A comment. It can stand anywhere; between two cards it is written into the script too.', in: [['Exec', EXEC]], out: [['Exec', EXEC]], fields: [f('text', 'Text', 'area', 'What this part does')] },

  // --- commands
  custom: { title: 'Any command', group: 'command', about: 'Any command the version has, with completion and checking.', ...io([]), fields: [MODS, f('command', 'Command', 'command', 'say Hello'), COND, ABOVE] },
  say: { title: 'Say', group: 'command', ...io([['Message', TEXT]]), fields: [f('message', 'Message', 'text', 'Hello World!'), COND], run: (v, g) => `say ${g('Message', 'message')}` },
  tellraw: { title: 'Message', group: 'command', since: '1.7.2', ...io([['Target', SEL], ['Text', TEXT]]), fields: [TARGET(), f('text', 'Text', 'text', 'Hello!'), COND], run: (v, g, h) => `tellraw ${g('Target', 'target')} ${h.text(g('Text', 'text'))}` },
  screen: { title: 'On screen', group: 'command', about: 'A title, scoreboard, boss bar, sign, item or book made in the Screen editor. It is written anew for each version.', in: [['Exec', EXEC]], out: [['Exec', EXEC]], fields: [f('kind', 'Kind', 'screen', 'title')] },
  title: { title: 'Title', group: 'command', since: '1.8', ...io([['Target', SEL], ['Text', TEXT]]), fields: [TARGET(), f('slot', 'Where', 'select', 'title', { options: [['title', 'Title'], ['subtitle', 'Subtitle'], ['actionbar', 'Above the hotbar']] }), f('text', 'Text', 'text', 'Hello!'), COND], run: (v, g, h, d) => `title ${g('Target', 'target')} ${d.slot} ${h.text(g('Text', 'text'))}` },
  give: { title: 'Give', group: 'command', ...io([['Target', SEL], ['Item', ITEM], ['Count', NUM]]), fields: [TARGET('@p'), f('item', 'Item', 'registry', 'minecraft:diamond', { reg: 'item' }), f('count', 'Count', 'number', 1, { min: 1 }), COND],
    run: (v, g, h, d) => { const it = g('Item') || { id: d.item }, n = g('Count') || it.count || d.count; return `give ${g('Target', 'target')} ${h.item(it, n)}`; } },
  summon: { title: 'Summon', group: 'command', since: '1.7.2', ...io([['Position', POS], ['NBT', NBT]]), fields: [f('entity', 'Entity', 'registry', 'minecraft:pig', { reg: 'entity_type' }), f('position', 'Where', 'text', '~ ~1 ~'), f('nbt', 'NBT', 'area', ''), COND], run: (v, g, h, d) => ['summon', h.entity(d.entity), g('Position', 'position') || '~ ~ ~', emptyNbt(g('NBT', 'nbt'))].filter(Boolean).join(' ') },
  kill: { title: 'Kill', group: 'command', since: '1.8', ...io([['Target', SEL]]), fields: [TARGET('@e[type=item]'), COND], run: (v, g) => `kill ${g('Target', 'target')}` },
  teleport: { title: 'Teleport', group: 'command', ...io([['Target', SEL], ['Destination', POS]]), fields: [TARGET('@p'), f('x', 'X', 'text', '~'), f('y', 'Y', 'text', '~5'), f('z', 'Z', 'text', '~'), COND], run: (v, g, h, d) => `tp ${g('Target', 'target')} ${g('Destination') || `${d.x} ${d.y} ${d.z}`}` },
  effect: { title: 'Effect', group: 'command', since: '1.5.1', ...io([['Target', SEL]]), fields: [TARGET(), f('action', 'Do', 'select', 'give', { options: [['give', 'Give'], ['clear', 'Clear']] }), f('effect', 'Effect', 'registry', 'speed', { reg: 'mob_effect' }), f('duration', 'Seconds', 'number', 30, { min: 0 }), f('amplifier', 'Level', 'number', 0, { min: 0, max: 255, hint: '0 is level I' }), f('hideParticles', 'Hide particles', 'bool', false, { since: '1.8' }), COND],
    run: (v, g, h, d) => { const who = g('Target', 'target'), e = h.effect(d.effect); if (v.brigadier) return d.action === 'clear' ? `effect clear ${who} ${e}` : `effect give ${who} ${e} ${d.duration} ${d.amplifier}${d.hideParticles ? ' true' : ''}`; return d.action === 'clear' ? `effect ${who} ${e} 0` : `effect ${who} ${e} ${d.duration} ${d.amplifier}${d.hideParticles && v.since('1.8') ? ' true' : ''}`; } },
  setblock: { title: 'Set block', group: 'command', since: '1.7.2', ...io([['Position', POS]]), fields: [f('position', 'Where', 'text', '~ ~ ~'), f('block', 'Block', 'registry', 'minecraft:stone', { reg: 'block' }), f('mode', 'Old block', 'select', 'replace', { options: [['replace', 'Replace'], ['destroy', 'Break it'], ['keep', 'Only if empty']] }), COND], run: (v, g, h, d) => `setblock ${g('Position', 'position')} ${d.block}${d.mode === 'replace' ? '' : v.brigadier ? ` ${d.mode}` : ` 0 ${d.mode}`}` },
  fill: { title: 'Fill', group: 'command', since: '1.8', ...io([['From', POS], ['To', POS]]), fields: [f('from', 'From', 'text', '~ ~ ~'), f('to', 'To', 'text', '~5 ~5 ~5'), f('block', 'Block', 'registry', 'minecraft:stone', { reg: 'block' }), f('mode', 'How', 'select', 'replace', { options: [['replace', 'Fill'], ['destroy', 'Break old blocks'], ['keep', 'Only empty space'], ['hollow', 'Hollow box'], ['outline', 'Shell only']] }), f('replaceBlock', 'Only replace', 'registry', '', { reg: 'block' }), COND],
    run: (v, g, h, d) => { const a = `fill ${g('From', 'from')} ${g('To', 'to')} ${d.block}`, m = d.mode === 'replace' ? (d.replaceBlock ? ` replace ${d.replaceBlock}` : '') : ` ${d.mode}`; return a + (m && !v.brigadier ? ` 0${m}` : m); } },
  gamemode: { title: 'Game mode', group: 'command', ...io([['Target', SEL]]), fields: [TARGET('@p'), f('mode', 'Mode', 'select', 'creative', { options: ['survival', 'creative', 'adventure', 'spectator'] }), COND], run: (v, g, h, d) => `gamemode ${d.mode} ${g('Target', 'target')}` },
  gamerule: { title: 'Game rule', group: 'command', ...io([]), fields: [f('rule', 'Rule', 'registry', 'keep_inventory', { reg: 'game_rule' }), f('value', 'Value', 'text', 'true'), COND], run: (v, g, h, d) => `gamerule ${h.rule(d.rule)} ${d.value}` },
  time: { title: 'Time', group: 'command', ...io([]), fields: [f('action', 'Do', 'select', 'set', { options: ['set', 'add', 'query'] }), f('value', 'Value', 'text', 'day'), COND], run: (v, g, h, d) => `time ${d.action} ${d.value}` },
  weather: { title: 'Weather', group: 'command', ...io([]), fields: [f('type', 'Weather', 'select', 'clear', { options: ['clear', 'rain', 'thunder'] }), f('duration', 'Seconds', 'number', 0, { min: 0, hint: '0 lets the game decide' }), COND], run: (v, g, h, d) => `weather ${d.type}${d.duration > 0 ? ` ${d.duration}${v.since('1.19.4') ? 's' : ''}` : ''}` },
  score: { title: 'Score', group: 'command', since: '1.5.1', ...io([['Target', SEL], ['Value', NUM]]), fields: [f('action', 'Do', 'select', 'add', { options: [['create', 'Create the objective'], ['set', 'Set'], ['add', 'Add'], ['remove', 'Take away']] }), f('target', 'Whose', 'target', '@a'), f('objective', 'Objective', 'text', 'points'), f('value', 'Amount', 'number', 1), COND], run: (v, g, h, d) => (d.action === 'create' ? `scoreboard objectives add ${d.objective} dummy` : `scoreboard players ${d.action} ${g('Target', 'target')} ${d.objective} ${g('Value', 'value')}`) },
  tag: { title: 'Tag', group: 'command', since: '1.9', ...io([['Target', SEL]]), fields: [f('action', 'Do', 'select', 'add', { options: [['add', 'Add'], ['remove', 'Remove']] }), TARGET('@e[limit=1]'), f('tag', 'Tag', 'text', 'my_tag'), COND], run: (v, g, h, d) => (v.brigadier ? `tag ${g('Target', 'target')} ${d.action} ${d.tag}` : `scoreboard players tag ${g('Target', 'target')} ${d.action} ${d.tag}`) },
  playsound: { title: 'Sound', group: 'command', since: '1.6.1', ...io([['Target', SEL], ['Position', POS]]), fields: [f('sound', 'Sound', 'registry', 'entity.experience_orb.pickup', { reg: 'sound_event' }), TARGET(), f('position', 'Where', 'text', '~ ~ ~'), f('volume', 'Volume', 'number', 1, { min: 0, step: 0.1 }), f('pitch', 'Pitch', 'number', 1, { min: 0, max: 2, step: 0.1 }), COND], run: (v, g, h, d) => `playsound ${d.sound} ${v.since('1.9') ? 'master ' : ''}${g('Target', 'target')} ${g('Position', 'position')} ${d.volume} ${d.pitch}` },
  particle: { title: 'Particle', group: 'command', since: '1.8', ...io([['Position', POS]]), fields: [f('particle', 'Particle', 'registry', 'flame', { reg: 'particle_type' }), f('position', 'Where', 'text', '~ ~1 ~'), f('spread', 'Spread', 'text', '0.3 0.3 0.3'), f('speed', 'Speed', 'number', 0, { min: 0, step: 0.1 }), f('count', 'Count', 'number', 10, { min: 0 }), COND], run: (v, g, h, d) => `particle ${d.particle} ${g('Position', 'position')} ${d.spread} ${d.speed} ${d.count}` },
  attribute: { title: 'Attribute', group: 'command', since: '1.16', ...io([['Target', SEL]]), fields: [TARGET('@p'), f('attribute', 'Attribute', 'registry', 'max_health', { reg: 'attribute' }), f('action', 'Do', 'select', 'base_set', { options: [['get', 'Read'], ['base_get', 'Read the base'], ['base_set', 'Set the base'], ['modifier_add', 'Add a modifier'], ['modifier_remove', 'Remove a modifier'], ['modifier_value_get', 'Read a modifier']] }), f('value', 'Value', 'number', 20, { step: 0.1 }), f('operation', 'Modifier type', 'select', 'add_value', { options: [['add_value', 'Add'], ['add_multiplied_base', 'Multiply the base'], ['add_multiplied_total', 'Multiply the total']] }), f('id', 'Modifier id', 'text', 'my_modifier'), COND],
    run: (v, g, h, d) => { const a = `attribute ${g('Target', 'target')} ${h.attribute(d.attribute)}`; switch (d.action) { case 'get': return `${a} get`; case 'base_get': return `${a} base get`; case 'base_set': return `${a} base set ${d.value}`; case 'modifier_remove': return `${a} modifier remove ${d.id}`; case 'modifier_value_get': return `${a} modifier value get ${d.id}`; default: return `${a} modifier add ${d.id} ${d.value} ${d.operation}`; } } },
  damage: { title: 'Damage', group: 'command', since: '1.19.4', ...io([['Target', SEL]]), fields: [TARGET('@p'), f('amount', 'Amount', 'number', 1, { min: 0, step: 0.5 }), f('damageType', 'Type', 'registry', 'generic', { reg: 'damage_type' }), f('attacker', 'By', 'text', '', { hint: '@e[type=zombie,limit=1]' }), COND], run: (v, g, h, d) => `damage ${g('Target', 'target')} ${d.amount} ${d.damageType}${d.attacker ? ` by ${d.attacker}` : ''}` },
  ride: { title: 'Ride', group: 'command', since: '1.19.4', ...io([['Target', SEL], ['Vehicle', SEL]]), fields: [TARGET('@p'), f('action', 'Do', 'select', 'mount', { options: [['mount', 'Get on'], ['dismount', 'Get off']] }), f('vehicle', 'What', 'text', '@e[type=pig,limit=1,sort=nearest]'), COND], run: (v, g, h, d) => `ride ${g('Target', 'target')} ${d.action}${d.action === 'mount' ? ` ${g('Vehicle', 'vehicle')}` : ''}` },
  tick: { title: 'Tick speed', group: 'command', since: '1.20.3', ...io([]), fields: [f('action', 'Do', 'select', 'freeze', { options: ['freeze', 'unfreeze', 'rate', 'sprint', 'step'] }), f('value', 'Value', 'text', '20'), COND], run: (v, g, h, d) => `tick ${d.action}${/rate|sprint|step/.test(d.action) && d.value ? ` ${d.value}` : ''}` },

  // --- values
  selector: { title: 'Selector', group: 'data', about: 'Picks players or entities.', in: [], out: [['Selector', SEL]],
    fields: [f('base', 'Pick', 'select', '@a', { options: [['@a', 'All players'], ['@p', 'Nearest player'], ['@r', 'Random player'], ['@e', 'Entities'], ['@s', 'Whoever runs it'], ['@n', 'Nearest entity']] }), f('type', 'Type', 'registry', '', { reg: 'entity_type' }), f('tag', 'Tag', 'text', '', { since: '1.9' }), f('name', 'Name', 'text', ''), f('gamemode', 'Game mode', 'select', '', { options: ['', 'survival', 'creative', 'adventure', 'spectator'] }), f('limit', 'At most', 'number', 0, { min: 0 }), f('sort', 'Order', 'select', '', { options: ['', 'nearest', 'furthest', 'random', 'arbitrary'] }), f('distance', 'Distance', 'text', '', { hint: '..5 or 2..10' }), f('scores', 'Scores', 'text', '', { hint: 'points=1..' }), f('extra', 'Anything else', 'text', '')] },
  position: { title: 'Position', group: 'data', in: [], out: [['Position', POS]], fields: [f('type', 'Counts from', 'select', 'Relative (~)', { options: [['Relative (~)', 'The block or player (~)'], ['Local (^)', 'Where they look (^)'], ['Absolute', 'The world origin']] }), f('x', 'X', 'text', '0'), f('y', 'Y', 'text', '0'), f('z', 'Z', 'text', '0')] },
  text: { title: 'Text', group: 'data', about: 'Styled text for messages, titles, names and signs.', in: [], out: [['String', TEXT]], fields: [f('value', 'Text', 'text', ''), f('color', 'Colour', 'select', '', { options: ['', 'white', 'gray', 'dark_gray', 'black', 'red', 'dark_red', 'gold', 'yellow', 'green', 'dark_green', 'aqua', 'dark_aqua', 'blue', 'dark_blue', 'light_purple', 'dark_purple'] }), f('bold', 'Bold', 'bool', false), f('italic', 'Italic', 'bool', false), f('click', 'Click runs', 'text', '', { hint: '/say hi' })] },
  number: { title: 'Number', group: 'data', in: [], out: [['Number', NUM]], fields: [f('value', 'Value', 'number', 0, { step: 'any' })] },
  item_stack: { title: 'Item', group: 'data', about: 'An item with a name, enchantments and more, written the way the version wants it.', in: [['Components', PART]], out: [['Item', ITEM]], fields: [f('item', 'Item', 'registry', 'minecraft:diamond_sword', { reg: 'item' }), f('count', 'Count', 'number', 1, { min: 1 }), f('name', 'Name', 'text', ''), f('color', 'Name colour', 'select', '', { options: ['', 'white', 'gray', 'red', 'gold', 'yellow', 'green', 'aqua', 'blue', 'light_purple'] }), f('lore', 'Lore', 'text', '', { hint: 'Lines split by |' }), f('enchantments', 'Enchantments', 'text', '', { hint: 'sharpness 5, looting 3' }), f('unbreakable', 'Unbreakable', 'bool', false)] },
  data_component: { title: 'Item component', group: 'data', about: 'Any other component for an item. 1.20.5 and newer.', since: '1.20.5', in: [['Component', PART]], out: [['Component', PART]], fields: [f('component_id', 'Component', 'registry', 'minecraft:max_stack_size', { reg: 'data_component_type' }), f('value', 'Value', 'area', '99')] },
  nbt: { title: 'NBT', group: 'data', in: [], out: [['NBT', NBT]], fields: [f('data', 'NBT', 'area', '{NoAI:1b}')] },
  variable_get: { title: 'Get variable', group: 'data', in: [], out: [['Value', TEXT]], fields: [f('name', 'Name', 'text', 'myVar')] },
};
const emptyNbt = (s) => (s && s !== '{}' ? s : '');
for (const [type, def] of Object.entries(NODES)) { def.type = type; def.about ??= ''; }
export const pinType = (type, dir, name) => NODES[type]?.[dir].find(([n]) => n === name)?.[1];
export const canLink = (a, b) => a === b || (b === TEXT && a !== EXEC && a !== ITEM && a !== PART) || (b === NUM && a === TEXT);
/** Which cards an event card switches on: directly, or by setting the score another card waits for.
 *  @returns {{from, to, asked: boolean}[]} */
export function calls(graph) {
  const events = graph.nodes.filter((n) => n.type === 'event'), named = new Map(events.map((n) => [n.data.title, n.id])), out = [], asks = new Map(), seen = new Set();
  const add = (from, to, asked) => { const k = `${from} ${to}`; if (from !== to && !seen.has(k)) { seen.add(k); out.push({ from, to, asked }); } };
  for (const n of events) for (const line of String(n.data.commands || '').split('\n')) for (const name of callsIn(line)) {
    if (!named.has(name)) continue; add(n.id, named.get(name), false);
    const m = line.match(/\bif score (\S+) (\S+) matches (-?\d+)(?=\s)/); if (m) asks.set(`${m[1]} ${m[2]} ${m[3]}`, named.get(name));
  }
  if (asks.size) for (const n of events) for (const m of String(n.data.commands || '').matchAll(/\bplayers set (\S+) (\S+) (-?\d+)(?=\n|$)/g)) { const to = asks.get(`${m[1]} ${m[2]} ${m[3]}`); if (to) add(n.id, to, true); }
  return out;
}
export const defaults = (type) => Object.fromEntries(NODES[type].fields.map((x) => [x.name, x.default]));

// ---------------------------------------------------------------------------------------------- compile
export const ENTITY_13 = { command_block_minecart: 'commandblock_minecart', end_crystal: 'ender_crystal', evoker_fangs: 'evocation_fangs', evoker: 'evocation_illager', eye_of_ender: 'eye_of_ender_signal', firework_rocket: 'fireworks_rocket', illusioner: 'illusion_illager', snow_golem: 'snowman', iron_golem: 'villager_golem', vindicator: 'vindication_illager', experience_bottle: 'xp_bottle', experience_orb: 'xp_orb', zombified_piglin: 'zombie_pigman' };
const bare = (s) => String(s ?? '').replace(/^minecraft:/, '');
const ENCH_ID = { protection: 0, fire_protection: 1, feather_falling: 2, blast_protection: 3, projectile_protection: 4, respiration: 5, aqua_affinity: 6, thorns: 7, depth_strider: 8, frost_walker: 9, binding_curse: 10, sharpness: 16, smite: 17, bane_of_arthropods: 18, knockback: 19, fire_aspect: 20, looting: 21, sweeping: 22, efficiency: 32, silk_touch: 33, unbreaking: 34, fortune: 35, power: 48, punch: 49, flame: 50, infinity: 51, luck_of_the_sea: 61, lure: 62, mending: 70, vanishing_curse: 71 };
const EFFECT_ID = ['', 'speed', 'slowness', 'haste', 'mining_fatigue', 'strength', 'instant_health', 'instant_damage', 'jump_boost', 'nausea', 'regeneration', 'resistance', 'fire_resistance', 'water_breathing', 'invisibility', 'blindness', 'night_vision', 'hunger', 'weakness', 'poison', 'wither', 'health_boost', 'absorption', 'saturation'];

/** Names and formats that differ between versions, for the node writers above. */
export function helpers(v, game, tables) {
  const camel = Object.fromEntries(Object.entries(tables?.entities || {}).map(([a, b]) => [b, a]));
  const h = {
    entity: (id) => { const b = bare(id); if (v.since('1.16')) return id; const old = v.since('1.13') ? (b === 'zombified_piglin' ? 'zombie_pigman' : b) : ENTITY_13[b] || b; return v.since('1.11') ? old : camel[old] || old; },
    effect: (id) => (v.since('1.8') ? id : EFFECT_ID.indexOf(bare(id)) > 0 ? EFFECT_ID.indexOf(bare(id)) : id),
    attribute: (id) => { const b = bare(id); if (v.since('1.21.2')) return id; return game.reg.list('attribute', v.index).find((x) => x.replace(/^[a-z]+\./, '') === b) || (/\./.test(b) ? b : `generic.${b}`); },
    rule: (id) => { if (v.since('1.21.11') || /[A-Z]/.test(id)) return id; const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`); const old = { advance_time: 'doDaylightCycle', advance_weather: 'doWeatherCycle', spawn_mobs: 'doMobSpawning', mob_drops: 'doMobLoot', block_drops: 'doTileDrops', entity_drops: 'doEntityDrops', natural_health_regeneration: 'naturalRegeneration', immediate_respawn: 'doImmediateRespawn', limited_crafting: 'doLimitedCrafting', show_advancement_messages: 'announceAdvancements', respawn_radius: 'spawnRadius' }; return old[bare(id)] || game.reg.list('game_rule', v.index).find((r) => snake(r) === bare(id)) || id; },
    /** A string, a text component someone typed, or the object a Text node makes → text in this version's format. */
    text: (t) => {
      if (t && typeof t === 'object') return stringify(h.component(t), v.text, v);
      const s = String(t ?? '');
      if (/^\s*[[{"]/.test(s)) return s;
      return v.text === 'snbt' ? stringify(s, 'snbt', v) : v.since('1.8') ? stringify({ text: s }, 'json', v) : stringify({ text: s }, 'json', v);
    },
    component: (t) => ({ text: t.text, color: t.color || undefined, bold: t.bold || undefined, italic: t.italic || undefined, ...(t.click ? (v.text === 'snbt' ? { click_event: { action: 'run_command', command: t.click } } : { clickEvent: { action: 'run_command', value: t.click } }) : {}) }),
    item: (it, n) => {
      const numeric = v.items === 'numeric' && Object.entries(tables?.numeric || {}).find(([, x]) => x === bare(it.id))?.[0];
      const id = numeric || it.id, name = it.name && (it.name.rich !== undefined ? it.name : { text: it.name, color: it.color, italic: v.since('1.13') ? false : undefined });
      const comp = (t) => (t.rich !== undefined ? t.rich : Object.fromEntries(Object.entries({ text: t.text, color: t.color || undefined, italic: t.italic }).filter(([, x]) => x !== undefined)));       // `rich` is a component from the screen editor
      const ench = it.enchantments || [], lore = it.lore || [];
      if (v.items === 'components') {
        const parts = [];
        const t = (c) => (v.text === 'snbt' ? stringify(comp(c), 'snbt', v) : stringify(JSON.stringify(comp(c)), 'snbt', v));
        if (name) parts.push(`custom_name=${t(name)}`);
        if (lore.length) parts.push(`lore=[${lore.map((l) => t(l.rich !== undefined ? l : { text: l })).join(',')}]`);
        if (ench.length) parts.push(`enchantments={${ench.map(([e, l]) => `${bare(e)}:${l}`).join(',')}}`);
        if (it.unbreakable) parts.push('unbreakable={}');
        parts.push(...(it.parts || []));
        return `${id}${parts.length ? `[${parts.join(',')}]` : ''} ${n}`;
      }
      const tag = {}, raw = (s) => ({ k: 'number', raw: s, v: parseInt(s, 10) });
      const plain = (t) => (v.brigadier ? JSON.stringify(comp(t)) : t.rich !== undefined ? t.plain : `${t.color ? CODES[t.color] || '' : ''}${t.text}`);
      if (name || lore.length) tag.display = { ...(name ? { Name: plain(name) } : {}), ...(lore.length ? { Lore: lore.map((l) => (v.since('1.14') ? JSON.stringify(l.rich !== undefined ? l.rich : { text: l }) : l.plain ?? l)) } : {}) };
      if (ench.length) tag[v.brigadier ? 'Enchantments' : 'ench'] = ench.map(([e, l]) => ({ id: v.brigadier ? `minecraft:${bare(e) === 'sweeping_edge' ? 'sweeping' : bare(e)}` : raw(`${ENCH_ID[bare(e) === 'sweeping_edge' ? 'sweeping' : bare(e)] ?? 0}s`), lvl: raw(`${l}s`) }));
      if (it.unbreakable) tag.Unbreakable = raw('1b');
      const nbt = Object.keys(tag).length ? stringify(tag, 'snbt', v) : '';
      return v.brigadier ? `${id}${nbt} ${n}` : `${id} ${n}${nbt && !numeric ? ` 0 ${nbt}` : ''}`;
    },
  };
  return h;
}
const CODES = { white: '§f', gray: '§7', red: '§c', gold: '§6', yellow: '§e', green: '§a', aqua: '§b', blue: '§9', light_purple: '§d' };

/**
 * @returns {{ script: string, issues: {node, message}[], lines: Map<number, nodeId> }}
 */
export function compile(graph, v, game, tables) {
  const nodes = new Map(graph.nodes.map((n) => [n.id, { ...n, data: { ...defaults(n.type), ...n.data } }]));
  const issues = [], out = [], lines = new Map(), used = new Set(), h = helpers(v, game, tables);
  let depth = 0, shift = 0;
  // `soft` problems are worth knowing, but the build still does what the cards say
  const say = (node, message, soft = false) => { if (!issues.some((i) => i.node === node.id && i.message === message)) issues.push({ node: node.id, message, soft }); };
  const push = (text, n) => { lines.set(out.length, n?.id); out.push(text); };
  const from = (id, pin) => graph.links.filter((l) => l.from === id && l.out === pin).map((l) => nodes.get(l.to)).filter(Boolean);
  const into = (id, pin) => graph.links.find((l) => l.to === id && l.in === pin);
  const EVENT = { called: '# Event', tick: '# Controller', once: '# Setup', build: '# In chat' };
  const own = (n) => n.type === 'chat_command' || n.type === 'command_block';
  const blocks = new Map([...nodes.values()].filter((n) => n.type === 'command_block').map((n) => [n.id, n.data]));
  const lookUp = (n, name, vars) => {
    if (!(name in vars)) { say(n, `Nothing has set a variable called ${name} before this`); return null; }
    if (typeof vars[name] === 'symbol') { say(n, `${name} was set in only one branch, or differently in each. Variables are settled while the script is written; use a Score for things that change while the game runs`); return null; }
    return vars[name];
  };
  const fill = (s, vars, n) => (typeof s === 'string' ? s.replace(/\$\((\w+)\)/g, (m, k) => lookUp(n, k, vars) ?? m) : s);

  const dataOf = (n, vars) => Object.fromEntries(Object.entries(n.data).map(([k, x]) => [k, fill(x, vars, n)]));
  function value(n, pin, vars) {                        // what comes out of an output pin
    used.add(n.id);
    if (++depth > 60) { say(n, 'These values feed into each other in a circle'); depth--; return ''; }
    const d = dataOf(n, vars), link = (p) => { const l = into(n.id, p); return l && nodes.get(l.from) ? value(nodes.get(l.from), l.out, vars) : undefined; };
    let r;
    switch (n.type) {
      case 'selector': r = selectorText(n, d); break;
      case 'position': { const p = d.type.startsWith('Rel') ? '~' : d.type.startsWith('Loc') ? '^' : ''; if (p === '^' && !v.brigadier) say(n, '^ positions need 1.13 or newer'); r = [d.x, d.y, d.z].map((c) => { const s = String(c).trim().replace(/^[~^]/, ''); return p ? p + (Number(s) === 0 ? '' : s) : s || '0'; }).join(' '); break; }
      case 'text': r = d.color || d.bold || d.italic || d.click ? { text: d.value, color: d.color, bold: d.bold, italic: d.italic, click: d.click } : d.value; break;
      case 'number': r = String(d.value); break;
      case 'nbt': r = d.data; break;
      case 'variable_get': r = lookUp(n, d.name, vars) ?? ''; break;
      case 'data_component': r = [...(link('Component') || []), `${bare(d.component_id)}=${d.value}`]; if (v.items !== 'components') say(n, 'Item components need 1.20.5 or newer'); break;
      case 'item_stack': r = { id: d.item, count: d.count, name: d.name, color: d.color, lore: d.lore ? d.lore.split('|').map((s) => s.trim()) : [], enchantments: String(d.enchantments || '').split(',').map((s) => s.trim().split(/[\s:=]+/)).filter(([e]) => e).map(([e, l]) => [e, parseInt(l, 10) || 1]), unbreakable: d.unbreakable, parts: link('Components') }; break;
      default: r = pin === 'Command' || pin === 'Output' ? command(n, vars) : '';
    }
    depth--;
    return r;
  }
  function selectorText(n, d) {
    const a = [], base = d.base;
    if (base === '@s' && !v.selfSelector) say(n, '@s needs 1.12 or newer');
    if (base === '@n' && !v.nearestSelector) say(n, '@n needs 1.21 or newer');
    if (base === '@e' && !v.since('1.8')) say(n, '@e needs 1.8 or newer');
    if (d.type) { const not = d.type.startsWith('!') ? '!' : ''; a.push(`type=${not}${h.entity(d.type.replace('!', ''))}`); }
    if (d.tag) a.push(`tag=${d.tag}`);
    if (d.name) a.push(`name=${v.brigadier && !/^[\w\-.+!]+$/.test(d.name) ? JSON.stringify(d.name) : d.name}`);
    const dots = String(d.distance || '').includes('..'), [lo, hi] = dots ? d.distance.split('..') : [d.distance, d.distance];
    if (v.brigadier) {
      if (d.gamemode) a.push(`gamemode=${d.gamemode}`);
      if (d.distance) a.push(`distance=${d.distance}`);
      if (d.scores) a.push(`scores={${d.scores}}`);
      if (d.limit > 0) a.push(`limit=${d.limit}`);
      if (d.sort) a.push(`sort=${d.sort}`);
    } else {
      if (d.gamemode) a.push(`m=${['survival', 'creative', 'adventure', 'spectator'].indexOf(d.gamemode)}`);
      if (lo) a.push(`rm=${Math.floor(lo)}`);
      if (hi) a.push(`r=${Math.ceil(hi)}`);
      for (const s of String(d.scores || '').split(',').filter(Boolean)) { const [k, r] = s.split('='), [x, y] = r.includes('..') ? r.split('..') : [r, r]; if (x) a.push(`score_${k.trim()}_min=${x}`); if (y) a.push(`score_${k.trim()}=${y}`); }
      if (d.limit > 0) a.push(`c=${d.sort === 'furthest' ? -d.limit : d.limit}`);
    }
    if (d.extra) a.push(d.extra);
    return a.length ? `${base}[${a.join(',')}]` : base;
  }
  /** Selectors typed into a field use today's options; older versions get their own spelling. */
  function target(n, text) {
    const m = !v.since('1.16') && String(text ?? '').match(/^(@[a-z])\[(.*)\]$/s);
    if (!m) return text;
    const d = { base: m[1], extra: '' }, rest = [];
    let depth = 0, from = 0;
    const parts = [];
    for (let i = 0; i <= m[2].length; i++) { const c = m[2][i]; if (c === '{' || c === '[') depth++; else if (c === '}' || c === ']') depth--; if ((c === ',' && !depth) || c === undefined) { parts.push(m[2].slice(from, i)); from = i + 1; } }
    for (const p of parts) {
      const [k, x] = [p.slice(0, p.indexOf('=')).trim(), p.slice(p.indexOf('=') + 1).trim()];
      if (['type', 'tag', 'name', 'gamemode', 'distance', 'sort'].includes(k) && !(k in d)) d[k] = x; else if (k === 'limit') d.limit = Number(x); else if (k === 'scores') d.scores = x.slice(1, -1); else rest.push(p);
    }
    return selectorText(n, { ...d, extra: rest.join(',') });
  }
  function command(n, vars) {                           // the command a node stands for
    const def = NODES[n.type], d = dataOf(n, vars);
    if (def.since && !v.since(def.since)) say(n, `${def.title} needs ${def.since} or newer`);
    const link = (pin) => { const l = into(n.id, pin); return l && nodes.get(l.from) ? value(nodes.get(l.from), l.out, vars) : undefined; };
    if (n.type === 'custom') return d.command;
    if (n.type === 'command_block' || n.type === 'chat_command') { const c = link('Command'); return c === undefined ? d.command : typeof c === 'object' ? h.text(c) : c; }
    if (n.type === 'execute') {                         // its text, for use on another card
      const one = link('Run'); if (!one) { say(n, 'Connect a command to Run, so there is something to pass on'); return ''; }
      const w = writePlan([{ k: 'as', node: n, as: link('As') ?? target(n, d.as), at: link('At') ?? target(n, d.at), positioned: d.positioned, rotated: v.brigadier ? d.rotated : '', body: [{ k: 'cmd', node: n, text: String(one) }] }], v, { kind: 'blocks', say });
      return w.lines[0]?.text || '';
    }
    if (!def.run) return '';
    for (const x of def.fields) if (x.since && !v.since(x.since) && d[x.name] && d[x.name] !== x.default) say(n, `${x.label} needs ${x.since} or newer`);
    return def.run(v, (pin, fb) => { const got = link(pin); return got !== undefined && got !== '' ? got : fb ? (/target|vehicle/.test(fb) ? target(n, d[fb]) : d[fb]) : undefined; }, h, d);
  }

  // ---------------------------------------------------------------- the plan: what happens, in which order
  const OPEN = Symbol('depends on which way it went');
  const run = new Set();                                // cards that some line of cards leads to
  const mainPin = (n) => ({ if_condition: 'After', loop: 'Completed', sequence: null })[n.type] ?? (n.type === 'sequence' ? null : 'Exec');
  let steps = 0;

  /** The cards that follow a card no matter what, up to the end of the line. */
  function straight(n) {
    const out = [], seen = new Set();
    while (n && !seen.has(n.id)) { seen.add(n.id); out.push(n); const pin = mainPin(n), to = pin ? from(n.id, pin) : []; n = to.length === 1 ? to[0] : !to.length && n.type === 'if_condition' ? meet(n) : null; }
    return out;
  }
  /** Where both branches of an If run into the same card. It comes after the choice then, instead of being written twice. */
  const meets = new Map();
  function meet(n) {
    if (meets.has(n.id)) return meets.get(n.id);
    meets.set(n.id, null);                              // stops circles
    const y = from(n.id, 'True'), z = from(n.id, 'False');
    let hit = null;
    if (y.length === 1 && z.length === 1) { const other = new Set(straight(z[0])); hit = straight(y[0]).find((c) => other.has(c)) || null; }
    meets.set(n.id, hit);
    return hit;
  }

  /** The If card's fields as the text /execute if wants. */
  function question(n, kind, d) {
    if (kind === 'entity') return d.entity;
    if (kind === 'block') return `${d.position} ${d.block}`;
    if (kind !== 'score') return '';
    const x = String(d.amount).trim(), numbers = x.match(/-?\d+/g) || [];
    if ('<>='.includes(d.compare)) { const [holder, objective = d.objective] = x.split(/\s+/); if (/^-?\d*$/.test(x)) say(n, 'Fill in whose score to compare with, for example #best points'); return `${d.who} ${d.objective} ${d.compare} ${holder} ${objective}`; }
    if (d.compare === 'between') { if (numbers.length < 2) say(n, 'Between needs two numbers, such as 1 to 9'); const [a, b] = numbers.map(Number).sort((p, q) => p - q); return `${d.who} ${d.objective} matches ${a}..${b}`; }
    if (!/^-?\d+$/.test(x)) say(n, 'Scores are whole numbers');
    return `${d.who} ${d.objective} matches ${{ min: `${x}..`, max: `..${x}` }[d.compare] ?? x}`;
  }

  /** A variable means one thing after a branch only if both ways agree on it. */
  function settle(a, b) { const out = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = k in a && k in b && a[k] === b[k] ? a[k] : OPEN; return out; }

  /** Follow a line of cards. @returns {[plan, vars]} */
  function follow(n, vars, trail, stop) {
    const plan = [];
    while (n && n !== stop) {
      if (++steps > 6000) { say(n, 'This graph never ends, or is far too big'); return [plan, vars]; }
      if (trail.has(n.id)) { say(n, 'This line runs in a circle. Use Every tick or Repeat instead'); return [plan, vars]; }
      trail = new Set(trail).add(n.id); run.add(n.id);
      const d = dataOf(n, vars), id = n.id;
      const input = (pin) => { const l = into(id, pin); return l && nodes.get(l.from) ? value(nodes.get(l.from), l.out, vars) : undefined; };
      const each = (pin) => { for (const t of from(id, pin)) { const [p, x] = follow(t, vars, trail); plan.push(...p); vars = x; } };
      let rest = null;                                  // where the branches meet again
      switch (n.type) {
        case 'sequence': for (const [pin] of NODES.sequence.out) each(pin); return [plan, vars];
        case 'loop': {
          const asked = input('Count') ?? d.iterations, times = Number.parseInt(asked, 10);
          if (!(times >= 0)) say(n, `"${asked}" is not a number of times`);
          if (times > 200) say(n, 'Repeat goes up to 200 times');
          if (times === 0) say(n, 'This repeats 0 times, so the cards in it never run', true);
          const name = d.variable || 'i', outer = vars[name], had = name in vars;
          for (let i = 1; i <= Math.min(200, times || 0); i++) { vars = { ...vars, [name]: String(i) }; each('Loop Body'); }
          vars = { ...vars }; if (had) vars[name] = outer; else delete vars[name];
          break;
        }
        case 'if_condition': {
          const [word, kind] = d.conditionType.split(' '), what = String(input('Condition') || d.condition || question(n, kind, d)).trim();
          if (!what) say(n, 'Say what to check for');
          const [y, z] = [from(id, 'True'), from(id, 'False')];
          rest = meet(n);
          const side = (list) => { let x = vars; const p = []; for (const t of list) { const [q, w] = follow(t, x, trail, rest); p.push(...q); x = w; } return [p, x]; };
          const [yes, vy] = side(y), [no, vn] = side(z);
          plan.push({ k: 'if', node: n, word, kind, what: kind === 'entity' || kind === 'score' ? what.replace(/^@[a-z]\[[^\]]*\]|^@[a-z]/, (m) => target(n, m)) : what, yes, no });
          vars = settle(vy, vn);
          if (rest && !from(id, 'After').length) { n = rest; continue; }
          if (rest) { const [p, x] = follow(rest, vars, trail); plan.push(...p); vars = x; }
          break;
        }
        case 'execute': {
          if (!v.since('1.8')) say(n, 'Execute needs 1.8 or newer');
          const who = { as: input('As') ?? target(n, d.as), at: input('At') ?? target(n, d.at), positioned: d.positioned, rotated: v.brigadier ? d.rotated : '' };
          const body = [], single = input('Run'); let after = vars;
          if (single) body.push({ k: 'cmd', node: n, text: typeof single === 'object' ? h.text(single) : single });
          for (const t of from(id, 'Do')) { const [p, x] = follow(t, after, trail); body.push(...p); after = x; }
          if (!body.length) say(n, 'Connect a command to Do');
          plan.push({ k: 'as', node: n, ...who, body }); vars = settle(vars, after); break;
        }
        case 'variable_set': { const got = input('Value') ?? d.value; vars = { ...vars, [d.name]: typeof got === 'object' && got ? h.text(got) : String(got) }; break; }
        case 'note': plan.push({ k: 'note', node: n, text: String(d.text).replace(/\s*\n\s*/g, ' ') }); break;
        case 'screen': {
          const deep = (x) => (typeof x === 'string' ? fill(x, vars, n) : Array.isArray(x) ? x.map(deep) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, deep(y)])) : x), kind = KINDS[d.kind] ? d.kind : 'title';
          const made = commandsFor(kind, { ...KINDS[kind].make(), ...deep(d.el || {}) }, v, game, tables); if (made.missing) say(n, made.missing); for (const t of made.notes) say(n, t, true);
          for (const text of made.commands) plan.push({ k: 'cmd', node: n, text }); break;
        }
        case 'chat_command': case 'command_block': {
          const text = command(n, vars);
          if (n.type === 'chat_command' && kindNow !== 'chat') say(n, 'In chat runs once while building, so it cannot be part of this line. Use Any command');
          if (text) plan.push({ k: 'cmd', node: n, text, ...(n.type === 'command_block' ? { conditional: d.conditional, block: d } : {}) });
          break;
        }
        default: { const text = String(command(n, vars) || '').replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, ''); if (text) plan.push({ k: 'cmd', node: n, text, conditional: d.conditional }); else say(n, 'This card has no command yet'); }
      }
      const pin = mainPin(n), after = pin ? from(id, pin) : [];
      if (after.length > 1) { each(pin); return [plan, vars]; }
      n = after[0];
    }
    return [plan, vars];
  }

  // ---------------------------------------------------------------- the script
  const starts = [...nodes.values()].filter((n) => NODES[n.type].group === 'event' && !graph.links.some((l) => l.to === n.id && l.in === 'Exec' && nodes.has(l.from))).sort((a, b) => a.y - b.y || a.x - b.x);
  const needs = new Set(), sections = [];
  let kindNow = '';
  for (const n of starts) {
    if (n.type === 'event') { run.add(n.id); if (!/\S/.test(n.data.commands || '')) say(n, 'This event has no commands yet'); sections.push({ n, d: n.data, kind: 'event', plan: [] }); continue; }
    kindNow = { chat_command: 'chat', command_block: 'block' }[n.type] || n.type;
    const single = own(n), d = dataOf(n, {}), plan = [];
    run.add(n.id);
    let vars = {};
    if (single) plan.push(...follow(n, vars, new Set())[0]); else for (const t of from(n.id, 'Exec')) { const [p, x] = follow(t, vars, new Set([n.id])); plan.push(...p); vars = x; }
    if (!plan.length && !single) say(n, 'Connect a command to this');
    sections.push({ n, d, kind: kindNow, plan });
  }
  for (const { n, d, kind, plan } of sections) {
    if (kind === 'event') {                             // commands as they were written, for the version they were written for
      if (!/\S/.test(d.commands || '')) continue;
      const home = d.home && game.timeline.has(d.home) ? game.timeline.get(d.home) : null, to = home && home.index !== v.index ? rewriter(game, tables, home, v) : (x) => x;
      if (n.data.above !== null) for (const t of String(n.data.above ?? '').split('\n')) push(besides(t), t.trim() ? n : undefined);
      push(n.data.heading && readHeading(n.data.heading)?.title === d.title && d.when === 'called' ? n.data.heading : `${EVENT[d.when] || EVENT.called}${d.title ? ` ${d.title}` : ''}`, n);
      if (d.note) push(`# ${headingLike(d.note) ? ': ' : ''}${d.note}`, n);
      for (const t of String(d.commands).split('\n')) { const m = t.match(/^\s*((?:\[[^\]]*\])*)\s*([a-z/].*)$/); push(m ? `${m[1]}${m[1] ? ' ' : ''}${to(m[2])}` : t, n); }
      continue;
    }
    const w = writePlan(plan.map((s) => (s.block ? { ...s, mods: '' } : s)), v, { kind: kind === 'chat' ? 'chat' : 'blocks', say: (node, m, soft) => say(node, m, soft) });
    w.needs.forEach((x) => needs.add(x));
    if (!w.lines.some((l) => !l.note)) continue;
    const lines_ = w.lines, { above, under, heading } = n.data, title = kind !== 'block' && kind !== 'chat' ? d.title : '';
    // null means no line at all above the heading; nothing said means one empty line
    if (above !== null) for (const t of String(above ?? '').split('\n')) push(/^\s*([#[]|$)/.test(t) ? t.trimEnd() : `# ${t}`, t.trim() ? n : undefined);
    const wrote = heading && readHeading(heading), bare = heading === '' && kind === 'chat' && !out.some(Boolean);
    if (!bare) push(wrote && wrote.kind === (kind === 'block' ? 'controller' : kind) && (kind === 'chat' || wrote.title === title) ? heading : `${{ chat: '# In chat', block: '# Command block', setup: '# Setup', controller: '# Controller', manual: '# Manual' }[kind]}${title ? ` ${title}` : ''}`, n);
    if (d.sign && kind !== 'chat') push(`[sign] ${d.sign}`, n);
    let first = true;
    const over = new Set();
    for (const l of lines_) {
      const more = own(n) && l.node === n ? under : l.node === n ? '' : l.node.data.above;
      if (typeof more === 'string' && !over.has(l.node)) { over.add(l.node); if (more || l.node.data.gap) for (const t of more.split('\n')) push(besides(t), t.trim() ? l.node : undefined); }
      if (l.note) { push(`# ${headingLike(l.text) ? `: ${l.text}` : l.text}`, l.node); continue; }
      let mods = l.mods;
      const b = l.node.type === 'command_block' && blocks.get(l.node.id);
      if (b) {                                          // this card says exactly what its block is
        const type = !first && kind === 'block' && l.node !== n ? 'Chain' : b.blockType, mode = `${type[0]}${mods === '[CCA]' ? 'C' : 'U'}${b.needsRedstone ? 'N' : 'A'}`;
        mods = !first && mode === 'CUA' ? '' : `[${mode}]`;
      }
      const said = l.node.data.mods;
      if (said && l === lines_.findLast((x) => x.node === l.node)) {   // settings someone wrote; only the tick box can change one
        const c = kind === 'chat' ? /\[\s*[rci]c[an]\s*\]/i.test(said) : l.mods === '[CCA]' || (first && l.node.data.conditional);
        mods = said.replace(/\[(\s*[rci])([uc])([an]\s*)\]/gi, (m, a, b, z) => (/c/i.test(b) === c ? m : `[${a}${c ? 'C' : 'U'}${z}]`));
        if (c && !/\[\s*[rci]c[an]\s*\]/i.test(mods)) mods = `[CCA]${mods}`;
      }
      const trigger = first && d.trigger && !own(n) ? `[${d.trigger}]` : '';
      push(`${mods}${trigger}${mods || trigger ? ' ' : ''}${l.text.replace(/\s*\n\s*/g, ' ')}`, l.node); first = false;
    }
  }
  while (out[0] === '') { out.shift(); shift++; }
  const script = [];
  if (needs.size) script.push('# In chat', ...[...needs].sort().map((x) => `scoreboard objectives add ${x} dummy`), '');
  const at = new Map(); lines.forEach((id, i) => at.set(i - shift + script.length, id));

  const led = new Set(run);                             // cards a line leads to, even one that repeats 0 times
  for (const id of led) for (const l of graph.links) if (l.from === id) led.add(l.to);
  for (const n of nodes.values()) {
    if (run.has(n.id) || used.has(n.id)) continue;
    const linked = graph.links.some((l) => (l.from === n.id && nodes.has(l.to)) || (l.to === n.id && nodes.has(l.from)));
    if (NODES[n.type].group === 'data' || (n.type === 'note' && !linked)) continue;   // a note may stand anywhere
    if (!led.has(n.id)) say(n, linked ? 'Nothing leads to this card, so it never runs' : 'Not connected, so it does nothing');
  }
  if (out.length && graph.tail) out.push(...graph.tail.split('\n'));
  return { script: out.length ? `${[...script, ...out].join('\n')}\n` : '', issues, lines: at };
}
/** A note must not be mistaken for a section heading. */
const besides = (t) => (!t.trim() ? '' : readHeading(t) ? `# : ${t.trim().replace(/^#\s*/, '')}` : /^\s*[#[]/.test(t) ? t.trimEnd() : `# ${t}`);
const headingLike = (t) => /^(in chat|setup|controller|command blocks?|manual|event)\b/i.test(t.trim());

// ---------------------------------------------------------------------------------------------- import
/** Lay a script out as nodes: one column of cards per section, commands left to right. Whatever has no card
 *  of its own (comments, more signs, unusual block settings) stays on the card it belongs to, so that
 *  compile() writes the very same script again. */
export function graphFromScript(text) {
  const doc = parseScript(text), nodes = [], links = [];
  let y = 60, id = 0, done = 0;                         // every line before `done` is on some card
  const add = (type, x, data) => { nodes.push({ id: ++id, type, x, y, data }); return id; };
  const upTo = (line) => { const l = doc.lines.slice(done, line).map((i) => i.raw.trimEnd()); done = line + 1; return l; };
  const over = (l, as = 'above') => (l.length ? { [as]: l.join('\n'), ...(l.length === 1 && !l[0] ? { gap: true } : {}) } : {});
  const BLOCK = { I: 'Impulse', R: 'Repeating', C: 'Chain' };
  // a block with settings of its own gets the card for it, unless that card could not say all of it
  const card = (item, x, l) => {
    const m = item.mods, chat = headOf.kind === 'chat', own = !chat && /^\[[RCI][UC][AN]\]$/.test(m) && m !== '[CUA]' && m !== '[CCA]' && item !== headOf.items[0];
    return own && !plainBlock ? add('command_block', x, { command: item.written, blockType: BLOCK[item.type], conditional: item.conditional, needsRedstone: !item.auto, ...over(l) })
      : add('custom', x, { command: item.written, conditional: chat ? false : item.conditional, ...(m && (m !== '[CCA]' || chat || item === headOf.items[0]) ? { mods: m } : {}), ...over(l) });
  };
  let headOf, plainBlock;
  for (const s of doc.all) {
    if (!s.items.length) continue;                      // its lines go above whatever comes next
    const lead = s.line < 0 ? [] : upTo(s.line), first = s.items[0], m = first.mods, x = 60;
    const heading = s.line < 0 ? '' : doc.lines[s.line].raw.trim(), said = { above: lead.length ? lead.join('\n') : nodes.length ? null : '' };
    let prev, items = s.items;
    headOf = s; plainBlock = false;
    if (s.kind === 'event') {                           // stays one card, however long it is
      const last = Math.max(s.items.at(-1).line, s.signs.at(-1)?.line ?? 0), own = doc.lines.slice(done, last + 1).map((i) => i.raw.trimEnd()); done = last + 1;
      add('event', x, { title: s.title, when: 'called', note: '', commands: own.join('\n'), ...said, heading }); y += 330; continue;
    }
    if (s.kind === 'chat') { prev = add('chat_command', x, { command: first.written, ...said, heading, ...over(upTo(first.line), 'under'), ...(m ? { mods: m } : {}) }); items = items.slice(1); }
    else if (/^#\s?command/i.test(heading) && !s.title && /^\[[RCI]U[AN]\]$/.test(m)) {
      prev = add('command_block', x, { command: first.written, blockType: BLOCK[first.type], conditional: false, needsRedstone: !first.auto, ...said, heading, ...over(upTo(first.line), 'under') });
      items = items.slice(1); plainBlock = true;
    } else {
      const sign = doc.lines[s.line + 1]?.raw.match(/^\[sign\] (\S.*)$/)?.[1]; if (sign) done++;
      const trigger = s.kind === 'manual' ? m.match(/^\[((?:[a-z_]+_)?(?:button|wool)|lever)\]$/)?.[1] : '';
      prev = add(s.kind, x, { title: s.title, sign: sign?.trimEnd() || '', ...said, heading, ...(s.kind === 'manual' ? { trigger: trigger || '' } : {}) });
      if (trigger) { first.mods = ''; }
    }
    const top = y; let col = 1;
    for (const item of items) {
      if (col > 5) { col = 1; y += 190; }
      const n = card(item, x + col * 290, upTo(item.line));
      links.push({ from: prev, out: 'Exec', to: n, in: 'Exec' }); prev = n; col++;
    }
    y = Math.max(y, top) + 210;
  }
  const tail = nodes.length ? doc.lines.slice(done).map((l) => l.raw.trimEnd()).join('\n').trimEnd() : '';
  return { version: 2, nodes, links, ...(tail ? { tail } : {}) };
}

/** Accept graphs saved by the first Blueprint editor as well as current ones. */
export function readGraph(json) {
  if (!json || !Array.isArray(json.nodes)) throw new Error('This file does not contain a graph.');
  const links = json.links ? [...json.links] : (json.connections || []).map((c) => ({ from: c.fromNodeId, out: c.fromPinName, to: c.toNodeId, in: c.toPinName }));
  const nodes = json.nodes.filter((n) => NODES[n.type]).map((n) => {
    const data = Object.fromEntries(Object.entries(n.data || {}).filter(([k]) => !k.startsWith('_input_')));
    if (!json.version || json.version < 2) {
      // the first editor saved a full text component here, and a filter that was always air
      if (n.type === 'fill' && data.replaceBlock === 'minecraft:air' && data.mode !== 'replace') data.replaceBlock = '';
      if (n.type === 'summon') data.position ??= '~ ~ ~';
      if (n.type === 'kill') data.target ??= '@e';
      if (['give'].includes(n.type)) data.target ??= '@p';
      if (n.type === 'position') for (const a of ['x', 'y', 'z']) data[a] = String(data[a] ?? '0').replace(/^[~^]/, '') || '0';
      if (n.type === 'execute') { data.as ??= ''; data.at ??= ''; }
      if (n.type === 'if_condition') { data.conditionType ??= 'if entity'; data.condition ??= '@s'; }
    }
    return { id: Number(n.id), type: n.type, x: Number(n.x) || 0, y: Number(n.y) || 0, data };
  });
  const ids = new Map(nodes.map((n) => [n.id, n]));
  // "unless" is the same question with Yes and No swapped, and the card only offers "if"
  for (const n of nodes) {
    if (n.type !== 'if_condition' || !/^unless /.test(n.data.conditionType || '')) continue;
    n.data.conditionType = n.data.conditionType.replace('unless', 'if');
    links.forEach((l, i) => { if (Number(l.from) === n.id && (l.out === 'True' || l.out === 'False')) links[i] = { ...l, out: l.out === 'True' ? 'False' : 'True' }; });
  }
  return { version: 2, ...(typeof json.tail === 'string' && json.tail ? { tail: json.tail } : {}), nodes, links: links.filter((l) => ids.has(l.from) && ids.has(l.to) && pinType(ids.get(l.from).type, 'out', l.out) && pinType(ids.get(l.to).type, 'in', l.in)) };
}

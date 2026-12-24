// What is on the Tools page, and the best of what others have made.
export const TOOLS = [
  { id: 'selector', name: 'Selector', about: 'Say who you mean and get @a[…] in the words of your version.' },
  { id: 'explain', name: 'Execute explained', about: 'Paste an execute command and read what each part does.' },
  { id: 'stats', name: 'Counters', about: 'Everything a scoreboard can count by itself.' },
  { id: 'gradient', name: 'Gradient text', about: 'Colours that flow through a text, for chat, titles and names.' },
  { id: 'numbers', name: 'Numbers', about: 'Ticks, circles, viewing angles, chunks and Nether positions.' },
  { id: 'nbt', name: 'NBT files', about: 'Open, change and save level.dat, player data and structures.' },
  { id: 'pack', name: 'Data pack starter', about: 'A working pack with the right folders for your version.' },
  { id: 'links', name: 'Elsewhere', about: 'Generators, editors and references by other people.' },
];
const W = 'https://minecraft.wiki/w/';
export const LINKS = [
  { name: 'Learn and ask', links: [
    ['r/MinecraftCommands wiki', 'https://minecraftcommands.github.io/wiki/', 'Answers to the questions everybody has sooner or later. Many lessons here lead to it.'],
    ['Minecraft Wiki', 'https://minecraft.wiki/', 'The reference for everything in the game.'],
  ] },
  { name: 'Commands', links: [
    ['MCStacker', 'https://mcstacker.net', 'Generators for nearly every command, with every option there is.'],
    ['Gamergeeks', 'https://www.gamergeeks.net', 'The same idea, easier on the eye when MCStacker is too much.'],
    ['Minecraft Tools', 'https://minecraft.tools', 'Mainly books and titles.'],
    ['Colorize Fun', 'https://colorize.fun/en/minecraft', 'Text gradients.'],
    ['List of commands', `${W}Commands`, 'Syntax and history of each one.'],
    ['List of statistics', `${W}Statistics`, 'What the game counts, and in which unit.'],
    ['List of attributes', `${W}Attribute#Attributes`, 'Health, speed, reach, size and so on.'],
  ] },
  { name: 'NBT', links: [
    ['webNBT', 'https://irath96.github.io/webNBT/', 'An NBT editor in the browser.'],
    ['NBT Workbench', 'https://rttv.ca/main', 'Another one, made for large files.'],
    ['Chunk format', `${W}Chunk_format`, 'What is inside region files.'],
    ['Player.dat format', `${W}Player.dat_format`, 'Inventory, position and the rest of a player.'],
    ['Structure file format', `${W}Structure_file`, 'What a structure block saves.'],
  ] },
  { name: 'Data packs', links: [
    ['misode’s generators', 'https://misode.github.io/', 'Forms for loot tables, predicates, advancements, recipes, dimensions, tags and more.'],
    ['Datapack Helper Plus', 'https://marketplace.visualstudio.com/items?itemName=SPGoding.datapack-language-server', 'Colours, suggestions and error checks in Visual Studio Code.'],
    ['Datapack Assembler', 'https://far.ddns.me', 'Turns a list of commands into a data pack.'],
    ['Functions', `${W}Function_(Java_Edition)`, 'Including macros and return values.'],
    ['Loot tables', `${W}Loot_table`, 'Pools, entries, functions and conditions.'],
    ['Predicates', `${W}Predicate`, 'All conditions one can ask for.'],
    ['Advancements', `${W}Advancement_definition`, 'All triggers and what they can check.'],
    ['Dimensions', `${W}Dimension_definition`, 'How to add your own.'],
    ['Order of a tick', 'https://gist.github.com/misode/77ee37217a69a3c74032679d8084d6c6#file-tick_order-md', 'When each trigger fires, by misode.'],
    ['Vanilla files', 'https://mcasset.cloud/', 'The data and resource pack of every version, to look things up.'],
  ] },
  { name: 'Resource packs', links: [
    ['Blockbench', 'https://www.blockbench.net', 'The editor for models and textures.'],
    ['misode’s generators', 'https://misode.github.io/', 'Block states, models, fonts and atlases.'],
    ['Model format', `${W}Model`, 'How block and item models are written.'],
    ['List of sounds', `${W}Sounds.json/Java_Edition_values`, 'Every sound with its files. You can listen to them in the Codex.'],
    ['Shader guide', 'https://docs.google.com/document/d/15TOAOVLgSNEoHGzpNlkez5cryH3hFF3awXL5Py81EMk/edit?usp=sharing', 'Core and post shaders from the ground up, by SirBenet.'],
    ['Font format', 'https://discordapp.com/channels/154777837382008833/154777837382008833/468913675017912320', 'By AmberW. On the Minecraft Commands Discord, so you have to be a member.'],
    ['Post shader format', 'https://discordapp.com/channels/154777837382008833/154777837382008833/490651571261014036', 'By Mrpingouin, on the same Discord.'],
    ['Shader program variables', 'https://discordapp.com/channels/154777837382008833/306175724942000128/491380153960628231', 'By Mrpingouin, on the same Discord.'],
  ] },
];

# Blueprint

Build command block contraptions for **every version of Minecraft: Java Edition that has command blocks**: 96 releases, from 1.4.2 (2012) to 26.4.1.

Write them as text or as a graph, watch them take shape in 3D, and take them into the game as a single command, a data pack, or a structure file.

![Blueprint](assets/screenshot.png)

![The Screen page](assets/screen.png)

## What it does

- **Version scale.** Every release is a mark on the ruler, coloured by whether your build works there. Drag along it and everything follows: checking, suggestions, the drawing and the exports.
- **Real checking.** Commands are checked against the command tree of the version you picked, and ids against its registries. You are told *when* something changed: "mace was added in 1.21".
- **Rewriting.** Paste a 1.8 script into 26.4.1 and press *Rewrite*. `/execute`, selectors, data values, enchantment numbers, item NBT, JSON text, game rules and more are brought up to date, and you see every change with its reason.
- **Graph.** The same build as connected cards. A card says what should happen and is written in each version's own syntax, so one graph works for 1.8 and for today.
- **Play.** Runs your build right on the page and shows what a player would see and hear: blocks, mobs, displays in the middle of a move, particles, chat, titles and bars. Walk around, press the buttons, switch between two players. Change the version and the game goes on where it was, now run by the commands of that version. Cards light up on the graph while they run.
- **Screen.** Type and colour titles, action bars, boss bars, scoreboards, chat messages, signs, items and books right on a picture of the game. One click puts them into the script or the graph, and they open again from there. The preview shows what the chosen version can really do.
- **Codex.** Look up any item, block, entity, effect, game rule, sound or command: which versions have it, its block states or default components, and how to write it. Blocks, items, mobs, biomes and structures turn in 3D, and clicking a block state changes both the model and the command. Every particle, game rule and attribute is explained and has a small animated scene. Change the value and watch what it does; the command changes with it. Every sound since 1.6.1 can be played, as it sounded in the version you picked. Search for a name or for what the subtitle says, such as *zombie groans*. The scenes have sound too, once you turn it on.
- **Learn.** 30 lessons, from the three command blocks to raycasts, macros and the order of a tick. Examples come in the words of the version you picked and open in the editor with one click.
- **Tools.** Put a selector together, have an `/execute` command explained part by part, find what a scoreboard can count, make gradient text, work out ticks, circles and chunks, start a data pack, and open and change NBT files (`level.dat`, player data, structures) without uploading them. Plus a list of the best generators and references elsewhere.
- **Sharing.** A link holds the whole build. There is no server and nothing is uploaded.

### How it gets built in each era

| Versions | Method | One command | Data pack | Files |
| --- | --- | --- | --- | --- |
| 1.9 and up | Chain and repeating command blocks | yes | 1.12 and up | `.nbt`, `.schem` or `.schematic` |
| 1.8 | Fill clock: a row of blocks under redstone that `/fill` keeps renewing | yes | | `.schematic` |
| 1.7.2 to 1.7.10 | Relay: a redstone block that hops from command to command | steps only | | `.schematic` |
| 1.4.2 to 1.6.4 | Command blocks you wire yourself | steps only | | `.schematic` |

## The script

```mcfunction
# In chat
scoreboard objectives add rnd dummy

# Manual Roll
[sign] | Press for a | random result
[polished_blackstone_button] execute store result score #roll rnd run random value 1..5
execute if score #roll rnd matches 5 run say Jackpot!
```

A heading starts a section. Everything below it belongs to that section.

| Heading | Runs |
| --- | --- |
| `# In chat` | once, without a command block. This is also what happens before the first heading |
| `# Setup` | once, as soon as it is placed |
| `# Controller` or `# Command block` | every tick |
| `# Manual` | when you power it |
| `# Event name` | when another section calls it (1.9 and up) |

You can write a name after the heading. Other lines that start with `#` are notes. Each blank line before a heading leaves one more block of space.

Modifiers go in front of a command:

- `[RUA]`, `[CCA]`, `[IUN]`… set the block: **R**epeating, **C**hain or **I**mpulse, then **C**onditional or **U**nconditional, then **A**lways active or **N**eeds redstone.
- `[button]`, `[lever]`, `[birch_button]`… put one on top of the block.
- `[sign] one | two` on the line above hangs a sign on the front. `[birch_sign]` and the other woods work too.
- `[red_wool]` on the first command makes a pad where a redstone block sets the chain off.

An event is a repeating block that waits, with a chain behind it. `{name}` in a command stands for the position of its first block, wherever the build is placed. So `data merge block {name} {auto:1b}` starts it, and `{auto:0b}` as its last command makes it run only once. On the graph an event is a card, and the lines between events follow these commands.

`@s` at the start of a command becomes `@p`, because a command block is nobody. Inside `/execute` it is left alone.

## Logic in the graph

These rules hold whatever the commands on the cards do to the world:

- **If** asks its question once and writes the answer down. Either Yes runs or No runs, never both, even if a command in Yes changes the answer. **After** follows in both cases. If both branches lead to the same card, that card runs once.
- **Execute as** picks its targets once. Every command in Do goes to the same ones, so a random mob stays the same mob.
- Inside Execute as, an If gets its own answer for each target.
- **Only if the command before it worked** looks at the command card right before it on the same line. Inside Execute as it looks at that same target (1.13 and up; before that, at whether it worked for anyone).
- **Repeat** and **Set variable** are settled while the script is written. A variable set in Yes does not exist in No. Use a score for anything that changes while the game runs.

A card that never runs, or that the chosen version cannot do properly, says so on the card. If works from 1.9, inside Execute as from 1.13. Execute as works from 1.8.

To keep these promises the script uses scoreboard objectives called `bp_if1`, `bp_ok1` and so on, and tags called `bp_as1` and `bp_at1`. The objectives are created for you, and the tags are removed again.

## How the game preview works

`core/sim` is a small world that runs command blocks tick by tick: which block runs when, selectors, scores, storage, entity data, displays, effects. It needs no page, so the tests play whole games in it. `ui/show.js` draws that world with WebGL and `ui/play.js` lets you walk in it.

It is not Minecraft. There is flat ground, two players and what your build makes. Mobs do not think, and there is no redstone beyond buttons, levers and redstone blocks. A command it cannot do is named below the picture instead of being skipped quietly. `playtest.mjs` plays 1,700 ticks of the Buckshot Roulette example in the real game and in the preview and compares the scores of every tick and the place of every block display.

When nobody looks at the preview it stops, and after 20 seconds it gives its graphics memory back. The game itself is kept, so it goes on when you return.

## Where the 3D previews come from

Everything is taken from Minecraft 26.4.1 itself, once, by the tools in `tools/previews/`:

- Blocks and items use the game's model files and textures.
- Mobs, chests, banners and the like have no model files. `Dump.java` starts the game's own renderers without a window and writes down the shapes they draw.
- Biomes and structures are real: a server grew the world and placed the structures, and a piece of it was cut out.
- Particles move as in the game. `DumpMotion.java` runs the command shown in the codex with the game's own particle code and writes down every picture it draws. Walking, sneaking and hitting are recorded the same way.

What happens in the animated scenes is written by hand in `core/book/`, after reading what the game does. Falls, jumps, armor and explosions use its numbers. Some things are shortened so that a scene fits into a few seconds: crops grow faster, and long distances are written next to a player instead of walked.

Older names lead to today's model, so `wool 14` in 1.12 shows red wool. Looks that changed over the years, such as the textures before 1.14, are not kept: every version shows today's.

## Where the sounds come from

The sound files are not part of this site. When you press play, your browser gets the file from Mojang's own server, `resources.download.minecraft.net`, where the launcher gets it too. Nothing is loaded from there before that. `data/sounds.json` only knows which sound plays which files in which version.

Most sounds were renamed in 1.9 and 1.13. Old and new names were matched by the files they share, so **Other names** in the codex and the version converter know that `mob.zombie.say` is `entity.zombie.ambient`.

Safari plays these files (Ogg Vorbis) only in newer versions.

## Run it yourself

There is nothing to install or build. You need [Node.js](https://nodejs.org) 20.11 or newer.

```sh
npm start        # http://localhost:3000
npm test
```

| Folder | What is in it |
| --- | --- |
| `core/` | The engine. No browser needed: versions, command checking, layout, exports, converting, graph |
| `core/book/` | What every particle, game rule and attribute does, and the scenes that show it |
| `ui/`, `styles/` | The page |
| `data/` | Command trees, registries, block states and components for all versions. Generated, about 180 kB compressed, plus 270 kB for the sounds when you open them |
| `tools/data/` | Makes `data/` from Mojang's reports |
| `tools/previews/` | Makes `data/3d/`, `assets/3d/` and the screen font from the game |
| `tools/ingame/` | Runs builds inside the real game |

### When a new Minecraft version comes out

```sh
npm run data
npm test
```

This downloads the reports for every release and rebuilds `data/`. The new version appears on the scale. If the game changed how it stores things, `core/versions.js` is the one place that lists such differences.

Some releases list blocks, items and mobs that they refuse unless a world was made with an experiment. `node tools/ingame/experiments.mjs --accept-eula <version>` asks a server which ones, and `tools/data/experiments.json` keeps the answer.

### Checking against the real game

```sh
node tools/ingame/gametest.mjs 26.4.1        # builds, buttons, structures, data packs, spawn eggs
node tools/ingame/verdicts.mjs 26.4.1        # does our checker agree with the game's?
node tools/ingame/servertest.mjs 1.7.2       # the same builds in an ordinary server
node tools/ingame/towers.mjs 1.12.2          # one-commands of many sizes on cluttered ground
node tools/ingame/logictest.mjs 1.20.4       # random graphs: does the game do what the cards say?
node tools/ingame/picktest.mjs 1.8.9         # does Execute as keep its targets?
node tools/ingame/screentest.mjs 1.16.5      # does the game take what the Screen page writes?
node tools/ingame/booktest.mjs 1.21.4        # does it take the commands for particles, rules and attributes?
node tools/ingame/learntest.mjs 26.4.1       # does it read every lesson and tool, and do the lessons work?
node tools/ingame/playtest.mjs 26.4.1        # does a whole match go the same way in the preview?
```

`gametest`, `verdicts` and `learntest` use the test server that ships with 1.21.5 and newer. The others run an ordinary server, and work for older versions too. From 1.7.10 on you have to agree to the [Minecraft EULA](https://aka.ms/MinecraftEULA) by adding `--accept-eula`. Each version needs the Java it was made for on your `PATH`, or in `JAVA`.

`playtest` works like `gametest` and needs no licence prompt either.

### Making the previews again

You need the client jar of the newest version with its libraries, Java 25, and a world from `worlds.mjs`.

```sh
node tools/previews/build.mjs <unpacked client jar> --specials special.json
java -cp "client.jar:libs/*" tools/previews/Dump.java dump.json special.json
node tools/previews/build.mjs <unpacked client jar> dump.json
node tools/previews/motion.mjs recipes recipes.json
java -cp "client.jar:libs/*" tools/previews/DumpMotion.java recipes.json motion.json <unpacked client jar>/assets/minecraft
node tools/previews/motion.mjs build <unpacked client jar> motion.json
node tools/previews/worlds.mjs --accept-eula biomes          # and again with: structures
node tools/previews/scenes.mjs biomes <unpacked client jar>  # and again with: structures
```

## Credits

The script format and the original Command Block Assembler are by **GalSergey**: [Patreon](https://www.patreon.com/GalSergey), [data packs](https://modrinth.com/user/GalSergey). Version data comes from Mojang's own reports, collected by [misode/mcmeta](https://github.com/misode/mcmeta), and from [PrismarineJS/minecraft-data](https://github.com/PrismarineJS/minecraft-data) for the oldest releases. Many lessons follow answers from the wiki of [r/MinecraftCommands](https://minecraftcommands.github.io/wiki/), written anew here, and the order of a tick was worked out by [misode](https://gist.github.com/misode/77ee37217a69a3c74032679d8084d6c6).

The Buckshot Roulette example is **buckshotmc** by [KenzoNight](https://github.com/KenzoNight), used with permission; `tools/buckshot.mjs` turns it into cards. Two commands are added: they bring the choices after adrenaline within reach of the seats. Its table and shotgun are animated from [Buckshot Roulette Table](https://block-display.com/bd/31623) by **xXgidroXx**, under [BDL BY-NC](https://block-display.com/bdl-licenses), so that example may not be used commercially. Buckshot Roulette itself is a game by Mike Klubnika.

Fonts: Departure Mono, Barlow and Commit Mono, under the Open Font License.

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.

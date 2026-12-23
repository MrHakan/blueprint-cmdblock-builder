# Blueprint

Build command block contraptions for **every version of Minecraft: Java Edition that has command blocks**: 96 releases, from 1.4.2 (2012) to 26.4.1.

Write them as text or as a graph, watch them take shape in 3D, and take them into the game as a single command, a data pack, or a structure file.

![Blueprint](assets/screenshot.png)

## What it does

- **Version scale.** Every release is a mark on the ruler, coloured by whether your build works there. Drag along it and everything follows: checking, suggestions, the drawing and the exports.
- **Real checking.** Commands are checked against the command tree of the version you picked, and ids against its registries. You are told *when* something changed: "mace was added in 1.20.5".
- **Rewriting.** Paste a 1.8 script into 26.4.1 and press *Rewrite*. `/execute`, selectors, data values, enchantment numbers, item NBT, JSON text, game rules and more are brought up to date, and you see every change with its reason.
- **Graph.** The same build as connected cards. A card says what should happen and is written in each version's own syntax, so one graph works for 1.8 and for today.
- **Codex.** Look up any item, block, entity, effect, game rule, sound or command: which versions have it, its block states or default components, and how to write it.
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

You can write a name after the heading. Other lines that start with `#` are notes. Each blank line before a heading leaves one more block of space.

Modifiers go in front of a command:

- `[RUA]`, `[CCA]`, `[IUN]`… set the block: **R**epeating, **C**hain or **I**mpulse, then **C**onditional or **U**nconditional, then **A**lways active or **N**eeds redstone.
- `[button]`, `[lever]`, `[birch_button]`… put one on top of the block.
- `[sign] one | two` on the line above hangs a sign on the front. `[birch_sign]` and the other woods work too.
- `[red_wool]` on the first command makes a pad where a redstone block sets the chain off.

`@s` at the start of a command becomes `@p`, because a command block is nobody. Inside `/execute` it is left alone.

## Run it yourself

There is nothing to install or build. You need [Node.js](https://nodejs.org) 20.11 or newer.

```sh
npm start        # http://localhost:3000
npm test
```

| Folder | What is in it |
| --- | --- |
| `core/` | The engine. No browser needed: versions, command checking, layout, exports, converting, graph |
| `ui/`, `styles/` | The page |
| `data/` | Command trees, registries, block states and components for all versions. Generated, about 170 kB compressed |
| `tools/data/` | Makes `data/` from Mojang's reports |
| `tools/ingame/` | Runs builds inside the real game |

### When a new Minecraft version comes out

```sh
npm run data
npm test
```

This downloads the reports for every release and rebuilds `data/`. The new version appears on the scale. If the game changed how it stores things, `core/versions.js` is the one place that lists such differences.

### Checking against the real game

```sh
node tools/ingame/gametest.mjs 26.4.1        # builds, buttons, structures, data packs, spawn eggs
node tools/ingame/verdicts.mjs 26.4.1        # does our checker agree with the game's?
node tools/ingame/servertest.mjs 1.7.2       # the same builds in an ordinary server
```

`gametest` and `verdicts` use the test server that ships with 1.21.5 and newer. `servertest` covers older versions; from 1.7.10 on you have to agree to the [Minecraft EULA](https://aka.ms/MinecraftEULA) by adding `--accept-eula`. Each version needs the Java it was made for on your `PATH`, or in `JAVA`.

## Credits

The script format and the original Command Block Assembler are by **GalSergey**: [Patreon](https://www.patreon.com/GalSergey), [data packs](https://modrinth.com/user/GalSergey). Version data comes from Mojang's own reports, collected by [misode/mcmeta](https://github.com/misode/mcmeta), and from [PrismarineJS/minecraft-data](https://github.com/PrismarineJS/minecraft-data) for the oldest releases. Fonts: Departure Mono, Barlow and Commit Mono, under the Open Font License.

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.

// What each release of the game can do. Every other module asks this one instead of comparing
// version strings itself.

/** Named stretches of the timeline, each opened by a change that alters how command blocks are built. */
export const ERAS = [
  { from: '1.4.2', name: 'Redstone only', note: 'Command blocks exist, but nothing can place blocks or summon entities by command.' },
  { from: '1.7.2', name: 'Setblock', note: '/setblock and /summon arrive, so commands can place blocks. Nothing can clean up after itself yet.' },
  { from: '1.8', name: 'Fill clocks', note: '/fill and /kill for entities make the first one-commands possible. Loops run on a redstone clock.' },
  { from: '1.9', name: 'Chains', note: 'Repeating and chain command blocks. Entities carry Passengers.' },
  { from: '1.13', name: 'The flattening', note: 'New command syntax. Block states replace data values.' },
  { from: '1.20.5', name: 'Item components', note: 'Items use [components] instead of {NBT}.' },
  { from: '1.21.5', name: 'SNBT text', note: 'Text components are written as SNBT instead of JSON.' },
  { from: '26.3', name: 'New block states', note: 'Block states inside NBT say id instead of Name. One-commands made for older versions stop working.' },
];

export function createTimeline(list) {
  const byId = new Map(list.map((v, i) => [v.id, i]));
  const cache = new Map();

  /** Index of a release, or of the first release at/after an id that was never a full release. */
  const indexOf = (id) => {
    if (byId.has(id)) return byId.get(id);
    const want = parts(id);
    const i = list.findIndex((v) => compare(parts(v.id), want) >= 0);
    return i < 0 ? list.length : i;
  };

  function get(id) {
    const i = typeof id === 'number' ? id : byId.get(id);
    if (i === undefined || !list[i]) return null;
    if (!cache.has(i)) cache.set(i, profile(list[i], i, indexOf));
    return cache.get(i);
  }

  return {
    list, indexOf, get,
    has: (id) => byId.has(id),
    get latest() { return get(list.length - 1); },
    all: () => list.map((_, i) => get(i)),
    eras: ERAS.map((e, k) => ({ ...e, start: indexOf(e.from), end: (ERAS[k + 1] ? indexOf(ERAS[k + 1].from) : list.length) - 1 })),
  };
}

const parts = (id) => id.split('.').map((n) => parseInt(n, 10) || 0);
function compare(a, b) {
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
  return 0;
}

function profile(v, index, indexOf) {
  const since = (id) => index >= indexOf(id);
  const flat = since('1.13');
  return Object.freeze({
    ...v, index, since,

    // how a build gets into the world
    setblock: since('1.7.2'),
    oneCommand: since('1.8'),                          // 1.7 has no way to remove the tower and the minecarts
    fill: since('1.8'),
    chains: since('1.9'),                              // repeating + chain blocks, conditional, always active
    stack: since('1.9') ? 'passengers' : since('1.8') ? 'riding' : null,
    // in 1.8.0 every minecart in a stack sits a little higher, so tall stacks leave the rail (10 worked, 12 did not)
    perPart: since('1.8') && !since('1.8.1') ? 8 : Infinity,
    method: since('1.9') ? 'chain' : since('1.8') ? 'fill-clock' : since('1.7.2') ? 'relay' : 'manual',

    // command syntax
    brigadier: flat,
    executeAs: flat,
    selfSelector: since('1.12'),
    nearestSelector: since('1.21'),

    // names
    fallingBlock: since('1.11') ? 'falling_block' : 'FallingSand',
    commandCart: flat ? 'command_block_minecart' : since('1.11') ? 'commandblock_minecart' : 'MinecartCommandBlock',

    // data formats
    states: flat,
    blockState: since('26.3') ? 'id' : flat ? 'Name' : 'Block',
    singleQuotes: since('1.14'),
    // 1.7 only turns \\" into a quote and leaves every other backslash alone
    escapes: since('1.8') ? 'full' : 'quote-only',
    snbt: since('1.21.5') ? 'extended' : since('1.12') ? 'strict' : 'legacy',
    text: since('1.21.5') ? 'snbt' : 'json',
    items: since('1.20.5') ? 'components' : since('1.7.2') ? 'nbt' : 'numeric',
    signs: since('1.20') ? 'front_text' : 'lines',
    signWood: since('1.14'),

    // packs and files
    functions: flat ? 'datapack' : since('1.12') ? 'world' : null,
    singularFolders: since('1.21'),
    packRange: since('1.21.9'),
    structureFile: since('1.9') ? 'structure' : null,
    schematic: flat ? 'sponge' : 'mcedit',
  });
}

// Loads data/*.json and answers questions about it. Works in the browser and in Node.

const isNode = typeof process !== 'undefined' && !!process.versions?.node;
const base = new URL('../data/', import.meta.url);
const pending = new Map();

export function loadFile(name) {
  if (!pending.has(name)) {
    pending.set(name, (async () => {
      if (isNode) return JSON.parse(await (await import('node:fs/promises')).readFile(new URL(name, base), 'utf8'));
      const res = await fetch(new URL(name, base));
      if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
      return res.json();
    })().catch((e) => { pending.delete(name); throw e; }));
  }
  return pending.get(name);
}

const parseRanges = (s) => s.split(',').map((r) => { const [a, b] = r.split('-').map(Number); return [a, b ?? a]; });
const inRanges = (ranges, i) => ranges.some(([a, b]) => a <= i && i <= b);

export class Registries {
  constructor(raw) {
    this.maps = {};
    this.covered = {};
    for (const [reg, groups] of Object.entries(raw)) {
      const m = new Map(), covered = new Set();
      for (const [key, ids] of Object.entries(groups)) {
        const ranges = parseRanges(key);
        for (const [a, b] of ranges) for (let i = a; i <= b; i++) covered.add(i);
        for (const id of ids.split(' ')) m.set(id, ranges);
      }
      this.maps[reg] = m; this.covered[reg] = covered;
    }
    this.lists = new Map();
  }
  /** true / false, or null when nothing is known about this registry in this version. */
  has(reg, id, i) {
    if (!this.covered[reg]?.has(i)) return null;
    const r = this.maps[reg].get(id);
    return !!r && inRanges(r, i);
  }
  ranges(reg, id) { return this.maps[reg]?.get(id) || null; }
  list(reg, i) {
    const key = `${reg}@${i}`;
    if (!this.lists.has(key)) this.lists.set(key, this.maps[reg] ? [...this.maps[reg]].filter(([, r]) => inRanges(r, i)).map(([id]) => id).sort() : []);
    return this.lists.get(key);
  }
  every(reg) { return this.maps[reg] ? [...this.maps[reg].entries()] : []; }
}

export class BlockStates {
  constructor(raw) { this.raw = raw; this.cache = new Map(); }
  /** { facing: ['north', …] } with the default first, or null when the block has no states. */
  get(block, i) {
    const hit = this.raw.blocks[block]?.find(([, r]) => inRanges(parseRanges(r), i));
    if (!hit) return null;
    if (!this.cache.has(hit[0])) this.cache.set(hit[0], Object.fromEntries(this.raw.shapes[hit[0]].split(' ').map((p) => { const [k, v] = p.split('='); return [k, v.split('|')]; })));
    return this.cache.get(hit[0]);
  }
}

export class Components {
  constructor(raw) { this.raw = raw; }
  get(item, i) {
    const out = {};
    for (const [name, runs] of Object.entries(this.raw.items[item] || {})) {
      const hit = runs.find(([, r]) => inRanges(parseRanges(r), i));
      if (hit) out[name] = this.raw.values[hit[0]];
    }
    return out;
  }
}

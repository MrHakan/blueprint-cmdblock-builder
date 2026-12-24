// Which files a sound plays in which version. The files stay on Mojang's own server: this only knows where.
import { loadFile } from './data.js';

const HOST = 'https://resources.download.minecraft.net/';
const hex = (code) => { const s = atob(`${code}=`); let o = ''; for (let i = 0; i < 20; i++) o += s.charCodeAt(i).toString(16).padStart(2, '0'); return o; };
let shared = null;
export const loadSounds = () => (shared ??= loadFile('sounds.json').then((raw) => new Sounds(raw)).catch((e) => { shared = null; throw e; }));

export class Sounds {
  constructor(raw) { this.raw = raw; this.names = Object.keys(raw.files); }
  /** Where the file is that version `i` plays under this name, or null. */
  url(name, i) { const all = this.raw.files[name]; if (!all) return null; let code = null; for (let k = 0; k < all.length; k += 29) if (Number(all.slice(k, k + 2)) <= i) code = all.slice(k + 2, k + 29); if (!code) return null; const h = hex(code); return `${HOST}${h.slice(0, 2)}/${h}`; }
  /** @returns { say, plays } for version `i`: the subtitle, and every take with its own volume, pitch and weight */
  get(id, i) {
    for (const part of (this.raw.events[id] || '').split(',')) {
      const [range, say, plays] = part.split(' '), [a, b] = range.split('-').map(Number); if (!(a <= i && i <= b)) continue;
      return { say: this.raw.says[say], plays: this.raw.plays[plays].split(' ').filter(Boolean).map((p) => { const [n, volume, pitch, weight, stream] = p.split(':'), event = n[0] === '@' ? n.slice(1) : null, name = event || this.names[n]; return { name, event, volume: Number(volume || 1), pitch: Number(pitch || 1), weight: Number(weight || 1), stream: !!stream, url: event ? null : this.url(name, i) }; }) };
    }
    return null;
  }
  /** One take, picked as the game picks it. A sound may point to another sound. */
  pick(id, i, random = Math.random, deep = 0) {
    const e = this.get(id, i); if (!e?.plays.length || deep > 5) return null; let r = random() * e.plays.reduce((n, p) => n + p.weight, 0); const p = e.plays.find((q) => (r -= q.weight) < 0) || e.plays.at(-1);
    if (!p.event) return p; const o = this.pick(p.event, i, random, deep + 1); return o && { ...o, volume: o.volume * p.volume, pitch: o.pitch * p.pitch };
  }
}

/** How version `v` plays a sound for everyone. Volume and pitch are only written when they are not 1. */
export const soundCommand = (id, v, { volume = 1, pitch = 1 } = {}) => `playsound ${id}${v.since('1.9') ? ' master' : ''} @a${volume !== 1 || pitch !== 1 ? ` ~ ~ ~ ${volume}` : ''}${pitch !== 1 ? ` ${pitch}` : ''}`;

/** What a sound of version `from` is called in version `to`. `tables` is data/flattening.json. */
export function soundName(id, from, to, tables, game) {
  const cuts = Object.entries(tables.sounds).map(([v, m]) => [game.timeline.get(v).index, m]).sort((a, b) => a[0] - b[0]);
  if (from.index < to.index) { for (const [i, m] of cuts) if (from.index < i && i <= to.index) id = m.up[id] ?? id; } else for (const [i, m] of cuts.reverse()) if (to.index < i && i <= from.index) id = m.down[id] ?? id;
  return id;
}
/** The name it has today. */
export function soundNow(id, tables) { const later = (a, b) => a.split('.').map(Number).reduce((n, x, i) => n || x - (Number(b.split('.')[i]) || 0), 0); for (const v of Object.keys(tables.sounds).sort(later)) id = tables.sounds[v].up[id] ?? id; return id; }

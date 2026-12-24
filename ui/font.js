// Draws text the way the game does: its own bitmap letters, with its spacing, shadow, bold and slant.
import { loadFile } from '../core/data.js';
import { COLOURS } from '../core/screen.js';

const picture = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error(`Could not load ${src}`)); im.src = src; });
export const css = (c) => COLOURS[c] || c;
const dim = (c) => `#${[1, 3, 5].map((i) => Math.floor(parseInt(css(c).slice(i, i + 2), 16) / 4).toString(16).padStart(2, '0')).join('')}`;

export class GameFont {
  static async load() {
    const [data, font, hud] = await Promise.all([loadFile('screen.json'), picture(new URL('../assets/screen/font.png', import.meta.url).href), picture(new URL('../assets/screen/hud.png', import.meta.url).href)]);
    return new GameFont(data, font, hud);
  }
  constructor(data, font, hud) {
    this.hudMap = data.hud; this.hud = hud; this.glyphs = data.glyphs; this.cache = new Map(); this.widths = new Map();
    const c = document.createElement('canvas'); c.width = font.width; c.height = font.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(font, 0, 0); this.px = g.getImageData(0, 0, c.width, c.height); this.probe = g;
    for (const [ch, [, , w]] of Object.entries(data.glyphs)) { const a = w + 1; if (!/\s/.test(ch)) { if (!this.widths.has(a)) this.widths.set(a, []); if (ch.charCodeAt(0) < 127) this.widths.get(a).push(ch); } }
  }
  /** Where the ink is: rows of [y, from, to], and how far the next letter moves on. */
  glyph(ch) {
    let o = this.cache.get(ch); if (o) return o;
    if (ch === ' ' || ch === '\u00a0') o = { rows: [], w: 4 }; else if (ch === '\u2800' || ch === '\u200c') o = { rows: [], w: 0 }; else {
      const s = this.glyphs[ch]; if (!s) { this.probe.font = '8px sans-serif'; o = { rows: null, w: Math.ceil(this.probe.measureText(ch).width) + 1 }; } else {
        const [x, y, w, h, top] = s, rows = []; for (let j = 0; j < h; j++) for (let i = 0; i < w;) { if (!this.px.data[((y + j) * this.px.width + x + i) * 4 + 3]) { i++; continue; } const from = i; while (i < w && this.px.data[((y + j) * this.px.width + x + i) * 4 + 3]) i++; rows.push([j + top, from, i]); } o = { rows, w: w + 1 };
      }
    }
    this.cache.set(ch, o); return o;
  }
  advance(ch, bold) { return this.glyph(ch).w + (bold && this.glyph(ch).w ? 1 : 0); }
  width(runs) { let n = 0; for (const r of runs) for (const ch of r.t) n += this.advance(ch, r.bold); return n; }

  /** @returns where each letter starts, in the units of the canvas, for the caret */
  draw(g, runs, x, y, { base = 'white', shadow = true, seed = 0 } = {}) {
    const at = [x]; if (shadow) this.pass(g, runs, x + 1, y + 1, (c) => dim(c || base), seed);
    this.pass(g, runs, x, y, (c) => css(c || base), seed, at); return at;
  }
  pass(g, runs, x, y, colour, seed, at) {
    for (const r of runs) {
      g.fillStyle = colour(r.color); const x0 = x;
      for (const real of r.t) {
        let ch = real; const w = this.advance(real, r.bold); if (r.obfuscated && real !== ' ') { const pool = this.widths.get(this.glyph(real).w); if (pool?.length) ch = pool[Math.floor(Math.abs(Math.sin(seed * 91.7 + x * 13.3)) * pool.length)]; }
        const o = this.glyph(ch);
        if (o.rows) for (const [j, a, b] of o.rows) { const lean = r.italic ? 1 - j / 4 : 0; g.fillRect(x + a + lean, y + j, b - a + (r.bold ? 1 : 0), 1.02); } else { g.save(); g.font = `${r.italic ? 'italic ' : ''}${r.bold ? 'bold ' : ''}8px sans-serif`; g.fillText(ch, x, y + 7); g.restore(); }
        x += w; if (at) for (let k = 0; k < real.length; k++) at.push(x);
      }
      if (r.underlined) g.fillRect(x0 - 1, y + 8, x - x0 + 1, 1); if (r.strikethrough) g.fillRect(x0 - 1, y + 3, x - x0 + 1, 1);
    }
  }
  sprite(g, name, x, y, w, h) { const s = this.hudMap[name]; if (!s) return; g.drawImage(this.hud, s[0], s[1], w ?? s[2], h ?? s[3], x, y, w ?? s[2], h ?? s[3]); }
  /** A frame that stretches in the middle and keeps its corners. */
  frame(g, name, x, y, w, h, b = 9) {
    const [sx, sy, sw, sh] = this.hudMap[name], X = [[0, b, 0, b], [b, sw - 2 * b, b, w - 2 * b], [sw - b, b, w - b, b]], Y = [[0, b, 0, b], [b, sh - 2 * b, b, h - 2 * b], [sh - b, b, h - b, b]];
    for (const [a, aw, dx, dw] of X) for (const [c, ch, dy, dh] of Y) if (dw > 0 && dh > 0) g.drawImage(this.hud, sx + a, sy + c, aw, ch, x + dx, y + dy, dw, dh);
  }
}

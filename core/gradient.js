// Colours that flow through a text: one run per letter, as the screen editor keeps them.
import { COLOURS, tidy } from './screen.js';

export const PRESETS = [
  ['Sunset', ['#ff512f', '#f9d423']], ['Ocean', ['#00c6ff', '#0052d4']], ['Emerald', ['#a8ff78', '#0f9b6c']], ['Amethyst', ['#f3a6ff', '#7a3cff']],
  ['Fire', ['#fff275', '#ff8c1a', '#d7263d']], ['Ice', ['#ffffff', '#9be8ff', '#5aa9ff']], ['Rainbow', ['#ff5555', '#ffaa00', '#ffff55', '#55ff55', '#55ffff', '#5555ff', '#ff55ff']], ['Gold bar', ['#ffe9a8', '#ffaa00', '#fff3c9', '#d98200']],
];
const hex = (c) => { const h = (COLOURS[c] || c).replace('#', ''), l = h.length === 3 ? [...h].map((x) => x + x).join('') : h; return [0, 2, 4].map((i) => parseInt(l.slice(i, i + 2), 16) / 255); };
const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), gam = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
// OKLab keeps the middle of a gradient as bright as its ends, where plain RGB turns grey
const lab = (c) => { const [r, g, b] = hex(c).map(lin), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
const rgb = ([L, a, b]) => { const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; return `#${[4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => Math.round(Math.max(0, Math.min(1, gam(Math.max(0, x)))) * 255).toString(16).padStart(2, '0')).join('')}`; };

/** The colour at t (0 to 1) between evenly spaced stops. */
export function mix(stops, t) {
  if (stops.length < 2) return stops[0] ? rgb(lab(stops[0])) : '#ffffff';
  const at = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(at)), a = lab(stops[i]), b = lab(stops[i + 1]);
  return rgb(a.map((x, k) => x + (b[k] - x) * (at - i)));
}
/** @param o { per: letters that share a colour, plus any style such as bold }  @returns runs for the screen editor */
export function gradient(text, stops, { per = 1, ...style } = {}) {
  const chars = [...text], seen = chars.filter((c) => /\S/.test(c)).length, steps = Math.ceil(seen / per); let n = 0;
  const out = chars.map((c) => { if (!/\S/.test(c)) return { t: c, blank: true }; const k = Math.floor(n++ / per); return { ...style, t: c, color: mix(stops, steps < 2 ? 0 : k / (steps - 1)) }; });
  // a space has no colour of its own, so it joins its neighbour and keeps the command short
  out.forEach((r, i) => { if (!r.blank) return; const near = out.slice(0, i).findLast((x) => x.color) || out.slice(i).find((x) => x.color); delete r.blank; if (near) Object.assign(r, { ...near, t: r.t }); });
  return tidy(out);
}

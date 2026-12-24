// The small sums that come up again and again while building with commands.

/** 1h 2m 3s, 90s, 1.5m, 40t or a plain number of ticks → ticks, or null when it makes no sense. */
export function toTicks(text) {
  const s = String(text).trim().toLowerCase().replace(/,/g, '.'); if (/^\d+$/.test(s)) return Number(s);
  const UNIT = { t: 1, s: 20, m: 1200, h: 72000, d: 24000 }; let sum = 0, rest = s;
  rest = rest.replace(/(\d+(?:\.\d+)?|\.\d+)\s*(d|h|m|s|t)[a-z]*/g, (_, n, u) => { sum += Number(n) * UNIT[u]; return ''; });
  return rest.trim() || !s ? null : Math.round(sum);
}
export function fromTicks(t) {
  const s = t / 20, h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = Math.round((s % 60) * 100) / 100;
  return [h && `${h} h`, m && `${m} min`, (r || (!h && !m)) && `${r} s`].filter(Boolean).join(' ');
}
/** The clock in the game: tick 0 is 6:00 in the morning. */
export function clockOf(t) { const d = ((t % 24000) + 24000) % 24000, m = Math.floor(((d + 6000) % 24000) * 0.06); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; }

/** How far to turn between two dots so that they stand `gap` blocks apart on a circle, as a clean part of 360. */
export function circle(radius, gap = 1) {
  const steps = Math.max(3, Math.ceil((2 * Math.PI * radius) / gap - 1e-9)), turn = Math.round((360 / steps) * 1000) / 1000;
  return { steps, turn, gap: Math.round(((2 * Math.PI * radius) / steps) * 1000) / 1000 };
}
/** The distance to test for in the "is looking at" command, for a cone this many degrees off centre. */
export const lookRange = (degrees) => Math.round(2 * Math.sin((Math.max(0, Math.min(180, degrees)) * Math.PI) / 360) * 1000) / 1000;
export const lookAngle = (distance) => Math.round((Math.asin(Math.max(0, Math.min(2, distance)) / 2) * 360) / Math.PI * 10) / 10;

const down = (n, by) => Math.floor(n / by);
/** Where a spot is saved, and where a portal there would lead. */
export function place(x, z) {
  const cx = down(x, 16), cz = down(z, 16), rx = down(cx, 32), rz = down(cz, 32);
  return { chunk: [cx, cz], inChunk: [down(x, 1) - cx * 16, down(z, 1) - cz * 16], region: `r.${rx}.${rz}.mca`, from: [cx * 16, cz * 16], to: [cx * 16 + 15, cz * 16 + 15], nether: [down(x, 8), down(z, 8)], overworld: [down(x, 1) * 8, down(z, 1) * 8] };
}

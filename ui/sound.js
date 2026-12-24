// Plays the game's sounds. The files come straight from Mojang's server, and only when someone asks for one.
import { loadSounds } from '../core/sounds.js';
import { store } from './dom.js';

const live = new Set(), LOUD = 0.6, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Sound in the scenes is off until someone turns it on, and stays as they left it. */
export const scenes = { get on() { return store.get('bp-sound', false) === true; }, set on(x) { store.set('bp-sound', !!x); if (!x) hush(); } };
export function hush() { for (const a of live) { a.pause(); a.dispatchEvent(new Event('ended')); } live.clear(); }
/** Plays one take. Resolves with the running Audio, or throws when the browser or the network says no. */
export async function play(take, { volume = 1, pitch = 1 } = {}) {
  if (live.size > 11) return null; const a = new Audio(); a.preservesPitch = false; a.webkitPreservesPitch = false; a.src = take.url; a.volume = clamp(take.volume * volume, 0, 1) * LOUD;
  // the game plays nothing slower than half and nothing faster than double
  a.playbackRate = clamp(take.pitch * pitch, 0.5, 2); live.add(a); a.addEventListener('ended', () => live.delete(a)); a.addEventListener('error', () => live.delete(a));
  try { await a.play(); } catch (e) { live.delete(a); throw e; } return a;
}
/** For scenes: a function that plays what is heard, as version `i` sounds. */
export async function voice(i) { const S = await loadSounds(); return (q) => { const take = S.pick(q.id, i); if (take?.url) play(take, q).catch(() => {}); }; }
export const can = () => !!document.createElement('audio').canPlayType?.('audio/ogg; codecs="vorbis"');

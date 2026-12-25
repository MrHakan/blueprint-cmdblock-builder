// Tries a long build in all releases away from the page, so that nothing on it stops moving meanwhile.
import { loadGame } from '../core/index.js';
import { loadConversion } from '../core/convert.js';
import { weigh } from '../core/weigh.js';

let last = 0;
self.onmessage = async ({ data: { id, job } }) => {
  last = id; try {
    const [game, tables] = await Promise.all([loadGame(), loadConversion()]);
    const out = last === id ? await weigh(job, { game, tables }, () => new Promise((r) => setTimeout(() => r(last === id)))) : null;
    if (out) self.postMessage({ id, out });
  } catch (e) { self.postMessage({ id, error: String(e.message || e) }); }
};

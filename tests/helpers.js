import { loadGame } from '../core/index.js';
export const game = await loadGame();
export const V = (id) => game.timeline.get(id);
export const ok = (cmd, id) => game.commands.check(cmd, V(id)).ok;
export const why = (cmd, id) => game.commands.check(cmd, V(id)).problems.map((p) => p.message);

import { loadFile, Registries, BlockStates } from './data.js';
import { createTimeline } from './versions.js';
import { CommandSet } from './commands.js';

let ready;
/** Everything the rest of the app needs to talk about versions and commands. */
export function loadGame() {
  return (ready ??= (async () => {
    const [versions, commands, registries, states] = await Promise.all(['versions.json', 'commands.json', 'registries.json', 'states.json'].map(loadFile));
    const timeline = createTimeline(versions);
    const reg = new Registries(registries), blocks = new BlockStates(states);
    return { timeline, reg, states: blocks, commands: new CommandSet(commands, reg, blocks, timeline) };
  })());
}

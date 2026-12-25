// Tries a build in all 96 releases. It is told apart from the page so that a worker can do it for a long build.
import { parseScript, checkScript, namesIn, breaks } from './script.js';
import { compile } from './graph.js';

/** @param job.script  @param job.drawn a graph, which is written anew for each version and judged by what it becomes there
 *  @param rest is awaited between versions and says whether to go on
 *  @returns {Promise<{problems: number, first?: string}[] | null>} */
export async function weigh({ script, drawn }, { game, tables }, rest = () => true) {
  const own = parseScript(script), ownNames = namesIn(script), out = [], cards = [];
  for (const x of game.timeline.all()) {
    const made = drawn ? compile(drawn, x, game, tables) : null, [doc, names] = made ? [parseScript(made.script), namesIn(made.script)] : [own, ownNames];
    const bad = checkScript(doc, game, x, { colours: false, names }).filter(breaks);
    out.push({ problems: bad.length, first: bad[0]?.message }); cards.push(made ? made.issues.filter((i) => !i.soft) : []);
    if (!(await rest())) return null;
  }
  // what a card complains about in every version is about the graph, not about a version
  const key = (i) => `${i.node} ${i.message}`, always = new Set(cards.slice(1).reduce((left, list) => { const has = new Set(list.map(key)); return left.filter((k) => has.has(k)); }, cards[0].map(key)));
  cards.forEach((list, i) => { const real = list.filter((x) => !always.has(key(x))); out[i].problems += real.length; out[i].first ??= real[0]?.message; });
  return out;
}

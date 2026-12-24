// Lets a real server grow every biome and place every structure, for scenes.mjs to cut pieces out of.
//
//   node tools/previews/worlds.mjs --accept-eula biomes|structures [version] [--seed s] [--as 2] [--biome deep_ocean] [--only monument]
import fs from 'node:fs';
import path from 'node:path';
import { Server } from '../ingame/server.mjs';

const args = process.argv.slice(2), what = args.find((a) => /^(biomes|structures)$/.test(a)), id = args.find((a) => /^\d+\.\d/.test(a)) || '26.4.1', opt = (n, d = '') => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d), seed = opt('seed', 'blueprint'), as = opt('as');
if (!args.includes('--accept-eula') || !what) { console.log('Usage: worlds.mjs --accept-eula biomes|structures\nAdding --accept-eula means you agree to the Minecraft EULA, https://aka.ms/MinecraftEULA'); process.exit(1); }
const OUT = path.resolve(process.env.BP_PREVIEWS || '.cache/previews');
const names = JSON.parse(fs.readFileSync(path.join(OUT, 'names.json')))[what].filter((n) => !opt('only') || opt('only').split(',').includes(n));
const ground = [['bedrock', 1], ['stone', 130], ['dirt', 3], ['grass_block', 1]];
const s = new Server(id, { eula: true, java: process.env.JAVA || 'java', memory: '4G', before: (cwd) => {
  const p = path.join(cwd, 'server.properties');
  const flat = { layers: ground.map(([b, n]) => ({ block: `minecraft:${b}`, height: n })), biome: `minecraft:${opt('biome', 'plains')}`, features: false, lakes: false, structure_overrides: [] };
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/level-type=.*/, what === 'biomes' ? 'level-type=minecraft\\:normal' : `level-type=minecraft\\:flat\ngenerator-settings=${JSON.stringify(flat)}`).replace('allow-nether=false', 'allow-nether=true') + `level-seed=${seed}\n`);
} });
await s.ready();
const ask = async (cmd, re, ms = 60000) => { const n = s.log.length; s.send(cmd); return s.until(re, ms, n); };
for (const r of ['spawn_monsters', 'random_tick_speed 0', 'doMobSpawning']) s.send(`gamerule ${r}${/ /.test(r) ? '' : ' false'}`);
s.send('time set noon');
const places = {}, t0 = Date.now();
if (what === 'biomes') {
  const nether = new Set(['nether_wastes', 'soul_sand_valley', 'crimson_forest', 'warped_forest', 'basalt_deltas']), end = new Set(['the_end', 'end_highlands', 'end_midlands', 'end_barrens', 'small_end_islands']);
  for (const b of names) {
    const dim = nether.has(b) ? 'the_nether' : end.has(b) ? 'the_end' : 'overworld';
    const l = await ask(`execute in minecraft:${dim} ${dim === 'the_end' && b !== 'the_end' ? 'positioned 1400 64 0 ' : ''}run locate biome minecraft:${b}`, /nearest .* is at|Could not find|Could not locate/);
    const m = l?.match(/\[(-?\d+), (-?\d+), (-?\d+)\]/); if (!m) { console.log('not found', b, l); continue; }
    const [x, y, z] = m.slice(1).map(Number); places[b] = { dim, x, y, z };
    s.send(`execute in minecraft:${dim} run forceload add ${x - 48} ${z - 48} ${x + 47} ${z + 47}`);
  }
} else {
  // one after the other: all of them at once would be 13,000 chunks
  const big = /^(ancient_city|mansion|village_|monument|trial_chambers|stronghold|mineshaft|fortress|bastion|end_city|trail_ruins|pillager)/; let k = 0;
  for (const b of names) {
    const x = (k % 8) * 512, z = Math.floor(k / 8) * 512, r = big.test(b) ? 119 : 47; k++;
    const area = `${x - r - 1} ${z - r - 1} ${x + r} ${z + r}`; s.send(`forceload add ${area}`);
    const far = [[-r - 1, -r - 1], [r, r], [r, -r - 1], [-r - 1, r], [0, 0]]; let ok = false;
    for (let i = 0; i < 100 && !ok; i++) ok = await ask(`execute ${far.map(([a, c]) => `if loaded ${x + a} 80 ${z + c}`).join(' ')} run say LOADED ${b}.`, new RegExp(`LOADED ${b}\\.`), 300);
    const l = await ask(`place structure minecraft:${b} ${x} 80 ${z}`, /chat: (Generated|Failed|That position|Unknown|There is|Invalid|Incorrect)/, 30000);
    if (/Generated/.test(l || '')) places[b] = { dim: 'overworld', x, y: 80, z, r }; else console.log(b, l?.slice(0, 200));
    await s.settle(150); s.send(`forceload remove ${area}`);
  }
}
console.log(Object.keys(places).length, 'places,', Math.round((Date.now() - t0) / 1000), 's');
if (what === 'biomes') for (const [b, p] of Object.entries(places)) {
  const far = [[-48, -48], [47, 47], [47, -48], [-48, 47], [0, 0]];
  for (let i = 0; ; i++) { const l = await ask(`execute in minecraft:${p.dim} ${far.map(([a, c]) => `if loaded ${p.x + a} ${p.y} ${p.z + c}`).join(' ')} run say LOADED ${b}.`, new RegExp(`LOADED ${b}\\.`), 700); if (l) break; if (i > 200) { console.log('never loaded', b); break; } }
}
console.log('loaded', Math.round((Date.now() - t0) / 1000), 's');
await s.settle(3000);
await ask('save-all flush', /Saved the game/, 120000);
s.send('stop'); await Promise.race([s.exited, new Promise((r) => setTimeout(r, 60000))]);
const to = path.join(OUT, `world-${what}${as}`); fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(path.resolve(process.env.BP_SERVERS || '.cache/servers', id, 'world'), to, { recursive: true });
fs.writeFileSync(path.join(OUT, `places-${what}${as}.json`), JSON.stringify(places));
console.log('done', Math.round((Date.now() - t0) / 1000), 's'); process.exit(0);

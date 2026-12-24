// Downloads what build.mjs needs into .cache/data (git-ignored).
//
//   node tools/data/fetch.mjs            releases from 1.14 on: command trees, registries, block states
//   node tools/data/fetch.mjs --legacy   also the old game jars, only needed by extract-legacy.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const RAW = process.env.BP_CACHE || '.cache/data';
const withJars = process.argv.includes('--legacy');
const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const MCMETA = 'https://raw.githubusercontent.com/misode/mcmeta';
const PRISMARINE = 'https://raw.githubusercontent.com/PrismarineJS/minecraft-data/master/data/pc';

// curl instead of fetch(): it honours proxy and CA settings the same way everywhere
async function get(url, file, { fresh = false } = {}) {
  if (!fresh && fs.existsSync(file) && fs.statSync(file).size > 0) return true;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const { stdout } = await run('curl', ['-sS', '-L', '--max-time', '300', '-o', `${file}.tmp`, '-w', '%{http_code}', url]);
      if (stdout === '200') { fs.renameSync(`${file}.tmp`, file); return true; }
      fs.rmSync(`${file}.tmp`, { force: true });
      if (stdout === '404') return false;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
  throw new Error(`could not download ${url}`);
}

await get(MANIFEST, path.join(RAW, 'manifest.json'), { fresh: true });
const manifest = JSON.parse(fs.readFileSync(path.join(RAW, 'manifest.json')));
// 1.4.2 is the release that introduced command blocks
const releases = manifest.versions.filter((v) => v.type === 'release' && v.releaseTime >= '2012-10-24').reverse()
  .map((v) => ({ id: v.id, date: v.releaseTime.slice(0, 10), url: v.url }));
fs.writeFileSync(path.join(RAW, 'releases.json'), JSON.stringify(releases, null, 1));

const jobs = releases.map((v) => async () => {
  const dir = path.join(RAW, v.id);
  await get(v.url, path.join(dir, 'version.json'));
  if (v.date >= '2019-04-23') {
    for (const f of ['commands', 'registries', 'blocks']) {
      if (!(await get(`${MCMETA}/${v.id}-summary/${f}/data.min.json`, path.join(dir, `${f}.json`)))) throw new Error(`${v.id} has no ${f} report yet`);
    }
    await get(`${MCMETA}/${v.id}-summary/version.json`, path.join(dir, 'meta.json'));
    if (v.date >= '2024-04-01') await get(`${MCMETA}/${v.id}-summary/item_components/data.min.json`, path.join(dir, 'item_components.json'));
  } else if (withJars) {
    const { downloads } = JSON.parse(fs.readFileSync(path.join(dir, 'version.json')));
    for (const side of ['server', 'client']) await get(downloads[side].url, path.join(dir, `${side}.jar`));
  }
});
if (withJars) {
  jobs.push(() => get(`${PRISMARINE}/common/legacy.json`, path.join(RAW, 'prismarine/legacy.json')));
  for (const v of ['1.7', '1.8', '1.9', '1.10', '1.11', '1.11.2', '1.12']) for (const f of ['items', 'blocks', 'enchantments', 'particles']) {
    jobs.push(() => get(`${PRISMARINE}/${v}/${f}.json`, path.join(RAW, 'prismarine', v, `${f}.json`)));
  }
}
const work = async () => { let next = 0; await Promise.all(Array.from({ length: 8 }, async () => { while (next < jobs.length) await jobs[next++](); })); jobs.length = 0; };
await work();
// the sounds: lists of files and what each sound plays. The files themselves are not needed
const assets = new Map(); for (const v of releases) { const a = JSON.parse(fs.readFileSync(path.join(RAW, v.id, 'version.json'))).assetIndex; assets.set(a.id, a.url); }
for (const [id, url] of assets) jobs.push(async () => {
  const file = path.join(RAW, 'assets', `${id}.json`); await get(url, file); const { objects } = JSON.parse(fs.readFileSync(file)), list = objects['minecraft/sounds.json'] || objects['sounds.json'];
  if (list) await get(`https://resources.download.minecraft.net/${list.hash.slice(0, 2)}/${list.hash}`, path.join(RAW, 'assets', `${id}-sounds.json`));
});
// subtitles, newest last. Older versions have words for sounds that are gone
for (const id of ['1.14.4', '1.16.5', '1.19.4', '1.20.4', releases.at(-1).id]) jobs.push(() => get(`${MCMETA}/${id}-assets-json/assets/minecraft/lang/en_us.json`, path.join(RAW, 'assets', `lang-${id}.json`)));
await work();
console.log(`${releases.length} releases, ${releases[0].id} to ${releases.at(-1).id}`);

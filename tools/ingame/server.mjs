// Starts a real Minecraft server for one version, types commands into its console and reads the log.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, execFileSync } from 'node:child_process';

const RAW = process.env.BP_CACHE || '.cache/data';
const WORK = process.env.BP_SERVERS || '.cache/servers';

export function jarFor(id) {
  const dir = path.join(RAW, id), jar = path.join(dir, 'server.jar');
  if (!fs.existsSync(jar)) {
    const { url } = JSON.parse(fs.readFileSync(path.join(RAW, 'releases.json'))).find((r) => r.id === id);
    fs.mkdirSync(dir, { recursive: true });
    const meta = JSON.parse(execFileSync('curl', ['-sSL', url], { maxBuffer: 1e8 }));
    execFileSync('curl', ['-sSL', '-o', jar, meta.downloads.server.url]);
  }
  return path.resolve(jar);
}

export class Server {
  constructor(id, { java = 'java', eula = false, flat = 'FLAT', before, memory = '1500M' } = {}) {
    this.id = id; this.log = [];
    const cwd = path.resolve(WORK, id);
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.mkdirSync(cwd, { recursive: true });
    fs.writeFileSync(path.join(cwd, 'server.properties'), `level-type=${flat}\nonline-mode=false\nenable-command-block=true\nspawn-protection=0\nspawn-monsters=false\nspawn-animals=false\nspawn-npcs=false\ngenerate-structures=false\nview-distance=4\nmax-tick-time=-1\nserver-port=${25600 + Math.floor(Math.random() * 300)}\nallow-nether=false\n`);
    // Only written when the person running this passed --accept-eula. See https://aka.ms/MinecraftEULA
    if (eula) fs.writeFileSync(path.join(cwd, 'eula.txt'), 'eula=true\n');
    before?.(cwd);                                     // for example, to put a data pack in place
    this.proc = spawn(java, [`-Xmx${memory}`, '-Djava.awt.headless=true', '-jar', jarFor(id), 'nogui'], { cwd });
    const take = (d) => { for (const l of d.toString().split('\n')) if (l.trim()) this.log.push(l); };
    this.proc.stdout.on('data', take); this.proc.stderr.on('data', take);
    this.exited = new Promise((r) => this.proc.on('exit', r));
    this.proc.on('exit', () => { this.dead = true; });
  }
  send(cmd) { this.proc.stdin.write(`${cmd}\n`); }
  async until(re, ms, from = 0) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const hit = this.log.slice(from).find((l) => re.test(l));
      if (hit) return hit;
      if (this.dead) throw new Error(`${this.id} stopped:\n${this.log.slice(-15).join('\n')}`);
      await sleep(100);
    }
    return null;
  }
  /** Wait until the server has worked through everything sent so far, then `ms` of game time on top. */
  async settle(ms = 0) {
    const mark = `settled-${(this.marks = (this.marks || 0) + 1)}-`, from = this.log.length;
    this.send(`say ${mark}`);
    if (!(await this.until(new RegExp(mark), 30000, from))) throw new Error(`${this.id} stopped answering`);
    if (ms) await sleep(ms);
  }
  async ready() { if (!(await this.until(/Done \(/, 180000))) throw new Error(`${this.id} did not start:\n${this.log.slice(-15).join('\n')}`); }
  /** The middle of the chunks a server keeps loaded without any players. */
  async spawnPoint() {
    this.send('save-all');
    const find = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isFile() && e.name === 'level.dat') return p; if (e.isDirectory() && e.name !== 'libraries') { const hit = find(p); if (hit) return hit; } } return null; };
    for (let i = 0; i < 50; i++) {
      await sleep(100);
      const file = find(path.resolve(WORK, this.id));
      if (!file) continue;
      try { const b = zlib.gunzipSync(fs.readFileSync(file)); if (b.indexOf('SpawnX') < 0) return { x: 0, y: 0, z: 0 }; const at = (n) => b.readInt32BE(b.indexOf(n) + n.length); return { x: at('SpawnX'), y: at('SpawnY'), z: at('SpawnZ') }; } catch { /* still being written */ }
    }
    throw new Error('no level.dat');
  }
  async stop() { this.send('stop'); await Promise.race([this.exited, sleep(15000)]); if (!this.dead) this.proc.kill('SIGKILL'); }
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

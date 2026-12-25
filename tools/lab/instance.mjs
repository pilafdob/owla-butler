// Builds OWLA, and starts and stops a real Obsidian for it in a throwaway vault.
// Everything lives under one folder: OWLA_LAB_DIR, else /opt/owla-lab where the cloud environment made it, else <tmp>/owla-lab.
// The lab only ever opens vaults it made there itself.
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chmodSync, closeSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {writeVault} from './vault.mjs';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const LAB = process.env.OWLA_LAB_DIR || (existsSync('/opt/owla-lab') ? '/opt/owla-lab' : join(tmpdir(), 'owla-lab'));
const PROVIDERS = ['codex', 'claude', 'agy', 'opencode', 'hermes'];
const PLUGIN = ['main.js', 'manifest.json', 'styles.css'];
const root = process.getuid?.() === 0;
const LAB_USER = 'owla-lab';

/** Obsidian runs as a normal user even when the lab runs as root: root ignores permission bits and hides faults. */
let account;
function user() {
  if (!root) return null;
  if (account) return account;
  const id = flag => Number(execFileSync('id', [flag, LAB_USER], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}));
  try { id('-u'); } catch { execFileSync('useradd', ['--system', '--no-create-home', '--shell', '/usr/sbin/nologin', LAB_USER]); }
  return account = {uid: id('-u'), gid: id('-g')};
}
export function own(path) {
  const who = user();
  if (who) execFileSync('chown', ['-R', `${who.uid}:${who.gid}`, path]);
}

export function paths(name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw Error('Use lower-case letters, digits and dashes for a lab name: ' + name);
  const dir = join(LAB, 'run', name);
  return {name, dir, home: join(dir, 'home'), vault: join(dir, 'vault'), sim: join(dir, 'sim'), bin: join(dir, 'bin'),
    before: join(dir, 'vault-before'), shots: join(dir, 'shots'), log: join(dir, 'obsidian.log'), state: join(dir, 'state.json'),
    profile: join(dir, 'home/.config/obsidian'), plugin: join(dir, 'vault/.obsidian/plugins/owla-butler')};
}
export const readState = name => { try { return JSON.parse(readFileSync(paths(name).state, 'utf8')); } catch { return null; } };
export const instances = () => existsSync(join(LAB, 'run')) ? readdirSync(join(LAB, 'run')).filter(name => readState(name)) : [];

/** Builds the working tree, or a commit in its own worktree, and returns the folder with the three plugin files. */
export function build(ref = '') {
  let source = REPO, commit = '';
  if (ref) {
    const find = name => execFileSync('git', ['rev-parse', '--verify', name + '^{commit}'], {cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim();
    try { commit = find(ref); } catch {
      // Cloud checkouts do not have every tag and branch.
      try { execFileSync('git', ['fetch', '--quiet', 'origin', ref], {cwd: REPO, stdio: 'ignore'}); commit = find('FETCH_HEAD'); } catch { throw Error('Git knows no commit, tag or branch called ' + ref); }
    }
    const done = join(LAB, 'builds', commit);
    if (existsSync(join(done, 'main.js'))) return done;
    source = join(LAB, 'worktrees', commit);
    if (!existsSync(source)) {
      execFileSync('git', ['worktree', 'prune'], {cwd: REPO});
      execFileSync('git', ['worktree', 'add', '--detach', source, commit], {cwd: REPO, stdio: 'ignore'});
      symlinkSync(join(REPO, 'node_modules'), join(source, 'node_modules'));
    }
  }
  mkdirSync(join(LAB, 'builds'), {recursive: true});
  const out = mkdtempSync(join(LAB, 'builds', 'new-'));
  const made = spawnSync(process.execPath, ['esbuild.config.mjs'], {cwd: source, encoding: 'utf8', env: {...process.env, OWLA_LAB_OUT: out}});
  if (made.status !== 0) { rmSync(out, {recursive: true, force: true}); throw Error('The build failed.\n' + made.stderr.split(/\n\d+ errors?\n/)[0]); }
  // Commits from before the lab build into their own folder, without a source map.
  if (!existsSync(join(out, 'main.js'))) copyFileSync(join(source, 'main.js'), join(out, 'main.js'));
  for (const file of PLUGIN.slice(1)) copyFileSync(join(source, file), join(out, file));
  chmodSync(out, 0o755);
  const final = join(LAB, 'builds', commit || 'tree-' + createHash('sha256').update(PLUGIN.map(file => readFileSync(join(out, file))).join('\0')).digest('hex').slice(0, 16));
  if (existsSync(final)) rmSync(out, {recursive: true, force: true}); else renameSync(out, final);
  if (ref) execFileSync('git', ['worktree', 'remove', '--force', source], {cwd: REPO, stdio: 'ignore'});
  return final;
}

const fetchText = url => execFileSync('curl', ['-fsSL', '--retry', '2', '--max-time', '20', url], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']});
const newest = names => names.sort((a, b) => a.localeCompare(b, 'en', {numeric: true})).at(-1);
let latest;
/** The newest public Obsidian, or the newest one already here when that cannot be looked up. */
export function obsidianVersion() {
  if (process.env.OWLA_LAB_OBSIDIAN) return process.env.OWLA_LAB_OBSIDIAN;
  if (latest) return latest;
  try { latest = JSON.parse(fetchText('https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/desktop-releases.json')).latestVersion; } catch { /* offline */ }
  latest ??= existsSync(join(LAB, 'app')) && newest(readdirSync(join(LAB, 'app')).filter(name => /^\d/.test(name)));
  if (!latest) throw Error('The newest Obsidian version could not be looked up, and none is here yet.');
  return latest;
}

/** Fetches the three files of a published OWLA release, by default the newest developer prerelease. */
export function release(tag = '') {
  const tags = tag ? [tag] : execFileSync('git', ['ls-remote', '--tags', '--refs', 'origin', '*-dev*'], {cwd: REPO, encoding: 'utf8'}).split('\n').map(line => line.split('refs/tags/')[1]).filter(Boolean)
    .sort((a, b) => b.localeCompare(a, 'en', {numeric: true}));
  // A tag exists a while before its files are published, so the one before it is the fallback.
  for (const one of tags.slice(0, 2)) {
    const final = join(LAB, 'builds', 'release-' + one);
    if (existsSync(join(final, 'styles.css'))) return final;
    mkdirSync(join(LAB, 'builds'), {recursive: true});
    const part = mkdtempSync(join(LAB, 'builds', 'new-'));
    try {
      for (const file of PLUGIN) execFileSync('curl', ['-fsSL', '--retry', '2', '--max-time', '60', '-o', join(part, file), `https://github.com/pilafdob/owla-butler/releases/download/${one}/${file}`], {stdio: 'ignore'});
      chmodSync(part, 0o755);
      renameSync(part, final);
      return final;
    } catch { rmSync(part, {recursive: true, force: true}); }
  }
  throw Error('No published files were found for ' + (tag || 'a developer prerelease') + '.');
}

/** Downloads Obsidian's own Linux package once and unpacks it. Nothing is installed. */
export function obsidian(version = obsidianVersion()) {
  const app = join(LAB, 'app', version), binary = join(app, 'opt/Obsidian/obsidian');
  if (existsSync(binary)) return binary;
  if (process.platform !== 'linux') throw Error('The lab runs on Linux only. On macOS and Windows follow the live-test steps in CONTRIBUTING.md.');
  mkdirSync(join(LAB, 'app'), {recursive: true});
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  const url = `https://github.com/obsidianmd/obsidian-releases/releases/download/v${version}/obsidian_${version}_${arch}.deb`;
  const part = mkdtempSync(join(LAB, 'app', 'new-'));
  console.log('Downloading Obsidian ' + version);
  execFileSync('curl', ['-fsSL', '--retry', '3', '-o', join(part, 'obsidian.deb'), url], {stdio: ['ignore', 'inherit', 'inherit']});
  execFileSync('dpkg-deb', ['-x', join(part, 'obsidian.deb'), join(part, 'x')]);
  rmSync(join(part, 'obsidian.deb'));
  if (!existsSync(app)) renameSync(join(part, 'x'), app);
  rmSync(part, {recursive: true, force: true});
  execFileSync('chmod', ['-R', 'a+rX', app]);
  return binary;
}

export function installPlugin(name, from) {
  const at = paths(name);
  mkdirSync(at.plugin, {recursive: true});
  for (const file of PLUGIN) copyFileSync(join(from, file), join(at.plugin, file));
  own(at.plugin);
}

/** Makes a fresh vault, profile and set of provider commands. Replaces an earlier lab of the same name. */
export async function create(name, {from, providers = process.env.OWLA_LAB_PROVIDERS || join(REPO, 'tools/simulator/bin'), vault = writeVault} = {}) {
  if (!existsSync(providers)) throw Error('There are no stand-in providers in ' + providers);
  await remove(name);
  const at = paths(name);
  for (const dir of [at.vault, at.sim, at.bin, at.shots, at.profile, at.plugin]) mkdirSync(dir, {recursive: true});
  vault(at.vault);
  cpSync(at.vault, at.before, {recursive: true, preserveTimestamps: true});
  const config = join(at.vault, '.obsidian');
  writeFileSync(join(config, 'community-plugins.json'), '["owla-butler"]');
  writeFileSync(join(config, 'app.json'), '{"alwaysUpdateLinks":true,"trashOption":"local","promptDelete":false}');
  writeFileSync(join(at.profile, 'obsidian.json'), JSON.stringify({vaults: {aaaaaaaaaaaaaaaa: {path: at.vault, ts: 1, open: true}}, updateDisabled: true}));
  // The wrappers name the lab in the environment again, because OWLA filters what it hands to a provider,
  // and the leftover check finds every process, grandchildren included, by that name.
  // A provider without a stand-in gets a command that fails, so OWLA can never reach a real one.
  for (const command of PROVIDERS) {
    const real = join(resolve(providers), command), file = join(at.bin, command);
    writeFileSync(file, '#!/bin/sh\n' + (existsSync(real)
      ? `export OWLA_LAB=${quote(name)} OWLA_SIM_DIR=${quote(at.sim)} PATH=${quote(dirname(process.execPath))}:"$PATH"\nexec ${quote(real)} "$@"\n`
      : `echo "The lab has no stand-in for ${command}." >&2\nexit 127\n`));
    chmodSync(file, 0o755);
  }
  installPlugin(name, from ?? build());
  writeFileSync(at.state, JSON.stringify({name, plugin: from}));
  own(at.dir);
  return at;
}
const quote = text => "'" + text.replaceAll("'", "'\\''") + "'";

export const alive = pid => { try { process.kill(pid, 0); return !/^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; } };

/** Starts Obsidian on the lab's vault. Also brings it back when an idle container has lost it. */
export async function launch(name, {version} = {}) {
  const at = paths(name), saved = readState(name);
  if (!saved) throw Error(`There is no lab called "${name}". Run: npm run lab start`);
  if (saved.pid && alive(saved.pid)) return saved;
  const use = version ?? saved.version ?? obsidianVersion(), binary = obsidian(use);
  await endDisplay(saved);
  mkdirSync('/tmp/.X11-unix', {recursive: true});
  if (root) chmodSync('/tmp/.X11-unix', 0o1777);
  for (const file of readdirSync(at.profile)) if (/^Singleton|^DevToolsActivePort$/.test(file)) rmSync(join(at.profile, file), {force: true});
  const env = {LANG: process.env.LANG || 'C.UTF-8', TZ: process.env.TZ || 'UTC', SHELL: '/bin/sh', TMPDIR: '/tmp',
    PATH: '/usr/bin:/bin', HOME: at.home, XDG_CONFIG_HOME: join(at.home, '.config'),
    OWLA_LAB: name, OWLA_SIM_DIR: at.sim};
  // The PATH is the short one that desktop apps get. Nothing else of this session, such as its sign-ins, reaches Obsidian.
  const log = openSync(at.log, 'a'), who = user() ?? {};
  // -noreset: without it the server starts over, with helper programs, whenever its last window closes.
  // -displayfd lets the server pick a free display, so labs can run side by side.
  const server = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1600x1000x24', '-nolisten', 'tcp', '-noreset'], {detached: true, stdio: ['ignore', log, log, 'pipe'], env, cwd: at.dir, ...who});
  const display = await new Promise((done, fail) => {
    let text = '';
    server.stdio[3].on('data', part => { text += part; if (text.includes('\n')) done(':' + text.trim()); });
    server.on('error', () => fail(Error('Xvfb is missing. Install it with: apt-get install xvfb')));
    server.on('exit', () => fail(Error('Xvfb did not start. See ' + at.log)));
  });
  const child = spawn(binary, ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--remote-debugging-port=0'], {detached: true, stdio: ['ignore', log, log], env: {...env, DISPLAY: display}, cwd: at.dir, ...who});
  closeSync(log);
  server.unref(); server.stdio[3].destroy(); child.unref();
  const state = {...saved, version: use, display, server: server.pid, pid: child.pid};
  const portFile = join(at.profile, 'DevToolsActivePort');
  for (let i = 0; i < 300; i++) {
    if (!alive(child.pid)) throw Error('Obsidian ended while starting. See ' + at.log);
    if (existsSync(portFile)) { const port = Number(readFileSync(portFile, 'utf8').split('\n')[0]); if (port) { state.port = port; break; } }
    await sleep(100);
  }
  writeFileSync(at.state, JSON.stringify(state));
  if (!state.port) throw Error('Obsidian did not open its debugging port. See ' + at.log);
  return state;
}

/** Every live process that belongs to a lab, found by the name in its environment. */
export function processes(name) {
  const mark = '\0OWLA_LAB=' + name + '\0', profile = paths(name).profile, found = [];
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const command = readFileSync(`/proc/${entry}/cmdline`, 'utf8').split('\0').join(' ').trim();
      // Obsidian's own helper processes clear their environment but name the profile.
      if (!('\0' + readFileSync(`/proc/${entry}/environ`, 'utf8') + '\0').includes(mark) && !command.includes(profile)) continue;
      let exe = ''; try { exe = readlinkSync(`/proc/${entry}/exe`); } catch { /* ended */ }
      if (command) found.push({pid: Number(entry), command, kind: /\/Xvfb$/.test(exe) ? 'display' : exe.includes('/opt/Obsidian/') ? 'obsidian' : 'provider'});
    } catch { /* It ended while we looked, or belongs to someone else. */ }
  }
  return found;
}
export const providerProcesses = name => processes(name).filter(entry => entry.kind === 'provider');

export async function until(check, ms, step = 50) {
  for (const end = Date.now() + ms; ;) {
    const value = await check();
    if (value || Date.now() > end) return value;
    await sleep(step);
  }
}
async function endDisplay(state) {
  if (state?.server && processes(state.name).some(entry => entry.pid === state.server)) try { process.kill(state.server, 'SIGTERM'); } catch { /* gone */ }
}
/** Ends everything of one lab. It only signals processes that carry the lab's name. */
export async function stop(name) {
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    const left = processes(name);
    if (!left.length) break;
    for (const {pid} of left) try { process.kill(pid, signal); } catch { /* gone */ }
    await until(() => !processes(name).length, 3000);
  }
}
export async function remove(name) { await stop(name); rmSync(paths(name).dir, {recursive: true, force: true, maxRetries: 10, retryDelay: 100}); }

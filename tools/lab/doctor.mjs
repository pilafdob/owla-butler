// Says what this computer still needs for the lab, and for a live test in WSL.
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, readdirSync, realpathSync} from 'node:fs';
import {homedir, release as kernel} from 'node:os';
import {join} from 'node:path';
import {LAB, REPO, WSL, obsidian} from './instance.mjs';
import {browser} from './driver.mjs';

const PLAYWRIGHT = '1.63.0';
const has = command => (process.env.PATH ?? '').split(':').map(dir => join(dir, command)).find(file => existsSync(file));

export async function doctor({fix}) {
  let missing = 0;
  const say = (ok, what, how = '') => { if (ok === false) missing++; console.log(`${ok === null ? 'note   ' : ok ? 'ok     ' : 'MISSING'} ${what}${how && ok !== true ? '\n        ' + how : ''}`); return ok; };
  let system = 'Linux'; try { system = /^PRETTY_NAME="?([^"\n]*)/m.exec(readFileSync('/etc/os-release', 'utf8'))[1]; } catch { /* unknown */ }
  say(true, `${system}, kernel ${kernel()}${WSL ? ', in WSL' : ''}`);
  if (WSL && !/WSL2/i.test(kernel())) say(false, 'WSL 2', 'This looks like WSL 1, which cannot run Obsidian. In a Windows terminal: wsl --set-version <name> 2');
  const node = Number(process.versions.node.split('.')[0]);
  say(node >= 22, 'Node.js ' + process.versions.node, 'The lab needs version 22 or newer.');
  const packages = [['git', 'git'], ['curl', 'curl'], ['dpkg-deb', 'dpkg'], ['Xvfb', 'xvfb']].filter(([command]) => !say(!!has(command), command)).map(([, name]) => name);

  const found = () => { try { return !!browser(); } catch { return false; } };
  if (!found() && fix) {
    mkdirSync(join(LAB, 'tools'), {recursive: true});
    execFileSync('npm', ['install', '--prefix', join(LAB, 'tools'), '--no-audit', '--no-fund', '--loglevel=error', 'playwright-core@' + PLAYWRIGHT], {stdio: 'inherit'});
  }
  say(found(), 'Playwright', 'npm run lab doctor -- --fix puts its small package without a browser into ' + join(LAB, 'tools'));

  let binary = '';
  try { binary = obsidian(); } catch (error) { say(false, 'Obsidian', error.message.split('\n')[0]); }
  if (binary) {
    say(true, 'Obsidian in ' + binary);
    const gone = [...new Set(spawnSync('ldd', [binary], {encoding: 'utf8'}).stdout?.match(/\S+(?= => not found)/g) ?? [])];
    if (gone.length) {
      say(false, 'Linux libraries for Obsidian: ' + gone.join(' '));
      // Ubuntu 24.04 and Debian 13 renamed some of these with t64 at the end; apt still finds the old names for most.
      const modern = spawnSync('apt-cache', ['show', 'libasound2t64'], {stdio: 'ignore'}).status === 0 ? 't64' : '';
      packages.push('libgtk-3-0' + modern, 'libnss3', 'libgbm1', 'libasound2' + modern, 'libxss1', 'libnotify4', 'libsecret-1-0');
    }
  }
  if (packages.length) console.log(`\nInstall what is missing with your password:\n  sudo apt-get update && sudo apt-get install -y ${packages.join(' ')}\n`);

  if (!WSL) { say(null, 'Live tests with real programs run only in WSL on a Windows PC.'); return missing ? 1 : 0; }
  say(process.env.DISPLAY ? true : null, 'Linux windows on the Windows desktop', 'Only needed for live --window. In a Windows terminal: wsl --update');
  // The folders OWLA looks in. The PATH of this terminal does not count, because a desktop app does not get it.
  const nvm = join(homedir(), '.nvm/versions/node');
  const folders = ['/usr/bin', '/usr/local/bin', ...['.local/bin', '.npm-global/bin', '.opencode/bin'].map(dir => join(homedir(), dir)), ...(existsSync(nvm) ? readdirSync(nvm).map(version => join(nvm, version, 'bin')) : [])];
  for (const [id, command] of [['codex', 'codex'], ['claude', 'claude'], ['gemini', 'agy'], ['opencode', 'opencode'], ['hermes', 'hermes']]) {
    const file = folders.map(dir => join(dir, command)).find(one => existsSync(one));
    const windows = file && realpathSync(file).startsWith('/mnt/');
    say(file && !windows ? true : null, `${id} in WSL${file ? ': ' + file : ''}`, windows ? 'This is the Windows program. A Linux live test needs one installed in WSL.' : 'Not installed. A live test of it needs it installed and signed in here, in WSL itself.');
  }
  console.log('\nWhether a program is signed in shows only when OWLA connects to it.');
  return missing ? 1 : 0;
}

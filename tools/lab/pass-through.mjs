// Lets OWLA in WSL talk to Codex or Claude Code that is installed and signed in on Windows.
// For debugging only: it exercises the Windows program, so no run with it is a Linux live test.
//
// This file has two halves. In WSL it writes one small command per program. That command starts this same file
// with the Windows Node.js, and there it starts the real program and passes its input and output on.
// Sign-ins stay on Windows and are never read or copied.
import {spawn, spawnSync} from 'node:child_process';
import {chmodSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {pathToFileURL} from 'node:url';

export const PASSED = ['codex', 'claude'];
const quote = text => "'" + text.replaceAll("'", "'\\''") + "'";

/** Changes the paths of the lab's folder inside one value: whole strings only, never text that mentions a path. */
export function translate(value, linux, windows, toWindows) {
  if (Array.isArray(value)) return value.map(one => translate(one, linux, windows, toWindows));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, translate(one, linux, windows, toWindows)]));
  if (typeof value !== 'string' || value.includes('\n')) return value;
  const inside = (base, mark) => value === base || value.toLowerCase().startsWith((base + mark).toLowerCase());
  if (toWindows) return inside(linux, '/') ? windows + value.slice(linux.length).replaceAll('/', '\\') : value;
  return inside(windows, '\\') ? linux + value.slice(windows.length).replaceAll('\\', '/') : value;
}

/** WSL half. The bridge on Windows says where Node.js and this file are. */
export function writePassThrough(at) {
  const {OWLA_LAB_WINDOWS_NODE: node, OWLA_LAB_WINDOWS_RELAY: relay, OWLA_LAB_SHARE: share, WSL_DISTRO_NAME: distro} = process.env;
  if (!node || !relay || !share || !distro) throw Error('Pass-through works only when you run the lab from Windows: npm run lab live -- --pass-through');
  const windows = `\\\\wsl.localhost\\${distro}${at.dir.replaceAll('/', '\\')}`;
  for (const command of ['codex', 'claude', 'agy', 'opencode', 'hermes']) {
    const file = join(at.bin, command);
    writeFileSync(file, '#!/bin/bash\n' + (PASSED.includes(command)
      // Obsidian outlives the terminal that started it, and with it the terminal's way to Windows. The first process keeps its own.
      ? `[ -S "$WSL_INTEROP" ] || export WSL_INTEROP=/run/WSL/1_interop\ncd ${quote(share)}\nargs=$(printf '%s\\0' "$@" | base64 -w0)\nexec ${quote(node)} ${quote(relay)} ${command} ${quote(Buffer.from(JSON.stringify({linux: at.dir, windows})).toString('base64'))} "$args"\n`
      : `echo "Pass-through covers Codex and Claude Code only." >&2\nexit 127\n`));
    chmodSync(file, 0o755);
  }
}

/** Windows half. */
function relay(command, where, encoded) {
  const {linux, windows} = JSON.parse(Buffer.from(where, 'base64')), args = Buffer.from(encoded, 'base64').toString('utf8').split('\0').slice(0, -1);
  const win = process.platform === 'win32';
  // `where` lists the npm shim without an ending first, which Windows cannot start.
  const found = win ? spawnSync('where.exe', [command], {encoding: 'utf8'}).stdout.split(/\r?\n/).find(file => /\.(exe|cmd)$/i.test(file)) : process.env.OWLA_LAB_TEST_PROGRAM;
  if (!found) { console.error(`${command} was not found on Windows. Install it there and sign in.`); process.exit(127); }
  // cmd.exe cannot work in a \\wsl.localhost folder, so the program gets an empty one on the Windows drive.
  const cwd = join(process.env.LOCALAPPDATA || homedir(), 'owla-lab', 'pass-through');
  mkdirSync(cwd, {recursive: true});
  const mapped = args.map(arg => {
    const setting = /^([\w.]+=)(".*")$/.exec(arg);
    if (setting) try { return setting[1] + JSON.stringify(translate(JSON.parse(setting[2]), linux, windows, true)); } catch { /* not JSON */ }
    return translate(arg, linux, windows, true);
  });
  // OWLA hides API keys from the programs it starts, so that they use the plan someone signed in to. The same applies here.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(CODEX_HOME|CLAUDE_CONFIG_DIR)$/i.test(key) || !/API_?KEY|TOKEN|SECRET|PASSWORD|^(ANTHROPIC|OPENAI|CLAUDE|CODEX)_/i.test(key)));
  // cmd.exe cannot carry the line breaks in OWLA's instructions, so an npm shim is replaced by the file it starts.
  let program = found, first = [];
  if (/\.cmd$/i.test(found)) {
    const target = /"(?:%~dp0|%dp0%)\\?([^"%]+\.(js|exe))"\s+(?:%\*)/i.exec(readFileSync(found, 'utf8'));
    if (!target) { console.error('The lab cannot start this kind of command file: ' + found); process.exit(127); }
    const file = join(dirname(found), target[1]);
    if (/js/i.test(target[2])) { program = process.execPath; first = [file]; } else program = file;
  }
  const child = spawn(program, [...first, ...mapped], {cwd, env, windowsHide: true});
  const lines = (from, to, toWindows) => {
    let rest = '';
    from.setEncoding('utf8');
    from.on('data', part => {
      const all = (rest + part).split('\n');
      rest = all.pop();
      for (const line of all) { let out = line; if (line.startsWith('{')) try { out = JSON.stringify(translate(JSON.parse(line), linux, windows, toWindows)); } catch { /* passed on as it is */ } to.write(out + '\n'); }
    });
    from.on('end', () => { if (rest) to.write(rest); if (to === child.stdin) to.end(); });
  };
  lines(process.stdin, child.stdin, true);
  lines(child.stdout, process.stdout, false);
  child.stderr.pipe(process.stderr);
  child.stdin.on('error', () => {});
  child.on('error', error => { console.error(error.message); process.exit(127); });
  child.on('close', code => { process.exitCode = code ?? 1; process.stdin.destroy(); });
  const end = () => { if (win) spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {stdio: 'ignore'}); else child.kill('SIGKILL'); };
  // When the WSL side is ended, only its closed pipes show it here, and nothing of the program may stay on Windows.
  // For Codex's server a closed input is the end. Claude Code may still be writing its answer then, and the output tells.
  if (args.includes('app-server')) process.stdin.on('close', () => { const timer = setTimeout(end, 2000); child.on('close', () => clearTimeout(timer)); if (child.exitCode !== null) clearTimeout(timer); });
  process.stdout.on('error', () => { end(); process.exit(1); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && PASSED.includes(process.argv[2])) relay(...process.argv.slice(2));

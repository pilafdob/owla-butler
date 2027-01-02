// Runs the lab in WSL from a Windows checkout. `npm run lab …` on Windows copies the current files into WSL and runs
// the same command there, so nobody has to keep a second checkout up to date.
// It writes only to %LOCALAPPDATA%\owla-lab on Windows and ~/.owla-lab in WSL. Git's own index and branches stay as they are.
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = resolve(HERE, '../..');
const SHARE = join(process.env.LOCALAPPDATA || homedir(), 'owla-lab');
const FILES = 'refs/owla-lab/files';
const RESEND = 75;

// One script does what must happen before Node.js is there. PATH loses the Windows folders WSL adds: npm from there
// would be the Windows one, and so would codex.
const ENTER = `#!/bin/bash
set -eu
share=$1 command=$2 lab="$HOME/.owla-lab"
mkdir -p "$lab"
PATH=$(printf %s "$PATH" | tr ':' '\\n' | grep -v '^/mnt/' | paste -sd:)
export PATH="$lab/node/bin:$PATH"
newest=$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1 || true)
[ -z "$newest" ] || PATH="$PATH:$newest"
for tool in git curl dpkg-deb; do
  command -v $tool >/dev/null || { echo "WSL has no $tool. In WSL, run: sudo apt-get update && sudo apt-get install -y git curl xvfb" >&2; exit 1; }
done
good() { [ "$(node -p 'Number(process.versions.node.split(".")[0]) >= 22' 2>/dev/null)" = true ]; }
if ! good; then
  [ -z "$newest" ] || PATH="$newest:$PATH"
  if ! good; then
    case $(uname -m) in aarch64) arch=arm64;; *) arch=x64;; esac
    echo "WSL has no Node.js 22 or newer. Putting one in $lab/node"
    part=$(mktemp -d "$lab/new-XXXXXX")
    from=https://nodejs.org/dist/latest-v22.x
    curl -fsSL "$from/SHASUMS256.txt" -o "$part/sums"
    file=$(grep -o "node-v[0-9.]*-linux-$arch.tar.gz" "$part/sums" | head -1)
    curl -fsSL "$from/$file" -o "$part/$file"
    (cd "$part" && grep " $file\\$" sums | sha256sum --check --quiet)
    mkdir "$part/node" && tar -xzf "$part/$file" -C "$part/node" --strip-components=1
    rm -rf "$lab/node" && mv "$part/node" "$lab/node" && rm -rf "$part"
    hash -r
  fi
fi
source="$lab/source"
if [ ! -d "$source/.git" ]; then
  git init --quiet "$source"
  git -C "$source" remote add origin https://github.com/pilafdob/owla-butler
fi
cd "$source"
if ! git fetch --quiet --force "$share/files.bundle" '+${FILES}:${FILES}' '+refs/heads/*:refs/remotes/windows/*' 2>"$lab/fetch.log"; then
  # A shorter bundle needs commits that an earlier one brought.
  [ "\${3:-}" = full ] && { cat "$lab/fetch.log" >&2; exit 1; }
  exit ${RESEND}
fi
git checkout --quiet --force --detach ${FILES}
# Files that were deleted on Windows go here too; ignored ones, such as node_modules, stay.
git clean -fdq
lock=$(sha256sum package-lock.json | cut -d' ' -f1)
if [ "$(cat "$lab/installed" 2>/dev/null || true)" != "$lock" ]; then
  echo "Installing the packages in WSL"
  npm ci --no-audit --no-fund --loglevel=error
  echo "$lock" > "$lab/installed"
fi
exec node tools/lab/lab.mjs --from-windows "$command"
`;
// WSL shuts down when no Windows program uses it, and Obsidian would go with it.
const KEEP = `#!/bin/bash
sleep 2
while pgrep -f "$HOME/.owla-lab/data/run/.*/home/.config/obsidian" >/dev/null; do sleep 5; done
`;

const distro = process.env.OWLA_LAB_DISTRO ? ['-d', process.env.OWLA_LAB_DISTRO] : [];
const WSL = process.env.OWLA_LAB_WSL || 'wsl.exe';
/** On Windows, or with a stand-in for wsl.exe in OWLA_LAB_WSL, which is how the bridge itself is tested on Linux. */
export const needsBridge = process.platform === 'win32' || !!process.env.OWLA_LAB_WSL;

/** Where a Windows path is in WSL. wslpath takes slashes, which need no quoting on the way. */
const seen = new Map();
function inWsl(path) {
  if (!seen.has(path)) {
    const made = spawnSync(WSL, [...distro, '--exec', 'wslpath', '-a', '-u', path.replaceAll('\\', '/')], {encoding: 'utf8', windowsHide: true});
    if (made.error || made.status !== 0 || !made.stdout.startsWith('/')) throw Error('WSL does not answer. The lab needs WSL 2 with a Linux system such as Ubuntu: in a Windows terminal run "wsl --install", restart, and open Ubuntu once. If you have several, name one in OWLA_LAB_DISTRO.');
    seen.set(path, made.stdout.trim());
  }
  return seen.get(path);
}

const git = (args, env = {}) => execFileSync('git', args, {cwd: REPO, encoding: 'utf8', env: {...process.env, ...env}, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true}).trim();
/** Packs the branches and the files as they are now, new ones included and ignored ones left out. Only what WSL lacks, unless `full`. */
function pack(full) {
  const index = join(SHARE, 'index'), sent = join(SHARE, 'sent'), who = {GIT_INDEX_FILE: index};
  for (const role of ['AUTHOR', 'COMMITTER']) Object.assign(who, {[`GIT_${role}_NAME`]: 'OWLA lab', [`GIT_${role}_EMAIL`]: 'lab@localhost', [`GIT_${role}_DATE`]: '2000-01-01T00:00:00Z'});
  rmSync(index, {force: true});
  // Git cannot pack the history of a shallow clone, so WSL then gets the files alone.
  const shallow = git(['rev-parse', '--is-shallow-repository']) === 'true';
  git(['read-tree', 'HEAD'], who);
  git(['add', '--all'], who);
  const commit = git(['commit-tree', git(['write-tree'], who), ...(shallow ? [] : ['-p', 'HEAD']), '-m', 'The files on Windows'], who);
  git(['update-ref', FILES, commit]);
  const bundle = join(SHARE, 'files.bundle'), state = git(['for-each-ref', '--format=%(objectname) %(refname)', 'refs/heads', FILES]);
  const before = !full && existsSync(sent) ? readFileSync(sent, 'utf8') : '';
  if (before === state && existsSync(bundle)) return {full: false, done: () => {}};
  let last = before.split('\n').find(line => line.endsWith(' ' + FILES))?.split(' ')[0];
  if (last === commit) last = '';
  if (last) try { git(['cat-file', '-e', last]); } catch { last = ''; }
  git(['bundle', 'create', '--quiet', bundle, FILES, ...(shallow ? [] : ['--branches']), ...(last ? ['^' + last] : [])]);
  return {full: !last, done: () => writeFileSync(sent, state)};
}

/** Runs one lab command in WSL and returns its exit code. */
export function cross(words) {
  mkdirSync(join(SHARE, 'out'), {recursive: true});
  const share = inWsl(SHARE), relay = join(SHARE, 'pass-through.mjs');
  writeFileSync(join(SHARE, 'enter.sh'), ENTER);
  writeFileSync(join(SHARE, 'keep.sh'), KEEP);
  copyFileSync(join(HERE, 'pass-through.mjs'), relay);
  // Arguments travel as one word: quotes and backslashes do not survive wsl.exe unharmed.
  const command = Buffer.from(JSON.stringify({words, env: {
    OWLA_LAB_SHARE: share, OWLA_LAB_SHARE_WINDOWS: SHARE, OWLA_LAB_WINDOWS_NODE: inWsl(process.execPath), OWLA_LAB_WINDOWS_RELAY: relay,
    ...Object.fromEntries(['OWLA_LAB_OBSIDIAN', 'OWLA_LAB_PROVIDERS', 'OWLA_LAB_DEBUG'].flatMap(key => process.env[key] ? [[key, process.env[key]]] : [])),
  }})).toString('base64');
  let status;
  for (const again of [false, true]) {
    const files = pack(again);
    status = spawnSync(WSL, [...distro, '--exec', 'bash', share + '/enter.sh', share, command, files.full ? 'full' : 'part'], {stdio: 'inherit'}).status ?? 1;
    if (status !== RESEND) { files.done(); break; }
  }
  if (['start', 'resume', 'live'].includes(words.find(word => !word.startsWith('-'))))
    spawn(WSL, [...distro, '--exec', 'bash', share + '/keep.sh'], {detached: true, stdio: 'ignore', windowsHide: true}).unref();
  return status;
}

/** WSL half: takes over what `cross` sent. */
export function arrive(command) {
  const {words, env} = JSON.parse(Buffer.from(command, 'base64'));
  Object.assign(process.env, env);
  process.argv.splice(2, Infinity, ...words);
}

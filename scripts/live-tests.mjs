// The live test record of a stable release. A stable release must have been
// tried in a running Obsidian on every supported platform, with the exact
// files that are published. release.yml runs this for the tag, so a missing or
// incomplete live-tests/<version>.json stops the release before a draft exists.
// The script can check the record, not that the test really took place: only
// write down what was done. Dev prereleases need no live test.
//
// Usage (after npm run build):
//   node scripts/live-tests.mjs              check the record of the manifest version
//   node scripts/live-tests.mjs --template   print an empty record for the built files
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Every platform README.md names as supported. A test compares the two. */
export const PLATFORMS = ['macos', 'windows', 'linux'];
export const FILES = ['main.js', 'manifest.json', 'styles.css'];
/** What a live test covers on each platform. All of it must pass. */
export const CHECKS = {
  install: 'The exact release files were installed in a disposable vault, and that version ran',
  update: 'Updating from the current public version kept the settings, saved chats and Undo',
  provider: 'A real provider connected, used a vault tool, was stopped during a reply and answered again',
  edits: 'Accept, Decline and Undo worked, also on a note with Windows line endings',
  changedNote: 'A note that was changed or renamed while an edit waited kept its text',
  excluded: 'A note in an excluded folder was not read',
  restart: 'Saved chats were there after Obsidian was restarted',
  layout: 'The sidebar fits at 240, 280, 360 and 600 px in light and dark',
  shutdown: 'No OWLA process was left after the plugin was turned off and after Obsidian quit',
};

const text = value => typeof value === 'string' && value.trim() !== '';

/** The problems that keep a version from being released; empty when every platform was tested. */
export function liveTestProblems({ record, version, hashes, testing, platforms = PLATFORMS }) {
  if (!record || typeof record !== 'object') return [`there is no readable live-tests/${version}.json`];
  const problems = [];
  if (record.version !== version) problems.push(`the record is for version ${record.version}, not ${version}`);
  for (const file of FILES) if (record.files?.[file] !== hashes[file]) problems.push(`${file} is not the file that was tested`);
  const headings = testing.split(/\r?\n/).filter(line => /^#{2,3} /.test(line)).map(line => line.replace(/^#+ /, '').trim());
  for (const platform of platforms) {
    const run = record.platforms?.[platform];
    if (!run) { problems.push(`${platform}: no live test`); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(run.date ?? '')) problems.push(`${platform}: date is missing`);
    for (const field of ['system', 'obsidian', 'tester']) if (!text(run[field])) problems.push(`${platform}: ${field} is missing`);
    if (!Array.isArray(run.providers) || !run.providers.length || !run.providers.every(text)) problems.push(`${platform}: no real provider is named`);
    if (!headings.includes(run.evidence)) problems.push(`${platform}: evidence must be the heading of a section in TESTING.md`);
    for (const check of Object.keys(CHECKS)) if (run.checks?.[check] !== 'pass') problems.push(`${platform}: ${check} is ${run.checks?.[check] ?? 'missing'}, not pass`);
  }
  return problems;
}

export function template(version, hashes, platforms = PLATFORMS) {
  const run = () => ({ date: '', system: '', obsidian: '', tester: '', providers: [], evidence: '', checks: Object.fromEntries(Object.keys(CHECKS).map(check => [check, 'not run'])) });
  return { version, files: hashes, platforms: Object.fromEntries(platforms.map(platform => [platform, run()])) };
}

function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const read = path => readFileSync(resolve(root, path), 'utf8');
  const { version } = JSON.parse(read('manifest.json'));
  const tag = process.env.RELEASE_TAG || version;
  if (/^\d+\.\d+\.\d+-dev(\.\d+)?$/.test(tag)) { console.log(`${tag} is a dev prerelease: no live test needed.`); return; }
  const hashes = Object.fromEntries(FILES.map(file => [file, createHash('sha256').update(readFileSync(resolve(root, file))).digest('hex')]));
  if (process.argv[2] === '--template') { console.log(JSON.stringify(template(version, hashes), null, 2)); return; }
  const path = `live-tests/${version}.json`;
  let record = null;
  if (existsSync(resolve(root, path))) try { record = JSON.parse(read(path)); } catch { /* reported as unreadable */ }
  const problems = liveTestProblems({ record, version, hashes, testing: read('TESTING.md') });
  if (tag !== version) problems.unshift(`tag ${tag} does not match the manifest version ${version}`);
  if (problems.length) {
    console.error(`${tag} must not be released: a stable release needs a live test in Obsidian on ${PLATFORMS.join(', ')} (live-tests/README.md).\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`Live tests recorded for ${version} on ${PLATFORMS.join(', ')}, with the files of this build.`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();

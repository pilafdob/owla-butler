// Runs the lab tests. Every test gets its own Obsidian, vault and stand-ins, so none can spoil the next.
import {execFileSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {REPO, alive, build, create, launch, obsidian, processes, providerProcesses, readState, remove, until} from './instance.mjs';
import {PANE, connect, plain, prepare} from './driver.mjs';
import {bundle, deliver} from './report.mjs';

const all = [];
/**
 * Registers a test. Options:
 *  - `knownLimit`: why it is expected to fail. It is reported as known, and as a failure once it starts to pass.
 *  - `errors`: patterns of console errors the test causes on purpose.
 *  - `provider`, `prefs`, `vault`: how the lab starts.
 *  - `leftovers: false`: skip the check for provider processes after quitting.
 */
export function test(name, options, body) { if (!body) [options, body] = [{}, options]; all.push({name, ...options, body}); }
export async function load() {
  const dir = join(dirname(fileURLToPath(import.meta.url)), 'tests');
  for (const file of readdirSync(dir).filter(name => name.endsWith('.mjs')).sort()) await import(pathToFileURL(join(dir, file)));
  return all;
}

/** Quits Obsidian as a person would and returns the provider processes that are still there afterwards. */
export async function quit(lab, {force = false, grace = 4000} = {}) {
  const {pid} = readState(lab.name);
  if (force) process.kill(pid, 'SIGKILL');
  else await lab.page.evaluate(() => { setTimeout(() => window.require('electron').remote.app.quit(), 50); }).catch(() => {});
  if (!await until(() => !alive(pid), 10000)) throw Error('Obsidian did not quit within 10 s.');
  await until(() => !providerProcesses(lab.name).length, grace);
  return providerProcesses(lab.name);
}
export const describe = list => list.map(entry => `${entry.pid} ${entry.command.slice(0, 140)}`).join('\n');

export const undoEdit = async lab => {
  await lab.page.locator(PANE + ' [aria-label^="Undo the accepted"]').last().click();
  const confirm = lab.page.locator('.modal button', {hasText: 'Undo'}).last();
  await lab.wait(300);
  if (await confirm.isVisible()) await confirm.click();
};

let counter = 0;
async function runOne(one, from) {
  const name = `test-${process.pid}-${++counter}`, started = Date.now();
  let lab, error, report;
  try {
    await create(name, {from, vault: one.vault});
    await launch(name);
    lab = await connect(name);
    await prepare(lab, {provider: one.provider, prefs: one.prefs});
    await one.body(lab);
    if (alive(readState(name).pid)) {
      const errors = (await lab.errors()).filter(text => !one.errors?.some(rule => rule.test(text)));
      if (errors.length) throw Error('Console errors:\n' + errors.join('\n'));
    }
  } catch (problem) { error = problem; }
  if (error && lab) report = await bundle(lab, one.name, {error}).catch(problem => 'no report: ' + problem.message);
  if (!error && lab && one.leftovers !== false && alive(readState(name).pid)) {
    try { const left = await quit(lab); if (left.length) throw Error('Provider processes left after quitting:\n' + describe(left)); }
    catch (problem) { error = problem; }
  }
  await lab?.close().catch(() => {});
  await remove(name);
  if (error) error.message = plain(lab ? lab.map(error.message) : error.message);
  return {name: one.name, ok: !error, error, report, seconds: (Date.now() - started) / 1000, knownLimit: one.knownLimit};
}

async function pool(tasks, jobs, done) {
  const results = [];
  await Promise.all(Array.from({length: Math.min(jobs, tasks.length)}, async () => { while (tasks.length) { const task = tasks.shift(); const result = await task(); results.push(result); done(result); } }));
  return results;
}
export const verdict = result => result.knownLimit ? (result.ok ? 'FIXED' : 'known') : result.ok ? 'ok' : 'FAIL';

export async function select(words) {
  const tests = (await load()).filter(one => !words.length || words.some(word => one.name.toLowerCase().includes(word.toLowerCase())));
  if (!tests.length) throw Error('No test matches: ' + words.join(', '));
  return tests;
}
export async function runTests(words, {jobs = Math.max(1, Math.min(4, availableParallelism() - 1)), repeat = 1, against, ref, quiet} = {}) {
  const tests = await select(words);
  obsidian();
  const from = build(ref), sides = [{label: '', from}];
  if (against) sides.push({label: 'before', from: build(against)});
  const tasks = tests.flatMap(one => sides.flatMap(side => Array.from({length: repeat}, () => async () => ({...await runOne(one, side.from), side: side.label}))));
  const results = await pool(tasks, jobs, result => {
    if (quiet) return;
    console.log(`${verdict(result).padEnd(5)} ${result.seconds.toFixed(1).padStart(5)} s  ${result.name}${result.side ? `  (${against})` : ''}`);
    if (verdict(result) === 'FAIL') console.log(String(result.error?.message).split('\n').slice(0, 14).map(line => '        ' + line).join('\n') + (result.report ? '\n        report: ' + deliver(result.report) : ''));
    if (verdict(result) === 'known') console.log('        ' + result.knownLimit);
    if (verdict(result) === 'FIXED') console.log('        This known limit now passes. Remove `knownLimit` from the test: ' + result.knownLimit);
  });
  return {tests, results};
}

/** Prints the outcome and returns the exit code. */
export function summary({tests, results}, {against, repeat = 1} = {}) {
  const rate = (name, side) => { const list = results.filter(result => result.name === name && result.side === side); return [list.filter(result => result.ok).length, list.length]; };
  if (against || repeat > 1) {
    console.log('');
    for (const {name} of tests) {
      const [good, count] = rate(name, ''), [before, countBefore] = against ? rate(name, 'before') : [];
      const word = against
        ? good === count ? (before === countBefore ? 'same, passes' : 'FIXED by your change') : before === countBefore ? 'BROKEN by your change' : 'fails on both'
        : good === count ? 'steady' : good ? 'FLAKY' : 'always fails';
      console.log(`${word.padEnd(22)} ${good}/${count}${against ? ` now, ${before}/${countBefore} on ${against}` : ''}  ${name}`);
    }
  }
  const mine = results.filter(result => !result.side), count = kind => mine.filter(result => verdict(result) === kind).length;
  console.log(`\n${count('ok')} passed, ${count('FAIL')} failed, ${count('known')} known limits${count('FIXED') ? `, ${count('FIXED')} known limits now pass` : ''}`);
  return count('FAIL') || count('FIXED') ? 1 : 0;
}

/** Finds the merge that broke a test: halves the first-parent history between a good and a bad commit. */
export async function bisect(word, good, bad = 'HEAD') {
  const tests = await select([word]);
  if (tests.length > 1) throw Error('Name one test. These match:\n' + tests.map(one => one.name).join('\n'));
  const git = (...args) => execFileSync('git', args, {cwd: REPO, encoding: 'utf8'}).trim();
  const passes = async commit => {
    const [result] = (await runTests([tests[0].name], {ref: commit, quiet: true})).results;
    console.log(`${result.ok ? 'passes' : 'fails '}  ${git('log', '-1', '--format=%h %s', commit)}`);
    return result.ok;
  };
  const commits = git('rev-list', '--first-parent', '--reverse', `${good}..${bad}`).split('\n').filter(Boolean);
  if (!commits.length) throw Error(`There are no commits between ${good} and ${bad}.`);
  if (!await passes(good)) throw Error(`The test already fails on ${good}. Choose an older commit.`);
  if (await passes(commits.at(-1))) throw Error(`The test passes on ${bad}.`);
  let low = -1, high = commits.length - 1;
  while (high - low > 1) { const middle = (low + high) >> 1; if (await passes(commits[middle])) low = middle; else high = middle; }
  console.log('\nFirst commit that fails:\n' + git('log', '-1', '--stat=100', '--format=%h %an %ad%n%s', commits[high]));
}

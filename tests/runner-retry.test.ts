import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JavaScript without type declarations
import { classify, decide, githubClient, LIMITS, watch } from '../scripts/runner-retry.mjs';

const NOT_ASSIGNED = 'The job was not acquired by Runner of type hosted even after multiple attempts';
const BY_PERSON = 'The run was canceled by @someone.';
const LOST = 'The hosted runner lost communication with the server.';
const start = Date.parse('2026-12-25T12:00:00Z');
type Job = { id: number; name: string; status: string; conclusion: string | null; created_at: string; steps: { conclusion: string }[]; notes: string[] };
const job = (name: string, over: Partial<Job> = {}): Job => ({ id: name.length, name, status: 'completed', conclusion: 'success', created_at: new Date(start).toISOString(), steps: [{ conclusion: 'success' }], notes: [], ...over });
const unassigned = (name = 'macos') => job(name, { conclusion: 'cancelled', steps: [], notes: [NOT_ASSIGNED] });
const failed = (name = 'windows') => job(name, { conclusion: 'failure', steps: [{ conclusion: 'success' }, { conclusion: 'failure' }], notes: ['Process completed with exit code 1.'] });
const lost = (name = 'macos') => job(name, { conclusion: 'failure', steps: [{ conclusion: 'success' }, { conclusion: 'cancelled' }], notes: [LOST] });
const queued = (name = 'macos') => job(name, { status: 'queued', conclusion: null, steps: [] });
const at = (jobs: Job[], over = {}) => decide({ workflow: 'Check plugin', status: 'completed', attempt: 1, jobs, now: start, ...over });

test('jobs are sorted by what happened to their machine', () => {
  assert.equal(classify(unassigned()), 'unassigned');
  assert.equal(classify(lost()), 'lost');
  assert.equal(classify(failed()), 'failed');
  assert.equal(classify(job('a', { conclusion: 'timed_out' })), 'failed');
  assert.equal(classify(job('a', { conclusion: 'cancelled', steps: [], notes: [BY_PERSON] })), 'stopped');
  assert.equal(classify(job('a', { conclusion: 'cancelled', notes: [BY_PERSON] })), 'stopped');
  assert.equal(classify(job('a', { conclusion: 'cancelled', steps: [], notes: ['Canceling since a higher priority waiting request exists'] })), 'stopped');
});

test('a failed test is never retried, whatever its output says', () => {
  assert.equal(at([failed(), job('linux')]).action, 'done');
  const copied = failed();
  copied.notes.push(LOST);
  assert.equal(at([copied]).action, 'done');
});

test('a missing machine next to a failed test retries only the missing job', () => {
  const mac = unassigned();
  assert.deepEqual(at([failed(), mac]), { action: 'retry-one', id: mac.id, names: ['macos'] });
  assert.equal(at([job('linux'), mac]).action, 'retry-all');
});

test('a run that a person cancelled is left alone', () => {
  assert.equal(at([job('linux', { conclusion: 'cancelled', notes: [BY_PERSON] }), unassigned()]).action, 'done');
});

test('retries end at the limit and are reported', () => {
  assert.equal(at([unassigned()], { attempt: LIMITS.attempts - 1 }).action, 'retry-all');
  assert.deepEqual(at([unassigned()], { attempt: LIMITS.attempts }), { action: 'report', names: ['macos'] });
  assert.equal(at([lost()], { attempt: LIMITS.lostAttempts - 1 }).action, 'retry-all');
  assert.equal(at([lost()], { attempt: LIMITS.lostAttempts }).action, 'report');
});

test('a release that lost its machine halfway is not repeated', () => {
  assert.equal(at([lost('release')], { workflow: 'Release Obsidian plugin' }).action, 'report');
  assert.equal(at([unassigned('release')], { workflow: 'Release Obsidian plugin' }).action, 'retry-all');
});

test('the wait for a machine is stopped only after the limit and when nothing else runs', () => {
  const late = start + LIMITS.queueMinutes * 60_000 + 1;
  const running = job('linux', { status: 'in_progress', conclusion: null });
  assert.equal(at([queued()], { status: 'in_progress', now: late - 2 }).action, 'wait');
  assert.equal(at([queued(), running], { status: 'in_progress', now: late }).action, 'wait');
  assert.equal(at([queued(), job('linux')], { status: 'in_progress', now: late }).action, 'cancel');
});

/** A pretend GitHub: `attempts` lists what the macOS job does in each attempt. */
function pretend(attempts: ('unassigned' | 'success' | 'failed' | 'stuck')[], other: Job = job('linux'), superseded = false) {
  let clock = start, attempt = 1, began = start, stopped = false;
  const calls: string[] = [];
  const next = () => { attempt++; began = clock; stopped = false; };
  const mac = () => {
    const kind = attempts[attempt - 1], created_at = new Date(began).toISOString();
    if (kind === 'stuck') return stopped ? { ...unassigned(), created_at, notes: ['wording we have never seen'] } : { ...queued(), created_at };
    if (clock - began < 15 * 60_000) return { ...queued(), created_at };
    return { ...(kind === 'success' ? job('macos') : kind === 'failed' ? failed('macos') : unassigned()), created_at };
  };
  const github = {
    run: async () => ({ name: 'Check plugin', run_attempt: attempt, status: mac().status === 'completed' ? 'completed' : 'in_progress' }),
    jobs: async () => [other, mac()],
    superseded: async () => superseded,
    cancel: async () => { calls.push('cancel'); stopped = true; },
    retryAll: async () => { calls.push('all'); next(); },
    retryOne: async (id: number) => { calls.push(`one ${id}`); next(); },
    report: async (_run: unknown, names: string[]) => { calls.push(`report ${names.join()}`); },
  };
  return { calls, minutes: () => (clock - start) / 60_000, run: (over = {}) => watch({ github, sleep: async (ms: number) => { clock += ms; }, clock: () => clock, log: () => {}, ...over }) };
}

test('the watcher retries until the job gets a machine, then stops', async () => {
  const p = pretend(['unassigned', 'unassigned', 'success']);
  assert.equal(await p.run(), 'done');
  assert.deepEqual(p.calls, ['all', 'all']);
});

test('the watcher stops at the first real failure after a retry', async () => {
  const p = pretend(['unassigned', 'failed', 'success']);
  assert.equal(await p.run(), 'done');
  assert.deepEqual(p.calls, ['all']);
});

test('the watcher cancels a job that GitHub leaves waiting, once, and retries it', async () => {
  const p = pretend(['stuck', 'success']);
  assert.equal(await p.run(), 'done');
  assert.deepEqual(p.calls, ['cancel', 'all']);
  const mixed = pretend(['stuck', 'success'], failed());
  await mixed.run();
  assert.deepEqual(mixed.calls, ['cancel', `one ${'macos'.length}`]);
});

test('the watcher gives up after the last attempt, within its own time', async () => {
  const p = pretend(Array(9).fill('stuck'));
  assert.equal(await p.run({ deadline: start + 340 * 60_000 }), 'report');
  assert.equal(p.calls.filter(call => call === 'all').length, LIMITS.attempts - 1);
  assert.equal(p.calls.at(-1), 'report macos');
  assert.ok(p.minutes() < 340);
});

test('a run that a newer push replaced is not retried', async () => {
  const p = pretend(['unassigned', 'success'], job('linux'), true);
  assert.equal(await p.run(), 'superseded');
  assert.deepEqual(p.calls, []);
});

test('the report is posted once for each attempt', () => {
  const run = { run_attempt: 6, head_sha: 'abc', name: 'Check plugin', html_url: 'https://example.invalid' };
  const posted = (known: { external_id: string }[]) => {
    const writes: string[][] = [];
    githubClient({ repo: 'o/r', runId: '7', call: (args: string[]) => { if (args.includes('POST')) writes.push(args); return JSON.stringify({ check_runs: known }); } }).report(run, ['macos']);
    return writes.length;
  };
  const warn = console.log;
  console.log = () => {};
  try { assert.equal(posted([]), 1); assert.equal(posted([{ external_id: '7-6' }]), 0); assert.equal(posted([{ external_id: '7-3' }]), 1); }
  finally { console.log = warn; }
});

test('every workflow of this branch is watched, and only trusted code runs', () => {
  const file = readFileSync('.github/workflows/ci-runner-retry.yml', 'utf8');
  for (const name of ['ci', 'dev-branch-guard', 'release', 'dev-sync', 'pages']) {
    const title = /^name: (.+)$/m.exec(readFileSync(`.github/workflows/${name}.yml`, 'utf8'))![1].trim();
    assert.ok(file.includes(`      - ${title}\n`) || file.includes(`      - ${title}\r\n`), title);
  }
  assert.match(file, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
});

// Watches one workflow run and retries only the jobs that GitHub gave no
// machine, or whose machine was lost. Run by .github/workflows/ci-runner-retry.yml.
//
// A job that ran and failed is a result and is never retried here, also not
// together with a lost job: "re-run failed jobs" would repeat it as well, so a
// run that holds both gets its lost jobs re-run one by one.
import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LIMITS = {
  // GitHub normally gives up by itself after 15 minutes. Of 112 macOS jobs that got a machine
  // (December 2026), 35 waited over 10 minutes and one over 30, so a shorter limit would cancel
  // jobs that were about to start. This one is for a job that GitHub leaves waiting.
  queueMinutes: 30,
  // One first try and five retries.
  attempts: 6,
  // A machine lost during a job can be the job's own fault (memory), so that is tried less often.
  lostAttempts: 3,
};

const NOT_ASSIGNED = /was not acquired by Runner/i;
const CANCELLED_HERE = /cancell?ed by @?github-actions/i;
const MACHINE_LOST = /lost communication with the server|hosted runner encountered an error while running your job|runner has received a shutdown signal/i;
// Re-running a release that stopped halfway could leave a second draft.
const NO_RETRY_AFTER_START = ['Release Obsidian plugin'];

/** 'passed', 'open' (still queued or running), 'unassigned', 'lost', 'stopped' (cancelled on purpose) or 'failed'. */
export function classify(job, cancelledHere = false) {
  if (job.status !== 'completed') return 'open';
  if (['success', 'skipped', 'neutral'].includes(job.conclusion)) return 'passed';
  const notes = job.notes ?? [];
  const steps = job.steps ?? [];
  const has = pattern => notes.some(note => pattern.test(note));
  // Our own cancel can also hit a job that got its machine in the last second.
  if (job.conclusion === 'cancelled' && (cancelledHere || has(CANCELLED_HERE))) return 'unassigned';
  // A job carried over from an earlier attempt can come without its notes.
  if (job.conclusion === 'cancelled' && !steps.length && (has(NOT_ASSIGNED) || !notes.length)) return 'unassigned';
  if (!steps.some(step => step.conclusion === 'failure') && has(MACHINE_LOST)) return 'lost';
  return job.conclusion === 'cancelled' ? 'stopped' : 'failed';
}

/** What to do now with a run, given the jobs of its latest attempt. */
export function decide({ workflow, status, attempt, jobs, now, cancelledHere = false }, limits = LIMITS) {
  const kinds = jobs.map(job => ({ job, kind: classify(job, cancelledHere) }));
  const names = list => list.map(({ job }) => job.name);
  if (status !== 'completed') {
    const open = kinds.filter(({ kind }) => kind === 'open');
    const stuck = open.filter(({ job }) => job.status === 'queued' && now - Date.parse(job.created_at) > limits.queueMinutes * 60_000);
    // GitHub can cancel only a whole run. Finished jobs keep their result, so wait until nothing else is running.
    if (stuck.length && stuck.length === open.length) return { action: 'cancel', names: names(stuck) };
    return { action: 'wait', names: names(open) };
  }
  if (kinds.some(({ kind }) => kind === 'stopped')) return { action: 'done', why: 'someone cancelled this run' };
  const missing = kinds.filter(({ kind }) => kind === 'unassigned' || kind === 'lost');
  if (!missing.length) return { action: 'done', why: 'every job ran' };
  const again = missing.filter(({ kind }) => attempt < limits.attempts
    && (kind === 'unassigned' || (attempt < limits.lostAttempts && !NO_RETRY_AFTER_START.includes(workflow))));
  if (!again.length) return { action: 'report', names: names(missing) };
  const onlyRetryable = again.length === missing.length && !kinds.some(({ kind }) => kind === 'failed');
  return onlyRetryable ? { action: 'retry-all', names: names(again) } : { action: 'retry-one', id: again[0].job.id, names: [again[0].job.name] };
}

/** Follows the run until every job has a result, the retries are used up or `deadline` passes. */
export async function watch({ github, sleep, clock = Date.now, log = console.log, deadline = Infinity, limits = LIMITS }) {
  let cancelled = 0;
  while (clock() < deadline) {
    const run = await github.run();
    const jobs = await github.jobs(run.run_attempt, run.status === 'completed');
    const step = decide({ workflow: run.name, status: run.status, attempt: run.run_attempt, jobs, now: clock(), cancelledHere: cancelled === run.run_attempt }, limits);
    if (step.action === 'wait') { await sleep(90_000); continue; }
    if (step.action === 'cancel') {
      if (cancelled !== run.run_attempt) {
        log(`No machine for ${step.names.join(', ')} within ${limits.queueMinutes} minutes (attempt ${run.run_attempt}): stopping the wait.`);
        cancelled = run.run_attempt;
        await github.cancel();
      }
      await sleep(30_000);
      continue;
    }
    if (step.action !== 'done' && await github.superseded(run)) { log('Not retried: a newer run of this workflow replaced it.'); return 'superseded'; }
    if (step.action === 'done') { log(`Nothing to retry: ${step.why}.`); return 'done'; }
    if (step.action === 'report') { log(`Out of retries: ${step.names.join(', ')}.`); await github.report(run, step.names); return 'report'; }
    log(`Attempt ${run.run_attempt} had no working machine for ${step.names.join(', ')}: retrying only that.`);
    await (step.action === 'retry-all' ? github.retryAll() : github.retryOne(step.id));
    // The run still shows its old attempt for a moment. Without this wait, one loss could be retried twice.
    for (let tries = 0; ; tries++) {
      await sleep(10_000);
      if ((await github.run()).run_attempt > run.run_attempt) break;
      if (tries === 30) throw Error('GitHub accepted the retry but did not start a new attempt.');
    }
  }
  log('Stopped watching: the time for this watcher is used up.');
  return 'deadline';
}

export function githubClient({ repo, runId, call }) {
  const base = `repos/${repo}`;
  const get = path => JSON.parse(call(['api', `${base}/${path}`]));
  const post = (path, args = []) => call(['api', '-X', 'POST', `${base}/${path}`, ...args]);
  return {
    run: () => get(`actions/runs/${runId}`),
    jobs: (attempt, withNotes) => get(`actions/runs/${runId}/attempts/${attempt}/jobs?per_page=100`).jobs.map(job => ({
      ...job,
      notes: withNotes && ['failure', 'cancelled'].includes(job.conclusion)
        ? get(`check-runs/${job.id}/annotations?per_page=100`).filter(note => note.annotation_level === 'failure').map(note => note.message)
        : [],
    })),
    superseded: run => {
      const query = new URLSearchParams({ branch: run.head_branch ?? '', event: run.event, per_page: '1' });
      const newest = get(`actions/workflows/${run.workflow_id}/runs?${query}`).workflow_runs[0];
      return Boolean(newest && newest.run_number > run.run_number && newest.head_sha !== run.head_sha);
    },
    cancel: () => post(`actions/runs/${runId}/cancel`),
    retryAll: () => post(`actions/runs/${runId}/rerun-failed-jobs`),
    retryOne: id => post(`actions/jobs/${id}/rerun`),
    report: (run, names) => {
      const id = `${runId}-${run.run_attempt}`;
      const known = get(`commits/${run.head_sha}/check-runs?check_name=Runner%20unavailable&filter=all&per_page=100`).check_runs;
      if (known.some(check => check.external_id === id)) return;
      const summary = `GitHub had no working machine for: ${names.join(', ')}, after ${run.run_attempt} attempts of "${run.name}" (${run.html_url}). These jobs did not finish on this commit: this is not a pass and not a test failure. Re-run the failed jobs when machines are available.`;
      post('check-runs', ['-f', 'name=Runner unavailable', '-f', `head_sha=${run.head_sha}`, '-f', `external_id=${id}`, '-f', 'status=completed', '-f', 'conclusion=neutral',
        '-f', 'output[title]=Not run: no machine from GitHub', '-f', `output[summary]=${summary}`]);
      console.log(`::warning::${summary}`);
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { REPO: repo, RUN_ID: runId } = process.env;
  if (!repo || !/^\d+$/.test(runId ?? '')) throw Error('REPO and RUN_ID are required.');
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const pause = new Int32Array(new SharedArrayBuffer(4));
  // One failed request must not end the watch; a request that keeps failing should.
  const call = args => {
    for (let tries = 1; ; tries++) {
      try { return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); }
      catch (error) {
        // Never repeat a write: GitHub may have accepted it.
        if (tries === 4 || args.includes('POST')) throw error;
        Atomics.wait(pause, 0, 0, tries * 15_000);
      }
    }
  };
  const lines = [];
  const log = line => { console.log(line); lines.push(line); };
  // A rejected watch ends the process with an error, so the workflow run turns red.
  void watch({ github: githubClient({ repo, runId, call }), sleep, log, deadline: Date.now() + 340 * 60_000 })
    .finally(() => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n\n') + '\n'); });
}

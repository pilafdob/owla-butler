// Dev-release verification and changelog for the Developer-Prerelease branch.
// Run by .github/workflows/dev-publish.yml and release.yml after the release
// gates, with RELEASE_TAG set and origin/main fetched (full history).
// "node scripts/dev-release.mjs --plan" only says whether the newest entry of
// DEV-CHANGELOG.md is a build that still has to be published.
//
// Branch rules (CONTRIBUTING.md, "Developer-Prerelease branch"):
// - The branch has main's features plus dev flags. It receives merges from
//   main, and from release candidate branches named <version>-RC (for
//   example 5.0.0-RC) so a candidate ships as a dev prerelease before it is
//   merged into main; nothing is cherry-picked. A direct commit may touch only
//   dev-flag code, release tooling and documentation (DEV_ONLY), plus the
//   version fields of the version files (a version-only bump). A merge may not
//   change files main did not change, so feature code cannot ride in on one.
// - The version is main's, or a newer one set here by a version-only commit,
//   because main is bumped only in its release commit.
// - Tags are <version>-dev, or <version>-dev.<n> (n >= 2) for a further build.
// - Every release is a prerelease, never "latest" (release.yml).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { releaseSection } from './release-notes.mjs';

/** Commits on the branch's first-parent line after this one are checked (earlier history predates the rule). */
// Moved to the merge of main after OWLA-RC was retired; earlier merges came from OWLA-RC.
// Then moved to 6ef40d8, the merge of pull request #19: it changed only workflow files
// (allowed as a direct commit), but as a pull-request merge it failed the main-only merge rule.
export const RULES_BASELINE = '6ef40d81928a7569e0249da7026230459d27c7ae';
/** Paths a direct commit on Developer-Prerelease may touch: dev flags, release tooling, docs. */
export const DEV_ONLY = [
  /^src\/dev-[^/]+\.ts$/,
  /^tests\/dev-[^/]+\.test\.ts$/,
  /^tests\/developer-mode\.test\.ts$/,
  /^scripts\/dev-release\.mjs$/,
  /^\.github\/workflows\/[^/]+\.ya?ml$/,
  /^audits\//,
  /^(CONTRIBUTING|CHANGELOG|DEV-CHANGELOG|README)\.md$/,
  /^\.gitignore$/,
];
/**
 * Dev build entries live in DEV-CHANGELOG.md. After this commit (the last dev
 * changelog written into CHANGELOG.md), a direct commit may change CHANGELOG.md
 * only back to main's copy, so a merge of main never conflicts on it.
 */
export const CHANGELOG_RULE_FROM = '01e559158b2fc9cd6fb04d7be764b9220c8bdf02';
/** Release candidate branches that may be merged here before they reach main. */
export const RC_BRANCH = /^\d+\.\d+\.\d+-RC$/;
export const STABLE_LINE = 'Dev build of `main` at its current stable version. It may include changes made on `main` since that release.';
/** Files whose version fields a direct commit may change (and nothing else in them). */
export const VERSION_FILES = ['manifest.json', 'package.json', 'package-lock.json', 'versions.json'];

/** True when `after` differs from `before` only in version fields (versions.json may only gain entries). */
export function versionOnlyChange(path, before, after) {
  let a, b;
  try { a = JSON.parse(before); b = JSON.parse(after); } catch { return false; }
  if (path === 'versions.json') return Object.entries(a).every(([key, value]) => b[key] === value);
  const strip = json => {
    const copy = structuredClone(json);
    delete copy.version;
    if (path === 'package-lock.json' && copy.packages?.['']) delete copy.packages[''].version;
    return copy;
  };
  return isDeepStrictEqual(strip(a), strip(b));
}

export function parseDevTag(tag) {
  const match = /^(\d+\.\d+\.\d+)-dev(?:\.([2-9]|[1-9]\d+))?$/.exec(tag);
  return match ? { base: match[1], build: match[2] ?? '1' } : null;
}
export function compareVersions(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}
/** The newest build in DEV-CHANGELOG.md: the first "### <tag>" under "## Dev builds". */
export function newestEntry(log) {
  const lines = log.replace(/\r\n/g, '\n').split('\n');
  const from = lines.indexOf('## Dev builds');
  const start = from < 0 ? -1 : lines.findIndex((line, i) => i > from && line.startsWith('### '));
  if (start < 0) return null;
  let end = lines.findIndex((line, i) => i > start && /^#{1,3} /.test(line));
  if (end < 0) end = lines.length;
  return { tag: lines[start].slice(4).trim(), body: lines.slice(start + 1, end).join('\n').trim() };
}

/**
 * Whether the newest entry is a build to publish. Adding an entry is the
 * request to publish; a tag that exists already means there is nothing to do.
 * Throws when an unpublished entry breaks a rule, so nothing is published.
 */
export function publishPlan({ log, tags, version }) {
  const entry = newestEntry(log);
  assert.ok(entry, 'DEV-CHANGELOG.md has no build under "## Dev builds"');
  const { tag, body } = entry;
  if (tags.includes(tag)) return { tag, publish: false };
  const parsed = parseDevTag(tag);
  assert.ok(parsed, `the newest entry "${tag}" is not a dev tag (<version>-dev or <version>-dev.<n>)`);
  assert.equal(parsed.base, version, `the newest entry ${tag} does not match the manifest version ${version}`);
  const newest = Math.max(0, ...tags.map(parseDevTag).filter(other => other?.base === version).map(other => Number(other.build)));
  assert.equal(Number(parsed.build), newest + 1, `${tag} does not follow the newest published build (${newest || 'none'}) of ${version}`);
  assert.match(body, /^Not tested live:/m, `the entry for ${tag} needs a line that starts with "Not tested live:"`);
  return { tag, publish: true };
}

export const devOnly = path => DEV_ONLY.some(rule => rule.test(path));

/**
 * The version check. Returns 'stable' for a dev build of main's version, or
 * 'preview' for a newer version set by a version-only commit; throws otherwise.
 */
export function checkVersions({ base, manifest, pkg, versions, stable }) {
  assert.equal(manifest.version, base, `manifest version ${manifest.version} does not match the tag's ${base}`);
  assert.equal(pkg.version, base, `package version ${pkg.version} does not match the tag's ${base}`);
  assert.equal(versions[base], manifest.minAppVersion, 'versions.json has no matching entry for ' + base);
  if (base === stable) return 'stable';
  assert.ok(compareVersions(base, stable) > 0, `dev base ${base} is behind main's stable ${stable}; merge main into Developer-Prerelease first`);
  return 'preview';
}

/**
 * The branch-history check. commits: first-parent commits after the baseline,
 * each {sha, parents, changed (vs first parent), mergedChanged? (files the
 * merged branch changed since the merge base), fromAllowedBranch?,
 * versionOnly? (VERSION_FILES this commit changed only in version fields)}.
 * Returns the problems found (empty when the history follows the rules).
 */
export function historyProblems(commits) {
  const problems = [];
  for (const commit of commits) {
    if (commit.parents.length > 1) {
      if (!commit.fromAllowedBranch) { problems.push(`${commit.sha.slice(0, 7)} merges a branch other than main or a <version>-RC branch`); continue; }
      const extra = commit.changed.filter(path => !commit.mergedChanged.includes(path) && !devOnly(path));
      if (extra.length) problems.push(`${commit.sha.slice(0, 7)} is a merge that also changes ${extra.join(', ')}`);
      continue;
    }
    if (commit.changelogMatchesMain === false) problems.push(`${commit.sha.slice(0, 7)} edits CHANGELOG.md on Developer-Prerelease; write dev build entries in DEV-CHANGELOG.md and keep CHANGELOG.md identical to main's`);
    // Permit only the reviewed Updates registration, including the file mode.
    // Pin both blobs so later changes to main.ts still require normal review on main.
    const hook = commit.settingsBefore === '100644 blob 838bfbc58bef1f5bbd2fbbf3282da8cc60feca7c' &&
      commit.settingsAfter === '100644 blob ecc8ac3bb54c9de59cfeab269dad682e74a345a6';
    const feature = commit.changed.filter(path => !devOnly(path) && !commit.versionOnly?.includes(path)
      && !(hook && path === 'src/main.ts'));
    if (feature.length) problems.push(`${commit.sha.slice(0, 7)} commits directly to Developer-Prerelease and changes ${feature.join(', ')}; develop on main and merge it here`);
  }
  return problems;
}

/** What is new in this build, how to update, and which automated tests ran (only when a run is given). */
function buildNotes({ tag, entry, testRun }) {
  if (!entry) return [];
  return [
    '## What changed in this build', '', entry, '',
    `**Updating:** open **Settings → OWLA Butler → Updates** and choose **Update** next to ${tag}. The Updates tab should then show **${tag}**; the plugin version stays the same.`, '',
    ...testRun ? [`**Automated tests:** passed for this commit on GitHub's Linux, macOS and Windows machines ([run](${testRun})). They do not start Obsidian or ask a real provider.`, ''] : [],
  ];
}

export function devNotes({ kind, tag, base, stable, repo, releaseLog, source = 'main', entry = '', testRun = '' }) {
  const build = buildNotes({ tag, entry, testRun });
  if (kind === 'stable') return [
    STABLE_LINE, '',
    `- Stable version: **${stable}** (read from \`manifest.json\` on \`main\`)`,
    `- Dev build: \`${tag}\` from \`Developer-Prerelease\` (prerelease, never "latest")`,
    `- Stable release: https://github.com/${repo}/releases/tag/${stable}`, '',
    ...build,
    'Development build for testing only. To try it, copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/owla-butler/`, keeping your existing `data.json`.', '',
  ].join('\n');
  const section = releaseSection(releaseLog, base);
  assert.ok(section, `RELEASE-NOTES.md has no "# OWLA Butler ${base}" section`);
  return [
    `Dev prerelease of OWLA Butler ${base} from \`${source}\`, for testing before the stable release. It is not a stable release yet.`, '',
    source === 'main'
      ? `- Version: **${base}** (\`main\`'s changes, before its release commit; latest stable: ${stable})`
      : `- Version: **${base}** (release candidate \`${source}\`, not yet merged into \`main\`; latest stable: ${stable})`,
    `- Dev build: \`${tag}\` from \`Developer-Prerelease\` (prerelease, never "latest")`, '',
    ...build, ...build.length ? [`## Everything in the ${base} preview`, ''] : [],
    // Dev builds are never offered through Community plugins.
    section.replace(/^# OWLA Butler .*\n+/, '').replace(/^Update through Obsidian Community plugins or replace.*\n*/m, '').trim(), '',
    'Development build for testing only, never offered through Obsidian Community plugins. To try it, copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/owla-butler/`, keeping your existing `data.json`. Back up the vault first.', '',
  ].join('\n');
}

export function devHistory(head, baseline, repo) {
  const result = [];
  for (const sha of repo.chain(baseline, head)) {
    const parents = repo.parents(sha);
    if (parents.length === 2 && !repo.sourceOf(parents[1]) && repo.sameTree(sha, parents[1])) {
      const [previous, integrated] = parents;
      const inner = repo.chain(previous, integrated);
      // A shared ancestor alone is insufficient. The previous dev tip must
      // be on the first-parent chain and every intervening commit is checked.
      if (inner.length && repo.parents(inner.at(-1))[0] === previous) {
        result.push(...inner);
        continue;
      }
    }
    result.push(sha);
  }
  return result;
}

function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const read = path => readFileSync(resolve(root, path), 'utf8');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const manifest = JSON.parse(read('manifest.json'));
  if (process.argv[2] === '--plan') {
    const tags = git('ls-remote', '--tags', '--refs', 'origin').split('\n').filter(Boolean).map(line => line.split('refs/tags/')[1]);
    const plan = publishPlan({ log: read('DEV-CHANGELOG.md'), tags, version: manifest.version });
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tag=${plan.tag}\npublish=${plan.publish}\n`);
    console.log(plan.publish ? `${plan.tag} is not published yet: publish it` : `${plan.tag} is already published: nothing to do`);
    return;
  }
  const tag = process.env.RELEASE_TAG || '';
  const parsed = parseDevTag(tag);
  if (!parsed) {
    console.error(`Invalid dev tag "${tag}". Developer-Prerelease publishes prereleases tagged <version>-dev (for example 3.8.0-dev; a further build of the same version may use 3.8.0-dev.2). Plain semver releases are tagged on main.`);
    process.exit(1);
  }
  const { base, build } = parsed;
  for (const file of ['main.js', 'manifest.json', 'styles.css']) assert.ok(statSync(resolve(root, file)).size > 0, `missing ${file}`);
  const stable = JSON.parse(git('show', 'origin/main:manifest.json')).version;
  const kind = checkVersions({ base, manifest, pkg: JSON.parse(read('package.json')), versions: JSON.parse(read('versions.json')), stable });

  const files = (from, to) => git('diff', '--name-only', from, to).split('\n').filter(Boolean);
  // Release candidate branches, fetched by release.yml as refs/remotes/origin/<version>-RC.
  const rcBranches = git('for-each-ref', '--format=%(refname:strip=3)', 'refs/remotes/origin/').split('\n').filter(name => RC_BRANCH.test(name));
  const ancestor = (sha, ref) => { try { git('merge-base', '--is-ancestor', sha, ref); return true; } catch { return false; } };
  // The branch a merged commit came from: main first, else a release candidate, else null.
  const sourceOf = sha => ancestor(sha, 'origin/main') ? 'main' : rcBranches.find(name => ancestor(sha, `origin/${name}`)) ?? null;
  const at = (sha, path) => { try { return git('show', `${sha}:${path}`); } catch { return ''; } };
  // A GitHub merge of an already integrated dev tip can wrap the real RC
  // merge in a second merge with an identical tree. Audit its entire inner
  // first-parent chain instead of attributing the RC changes to the wrapper.
  const shas = devHistory('HEAD', RULES_BASELINE, {
    chain: (from, to) => git('rev-list', '--first-parent', `${from}..${to}`).split('\n').filter(Boolean),
    parents: sha => git('show', '-s', '--format=%P', sha).split(' '),
    sameTree: (a, b) => git('rev-parse', a + '^{tree}') === git('rev-parse', b + '^{tree}'),
    sourceOf,
  });
  const commits = shas.map(sha => {
    const parents = git('rev-list', '--parents', '-n', '1', sha).split(' ').slice(1);
    const commit = { sha, parents, changed: files(parents[0], sha) };
    if (parents.length > 1) {
      commit.source = sourceOf(parents[1]);
      Object.assign(commit, { fromAllowedBranch: commit.source !== null, mergedChanged: files(git('merge-base', parents[0], parents[1]), parents[1]) });
    }
    else {
      if (commit.changed.includes('src/main.ts')) {
        const entry = ref => git('ls-tree', ref, '--', 'src/main.ts').split('\t')[0];
        commit.settingsBefore = entry(parents[0]);
        commit.settingsAfter = entry(sha);
      }
      commit.versionOnly = commit.changed.filter(path => VERSION_FILES.includes(path) && versionOnlyChange(path, at(parents[0], path), at(sha, path)));
      if (commit.changed.includes('CHANGELOG.md') && !ancestor(sha, CHANGELOG_RULE_FROM)) {
        commit.changelogMatchesMain = at(sha, 'CHANGELOG.md') === at(git('merge-base', sha, 'origin/main'), 'CHANGELOG.md');
      }
    }
    return commit;
  });
  const problems = historyProblems(commits);
  if (problems.length) {
    console.error('Developer-Prerelease must only receive main or <version>-RC branches (plus dev flags, release tooling, docs and version-only bumps):\n- ' + problems.join('\n- '));
    process.exit(1);
  }

  const repo = process.env.GITHUB_REPOSITORY || 'pilafdob/owla-butler';
  // The newest merge names the source: a release candidate while its commits are not on main yet.
  const latestMerge = commits.find(commit => commit.parents.length > 1);
  const source = kind === 'preview' && latestMerge?.source ? latestMerge.source : 'main';
  const entry = newestEntry(read('DEV-CHANGELOG.md'));
  const notes = devNotes({ kind, tag, base, stable, repo, releaseLog: read('RELEASE-NOTES.md'), source, entry: entry?.tag === tag ? entry.body : '', testRun: process.env.TEST_RUN_URL || '' });
  const out = process.env.DEV_NOTES_PATH || resolve(root, 'DEV-RELEASE-NOTES.md');
  writeFileSync(out, notes);
  console.log(`Dev release verified: ${tag} (${kind === 'stable' ? 'stable ' + stable : 'preview ' + base + ', stable ' + stable}, dev build ${build}, ${commits.length} commit(s) checked); changelog written to ${out}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();

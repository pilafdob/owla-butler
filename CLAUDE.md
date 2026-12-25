# OWLA Butler — agent instructions

Follow CONTRIBUTING.md for the toolchain, gates and branch rules (`main` is the development line; feature branches merge into it by pull request; nothing merges out of `Developer-Prerelease`).

## Develop in cloud sessions

Cloud sessions are the normal place to develop OWLA. They run Linux, which is a supported platform, so a change can be written, tested and tried in the real app there. macOS and Windows are needed for what differs between systems, for real accounts and for releases.

Work through these in order and stop at the level the change needs:

1. **Gates:** `npm run check`, `npm run lint`, `npm test`, `npm run guard:test`, `npm run build`, `npm run check:release`. CI runs them on Linux, and `npm test` on macOS and Windows too.
2. **Provider connections:** `node --import tsx --test tests/simulator.test.ts` runs all five bridges against the stand-ins in `tools/simulator`: streamed text, tool calls through OWLA's own channel for that provider, Stop, crashes and limits. Any change to a bridge, the tool servers or how programs are started needs it. Add a scenario for a new case instead of a new fake program. See `tools/simulator/README.md`.
3. **The real app:** anything a user sees or that touches notes is tried in Obsidian for Linux with the simulator behind it, in a throwaway vault. Run it as a normal user, because root hides permission faults.

Report what ran at which level. "Tested in Obsidian on Linux with simulated providers" is a true statement; "tested with Codex" is not, if a stand-in answered.

What a cloud session cannot verify, and so must never report as tested:

- Answers of real models, how well they use OWLA's tools, sign-in, and whether a new provider version still speaks the protocol the stand-ins repeat.
- Siri AI, automatic selection with Apple's on-device model, and handwriting recognition: they exist only on macOS.
- macOS- and Windows-specific behaviour. These tests are skipped on Linux and only run on those hosts:
  - case-insensitive filesystem / NTFS case folding (case-alias reads, `read_note` size cap via alias, `search_vault` canonical folder, private-home sharing, saved-chat duplication);
  - Windows npm-shim resolution (multi-line Claude prompts, `node.cmd` lookup), `SystemRoot` trust, Windows launcher discovery and `PATH` probing.
- The unreadable-journal recovery test in `tests/audit-win-failure-recovery.test.ts` when the session runs as root (root ignores permission bits). It runs in CI and as a normal user.

## Before any release

Before a new release is tagged or published, the full test suite and the checks above must be run locally on macOS and on Windows: `npm test` on each host (so the platform-gated tests actually execute, as a non-root user), plus the live checks in a disposable test vault listed in CONTRIBUTING.md, TESTING.md (including "Windows release checks still required") and COMMUNITY-RELEASE.md. Record the results in TESTING.md. Linux needs a run in the real app as well, with the simulator; a cloud session can do that one. A cloud or Linux run alone is never sufficient for a release.

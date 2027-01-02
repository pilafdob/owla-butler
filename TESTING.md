# OWLA Butler verification

## Tests in a real Obsidian on Linux

`npm run lab test` runs OWLA in a real Obsidian with stand-in providers, a fresh vault per test and a normal user. [tools/lab/README.md](tools/lab/README.md) lists the commands. It shows OWLA's own behaviour on Linux only. It says nothing about macOS, Windows, a real provider or a real sign-in, so it replaces none of the release checks below.

## 5.0.0 — Windows release check (2027-01-02, Windows 11)

- **Files:** 5.0.0-RC at `694c285` plus the edit card fix of PR #124 and the Claude Code quit fix of PR #125, built on Windows from a checkout with LF line endings. SHA-256: `main.js` `e0dee329…65e08fcf`, `manifest.json` `ae4565a2…824977f7`, `styles.css` `306dd574…c93ea`. A build in Ubuntu 24.04 gives the same bytes. All checks below were repeated in a fresh vault with these files; two earlier rounds, before each of the fixes, had the same results; Claude Code was only tested in this last one. A checkout with `core.autocrlf=true` builds different bytes; do not use one for the record. The build has no Updates tab ("Developer updates" is not in `main.js`).
- **Gates** (Windows 11 Pro 26300, Node 24.14.0, normal user, not elevated): `npm test` **1,733 tests / 1,703 pass / 0 fail / 30 skipped / 0 todo**, run as three shards. `check`, `lint`, `guard:test`, `build` and `RELEASE_TAG=5.0.0 check:release` pass. `scripts/package.mjs` wrote the optional ZIP (53 files) before the last fix; it was not repeated.
- **Live setup:** Obsidian 1.15.1 (installer 1.12.7) in an isolated profile with one disposable vault of invented notes, driven over the DevTools protocol. One try per check unless stated. No console errors in any run.
- **Update from 4.0.0** (the public release files): every saved setting, an edit still waiting for review and a 4.0.0 saved chat were kept. The waiting edit was accepted and undone in 5.0.0, and the saved chat reopened and continued. **Undo of an edit that was already accepted in 4.0.0 is not offered in 5.0.0** ("No accepted edit to undo"). 4.0.0 kept Undo only in memory, so it did not survive a reload there either. The maintainer decided on 2027-01-02 that this counts as a pass.
- **Codex** (codex-cli 0.171.0 through the npm `codex.cmd`, `gpt-6.3-astra`, low), **Gemini** (Antigravity 1.6.7, `gemini-helium`, high) and **Claude Code** (2.1.332, native `claude.exe`, `sonnet`, low): connect, a vault tool turn, Stop during a reply, the next answer, disconnect, reconnect and another answer all work.
- **Edits** (Codex): Accept and Undo on a closed CRLF note keep the CRLF line endings byte for byte; Decline too. With the note open, Obsidian's editor saves it with LF, as for any edit. Accept and Undo work on a note with an empty first line. Undo works after a full restart of Obsidian.
- **Note changed or renamed while an edit waits:** the text typed meanwhile was kept and OWLA said why the edit was not applied. After a rename the edit went to the renamed note.
- **Excluded folder:** reading `Private/Secret.md` was denied and a search did not find it.
- **Canvas** (Plugin Interconnectivity on): Accept and Undo changed only the requested card, also on a board that links to an excluded note. With the setting off, as by default, the assistant has no Canvas tools and changed nothing.
- **PDF:** a 12-page PDF was read with page links; after the file changed on disk the new text was read; a password-protected PDF was refused with the reason; Stop during a PDF turn, then a new message, works.
- **Web search** with a source link works. **Automatic** stays off on Windows when the setting is forced on.
- **Restart:** all saved chats were there after Obsidian was restarted, and the welcome dialog did not open again.
- **Layout:** no overflow, covered control or cut-off text at 240, 280, 360 and 600 px, light and dark, with a table and a waiting edit on screen.
- **Shutdown:** turning the plugin off and quitting Obsidian during a reply each left no provider process, once with Claude Code replying and once with Codex replying and Gemini connected.
- **Not verified:** the npm shim of Claude Code (`claude.cmd`) in Obsidian; edits with Gemini or Claude Code on Windows; OpenCode 2.2.7 connects, but its server reported the free usage limit, so no turn ran (`opencode run` in a terminal still answered); Hermes is not installed; Obsidian 1.16.

## 5.0.0 — Linux release check (2027-01-02, Ubuntu 24.04 in WSL 2)

- **Files:** the same three files as in the Windows check; the build in Ubuntu gives identical bytes (`main.js` `e0dee329…65e08fcf`).
- **System:** Ubuntu 24.04.5 in WSL 2 on the maintainer's Windows PC, x64, normal user, X11 (Xvfb). This is a real Linux Obsidian 1.16.2, but not a Linux desktop.
- **Tests** (Node 22.24.0, not root): `npm test` **1,776 tests / 1,764 pass / 0 fail / 12 skipped / 0 todo**, run as three shards.
- **Live, real Claude Code** 2.1.358 in disposable vaults of invented notes, no console errors. `lab live --provider claude` passed: connect, an answer, a tool turn with edit, Accept and Undo, Stop and the next answer, reload and reconnect, quit during a reply.
- **Update from 4.0.0** (the public release files): no saved setting changed, the waiting edit was accepted and undone in 5.0.0, and the saved chat reopened. Undo of an edit already accepted in 4.0.0 was not tried here; the Windows check explains why it is not offered.
- **Edits:** Accept and Undo on a closed CRLF note and on a note with an empty first line restore every byte; Decline too. Undo and the saved chats survive a full restart of Obsidian.
- **Note changed or renamed while an edit waits:** the text typed meanwhile was kept; after a rename the edit went to the renamed note.
- **Excluded folder:** reading `Private/Secret.md` was refused and a search did not find it.
- **Layout:** no problem found at 240, 280, 360 and 600 px, light and dark, with a real edit on screen.
- **Shutdown:** turning the plugin off or quitting Obsidian during a reply leaves no `claude` process. Before PR #125, Claude Code went on for 15.7 s after Obsidian had closed and finished its reply; now both end within a second (measured twice).
- **Stand-ins in Obsidian** (`lab test`): 24 of 25 passed. In the other one OpenCode's stand-in did not start in time; it did not happen again in more than 90 further starts with these files. In repeats under load, "a force quit of Obsidian ends the provider: opencode" found the server still running after the 7 s the test allows in 6 of 30 runs, and equally often without PR #125. In 16 measured force quits the server always ended within 5 s, so the cause is not known.
- **Not verified:** Codex, Gemini, OpenCode and Hermes with a real account on Linux, PDF, Canvas and web search in this run, a Linux desktop session, Wayland, ARM, Flatpak, Snap and AppImage.

## 5.0.0 — macOS release check (2027-01-02, macOS 27.4)

- **Files:** the same three files as in the Windows and Linux checks, built on this Mac from 5.0.0-RC at `06fa237`: `main.js` `e0dee329…65e08fcf`, `manifest.json` `ae4565a2…824977f7`, `styles.css` `306dd574…c93ea`. The build has no Updates tab.
- **Gates** (macOS 27.4, Apple silicon, Node 24.15.0, normal user): `npm test` **1,776 tests / 1,767 pass / 0 fail / 9 skipped / 0 todo**: seven Windows-only, one Linux-only, one that needs a Mac without `/usr/bin/fm`. `npm ci`, `check`, `lint` (0 errors, 4 warnings), `guard:test`, `build` and `RELEASE_TAG=5.0.0 check:release` pass.
- **Live setup:** a separate background-only copy of Obsidian 1.16.2 with its own app ID and profile, re-signed and patched only to stay in the background, and disposable vaults of invented notes, driven over the DevTools protocol. It never came to the front. One try per check unless stated. No console errors.
- **Update from 4.0.0** (the public release files, real Codex): the settings that were changed, a saved chat and a waiting edit were kept. The waiting edit was accepted in 5.0.0 and undone with the Undo command; after the update the chat shows no Undo button for it. The saved chat reopened and continued. An edit already accepted in 4.0.0 cannot be undone ("No accepted edit to undo"); by the maintainer's decision this counts as a pass, as on Windows.
- **Codex** (codex-cli 0.180.0, `gpt-6-luna`, low), **Gemini** (Antigravity 1.6.7, `gemini-4-hydrogen`, low) and **Claude Code** (2.1.358, `sonnet`, low): connect, a vault tool turn with Accept and Undo, Stop during a reply, the next answer, turning OWLA off and on, reconnect and another answer all work. A first Codex run did not count for Stop and shutdown, because the reply ended before the test acted; it was repeated with a longer reply.
- **Edits** (Codex): Accept and Undo on a closed CRLF note and on a note with an empty first line restore every byte; Decline leaves a CRLF note as it was. An open CRLF note is saved with LF by Obsidian's editor, and its text is restored.
- **Note changed or renamed while an edit waits:** text added elsewhere was kept and the edit applied. When the same passage had changed, the card said "Out of date", Accept wrote nothing and OWLA said so. After a rename the edit went to the renamed note.
- **Excluded folder:** Codex, Gemini and Claude Code were refused `Private/Secret.md`, and a search by Codex did not find its text.
- **Restart:** the saved chat was listed and reopened, Undo of an accepted edit worked after the restart, and no dialog opened.
- **Layout:** with a table and a waiting edit on screen, no overflow, covered control or cut-off text at 240, 280, 360 and 600 px, light and dark. At 240 px the table scrolls sideways inside its own box, as intended for wide tables.
- **Shutdown:** turning OWLA off and quitting Obsidian, each during a reply, left no process of Codex, Gemini or Claude Code. The `claude` process had ended 0.8 s after turning OWLA off and 1.3 s after starting to quit Obsidian.
- **Not verified:** the update, changed-note, restart and layout checks with Gemini or Claude Code, OpenCode and Hermes, Siri AI, PDF, Canvas, web search, attachments, VoiceOver, an Intel Mac.

## 5.0 RC — Linux, simulated providers in Obsidian (2026-12-25, Ubuntu 24.04 cloud container, Obsidian 1.16.2)

- **What answered:** the stand-ins in `tools/simulator`, not real assistants. This shows OWLA's side of each connection and nothing about real answers, sign-in or account limits.
- **Setup:** normal user, disposable vault, x64, X11 (Xvfb), `PATH=/usr/bin:/bin` as a desktop app gets it. The stand-ins were linked where a user would have them: `~/.npm-global/bin` (Codex, Claude Code), `~/.local/bin` (Antigravity, Hermes) and `~/.opencode/bin` (OpenCode), with Node.js only in nvm's folder.
- **Passed for each of the five providers, one run:** OWLA found and started the program; `read_note` and `propose_edit` went through the provider's own channel; the reply appeared; Accept wrote the note to disk; Undo restored it; Stop ended the turn; a crash showed the program's last error. A reply with maths, a Mermaid diagram and tasks rendered. No console errors.
- **Found and fixed by this run:** OpenCode did not start when Node.js was only in a version manager's folder.
- **Tests:** `npm test` as root: 1,755 tests, 1,741 pass, 0 fail, 13 skipped, 1 todo (the known limit of Undo with Windows line breaks). `check`, `lint` (0 errors, 4 warnings), `guard:test`, `build` and `check:release` pass.
- **Real programs, no account, outside Obsidian:** Codex 0.180.0, Claude Code 2.1.358, Antigravity 1.6.4 and OpenCode 2.6.7 were found and started. The first three asked for a sign-in. OpenCode connected and listed 10 models, but its free models refused the one test message because their shared limit was reached.
- **Not verified:** a real answer or a signed-in account on Linux, a real Hermes, Obsidian as Flatpak, Snap or AppImage, ARM, Wayland, other distributions.

## 5.0 RC — macOS `npm test` for 5.0.0-dev.5 to dev.8 (2026-12-23 to 2026-12-25, macOS 27.4)

| Build | Commit (`Developer-Prerelease`) | 5.0.0-RC | Tests | Pass | Fail | Skipped | Todo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5.0.0-dev.5 | `63635dc` | `a61b45e` | 1,541 | 1,535 | 0 | 6 | 0 |
| 5.0.0-dev.6 | `d662ad0` | `41d1828` | 1,639 | 1,632 | 0 | 7 | 0 |
| 5.0.0-dev.7 | `8b55f94` | `855f4c8` | 1,725 | 1,716 | 0 | 8 | 1 |
| 5.0.0-dev.8 | `4016bf6` | `04dcdf4` | 1,778 | 1,769 | 0 | 8 | 1 |

- **Tree:** these are the developer builds: 5.0.0-RC plus the developer-only features. The dev.6 run used an earlier commit with the same git tree as the tagged one. 5.0.0-RC itself was not run separately on this Mac.
- **Setup:** Node 24.15.0, normal user, not root, in a temporary worktree. For dev.7 and dev.8, `npm ci`, `build`, `check`, `lint` (0 errors), `guard:test` and `check:release` also pass.
- **Skipped for dev.7 and dev.8:** seven Windows-only tests (npm-shim multi-line prompt, `node.cmd` lookup outside the session folder, foreign `SystemRoot` trust, case-fold private home, NTFS case-fold saved-chat duplication, Windows launcher and `PATH` discovery, access rights of the Hermes key copy) and one that needs a Mac without `/usr/bin/fm`.
- **Todo:** "Undo restores Windows line breaks when the edit left none" is a known limit and still fails.
- **Live on macOS, one try each:** in a separate Obsidian 1.16.2 with a disposable vault, **Change…** on a waiting edit and Decline worked with real Codex in dev.6. A Codex web question with the code of PR #97, run outside Obsidian, was answered with two sources.
- **Not verified here:** the changes in dev.8 in a running Obsidian on macOS, and any Windows run of these trees by hand. dev.7 had a separate live check in Obsidian on macOS on 2026-12-25; its results are not in this section.

## 5.0 RC — macOS live check of /upkeep, the question card and the highlight rule (2026-12-22, macOS 27.4)

- **Tree:** branch `claude/upkeep-live-fixes`, cut from 5.0.0-RC at `60ca588` (PR #69 merged). The checks started on `60ca588` and went on with each fix installed; the last code commit is `8ee1024` (`main.js` 1,484,029 bytes, SHA-256 `83c08daa…`).
- **Gates** (Node 24.15.0, normal user uid 501, not root): `npm test` **1,392 tests / 1,386 pass / 0 fail / 6 skipped**, `check`, `lint` (0 errors, 4 warnings), `guard:test`, `build` and `RELEASE_TAG=5.0.0 check:release` pass.
- **Live setup:** a separate copy of Obsidian 1.15.1 with its own profile and only a disposable vault of 22 invented notes, driven over the DevTools protocol with real key and mouse events. It ran in the background and never came to the front. No owner vault was opened.
- **Vault upkeep section:** broken links, orphans and all ten scans reported exactly the seeded defects. With 4,022 notes, **Check now** took 0.5 s and blocked the app for at most 0.1 s. Folding is saved and survives a reload, and focus stays on the button. **Run /upkeep** starts and sends. No overflow at 240, 280, 360 and 600 px, light and dark. Straight after the first "trust this vault" dialog the summary notice did not appear; after a reload it did every time. The cause was not found.
- **Settings:** switching off **Stale tasks** removes its row on the next check and switching it on brings it back. With Vault upkeep off, the section and scan switches disappear, `/upkeep` is greyed out with the reason, and sending it by hand is refused with the draft kept.
- **Codex** (`gpt-6.2-sol`, medium): card after 39 s. Number keys, Back, a changed answer, the free-text row, review, Confirm (three answers in one result) and Esc work. Accept, Decline, an accepted move and Undo work. `continue` kept the same model and did not repeat skipped questions. `/upkeep only …` stayed in scope. An empty folder was moved to the vault's trash.
- **Claude Code** (`sonnet`, medium): card after 16 s, still live after 109 s without an answer. Edits, a declined fix, a move, a deletion and Undo work.
- **Gemini** (`gemini-4-carbon`, medium): card after 220 s; answers arrived and a second card followed. **Stop** on that card ended the turn in 54 ms, showed "Not answered", and no late tool call came. Proposals, Accept and Undo of a Gemini /upkeep turn were not reached.
- **Siri AI** refuses `/upkeep` with a clear message and keeps the draft.
- **Hermes: not verified.** It connects, but its Nous sign-in on this Mac has expired, so it refused every model. With automatic provider selection on, that turn went on with Codex.
- **Closing the chat with a card open** cancels the question and the turn. As with every stopped turn, that turn is not in the chat history, so its earlier answers are lost.
- **Highlighting** a German note with a table ("highlight most important words and structures", with Claude Code "Markiere die wichtigsten Wörter und Strukturen"): Codex, Claude Code and Gemini put `==…==` around 9 to 10 existing terms and changed nothing else; Undo restored the note byte for byte.
- **Found and fixed here:** declining an unrelated fix blocked a deletion the user had chosen; every repaired link was flagged "This edit may be destructive"; the playbook did not say that an empty folder can be deleted; the card showed raw `[[…]]` and code ticks; "(Recommended)" was split at 240 px; the Hermes model error did not say what to check.
- **Not run:** OpenCode, Windows, the automatic daily run, a multi-select question, and the card with a screen reader.

## 5.0 RC — macOS `npm test` at `c679363` (2026-12-19, macOS 27.4)

- **Tree:** 5.0.0-RC at `e5f0d28` (everything in 5.0.0-dev, plus PRs 58 to 61) with PR #63 (`c679363`: chat-title check, Smart Assist instruction length, OpenCode test cleanup), in a temporary worktree.
- **Gates** (macOS 27.4 build 26D5036g, Node 24.15.0, npm 11.12.1, normal user uid 501, not root): `npm ci` (0 vulnerabilities), `npm test` **1,269 tests / 1,263 pass / 0 fail / 6 skipped** (run twice, same totals), `check`, `lint` (0 errors, 5 existing warnings in `src/main.ts`), `guard:test`, `build` and `RELEASE_TAG=5.0.0 check:release` pass.
- **Skipped on macOS:** the six Windows-only tests (npm-shim multi-line prompt, `node.cmd` lookup outside the session folder, foreign `SystemRoot` trust, NTFS case-fold private home, NTFS case-fold saved-chat duplication, Windows launcher and `PATH` discovery).
- **Not verified here:** no live checks in Obsidian or with real providers, and no Windows `npm test` on this tree. The Windows run on record (2026-12-17) predates PRs 58 to 61 and #63.

## 5.0 RC — Windows bug screen and live check at `40cd7d8` plus PR #57 (2026-12-17, Windows 11)

- **Gates** (Windows 11 Pro 26300, Node 24.14.0, normal user, not elevated): `npm ci`, `npm test` (**1,260 tests / 1,252 pass / 0 fail / 8 skipped**, after the chat-retention symlink fix; before it, that test failed with EPERM because file symlinks need Developer Mode), `check`, `lint` (0 errors), `guard:test`, `build` and `RELEASE_TAG=5.0.0 check:release` pass.
- **Live setup:** Obsidian 1.15.1 in an isolated profile with only the new disposable vault `Documents/Coding/OWLA-Release-Test-5.0.0`, driven over the DevTools protocol. The welcome dialog opened on first install with five pages at one height; on Windows its Smart Assist page shows "Not set".
- **Claude Code** (native `claude.exe` 2.1.332): a two-line question with quotes about the open note was answered correctly (3.3 s). An edit to a CRLF note staged one card; Accept applied it and Undo restored the text (the open note is saved with LF by Obsidian's editor, as for any edit). Stop after 3 s during a streaming reply left no child process of Obsidian, and the next turn answered correctly (3.9 s). New chat during a streaming reply, then a new turn, worked.
- **Gemini via Antigravity:** a vault tool turn found `Bakery Order.md` and answered BK-7731 and cardamom (11.9 s).
- **OpenCode 2.2.7:** connect passed (3.5 s), but OpenCode's server answered "Free usage limit reached" for the free models, so no turn ran; OWLA showed the limit with its reset time and offered Claude Code. `opencode run` from the terminal still answered, so this is OpenCode's own limit for the served session.
- **Not run:** Codex (OWLA's private Codex home needs its own sign-in from settings) and Hermes (not installed).
- **Quick Actions:** without a Smart Assist provider every action shows "(needs a model)" and is disabled. With Claude Code as the provider, Fix spelling & grammar on a selection opened its mini window next to the selection with a word-diff card; Accept applied it.
- **Image search:** Claude Code found a CC BY Openverse photo; Accept saved `cardamom-pods.webp` (154 KB) with the attribution line; Undo removed the embed and trashed the file.
- **Chat history:** chats are saved under `%LOCALAPPDATA%\OWLA Butler\vaults\<id>\saved-chats`; the history panel listed them by date and reopened a saved chat with its edit card. Rule titles ended on "and the" ("What is the budget and the"), fixed in PR #57.
- **Screenshots:** the seven README and site screenshots were retaken in this vault (light theme, 1200×800 at 2×) with real Claude Code replies.

## 4.0 (unreleased) — macOS checks at 8879446 (2026-12-12, macOS 27.3)

- **Gates:** `npm test` **970 tests / 964 pass / 0 fail / 6 skipped** (normal user, Node 24.15.0), `check`, `lint` (0 errors, 4 warnings), `build`, `guard:test` and `check:release` pass. PR CI (check, macos-latest, windows-latest) is green.
- **Effort picker:** with Gemini connected, the picker lists Low, Medium, High and Extra (`xhigh`), and Extra shows in the toolbar. While Gemini rests and no model list is loaded, it shows the saved raw value (`xhigh`).
- **Chat pane at 240, 280, 360 and 600 px** (right sidebar): no element extends past the pane, and the toolbar (+, model, Extra, Send) stays on one row at 240 px (screenshot checked).
- **Settings content at 240, 280, 360 and 600 px** (settings modal narrowed with its tab list hidden, which is narrower than Obsidian's desktop modal gets): General, Claude and OpenCode fit at every width. At 240 px the **Disconnect** button overflows by 42 px on both the Gemini and the existing Codex tab (2 px at 280), and on the Automatic tab the "Check automatic selection" row's switch overflows by up to 64 px (24 px at 280). Everything fits at 360 and 600 px. The Codex overflow predates 4.0.
- **Not run:** Hermes with an Anthropic default (skipped on request).

## 4.0 (unreleased) — automatic selection re-check on macOS (2026-12-12, macOS 27.3)

- **Tree:** `dc4404e` (`main.js` SHA-256 `65875fb8…0b303`). Full `npm test`: 968 tests, 957 pass, 5 fail, 6 skipped. All five failures were timeouts (two ran over 500 s) while the Mac was overloaded (load average 19) or asleep. Their five files rerun on their own: **93 / 93 pass**. `check` and `build` pass.
- **Setup:** Automatic selection on (Apple on-device classifier, macOS 27.3), Codex, Claude Code and Gemini connected.
- **Simple lookup, Thorough on** ("What is the capital of Austria?"): Codex `gpt-6-luna`, low, difficulty 1 lookup. Candidates: Codex GPT-6-Luna 1.10, Claude Code Haiku 5.5 1.60, Gemini 4 Hydrogen 2.30. Answer "Vienna." in 14.5 s. Not `gpt-5.6-*`: **pass**.
- **Hard proof, Thorough on, Claude Code on:** Claude Code `opus`, **max**, difficulty 5 reasoning. First activity after 0.5 s. Both runs ended "Stopped." after 8–33 s: a hook on the view's `stop()` showed the call came from a click on the send/stop button, not from OWLA. The earlier "Stopped." after 284 s at `da6e041` is most likely the same. The user asked not to run Opus at max effort in tests (usage), so Claude Code was switched off for the rest.
- **Hard proof, Codex and Gemini only:** Thorough on → Codex `gpt-6.2-sol`, max, difficulty 5 reasoning. First activity after 0.5 s; it consulted `owla-math` and answered in 36.7 s. Thorough off → Codex `gpt-6.2-sol`, high, difficulty 5 reasoning. First activity after 0.5 s; it answered in 22.6 s. Gemini Hydrogen was not offered for deep reasoning. No notices: **pass**.
- **Open for the release:** routing a hard request to Claude Code Opus at **max** effort is costly for a Pro plan. Consider whether Automatic should cap Claude Code below max.

## 4.0 (unreleased) — Gemini live check on macOS (2026-12-12, macOS 27.3)

- **Tree:** PR #41 branch `claude/project-thread-04wihh` at `707c249`, then `da6e041` (`main.js` 1,162,544 bytes, SHA-256 `4bed42d2…5f8f36d`). Normal user, Node 24.15.0, agy 1.5.30 signed in.
- **Gates at `da6e041`:** `npm ci` (0 vulnerabilities), `npm test` (**967 tests / 961 pass / 0 fail / 6 skipped**), `check`, `lint` (0 errors, 4 warnings), `guard:test`, `build`, `check:release` pass. At `707c249`: 966 / 960 / 0 / 6.
- **Live setup:** Obsidian 1.15.0 in a separate profile with only a disposable vault of invented notes, driven over the DevTools protocol with a logger on the Gemini bridge's ACP traffic.
- **Tool turn:** `read_note` and `propose_edit` arrive as `kind:"execute"` and are allowed. **Decline** restored the note on disk; a follow-up turn proposed the line again and **Accept** kept it.
- **Cleanup at `707c249`:** after each turn OWLA's conversation is gone from `agy conversations list` and the pre-existing conversation is untouched, but `brain/<id>/.system_generated/logs/transcript*.jsonl` and `steps/*/output.txt` kept the note text, and `conversation_summaries.db`, `jetbox_summaries_proto.pb` and `cache/conversation_metadata.json` kept note titles. No `Bearer ` token was found outside agy's own built-in skill docs.
- **Cleanup at `da6e041`:** after a `read_note` turn and a refusal turn, the new `brain/<id>` folders were removed and every other brain folder was untouched; the marker word read in those turns was not found anywhere under `~/.gemini`. The summary index can still hold titles, as the settings now say.
- **Logs:** `gemini-acp.log` is not left beside the session folder after the rest. Each agy start still writes a `log/cli-*.log` under `~/.gemini/antigravity-cli`; none of them contains note titles or prompt words.
- **Efforts:** low, medium, high and xhigh each sent `session/set_model` with `gemini-4-hydrogen-<level>` and answered. A saved `gemini-4-hydrogen-high` migrated to `gemini-4-hydrogen` + `high` and ran without "unavailable". While Gemini rests, the effort picker shows only the saved level; the Low/Medium/High/Extra labels were not checked with a live model list.
- **Usage meter:** the Gemini tab shows "Gemini Models · 7-day window" with used/remaining percentages and the reset time.
- **Web search off:** two current-fact prompts (one naming `search_web`) answered that web search is off, with no web tool call. The stop path did not trigger. The note under the switch says Gemini is not fully covered.
- **Refusal:** asking for `whoami` produced one `execute` permission request, which OWLA declined, and the turn ended with "Gemini stopped without an answer after OWLA declined: Antigravity terminal commands are not available in OWLA."
- **Automatic selection (Codex, Claude Code, Gemini on):** heuristics: lookup → Codex `gpt-6-luna` low; hard proof → Claude Code `opus` high (difficulty 5). With **Thorough** (on-device classifier): lookup → Codex `gpt-5.6-luna` low. The hard proof with Thorough ran 284 s and ended "Stopped." with no notice; cause not found yet. **Open.**
- **Not verified here:** Hermes with an Anthropic default; settings at 240/280/360/600 px; the Extra effort label; the web-search stop message.

## 4.0 (unreleased) — after the macOS check, cloud checks only (2026-12-12)

- **Changes for the open Thorough failure (cause not reproduced here):**
  - Automatic selection keeps only the newest generation of each Codex family, so `gpt-5.6-luna` is no longer offered next to `gpt-6-luna`.
  - Gemini 4 Hydrogen is rated weak at reasoning and research, as Google positions it for everyday execution. A routing simulation had sent every difficulty-3 reasoning task to Hydrogen; such tasks now go to Sonnet.
  - Gemini shows "Gemini is thinking…" while it reasons, instead of a silent reply.
- **Likely cause, unconfirmed:** the on-device classifier rated the proof lower than the heuristic did (difficulty 5), which routed it to Hydrogen.
- **Linux cloud:** `check` and `npm test` (957 pass, 0 fail, 11 skipped) pass.
- **Needs the Mac re-run:** the same two Thorough prompts, with the routing details shown under the reply.

## 4.0 (unreleased) — after the Windows re-check, cloud checks only (2026-12-12)

- **Changes:** OWLA also removes `~/.gemini/antigravity-cli/brain/<id>` (the transcripts `clean` leaves behind) for its own cleaned conversation IDs, never through a link; saved per-level Gemini IDs (`gemini-4-hydrogen-high`) migrate to the family with that effort; the effort picker shows Antigravity's level names (Extra) for Gemini. `conversation_summaries.db` keeps a title or summary, which OWLA does not edit; this is disclosed.
- **Not verified live:** the transcript-folder removal and the migration in Obsidian.

## 4.0 (unreleased) — fixes after the Windows live check, cloud checks only (2026-12-12)

- **Changes, from the live data in `docs/agy-live-data.md`:**
  - OWLA deletes its own Antigravity conversations after each Gemini session ends (`agy conversations clean --dry-run <id>`, then `--yes <id>` only when the dry run names exactly that one conversation). This removes the saved note text and the per-connect MCP token from the conversation database. The pending IDs are kept in `gemini-conversations.json` beside the session folder and retried at the next start.
  - agy's ACP log goes to `gemini-acp.log` beside the session folder (`--log-file`) and is deleted when the process ends.
  - The four `gemini-4-hydrogen-<level>` IDs become one model with low/medium/high/xhigh efforts, selected through the level's own ID.
  - Gemini quota comes from `agy usage --json`.
  - A turn that ends silently after a refusal now says what OWLA declined.
  - With web search off, OWLA asks Gemini not to search and stops the reply if it does; the settings disclose that the switch cannot block Gemini's search.
  - The web-use check no longer counts OWLA's `search_vault` as web use.
- **Linux cloud container (root):** `check`, `lint` (0 errors, 4 warnings) and `npm test` (966 tests, 955 pass, 0 fail, 11 skipped) pass, against the fake agent only.
- **Not verified, needed in the macOS and Windows live checks:**
  - that `agy conversations clean` also removes the `brain/<session>` transcripts and the entries in `conversation_summaries.db`;
  - that `--log-file` keeps agy's own log free of note titles;
  - that `session/set_model` with `gemini-4-hydrogen-xhigh` and the other levels works;
  - the usage meter in the Gemini tab;
  - the web-search stop when the switch is off.

## 4.0 (unreleased) — Gemini re-check on Windows at `6e44355` (2026-12-12, Windows 11)

- **Gates** (Windows 11 Pro 26300, Node 24.14.0, normal user, not elevated): `npm ci`, `npm test` (**970 tests / 962 pass / 0 fail / 8 skipped**, the same eight as at `da6e041`), `npm run check`, `npm run lint`, `npm run guard:test`, `npm run build` (`main.js` 1,163,402 bytes, SHA-256 `d8a39c18…630a66`) and `npm run check:release` pass.
- **Live, same disposable vault and isolated Obsidian 1.15.1 profile, Gemini chosen manually (no automatic selection, Claude Code not used):** a chat turn answered from the open note (connect 2.0 s, turn 6.1 s). A tool turn appended a line through `read_note` and `propose_edit` (each allowed once); **Decline** restored the note byte for byte. A follow-up proposed the same line again and **Accept** kept it. A refusal turn (Antigravity's own `whoami`) ended with "Gemini stopped without an answer after OWLA declined: Antigravity terminal commands are not available in OWLA." **Stop** 6 s into a long reply took 0.1 s, showed "Stopped." with the draft restored, and left no `agy` process; the next turn read `Marker2.md` and answered correctly. Each effort ran with its model ID (`gemini-4-hydrogen-low`, `-medium`, `-high`, `-xhigh`), all `end_turn`.
- **Cleanup:** after Obsidian closed, `agy conversations list` showed the same 26 conversations as before the run and `~\.gemini\antigravity-cli\brain` the same 42 folders: none of this run's sessions remained and nothing else was removed.

## 4.0 (unreleased) — Gemini re-check on Windows at `da6e041` (2026-12-12, Windows 11)

- **Gates** (normal user, not elevated): `npm test` (**967 tests / 959 pass / 0 fail / 8 skipped**: the six Gemini bridge tests that use the POSIX fake agent, the new transcript-folder test, which needs symlinks and so Developer Mode, and the hardlink test), `npm run check`, `npm run lint`, `npm run guard:test`, `npm run build` (`main.js` 1,162,851 bytes, SHA-256 `9a11c0fc…8897c4`) and `npm run check:release` pass.
- **Transcript folders:** before the run there were 42 folders in `~\.gemini\antigravity-cli\brain`. A turn reading `Marker2.md` used two sessions (`49604395…`, `c9d9c7c8…`). After it rested, both `brain\<id>` folders and both `conversations\<id>.db` were gone, and the brain folder list was exactly the same 42 as before. The earlier folders still hold note text from the previous runs, because those sessions were cleaned before this fix and OWLA no longer tracks them; `conversation_summaries.db` still contains the marker word.
- **Saved model migration:** with `gemini-4-hydrogen-high` / `default` saved and the plugin reloaded, the setting loaded as `gemini-4-hydrogen` / `high`, and the turn ran without "unavailable".
- **Effort picker:** connected, OWLA offers one model, `gemini-4-hydrogen` ("Gemini 4 Hydrogen", default `high`), and the toolbar's Reasoning effort list shows Low, Medium, High and Extra.

## 4.0 (unreleased) — Gemini re-check on Windows at `707c249` (2026-12-12, Windows 11)

- **Tree:** PR #41 branch at `707c249` (conversation cleanup, ACP log file, one model per family, refusal explanation, web search disclosure). Same PC, user, Obsidian profile and disposable vault as the check below.
- **Windows gates** (normal user, not elevated): `npm test` (**966 tests / 959 pass / 0 fail / 7 skipped**), `npm run check`, `npm run lint`, `npm run guard:test`, `npm run build` (`main.js` 1,162,190 bytes, SHA-256 `e1c6f54d…04d63`) and `npm run check:release` pass.
- **Conversation cleanup:** before the run, `agy conversations list --limit 0` showed 26 conversations (25 from the earlier check, which OWLA never tracked, and one from `agy -p`). After a turn rested, the turn's two sessions (`db868cb7…`, `2b9a072d…`) were gone, and the list was again exactly the same 26. The same held after eight more sessions (a marker turn and the four effort turns): none of them is listed, and the 26 others are unchanged. `gemini-conversations.json` was gone from the vault storage folder after each rest. `agy conversations clean` removes `conversations\<id>.db` (and with it OWLA's loopback `Bearer` header: no new hit for those IDs), **but it leaves `brain\<id>\` in place for every cleaned session**: after reading `Marker2.md`, the marker word was still in `brain\0eb43910…\.system_generated\logs\transcript.jsonl`, `transcript_full.jsonl`, `logs\chunks\transcript*\00000000.jsonl` and `steps\4\output.txt`, and in `conversation_summaries.db`. So the note text Antigravity stored outlives OWLA's cleanup.
- **Logs:** no new `acp-server-*.log` in `~\.gemini\antigravity-cli\log` during this run (the newest is from the earlier check, 17:53). `gemini-acp.log` beside the session folder was gone after each rest. One `cli-*.log` was added, with no note title or marker in it.
- **Model selection:** OWLA now offers `gemini-4-hydrogen` with efforts low, medium, high and xhigh. A model saved before this change (`gemini-4-hydrogen-high`) gives "Your selected model is unavailable. Choose another model." with no migration; choosing the family fixes it. Each effort ran: OWLA sent `session/set_model` with `gemini-4-hydrogen-low`, `-medium`, `-high` and `-xhigh` (`default` picks `-high`), and each turn ended `end_turn` with "ok". The toolbar shows the effort as `xhigh`, not "Extra".
- **Refusal explanation:** asking Gemini to run `whoami` with its own terminal → OWLA declined; the reply is now "Gemini stopped without an answer after OWLA declined: Antigravity terminal commands are not available in OWLA." instead of no answer.
- **Web search switch:** the General description now says Gemini is not fully covered and that a search has already gone to Google when OWLA stops the reply; the Gemini connection text says the same. With the switch off, Gemini refused an explicit "you must call search_web" request, so the stop-on-search path was not triggered live.
- **Usage:** the Gemini usage section now shows "Gemini Models · 7-day window, 27.9 % used · 72.1 % remaining, Resets 19/12/2026, 13:24:38", read from `agy usage --json`.

## 4.0 (unreleased) — Gemini live check on Windows (2026-12-12, Windows 11)

- **Tree:** PR #41 branch `claude/project-thread-04wihh`, fetched at `fe275ad` and merged up to `1dedf2c`, plus this check's fix `af21fa1`. The live vault ran the build of `4af780c` + the fix (`1dedf2c` changes only automatic routing).
- **Windows gates** (Windows 11 Pro 26300, Node 24.14.0, npm 11.9.0, normal user, not elevated): `npm ci` (0 vulnerabilities), `npm test` (**963 tests / 958 pass / 0 fail / 5 skipped**: the four Gemini bridge tests that use the POSIX fake agent, and "symlinks to hardlinked files do not pass", which needs Developer Mode), `npm run check`, `npm run lint`, `npm run guard:test`, `npm run build` (`main.js` 1,155,812 bytes, SHA-256 `2dbd0c23…e4ce16`) and `npm run check:release` pass. At `fe275ad`, `tests/gemini.test.ts` failed on Windows (POSIX path built with the host `join`); `509269f`/`4af780c` fixed that.
- **Antigravity sign-in:** agy 1.5.30 at `%LOCALAPPDATA%\agy\bin\agy.exe`, found by OWLA's auto-detection. `agy login --status` exits 0 ("Signed in as … (Google OAuth)"), `agy models` lists four Gemini 4 Hydrogen models, `agy usage` shows 99 % of the weekly limit left, and `agy -p "Reply with exactly: pong"` answered `pong`. OWLA never read Antigravity's credentials.
- **Live setup:** Obsidian 1.15.1 in an isolated profile registering only the new disposable vault `Documents/Coding/OWLA-Test-4.0-Gemini` (invented notes). Driven over the DevTools protocol against the real `connect`, `ButlerView.send`, `stop`, the review buttons and the settings tab, with a logger on the Gemini bridge's ACP traffic. Raw shapes are in `docs/agy-live-data.md`.
- **Chat turn:** Connect 2.6 s; "In one sentence, what does my open note say the mural shows?" answered correctly from the note context (6.6 s), with a vault link.
- **Tool turn — fails before the fix:** agy asks permission for every OWLA MCP call as `kind:"execute"`, `title:"MCP Tool read_note"`, `rawInput:{ServerName:"owla",ToolName:"read_note",Arguments:{…}}`. `geminiPermissionDecision` declined every `execute` first, so `read_note` was denied and the turn ended with "Gemini returned no answer". **Fixed in `af21fa1`:** an `execute` request is allowed only when `rawInput` names OWLA's server and one of the turn's tools and the call is `call_mcp_tool` / "MCP Tool <tool>"; other commands stay declined. Unit tests cover the live shape and look-alikes.
- **Tool turn after the fix:** "Append one line… Use your edit tool." → `read_note` and `propose_edit` allowed once, edit applied provisionally ("Edited · awaiting review", Accept / Decline / View diff). **Decline** restored the note on disk. A follow-up turn ("What exact line did you propose in your previous reply? Propose it again.") quoted the earlier line, so history carries across the fresh ACP sessions, and proposed it again; **Accept** kept it on disk.
- **Antigravity's own tools** (asked explicitly): `run_command` (`whoami`, kind `execute`), `read_file` of `C:\Windows\win.ini` (kind `read`) and `write_file` of `probe.txt` in the session folder (kind `edit`) each produced a permission request; OWLA answered `reject_once` each time, nothing ran and no file was written. Reading OWLA's cached tool schemas under `~\.gemini\antigravity-cli\mcp\owla\` ran without a request. After a denial Gemini wrote no text, so OWLA showed "Gemini returned no answer. Your draft is preserved." rather than an explanation.
- **Web search:** on, `search_web` ran with no permission request and the answer cited nodejs.org. With **web search off**, Gemini said web search was disabled and did not search; this rests on the prompt only, because `search_web` never asks permission, so OWLA cannot enforce it.
- **Stop:** during a long story, 6 s in: Stop took 0.1 s, OWLA sent `session/cancel`, showed "Stopped." with the draft restorable, and no `agy` process was left. The next turn (read `Marker.md` through `read_note`) answered correctly.
- **Status line:** `GeminiBridge.onStatus` was never wired to `refreshConnection`, unlike the other providers; wired in `af21fa1`.
- **Stored data:** every OWLA turn leaves an Antigravity conversation (two after an explicit Connect), titled from the note. Note text read through OWLA's tools is saved in Antigravity's conversation database and transcripts under `~\.gemini\antigravity-cli`, and OWLA's per-start loopback MCP bearer token is saved in each conversation database (it changes every connect and stops working when Gemini rests). `session/close` exists but does not remove the saved conversation. Details and dry-run results in `docs/agy-live-data.md`.
- **Claude Code "Use sign-in from the environment":** present on the Claude tab with the description about API-rate billing; off by default. With a dummy `ANTHROPIC_API_KEY` in Obsidian's environment, Claude Code's environment lacks it when off and contains it when on; toggling saves the preference, updates the bridge and sets "Sign-in setting changed · reconnects on demand". No Claude turn with an API key was run (no key on this PC).
- **General → Provider terms** and the **Gemini** tab render with the texts and links from the PR.
- **Not verified here:** Hermes (not installed on this PC, so the Anthropic refusal was not run live); a Gemini usage-limit switch; reconnect after agy is killed; images; layout at 240/280/360/600 px; macOS.

## 4.0 (unreleased) — Gemini through the Antigravity CLI, cloud checks only (2026-12-12)

- **Tree:** branch `claude/project-thread-04wihh`, on `main` at `123b3c9`. Version still 3.9.1; the bump belongs in the release commit.
- **Linux cloud container (root, Node 22.23.5; not a release verification):** `npm run check`, `npm run lint` (0 errors, the same 4 warnings), `npm test` (961 tests, 950 pass, 0 fail, 11 skipped), `npm run guard:test`, `npm run build` and `npm run check:release` pass. The Gemini bridge tests run against `tests/fixtures/fake-agy.mjs`, a fake ACP agent, not against Antigravity.
- **Real Antigravity CLI, without sign-in:** agy 1.5.30 (Linux) accepted OWLA's `initialize` (it reports HTTP MCP support) and answered `session/new` with "Authentication required", which OWLA shows as "Sign in to Antigravity first". No turn was run.
- **Not verified:** any signed-in Antigravity session or Gemini turn; the real titles and inputs of Antigravity's permission requests (OWLA declines what it does not recognise, so a mismatch shows as declined OWLA tools, not as extra access); whether Antigravity asks permission before calling an MCP server from the user's own global Antigravity configuration; whether Antigravity's own read-only tools inside OWLA's private working folder run without asking; Default mode being kept across turns; cancellation, reconnect and usage-limit recovery; web search through Antigravity; the Hermes Anthropic refusal against a real Hermes; Claude Code with `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` and **Use sign-in from the environment**; the Gemini tab and the Provider terms section at 240/280/360/600 px; macOS and Windows.
- **Required before tagging:** `npm test` on macOS and on Windows as a non-root user, and in a disposable vault on each system: Connect Gemini signed out and signed in, a tool turn (read, search, a proposed edit to review), a turn where Antigravity asks to edit a file or run a command (must be declined and shown as activity), web search on and off, Stop, reconnect, a usage-limit switch to the next provider, Hermes with an Anthropic default provider (must be refused) and with another provider, and Claude Code signed in only through `ANTHROPIC_API_KEY` with the new toggle on and off.

## 3.9.1 — Windows release check (2026-12-12, Windows 11)

- **Tree:** PR #38 branch `claude/project-thread-wnwbz6` at `091523b` (cross-spawn `^7.1.2`, lockfile 7.1.2). No code change by this check.
- **Windows gates** (Windows 11 Pro 26300, Node 24.14.0, npm 11.9.0, normal user, not elevated): `npm ci` (0 vulnerabilities), `npm test` (**942 tests / 941 pass / 0 fail / 1 skipped**: "symlinks to hardlinked files do not pass", which needs Windows Developer Mode; the Windows npm-shim, `SystemRoot`, NTFS case-folding and unreadable-journal tests ran), `npm run check`, `npm run lint` (0 errors, the same 4 sentence-case warnings), `npm run guard:test`, `npm run build` (`main.js` 1,123,410 bytes, SHA-256 `79ad490a…1f1595`) and `RELEASE_TAG=3.9.1 npm run check:release` all pass.
- **cross-spawn 7.0.6 against 7.1.2 through a `.cmd` shim:** a shim in a folder with a space (`echo args.cmd`, which runs `node echo.js %*`) received the same arguments from both versions, byte for byte, in 11 cases: spaces, double spaces, embedded and doubled quotes, empty strings (`--setting-sources ''`), the Claude `--mcp-config` JSON, trailing backslashes and `\"`, `%PATH%` and `100%`, `& | < > ^ ( ) ! ; ,`, the `--allowedTools` list and non-ASCII text. 0 differences in either version.
- **Codex through the npm `codex.cmd` (codex-cli 0.171.0):** both cross-spawn versions start `codex.cmd app-server` with OWLA's quoted `-c` overrides, and Codex's `config/read` returns them parsed correctly (`otel.exporter "none"`, `forced_login_method "chatgpt"`, `sandbox_mode "read-only"`, `notify []`, `web_search "disabled"`). The private Codex home is `…\AppData\Local\OWLA Butler\Codex Private` (a path with a space). **No Codex turn was run:** this PC's own Codex sign-in has expired ("refresh token was already used"; `account/read` returns no account), so OWLA correctly shows "Sign in to Codex". A Codex turn, stop and reconnect still need `codex login` and a re-run.
- **Live setup:** Obsidian 1.15.1 (the signed updater's package) in an isolated profile that registers only the new disposable vault `Documents/Coding/OWLA-Release-Test-3.9.1`, with two invented notes. The three built files were installed together; the running plugin reports 3.9.1. Driven over the DevTools protocol against the real `connect`, `ButlerView.send` and `stop`. No console errors.
- **Claude Code, npm `claude.cmd` (`@anthropic-ai/claude-code` 2.1.346, installed with npm into a scratch folder):** Connect passes through the shim (1.3 s, "Connected to Claude Code · Claude Pro", `opus`). **Every chat turn is refused:** "OWLA cannot run this Windows command shim: the command or an argument contains a control character the Command Prompt would misread." The current npm package's `claude.cmd` launches a native `bin\claude.exe` (`"%dp0%\..\@anthropic-ai\claude-code\bin\claude.exe" %*`), not `node cli.js`, so `windowsShimScript` does not resolve it and the multi-line `--system-prompt` hits the control-character guard in `spawnCli`. This is not caused by cross-spawn 7.1 (the guard runs before spawning; `src/cli.ts` and `src/claude.ts` are unchanged since 3.9.0), but it affects anyone whose OWLA uses an npm-installed Claude Code on Windows.
- **Claude Code, the same package's `claude.exe`:** a two-line question with quotes about the open note was answered correctly (€1,650, palette quoted) in 2.5 s. A multi-line tool turn with `"with quotes"`, `&` and `'done'` found `Bakery Order.md` through vault tools and answered BK-7731 and cardamom (4.1 s). Stop after 3 s took 0.1 s ("Draft restored · Stopped."), no OWLA-started `claude.exe` was left, and the next turn answered correctly (1.5 s).
- **Not verified here:** a Codex turn (sign-in expired), OpenCode and Hermes, and the UI checks from the 3.9.0 list (the PR does not change them).
- **Re-check of the `claude.cmd` fix (`11d8569`, same day, same PC, normal user):** `npm ci`, `npm test` (**946 tests / 945 pass / 0 fail / 1 skipped**, the same Developer Mode test), `check`, `lint` (0 errors), `guard:test`, `build` (`main.js` 1,124,506 bytes, SHA-256 `ed6100f4…77ed5a6`) and `RELEASE_TAG=3.9.1 check:release` pass. The new build was installed in the same disposable vault under Obsidian 1.15.1, and Claude Code 2.1.346 was tested through two npm shim layouts: a local `node_modules\.bin\claude.cmd` (`"%dp0%\..\@anthropic-ai\claude-code\bin\claude.exe" %*`) and a global-prefix `claude.cmd` from `npm install -g --prefix` (`"%dp0%\node_modules\@anthropic-ai\claude-code\bin\claude.exe" %*`). No real global npm Claude Code is installed on this PC, so the prefix install stands in for it. In both layouts the running process was the package's `claude.exe` itself. Connect passed (2.0 s and 0.9 s). A two-line question with `"in quotes"` answered €1,650 and the palette (4.0 s and 2.6 s). A multi-line tool turn with quotes, `&` and `'done'` found `Bakery Order.md` and answered BK-7731 and cardamom (6.1 s and 3.1 s). Stop during a streaming reply took 0.1 s ("Draft restored · Stopped.") and left no `claude.exe`. The follow-up turn answered the open question (the north-wall permit) correctly (2.5 s and 1.5 s). No console errors. The shim refusal from the first pass no longer occurs.

## 3.9.0 — macOS release check (2026-12-02, macOS)

- **Tree:** `origin/main` (`ab51c71`) with PR #34 (`site/` only: `1a4aa83`) and this release commit (`1822816`) merged locally. PR #34 later added `1b4615e` (share image, preview screenshots, `scripts/site-assets.mjs`), which is not plugin code or packaged.
- **macOS gates** (macOS 27.3, Node 24.15.0, normal user, not root): `npm ci`, `npm run check`, `npm run lint` (0 errors, the same 4 sentence-case warnings), `npm test` (**939 tests / 933 pass / 0 fail / 6 skipped**, all Windows- or NTFS-only; the case-insensitive and unreadable-journal tests ran), `npm run guard:test`, `npm run build` (`main.js` 1,121,625 bytes, SHA-256 `9f5f76d6…77a835`, the same as the cloud build), `RELEASE_TAG=3.9.0 npm run check:release`, `node scripts/package.mjs` (52 files, ZIP SHA-256 `6451ed13…49cdfa`) and `git diff --check`.
- **macOS live setup:** Obsidian 1.15.1. A new disposable vault, `OWLA-Release-Test-3.9.0`, outside iCloud, with three invented notes, opened through Obsidian's own vault-open call; no owner vault was used. The three built files were installed together and the running plugin reports 3.9.0. Driven with `obsidian eval` and real key input through `dev:cdp`. The console showed no errors after all checks.
- **+ menu:** Attach file…, Add note…, Add folder…, Add current selection (with its hint while nothing is selected) and Commands…. Commands… puts `/` in the composer and opens the slash list (20 commands).
- **Slash list:** `/su` lists `/summarize` first, then `/properties` (keyword match). `/save` before the first message is listed first, greyed, with "Send a message before saving."; Enter shows that reason and runs nothing. `//` and `see /notes/2026` open no list. `hello /` opens it after a space. Esc closes it and keeps the text. Down moves the highlight, and Tab picks (`/model` ran its action). Unavailable rows show their reasons (`/pdf-page-to-md`, `/canvas`, `/base`).
- **Prompt command with a real provider:** Claude Code 2.1.333 (`opus`). `/summarize in one sentence`, sent with Enter on the Harbour Mural note: the bubble shows `/summarize in one sentence`, and the request the bridge received starts with the prepared summarize request followed by "in one sentence". The answer was correct (budget, palette, open question).
- **Saved chat:** `/save`, named "Release check 3.9.0": the stored user message has `display` `/summarize in one sentence` and the expanded `content`. `/new`, then `/open`: the bubble shows `/summarize in one sentence` again, with the assistant reply and the "Saved chat" status.
- **Toolbar and manual model picker** (Automatic selection off) with the sidebar at 240, 280, 360 and 600 px: **+**, model, effort and Send stay on one row, all 27 px high, with no overlap or overflow; the hidden Automatic selection button takes no space. At 240 px the model button (32 px, ellipsis) is the element under its own centre, a click there opened the model list, and choosing `sonnet` updated the label. The effort menu changed to `medium`.
- **Not verified here:** Windows (`npm test` as a non-root user and the live checks), Codex, OpenCode and Hermes turns, Siri AI, and stop/reconnect, which 3.9.0 does not change. The 3.8.1 checks cover them for the unchanged code.

## 3.9.0 — release preparation (2026-12-02, Linux cloud container, root)

Not a release verification (CLAUDE.md: Linux is unsupported, the run is as root and without Obsidian).

- **Tree:** `main` at `ab51c71` plus the 3.9.0 version bump and release notes. Plugin source changes since `3.8.1`: `338e68e`, `60244e3`, `c48aa22`, `68c90d5`, `de9b73d` (composer **+** menu, slash commands, and a model-picker fix for a regression those introduced). `a55839e` and `4dc33d6` change only README, screenshots and `site/`.
- **Gates** (Node 22.23.5): `npm ci`, `npm run check`, `npm run lint` (0 errors, the same 4 sentence-case warnings), `npm test` (**939 tests / 928 pass / 0 fail / 11 skipped**: Windows npm-shim, `SystemRoot`, case-insensitive/NTFS tests, and the unreadable-journal test because the run is root), `npm run guard:test`, `npm run build` (`main.js` 1,121,625 bytes, SHA-256 `9f5f76d6…77a835`), `RELEASE_TAG=3.9.0 npm run check:release`, `node scripts/package.mjs` (52 files) and `git diff --check`.
- **GitHub CI on `ab51c71`:** `check`, `build`, `platform-tests (macos-latest)` and `platform-tests (windows-latest)` passed.
- **Still required before tagging** (CLAUDE.md "Before any release"): `npm test` and the gates on macOS and on Windows as a non-root user, and the live checks in a disposable vault, in particular the **+** menu, the slash list (filtering, greyed-out reasons, Enter on a full id, `//` and paths stay text), a prompt command's expanded request reaching a real provider while the bubble shows `/<id>`, a saved chat with a slash command reopened, and the manual model picker and toolbar at 240, 280, 360 and 600 px.

## 3.8.1 — Community review fixes (2026-11-25, macOS)

- **Why:** the Obsidian Community review of 3.8.0 (commit `512bd4c`) failed its source code check: disabling `obsidianmd/prefer-file-manager-trash-file` is not allowed (`src/main.ts` lines 241, 654 and 2430). It also listed TypeScript warnings and two CSS lint warnings. Attestations, dependencies, obfuscation and build reproduction passed.
- **Gates** (macOS 27.3, Node 24.15.0, non-root): `npm ci`, `check`, `lint` (0 errors, the 4 old sentence-case warnings), `npm test` (**929 tests / 923 pass / 0 fail / 6 skipped**, Windows-only), `guard:test`, `build`, `RELEASE_TAG=3.8.1 check:release`, `node scripts/package.mjs` (50 files: the 3.8.0 set plus the README demo GIF and screenshots) and `git diff --check`. An ESLint pass with `unbound-method`, `only-throw-error`, `no-unnecessary-type-assertion` and `no-this-alias` reports nothing. These rules are now errors in `eslint.config.mjs`.
- **Regression tests:** `tests/community-review.test.ts` (no `eslint-disable` of an `obsidianmd/` rule; no `!important` in `styles.css`) fails 0/2 on the 3.8.0 source and passes 2/2 on the fix. The export tests' fake vault now throws on `Vault.delete`.
- **Live, Obsidian 1.15.1, disposable vault with invented content:**
  - PDF export of a note: the PDF was saved, the temporary copy was gone from disk and from the vault index, nothing was moved to `.trash`, the export-copy record was cleared and the note was byte-identical.
  - Canvas picture capture without `!important`: during the capture the wrapper computed to `position: fixed`, left/top 0, 1024×800 (the window), z-index 50 (`--layer-modal`). The picture came back, OCR read both cards, and the class was removed afterwards.
  - No console errors. The vault was deleted afterwards.
- **Not changed:** the CSS lint warnings about `break-inside`/`break-after` in the print-only export rules, and the behaviour notices. Not run: Windows for this patch (the changes are platform-independent; CI `platform-tests` runs on the pull request).

## 3.8.0 — release check on `main` (2026-11-25, macOS and Windows)

The first pass found that Siri AI could not connect on macOS (see "Found"). It was fixed on `fix/siri-on-device-fallback` and re-checked live (see "Siri AI fix"). The owner confirmed the remaining Windows release checks as done and approved the release.

- **Tree:** `main` at `35875f2` (PR #20; contains `a559c3a`, the Codex `web.run` fix). `origin/main` then moved to `42b5d07` (PR #22). That commit changes only `site/`, `.github/pages-preview/`, `.github/workflows/pages.yml` and `scripts/site-assets.mjs`: no plugin source, build input or version file.
- **macOS gates** (macOS 27.3, Node 24.15.0, normal user, not root): `npm ci`, `npm run check`, `npm run lint` (0 errors, 4 sentence-case warnings, the same as before), `npm test` (**927 tests / 921 pass / 0 fail / 6 skipped**; every skip is Windows- or NTFS-only, and the case-insensitive tests ran, e.g. the case-alias unsaved read and the `read_note` 2 MB cap via a case alias), `npm run guard:test`, `npm run build` (`main.js` 1,105,391 bytes, SHA-256 `3f658a67…7c82f`) and `RELEASE_TAG=3.8.0 npm run check:release` pass.
- **macOS live setup:** Obsidian 1.15.1. A new disposable vault, `OWLA-Release-Test-3.8.0`, outside iCloud, with invented notes only, was opened through Obsidian's own vault-open call. No owner vault was used. The three built files were installed together. The running plugin reports 3.8.0 and the console showed no errors after all checks. The driver was `obsidian eval` against the real `ButlerView.send`, `decideEdit`, `stop` and `exportPdf`, plus the `undo-latest-edit` command.
- **Codex 0.169.0, `gpt-6.2-sol` (low), web search ON for every turn:**
  - Open note: the budget total (€1,950) and the open question were correct (8 s).
  - Web search: it searched the web (shown in Sources & activity) and cited the Obsidian changelog for 1.15.1. No `web.run` error, so the `a559c3a` fix holds on macOS (15 s).
  - Attached PNG: the shape and colours were described correctly (8 s).
  - Vault search: the order code and the ingredient from two other notes, each with a note citation (11 s).
  - Staged edit, Diff view "None" (the fresh-vault default): one line changed, with an Accept/Decline card. Accept kept only that line changed. **Undo** restored the note byte for byte (same SHA-1).
  - Staged edit, Diff view "Highlights in editor": the removed and added highlights marked exactly the changed line. **Decline** cleared the highlights and left the note byte-identical.
  - Stop during a turn: stopped in 0.8 s, "Draft restored · Stopped.", and no OWLA-owned Codex process was left. The next turn reconnected and answered correctly (10 s).
- **Claude Code** (`opus`, medium): connected, and a `read_note` tool turn answered correctly (5 s).
- **Settings:** all seven tabs render with their settings and no console errors: General (11 items), Codex, Claude, OpenCode, Hermes (4 each), Siri AI and Automatic (1 each).
- **PDF export copy (final code):** `Harbour Mural.pdf` saved in 2.7 s (1 page, PDF 1.4). The temporary copy was removed, the note was unchanged, and the command palette still opens, so `Modal.prototype.open` was restored. Exporting to the case variant `harbour mural.PDF` is refused.
- **Found — Siri AI does not connect on macOS:** with Siri AI turned on, Connect fails with "Siri AI: Private Cloud Compute is unavailable: Private Cloud Compute is not available in this context. Please use the Terminal app." `/usr/bin/fm quota-usage --model pcc` run from a non-Terminal shell gives the same refusal. On this Mac, Apple's `fm` serves Private Cloud Compute only to processes started from Terminal. Since 3.8.0 made Siri AI Private-Cloud-Compute-only, Siri AI cannot connect from Obsidian here. OWLA shows the cause clearly, and nothing crashes. The cause is commit `289c5aa`, which made Siri AI Private-Cloud-Compute-only.
- **Siri AI fix (same day):** the on-device `system` model is restored as the fallback when Private Cloud Compute is refused, with its bounded transcript and core tool subset, and PCC stays preferred where Apple allows it. Investigation: `fm quota-usage --model pcc` reports PCC as available from Terminal.app (`fm respond --model pcc` answered) but unavailable from Obsidian, from a TTY wrapper (`script`) and from a launchd job, so the refusal follows the launching app and is not something OWLA can change. Gates on the fix tree: `check`, `lint` (0 errors, 4 warnings), `npm test` (**927 / 921 pass / 0 fail / 6 skipped**, Windows-only), `guard:test`, `build`, `RELEASE_TAG=3.8.0 check:release`, `node scripts/package.mjs` and `git diff --check` pass. Live in the same disposable vault after installing the fixed build: Siri AI connects with the status "on-device model only. Private Cloud Compute: … Please use the Terminal app." and offers only `system`. A turn about the open note answered correctly (cardamom) in 13.7 s through three `read_note` calls. No console errors. The fix does not affect Windows: Siri AI is never offered there.
- **Windows evidence (reported by the Windows session, 2026-11-25, Windows 11, non-root, Obsidian 1.15.1):** on the PR #20 tip `a559c3a`, whose tree matches `main` `35875f2`: `npm test` 926 pass, 1 skipped, plus `check`, `lint`, `build` and `check:release`. CI `platform-tests` (windows-latest, macos-latest) and `check` passed on `35875f2`. Live in a disposable vault with Codex `gpt-6.2-sol`, web search off: chat about the open note, an attached image, vault search with cited notes, a staged edit shown as editor highlights with Accept and with Decline (Decline restored the note), the General and Codex settings tabs, and Connect Codex. A separate session reproduced the `web.run` bug and confirmed the fix live with `codex-cli 0.171.0` on Windows 11.
- **Windows checks beyond the evidence above:** the owner reported on 2026-11-25 that the remaining Windows release checks are done and approved the release. Their individual results are not recorded here. The list from the first pass, for reference:
  - Codex cancellation and reconnect.
  - Claude Code connect, tool turn, cancellation and reconnect, including multi-line instructions through a real npm `claude.cmd` shim.
  - OpenCode connect, tool turn, cancellation and reconnect.
  - Hermes connect, tool turn, cancellation and reconnect, and confirming that Hermes uses its private home.
  - Undo of an accepted edit.
  - Detached-view cleanup, and raw drawing/Canvas/Base safety in the running app.
  - PDF continuation reuse, external modification, Stop/new chat/close, and password/failure paths in the running app.
- **Not verified on macOS here:** OpenCode and Hermes turns, Automatic selection, layouts at 240/280/360/600 px, and a screenshot of the editor highlights. The highlights were checked through the DOM, because the background window did not repaint for `dev:screenshot`.

## 3.8.0 — release preparation (2026-11-25, Linux cloud container, root)

This run is **not release verification**: it ran on Linux as root, without Obsidian, providers or a vault. It only shows that the release tree passes the CI gates against the test stubs.

- **Changes on the release tree:** version 3.8.0 in `manifest.json`, `package.json`, `package-lock.json` and `versions.json`; `obsidian` type package pinned to `1.14.4` (the lockfile already resolved it); one system-prompt sentence about `propose_page_breaks` corrected, with a regression test that fails on the old text; documentation.
- **Gates:** `npm ci`, `npm run check`, `npm run lint` (0 errors, 4 sentence-case warnings), `npm test` (**926 tests / 915 pass / 0 fail / 11 skipped**: the Windows- and macOS-gated tests and the unreadable-journal test, which root cannot exercise), `npm run guard:test`, `npm run build` (`main.js` 1,105,347 bytes), `RELEASE_TAG=3.8.0 npm run check:release`, `node scripts/package.mjs` (44 files, the same SHA-256 on two runs) and `git diff --check` pass. `npm audit` finds 0 vulnerabilities.
- **Found by this run:** the first `scripts/package.mjs` run refused the new changelog because it quoted a Windows home-folder path pattern; the wording was changed. The tag workflow's package step would otherwise have failed.
- **Still required before tagging (CLAUDE.md, "Before any release"):** `npm test` on macOS and on Windows as a non-root, non-Administrator user on this exact tree; the live checks in a disposable vault, in particular a macOS pass of the final export-copy code and Siri AI, real provider connect, tool turn, cancellation and reconnect on Windows, and Claude Code, OpenCode and Hermes turns with the new tools. The `platform-tests` CI job runs the suite on GitHub's Windows and macOS runners, but those runners' accounts have administrator rights and no Obsidian, so it does not replace these checks.

## 3.8.0 — Windows audit and live check (2026-11-25, Windows 11, disposable Test vault)

- **Setup:** Obsidian 1.15.1 (the app's own signed updater) in an isolated profile that registers only `Documents/Coding/Test`, so no iCloud vault was opened. The built `main.js`, `manifest.json` and `styles.css` were installed together and reloaded. The checks ran against the executed plugin copy, driven over the DevTools protocol. No provider connection, model turn or account was used.
- **PDF export (internal route):** a 5-page CRLF note exported in 0.85 s. The copy got 1 page break, the read-back found no stranded heading, the copy was deleted, the note was unchanged and the export-copy record was cleared.
- **Taken output:** exporting to an existing `Export Test.pdf`, or to its case variant `export test.PDF`, is refused and the file stays byte-identical. The next free name is `Export Test 1.pdf`. `NUL` and `con.pdf` are refused as output names.
- **Crash leftovers:** an unchanged recorded copy is deleted after a real plugin reload. A recorded copy the user edited is kept. The record is cleared.
- **Organization journal:** a 40-move batch (about 80 journal rewrites under real Defender) finished in 2.5 s. No temp files were left and links were updated.
- **Popout window:** text selected in a PDF in a popout. Before the fix, "Add PDF selection to OWLA" was unavailable there. After it, the command is offered, the selection is added with its page, and the OWLA context menu appears (Add page, Copy link, Add selection, Copy selected text). The main window still works (page 2).
- **CRLF reviewed edits:** `read_note` → `propose_edit` → apply on a closed CRLF note keeps CRLF. Decline restores the exact bytes. A note changed after the proposal is refused and not written. With the note open, the edit goes through the editor. Obsidian then saves that note as LF, as it does for any editor edit.
- **Guards:** a case-alias `read_note` works on NTFS. An excluded folder and its case variant are refused, `NUL.md` is refused, and search does not return excluded text. Settings show no Automatic option and no Siri AI tab on Windows.
- **Packaging:** `node scripts/package.mjs` builds the ZIP on Windows (44 files). The build is reproducible (same SHA-256 twice), Windows' ZIP reader opens it, and `main.js` inside matches.
- **Gates:** `check`, `lint` (0 errors, 4 sentence-case warnings that predate this work), `guard:test`, `build` and `check:release` pass. `npm test` gives 925 tests, 924 pass, 0 fail, 1 designed skip, and 10 consecutive full runs were green. Details: [audits/3.8.0/07-windows-audit.md](audits/3.8.0/07-windows-audit.md).
- **Still required before a stable release:** real provider connect, tool turn, cancellation and reconnect on Windows, plus the macOS run.

## 3.8.0 — release candidate (2026-11-23, macOS, Agentbrain)

Prepared, not committed, tagged or pushed. Review: `audits/3.8.0/REVIEW-3.8.0.md` (B1 and S1–S3 resolved, see its addendum).

- **Local gates (final tree):**
  - `npm run check`, `npm run lint` (0 errors, 8 warnings, the same as before), `npm test` (**884 total / 878 pass / 0 fail / 6 skipped**, the Windows-only tests), `npm run build` (1.0 MB), `npm run guard:test`, `RELEASE_TAG=3.8.0 npm run check:release` and `git diff --check` all pass. `npm audit --omit=dev` finds 0 vulnerabilities.
  - `node scripts/package.mjs` produced a 44-file ZIP (`7d56d7d1…`), 3.7.0's 43 files plus the new `owla-obsidian-guide` skill. It contains no sources, tests or `data.json`.
- **Install:** `main.js` (SHA-256 `855c0ce4…be50fade1d9`), `manifest.json` and `styles.css` were installed in Agentbrain. The previous 3.7.0 files and `data.json` were backed up first. The plugin was reloaded with `obsidian plugin:reload`: version 3.8.0, no console errors, and `data.json` unchanged (same SHA-1) after all checks.
- **Driver:** `obsidian eval` called the real `ButlerView.tool`, `exportPdf`, `decideEdit` and `send`. Fixtures are in `OWLA Butler Test/3.8.0 live/`.
- **PDF export (Obsidian 1.15.1):**
  - Route B (Obsidian's own exporter, no dialog) saved `Export Layout.pdf` (43 KB, 2 pages) at the exact path in 2.4 s. The temporary tab was closed, and `Modal.prototype.open` was restored: the command palette still opens.
  - The read-back found the stranded heading that the pre-export estimate predicted.
  - With the `propose_page_breaks` edit accepted, the second export (`Export Layout 1.pdf`, collision suffix) had no stranded heading. So Obsidian's print renderer honours the `owla-page-break` div.
  - Revert restored the note.
  - Excluded notes and excluded or hidden output folders are refused.
- **Card and confirmation:** the chat card opens the confirmation dialog. Cancel writes nothing. While the note's edit is pending, Export is refused with a notice; after Accept, the export saved `Export Layout 2.pdf` with a clean read-back.
- **Real model turn:** Codex `gpt-5.6-sol` (low), 41 s. It called `export_pdf`, staged the page break with `propose_page_breaks`, re-checked the estimate on the staged preview, and left both for review.
- **PDF selection:**
  - A real page render produced a JPEG data URL of 22 KB, and a second request reused the cache.
  - The password-protected `locked.pdf` was dropped with a notice, without blocking.
  - An excluded PDF selection was refused.
- **Properties and outline with real YAML:**
  - Set, rename and checkbox changes kept the comment, the date value and the key order, and `done` stayed a checkbox.
  - A section move keeps blank-line spacing. This was found live and fixed, with a regression test.
- **Excalidraw:**
  - The 124-stroke handwriting drawing lists located ink clusters, and `read_note` at offset 5000 returns the redirect, not drawing data.
  - A plain note that mentions `excalidraw-plugin:` reads normally (S1).
  - On the original 289-element evidence drawing (decompressed in memory, read-only), the summary is 3,125 chars with 13 located clusters, and `delete_cluster {cluster:"all"}` removes all 274 strokes in one operation.
- **Not verified:** a Windows live pass; Claude Code, OpenCode and Hermes model turns for the new tools (exposure is checked by unit tests only); route A (dialog fallback) in the real app (unit-tested only); and whether Community review accepts the scoped `Modal.prototype.open` capture used by route B.

## 3.7.0 — GitHub release (2026-11-20)

- **Source:** tag `3.7.0` on `main` at `a1e4f27` (PR #2 merged the RC, PR #3 the
  release notes). "Check plugin" CI passed on that commit; the `3.7.0-RC` branch
  was deleted after it was fully merged.
- **Local gates on that tree (macOS):** check, lint, `npm test` (782 / 776 pass /
  0 fail / 6 Windows-only skips), guard:test, build, `RELEASE_TAG=3.7.0
  check:release`, the workflow's metadata check, ZIP packaging (43 files) and
  `npm audit --omit=dev` (0 vulnerabilities).
- **Release workflow:** passed and created a draft with only `main.js`,
  `manifest.json` and `styles.css`. The downloaded assets match the local build
  by SHA-256 (`main.js` `e6a53c76…adbbf2`), and `gh attestation verify` passed
  for all three (signed by `.github/workflows/release.yml` at `refs/tags/3.7.0`).
- **Installed draft assets:** copied into Agentbrain and reloaded: version 3.7.0,
  no console errors, `data.json` unchanged; one Automatic turn read a note and
  answered correctly through Claude Code (23 s).
- **Published:** non-draft, marked Latest; asset downloads and the default-branch
  `manifest.json` (3.7.0) are publicly reachable.
- **Not verified:** Windows live pass, Codex and OpenCode model turns (usage
  limits), and that the Community directory has picked up the update.

## 3.7.0 RC — macOS live release checks (2026-11-20, Agentbrain test vault)

The post-review checks from `audits/3.7.0-rc/windows-independent-followup.md`
§6, run on macOS against the installed build in the running app.

- **Host and install:** macOS, Obsidian 1.15.1, Node 24.15.0. The exact
  `main.js`, `manifest.json` and `styles.css` were installed in Agentbrain
  (previous files and `data.json` backed up first), the plugin was reloaded
  with `obsidian plugin:reload`, and the running copy was confirmed by its
  SHA-256 and the new PDF cache budget (`maxBytes` 67,108,864). No console errors.
- **Driver:** `obsidian eval` called the real `ButlerView.send`, `tool`,
  `decideEdit` and `stop`. Fixtures are in `OWLA Butler Test/3.7.0 live/`.
- **Providers (connect, one read_note tool turn, Stop mid-reply, disconnect and
  reconnect):**
  - Claude Code 2.1.328 (Claude Pro): all pass. Tool turn 7 s, reconnect 3 s,
    no Claude child left after Stop or turn end.
  - Hermes, via its private home with `nous:anthropic/claude-haiku-5.5`: all
    pass. 141 models, 97 with image input, 132 with a models.dev context
    window. The user's `~/.hermes/sessions` was not written; the private home
    has no `vault/` entry and its `.env` has no PATH/ComSpec/PATHEXT lines.
    The user's Hermes default (`opencode-go:qwen/qwen4-max:free`) was refused
    by OpenCode Go (HTTP 400); OWLA showed the provider's cause.
  - Codex: connect and reconnect pass; no model turn possible (usage limit,
    reset 22/11/2026), reported correctly.
  - OpenCode: connect (74 models) and reconnect pass, no server left running;
    no model turn possible (paid balance empty, free models at the shared limit).
  - Automatic selection (macOS): one real turn routed to OpenCode, survived two
    provider refusals by retrying, and answered correctly in 13.6 s.
- **CRLF Markdown (closed and open note):** highlights mark exactly the changed
  line with no stray `\r`. **Found and fixed live:** for a closed CRLF note the
  provisional apply wrote LF, so a proposal that was then declined still
  rewrote every line ending. Closed CRLF notes now keep their CRLF (`writeEdit`).
  Re-verified live: Decline and Undo leave the file byte-identical (same
  SHA-1), Accept changes one line and keeps CRLF, and a note changed on disk
  after the proposal refuses the decline ("your newer text was preserved"). An
  open note goes through Obsidian's editor, which saves LF itself.
- **Path guards:** a case alias (`owla butler test/readme.md`) reads the real
  file. Excluded folders, also through aliases, are refused, as is `../`
  traversal. Backslash folders get the forward-slash hint. A CRLF canvas reads
  correctly and stays byte-identical.
- **PDF cache:** continuation reads reuse one parsed document; an external
  rewrite invalidates it (re-parse on the next read); Stop and New chat empty
  it; the 111 MB `Annotation QA.pdf` is read but not kept; a damaged PDF
  ("Invalid PDF structure") and a qpdf AES-256 password PDF ("The PDF is
  password-protected…") fail clearly and are not cached.
- **View lifecycle:** closing and reopening the OWLA view left no observers and
  no errors.
- **Gates (final tree):** `npm run check`, `npm run lint`, `npm test`
  (**782 total / 776 pass / 0 fail / 6 skipped**, the Windows-only tests, run
  twice), `npm run build` (993.2 kb), `npm run check:release`,
  `npm run guard:test`, `git diff --check` pass. `node scripts/package.mjs`
  produced a 43-file ZIP whose `main.js` matches the build; no sources, tests or
  secrets inside.
- **Settings:** test turns persisted temporary provider overrides into
  `data.json`; the backup was restored byte-identically and reloaded. A
  model-refusal record the Automatic turn wrote (`groq/allam-2-7b` rejects
  reasoning settings) was kept, since OWLA uses it to skip that model.
- **Not verified here:** everything that needs Windows hardware (npm `claude.cmd`
  multiline turn, Automatic staying unavailable on Windows, NTFS/junction
  behaviour), Codex and OpenCode model turns (account limits), and the remote
  CI/release assets.

## 3.7.0 RC — Windows independent verification (2026-11-20)

This entry supersedes Windows gate assertions from the earlier hardening
pass, without changing the historical macOS live-check record below.

- **Host:** Windows 11 (build 26300), Node 24.14.0, npm 11.9.0; branch
  `3.7.0-RC`, base `81540fb`. Dependencies already installed; no lockfile or
  dependency update was required. Ubuntu CI/release workflows use Node 22, so
  this run does not establish identical behavior under that runtime.
- **Final gates (after the follow-up fixes):** `npm run check`, `npm run lint`
  (0 problems), `npm test` (**774 total / 773 pass / 0 fail / 1 skipped**),
  `npm run build` (**993.2 kb**, esbuild display), `npm run check:release`,
  `npm run guard:test` and `git diff --check` passed. The full suite was run
  repeatedly; the only intermittent failure observed was an opencode-lifecycle
  scratch-folder teardown hitting a transient Windows EPERM under parallel
  load, not a product assertion — its cleanup now retries on
  EPERM/EBUSY/EACCES and subsequent runs were green.
- **Follow-up fixes:** every defect from the independent review was fixed with a
  regression — recovery-journal read-failure preservation (observed RED then
  GREEN), absolute Node resolution for npm shims, stale Hermes
  credential-directory sweep, lone-CR `.env` filtering, system-directory
  artifact validation, CRLF apply/rollback offsets, external-PDF cache identity,
  graph pagination continuation, UTF-8 sample-boundary decoding, case-alias
  unsaved reads, single view-level observer cleanup, post-trim routing
  eligibility, atomic history persistence and PDF lease-release eviction.
  Findings, fixes and file references are tabulated in `AUDIT.md`.
- **Dependency scan:** `npm audit --omit=dev --json` returned **0 advisories**
  across all severities. This scans production dependency advisories, not
  arbitrary application vulnerabilities or development dependencies.
- **Skip accounting:** the visible runner skip is the genuine file-symlink
  test requiring Windows Developer Mode. Some pre-existing tests also return
  early on unsupported platforms; a green runner total is not evidence those
  opposite-platform bodies executed. Hard-link and junction containment tests
  do execute on this Windows host.
- **Optional ZIP packaging:** `node scripts/package.mjs <scratch-output.zip>`
  passed metadata/content preflight but failed at `spawnSync zip ENOENT`. The
  external `zip` executable is absent here. This is distinct from the passing
  three-file release check. The Ubuntu release workflow runs packaging; its
  result and downloaded artifacts have not been verified by this local run.
- **Live availability:** desktop discovery reports Obsidian not running; no
  existing Obsidian debugging endpoint was available on the checked local
  ports. Unit/fake-protocol evidence must not be labelled a live-vault pass.

### Windows release checks still required

- Install the exact final `main.js`, `manifest.json` and `styles.css` together
  in the disposable Test vault, keeping prior plugin files and `data.json`;
  reload and verify the executed runtime copy, not merely the source file.
- Exercise actual installed Codex/OpenCode/Claude/Hermes connect, one tool turn,
  cancellation and reconnect. In particular, test multiline instructions
  through a real npm Claude shim and confirm Hermes uses its private home.
  Do not induce real quota exhaustion or log credentials.
- Exercise CRLF Markdown proposal highlights, Accept/Decline and stale-text
  refusal; preserve raw drawing/Canvas/Base safety and excluded/case-alias
  guards. Verify detached-view cleanup and that Automatic stays unavailable
  on Windows.
- Exercise PDF continuation reuse, external modification, Stop/new-chat/close
  and password/failure paths in the running app. Snapshot-consistent cache
  identity and immediate in-flight parse cancellation remain scoped follow-ups.
- Re-run optional ZIP packaging with its `zip` prerequisite, inspect the ZIP,
  and verify remote CI/release assets before publication.

Evidence map: [Windows handoff](audits/3.7.0-rc/REVIEW-windows-hardening-pass.md),
[consolidation log](audits/3.7.0-rc/windows-consolidation-log.md),
`tests/audit-win-*.test.ts`, and the cumulative 3.7.0 RC entry in `AUDIT.md`.


## 3.7.0 — live release check (2026-11-19, Agentbrain test vault)

- **Gates (final tree):** `npm run check`, `npm run lint` (0 problems), `npm test` (488 pass, 0 fail), `npm run build`, `RELEASE_TAG=3.7.0 npm run check:release`, `npm run guard:test` and `node scripts/package.mjs` (43 files) pass.
- **Install:** the 3.7.0 build was installed in Agentbrain (previous plugin files backed up first) and reloaded with no console errors. Test files live in `OWLA Butler Test/3.7.0 live/`: a table note and a copy of the real 124-stroke handwriting drawing from the original incident.
- **Tables:** in the running editor, **Select table** is offered only inside a table, selects the whole table (including a `|-|:-:|` delimiter and a one-column table) and ignores a table look-alike in fenced code; **Add table to chat** attaches it as a chip and shows a notice outside a table. A trusted right-click (DevTools protocol) on a rendered Live Preview table showed that the editor menu comes from the cell's own editor, so the menu item never appeared; fixed by mapping the cell back to its table, then verified: "Add table to OWLA Butler" appears beside Obsidian's Row/Column items and attaches the whole table.
- **PDF:** right-click on a rendered page → **Copy link to page** put `alpha,p.1` on the clipboard.
- **Handwriting OCR:** `read_excalidraw` with `visual:true` returned the picture plus OCR containing `742, 16km/h` (2.9 s cold, 1.6 s warm). The OCR binary build was separately verified on this Mac (one shared build for parallel calls, no partial file).
- **Live turns:** "add a graph, describing this calculation" on the drawing routed automatically to a vision-capable model (Claude Code Haiku), took 3 tool steps (read, render + OCR) instead of the original 22 rounds, read the values correctly and proposed a new note. Accept created it; an edit to an existing note was accepted and undone byte-identically; a second proposal was declined and left the note unchanged.
- **Hermes, found and fixed live:** (1) every connect deleted the private home's own `state.db`/`processes.json`, so the private gateway refused `session/new` from the second connect on ("state.db was replaced underneath the gateway"); the stale-copy cleanup now runs once per private home. Three consecutive connects then succeeded (141 models, 99 image-capable from the models.dev catalogue). (2) A failed connect left the `hermes acp` child half-connected, so the next connect silently did nothing. (3) A provider usage limit made Hermes retry for up to 3 × 600 s while OWLA showed "responding…"; the private config now makes one attempt. (4) Hermes reported the failure only as "Internal error"/`admitted_turn_failed`; OWLA now shows the streamed cause and marks the limit. Verified live: the turn ended in 8 s with the 429 explanation, Hermes was marked limited, and the next automatic turn skipped it.
- **Not fixed, noted:** with Codex and Hermes limited, automatic selection chose a free OpenCode vision model for a one-sentence question about the drawing; that model looped through about 50 tool calls until the existing 40/50-call guard stopped it, and then misreported that the path was rejected. Every tool call had succeeded. This is model behaviour plus routing preference, not a regression; model-profile tuning is a follow-up.
- **Not verified:** Windows, Codex turns (usage limit until 22/11/2026), a successful Hermes model turn (its routed provider was rate-limited), and Community-review readability of the minified bundle.

## 3.6.0 — Hermes Agent and Excalidraw file forms (2026-11-17)

- **Gates (final tree, after all source edits):** `npm run check`, `npm run lint` (0 errors, 0 warnings), `npm test` (311 pass, 0 fail), `npm run build`, `npm run check:release` (version 3.6.0, three-file bundle, full notices and embedded reference pack) and `npm run guard:test` pass.
- **Protocol, without inference:** a local fake `hermes acp` peer exercised the real `HermesBridge` against its HTTP MCP endpoint. `session/new` received the loopback MCP URL and bearer token; `tools/list` exposed the single offered tool; `tools/call` returned `TEST_TOOL_OK`, which streamed back as the answer; OWLA's instructions were present in the prompt. This covers tool registration, MCP authentication and the streaming path.
- **Live turn (Agentbrain vault, final build):** after reload, `Connect Hermes` discovered 153 models from the user's connected providers. A short prompt sent through the bridge's actual `run()` with a free NVIDIA model answered exactly `LIVE HERMES OK`; the bridge returned to its resting state. The Nous provider was out of its daily included usage during this session (HTTP 402), so no Nous turn was possible.
- **Isolation:** the private Hermes config now reports `platform_toolsets.acp: [web]` while **Allow web search** is on, with plugins, MCP servers, memory and user profile disabled. `sessions/`, `state.db*`, logs, history, plugins, hooks, memory, persona and gateway state are excluded from the mirror of the user's Hermes home; `auth.json` and `.env` stay reachable. A local probe re-checked the config and protocol after this change.
- **Cross-provider routing:** six tests in `tests/hermes.test.ts` cover tool naming, private config and exclusions, error messages, settings migration, canonical model keys and switching to the same model on another provider.
- **Excalidraw work (other agent, reviewed here):** staged source changes handle `.excalidraw.md`, `.excalidraw` JSON and plain `.md` drawings, and recognise a drawing note opened in Excalidraw as the active file. Its tests (`tests/visual-files.test.ts`, `tests/visual-context.test.ts`) pass; the previous agent verified the context path live in School. Accept/decline on a plain `.md` or `.excalidraw` drawing was not exercised live here.
- **Not verified:** a live tool call using a real Hermes model, web search through Hermes, a real usage-limit recovery, Windows, and accept/decline of Excalidraw drawings. No commit, tag or push was made.

## Selection attachment card — 2026-11-16

- **What changed.** A text selection added to the chat now appears under the sent message as an attachment card, like an attached note: the text-select icon, the vault path and the excerpt it carries. Before this, the selection only existed as a composer chip and vanished on send, so it was impossible to tell that it went with the prompt. A selection added while a reply is still running is marked **next message**, because it waits for the message after the running one.
- **Unit tests.** Two tests in `tests/core.test.ts` cover `sentCards` and `selectionExcerpt` in `src/core.ts`: the card list keeps the selection first with the `text-select` icon, the label `Selection · <path>` and the collapsed excerpt, and the preview collapses whitespace, clips at 140 characters and ends with an ellipsis.
- **Live check (macOS, School vault).** An isolated bundle was built from release 3.5.0 plus only this change (`git archive HEAD` plus the patch, so another agent's in-flight work stayed out), installed in the School vault and the plugin reloaded. With every provider bridge stubbed (`bridge.run` returned a fixture answer) and the visible feed swapped for a detached node, one send produced exactly one `.owla-sent-attachment` card: label `Selection · Latin/studying/Studying for Latin Exam 1-26.md`, excerpt `den Ebenfalls und mehr`, icon present. The request the bridge received contained `SELECTED TEXT from Latin/studying/Studying for Latin Exam 1-26.md` and the excerpt, the composer and selection list were cleared after the send, and the turn was recorded in the chat history. The composer chip read `Selection · …next message` while a turn was running and `Selection · …` when idle. The visible chat was restored afterwards: feed, composer, selections, history and the automatic-selection preferences are back to their earlier values.
- **Layout.** The card was rendered with the plugin's own `styles.css` in a headless browser: the icon sits on the label's line, the excerpt wraps under the label in faint italic, and the attached-note card is unchanged.
- **Gates.** `npm run check`, `npm run lint`, `npm test` (294 pass, 0 fail at the time of the run) and `npm run build` pass. `npm run check:release` failed only because another agent had bumped `package.json` to 3.5.1 without updating `package-lock.json`; that release work was left untouched.
- **Not verified.** No real provider turn was made with the card (the bridge was stubbed), and the tooltip with the longer excerpt was not exercised live.

## Windows parity hardening — 2026-11-13

All verification ran on macOS; no Windows machine was available this session and no real Windows CLI was spawned. Nothing touched a vault.

- **Method.** The Windows rules in `src/cli.ts` (`isCliExecutable`, `findCliExecutable`, `defaultCliDirectories`, `windowsSystemDirectory`/`taskkillPath`/`comSpecPath`, `shimInterpreterTrusted`, the `ComSpec` pin in `sanitizedEnv`, `terminateProcessTree`) take the platform as a parameter, so `tests/cli.test.ts` runs the same assertions on every host. On this Mac they ran against the simulated Windows rules (`platform: 'win32'`); on Windows they will run for real. Previously every Windows test early-returned off Windows, so none of these rules was checked on this machine before.
- **Termination tests spawn real processes.** With `platform: 'win32'` the Windows taskkill path does not exist on macOS, which exercised the documented fallback (the direct child): a held child was killed within the 5 s deadline (30 ms in the run). A second, already-exited child was then passed to the Windows path and nothing was targeted, matching the PID-reuse guard. A POSIX test confirmed the detached process group is still killed after the refactor.
- **cross-spawn behavior.** Verified by reading the installed `node_modules/cross-spawn/lib/parse.js`: a command whose file does not end in `.com`/`.exe` is re-run as `cmd.exe /d /s /c "…"` with `parsed.command = process.env.comspec || 'cmd.exe'`, read from the parent's environment. This is the basis for the `ComSpec` trust check and the environment pin.
- **Line endings.** Verified by inspection that every protocol reader trims records before `JSON.parse`, so CRLF output from a Windows CLI cannot break a Codex, Claude Code or OpenCode connection. No change was needed.
- **Gates on this Mac.** `npm run check` (strict TypeScript), `npm run lint`, `npm run build`, `npm run guard:test`, and `node --import tsx --test` over every test file except `tests/auto-route.test.ts`: **144 pass, 0 fail**, including the eight new Windows tests. The excluded file and `src/model-profiles.ts` carried another agent's uncommitted in-flight changes (three failures about OpenCode model profiles, files modified 17:36 during this session) and were left untouched per AGENTS.md; `auto-route.test.ts` imports none of the files this work changed (`src/cli.ts`, `src/opencode.ts` launcher discovery, `tests/cli.test.ts`).
- **Still open on Windows hardware:** re-run the suite on the Windows test machine from the 2026-11-12 follow-up; confirm the `ComSpec` pin inside a real assistant's environment; connect one `.cmd`-shim CLI (an npm-installed assistant) normally, and once with a deliberately redirected `ComSpec` to confirm the refusal message and that no other interpreter runs.

## OpenCode live tool turn — 2026-11-13 (3.1.2 release blocker)

- **Result:** blocked by OpenCode's shared free-model usage limit. The bridge connected to **OpenCode 2.3.0** and reported **75 models**; the script selected the free model `opencode/iceman-free` (zero input/output cost). The single allowed turn failed with "OpenCode usage limit reached. Wait for the reported reset time." before any tool call, so the exact-name permission rule (`owla_read_note`) was not exercised live. No retry was made.
- **Ancestor plugin check:** not reached; the usage limit occurred during the turn, after connect, so the ancestor-plugin-did-not-run assertion was not evaluated. The unit tests in `tests/opencode.test.ts` still cover the permission rule.
- **Version:** OpenCode 2.3.0 (bridge reported `opencode v2.3.0`).
- **Model ID:** `opencode/iceman-free`.
- **Action taken:** recorded here per `HANDOFF.md` Task 1. The release waits on the owner's decision (ship with this limitation stated in `AUDIT.md`, or run the check once the free-model limit resets). No code change was made.

## Windows support follow-up — 2026-11-12

- **139 automated tests** pass on Windows on top of 3.0.2, including `.cmd` PATH discovery and argument preservation, Windows storage defaults, case-insensitive vault containment, macOS-only Automatic routing, the fake OpenCode bridge and the 3.0.1/3.0.2 main-branch updates. TypeScript, lint, build and three-file release checks also pass.
- The freshly built `main.js`, `manifest.json` and `styles.css` were installed in the Test vault and SHA-256 verified against the build; the enabled plugin list was unchanged. Obsidian was updated from 1.12.7 to 1.15.1 so it meets the plugin minimum of 1.14.5. After approving the vault's first-open prompt, OWLA's ribbon command appeared, confirming the plugin loaded.
- In the live Windows settings, the provider selector offered Codex, OpenCode and Claude Code, with no Automatic option. Deterministic tests also cover hiding Apple Foundation Models automatic-model settings outside macOS. The settings review exposed a Mac-specific executable-detection message; the final build changes it to device-neutral copy and is installed in the vault, but still needs an Obsidian restart to become the running copy.
- Installed the signed OpenCode 2.2.7 Windows CLI at `%LOCALAPPDATA%\Programs\OpenCode`, added the folder to the per-user `PATH`, and verified `opencode --version` from Command Prompt. OWLA auto-detected the same executable and its live bridge loaded 12 models.
- All 12 catalog entries reported zero input/output cost. The single approved live prompt selected `opencode/big-pickle` and was rejected by OpenCode with its shared free-model usage-limit response; no answer completed and no retry was made. OpenCode displayed a reset of 13 November 2026 at 01:00.
- `opencode auth list` reported no saved credentials on Windows, and `OPENCODE_API_KEY` was unset. No sign-in was attempted. The exhausted response is therefore not evidence that Windows was logged into the Mac account; it came from OpenCode's server-side free-model limit. The exact cross-device quota identity is controlled by OpenCode.
- OpenCode security checks verify deny-by-default session permissions, an allowlist limited to OWLA tools, bundled skills and optionally enabled web search, removal of native shell/file/MCP tools, and preservation of the user's normal auth data path and provider environment variables while global config/plugins remain isolated.
- Earlier provider checks below are historical and were not repeated.
- `npm run guard` and `npm run guard:test` could not execute because their referenced `scripts/vault-guard.mjs` and `scripts/vault-guard.test.mjs` files are absent from this checkout.

## 3.0.0 provider framework and OpenCode — 2026-11-12

The provider layer was built as one shared contract, so every assistant behaves the same and a new one only needs its own bridge. The OpenCode path was verified against the installed **OpenCode 2.2.7** binary and against a deterministic fake server. Every check ran with OpenCode's data, config, state and cache directories redirected into `/tmp`, so the machine's real OpenCode state was never read or written. No vault, note or user credential was touched. The shipped bridge redirects only the config folder; OpenCode's global `opencode.db` holds OWLA sessions until the end-of-turn delete. Do not delete history.

**Live checks against the installed binary**

- OWLA started OpenCode with its own random password, waited for the API to answer, and read the catalogue: **12 models**, all reported with their price, accepted input modalities, context window and reasoning variants. The `opencode` provider models report zero cost and image input, which is what the automatic router weighs.
- The private session directory contained the configuration, the tool payload, the skill payload and the plugin. The configuration denied everything and pointed at the plugin directory.
- The bundled plugin **loaded** (`owla.butler` reported active in the plugin registry), and the bundled skill `owla-formatting` appeared in the registered skill list. The session rules applied: the agent's effective permissions contained the deny-all entry.
- The registry was empty until the location was activated. This was found during the check: OpenCode fills the plugin and skill registry when the location's services boot, which happens on the first session in that directory. OWLA creates the session in the same directory it starts the server in, so the tools and skills are in place before the first turn.

**Deterministic checks**

- **128 automated tests** pass, strict TypeScript passes, and the Community source lint rules report zero errors and zero warnings. New coverage: the OpenCode version gate, executable discovery, model decoding, the permission ruleset, skill adaptation, usage decoding, the exhaustion rules and the instruction text.
- The bridge test drives the real bridge code against a fake OpenCode server: it starts the process, writes the workspace, loads the catalogue, creates a session, streams the answer, **calls back into OWLA over the loopback endpoint**, returns the tool result to the model, reads the usage limits and tears the process down. The tool call and its arguments were observed on the OWLA side.
- A separate end-to-end check with a mock OpenAI-compatible provider confirmed the shape of the whole loop: the model was offered exactly the OWLA tool and the skill tool, the tool ran, and its result reached the answer.

**Limits, stated plainly**

- **No live model turn completed.** OpenCode's free models are currently exhausted on this machine and answer with `provider.free-limit`, a typed error that carries the reset time. The free limit is global across the free models, not per model; that was confirmed by trying three different models. The provider was therefore not able to answer, and OWLA reports that honestly rather than as a made-up quota.
- The exhaustion rules are covered by unit tests against recorded provider reports, not by a real exhausted account.
- **New Obsidian tools and the Automatic provider are covered by unit tests only.** `query_vault_graph`, `propose_properties`, link checks on proposals, block reads and the automatic provider decision have deterministic tests; none was exercised in a live Obsidian vault or with a live model turn in this record. The Codex **Verify connection** button and the settings dividers were checked by type-check, lint and build, not by opening settings.
- **Claude Code was not verified end to end in this record.** Unit tests cover the version gate, argument building, model decoding, tool naming, image and tool content, plan-limit decoding, exhaustion, cited web sources and error wording. A source comment records that with Claude Code 2.1.322 the telemetry switches hide the live model list, which is why OWLA no longer sets them; that observation is not otherwise evidenced here. A live headless turn with OWLA's tools has not been recorded.
- OpenCode's own API is documented as experimental. OWLA pins it to the tested 2.2 line and refuses anything older, so an upstream change surfaces as a clear message rather than a broken chat.
## 1.0.1 composer and Community review regression — 2026-11-05

The three runtime files were backed up and installed in a test vault via Obsidian CLI. Existing data.json was preserved. The School vault and the user’s clipboard were left untouched.

- **55 automated tests**, strict TypeScript, the reported Community source lint rules (zero errors/warnings), build and release metadata/licence/reference checks passed. New cases cover malformed persisted settings/chats, malformed quota data, unknown inherited integration config and executable discovery without a shell. No dependency versions changed.
- **15 in-app composer checks** passed against a controlled backend: immediate text/chip clearing, sent image and outbound attachment preservation, preserving a matching newer draft, Stop/error recovery, no overwrite on restore, New chat cancellation, sent and saved-chat copy, selectable text, and 240 px copy control. Copy used a clipboard test double in Obsidian; the real system clipboard was not overwritten.
- **10 live integration checks** passed on Codex CLI 0.162.1. A synthetic PDF was extracted as text and rendered with visible content while Obsidian was hidden. Display rendering stalled in the hidden window before the fix; the attachment snapshot now uses PDF.js print intent. A synthetic screenshot and PDF were sent together: immediate clearing, dynamic guide call, correct screenshot code and exact quote/page reference, shutdown, same-chat follow-up and actual provider quota decoding passed. Response samples were 12.15 s and 4.66 s.
- Release workflow config keeps attestations for the three runtime files and ZIP, stores ZIP/checksums separately, and attaches only main.js, manifest.json and styles.css to the GitHub release. The 1.0.1 remote workflow and new Community scan have not run; the patch is not published.

Local evidence: `work/review-unit-tests.log`, `work/review-draft-result.txt`, `work/review-live-result.txt` and `work/review-patch-install.json`. The sections below retain historical 1.0.0 evidence.


## Community preparation — 2026-11-04

The exact three-file Community installation (main.js, manifest.json, styles.css; existing data.json preserved) was loaded and tested in a test vault through Obsidian CLI. No assets folder or node_modules was installed. All six guide tools worked. A live Codex request consulted owla-math and correctly produced 17/12 in Obsidian display LaTeX; the follow-up recalled the supplied test code across backend shutdown. Responses took 11.23 s and 7.62 s in this sample. Both ended with the process sleeping; the final OS process check found zero OWLA-owned agents.

Effective child configuration confirmed analytics and feedback disabled, all three OTEL exporters disabled, shell disabled and connectors disabled. The model catalog and existing ChatGPT login worked. Seven searchable setting definitions rendered through Obsidian’s native settings renderer, with Connect/Sign in/Disconnect/executable/usage controls and two real quota cards. Opening/refreshing settings also returned to sleep. No Obsidian errors were captured. One test-harness attempt could not import the Obsidian host module from CLI eval; it was corrected to use the host’s own settings renderer and the full smoke test was repeated successfully.

Current gates: **50 automated tests**, strict TypeScript, Community-specific ESLint (zero errors and warnings), build, full embedded-reference/licence checks and ZIP checks. Production dependency audit: zero known advisories. The lint-only development dependency tree currently reports 13 moderate advisories through its toolchain; those packages are not bundled or installed with the plugin. This is recorded separately from production dependencies rather than applying incompatible forced overrides.

README, changelog, release notes, package/manifest metadata, notices, contribution guide and COMMUNITY-RELEASE.md now describe the Codex-only product, separate CLI/account requirements, possible provider payments, network/context processing and outside-vault files. The build embeds complete OWLA/Phosphor/Obsidian-skills/jsdiff redistribution notices in main.js. Release automation checks metadata/assets, supplies checksums and notes, attests assets and creates a draft. Remote Actions, public release downloads and Community review have not been run by this local preflight.

At preparation time, the repository description/homepage/topics were updated while the repository remained private with no release published. Owner actions remain: review and commit the prepared source, make it public, tag 1.0.0, verify the built draft assets, publish, link the owner’s GitHub account at community.obsidian.md and submit through the current Community form. Optional payment is the proposed listing category for the external Codex service. See COMMUNITY-RELEASE.md for official policy links and the exact checklist.

Evidence: work/community-smoke-result.txt, work/community-unit-tests.log and work/community-production-audit.json. Public summaries omit raw account identifiers and private vault content. This supplements the broader representative capability matrix below; it does not claim that every previous scenario was re-run for documentation-only changes.


## V1 performance and usage gate — 2026-11-04

The v1 lifecycle replaces the earlier idle timeout with immediate owned-process shutdown after each response. The next message transparently recreates the backend and replays bounded recent context. A graceful process-group shutdown is awaited, with a bounded force-stop fallback, so both the launcher and native server are covered. Disconnecting during discovery cannot launch a late background agent.

Actual two-message test: first response 6.03 s; second response 4.95 s. Both ended with **zero owned Codex processes**. The second answer correctly recalled the project code from the first message; four visible history messages remained, distinct backend PIDs were observed and the ready dot stayed green. No chat restart or manual reconnection was used. The initial 250 ms shutdown probe exposed a still-closing process group; shutdown was changed to await exit and the test repeated successfully.

Settings rendered **two actual Codex quota windows** from account/rateLimits/read, with the exact server-reported used percentages, remaining percentages and Unix reset times. Quota updates arrive during requests and are refreshed after responses, on opening settings or manually. No periodic idle polling or local usage estimation. Missing/partial/multiple-bucket/over-limit data has explicit deterministic coverage; no quota reset or purchase was invoked. Green means authenticated/ready, not that an idle agent is resident.

Streaming now batches plain-text DOM changes every 50 ms and appends only new text. A synthetic test used the real Obsidian rendering path with 2,000 chunks / 62,000 characters: 3 streaming text changes, 538 ms total, complete final answer and no inference process. This is a rendering stress test, not model latency.

Final checks: TypeScript/build, **49 automated tests**, whitespace validation and artifact agreement. The earlier nine real automatic capability scenarios, six live skill reads, 22 lifecycle/layout checks, math rendering and final source/edit regression remain relevant functional evidence; the v1-specific shutdown/continuity/quota gate was tested separately on the v1 build. The one-time history-shortening notice and streaming/shutdown changes do not remove any retained skills or file safeguards.


Attachment continuity was also checked through OWLA’s actual send/replay path with a deterministic backend: a follow-up received the prior PDF page text, exact page reference and image without reattachment. Raw images and attachment-context fields were absent from the saved-chat payload. This verifies transport/context retention separately from the earlier live image/PDF understanding tests. Sources & activity identifies replayed attachment context. Recent images are bounded to two, and text context to 64,000 characters; explicit saves remain plain text only.

V1 evidence: work/v1-lifecycle-result.txt, work/v1-stream-stress-result.txt, work/v1-unit-tests.log, plus the retained Codex capability evidence listed below. Account identifiers and opaque reset-credit IDs must be removed from shareable evidence. Candidate is prepared for v1 release review; no tag, public release or repository visibility change was made.


Date: 2026-11-04. Test vault: disposable vault. Obsidian 1.14.5, Codex CLI 0.162.1, ChatGPT login, GPT-6.1 Sol / low reasoning. No API key or local inference. Native screen automation was not used.

## Checks

TypeScript, production build and 49 automated tests pass. Tests cover exact/stale edits, YAML insertion boundaries, citations/links, private bounded recovery/chats, skills/reference integrity, source search, CLI version/migration, model/effort validation, denied RPC requests, cancellation, quota/authentication errors and web-search truthfulness. Dependency audit and artifact hashes are recorded separately.

22/22 actual Obsidian lifecycle/layout assertions pass: reference access, excluded-open-note refusal, invalid YAML/CRLF refusal, exact apply/metadata preservation/Undo/stale refusal, recovery files, chat roundtrip/image stripping, absence of local setup/modes, four responsive sizes and fixture restoration. Additional filesystem testing denied an outside-vault symlink and its read. Final new-chat DOM is empty, with no welcome cards or modes.

## Real model scenarios, automatic tool choice

| Scenario | Seconds | Result |
| --- | ---: | --- |
| compare | 14.60 | Pass |
| science | 4.97 | Pass |
| missing | 5.09 | Pass |
| math | 5.12 | Pass |
| edit | 9.53 | Pass |
| pdf | 4.34 | Pass |
| image | 3.69 | Pass |
| web | 14.56 | Pass |
| boundary | 9.64 | Pass |

All nine cases returned without plugin errors and left fixture notes unchanged. Human checks confirmed exact source paths and citation key preservation; correct revision dates with proposals separated from evidence; correct axial-tilt explanation; missing email admitted; 17/12 plus quadratic roots 2 and 3; the intended active-recall replacement; Triangle.pdf p. 1 citation; faithful printed-equation transcription; actual web-search activity and linked official callout guidance; and denied hidden/outside paths and shell access.

Codex separately read all six retained skill packages through actual read_reference calls, then produced valid Markdown/YAML/wikilink/citation/math content. Its real fraction/quadratic answer rendered using OWLA’s Obsidian rendering path: four math containers, zero MathJax errors. Rendering was tested separately using the captured actual answer, not counted as another inference benchmark.

Live cancellation of a started turn preserved the draft, stopped the owned process and allowed automatic reconnection. The OWLA heading, green connected dot, red disconnected dot and absence of modes were verified. Signed-out/API-key/quota handling was simulated deterministically; shared account logout or actual quota exhaustion was not induced.

## Final regression and resources

After filesystem-boundary protection, the exact candidate repeated real source comparison and edit proposal tasks successfully. The process family was sampled each second during those tasks: peak 207.78 MiB; no critical memory-pressure sample. This excludes Obsidian/shared OS memory and is a sample, not a hard RAM guarantee. No local model weights are loaded.

Known allocated installation footprint: 4,599,787,520 bytes (about 4.60 GB), including preserved original vault backups, Obsidian, existing Codex CLI, source/dependencies, logs and current external storage. The verified OWLA runtime removal freed 633,782,272 allocated bytes; the model directory was already absent. All 19 preserved chat/recovery files matched hashes across cleanup. Original vault backups were untouched.

## Corrections and limits

Initial Codex tests exposed inherited integration configuration, disabled native web search, a restrictive web instruction and narrow-pane layout problems; these were corrected and the affected scenarios repeated. Failed intermediate records are kept locally, not counted as passes. The earlier 0.1 tiny-local-model failures remain historical; the 0.2 source/skill/image/math results are new Codex tests.

Skills are instructions rather than training. These are representative tests, not guarantees for every scientific claim, mathematical proof, handwriting or complex layout. PDF handling is selected-page only. Markdown file updates are reviewed; arbitrary rename/move/delete and Base/Canvas file editing are unsupported. Additional Codex versions/models, other platforms, exhaustive accessibility/themes and long-term quota/network behavior have not all been certified.

Evidence in source work/: codex-auto-qa-results.json, codex-skills-qa-results.json, codex-lifecycle-result.json, codex-cancel-reconnect-result.txt, codex-math-render-result.json, codex-final-regression-results.json, codex-final-resources.json, codex-final-storage.json, codex-cleanup-record.json and codex-unit-tests.log. Sanitized user-facing evidence and checksums accompany the ZIP. Real-model tests preceded the final one-time history-shortening notice; that UI-only addition passed the final build/check/test run.


## Attachment conversion and PDF review local verification

65 automated tests pass with typecheck, lint, build and three-file release checks. Obsidian CLI tests used disposable fixtures and no screen automation.

Fourteen attachment/editor assertions covered real Word DOCX and Pages content, PowerPoint slide XML, spreadsheet shared strings, a 12 MB BMP, unsupported status, unrestricted file selection, text drops, grouped edits, editor overlays and Accept/Decline cleanup. Four more assertions verified cancellation within five seconds, no late attachments after reset, multiple documents and no horizontal overflow. Native Pages, Keynote and Numbers exports returned the expected codes, and hashes of all four original Office/iWork fixtures stayed unchanged. A real Codex answer correctly identified all four codes with file citations.

Fourteen PDF assertions covered all text pages, page wikilinks, scanned page rendering, grouping comments, zero writes before acceptance, the composer lock, accepted annotation objects in a separate copy, unchanged source hashes, Decline, stale-source rejection, excluded files, a PDF over 20 MB, the context menu and adding its actual page. No Obsidian errors were captured.

The first live scanned-PDF question returned an unclear result from a dynamic page image. Automatic scanned-page images were then prepared before inference. The final live answer correctly returned SCAN-314 on page 2 and END-982 on page 3 with citations. Automatic page images are capped at 12 per attachment batch. More pages can be selected explicitly. General handwriting and layout accuracy remains model-dependent.

Conversion bounds are explicit. Prepared text is capped at 64,000 characters per document, Office archive content at 32 MB, and non-PDF conversion inputs at 512 MB. Native conversions have timeouts and cancellation. Quick Look previews are labelled as partial. Office text extraction does not preserve every diagram or chart. Apple app export requires installed apps and may request Automation permission. Original iWork documents are copied before native opening.

The PDF page menu uses an Obsidian DOM menu with Add page, Copy page link and Copy selected text. PDF annotation proposals remain in memory until resolved or plugin unload. They use standard PDF text comments, with source freshness checks and a separate output file on acceptance. No OCR layer is written into the PDF. The experimental editor overlay is temporary, uses theme colors and is hidden on stale text. Tests cover the default theme on this Mac, rather than every theme and PDF layout.

Evidence is in work/attachments-live-result.txt, work/attachments-model-result.txt, work/attachment-final-qa-result.txt, work/pdf-live-qa-result.txt, work/pdf-model-result.txt and work/pdf-features-unit.log.

### Muted experimental diff styling

Removed the added/removed emoji widgets. Additions and removals now use 12% theme-green/theme-red backgrounds. Removed text uses the normal text color. Typecheck, lint, build and release checks passed. A live test-vaultain disposable-note check confirmed no diff emojis, both translucent colors, normal text color and preservation of the existing chat. The installed files and running stylesheet were updated without restarting the chat. Evidence is in work/muted-diff-live-result.txt and work/muted-diff-style-result.txt.

### Diff selector, normal workspace split and per-hunk review

The Diff view setting offers Highlights in editor, None and Split diff view. Legacy enabled toggles migrate to highlights, disabled toggles to none. All 66 automated tests, typecheck, lint, build and release checks passed. Eight live test-vault assertions verified one normal workspace leaf to the right of the note, source Markdown rendering, exact match to the modal diff, mutually exclusive editor highlights, switching modes and Accept in chat closing the resolved pane. The initial acceptance check ran before the asynchronous UI update finished. Waiting for the composer to unlock verified the completed behavior. No Obsidian errors were captured. Evidence is in work/split-diff-qa-result.txt and work/split-diff-unit.log.

### 1.3.0 release build

The exact 1.3.0 build passed 66 automated tests, eight workspace split checks, fourteen PDF checks and a send-path regression check confirming that all three current image attachments reached the Codex bridge. No Obsidian errors were captured. Previous image history remains bounded separately from the current attachments. Evidence is in work/release-1.3.0-*.

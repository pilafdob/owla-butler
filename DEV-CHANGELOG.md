# Dev changelog

Dev builds from `Developer-Prerelease` are GitHub prereleases (never “latest”). The branch receives `main` and `<version>-RC` release candidates (plus dev flags), so a dev build is either `main` at its current stable version (its changelog starts with “Dev build of `main` at its current stable version. It may include changes made on `main` since that release.”) or a prerelease of a newer version, whose changelog is that version's section of `RELEASE-NOTES.md` and `CHANGELOG.md`. Builds up to `3.8.0-dev.3` were made from the former `OWLA-RC` branch.

This file exists only on `Developer-Prerelease`. Dev build entries go here, never in `CHANGELOG.md`: on this branch `CHANGELOG.md` must stay identical to the copy it gets from `main`, so merging `main` never conflicts on it (`scripts/dev-release.mjs` checks this). Entries up to `4.0.0-dev` were moved here from the top of `CHANGELOG.md`; their references to sections "below" mean `CHANGELOG.md`.

## Dev builds

### 5.0.0-dev.10

A further dev prerelease of OWLA Butler 5.0.0 from `5.0.0-RC`, with #121. `main` stays at 4.0.0. The plugin has one change since 5.0.0-dev.9.

- **Undo keeps Windows line breaks.** If a note with Windows line breaks was not open and an accepted edit left it without any line break, Undo brought the text back with Unix line breaks. It now restores the note as it was. A note that is open is still saved with Unix line breaks by Obsidian's editor.

Not tested live: this exact case (an edit that removes every line break, then Undo) has not been tried in a running Obsidian on macOS, Windows or Linux. Nothing in this build was tried in Obsidian on Windows, or with a real provider on Linux.

### 5.0.0-dev.9

A further dev prerelease of OWLA Butler 5.0.0 from `5.0.0-RC`, with #117 (Linux) and #118 (testing tools). It is the first build published by the `Publish dev build` workflow instead of from a Mac. `main` stays at 4.0.0. The full list is the "Since 5.0.0-dev.8" part of the 5.0.0 entry in `CHANGELOG.md`.

- **Obsidian closes at once again.** With 5.0.0-dev.8 it showed "Saving..." for about three seconds every time you quit, unless OpenCode was running.
- **Linux is supported.** OWLA already started there, but often could not find an assistant. It now looks where npm, pnpm, nvm, fnm, Volta, Bun, mise, asdf, Homebrew and Snap install programs, and starts an npm-installed assistant with the Node.js it was installed with. Siri AI, automatic model choice with Apple's model and reading handwriting still need a Mac.
- **Obsidian from Flathub:** assistants use your own settings and sign-in folders instead of the sandbox's, and an error says when the sandbox hides the program. This was not tried in a real Flatpak.
- **For developers:** stand-ins for all five command-line assistants (`tools/simulator`), and `npm run lab`, which starts and tests OWLA in a real Obsidian on Linux.

Not tested live: nothing that is new since 5.0.0-dev.8 has been tried in a running Obsidian on macOS or Windows. On Linux the build was tried in Obsidian 1.16.2 with simulated providers. No real provider answered a question with this build, and no signed-in account, Flatpak or ARM computer was tried on Linux.

### 5.0.0-dev.8

A further dev prerelease of OWLA Butler 5.0.0 from `5.0.0-RC`, with #113, #114 and the fixes in #115. `main` stays at 4.0.0. The full list is the "Since 5.0.0-dev.7" part of the 5.0.0 entry in `CHANGELOG.md`.

- **OpenCode's server stops when you quit Obsidian.** Before, it kept running and used about 300 MB each time. Servers left behind by earlier builds are not stopped: end them once, or restart the computer. Siri AI's local server is stopped on quit in the same way.
- **Accept no longer says "Applied" when the edit is gone.** If sync or another program replaced the text of a waiting edit, the card now says "Note kept as it is" and a notice explains why. The note was not changed before either; only the message was wrong.
- **Attaching a program, archive or other file without a preview** no longer waits up to 15 seconds on a Mac. An unknown file type waits 4 seconds at most.
- **Reading text in pictures on a Mac, partly improved:** the small helper program is built once for all vaults instead of once per vault. The very first picture can still take up to a minute.
- **Hermes Agent is now a legacy provider.** After 5.0, OWLA's connection to it gets no more updates, not even security fixes. It works as before for now. Consider switching to another provider, then disconnect Hermes in its tab so that OWLA deletes its copy of your Hermes keys.
- **Ask about notes by date**, such as "What did I work on this week?". The assistant can list notes by date and limit a vault search to a range of days. Syncing, restoring or copying a vault can reset file dates, and only Markdown notes are listed.
- **Accept and Decline in View diff.** The window repeats the card's warnings, and if the edit changes while it is open, OWLA shows the new version instead of accepting it.
- **A waiting draft survives a rename.** In 5.0.0-dev.7 and earlier, renaming a note with a waiting edit to the name of a draft that also waited made OWLA's record of waiting edits unreadable after a restart.
- **Canvas:** changing a card or line no longer removes its other fields that hold an empty value.
- **Easier to read:** chat dates, folder names and hints have more contrast, and the buttons of a review card fit on one row from a 360 px sidebar.

Not tested live: nothing that is new since 5.0.0-dev.7 has been tried by hand in a running Obsidian on macOS or Windows, including that OpenCode's server stops when Obsidian quits. No real provider was asked anything with this build. A real OpenCode server on Linux did stop when OWLA's quit step was run on its own. The automated tests passed on macOS and Linux for this build.

### 5.0.0-dev.7

A further dev prerelease of OWLA Butler 5.0.0 from `5.0.0-RC`, with the two rounds combined in #99 and #102 and the updates in #105 and #108. `main` stays at 4.0.0. The full list is the "Since 5.0.0-dev.6" part of the 5.0.0 entry in `CHANGELOG.md`.

- **Undo and Decline, please update:** they no longer change a line OWLA did not edit. In 5.0.0-dev.6, if you had typed in the edited line and the note held an identical passage elsewhere, that other passage could be changed back. OWLA now says that the edit can't be undone.
- **Security: web pages the assistant opens.** Codex opens only pages that OpenAI's search index knows, Gemini only pages whose address you wrote in the chat, and Hermes searches without its page reader. **Visible change:** a very new page may not open in Codex, Hermes answers from search results alone, and Gemini may ask you to paste an address.
- **Hidden text on edit cards:** a card says when an edit adds text the note would not show, such as a comment or invisible characters.
- **Accept all** leaves edits with hidden text, web content or plugin code for you to accept one by one, and a notice names what still waits.
- **Hermes key copy:** OWLA deletes its filtered copy of Hermes' `.env` file, which can contain API keys, when you disconnect Hermes or switch it off. Your own Hermes files are not changed.
- **Keyboard and screen readers:** the message box keeps the focus when a reply brings edits, a finished reply is read once instead of word by word, Quick Actions work from the keyboard, and diffs mark changes with more than colour.
- **Claude Code** keeps the first part of a reply, stays available when a limit does not concern the chosen model, and is tried again 15 minutes after a limit error without a reset time.
- **Codex, Gemini and Hermes** reconnect by themselves on the next message when they stopped answering, and a crash names its reason where the provider gives one. After Stop, a late tool call from Gemini or Hermes can no longer act in the next reply.
- **Automatic mode** no longer drops a model because of a missing command-line tool or a network's "403 Forbidden", and one used-up Codex model no longer takes all of Codex out of use.
- **Setup:** OpenCode and Codex are found in the folders their own install scripts use, and OWLA says when you need to sign in to Claude Code.
- **Vault search** gives the assistant the part of a note that fits the search best, instead of always its beginning.
- **Canvas and bases:** edits to an open canvas with a line that OWLA drew are no longer refused, and the view of an existing base can be renamed.
- **"Change…":** renaming the note while a new version is written no longer loses the edit, and a note that starts with an empty line no longer loses the first character.
- **Fixes:** edits over several lines in notes with Windows line endings in reading view, greyed-out Smart Assist settings, capitals in chat titles, wide formulas that made the chat scroll sideways, and a "Start a new chat?" question that stayed open after sending.

Not tested live: the changes since 5.0.0-dev.6 have not been tried in a running Obsidian on macOS or Windows, or with a real provider, except one web question to Codex on macOS. Real Gemini, Hermes and Claude Code were not tried, and neither were VoiceOver and NVDA. The changes were tried in Obsidian 1.16.2 on Linux with a stand-in for Codex. The automated tests passed on macOS and Linux for this build.

### 5.0.0-dev.6

A further dev prerelease of OWLA Butler 5.0.0 from `5.0.0-RC`, with pull request #84, the fixes combined in #92 (#85 to #90), and the next round combined in #93 (#85, #90 and #94). The Updates tab change is #91. `main` stays at 4.0.0. The full list is the "Since 5.0.0-dev.5" part of the 5.0.0 entry in `CHANGELOG.md`.

- **Security, please update:** what a chat reply shows can no longer load anything from the web, and other plugins no longer process it. Edits that add web content, plugin code or a template are written to the note only when you choose **Accept**. Rolling back removes these fixes.
- **Visible because of that:** blocks from plugins such as Dataview appear as plain code in the chat. Your notes are not affected.
- **500 saved chats instead of 20.** To delete old chats sooner, set **General → Delete chats after**.
- **Change…** on a waiting Markdown edit lets you say what should be different. OWLA replaces the edit with a new version; if none comes, the earlier edit returns.
- **Large vaults:** searches and checks no longer freeze Obsidian while they run, and Stop ends a running search at once.
- **Notes open in reading view** now show and save accepted edits. Before, the edit did not reach the note.
- **Renamed notes:** renaming a note during a reply or while an edit waits no longer loses the edit, and an accepted edit can still be undone afterwards.
- **PDF comments and exports:** the card with the review or export button was hidden and is visible again.
- **Quick Actions and TL;DR** cover a whole section or reply instead of only its beginning.
- **Automatic mode** no longer picks Claude Fable, which can use paid credits, and can now pick Gemini Helium.
- **Privacy text corrected:** for Hermes, OWLA keeps a filtered copy of the `.env` file, which can contain API keys. This was already so in 4.0.0; the text said otherwise.
- **Updates tab:** developer builds from this one on also offer public releases of the same or a newer version.
- **Fixes:** late text from a stopped Gemini or Hermes reply, words running together after a tool call, wrong columns in attached spreadsheets, canvas edits marked "Out of date" by mistake, and translation from languages other than English and German.

Not tested live: the changes since 5.0.0-dev.5 have not been tried in a running Obsidian on macOS or Windows, or with a real provider. They were tried in Obsidian 1.16.2 on Linux with a stand-in for Codex. The automated tests passed on macOS and Linux for this build.

### 5.0.0-dev.5

A further dev prerelease of OWLA Butler 5.0.0 from `5.0.0-RC` (pull requests #71 to #75, #77 to #80, #82 and #83, merged through #76 and #81), with the Developer-Prerelease dev features on top. `main` stays at 4.0.0. The full list is the "Since 5.0.0-dev.4" part of the 5.0.0 entry in `CHANGELOG.md`; some of these changes are listed under "Since 5.0.0-dev.2" there.

- **Security:** showing a reply no longer loads anything from the web. In earlier builds, HTML or a diagram image in a reply could contact a website, and on Obsidian 1.16 a web page could stay open in the chat. 5.0.0-dev.4 and earlier are affected, so rolling back removes the fix.
- **Undo:** accepted edits can be undone after a new chat or a restart, and accepted moves have **Undo move**.
- **Follow-ups** within five minutes continue the same session with Claude Code, Codex and Gemini, and OWLA names the notes that changed since.
- **Composer:** an open file card with × to leave the file out, and one queued message during a reply.
- **Search** finds other word endings in English and German and names notes too large to search.
- **Fixes:** Stop during provider setup, lost error reasons, tag questions that differ only by case, sideways scroll in edit cards, `/upkeep` problems found in the Mac test, and a Hermes gateway that stayed running for ten minutes.

Not tested live: anything in a running Obsidian on Windows (only the automated tests ran there). The security fix, undo after a restart and the fixes from #78 to #82 were tried in Obsidian 1.16.2 on Linux with a stand-in for Codex, not on macOS and not with a real provider. The merged developer build got a short check in the same Linux setup: replies, Quick Actions, a queued message, a failed reply, Developer mode recording, and accept and Undo.

### 5.0.0-dev.4

- Switch between published developer builds from Settings → Updates. OWLA checks GitHub when the tab opens, verifies the three release assets and reloads after confirmation. Active work blocks installation.
- Install this first updater build manually if your current version has no Updates tab. Rolling back to an earlier build removes the tab.
- The release checker now audits each inner commit when GitHub wraps a developer merge with an identical tree.

### 5.0.0-dev.3

This prerelease includes the guided upkeep review from PR #69. In live Mac tests, Codex, Claude Code, Gemini and OpenCode opened question cards. Gemini Carbon stopped waiting for an answer after about three minutes in one test. Hermes could not reach a working model during testing. The Windows desktop interface still needs live testing.

- Turn on Vault upkeep and choose **Run /upkeep** to work through findings with a model. Review the answers together before sending them. You can skip a card, stop the reply, and review proposed edits separately. Automatic selection keeps the same model while it remains available and compatible.
- Highlight requests now tell OWLA to mark existing words in place, including in tables.
- Retry and edited messages keep their attachments after Stop. OWLA checks replayed text against the model window and keeps the next draft separate during a usage check. Stop also works while a provider connects.
- Developer mode lists `ask_user_questions` calls in the Markdown report. The local JSON export can include questions and answers. Check it before sharing.

### 5.0.0-dev.2

A further dev prerelease of OWLA Butler 5.0.0 from `5.0.0-RC` (pull requests #63 to #68), with the Developer-Prerelease dev features on top. `main` stays at 4.0.0. Changes since `5.0.0-dev` (details in the "Since 5.0.0-dev" part of the 5.0.0 entry in `CHANGELOG.md`):

- **Faster replies:** Automatic mode starts only the provider it picks and reuses model lists for 30 minutes (measured in Obsidian on a Mac: model picked in 0.02 to 0.06 s on follow-ups, was 2.0 to 2.6 s); Codex, Gemini, Hermes and OpenCode stay warm for 90 s; usage is read after the reply; the on-device model gets 8,192 tokens of context where the Mac reports it.
- **Vault upkeep** (off by default): broken links and orphan notes, checked daily or on demand from Obsidian's metadata. Inbox filing is switched off.
- **Chat titles** from Smart Assist are kept only when they match the chat.
- **Fixes:** Automatic mode retries a provider error that arrived as reply text; "Reply started after N s" counts from sending; Hermes no longer rewrites the user's own launchers.
- **Community review warnings** from the scan of `5.0.0-RC` at `e5f0d28` are fixed (#66; the site's in #67 on `main`).

Not tested in a running Obsidian at this build: the review-warning fixes (#66) and #64's last commit. CI ran the macOS and Windows test jobs.

### 5.0.0-dev

A dev prerelease of OWLA Butler 5.0.0 from the `5.0.0-RC` release candidate (pull requests #50 to #61), with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. It is not a stable release: `main` stays at 4.0.0 until the RC is merged into it for the stable 5.0.0 release. The full list is the 5.0.0 section of `RELEASE-NOTES.md` and `CHANGELOG.md`; in short:

- **New sidebar and chat history:** saved chats with attachment links and read-only edit cards, search, rename, delete and **Delete chats after**; `@` mentions; hover actions to copy, edit and resend, or retry.
- **Reviewing edits:** live edit previews in the editor while a reply runs, one review card per edit with word-level differences, **Accept all**, **Decline all** and Undo, plus a rule-based risky edit warning.
- **Smart Assist:** TL;DR, edit summaries, chat titles and tag suggestions, on Apple's on-device model or a Smart Assist model chosen in settings, never a paid fallback on its own.
- **OWLA Quick Actions:** right-click actions in small floating windows with their own review card. **Translate** only translates between English and German.
- **Image search** (off by default) from Openverse and Wikimedia Commons, **Reduce motion**, German edit and compound-word search handling, and the welcome dialog.

Developer mode keeps recording turns, tool calls and events through the new chat code. The Windows 11 bug screen and live check of the RC (at `40cd7d8` plus PR #57) are recorded in `TESTING.md` ("5.0 RC"); the macOS live test of the RC is not recorded there. PR #60's macOS CI job did not get a runner and was merged without it; its Windows job passed.

### 4.0.0-dev

A dev prerelease of OWLA Butler 4.0.0 from `main` (pull request #41), with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. It is not a stable release: `main` stays at 3.9.1 until the stable 4.0.0 release commit. See the "4.0.0 (unreleased)" section below for the full list:

- **Gemini through the Antigravity CLI (`agy`):** a new Gemini tab, OWLA's vault tools over a loopback MCP server, Default mode with every file edit, terminal command and outside read declined, the Antigravity quota meter, and Low/Medium/High/Extra efforts. OWLA deletes its own Antigravity conversations and their transcript folders when Gemini rests.
- **Provider terms:** a Provider terms section in General; Hermes refuses an Anthropic default provider; Claude Code can opt in to sign-in from the environment.
- **Automatic selection:** the newest Codex generation per family, Gemini Hydrogen not offered for deep reasoning, and max effort only for difficulty 5 reasoning or research.

Developer mode diagnostics list Gemini with the other providers. The macOS 27.3 and Windows 11 checks are recorded in `TESTING.md` ("4.0 (unreleased)"). Known issue: below 280 px the Disconnect button and the Automatic check switch overflow in settings.

### 3.9.1-dev

The stable OWLA Butler 3.9.1 release from `main` (tag `3.9.1`), with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. Changes since `3.9.0-dev`, all from `main` (pull request #38):

- **Security:** `cross-spawn` 7.0.6 → 7.1.2, for three Windows-only advisories in how it escapes arguments for batch files.
- **Claude Code installed with npm on Windows chats again:** the native `claude.cmd` shim that wraps `claude.exe` is recognised and the `.exe` is launched directly.
- **PDF selection page images** are dropped together with a selection that is trimmed away to fit the context window.
- **German "Wie sieht das besser aus?"** and similar requests load the formatting guide.
- **The outline is no longer repeated** in the note context when the note text already carries it.

Plugin code is identical to 3.9.1 apart from the dev features. The macOS (`npm test`) and Windows (`npm test` and live Claude Code turns) checks are recorded in `TESTING.md`; Codex turns were not run (sign-in expired).

### 3.9.0-dev

The stable OWLA Butler 3.9.0 release from `main` (tag `3.9.0`), with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. Changes since `3.8.1-dev.5`, all from `main`:

- **Release 3.9.0** (pull request #35): version bump and release notes. The composer **+** menu, slash commands and the manual model picker fix were already in `3.8.1-dev.5`; see the 3.9.0 section below.
- **Website** (pull request #34): every tool the assistant can use is documented, and the site is redesigned. Not part of the plugin.

Plugin code is identical to 3.9.0 apart from the dev features. The macOS release check is recorded in `TESTING.md`; Windows was not run.

### 3.8.1-dev.5

A dev build of `main` at its stable version 3.8.1, with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. Changes since `3.8.1-dev.4`, all from `main` (pull request #31):

- **Manual model selection:** the model button and effort menu can be clicked again in manual mode. Before, the hidden Automatic selection button still covered them. The model button and effort menu now match the Automatic selection button in height and style, and a long model name is cut with an ellipsis (full name in the tooltip).
- **Slash commands:** choosing a prompt command puts `/<id> ` in the composer instead of the full prepared request. On send, the `/<id>` is expanded into the request the model reads, followed by your own words (`/summarize in two sentences`). The chat bubble and saved chats show what you typed.

Tried on macOS in the Agentbrain vault (pull request #31): manual and automatic mode, pane widths 240/280/360/600 px, `/orga` + Enter and a `/summarize` send with Claude Code. Not yet tried: Windows. At a 240 px pane the model button shows only an ellipsis.

### 3.8.1-dev.4

A dev build of `main` at its stable version 3.8.1, with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. Changes since `3.8.1-dev.3`, all from `main` (pull request #30):

- **Slash list:** a command typed in full now comes first and is highlighted even when it cannot run, so Enter shows its reason. Before, `/save` before the first message ran `/open`, which matches "save" through its keyword "saved". Partial names still prefer commands that can run (`/sav` highlights `/open`).

Tried on macOS in a backed-up test vault (Obsidian 1.15.1) with an empty chat: `/save`, `/sav`, `/undo` and `/model`. Not yet tried: VoiceOver, a real IME input source, the light theme by eye, and Windows.

### 3.8.1-dev.3

A dev build of `main` at its stable version 3.8.1, with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. It replaces `3.8.1-dev.2`, which was tagged but never released: the release workflow refused to package it because the README contained an example home-folder path. Changes since `3.8.1-dev.2`, all from `main`:

- **Composer toolbar:** **+**, the model, the effort and Send now share one height and corner radius. In automatic mode, **Automatic selection** looks like the model button and ends in an ellipsis in narrow sidebars (pull request #29).
- **Slash list:** rows no longer carry the small "Inserts a prompt" / "Runs now" label; each row shows the command and its description, or the reason it cannot run (pull request #29).
- **README:** the slash-command example path no longer trips the release package check (pull request #28).

Tried on macOS in a backed-up test vault (Obsidian 1.15.1): the **+** menu, the slash list (filtering, keyboard, mouse, Esc, greyed-out reasons), prompt and action commands, a reviewed edit with Accept, Decline and `/undo`, and the 240 to 600 px pane layout. Not yet tried: VoiceOver, a real IME input source, the light theme by eye, and Windows. Known issue: typing the full name of a greyed-out command can run a different available command that matches better (for example `/save` before the first message runs `/open`).

### 3.8.1-dev.2

A dev build of `main` at its stable version 3.8.1, with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. Changes since `3.8.1-dev`, all from `main` (pull request #27):

- **Composer:** the toolbar is one row inside the composer frame: a **+** button, the model and effort, and Send. **+** replaces the Attach and Add note buttons and also offers **Add folder**, **Add current selection** and **Commands**.
- **Slash commands:** type `/` to open a filtered list of 20 commands. Prompt commands (for example `/image-to-md`, `/format`, `/mermaid`, `/links`) insert an editable request and never send on their own. `/new`, `/save`, `/open`, `/undo` and `/model` run at once with their existing checks. A command that cannot run now is shown greyed out with the reason.

Not yet tried in a running Obsidian: the **+** menu, the slash list, keyboard and screen-reader behaviour, and the 240 to 600 px pane layout. Test in a disposable or backed-up vault.

### 3.8.1-dev

The stable OWLA Butler 3.8.1 patch release from `main` (tag `3.8.1`), with the Developer-Prerelease dev features (Developer mode and its diagnostics) on top. Changes since `3.8.0-dev.6`, all from `main`:

- **Community review fixes:** temporary PDF export copies are removed through Obsidian's file adapter instead of `Vault.delete`. They are still removed outright, not trashed. This fixes the review error on disabled `obsidianmd/prefer-file-manager-trash-file` rules.
- **Code clean-up from the review:** an unbound method, a non-error rethrow, unnecessary type assertions, an aliased `this`, and `!important` in the canvas capture CSS. The lint now enforces these rules.

Plugin code is identical to 3.8.1 apart from the dev features. The checks are recorded in `TESTING.md`.

### 3.8.0-dev.6

The stable OWLA Butler 3.8.0 release build from `main` (tag `3.8.0`), with the Developer-Prerelease dev features (Developer mode and its diagnostics) added on top. Changes since `3.8.0-dev.5`, all from `main`:

- **Siri AI connects in Obsidian again:** Apple's `fm` serves Private Cloud Compute only to programs started from Terminal, so Siri AI now falls back to the on-device model inside Obsidian and says why in its connection status. Where Apple allows Private Cloud Compute, Siri AI still prefers it.
- **Codex with web search on GPT-6.2:** turns on `gpt-6.2-sol` and `gpt-6.2-astra` with web search on no longer fail with the reserved `web.run` error.
- **README, listing and website:** a demo GIF and screenshots, a new manifest description and keywords, and a GitHub Pages site. None of these change plugin behaviour.

Plugin code is identical to the 3.8.0 release apart from the dev features. The release checks are recorded in `TESTING.md`.

### 3.8.0-dev.5

Fifth prerelease of 3.8.0, from `main` after the Windows audit (pull request #17). Changes since `3.8.0-dev.4`:

- **PDF export never overwrites a file:** if a file appears at the chosen PDF path after you confirm the export (another export, sync), OWLA refuses instead of writing over it. This includes a name that differs only in upper/lower case. Start the export again and OWLA picks a free name.
- **Export copies left by a crash are cleaned up:** if Obsidian quits or crashes during an export, OWLA removes its temporary `(OWLA PDF export)` copy on the next start, but only while the copy is unchanged. A copy you edited is kept.
- **Organizing files is sturdier on Windows:** a brief Defender, OneDrive or indexer lock on OWLA's recovery journal no longer aborts and undoes a whole organization batch. The pending-edit record retries the same way.
- **Windows device names are refused** as note or PDF paths (`NUL`, `CON`, `COM1`, …). On Windows 10, anything written there is lost.
- **PDFs in popout windows:** "Add PDF selection to OWLA" and the OWLA PDF context menu now work in a popout window, as they do in the main window.
- **Release tooling:** the manual-install ZIP can now be built on Windows. CI also runs the test suite on Windows and macOS.

Tested on Windows 11 in a disposable vault with Obsidian 1.15.1, without a provider or model turn; see `TESTING.md`. Not yet re-tested on macOS in Obsidian.

### 3.8.0-dev.4

Fourth prerelease of 3.8.0, the first from `main` after `OWLA-RC` was retired. Changes since `3.8.0-dev.3`:

- **PDF export prints a temporary copy:** the note itself is never changed for an export. In the copy, images are sized to fit the page, the file-name title is printed once, a too-tall first image under the title is shrunk, and page breaks go before stranded headings and split tables or code blocks. After printing, OWLA reads the PDF back, fixes what it finds in the copy and prints again (at most twice), then deletes the copy. Without Obsidian's internal exporter, the Export to PDF dialog exports the note itself, without the fixes.
- **Siri AI uses Private Cloud Compute only**, in Automatic mode and by hand. Where Apple refuses Private Cloud Compute to Obsidian, Siri AI does not connect and settings show Apple's reason; this has not been re-tested in Obsidian.
- **One-message override is a search field:** type any part of a provider, model or reasoning effort and matching choices are suggested. An override on another provider no longer contacts the previously active provider first.

### 3.8.0-dev.3

Third prerelease of 3.8.0 from `OWLA-RC`. Changes since `3.8.0-dev.2`, from testing Siri AI in a running Obsidian and from Developer mode recordings:

- **Siri AI works:** every Siri AI message failed in dev.2, because `fm` refused one of OWLA's tool schemas. A refused tool call no longer ends the reply, and the on-device model gets the core note tools and a bounded transcript. A context-size error is no longer reported as a usage limit. Tested on macOS 27.3: a question answered in about 10 seconds and an edit staged in about 16 seconds. Apple refuses Private Cloud Compute inside Obsidian, so only the on-device model is used, and it can place edits imprecisely: check each diff.
- **One-message override lists Siri AI** when it is switched on and connected.
- **Faster drawing and canvas reads:** repeated visual reads of an unchanged canvas or drawing reuse the picture; the third identical tool call is refused before it runs; no visual check is requested for a canvas that cannot be drawn yet.
- **Developer mode** records early repeat refusals as rule events, as before.

### 3.8.0-dev.2

Second prerelease of 3.8.0 from `OWLA-RC`. Changes since `3.8.0-dev`:

- **Tabbed settings:** General, Codex, Claude, OpenCode, Hermes, Siri AI and Automatic. Developer mode and its tools are in the General tab.
- **Provider switches:** a **Use <provider>** switch at the top of each provider tab. A switched-off provider is never started, warmed up, measured or offered to Automatic selection.
- **Provider order:** Primary, Secondary, Third provider and more in General replace the single fallback.
- **One Automatic switch:** the Automatic provider and **Automatic model and reasoning effort** are merged into one switch on the Automatic tab; the provider order is greyed out while it is on.
- **Siri AI (macOS 27):** new provider for Apple Foundation Models through `fm`, optionally the global fallback once every other provider is out of usage. Tested: the on-device model answers and calls OWLA's vault tools. Not yet tested: Private Cloud Compute from inside Obsidian (Apple refused it outside Terminal during testing), its quota report and its context size. If Private Cloud Compute is refused, OWLA uses the on-device model and shows Apple's reason in the Siri AI tab.
- **Developer mode diagnostics** list Siri AI with the other providers.


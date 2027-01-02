# Changelog

## 5.0.0

A new sidebar, saved chat history, one review card per edit, Smart Assist, OWLA Quick Actions in mini windows, image search and a welcome dialog. The "Since" sections list what changed after the first dev build and take precedence over the sections below them, which describe 5.0.0-dev. Measured numbers are in "Measured figures" with their test conditions.

### Since 5.0.0-dev.8

- **Claude Code stops when you quit Obsidian during a reply.** It finished the reply in the background, which used your plan for an answer nobody saw.
- **Narrow edit cards:** the "unchanged lines" button wraps, so the diff no longer scrolls sideways in a 240 px pane with a wide font.
- **Obsidian closes at once again.** With 5.0.0-dev.8 it showed "Saving..." for about three seconds every time you quit, unless OpenCode was running. Measured on Linux with Obsidian 1.16.2.
- **Linux is supported.** OWLA already started there, but it often could not find an assistant, because an app opened from the desktop does not get your shell's `PATH`. It now also looks where npm (`~/.npm-global`), pnpm, nvm, fnm, Volta, Bun, mise, asdf, Homebrew and Snap install programs, and starts an npm-installed assistant with the Node.js it was installed with instead of an older system one. In Obsidian from Flathub, assistants use your own settings and sign-in folders instead of the sandbox's, and an error says when the sandbox hides the program. Siri AI, automatic model choice with Apple's model and handwriting reading still need a Mac. **Not tried:** a signed-in account on Linux, a real Flatpak, ARM computers.
- **For developers: provider simulator.** `tools/simulator` holds stand-ins for Codex, Claude Code, Antigravity, OpenCode and Hermes that stream replies and call OWLA's tools through each provider's own channel. They run in `npm test` and in Obsidian, without an account.

### Since 5.0.0-dev.7

- **OpenCode's server stops when you quit Obsidian.** It kept running and used about 300 MB each time. If Obsidian crashes or is force-quit, the server now ends itself within a few seconds. Servers that an earlier build left behind are not stopped: end them once, or restart the computer. The local server for Siri AI is stopped on quit in the same way.
- **Accept no longer says "Applied" when the edit is gone.** If sync or another program replaced the text of a waiting edit, Accept left the note alone but the card still said "Applied". It now says "Note kept as it is", offers no Undo, and a notice explains why. The same goes for **Accept all**.
- **Attaching a program, archive or other file without a preview** no longer waits up to 15 seconds for macOS Quick Look. Known types are attached at once, and an unknown type waits 4 seconds at most.
- **Reading handwriting in drawings and canvases on a Mac:** the small helper program is now built once for all vaults instead of once per vault. The very first picture on a Mac can still take up to a minute.
- **A waiting draft survives a rename.** If you renamed a note with a waiting edit to the name of a draft that also waited, OWLA could not read its waiting edits after a restart. The only way to continue was to undo the edit and drop the draft. Both now stay for you to decide.
- **Canvas fields of other plugins:** changing a card or line no longer removes its other fields that hold an empty value (`null`).
- **Hermes Agent is now a legacy provider.** 5.0 is the last version that updates OWLA's connection to it. After that it gets no fixes, not even for security, so using it becomes riskier over time. It stays in OWLA and works as before. A warning says so in the Hermes tab and, if Hermes is connected, on the What's new page of the welcome dialog. Provider lists show it as **Hermes Agent (legacy)**.
- **Ask about notes by date**, such as "What did I work on this week?", "Which project notes have I not touched since summer?" or "What did Anna say in November?". The assistant can list notes by date and limit a vault search to a range of days. It uses the day a file was last saved, the day it was created, or the date in a note's name (`2026-12-25`, `20261225`, `25.12.2026`) or in its `date` or `created` property, and is told to say which. **Limits:** syncing, restoring or copying a vault can reset file dates, only Markdown notes are listed, and a date that stands only in a folder name is not used. Today's date now goes with every message, because not every provider tells its model.
- **Accept and Decline in View diff.** You can decide where you read the change. The window repeats the card's warnings, and if the edit changes while it is open, OWLA shows the new version instead of accepting it.
- **Easier to read:** chat dates, folder names, number keys on question cards and hints in empty fields are darker in light themes and lighter in dark ones. In Obsidian's default theme the contrast of dates went from 2.1 to 6.2 (light) and from 2.6 to 7.0 (dark).
- **Tidier review cards:** the four buttons fit on one row from a 360 px sidebar, the "All pending edits" tooltip no longer covers the first card, and a failed reply gives its reason once.

### Since 5.0.0-dev.6

- **Accept all leaves web content and plugin code to you.** Edits and new notes that add either now wait on their own cards, as edits with hidden text already did, and a notice names what still waits. The card of a new note says when it has such content.
- **Clearer wording about edits and Automatic mode.** The README, site, privacy notice and settings now say that an ordinary edit is written into the note provisionally before you accept it, and that Automatic mode can send a message to a second provider when the first model fails or gives a thin answer. Nothing in how OWLA works changed.
- **Security: web pages the assistant opens.** With web search on, Codex opens a page only when OpenAI's search index knows its address, Gemini only when you wrote the address in the chat, and Hermes gets web search without its page reader. Claude Code and OpenCode only ever had web search. **Visible change:** a very new or unlisted page may not open in Codex, Hermes answers from search results alone, and Gemini may ask you to paste an address.
- **Hidden text on edit cards:** a card says when an edit adds a comment, HTML that hides its text, or invisible characters, none of which the note itself shows. **Accept all** leaves these edits for you to accept one by one. The line appears even when the risky edit warning is off.
- **Images with their address on another line** (`![a][b]`) and maths that sets a web background now also wait for Accept.
- **Hermes key copy is deleted on disconnect.** To run Hermes, OWLA keeps a filtered copy of Hermes' `.env` file, which can contain API keys, and copies the sign-in files where Windows does not allow links. It now deletes these copies when you disconnect Hermes, switch it off, or a first connection fails, and at the next start if an older version left some. Its private Hermes gateway is stopped first. Connecting again makes new copies. Your own Hermes files are never changed. On macOS and Linux an existing copy is also set to be readable only by you.
- **Vault search shows the part that matched.** For its two best notes, the assistant now gets the 750 characters that fit the search best, with their heading and position, instead of always the first 750. Which notes are found, and their order, is unchanged. In 400 generated searches each over two sets of public documentation, the excerpt held the wanted sentence in 90% and 84% of cases instead of 19% and 8%. The search words came from that sentence, so real questions will do less well.
- **For developers: tokens per reply.** Where Claude Code, Codex, Gemini or Hermes Agent report them, OWLA keeps the token counts of the last 200 replies in memory, without text, note names or paths. Nothing in OWLA shows them and they are gone when Obsidian closes. In the developer console: `app.plugins.plugins['owla-butler'].replyTokens.list()`.
- **Claude limits that do not concern a reply** no longer take Claude Code out of use: a full weekly Opus window leaves Sonnet available, and the limits of other Claude apps and of paid extra usage are ignored.
- **After a usage-limit error without a reset time,** OWLA tries Claude Code again after 15 minutes. Before, Automatic mode could leave it out until Obsidian was restarted. The notice no longer shows such a retry as the time the limit resets.
- **One used-up Codex model** no longer takes all of Codex out of use. When a model has its own limit, as GPT-5.3-Codex-Spark does, Automatic mode leaves out only that model.
- **After Stop with Gemini or Hermes,** the next reply starts once the stopped one has ended, so a late tool call cannot act in the wrong reply. If it has not ended 10 seconds after Stop, OWLA restarts the provider's process.
- **Renaming a note while an image for it downloads** no longer makes that edit fail.
- **While changes wait for your decision,** Enter no longer runs a command from a list that was still open in the message box, and **Accept all** stays off when every edit left needs its own Accept.
- **Models excluded by mistake:** a missing command-line tool or a network's "403 Forbidden" no longer removes a model from Automatic mode until you reset the list in settings.
- **Signed out of Claude Code:** OWLA now says that you need to sign in. Before, it said that the sign-in status was unreadable.
- **OpenCode and Codex are found in more places:** in `~/.opencode/bin`, where OpenCode's install script puts it, and in `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin`, where OpenAI's Windows script puts Codex. Before, you could have to choose the file in settings.
- **Codex, Gemini and Hermes reconnect by themselves** on the next message when they stopped answering. Codex also notices when you signed in to it in a terminal while Obsidian was open.
- **A crash during a reply names its reason** with Gemini, Hermes and OpenCode, not only that the connection closed.
- **Claude Code replies keep their first part.** Text written before the assistant used a tool, sometimes the answer itself, disappeared when the reply was finished.
- **Edits to an open canvas** with a connecting line that OWLA drew are no longer refused with "The note changed since this proposal". Obsidian adds the sides of such a line only in the open canvas, and OWLA took that for a change.
- **Renaming the view of an existing base** can be proposed. Before, the check still looked for the old view name and refused with "View not found".
- **Smart Assist settings** no longer stay greyed out with "(needs a model)" after you connect the chosen provider in its tab, and the effort list shows each effort once.
- **Chat titles** keep the capitals you typed, such as names and German nouns ("Email Anna about Paris", "Kosten der Pumpe"), and drop HTML tags.
- **Wide formulas in a reply** scroll by themselves. Before, one wide formula made the whole chat scroll sideways.
- **"Start a new chat?"** closes when you send the draft it asked about. Before, it stayed open, and its button then stopped the running reply.
- **Keyboard:** the message box keeps the keyboard focus when a reply brings edits. After Accept, Decline or Undo the focus goes to the next waiting change, then back to the message box. Before, it was lost each time, and Tab could end up typing into the note. OWLA never takes the focus from a note you are working in.
- **Screen readers** read a reply once, when it is finished. Before, they could start again from the first word with every streamed word. OWLA now also announces waiting changes, their outcome and failed replies. Tried with Orca on Linux, not with VoiceOver or NVDA.
- **Quick Actions by keyboard:** a Quick Action started from the keyboard puts the focus in its window and returns it to the note on closing. The new command **Go to quick action window** reaches a window opened with the mouse.
- **Diffs without colour:** removed and added lines have − and + signs in **View diff** and the split diff, and added words on review cards are underlined.
- **Renaming a note while "Change…" runs** no longer loses the waiting edit. It follows the note, whether or not a new version comes.
- **Notes with Windows line endings in reading view:** the assistant can again propose changes that span several lines. Before, it got the note with other line endings than in the editor, and such an edit failed with "The original passage was not found".
- **Undo and Decline never change a line OWLA did not edit.** If you had typed in the edited line and the note held an identical passage elsewhere, that other passage was changed back. OWLA now says that the edit can't be undone.
- **"Change…" on a note that starts with an empty line** no longer leaves out the first character of the edit when it asks for a new version.

### Since 5.0.0-dev.5

- **Security: a base in a chat reply** that could load a web address is shown as code, as such diagrams already are.
- **Security: canvas pictures and base checks** load nothing before you accept a change, and leave excluded files out. In a picture, lists such as bases and searches are blank while a folder is excluded.
- **Chat replies stay inside OWLA.** Other plugins no longer process them. **Visible change:** blocks and inline queries of plugins such as Dataview appear as plain code in the chat. Text, tables, code, math, diagrams, callouts and ordinary bases look as before, and notes are not affected.
- **Notes open in reading view:** edits are now shown and saved. Before, an accepted edit stayed in the hidden editor and never reached the note.
- **Edits with web content or plugin code wait for Accept.** An edit that adds a web image, HTML, a block or query of a plugin, or a template is written only when you accept it, because an open note loads or runs it at once. Its card says that it is not in the note yet. All other edits still appear in the note right away.
- **Large vaults:** a vault search, a link or tag report and the daily upkeep check no longer hold up Obsidian while they run. In a generated vault of 10,000 notes the longest pause during a search went from about 0.35 s to 0.03 s; the search itself takes as long as before and finds the same notes. The first `@` in the composer opens its list after about 0.03 s instead of 0.2 s, because OWLA checks only the suggestions it shows. Stop now ends a running search at once. Notes with the same search score always come in the same order.
- **Claude Fable and paid credits:** Claude Code can bill Fable as paid usage credits without asking, depending on your plan. Automatic mode no longer picks it, including on a retry, and the model lists mark it "may use paid credits". You can still choose it yourself.
- **Gemini Helium in Automatic mode:** Google's fast model from 18 December 2026 is now rated level with Hydrogen. Helium leads on coding and vault organisation, Hydrogen on writing, images and transcription. The ratings follow Google's description, not a measurement.
- **Claude Code 2.1.354 is recommended.** It fixes replies that kept only their last part and turns that ended with an error after a usage-limit update. Versions from 2.1.322 still connect; the connection status then suggests the update.
- **Saved chats:** a temporary file left by a crash no longer stops a chat from being saved, and deleting a chat also deletes that file.
- **Ask for a change to a waiting edit.** **Change…** on a review card takes a request such as "shorter" instead of making you decline and explain again. The note gets its original text back while OWLA works, so Accept, Decline and Undo work as for any edit. Text you typed elsewhere in the note stays. If you stop the reply or no new version comes, the earlier edit returns with your request still in the field. Only for a single waiting Markdown edit or note draft; not for drawings, canvases, bases, images or Quick Actions windows. If Obsidian closes before the reply ends, the note keeps its original text and the earlier edit is gone.
- **500 saved chats instead of 20.** Chat history no longer deletes the oldest auto-saved chat when you start your 21st. At 500 it still does; chats you renamed or saved stay. The old chat is now removed only after the new one is saved, so a failed save costs nothing. To delete old chats sooner, set **General → Delete chats after**. More chats also means more private text on your disk, outside your vault. Chats already deleted by the old limit do not come back. Measured in Node on Linux with 500 chats of 30 messages (24 MB): the first listing after a start takes about 0.1 s, later ones a few milliseconds; searching all of them takes about 0.05 s.
- **Full chat history:** when every place is taken by chats you saved or renamed, OWLA says once per chat that the new chat is not being saved and why, instead of showing an error after every reply.
- **Silent provider:** when a reply shows nothing new for three minutes, its status line says so. Nothing is stopped automatically.
- **Renamed notes:** a review card, an attached note and an attached selection follow a note that is renamed or moved while they wait.
- **Renaming a note during a reply** no longer loses the edit the assistant prepared for it. Before, the reply ended with "This file is excluded from OWLA Butler".
- **Automatic model choice:** when every plan is nearly used up, OWLA picks the model that fits the task instead of the most expensive one. Models marked `:free` are no longer merged into one. If OWLA asks a stronger model because a reply was short and that model fails, the short reply is kept.
- **Stop with Gemini and Hermes:** late text from a stopped reply no longer appears in the next one. Stop also interrupts an OpenCode request that is still being sent.
- **Replies in several parts:** text before and after a tool call no longer runs together in one word, and accented letters split between two chunks of command output stay intact.
- **Translate** now turns French, Spanish and other languages into German. Before, it could treat them as German and translate them into English. One or two words can still be read as the wrong language.
- **Quick Actions on long text:** Summarize this section covers the whole section, and Quiz me asks about its start, middle and end. Before, both read only the first part without saying so, about 400 words on the smaller on-device model. A selection too long to explain is refused instead of cut.
- **Quick Actions answers** are no longer cut off after 800 characters, which could end an explanation mid-word or make a quiz fail.
- **TL;DR of a long reply** covers the whole reply on the on-device model, not only its beginning.
- **Undo after renaming:** an accepted edit can still be undone after its note or folder is renamed or moved in Obsidian, also after a restart. Before, OWLA said that the note no longer exists.
- **Spreadsheets:** an empty cell in an attached `.xlsx` file no longer shifts the rest of its row into the wrong columns.
- **Excalidraw:** adding the first text to a drawing without text keeps the marker that hides the drawing data in reading view.
- **PDF links** copied from a selection in Obsidian (`#page=3&selection=…`) open their page instead of being refused.
- **Image search** lists Wikimedia Commons results by relevance instead of by page number.
- **Two slash commands in a row**, such as `/a /b`, are both expanded.
- **PDF comments and PDF exports are visible again.** The card with **Review annotated copy…** or **Export PDF…** was hidden inside the folded **Sources & activity**. For a PDF comment the chat also refused new messages until that hidden card was answered.
- **New bases** can be proposed again on Obsidian 1.16.
- **Canvas edits:** the card of an edit to an open canvas no longer says "Out of date" by mistake, and an edit to a canvas that another program saved with different spacing is no longer refused.
- **Refused deletions:** since 1.15.1 Obsidian leaves a file in place when the system trash refuses it. Undoing a move then removes the empty folder OWLA created directly instead of leaving it behind. An image from an undone edit stays in the vault, and Obsidian says so.
- **Obsidian 1.16:** checked against 1.16.2 (public since 22 December 2026). The Command palette also finds OWLA's chat, history and upkeep commands by words such as "AI" or "broken links" (1.16.2 or newer). The assistant's guides cover `#invert` for images in dark mode and the diagram features OWLA shows as code. The minimum stays Obsidian 1.14.5.
- **Privacy text corrected:** README, PRIVACY.md, the settings and the site said that OWLA never reads or copies sign-ins. For Hermes it keeps a filtered copy of the `.env` file, which can contain API keys, and copies the sign-in files where Windows does not allow links. This was already so in 4.0.0. The two helper programs that OWLA compiles on a Mac are now described too. The behaviour is unchanged.

### Since 5.0.0-dev.4

- **Security: replies can no longer load anything from the web by being shown.** HTML in a reply (an image, video or SVG image) and an image inside a Mermaid diagram contacted their web address before OWLA removed them, and on Obsidian 1.16 an `<iframe>` stayed in the chat as a live web page. A note with hidden instructions could have used that to send text out. Replies are now cleaned in a document that cannot load anything, in the chat and in Quick Action windows. A diagram that could load a file is shown as code; other diagrams are drawn as before.
- **Undo after a restart.** An accepted edit can still be undone after you start a new chat or restart Obsidian: with **Undo** on its card in the reopened chat, or with `/undo`, which names the note and asks first. OWLA checks the note before it writes. If you changed the note since, it says so and puts back only the edited passage; if it cannot find that passage exactly once, or the file is a canvas, base or drawing that changed, it refuses. This covers the edits still among the 20 recovery snapshots (5 MB per vault) and edits accepted from this version on. New notes, moves, deletions and notes renamed since the edit are not covered.
- **Open file card:** the composer shows the open note, canvas, base or drawing that goes with the next message. Its × leaves the file out of this chat's messages and note suggestions. It stays out until a new chat, or until **+ → Include … again** or **Add note** brings it back. The assistant can still read it through vault search.
- **One queued message:** Enter during a reply queues the message with its attachments and the files open at that moment. It is sent after the reply, and after any edit review. Stop or a failed reply holds it until you choose **Send**; it can be edited or removed. A second message has to wait.
- **Quieter chat:** the model and effort controls are plain text until you point at them, sent messages are as wide as their text, and **Sources & activity** has no frame.
- **Tag questions:** a question card can offer two spellings that differ only by case, such as `#todo` and `#Todo`. Before, `/upkeep` could not ask which one to keep.
- **Edit card diff** no longer scrolls sideways when it hides unchanged lines.
- **Vault search finds other word endings** in English and German: "invoice" finds "invoices", "Rechnung" finds "Rechnungen", "Haus" finds "Häuser". The exact word ranks above another ending, which ranks above a compound part. Irregular forms ("ran", "went"), three-letter German plurals ("Tag", "Tage") and synonyms are still not matched. On 65 synthetic questions (`scripts/search-eval.ts`), questions whose note uses another ending went from 8 to 32 of 32 found; the questions and the rules were written together. On a real vault of 465 notes the gain was small: searching for 150 notes by their title words with the title hidden put the right note in the top five 32 times instead of 30, and anywhere in the matches 48 times instead of 41, at 9.3 ms per search instead of 8.4 ms.
- **Notes too large to search** (over 250 KB) are now named in the search result instead of being skipped silently.
- **Lost error reasons.** When Codex, OpenCode, Gemini, Hermes, Claude Code or Siri stops unexpectedly, OWLA now reads its last output, for at most about half a second, before it reports the failure. Before, the message could be missing the reason.
- **Reloading OWLA with an edit highlighted in an open note** no longer logs "Field is not present in this state".

### Since 5.0.0-dev.2

- **Vault upkeep** (#69) adds ten optional checks for duplicate titles, short notes, missing properties, missing embeds, potentially unused attachments, large notes, stale tasks, inconsistent tags, broken heading or block links, and folder issues. The home section remembers whether you folded it. **Check now** scans locally. **Run /upkeep** sends a report to the selected assistant.
- **Question cards** let you choose options or write an answer, go back, review the whole set and confirm. Skip dismisses the set. Stop ends the reply. Decisions and edit reviews are separate. Automatic selection keeps the upkeep model for compatible follow-ups and can switch if a model fails or becomes unavailable. Siri does not support this command.
- **Highlighting** requests in English and German now direct the assistant to wrap existing terms in place, including in tables.
- **Chat fixes** keep a new draft separate during usage checks, restore attachments after an interrupted Retry or edit, include replayed text in model selection and let Stop interrupt connection waits.
- **Undo for moves.** An accepted batch of moves or renames has an **Undo move** button, and `/undo` covers it. It uses the same checks, journal and rollback as accepting. Unchanged notes get their exact original links back; notes edited since keep the newer text.
- **Stop during setup.** Stop no longer waits for a provider that has connected but does not answer while it prepares the reply. Before, that could take up to 20 s per request with Codex, 30 s with Hermes and 60 s with Gemini.
- **Follow-ups continue the provider's session.** With Claude Code, Codex and Gemini, a reply's session stays in the provider's memory for up to five minutes, and the next message in that chat continues it with the notes already read. Before, every message replayed the last 12 messages as text into a new session, and tool results were lost. Retry, an edited message, Stop, a failed reply, a new or reopened chat, another model or provider, changed instructions, tools or web access, a note newly excluded or left out of the chat, `/upkeep` chats and sessions above 200,000 characters all use the replay as before. Codex and Gemini can keep their process for five minutes instead of 90 s after a chat reply. A waiting Claude Code process used 149 MB in one check on Linux; OWLA keeps at most two. Measured on a Mac (M2) through OWLA's bridges with two made-up notes, whole reply, third fastest of 4 runs, medium effort (`scripts/followup-bench.mts`). A question about a note read in the previous reply: Codex (gpt-6.1-sol) 4.8 → 2.3 s, Claude Sonnet 2.1 → 0.9 s, Gemini (gemini-4-carbon) 19 → 10 s. A question that needs another note: Codex 5.2 → 4.4 s, Claude 2.3 → 1.9 s, Gemini 17 → 10 s. Gemini's times vary widely, so treat them as rough. Answers were right in every run, with and without the kept session.
- **Follow-up fixes from a code review.** When OWLA stops a follow-up because Codex or Gemini tried a web search with web search off, or Codex tried something outside OWLA's tools, it no longer sends the message a second time. A follow-up whose session has already ended is tried once, not twice. A session is also dropped when a note it read was renamed or moved first and then excluded or left out, and when a PDF it read is now excluded. That includes a file renamed while the reply reading it is still running. A reply OWLA ends after 50 tool calls holds the waiting message, as Stop does. Found with test doubles, not in a live provider session.
- **Changed notes are named.** OWLA tells the assistant which notes changed since the chat last read them. Without this, Claude repeated the old value from the chat in 8 of 8 tries after the note changed; with it, it read the note again and was right in 8 of 8.
- OpenCode receives OWLA’s instructions with each request. Hermes allows up to an hour for question cards and limits ordinary tool calls to five minutes.
- **Hermes gateway.** The background gateway of OWLA’s private Hermes home now ends about a minute and a half after OWLA disconnects, Obsidian quits or Obsidian crashes, instead of ten. Your own Hermes gateway is not affected. An older private gateway is also recognised when the storage path goes through a symbolic link or is recorded with other capitalisation.

### Since 5.0.0-dev (5.0.0-dev.2)

Pull requests #63 to #68 on `5.0.0-RC`.

- **Automatic mode starts only the picked provider** (#64). It reuses each provider's last model list for 30 minutes instead of starting all of them on every message. Measured in Obsidian on a Mac (M2, macOS 27.4, hidden app copy, throwaway vault; Codex, Gemini and Siri on): time from send to model picked on follow-ups went from 2.0 to 2.6 s to 0.02 to 0.06 s; with Hermes on, from 8.7 to 36.8 s to 0.05 to 0.2 s. Follow-up first text 3.8 to 4.6 s → 2.0 to 3.7 s; finished follow-up replies 5.1 to 8.3 s → 3.2 to 4.3 s.
- **Warm providers** (#64). Codex, Gemini, Hermes and OpenCode keep their process for 90 s after the last use; Gemini and Hermes start a fresh session per reply. Hermes prepares its next session in the background.
- **Usage reads in the background** (#64). Codex's end-of-reply wait for usage dropped from 0.6 to 1.0 s to 42 to 59 ms (bridge measurement on the Mac).
- **On-device context 8,192 tokens** (#64), read once from `SystemLanguageModel.default.contextSize` with a 4,096 fallback; Smart Assist input and tool-result caps scale with it.
- **Hermes launchers left alone** (#64): `HERMES_DISABLE_LAZY_INSTALLS=1` stops Hermes 0.23.3 from republishing the user's `hermes` and `hermes-acp` into OWLA's storage.
- **Automatic mode retries a streamed provider failure** (#64), such as a refused key or a 429 that arrives as reply text; "Reply started after N s" counts from sending.
- **Vault upkeep** (#65, off by default): a daily or on-demand check for broken links and orphan notes from Obsidian's metadata, shown on the empty chat. Inbox filing is built but switched off (`INBOX_FILING_ENABLED=false`) because it scored 8 to 14 of 60 on real notes.
- **Chat titles** (#63): a suggested title is kept only when its numbers occur in the chat and most of its content words match the request or reply after light stemming; the title model also sees the first 600 characters of the reply. Smart Assist instructions are kept within their 160-character limit (the title and note-suggestion instructions were being cut off).
- **Community review warnings** (#66, #67): no global `fetch` fallback in image search, Obsidian's `createEl` helpers instead of `createElement`, no `globalThis`, and no `:has()` in `styles.css` (class toggles instead). CI's lint now runs those rules.
- **Tests** (#63): the Windows OpenCode test cleanup retries the whole temp tree (EBUSY flake), and `TESTING.md` records the macOS `npm test` run.

### Sidebar and composer

- **Home screen.** An empty chat shows the OWLA bird, note suggestions, **Recent chats** (the three most recent) and **All chats**. Home rows are real buttons with an `Open chat: <title>` label. **All chats** also shows on an empty Home.
- **Header.** The "OWLA" text and the connection dot are gone from the sidebar header; the bird sits in its tile with room around it.
- **Minimum width.** The sidebar keeps OWLA at least 320 px wide.
- **+ menu.** One **+** button in the composer opens a native menu: New chat, Chat history, Attach file…, Add note…, Add folder…, Add current selection and Commands…. New chat and Chat history are hidden from the menu once a chat has started. The extra separator before Commands was removed.
- **Growing composer.** The input grows with the text up to 40% of the viewport height (minimum 60 px). Enter sends, Shift+Enter inserts a line break. Placeholder: "Ask about your note, or paste a screenshot…".
- **Send and Stop.** One 30 px round button. While a reply runs it becomes a filled Stop button; its label switches between "Send message" and "Stop reply". Obsidian's squircle corner shape is undone so it stays round.
- **Live timer.** While a reply runs, the status shows "Thinking · N s" and "Writing · N s".
- **Scroll to latest.** A button appears when you scroll up during a reply; with Reduce motion on it jumps instead of scrolling smoothly. It no longer floats over the open history panel.
- **Reply stays put.** Streamed replies no longer jump when the Markdown settles: the reply holds its height while the final render swaps in. A reply scroll anchor keeps your place, and the scroll follows only while you are near the bottom (within 120 px).
- **Model picker.** The model button names the current model; the picker opens at once from the last reported models, marks the current model, lists Gemini and Hermes models again (the bridge used to clear its list when it rested, showing "No results found") and shows a shorter disabled tag. The real model name truncates with an ellipsis at narrow widths. Reasoning effort is a select sized to its labels, with a 56 px minimum.
- **Automatic selection pill.** The pill shows the model's display name and omits the effort when it is the provider default. Apple's on-device model and Private Cloud Compute are named, never their internal ids.
- **Edit and resend.** The pencil on a sent prompt puts it back in the composer in a visible editing state with a bar that can be cancelled (the bar is hidden unless a sent message is being edited). Sending replaces that message and the replies after it. It sends new attachments added while editing, keeps the images and context of the original turn, and a failed or stopped resend returns in edit mode so a second send replaces it instead of adding a duplicate turn. Editing the first exchange regenerates an automatic title.
- **Retry** on a reply re-sends the prompt; Copy copies Markdown. Message actions appear on hover.
- **@-mentions.** Typing `@` attaches notes or folders without leaving the draft. Queries can contain single spaces (up to 60 characters). The list shows up to 20 rows, fills with folders after notes, scrolls the active row into view with the arrow keys, and respects the excluded folders list (refreshed when it changes). A click on a row no longer loses to the blur. Chips and mention rows keep the file name visible for long paths, with the folder dimmed.
- **Attachments.** Notes, folders, files, images and selections attach as chips with a Remove button.
- **Tools and thinking.** Tool calls and thinking fold into a collapsible block. Tool groups show readable names and repeat counts ("Read note ×3") instead of "Used 3 tools" or raw names. The status line has a clickable Thinking dot that expands what OWLA is doing, a single "Reasoning" box and a reply jump. Successful replies without sources or activity show no empty "Sources & activity" box, and "Sources & activity" no longer shows empty after a Stop or an error.
- **Quieter replies.** No OWLA eyebrow and no helper line under replies; one notice, not three, when a provider is exhausted; the status footer is quiet.
- **Removed on purpose.** Follow-up suggestion chips and "Save and start new" are gone (chats save themselves); the bouncing OWLA speaker letters in the working heading were removed; the unbuilt Context ranking switch is hidden.
- **Reply tables** have 4×8 px cell padding and row rules; wide tables scroll sideways.
- **Focus.** New chat focuses the composer and asks first only when a reply is running or an unsent draft or attachment would be cleared, or when Keep chat history is off. The toolbar draws one focus ring (Obsidian's grey focus shadow was drawing inside OWLA's accent outline), and Home rows draw one ring instead of two.

### Chat history

- **Auto-save.** With **Keep chat history** (on by default), each finished chat saves itself under its first message (up to 60 characters). Chats you rename or save by hand are kept. Setting off: nothing saves automatically.
- **20-chat cap.** At 20 saved chats the oldest auto-saved chat is dropped. Saving fails with a message if all 20 are protected. (Raised to 500 after dev.5, see above.)
- **History panel.** Search (matches titles, text, typed slash commands and display text), rename, delete, **Delete all chats** (after a confirmation), grouped by date, ordered by the latest activity. The panel traps focus, closes with Escape, does not open when a chat cannot be switched to yet, is hidden from the Tab order and screen readers while closed, and closes when you start a new chat or send a message.
- **Rename.** Selects the chat name on open; Enter or click saves; an empty name shows an inline error. The title field applies the shared 80-character chat title limit.
- **Whole chats.** A reopened chat keeps up to 200 messages of up to 50,000 characters each (files up to 2 MB, with a parse cache), and says so when it drops older messages. Before 5.0 it kept the last 6 messages, each cut at 6,000 characters. A chat's context for the model is still the last six exchanges, announced once in a notice.
- **Archived attachments and cards.** Saved chats store attachment references (notes, folders, images, PDFs, selections) and bounded read-only edit cards with up to 20 changed passages of up to 400 characters each. Attachments are saved as references only.
- **Retention.** **General → Delete chats after** (Never, 7, 14, 30, 60, 90, 180 or 365 days; default Never) deletes saved chats whose last message is older than that. The open chat is never deleted.
- Drafts survive opening a saved chat. Saves are no longer skipped when a chat exceeds 100 KB (long CJK or heavily escaped text used to make a chat vanish from history).

### Edit cards, review and undo

- **One card per edit**, named by its note, with a state-colour left border and a state pill: Pending, Applied, Declined, Failed, Out of date, Undone. Quieter states and spacing for chips and code blocks.
- **Word diff.** Inline word-level differences with collapsed unchanged gaps (labelled buttons that keep keyboard focus), a 20,000-character diff limit and a 400-block cap.
- **Accept all / Decline all** bar for pending edits, with a count notice. A batch another click is resolving is skipped, so single-card clicks and bulk buttons cannot interleave.
- **Undo** is an icon button inside the accepted card. Undo and Decline never rewrite text you changed meanwhile: OWLA finds the edited region by its surrounding text and refuses when it cannot find it exactly once. They never splice text into a word you extended.
- **Out of date** detection is faster; pending edits follow renamed notes and declining an edit to a deleted note works.
- **Edit summaries.** A one-line Smart Assist summary below the buttons, grounded in the real before/after change; an answer that names things outside the change is dropped. It arrives below the buttons, so it never moves Accept and Decline.
- **Risky edit warning.** Deterministic fixed rules, no model: empties the note, removes at least 400 characters and over 40%, removes or empties frontmatter or its properties, removes headings (renames excluded), removes links, rewrites the whole note (under 10% of lines kept in notes of 10 lines or more). At most four reasons per card. Skipped for Excalidraw.
- **Live edit previews.** While a reply runs, proposed Markdown edits show as a preview in the editor (added and removed lines, staggered 60 ms), up to 200,000 characters. The preview writes nothing. When the reply ends, edits to existing notes are applied provisionally, and Decline restores the old text; new notes, images and edits reviewed together with moves or deletions are written only on Accept. One card per edit: the reply's row is hidden while the review card shows it.
- **Editor diff alignment.** Added lines show as one even full-width block per change, aligned with the removed text; tables stay inside the block.
- **Notes created by OWLA** drop an opening heading that only repeats the filename.
- **Images in edits.** Image edits are deferred until accepted. After a restart, an image card whose download is gone cannot be accepted. Undo of an image edit marks the card undone even if the file cannot be trashed.

### OWLA Quick Actions

- **Right-click menu.** One expandable **OWLA Quick Actions** submenu in the editor's context menu, grouped:
  - **Explain or define selection** (only with a selection): a single term gets a plain-language definition, code or a formula is explained step by step, other text is explained briefly.
  - **Summarize**: This section, Whole note, TL;DR line (adds a `**TL;DR:**` line under the title), Quiz me (exactly three question and answer pairs).
  - **Edit selection** (only with a selection, in a note you can edit): Rewrite clearly, Fix spelling & grammar, Tone (More formal, More casual), Translate, Bullet list, and List to table (only when the selection is a list). With nothing selected the menu offers Fix spelling & grammar in section instead.
  - **Organize**: Suggest title, Suggest heading, Suggest tags (hidden when Tag suggestions is off), Suggest links (to existing notes), Frontmatter description, Extract to-dos, Dates & deadlines.
- **Translate supports English and German only, in the code.** The selection is translated into English when a word-list check finds it German, and into German otherwise, so any non-German text (including a third language) is sent to German.
- **Model-free parts.** List to table is built by code, not a model ("Key: value" items become two columns, other items one). Dates & deadlines keeps only model lines that mention a date, time or deadline.
- **Independent mini windows.** Each action opens its own small movable window next to the cursor (drag by the header; Escape or × closes it). The header shows a live timer. Up to three windows can be open; a fourth closes the oldest. A window closes when its note changes, is renamed or deleted, or when you switch to another tab in its pane. The window no longer shows a model name footer (removed late in the RC).
- **Review before writing.** Read-only results (Explain, Summarize section, Whole note) offer Copy and **Insert below selection** (**Insert after table** in a table). Everything that changes the note is staged as a normal review card inside the window, with a word diff, Accept, Decline and Undo. Closing a window that holds a pending change asks "Discard this change?".
- **Safety checks before staging.** Fix spelling & grammar is refused if it changed Markdown structure, links, code or checkboxes ("Try a smaller selection"). Bullet list and List to table refuse an answer that is not a list or table. An edit is refused with "The note changed; run the action again." when the selection moved. Suggest links wraps only whole, literal note names in prose (at most 5 links, from at most 40 candidate names that occur in the section; never inside code, links, embeds, URLs or HTML). Suggest tags adds only tags the note does not have, to its `tags:` list (inline or YAML list, tolerant of comments and CRLF).
- **Respects exclusions**: a note in an excluded folder, and Excalidraw notes, get no Quick Actions. Without a Smart Assist provider on a Mac with the on-device model, Quick Actions (tags included) run on-device; text above the on-device limit is declined rather than cut. Where neither exists (no provider and no on-device model), every action is disabled and labelled "(needs a model)".

### Smart Assist

- **Settings tab** renamed from Automatic to **Smart Assist Features**. On by default: Smart Assist, TL;DR, Edit summaries, Quick actions, Chat titles, Note suggestions, Tag suggestions, Risky edit warning (Context ranking exists in settings, defaults on and is hidden because it is not built).
- **TL;DR** expands above replies longer than 1,200 characters (summary in one or two sentences, up to 450 characters).
- **Chat titles**: new auto-saved chats get a 3 to 6 word sentence-case title (at most 48 characters) that names the topic of the first request; it is first generated by rules from the typed text (greetings and Markdown stripped, "New chat discussion" when nothing is usable) and then replaced by a Smart Assist title when one arrives. A model title that answers the request in the first person, names OWLA Butler uninvited or repeats the reply is discarded. Automatic titles keep the chat evictable; a rename protects it.
- **Note suggestions**: up to three short suggestions for the open note in an empty chat, based on the note's title and first 4,000 characters; they run only when the open note changes, not on every save, survive focusing OWLA, and click through (OWLA's own leaf no longer clears them on mousedown).
- **Engine choice.** By default Smart Assist uses only Apple Intelligence's on-device model where available, including Tag suggestions and Quick Actions. If you choose a **Smart Assist provider** (none by default), with a model and effort in settings, it handles every Smart Assist model request, even on a supported Mac, and there is no silent retry on another engine. Without either, features do nothing. **Automatic** picks a low-cost, low-effort model among compatible connected providers. The risky-edit warning and context ranking never use the on-device model.
- **Gemini and Siri AI cannot be the Smart Assist provider.** Antigravity can search the web before OWLA gets a permission request, and Siri AI's other model is Private Cloud Compute, which Smart Assist never uses (Apple refuses it to apps not launched from Terminal.app).
- **Isolation.** Smart Assist has no vault tools and no web search, runs in private sessions independent of chat, uses one request at a time (single-flight; the queue releases 60 s after a request started if its work never settles), cancels on disconnect and on turning a feature off, rejects mismatched provider routes, and spawns nothing for a cancelled provider start. Text for the on-device model is bounded to 2,600 bytes; for providers, 16,000 characters. It never falls back to a paid provider on its own and adds nothing to chat history.
- Turning the Smart Assist master switch off also hides the risky-edit warning on cards, although the warning itself uses no model.

### Image search

- Off by default; desktop only; enabling it shows a privacy notice (search terms and IP address reach Openverse and Wikimedia Commons). Settings: **Image search**, **Image folder** (empty = Obsidian's attachment folder; resolved case-insensitively to the real folder; refuses excluded folders) and **Include NonCommercial and NoDerivatives images** (off: public domain, CC0, CC BY, CC BY-SA only; on: "Also show images whose licences forbid commercial use or sharing edited versions", with a reminder to check the licence before selling or publishing).
- New tools `search_images` and `propose_image`. Up to 12 results per search. The model sees titles, creators and licenses, never download addresses. Only `api.openverse.org`, `commons.wikimedia.org`, `upload.wikimedia.org` and `thumb.wikimedia.org` are contacted.
- PNG, JPEG, WebP and GIF only, up to 10 MB, checked by content; SVG refused; search JSON is capped at 2 MB; 20 s request timeout.
- The note gets an embed with an attribution line (title, creator, license, source) through a normal review card; nothing is saved until you accept; Undo moves the image to the trash. Targets other than Markdown are refused (Canvas, Base). Windows-reserved image names (COM0, LPT0) are handled. Staged image bytes are freed at the end of each turn unless a pending edit uses them.

### Welcome dialog

- Five pages: How OWLA works, Usage limits, Data and privacy, Smart Assist (with the Smart Assist model and the Enable, TL;DR and Edit summaries switches) and What's new in 5.0. Opens on first install and after major or minor updates (not patches); on an update it opens on the What's new page. **General → Show what's new after updates** turns it off for updates; command **Show welcome and what's new** reopens it. One fixed height on every page; the closing control row is one footer row.

### Motion

- **Word-by-word reveal.** Streamed text is revealed word by word, paced by animation frame, and a provider that sends its reply in large blocks (or not streamed at all) gets the same reveal; at the end the remaining words finish at about 25 ms a word and never more than 1.2 s after the reply ended, before the Markdown render takes over. With Reduce motion on, text appears at once.
- **Ink settle**: streamed text comes into focus (0.5 s, 4 px blur to sharp), the "Thinking/Writing" label carries a light sweep (1.9 s loop), note suggestions rise in staggered, new user messages, edit cards and change rows rise once. The stream dot pulse is unchanged. **General → Reduce motion** turns every OWLA animation off for OWLA alone; the system setting is always respected, including the Home screen's rise and the stream label gradient.

### Settings defaults

- **Diff view** defaults to **Highlights in editor** on fresh installs; existing settings are kept (before 5.0 the default was None).
- Word diff and note suggestion row no longer show a hover tooltip; the word diff exposes its summary to screen readers as a description.

### Automatic selection: distilled task router (router v2)

- **What it is.** A small local classifier (an Int8 MLP over hashed n-grams, 4,096 buckets, 15 hidden units) that decides the task type of a message before the regex fast path. It was trained on 7,488 synthetic English and German prompts: 11,296 were generated by Qwen2.5-7B-Instruct, 10,468 were labelled by Mistral-7B, and the 7,488 where the label matched the intended category were kept (about 71.5%). No vault or chat content was used. No model weights are downloaded; the weights are in the code (`src/distilled-router.ts`).
- **When it is used.** When its confidence is at least 0.65 (checked in code, `DISTILLED_MIN_CONFIDENCE`), its task type replaces both the regex fast path and Apple's on-device classifier. Below that, macOS falls back to Apple's model as before. Where there is no on-device model (Windows, Linux), the distilled guess replaces the regex fallback even at low confidence. **Thorough** mode keeps the old path.
- **Tools decision.** Its own tools output is not trusted (it says yes almost always); the existing calibration keeps tools only for vault-directed requests.
- **Measured (router thread's scoring, 108 held-back English and German prompts, not used in training; relayed by the coordinator, not re-run here).**

| Measure | Before | After |
| --- | --- | --- |
| Task type right, macOS | 65.7% | 82.4% |
| Task type right, Windows and Linux | 50.0% | 80.6% |
| German prompts right, macOS | 52.4% | 76.2% |
| German prompts right, Windows and Linux | 38.1% | 76.2% |
| Edit requests missed (of 26), macOS | 9 | 4 |
| Edit requests missed (of 26), Windows and Linux | 20 | 4 |
| Tool decision right, macOS | 83.3% | 88.0% |
| Tool decision right, Windows and Linux | 78.7% | 88.9% |

  It is used only when confident, about 80% of requests; `main.js` grows by about 90 KB. An earlier independent scoring of the first 108-prompt run (the 2026-12-16 assessment) put the baseline RC at 59.3% on macOS with Apple's model, and the 10,468-prompt Colab run's own held-out accuracy (91.0%) was measured on its own data, so quote only the table above and state it as a 108-prompt result. The earlier Colab claims (98% held-out, "100% adversarial") were training accuracy and are not to be used.

### Chat context, routing and search

- **German.** Short German (and English) imperative edits ("lösch den Absatz", "mach aus … ", "schreib … um") are treated as edits, not lookups, when a note is open. Vault search finds parts of compound words: a term of 6 or more characters inside a word at least 4 characters longer counts as a hit, always scoring below a whole-word match ("Diagramm" finds "Flussdiagramme"; "function" does not match "malfunction").
- **Codex models.** A saved Codex model the live catalogue no longer lists maps to the newest listed version of its family, instead of falling back to the costliest default. Applies to manual choices and automatic selection.

### Providers and stability

- **OpenCode** waits (up to 16 × 250 ms) for the model catalogue a fresh 2.5 server answers empty, and a cancelled start writes nothing and spawns nothing.
- **Hermes** stops a stale private gateway before connecting (the gateway can idle for up to 10 minutes and ignore the new endpoint), so its note tools survive a reconnect; a cancelled start writes nothing.
- A disconnecting automatic or fallback provider no longer overwrites the primary provider or leaves a stale active provider; automatic retry and escalation keep Hermes models.
- Pending edits survive reload; a failed save keeps staged images; accepting images with the same title no longer collides in the attachment folder.

### Privacy and docs

- PRIVACY.md (effective 14 December 2026) and README now describe Smart Assist's separate requests, image search destinations, the welcome dialog and the Smart Assist Features tab. Smart Assist can make separate requests without **Send**.

### Measured figures

All numbers come from the stress and usability screening of 16 December 2026 (report: "OWLA 5.0 usability and stress screening"), unless noted. They were measured on macOS, in a throwaway vault of 5,005 generated notes (25 areas, 200 topics) plus notes of 200 KB, 1 MB, 5 MB and 20,000 lines, with a simulator replacing the provider (so no AI usage was spent). The test window stayed in the background; paint and compositing were not measured, so these figures cover the work OWLA does, not how smooth the screen looks.

| Measure | 4.0 / main | 5.0 RC | Conditions |
| --- | --- | --- | --- |
| Messages kept when a chat is reopened | last 6, each cut at 6,000 characters | up to 200, each up to 50,000 characters | A 20-turn chat used to come back with its last 3 exchanges |
| Longest pause while streaming a 20,000-character reply | 266 ms | 132 ms | **One run**, fresh chat, same machine; not repeated, do not generalize |
| Longest stall, 20,000-character reply with 16,000 elements already in the chat | not measured | 23 to 63 ms | Two stalls of 0.7 s and 1.1 s in about 25 replies were not reproduced and occurred only while other jobs loaded the Mac |
| Send, then Stop | 0 stuck, 0 errors | 0 stuck, 0 errors | 50 scripted plus 30 clicked cycles (80 total; the report text elsewhere says 75), both builds |
| @-mention search | not in 4.0 | 1.2 ms per keystroke | 5,005 notes; composer 1.2 ms per key |
| Word diff of a 5 MB note | not in 4.0 | 17 ms (one change), 132 ms (many changes) | |
| Style and layout time per frame | 0.68 ms with the new `:has()` CSS rules | 0.49 ms after the fix | 16,000 chat elements; fix commit `21451ee` replaced the rules with child-only selectors and a sidebar class. The 0.49 figure is the report's comparison value; both are sub-millisecond, so do not present this as a user-visible speedup |
| Compound-word search | 2 misses of 28 queries | 0 misses | 81 notes (57 real, 24 German school notes), 28 hand-judged queries; top-1 92.9% to 100%, all of the gain from 2 German compound queries |
| Tests at RC `8a3ad64` | | 1,234 tests: 1,223 passed, 0 failed, 11 skipped | Linux, as root; skipped tests are macOS/Windows-only or need non-root. Not a release verification |

Do not use: the "morning freeze" (1 to 3 s, test artifact: the harness raised the window), the "−53% broken edits" and "+8.7% strong matches" claims from the Colab experiment (not measured, dropped) or the Colab router's 98%/100% claims (training accuracy).

### Fixed (from bug screening, 16 December)

- Edit and resend entered a hidden replace mode that deleted a later message's turns (high). Renaming, moving or deleting a note with a pending edit left it stuck (also on `main`). Note suggestions could not be clicked. The Gemini and Hermes model picker showed "No results found" (also on `main`). New chat while a reply streamed left "Stopping previous turn…" forever. Saved chats over 100 KB vanished. With Keep chat history off, Save chat claimed to save new turns. A symlink to `node_modules` was committed into the RC (removed).
- Minor: tag suggestions with an empty `tags:` line or CRLF lists, Copy Markdown with two code fences, no risky-edit warning on Excalidraw, mention list fixes, Excluded-folders refresh, reply timing reset on retry, per-note stale timers.
- UI screening: the closed history panel was keyboard-reachable (now `visibility: hidden`); cramped reply tables; Reduce motion gaps (Home rise, tool-block chevron, Scroll to latest); the welcome dialog changed height on each page; toolbar double focus rings.
- Chat title limit, history focus after rename, native button semantics for recent chats, New chat confirmation dismissed when the reply ends, preserved reasoning effort in the model picker.

### Known limits

- The 5.0.0-dev sections were checked in a throwaway vault on macOS with a simulated provider or Gemini, by screenshots and code review. Real Codex, OpenCode, Claude Code and Hermes tool turns, Windows behaviour (COM0 names, case folding, npm shims) and how native macOS menus and focus rings look on screen were not verified in this entry; TESTING.md holds the release checks.
- One reply can stage edits in about 20 notes at most (40-tool-call cap), and a failed reply drops the edits it staged (same on `main`).
- Each reply keeps a copy of the open note for Insert at cursor and Append to note: with a 5 MB note open, +5 MB heap per reply (10 replies: +50 MB, freed on New chat; same on `main`).
- The risky-edit check runs synchronously when a card is drawn: 44 ms for a 1 MB note, 224 to 277 ms for 5 MB.
- Case-alias paths skip live previews and stale checks on macOS and Windows.
- A word count counts list markers; "@uni" does not match "Ünïcödé"; at 320 px in the Typewriter theme "Accept all" and "Decline all" wrap onto two lines.

## 4.0.0

Adds Google Gemini through the Antigravity CLI and brings each provider in line with the provider terms review of 2026-12-12. Settings migrate automatically.

### Added

- **Gemini provider** (`src/gemini.ts`, `src/mcp-loopback.ts`). OWLA runs `agy acp --sandbox --disable-telemetry --log-file <private log>` and switches it to Default mode; it refuses to run when Default mode cannot be set. OWLA's tools are served through a loopback Streamable-HTTP MCP server, guarded by a per-connect bearer token. Every `session/request_permission` is answered once, never "always".
  - Allowed: OWLA's own tools, including agy 1.5.30's `call_mcp_tool` requests of kind `execute` for server `owla` and an offered tool; public URL reads when web search is on; reads of OWLA's cached tool schemas.
  - Declined: everything else.
  - OWLA refuses to start Antigravity when it would inherit rules or settings from the session folder or its parents.
  - Models: agy's per-level model IDs (`gemini-4-hydrogen-high`) are offered as one model per family, with the levels as efforts. Saved per-level IDs migrate (`geminiSavedModel`).
  - Usage: quota comes from `agy usage --json` (`decodeAgyUsage`), and an empty Gemini window marks Gemini exhausted.
  - Privacy: after each session OWLA deletes its own conversation with `agy conversations clean`, only after a dry run names exactly that ID (`cleanAgyConversation`). It then removes that conversation's `brain/<id>` transcript folder, never through a link (`removeAgyTranscripts`). Pending IDs are retried at the next start.
  - With web search off, Gemini is told not to search, and a web search it starts anyway stops the reply. A turn that ends silently after a refusal explains what was declined.
- **General → Provider terms:** five notes with links to each provider's terms.
- **Claude → Use sign-in from the environment** (`claudeEnvironmentSignIn`, off by default). It passes `ANTHROPIC_API_KEY` and `CLAUDE_CODE_OAUTH_TOKEN` through; base-URL, Bedrock and Vertex redirectors stay stripped.

### Changed

- **Hermes refuses Anthropic** (`hermesBlockedProvider`). OWLA refuses Hermes when its default provider in `~/.hermes/config.yaml` is Anthropic, removes `anthropic:`/`claude:` models, and refuses them in a turn.
- **Automatic selection:**
  - Gemini has its own family table: Flash and Hydrogen light, Neon and Argon mid, Carbon deepest. Hydrogen is weak at reasoning and research. Claude models offered through Antigravity keep Claude's ratings, and the Orchestrator is never an automatic choice.
  - Codex task-fit notes match by family.
  - Only the newest generation of each Codex family is offered.
  - An unsupported effort never rounds up to max.
- `defaultCliDirectories` builds POSIX paths with `posix.join` on every host.
- New settings: `geminiConnected`, `geminiExecutable`, `claudeEnvironmentSignIn`, `enabledProviders.gemini`, `models.gemini`.

### Fixed

- **Print styles for Export to PDF** use `page-break-inside` and `page-break-after` instead of `break-inside` and `break-after`, which the Community scan reported as only partly supported. The result is the same.
- README: Siri AI offers Apple's on-device model and falls back to it when Private Cloud Compute is unavailable.

### Known limits

- Antigravity's web search and its reads of OWLA's cached tool schemas run without a permission request.
- Antigravity's shared summary index can keep a title or summary of an OWLA conversation.
- At a 240 px settings width, the Disconnect button on the Gemini and Codex tabs and a switch on the Automatic tab overflow. The Codex overflow predates 4.0.

### Verification

- The Windows 11 and macOS 27.3 live checks are recorded in `TESTING.md` ("4.0 (unreleased)"). They cover the gates, Gemini tool turns with Accept and Decline, stop, efforts, migration, the usage meter, conversation and transcript cleanup, web search off, the refusal message, and automatic selection with and without Thorough.
- Not run live, on request: Hermes with an Anthropic default and the Claude environment sign-in switch.

## 3.9.1

A security and bug-fix patch: an updated `cross-spawn` for Windows, npm-installed Claude Code chatting again on Windows, and fixes for three of the four limits left documented in 3.8.0. No settings change or migration.

### Fixed

- **Claude Code installed with npm on Windows can chat again:** since Claude Code ships a native `claude.exe`, npm's `claude.cmd` wraps that `.exe` instead of `node cli.js`. OWLA did not recognise the new shim, so every chat turn was refused with "cannot run this Windows command shim… control character" (connecting still worked). OWLA now launches that `claude.exe` directly (`windowsShimNative`), only when the shim's single target is an existing `node_modules\@anthropic-ai\claude-code\bin\claude.exe` next to the shim or above its `node_modules\.bin`. Current npm shims that write `%dp0%` instead of `%~dp0` are also recognised for the JavaScript build. Found in the 3.9.1 Windows check with Claude Code 2.1.346; it predates 3.9.1.

### Fixed (known limits from 3.8.0)

- **PDF selection page images follow their selection:** when a selection is trimmed away to fit the model's context window, its page images are no longer sent for that turn (`pdfSelectionImagesFor`). If that removes the last page image, the turn no longer requires an image-capable model for it.
- **German visual-improvement requests:** "Wie sieht das besser aus?" and other split forms of *aussehen* with *besser*, *schöner*, *übersichtlicher* and similar now load the formatting guide (`owla-obsidian-guide`), as does *gestalten*/*Gestaltung* together with an improvement word. "Wie sieht das Ergebnis aus?" still does not.
- **No repeated outline in the note context:** the properties and links block for the active note leaves out the outline when the note text already carries it: a short note is sent whole, and a long note's shortened text ends with its full heading list. A long note without headings still says so. This saves up to about 900 characters per message.
- **`move under` stays the last subsection,** as documented. The `propose_outline` tool description now tells the model how to make a section the first subsection (move it before the target's first subsection, e.g. `Parent#Child`), and a test covers that path.

### Security

- **cross-spawn 7.0.6 → 7.1.2** (bundled in `main.js`). 7.0.6 is affected by three Windows-only advisories in how it escapes arguments for batch files run through `cmd.exe`: [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) (command injection when spawning batch files outside `node_modules/.bin`, such as npm's global `codex.cmd` or `claude.cmd` shims), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) (argument injection via backslashes before a double quote) and [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) (command injection when the command is not a plain program name or path). OWLA reaches cross-spawn's batch-file path when it starts an npm-installed assistant through its `.cmd` shim on Windows. The arguments OWLA passes there are fixed flags, configuration values and OWLA's own multi-line instructions (which spawnCli already refuses for shims), never chat or note text, so no exploit path through OWLA is known; the update removes the class of bug.
- cross-spawn 7.1 changes how `cmd.exe` is started for batch files (`/d /e:on /v:off /s /c`, batch arguments escaped with `""` for inner quotes, the batch file run by its resolved path). OWLA's own ComSpec pinning still applies: 7.1.2 still reads `process.env.comspec` in `lib/parse.js`.
- Development only: `minimatch` 11.0.9 → 11.0.12 ([GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w)). It is used by ESLint and is not in `main.js`.

### Verification

- Linux cloud container (root, not a release verification): `check`, `lint`, `npm test`, `guard:test`, `build`, `check:release`; `npm audit` reports 0 vulnerabilities. The fixes above are covered by unit and wiring tests against the Obsidian stub only.
- **Required before tagging:** on Windows as a non-root user, `npm test` and a live connect, tool turn, cancellation and reconnect with an npm-installed Codex (`codex.cmd`) and Claude Code (`claude.cmd`), since those launch through the changed batch-file path; `npm test` on macOS; and in a disposable vault on either system, a PDF selection that is trimmed for a small context window, a German "Wie sieht das besser aus?" request, and a short and a long active note to confirm the model still uses their headings. Record the results in `TESTING.md`.

## 3.9.0

A minor release: the composer gets a single **+** menu and slash commands. Saved chats gain an optional field and stay readable by 3.8.x (which ignores it). No settings change or migration.

### New features

- **Composer:** the toolbar is one row inside the composer frame: a **+** button, the model and effort, and Send. **+** replaces the Attach and Add note buttons and also offers Add folder, Add current selection (the text selected in the last focused note) and Commands.
- **Slash commands:** typing `/` at the start of the composer or after a space opens a filtered list of commands (`src/slash-commands.ts`). `//` and paths such as `/notes/2026` stay plain text. Up/Down move, Enter or Tab picks, Esc closes. Commands that cannot run are shown greyed out with the reason. New commands are added by registering them in `SlashRegistry`.
  - **Prompt commands** (`/image-to-md`, `/pdf-page-to-md`, `/table-to-md`, `/summarize`, `/format`, `/mermaid`, `/math`, `/properties`, `/links`, `/organize`, `/export-pdf`, `/canvas`, `/base`, `/excalidraw`, `/web`) put `/<id> ` in the composer; you can add your own words after it. On send, `expandSlashPrompts` replaces it with the command's prepared request, which is what the model reads. The chat bubble, a restored draft and a saved chat show what you typed. Nothing is sent until you press Send.
  - **Action commands** (`/new`, `/save`, `/open`, `/undo`, `/model`) run at once without the model.
  - A command whose id is typed in full is listed first and highlighted even when it cannot run, so Enter on `/save` before the first message shows why instead of running `/open`. Partial queries still prefer commands that can run.
- The **Turn an image into note content** palette command uses the `/image-to-md` prompt, so the two cannot drift apart.

### Fixed during the 3.8.1-dev prereleases (never in a stable release)

- **Manual model picker:** in the new toolbar, with Automatic selection off, the hidden Automatic selection button kept `display:block` (its button rule outranked `.owla-toolbar .owla-hidden`) and covered the model button and the effort menu, so neither could be clicked. The hidden rule now wins.
- **Toolbar sizing:** **+**, model, effort and Send share one height (27 px) and radius; Automatic selection matches the model button and ends in an ellipsis in a narrow sidebar, as does a long model name.
- The slash list no longer labels rows "Inserts a prompt" / "Runs now".

### Saved chats

- A saved user message may carry `display` (what the chat shows, such as `/summarize`) next to `content` (the expanded request). Both are capped at 6,000 characters. 3.8.x ignores the field and shows the expanded request.

### Documentation and assets

- README: a section on the **+** menu and slash commands; screenshots 01-05 replaced and 06 (model picker) and 07 (slash commands) added; new demo GIF. The example path in the README is neutral so the packaging check passes.

### Verification

- Linux cloud container (root): `npm run check`, `lint`, `test`, `guard:test`, `build` and `RELEASE_TAG=3.9.0 npm run check:release`; details in `TESTING.md`. This is not a release verification.
- GitHub CI on `main` (`ab51c71`): `check`, `build`, `platform-tests` on `macos-latest` and `windows-latest` passed. Hosted runners do not replace the local non-root runs or the live checks.
- macOS (2026-12-02, non-root, disposable vault): all gates, `npm test` 939 / 933 pass / 0 fail / 6 Windows-only skips, and live checks of the **+** menu, slash list, a `/summarize` turn through Claude Code, a saved chat reopened, and the toolbar and model picker at 240/280/360/600 px. Windows was not run.
- Not verified at preparation: the composer, **+** menu, slash list and model picker in a running Obsidian at 240/280/360/600 px, a prompt command's expanded request reaching a real provider, and the local macOS and Windows runs CLAUDE.md requires before tagging.

## 3.8.1

A patch release that fixes the Obsidian Community review of 3.8.0, which failed on its source code check. No user-visible behaviour changes.

- **Review error fixed:** the three `eslint-disable` comments for `obsidianmd/prefer-file-manager-trash-file` are gone. OWLA's own temporary PDF export copy (after an export, on unload, and in the start-up sweep of crash leftovers) is now removed with `vault.adapter.remove` instead of `Vault.delete`. It is still removed outright, not trashed, so exports leave no trashed copies.
- **Review warnings fixed:** an unbound `path.join` reference (`src/cli.ts`), a possibly non-`Error` rethrow (`src/codex.ts`), unnecessary type assertions (`src/main.ts`, `src/ocr.ts`, `src/vault-graph.ts`) and an aliased `this` (`src/pdf-export-run.ts`). The lint now runs `unbound-method`, `only-throw-error`, `no-unnecessary-type-assertion` and `no-this-alias` as errors.
- **CSS:** the canvas picture capture rule no longer uses `!important`; a more specific selector places the wrapper instead.
- **Regression tests:** no source file may disable an `obsidianmd/` rule, `styles.css` may not use `!important`, and the export tests fail if `Vault.delete` is used for an export copy.
- **Still reported, unchanged:** the CSS lint warns that `break-inside`/`break-after` in the print-only PDF export rules are partially supported by Obsidian; these are backstop rules and stay. The behaviour notices (filesystem, child processes, vault enumeration, clipboard) describe documented features.

## 3.8.0

3.8.0 collects the work of the 3.8.0 dev builds: PDF export, PDF text selections, richer note context, reviewed outline and property edits, tabbed settings with per-provider switches and an ordered fallback list, the Siri AI provider (macOS 27), Excalidraw handwriting handling, and a Windows data-safety audit. Settings from 3.7.x migrate automatically (see **Upgrade notes**). What was and was not verified is listed under **Verification** and **Known limits**.

### New features

- **Export notes to PDF:** ask OWLA for a PDF of a note and it uses Obsidian's own Export to PDF (desktop only). OWLA first estimates the print layout: a heading stranded at the bottom of a page, a title alone on page 1, a table or code block split across pages. It then offers an export card in chat, and nothing is written until you confirm it there. OWLA prints a temporary copy of the note, written next to it so links and embeds resolve the same way and deleted afterwards; the note itself is never changed for an export. Layout is fixed in that copy only: images are sized to fit inside the page border (width and height, read from the image files), the file-name title is printed once and a first heading that already matches it is not repeated, a too-tall first image under the title is made smaller so the title is not alone on page 1, and page breaks go before stranded headings and split tables or code blocks. The PDF is saved next to the note (or at another allowed vault path) and never replaces an existing file. After printing, OWLA reads the PDF back; headings that really ended up stranded get page breaks in the copy and the copy is printed again (at most twice). What remains is reported to the assistant with your next message. If Obsidian's internal exporter is unavailable, OWLA opens Obsidian's Export to PDF dialog for the note itself, without the fixes.
- **Page breaks saved in a note:** the new `propose_page_breaks` tool, for when you ask for page breaks in the note itself (an export does not need it), stages page breaks before the headings that should start a new page, through the normal accept/decline review. It only adds or removes `<div class="owla-page-break">` markers and never changes text. At most two fix rounds per note.
- **Add highlighted PDF text to OWLA:** select text in Obsidian's PDF viewer and choose **Add selection to OWLA** (right-click, or the command **Add PDF selection to OWLA**). The chip shows the file, page and first words. With the text, OWLA attaches the page as an image in the background for models that can read images, so the model can check text the PDF text layer misread. A selection across pages attaches at most two page images. Text-only models get the text with a note. A page that cannot be rendered (for example an encrypted PDF) is skipped with a notice and never blocks the message.
- **Richer note context:** every message now carries the active note's properties, full outline, outgoing links (unresolved ones flagged) and backlinks, about 2,500 characters at most. Excluded folders never appear.
- **Edit the outline through review:** the new `propose_outline` tool renames a heading, promotes or demotes it with its subsections, moves a whole section (up, down, before, after or under another heading) or inserts a heading. It reports heading links a rename would break. Every change goes through the accept/decline review and reverts exactly, CRLF included.
- **Safer property edits:** `propose_properties` can now rename properties. Untouched properties, comments, key order and values such as dates stay byte for byte. An existing checkbox, number or list keeps its type. Invalid YAML is refused.
- **Obsidian formatting guide:** a new bundled guide (`owla-obsidian-guide`) gives the model tested advice when you ask to improve how a note looks or lays out: image sizes, images side by side, captions, callouts, tables and a more professional document structure. It loads automatically for requests such as "make this look professional", "images next to each other" or "Bilder nebeneinander".

### Settings and providers

- **Tabbed settings:** the settings page is split into General, Codex, Claude, OpenCode, Hermes, Siri AI (only on macOS 27 with Apple's `fm` tool) and Automatic (macOS only). General holds the provider order, the Siri AI fallback, privacy, web search, plugin interconnectivity, screenshots, diff view, excluded folders and the model unavailability memory. Each provider tab holds that provider's connection, executable and usage limits. Usage is read only when its tab is opened.
- **Provider switches:** a **Use <provider>** switch heads every provider tab. A switched-off provider is never started, warmed up, measured or offered to Automatic selection, and is left out of the provider order; its process is stopped at once and its connection is kept for later. Turning off the primary moves Primary to the next enabled provider. At least one provider stays on. Existing providers start on, Siri AI starts off.
- **Ordered fallbacks:** the single fallback provider becomes an ordered list: Primary, Secondary, Third, Fourth, Fifth. When the providers above have reached their usage limits, OWLA serves the next messages with the first one that has usage left and returns as soon as a limit resets. An existing fallback becomes the Secondary provider (`fallbacks` in `data.json`, per platform; `fallback` stays as the first entry).
- **One Automatic switch:** the **Automatic** entry of the provider dropdown and the **Automatic model and reasoning effort** toggle are merged into that toggle on the new Automatic tab, together with the selection priority, thorough selection, privacy mode and details options. When it is on, OWLA chooses the provider, model and effort among the enabled providers, and the provider order in General is greyed out. A saved setting with either the Automatic provider or automatic model selection on turns the merged switch on.

### Siri AI (macOS 27)

- **New provider:** Siri AI uses Apple Foundation Models through the `fm` tool in macOS 27. OWLA starts a private `fm serve` on a Unix socket only you can write to, and talks to it with the Chat Completions protocol and OWLA's own vault tools. `fm` gets no file, shell, MCP or built-in tools of its own, and OWLA never uses a custom model provider from `~/.fm/config.json`. The server rests after 90 seconds without a reply.
- **Models:** chat uses `Siri AI · Private Cloud Compute` (Apple Account usage limits) where Apple allows it. Apple's `fm` serves Private Cloud Compute only to programs started from Terminal, so inside Obsidian Siri AI normally connects to the on-device model (no usage limits, small context window) and the connection status says why.
- **Global fallback:** **Siri AI as global fallback** (General) lets Siri AI answer once every other enabled provider has reached its usage limit, both with a fixed provider order and with Automatic selection. Automatic selection otherwise leaves Siri AI out.
- **Usage limits:** the Siri AI tab shows the Private Cloud Compute quota reported by `fm quota-usage`. A quota error marks Siri AI as exhausted and retries after 15 minutes.
- **Limits:** text only (attached images are not sent, with a notice), no web search, and one reasoning setting chosen by Apple.
- **Tested in a running Obsidian on macOS 27.3:** Apple refuses Private Cloud Compute to Obsidian ("not available in this context. Please use the Terminal app"); the same `fm` call from Terminal.app reports it available. A Private-Cloud-Compute-only build made in the dev cycle therefore could not connect at all; 3.8.0 keeps the on-device fallback, and Siri AI connects and answers in Obsidian with the on-device model.
- **Robust tool use:** a schema `fm` cannot express (a map with typed values, as in `propose_properties`) is sent as a free-form object instead of failing every request; a refused tool call (bad arguments, a missing heading) goes back to the model so it can correct itself instead of ending the reply; the on-device model gets the core note tools only, and its transcript stays bounded (long tool results shortened, earlier rounds collapsed). A context-size error is reported as such, not as a usage limit.
- **One-message override:** Siri AI is listed with the other providers when it is switched on and connected; Automatic selection still picks it only as the last resort.
- **One-message override picker:** the override is a search field now. Type any part of a provider, model name, model id or reasoning effort ("sonnet high", "luna") and matching choices are suggested as you type; each choice is one model with one effort, the current choice is listed first and **Automatic selection** clears the override. An override on another provider no longer fails when the provider that was active is out of usage or not connected: that provider is not contacted for the overridden message.

### Performance

- **Pictures are reused within a reply:** a repeated visual read of an unchanged canvas or drawing reuses the picture and its handwriting OCR instead of rendering again. Developer-mode recordings showed the same drawing rendered two and three times in one reply, each render holding up the calls queued behind it.
- **Repeats are refused before the work:** the third identical tool call is refused before it runs (it used to render the picture first and only then be refused). Staging a proposal resets the repeat check, because reads then show the staged preview.
- **No pointless visual checks:** after a new canvas is staged, or with Background screenshots off, the tool result no longer asks the model to check the layout with `visual=true`, which returned text only and cost the model a round.

### Excalidraw

- **Handwriting is summarised, not dumped:** `read_excalidraw` lists freehand ink as clusters with their position and size. Each covers at most about 240×120 px, so the model knows where each piece of handwriting is, instead of getting one line per stroke. On a real 289-element drawing the read went from about 16,000 to about 3,100 characters.
- **Bulk clean-up:** `propose_excalidraw` gains `delete_many {ids}` and `delete_cluster {cluster}`; `delete_cluster {cluster:"all"}` removes all freehand ink in one operation. Unknown ids or cluster names are reported instead of skipped. Limit errors name these alternatives, and drawings with more than 1,500 elements are not rendered visually.
- **No drawing data in note reads:** `read_note` and `search_vault` never return an Excalidraw drawing's compressed scene data, at any offset, heading or block. They point to `read_excalidraw` instead. Ordinary notes that only mention `excalidraw-plugin:` stay readable.

### Fixes

- Adding properties to a large note without frontmatter no longer fails at the proposal size limit: only the changed lines are staged.
- Codex with web search on works again on GPT-6.2 Sol and GPT-6.2 Astra. Every message failed with `Function 'web.run' is reserved for use by this model`: OWLA's direct-tool copy of the Codex model catalog cleared `tool_mode` but kept the models' experimental tools, and outside Code Mode Codex 0.171 sends `literature_search_query` as a `web.run` function that clashes with the model's own web tool. The copy now also clears `experimental_supported_tools` (none of them are OWLA tools). Reproduced and verified with `codex-cli 0.171.0` on Windows 11; regression test in `tests/codex.test.ts`.
- Shortening attached selections to fit a model's context window also works when a PDF selection is attached.
- A moved outline section keeps a blank line before the next heading, and the note keeps a single line break at its end.
- The system prompt no longer tells the model to stage page breaks in the note before an export. It contradicted the `export_pdf` and `propose_page_breaks` descriptions and could lead a model to propose edits to the note for an export, which fixes layout in a temporary copy. Found in the release review; regression test in `tests/pdf-export-wiring.test.ts`.

### Windows data safety and reliability

From the Windows audit of the 3.8.0 tree (`audits/3.8.0/07-windows-audit.md`, run on Windows 11 as a non-root user).

- **An export never overwrites a file:** the PDF output path is checked again when the export runs, not only when the card is confirmed. A file created there in between (another export, a sync), or a case variant of it on NTFS, is refused and left byte-identical.
- **Journals survive transient file locks:** the organization journal and the pending-edit journal replace their files with bounded retries (two 25 ms waits) when Defender, OneDrive or the indexer briefly lock them (`EBUSY`, `EPERM`, `EACCES`). One lock used to abort and roll back a whole move batch. Saved chats use the same shared helper (`src/fs-retry.ts`). Live: a 40-move batch (about 80 journal rewrites under real Defender) finished in 2.5 s with no temp files left.
- **Windows device names are refused in vault paths:** `CON`, `PRN`, `AUX`, `NUL`, `COM0`–`COM9`, `LPT0`–`LPT9`, `CONIN$` and `CONOUT$`, with any extension and in any folder, so a write to `NUL.md` or `Notes/CON.pdf` can no longer disappear into a device. Windows only.
- **Export copies left by a crash are cleaned up safely:** the temporary export copy's path and SHA-256 are recorded in OWLA's private storage before it is created and after each fix round. On the next load, OWLA deletes only recorded copies whose text is unchanged. A copy you edited, or one OWLA never recorded, is kept; nothing is deleted by file-name pattern.
- **Popout windows:** **Add PDF selection to OWLA** and OWLA's PDF context menu work in popout windows (each PDF view reads its own window's selection, and the menu is registered on every popout). Reveal-line highlighting and the reply checkbox guard no longer fail for elements of a popout window.

### Security and privacy

- **PDF export writes nothing without confirmation and never changes the note:** the export prints a temporary copy and deletes it afterwards. Excluded notes and excluded or hidden output folders are refused, and output paths containing `..`, a backslash or a colon (NTFS alternate data streams) are refused. The internal exporter is reached through a capture of `Modal.prototype.open` that is scoped to the export and restored afterwards.
- **New context stays inside your exclusions:** the note context block (properties, outline, links, backlinks) never lists notes from excluded folders, counts included. PDF selections and their page images come only from allowed PDFs, and the PDF is checked again when the page image is rendered.
- **Siri AI is confined like the other providers:** `fm` gets no file, shell, MCP or built-in tools, reaches the vault only through OWLA's tools, and never uses a custom model provider from `~/.fm/config.json`. Its socket is removed on disconnect.
- **Every new write path is reviewed:** `propose_outline`, `propose_page_breaks` and property renames go through the same read-snapshot, excluded-folder and accept/decline checks as other note edits, and decline restores the exact bytes (CRLF included).
- **Drawing data stays out of the chat:** `read_note` and `search_vault` never return an Excalidraw drawing's compressed scene data, so it cannot fill the model's context or the chat.

### Build, CI and packaging

- **Windows and macOS tests run on every pull request:** CI gains a `platform-tests` job that runs `npm test` on `windows-latest` and `macos-latest`, so the NTFS/APFS case-folding, npm-shim, `SystemRoot` and launcher tests that are skipped on Linux now run before a merge. It found a Siri AI socket-path test that failed on Windows (`siriSocketPath` now uses POSIX paths) and four tests that compared Windows 8.3 short paths incorrectly. This job does not replace the live release checks in `TESTING.md`.
- **The manual-install ZIP builds on Windows:** `scripts/package.mjs` builds the ZIP with `fflate` (already a dependency) instead of a `zip` binary, with fixed timestamps so the same tree gives the same ZIP. Checksum files contain only file names, and the private-data guard also catches Windows home-folder paths. The ZIP has 44 files (3.7.0 had 43; the new one is the `owla-obsidian-guide` skill).
- **Flaky Windows tests:** the provider-lifecycle test waits up to about 10 s for its temp folder instead of failing with `EPERM` while a detached `taskkill` finishes (3 of 25 runs failed before, 10 of 10 passed after). The ComSpec shim test now reports which step failed and the `ComSpec`/`SystemRoot` values; that flake (1 in 25 runs) is not masked.
- **Lint:** popout-safe element checks removed the remaining `instanceof` warnings. Four sentence-case warnings on existing UI strings remain (0 errors).
- **Bundle size:** `main.js` is about 1.1 MB minified (3.7.0: about 1 MB).

### Dependencies

- `npm audit` reports 0 vulnerabilities in runtime and development dependencies. The bundled runtime dependencies (`cross-spawn` 7.0.6, `diff` 9.0.0, `fflate` 0.8.3, `pdf-lib` 1.17.1) are their latest published versions.
- The `obsidian` type package is pinned to `1.14.4` instead of `latest`, so a fresh `npm install` cannot pull a newer API package whose exact `@codemirror/*` peer versions disagree with the pinned `@codemirror/view` 6.43.13. The lockfile already resolved 1.14.4, so the build is unchanged.
- No other updates were taken. The newer versions available on 2026-11-25 (`typescript-eslint` 8.74.0, `@types/node` 22.20.7, `@codemirror/view` 6.44.0) are development-only, are not part of `main.js`, and were published zero to two days before this release. `@codemirror/view` must match Obsidian's exact peer version. TypeScript 7 is a major version and was not adopted for this release.

### Verification

Test counts are snapshots of different trees and hosts, not one progression.

- **Automated suite:** Windows 11, non-root, on the tree of the Windows audit: 925 tests, 924 pass, 0 fail, 1 designed skip, with 10 consecutive green full runs. Linux (cloud container, root) on the release tree, which adds one prompt regression test: 926 tests, 915 pass, 0 fail, 11 skipped (Windows- and macOS-gated tests, and the unreadable-journal test, which root cannot exercise). 3.7.2 had 790 tests.
- **Live, macOS (Obsidian 1.15.1, test vault, 2026-11-23, before the export-copy and Private-Cloud-Compute-only changes):** PDF export through Obsidian's own exporter (2-page PDF in 2.4 s, the predicted stranded heading found on read-back and fixed by an accepted page break), the confirmation card and Cancel, a real Codex turn that called `export_pdf` and `propose_page_breaks`, PDF selection rendering, cache reuse and the encrypted-PDF notice, real-YAML property and outline edits, and the 289-element Excalidraw drawing (13 located clusters, all 274 strokes removed in one operation).
- **Live, Windows 11 (Obsidian 1.15.1, disposable vault, 2026-11-25, final export-copy code, no provider or model turn):** a 5-page CRLF note exported in 0.85 s with the note unchanged and the copy deleted; taken and case-variant output paths refused; crash leftovers cleaned up after a real reload; the 40-move journal batch; popout PDF selection and menu; CRLF reviewed edits, Decline and stale-text refusal; case-alias, excluded-folder and device-name guards; Automatic and Siri AI absent from Windows settings; reproducible ZIP.
- Full details are in `TESTING.md`, `audits/3.8.0/REVIEW-3.8.0.md` and `audits/3.8.0/07-windows-audit.md`.

### Known limits

- Not verified live: Claude Code, OpenCode and Hermes model turns with the new tools (`export_pdf`, `propose_page_breaks`, `propose_outline`, `delete_cluster`; exposure is covered by unit tests only); any provider connect, tool turn, cancellation or reconnect on Windows; the dialog fallback for PDF export in the real app; a Siri AI turn on Private Cloud Compute inside Obsidian (Apple does not offer it there).
- Where Apple refuses Private Cloud Compute to Obsidian, as it does on macOS 27.3, Siri AI uses the on-device model, whose context window is small: long notes and many tool rounds are shortened.
- Whether Obsidian's Community review accepts the scoped `Modal.prototype.open` capture used for the internal exporter is not known.
- Automatic selection and Siri AI remain macOS-only. Linux and mobile are unsupported.
- From the 3.8.0 review, left as documented: when a PDF selection is dropped to fit the context window, its page image is still attached for that turn; "Wie sieht das besser aus?" does not trigger the formatting guide; `move under` places a section as the last subsection; the outline is included even for short notes (at most about 2,500 characters per message).

### Upgrade notes

- Update through Community plugins, or replace `main.js`, `manifest.json` and `styles.css` together and keep `data.json`.
- A single fallback provider becomes the **Secondary provider** (`fallbacks` in `data.json`, per platform; `fallback` stays as the first entry).
- A setting with either the Automatic provider or automatic model selection on turns the merged **Automatic model and reasoning effort** switch on.
- Existing providers start switched on; Siri AI starts off.

## 3.7.2

### Fixes

- **Codex can edit notes again:** Codex's model catalog now marks every model as Code Mode only, which hides all tools, OWLA's included, behind Code Mode. OWLA keeps Code Mode off, so every vault tool call failed and Codex replied that note access was unavailable instead of proposing the edit. OWLA now gives its private Codex session a copy of Codex's own catalog with direct tool calls, applied with one restart when needed and renewed hourly. Code Mode and the rest of OWLA's isolation stay unchanged.

## 3.7.1

### Fixes

- **PDF page links are links again:** **Copy link to page** in the PDF viewer copies a wikilink to the page with the citation as its label, such as `[[Biology/ebooks/Kernbereiche Biologie 6.pdf#page=18|Kernbereiche Biologie 6,p.18]]`, instead of plain text. Pasted into a note it shows `Kernbereiche Biologie 6,p.18` and opens that page.

## 3.7.0

### New features

- **Tables to chat:** right-click inside a Markdown table (also a rendered table in Live Preview) and choose **Add table to OWLA Butler**, or run **Add table to chat**, to attach the whole table as raw Markdown. **Select table** selects the table under the cursor. Tables inside fenced code are ignored.
- **PDF page citations:** **Copy link to page** in the PDF viewer now copies a citation such as `Kernbereiche Biologie 6,p.15` (file name without folders or extension) instead of a full-path wikilink.
- **Handwriting in drawings:** on macOS, reading a Canvas or Excalidraw drawing as a picture also returns the handwriting recognised by macOS Vision, labelled as a text supplement to check against the picture. It needs Xcode or its command line tools; without them OCR is skipped and the picture is still returned.
- **Vision-aware Hermes routing:** Hermes models now report their real image support from the models.dev catalogue Hermes itself uses, instead of all claiming image input. Requests about an open drawing go to an image-capable model.
- **Selected text reaches the model:** the captured cursor selection is now sent with the turn (clipped to 3000 characters), not only its position.

### Search and tool efficiency

- **Vault search relevance:** terms match whole words only (`graph` no longer matches “paragraph”), scoring weighs how many terms a note covers, and a long query matched by a single body word is dropped.
- **Hermes tools always visible:** OWLA's private Hermes configuration turns off deferred tool search, so the model sees every OWLA tool and its arguments without extra lookup rounds.

### Reliability

- An unexpected pipe error from a provider process can no longer crash Obsidian; stdio errors are handled for every provider.
- Provider start-up failures show the real cause (`Last error: …`) instead of “cancelled” or a generic disconnect, for Codex, OpenCode, Claude Code and Hermes.
- Codex usage-limit errors now mark Codex as exhausted and expire at the reported reset, like the other providers.
- Resting or switching a provider waits for the previous process to exit and no longer cancels a connection in progress.
- Claude Code processes escalate from SIGTERM to SIGKILL; stream parsers are capped at 16 MiB; the Hermes stream reader is linear and bounded.
- An oversized pending-edit journal now fails closed instead of being deleted, and backup clean-up can no longer fail an edit.
- Routing history over 1 MB is pruned instead of wiped; settings from a newer schema version are kept.
- Usage reports that list only some windows no longer erase the others.
- Hermes: reconnecting no longer deletes the private Hermes database, which made Hermes refuse every new session after the first connect.
- Hermes: a failed connection no longer leaves a half-started Hermes process that made the next connection silently do nothing.
- Hermes: a provider usage limit is reported within seconds with Hermes's own explanation, instead of up to 30 minutes of "responding…" or a bare "Internal error", and automatic selection then skips Hermes until the limit window passes.
- A bare `HTTP 429` error is now recognised as a usage limit.
- Codex: a process that dies while connecting is reported with its cause, not as "cancelled"; model catalogue paging is capped at 20 pages and deduplicated.
- OpenCode: a server that crashes at start-up is reported promptly with its cause instead of after 20 s of polling; two runs started at once no longer race; aborting while a session is being created works; a stale resident server is detected and restarted.
- Hermes: model lists are deduplicated; a refused model selection fails the turn instead of silently using the default model; disconnecting clears the old model list; request timers are cleared; the shutdown wait is bounded so a process that never reports its exit cannot block later connections.
- Shared process runner: abort, stdin end-of-file and command naming fixed; stderr tails are bounded.
- Automatic mode: the route cache is keyed by conversation history and bounded (64 entries, timed expiry); context estimates include fixed overhead, replayed images and PDF size; retries keep the conversation context and image requirement; a plan that has just reset is no longer treated as unknown.
- Stream splitting handles a delimiter split across three or more chunks; the web-source list is capped at 500 entries; reading a damaged chat folder is bounded.

### Security

- Hermes: the background-process checkpoint and 25 more writable state entries are no longer shared with your Hermes home; each vault gets its own private home; planted or dangling links in the mirror are refused; instruction files (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.hermes.md`) above the session folder block connecting, as they already did for Codex.
- Child environments: more execution-hijack variables are removed (Git config and SSH command, pager, editor, `UV_PYTHON`, `VIRTUAL_ENV`, `OTEL_*`); Claude Code no longer inherits backend, model or telemetry redirectors; inherited `OPENCODE_*` behaviour variables are dropped while provider keys stay.
- OpenCode only accepts events for the current turn's session.
- Reply rendering: re-animated SVG (SMIL) attributes and control-character-obfuscated `javascript:` links are neutralised.
- Error messages redact bearer tokens, credential assignments and home-folder paths.
- The loopback MCP endpoint compares its token in constant time, caps request size and rejects malformed bodies.
- Hermes's mirror of your home is checked with `lstat`/`readlink`: planted or dangling links are replaced, never followed. A 79-entry completeness probe of the mirror is part of the tests.
- The Hermes version check runs with the cleaned environment.
- Tool arguments are capped (10,000 / 100,000 characters) so oversized arguments cannot leak tokens into logs or prompts.

### Performance

- `main.js` is minified: about 1 MB instead of 1.7 MB.
- Organization previews, vault-graph queries, heading outlines and closed-note reads are faster on large vaults.
- Canvas proposals keep Obsidian's own file format, so a small change no longer reformats the whole file.
- The Hermes stream reader was quadratic and unbounded (180× slower at 8 MiB); it is now linear and capped at 16 MiB.
- Organization previews on a 5,000-note vault: about 480 ms → 46 ms. Vault-graph queries reuse path checks (≈100 ms → ≈1 ms). Heading outlines are linear. Closed notes are read through Obsidian's cache.
- Reply sanitising is coalesced to one pass per frame and now also watches attribute changes.

### Tools and context

- Canvas and Excalidraw readers guard against damaged files and validate sizes; Bases filters have a depth limit; vault-graph results are capped below 60 KB and offsets validated; plugin colours are normalised; a damaged PDF gives an actionable error.
- OCR helper: needs Xcode or its command line tools and never opens the macOS install dialog; it is compiled once per version, shared by parallel reads, and a failed or interrupted build never leaves a broken binary.
- Hermes model image support is re-read when the models.dev catalogue file changes, so a catalogue downloaded or refreshed mid-session is used on the next connect.

### Windows hardening

- **Provider launch and teardown:** Windows environment keys are read case-insensitively; `.cmd`/`.bat` arguments with unsafe control characters fail closed. Standard npm Claude shims launch their validated JavaScript entry point directly through Node so multiline instructions arrive intact. Process-tree teardown rechecks exit state before targeting a PID, and failed launches release listeners and timers.
- **Private provider homes:** Hermes uses the Windows local-application-data home, excludes its credential vault and gateway/runtime state, removes dangling excluded entries, and replaces planted hard links. Reconnects still validate the mirror but avoid unnecessary rewrites. Codex credential links must match the intended sign-in file; instruction-file checks use canonical paths.
- **Privacy and tool boundaries:** Windows home/UNC paths and credential assignments are redacted from errors; inherited shell/PowerShell redirectors are stripped. All four providers delimit and escape untrusted tool text. These markers help separate data from instructions; they are not a guarantee against model prompt injection.
- **Windows text and reviewed edits:** CRLF block/table extraction, frontmatter and Canvas round-trips, review display, freshness comparisons and inline diff offsets are corrected. Raw drawing/Canvas/Base snapshots retain byte-exact write guards. Text attachments accept BOM-marked UTF-16 and conservatively detected Windows-1252 prose; prepared text normalizes line endings.
- **Bounded tools and reads:** vault-graph output enforces its byte budget even for expanded YAML aliases. Filesystem-confirmed case aliases share exclusion, scope and read-size checks. Tool reasons are bounded and property proposals reject non-Markdown formats.
- **Reliability:** bounded lock retries cover chat writes/deletes and binary reads; journal stat failures preserve recovery data and read-only journal replacement retries safely. OpenCode startup retries bind collisions without reviving a disconnected connection; invalid reset times cannot block a provider indefinitely, and limit detection is shared.
- **Performance and context:** parsed PDFs are reused through refcounted cache leases and invalidated on modification/stop/close; pending-review rendering is coalesced; detached reply observers are released. Routing-history pruning no longer repeatedly serializes the whole history. Context trimming uses literal, position-checked replacement and conservative estimates; Hermes reads catalogue context windows. Automatic selection remains macOS-only, and macOS Vision OCR/supporting code is preserved.
- **Release verification fixes:** a closed note with Windows (CRLF) line endings keeps them when an edit is proposed, accepted, declined or undone, so declining no longer rewrites every line. Parsed PDFs kept between reads are limited to 64 MB in total, and a cached continuation no longer reads the whole file again. Closing tags of the untrusted-content wrapper written with spaces are escaped too.

### Audits and review

- **Seven-area audit** of the 3.6.3 code: failure handling, stream and resource leaks, security and token leakage, automatic-mode efficiency, providers and usage limits, tools and context, and performance. Reports are in `audits/3.7.0-rc/` (`failure-resilience.md`, `stream-leaks.md`, `security-leaks.md`, `auto-mode-efficiency.md`, `providers-usage.md`, `tools-context.md`, `performance.md`), with the consolidated handoff in `REVIEW-rc-hardening-pass.md`.
- **Feature reviews:** tables to chat, PDF page citations, handwriting OCR and vision routing, and the documentation reorganisation each have a review note in the same folder.
- **Independent review** of all of the above found and fixed: an OpenCode isolation change that dropped `OPENCODE_API_KEY`; table delimiter rows with single hyphens or one column not being recognised; the OCR build issues above; the stale Hermes catalogue cache; the unbounded Hermes shutdown wait; and the `429` pattern that matched a literal backslash.
- **Live release check** in a test vault (details in `TESTING.md`): found and fixed the Live Preview table right-click gap and four Hermes bugs (private database deleted on every connect, half-connected process after a failed connect, 30-minute silent retry on a usage limit, bare "Internal error" message).
- **Windows round:** eight area reports (`windows-failure-process.md`, `windows-stream-leaks.md`, `windows-security-leaks.md`, `windows-auto-mode.md`, `windows-providers-usage.md`, `windows-tools-context.md`, `windows-attachments-vision.md`, `windows-performance-main.md`) plus `windows-consolidation-log.md` and `REVIEW-windows-hardening-pass.md` in `audits/3.7.0-rc/`. Consolidation O1–O6 resolved cross-area interactions and the earlier independent review's six logic findings, with regression coverage.
- **Independent follow-up (2026-11-20):** three fresh reviewers re-examined the Windows tree and reproduced fourteen further defects (recovery-journal read failures, npm-shim cwd hijack, stale Hermes credential copies, lone-CR `.env` bypass, system-directory trust, CRLF apply/rollback offsets, external-PDF cache collisions, graph pagination, UTF-8 sample boundaries, case-alias unsaved reads, observer retention, post-trim routing eligibility, history-write atomicity, PDF lease capacity). All were fixed with regressions; final gates **774 tests / 773 pass / 0 fail / 1 designed skip**, build/check/lint/release/guard checks green. A second delegated fix review was cut short by the account's daily usage limit, so the parent completed and verified the remaining fixes directly. Details in `AUDIT.md`.
- The earlier macOS release check recorded 488 passing tests; the Windows fan-out baseline separately recorded 479 tests (467 pass, 12 fixture failures). These are different snapshots, not a single test-count progression. The current independent Windows rerun and remaining release checks are recorded in `TESTING.md` and `AUDIT.md`.
- **macOS live release check (2026-11-20):** in a test vault, Claude Code and Hermes passed connect, a tool turn, Stop and reconnect; Codex and OpenCode connected and reconnected but were at their usage limits. Automatic selection, CRLF review flows, path guards and the PDF cache were exercised in the running app, and the CRLF line-ending bug above was found and fixed. Final gates **782 tests / 776 pass / 0 fail / 6 Windows-only skips**. Details in `TESTING.md`.

### Documentation

- Old version-specific reports moved from the repository root to `audits/<version>/` (1.0.0 capability checklist, 1.0.1 release candidate, 3.1.1 performance audit, 3.6.1 Windows audit, 3.6.2 security audit), with an index in `audits/README.md`. Living documents stay at the root; the package ships the two older reports from their new paths.
- New GitHub issue templates (bug report and configuration).
- README: Hermes listed as a provider throughout; provider-specific wording generalised.

### Known limits

- Not verified on Windows in a running vault (including a multi-line turn through the npm-installed Claude Code). Codex and OpenCode model turns were not run live (usage limits).
- With strong providers limited, automatic selection can pick a free model that uses many tool calls; the 40/50 tool-call guard stops it.
- The Windows round implements the previously deferred PDF cache, review render coalescing, Hermes rewrite gating, selection trimming, catalogue context-window lookup and untrusted-output delimiters. Remaining work includes a live Windows pass, prompt PDF-parse cancellation, snapshot-consistent PDF cache identity, Excalidraw export limits, organization checkpoint optimization and the other scoped items in `audits/3.7.0-rc/REVIEW-windows-hardening-pass.md` §5. No Windows Automatic-mode enablement is included.

## 3.6.3

### Hermes containment (security)

- **Hermes could run on your own Hermes daemon instead of OWLA's.** OWLA's private Hermes home linked your live gateway socket, lock and runtime files, so `hermes acp` attached to your running daemon, with your shell and file tools, MCP servers and session database. OWLA's private configuration was never read. The gateway, runtime, state and lock files are no longer linked, and links left by an earlier build are removed.
- **OWLA's tools were invisible to Hermes.** The loopback MCP endpoint treated a single JSON-RPC request as an empty batch, so `initialize` and `tools/list` got no answer. Hermes found no OWLA tools and fell back to shell searches and unreviewed writes. Single requests are answered now. OWLA's server is also registered as a native `owla` server, so the model sees the `mcp__owla__<tool>` names its instructions use.
- **Default model:** an OWLA-owned Hermes daemon needs a default model. OWLA copies only `model.default` and `model.provider` from your Hermes config, as checked scalars.
- **`.env` is filtered:** Hermes loads `<home>/.env` with override semantics, and `HERMES_TUI_GATEWAY_URL` connects straight to a remote gateway. The private home now gets a filtered copy of your `.env` with every `HERMES_*` key removed (provider keys stay), and inherited `HERMES_*` variables are removed before Hermes starts.
- **Spelling and links:** excluded Hermes entries are matched case-insensitively (`Config.yaml` is the same file as `config.yaml` on macOS and Windows). OWLA's own `config.yaml`, `.env` and `skills/` are never written through a leftover link into your Hermes home.

### Codex isolation (security)

- **Private Codex home:** Codex adds `<CODEX_HOME>/AGENTS.md` and every user skill's description to each model request (`project_doc_max_bytes` covers only project files). OWLA now runs Codex with its own `CODEX_HOME` in OWLA's storage folder. That folder holds only links to your sign-in (`auth.json` and its lock files), so your global Codex instructions, skills and config no longer reach OWLA's sessions, and Codex's state databases stay out of `~/.codex`. A link is used rather than a copy, so token refreshes stay shared with your own Codex. Where no link can be made, OWLA asks you to sign in once. Skill instructions are also turned off (`skills.include_instructions=false`).

### Vault confinement (security)

- **Capital sharp s:** `ẞ` (U+1E9E) folded to `ß` rather than `ss`, so `STRAẞE/…` could reach a folder excluded as `Straße` on APFS. Paths are now lower-cased first, and `ẞ`, `ß` and `ss` match each other.

### Other changes

- **Model unavailability memory:** models your plan refused, models outside your workspace's privacy regions, and models that reject reasoning settings are remembered across restarts. A model that only rejects reasoning settings is retried without them. **Settings → Reset OWLA model unavailability memory** clears the list. Rate and usage limits still expire on their own.
- **Child environments:** unrelated service credentials (GitHub, AWS, npm and similar) are now removed on every host, not only on Windows. More interpreter injection variables are removed too (`PYTHONHOME`, `PYTHONSTARTUP`, `PERL5OPT`, `RUBYOPT`, `RUBYLIB`, `BASH_ENV`, `ENV`, `ZDOTDIR`), and on Windows this matching ignores case.
- **Excalidraw skill:** a shorter Canvas → Excalidraw route that uses only OWLA's tools.

## 3.6.2

### Community source review

- **Hermes bridge source checks:** removed the file-wide lint suppression in `src/hermes.ts`. JSON-RPC messages, model catalogues and streamed updates are now checked at their boundaries with the same typed helpers the other providers use, so the source scanner's directive, `any` union and unnecessary-assertion findings no longer apply. No change to chat, tools, models or the review flow.


### Windows compatibility

- **Hermes executable discovery:** on Windows the inherited PATH is often stored as `Path` rather than `PATH`. Copying the environment into a plain object kept that casing, so Hermes could not see the system PATH and appeared not to be installed; the PATH is now read case-insensitively.
- **Hermes private home:** mirroring your Hermes sign-in and state used symbolic links, which Windows normally refuses without Developer Mode or an elevated process. It now falls back to a bounded copy, so Hermes keeps its existing sign-in.
- **Excluded folders:** a folder entered with Windows backslashes (`Private\Sub`) now excludes the same notes as `Private/Sub`. Previously such an entry silently excluded nothing.

### Windows security and privacy

- **Command launchers:** a Windows `.cmd`/`.bat` assistant launcher is now always interpreted by the system's own Command Prompt, even when `ComSpec` is unset. A redirected `SystemRoot`/`windir` can no longer choose that interpreter or the tool used to stop a process tree.
- **Hermes PATH separator:** the child process PATH now uses the Windows `;` separator instead of `:`, so Hermes can find its installed helpers and binaries.
- **Credentials:** provider processes on Windows no longer inherit unrelated tokens and keys (GitHub, AWS, npm and similar) from your environment. The OpenAI/Anthropic keys were already removed, and OpenCode still keeps the provider keys it reads by design.

## 3.6.0

### Hermes Agent

- **New provider: Hermes Agent.** OWLA now runs Hermes Agent like its other assistants, with the same vault tools, skills, review flow and manual first-time connection. Choose **Connect Hermes** once per vault. Hermes uses the providers you connected in Hermes (OpenRouter, Anthropic, Nous, OpenAI Codex, Ollama, custom endpoints and more), so the same underlying model can be available through both OpenCode and Hermes.
- **Auto mode:** Hermes models are weighed like OpenCode's. When a model is available through both OpenCode and Hermes, a failed attempt or an exhausted source moves to the same model on the other source before trying a different model.
- **Settings:** a Hermes Agent connection section, executable picker and usage panel, plus the provider dropdown entry. Hermes does not report its connected providers' limits over its control interface, so OWLA cannot show percentages; a reported limit keeps Hermes out of automatic selection until it is tried again.
- **Isolation:** Hermes runs with a private configuration folder and only OWLA's tools. Global configuration, skills, plugins, shell hooks, memory and persona are not read; session history and state databases are not shared with your own Hermes install. Sign-ins and connected providers keep working.
- **Web search:** when **Allow web search** is on, Hermes gets its `web` toolset; with it off, no web tools are available. Tool activity is recognised for both search and extraction.
- **Review fixes:** instructions now reach the agent in the prompt, tool specs are registered before Hermes asks for them, aborting sends `session/cancel`, MCP image results keep their real MIME type, refused Hermes requests get a protocol answer, and pending calls are rejected on disconnect.

### Excalidraw

- OWLA now reads and changes Excalidraw drawings in every form the plugin opens: `.excalidraw.md`, `.excalidraw` JSON and plain `.md` notes with `excalidraw-plugin` frontmatter. New drawings use the matching format.
- A drawing opened as a plain `.md` note is recognised as the active file by its Excalidraw view type or frontmatter, so automatic selection offers an image-capable model and the file is not named twice. Drawing notes are no longer offered to the ordinary note editor, which could damage their data.

## 3.5.1

### Selection visibility

- An added text selection now stays in the composer as a chip and is listed on the sent message as a card with the excerpt it carries, so it is visible that the selection went with the prompt instead of silently disappearing.
- A selection added while a reply is still running is marked **next message** and waits for the message after that, and the chips are re-rendered when a turn ends so the marker does not go stale.

### Automatic mode: OpenCode models from all connected providers

- **OpenCode data home:** OWLA's isolated OpenCode server now reads the data store the user's OpenCode desktop app signs into. It prefers an explicit `XDG_DATA_HOME`, otherwise falls back to `~/.local/share/opencode-v2-home` (the v2 desktop service's data home) when its `opencode/opencode.db` exists, else OpenCode's default. Previously OWLA inherited Obsidian's environment, which rarely sets `XDG_DATA_HOME`, so it read the CLI default store and only saw the OpenCode/Zen+Go models (47), missing the user's other connected providers (google, groq, nvidia, openrouter).
- **Automatic selection shortlist:** the OpenCode model pool now draws from every connected OpenCode source (opencode, openrouter, opencode-go, google, nvidia, groq), so one source — openrouter's hundreds of models — can no longer swamp the six-slot shortlist. Sources take turns, each in its own free-then-capable order, and slots a small source cannot fill go to the others, so the shortlist stays full.
- **Canvas / Excalidraw / Bases awareness (3.5.0 features):** automatic routing now treats editing a canvas, Excalidraw drawing or Bases base as structural edit work (`read_canvas`/`read_excalidraw`/`read_base` to read, `propose_canvas`/`propose_excalidraw`/`propose_base` to change), and the one-message override offers only image-capable models when a canvas or drawing is the active file.

## 3.5.0

### Canvas, Bases and Excalidraw (under Plugin Interconnectivity)

- **Canvas:** `read_canvas` lists cards, groups and edges, and with `visual=true` returns a picture of the canvas as Obsidian draws it, taken in the background (also when the window is covered) and noted in Sources & activity. `propose_canvas` stages structural operations, validated against JSON Canvas 1.0, for review; new canvases can be created.
- **Bases:** `read_base` and `propose_base` run every base through Obsidian's own Bases engine. Formula and view errors are reported, a proposal with errors is refused, and the rows the view will list are shown.
- **Excalidraw:** `read_excalidraw` summarises shapes, text, arrows (with what they connect), frames and images, and with `visual=true` returns Excalidraw's own rendering. `propose_excalidraw` stages operations, building new elements with Excalidraw's scripting API, for review; new drawings can be created. Diffs show elements instead of drawing data, and text edits to a drawing are refused.
- New **Background screenshots** setting (on by default) controls canvas pictures. The **Plugin Interconnectivity** description now covers these features.
- The review pipeline accepts `.canvas`, `.base` and `.excalidraw.md` files with format-specific validation, and the open canvas, base or drawing is named in the message context. Automatic selection requires an image-capable model when a canvas or drawing is involved.
- New bundled guides: `owla-canvas`, `owla-bases`, `owla-excalidraw`.

### Community review fixes

- Lint findings from the Obsidian Community review: described lint directives, bound method references, unnecessary type assertions removed, and safe text conversion of Claude Code message blocks.
- Excalidraw edits are safe while a drawing is open in Excalidraw: changed elements are written with a version that wins Excalidraw's merge with its own copy, and Decline or Undo writes a version-aware revert (original elements re-stamped, added elements marked deleted), so an open editor arrives at the original drawing instead of keeping the declined change.

## 3.4.0

Security and vault-confinement fixes ported onto the working 3.2.0/3.3.2 code in small steps, without the 3.3.0/3.3.1 UI changes. No web-search consent bar and no second toolbar indicator; the **Allow web search** setting stays the only switch.

### Vault confinement

- Excluded folders match the way APFS folds names, so `ſecret` or `ςοφία` cannot reach `Secret` or `Σοφία`. Paths are resolved with the OS's own realpath (`realpathSync.native`).
- Paths with NUL, `:`, control characters or a `~` segment are refused. Trailing dots and spaces are refused on Windows only; `Dr.` stays valid on macOS and Linux.
- A hardlinked file (and a symlink to one) is refused for reading, editing and organizing. Folders are not affected.
- Vault path answers are no longer cached across turns, so a symlink swapped outside Obsidian is seen at once. The note picker and vault search keep a cache for one pass only.
- Organization moves refuse a destination folder that is a case or Unicode alias of an existing folder.
- A pending edit record is checked against the excluded folders when it loads. If it cannot be loaded, **Clear pending edit record** restores provisional edits to allowed notes and keeps any record it could not restore.

### Provider isolation

- Codex starts with `notify=[]`, a read-only sandbox, no approvals, no project docs and every non-OWLA capability feature turned off. A feature turned on in your own Codex config is turned off for OWLA's session with one restart; a feature pinned by managed settings stops the connection and is named. Hooks must be off and Codex's runtime hook list must be empty. Stock Codex 0.169.0 with `hooks.json` or hook trust records connects normally. A personal `~/AGENTS.md` is never a reason to refuse.
- Codex turns stop on any activity outside an allowlist: messages, reasoning, plans, OWLA's offered tools and, when allowed, web search.
- Claude Code's MCP bridge and OWLA's own tool dispatcher run only the tools offered for the current turn.
- Module-path, preload and dynamic-library variables (Node, Bun, Python, Perl, `DYLD_*`, `LD_*`) are removed from every provider's environment.
- Pilafdob plugin APIs are accepted only from plugins Obsidian has enabled, and only when the API names that same plugin.

### Rendered replies

- Replies are sanitized after Obsidian renders them: scripts, frames, media, forms, remote images, event handlers, URL attributes, CSS that can fetch (`url()`, `image-set()`, `@import`, CSS escapes) and non-web link schemes are removed. Task checkboxes are read-only. Icons, Mermaid diagrams and MathJax are kept, and Markdown code is never rewritten.

### Long notes and runaway replies

- Fixed: after a proposal was staged, every `read_note` returned the same first 4,000 characters of the preview and ignored the heading or block asked for. A model editing a long note re-read that opening until it gave up (observed live: 50+ reads in 14 minutes on a 61,000-character note).
- `read_note` returns long notes and sections in 12,000-character parts with an exact `offset` continuation, and the first part lists every heading with its size (previously only the first 30). Heading and block reads also work on unsaved editor text and staged previews, and nested headings (`Parent#Child`) resolve.
- A long active note sent with a message says how to continue reading and includes its heading outline.
- Each reply has a tool budget. The same call returning the same result a third time is refused; after 40 calls the model is told to answer; at 50 the reply stops with a note in Sources & activity. An automatic retry on another model starts a fresh budget.
- Automatic selection recognises German edit requests ("füge … zur Liste hinzu", "ergänze die Tabelle"), which were routed like questions. Edits of a note over 20,000 characters are kept off free and tool-unproven models outside Cost mode.

### Split diff view

- The per-hunk and per-line accept/decline buttons from 3.2.0 are removed. The split view shows the pending diff; **Accept** and **Decline** in chat decide the whole batch. In live testing, partial line decisions could drop an accepted line from the note.
- When the diff opens, it and the note scroll so the first change is at the top. Clicking a diff line scrolls the note to that line and briefly highlights it. Scrolling never moves the cursor or selection, and re-renders of the same proposal keep your scroll position.

### Other

- Temporary attachment copies are readable by the user only.
- CI and release workflows pin GitHub Actions to commit SHAs and run the restored vault guard self-test.

## 3.3.2

- Restoration release: the exact 3.2.0 code after the broken, withdrawn 3.3.0 and 3.3.1 updates. Only the version metadata changes, so installs stuck on 3.3.0 or 3.3.1 receive it as an update and return to normal.

## 3.2.0

- Split diff view now supports accepting or declining individual changed hunks, and individual lines within a hunk, with floating check and X icons; partial accepts merge into the accepted note text.

### Fixed

- Calibrated routing no longer reads an undefined attachments list as a crash.
- The per-provider Foundation Models path now records its task kind for later escalation.
- Automatic selection keeps context-window filtering on its fallback path.
- The retry path no longer mixes curated and uncurated model pools or skips the token filter.
- Session model availability now recognises Codex and Claude refusal messages, not only OpenCode-shaped ones.
- Disconnecting a provider clears session availability state and moves active selection away from it.

## 3.1.9

- Scope OpenCode Go paid-model scarcity to Go's own meters in automatic selection, so a low console budget no longer makes Go paid models ineligible or skews their plan-cost weighting. Console budgets remain visible in the usage panel.
- Keep OpenCode console models visible in the one-message override selector.

## 3.1.8

- OpenCode and Claude now require an explicit Connect action, matching Codex. Fresh installs and upgrades without saved consent stay disconnected.
- Background usage refresh, automatic selection and fallback respect connection consent.
- Disconnect targets the correct provider in Automatic settings and persists across restarts.

## 3.1.7

- Settle clear-cut requests with fast local rules and use Apple’s on-device model only for nuanced ones, in Automatic provider mode and in automatic model selection for a single provider.
- Add an automatic selection priority (Cost, Balanced or Intelligence), thorough selection, a privacy mode that keeps note excerpts, outlines, chat topics and filenames out of the on-device classifier, and optional routing details under each reply.
- Load Apple’s on-device model while you type, so selection on Send runs warm (about 1.5 s instead of 4.5 s after a short idle).
- Correct the task kinds and tool needs Apple’s model misjudges, recognise chart and diagram questions, talk scripts and capitalised requests, and keep note edits off models whose tool use through OWLA is unproven unless Cost mode is on or paid plans are nearly used up.
- Run medium-effort work on free models at the higher supported effort, and skip models whose context window is too small for the request.
- Escalate an empty, uncertain or very short reply to multi-step work once to a stronger model, but keep short answers to simple questions.
- Learn from turn outcomes and latency per vault, remember models refused for region or plan reasons for the session, and add commands to clear the history and reload a calibration file from OWLA’s private storage.
- Add a Check automatic selection button in settings, and count tokens with Apple’s tokenizer.

## 3.1.6

- Treat OpenCode’s separate billing sources independently: an empty console balance blocks only its paid models, a depleted Go plan blocks only Go’s paid models, and a model missing from another signed-in provider’s plan is blocked on its own. Free and limited-time free models stay available.
- Remember refusals per pool, model or account until OWLA reloads; limits and balances become usable again after their reported reset, or after 30 minutes.
- Report OpenCode Go meter usage and block Go’s paid models when a meter is full.
- Retry automatic selection up to four more times when a model fails before answering or using a tool, naming the failed model and reason under the reply.
- Leave a connected but exhausted provider out of the one-message override, naming it and its reset time instead of hiding it.

## 3.1.5

- Let the one-message model override show every model from every connected provider, including previous generations and all OpenCode models, instead of the curated automatic-selection shortlist.
- Make automatic selection prefer continuing with the model that served the previous turn when the new request fits it.
- Weigh the real size of a request — attached notes, folders, PDFs, images, selected text, active note and recent chat — when choosing a model and reasoning effort.
- Detect OpenCode models hosted outside the workspace’s allowed privacy regions, explain the restriction once, and skip them in automatic selection while still allowing an explicit choice.
- Retry automatic selection with another model or provider when the chosen one is out of usage or unavailable in the workspace’s privacy regions.
- Reserve the highest reasoning effort for genuinely deep work and clarify the effort anchors.

## 3.1.4

- Merge the Windows-side performance and reliability changes into main: cache vault file access checks and invalidate them on vault create/modify/delete/rename, deduplicate Codex web sources, and make Codex inherited-instruction discovery case-insensitive on Windows.
- Improve Claude Code bridge robustness: case-insensitive PATH handling in the child environment and trimmed JSON line parsing.
- Deduplicate note link targets and use consistent case folding in vault search.
- Cache organization symlink checks and keep the PDF skill's export guidance in the reference pack.
- Remove the stale HANDOFF.md.

## 3.1.3

- Let a one-message model override switch providers mid-reply: the override picker now lists models from every connected provider, including OpenCode models offered by more than one provider, and choosing another provider reconnects for that turn.
- Keep excluded-folder checks, vault search and note reading responsive in large vaults: cache normalized excluded roots, search notes in parallel with cached reads, and reuse cached note text.
- Avoid rewriting unchanged OpenCode workspaces by skipping regeneration when tool and skill definitions match.
- Collect Claude Code web-search sources from structured tool results as well as text matches.
- Prevent Codex disconnect races while requests are still pending, and deduplicate source lists.
- Remove additional non-OWLA tools from OpenCode sessions (todo writes, scheduling, artifacts, image generation).
- Sync the split diff view only when split diff is enabled.

## 3.1.2

- Teach automatic mode about newly added models without code changes: an unknown OpenCode model family is now rated by its own catalogue entry (capable naming such as Pro/Max/Thinking, a large context window, accepted images) instead of counting as unproven, and the shortlist offered to Automatic selection ranks new capable free families ahead of light variants so the limit no longer crowds them out. Adding a curated family remains one line in the family list.
- Recognise OpenCode Go and other providers connected in the OpenCode terminal app: OpenAI and Anthropic models ride along with OpenCode's own, rated by their own family; the same model offered by more than one provider is offered once (cheaper first, then OpenCode Go); paid models keep half of Automatic selection's OpenCode slots so a hard task is not forced onto a free model; and a free-tier limit no longer writes off OpenCode when paid models still work. One-message model overrides now work for OpenCode models, including same-named ones across providers.
- Stop OpenCode from loading configuration and plugins from folders above OWLA's session folder, such as `~/.opencode/plugins`; OWLA's OpenCode settings now live in its private configuration folder.
- Allow each OWLA tool in OpenCode by its exact name, and refuse tool calls OWLA did not offer in the current turn.
- Keep module preload, library injection and TLS-disabling variables away from every assistant, and API keys and endpoint overrides away from Codex and Claude Code.
- Check Codex's isolation before every reply, and refuse to connect when project instructions sit above OWLA's storage folder.
- Match excluded folders regardless of letter case and Unicode form, as macOS and Windows do.
- Fail an OpenCode reply instead of waiting forever when its event stream does not open or closes early.
- Read long assistant messages without blocking Obsidian (a 16 MiB message took up to 1.4 s), and keep the note picker responsive in large vaults.
- On Windows, run command shims only through the system Command Prompt: every assistant's environment pins `ComSpec` to the Windows `cmd.exe`, and a shim is refused when the `ComSpec` variable names another program.
- On Windows, shut down an assistant's process tree more safely: a process that already exited is never targeted again (Windows reuses process IDs quickly), and the system `taskkill` is resolved explicitly before it is used.
- Find assistants on Windows in the standard per-user install folders — npm, pnpm, Scoop, Volta, Bun and Claude Code's native installer — and keep the Windows launch rules covered by automated tests on every platform.

## 3.1.1

- Keep the assistant settings separately for each operating system. With a vault synced between a Mac and a Windows PC, choosing a provider, Automatic mode, models, the fallback or executable paths on one computer no longer changes the other. Each computer starts from the settings saved before this release, and other computers' settings are kept when one saves. Vault settings such as excluded folders stay shared.
- Document where OWLA stores its working folders, that it recreates them while in use, and how to clear a storage folder kept from an earlier build.

## 3.1.0

- Add Windows desktop support for `.exe` and `.cmd` assistant launchers, per-user storage, vault path containment and process-tree cleanup.
- Keep Apple Foundation Models automatic provider and model selection available only on macOS; Windows settings omit both options.
- Resize larger supported images in Obsidian on Windows, and make the Windows synthetic CLI and OpenCode bridge checks part of the automated suite.

## 3.0.2

- Light the sidebar dot green only while the provider's process is running in the background, for Codex, OpenCode and Claude Code alike, instead of whenever the provider is connected. With the Automatic provider, the dot is green while any provider runs.

## 3.0.1

- Stop the Automatic provider from choosing frontier models and maximum effort for easy work. The on-device classification is now calibrated: each kind of work has a difficulty ceiling (only reasoning, research and coding can be rated most difficult), effort is capped by that difficulty, and maximum effort needs rigorous reasoning or research. Long writing from supplied material counts as moderate work.
- Weigh remaining plan usage more strongly in Automatic selection.
- Treat requests that read attachments or edit notes as needing vault tools.
- Retry Automatic selection once after an on-device timeout or unreadable reply, and map more task descriptions to a kind of work.

## 3.0.0

- Add OpenCode as a second provider, and Claude Code as a third. The first setting chooses the assistant, and the other providers' settings stay hidden until one is selected.
- Connect to OpenCode without extra setup: OWLA detects the installed OpenCode, starts a private server with its own password and reads the models and providers connected there.
- Give every provider the same experience. The same vault, PDF, attachment, edit and review flow, the same bundled Obsidian skills, and the same automatic model and reasoning effort selection now work on any of them.
- Add an **Automatic** provider on supported Macs: Apple’s on-device model classifies each request, and OWLA picks the provider, model and reasoning effort from the connected providers’ strengths, cost and remaining usage. Exhausted providers are skipped, and the choice and its reason are shown under the reply.
- Show provider usage limits and budgets in one usage panel.
- Add a fallback provider setting: when the selected provider reports that its usage limit is reached, OWLA serves the next messages with the fallback and returns as soon as the limit resets. With **None**, the chat explains that the provider is depleted and offers the switch instead.
- Explain in the chat when every connected provider is exhausted, and list each provider with its reset time.
- Replace OpenCode's shell, file editing, search and subagent tools with OWLA's own for the session, deny everything else through the session rules, and remove inherited MCP servers.
- Start OpenCode with a private configuration folder, so global OpenCode plugins, permissions and Claude Code skills are not loaded into OWLA's session. Sign-ins and connected providers keep working.
- Run Claude Code headless in safe mode with only OWLA's tools allowed.
- Let the assistant read Obsidian's link graph without opening notes: a note's backlinks, outgoing and broken links, tags and properties; notes by tag (including nested tags) or property value; and vault-wide reports of broken links, orphan notes and tag counts. Excluded folders stay hidden.
- Propose frontmatter property changes for review without rewriting the note body. Names match case-insensitively and other properties are kept.
- Warn the assistant when a proposed edit or new note adds a link, heading link or block link that Obsidian could not resolve, so it can fix the link before you review.
- Read a block by its ID for exact `[[note#^id]]` citations.
- Add **Verify connection** to the Codex settings, as for OpenCode and Claude Code.
- Separate each provider's settings with a line when the Automatic provider shows all of them.

## 2.0.0

- Improve automatic Codex model and reasoning effort selection with model-specific guidance and a compact inventory of attachments.
- Show how to accept the Apple Foundation Models terms with `fm license` and remove the experimental label from automatic selection.
- Add opt-in Plugin Interconnectivity to search Nicons icons and stage Pinup and Folder2Graph changes for review.

## 1.6.1

- Use Obsidian’s file manager for reviewed deletions and require a recoverable trash setting.
- Fix the PDF page action’s unnecessary `await` and the reported CSS compatibility and duplicate-declaration warnings.

## 1.6.0

- Optionally use Apple’s on-device model to choose a compatible Codex model and reasoning effort for each request. Show the chosen model and effort or the fallback in the sidebar.
- Require an explicit first connection in each vault, remember it across reloads, and show only Disconnect when connected.
- Show clickable change cards for reviewed notes, moves, deletions, and PDF annotations.
- Follow Obsidian’s new-note location for bare filenames and preview files or folders before moving them to Trash.
- Add native Markdown formatting and Mermaid guidance, including Obsidian’s colored highlights.

## 1.5.1

- Show PDFs and folders as single attachments. Read PDF pages, folder notes and converted document text on demand.
- Search PDF text by phrase and render scanned pages when requested.
- Bound image payloads and apply the Codex protocol size limit to individual messages.

## 1.5.0

- Review file and folder moves, renames and bulk organization before applying them with Obsidian’s internal link updates.
- Prewarm Codex while typing and show when OWLA’s Codex process is ready or resting.
- Show OWLA in the sidebar, collapse activity during replies, and place Copy Markdown beside Sources & activity.
- Confirm before starting a new chat, with an option to save recent messages.

## 1.4.0

- Attach whole PDFs without a page picker. Codex can fetch later page ranges automatically.
- Attach a folder or a selection of files from the File Explorer. Drag multiple vault or Finder files into chat.
- Draft new Markdown notes from chat and create them on acceptance.

## 1.3.0

- Accept arbitrary file drops and convert larger images and Office/iWork documents locally, with explicit preview or unsupported status.
- Read whole PDFs, resolve page wikilinks and add pages from the PDF viewer context menu.
- Review grouped PDF comments before accepting a separate annotated copy. Protect originals and reject stale sources.
- Choose editor highlights, no automatic diff or a normal split diff pane to the right of the note. Use muted colors without emoji markers.

## 1.2.2

- Prevent suggested edits from repeating the filename as a top Markdown heading when Obsidian shows the inline title.
- Preserve the top title during body edits if the inline title setting cannot be read.

## 1.2.1

- Apply each note’s suggested changes provisionally when the reply finishes.
- Accept or decline changes in chat and open the exact Markdown diff on demand.
- Lock the composer until all pending edits have a decision.
- Restore pending decisions on restart and protect newer note text when declining or undoing changes.

## 1.2.0

- Tighten Markdown spacing around headings, lists and quotes while keeping code indentation and wide blocks scrollable.
- Open vault links from replies in Obsidian and retain the source note path for relative links in new saved chats.
- Use Obsidian's sidebar background and divider colors, remove the current-note strip, and group completed activity with sources.
- Place copy icons inline and remove hover labels from the chat area and composer.

## 1.0.1

- Clear sent text and attachments immediately while Codex responds. Restore failed or stopped drafts without overwriting new work.
- Add Copy to sent messages, including saved chats, and make message text selectable.
- Render PDF page images even when Obsidian is in the background.
- Validate Codex responses, model settings, saved chats and PDF data. Run the source checks identified by Obsidian’s review in local lint and CI.
- Discover and launch Codex directly without a shell lookup. Keep the optional ZIP and checksums separate from the three Community release assets.

## 1.0.0 — 2026-11-04

First public release for Community submission. Replaces the earlier local-model development builds with Codex using an existing ChatGPT login.

- Native sidebar chat with current unsaved note context, selection capture, note attachments and source details.
- Image paste/upload/drop and selected-page PDF text or image attachments.
- Automatic vault tools and optional web search, without manual chat modes.
- Provider model/reasoning selection and actual Codex account usage windows in settings.
- Reviewed edit proposals, pre-edit recovery snapshots, freshness/YAML checks and guarded Undo.
- Saved chats with per-vault storage and bounded conversation replay.
- Backend shutdown after each reply with automatic continuation on the next message.
- Bundled Obsidian Markdown/Bases/Canvas skills and PDF/MathJax/image guidance.
- Phosphor bird, OWLA responder labels, accessible connection dot and responsive narrow-pane controls.
- Community installation support with skills and licence notices embedded in the three required files; searchable settings and explicit privacy/cost disclosures.

Requires macOS desktop Obsidian 1.14.5+, separately installed Codex CLI 0.162.1+, an eligible ChatGPT login and network access. No local model/runtime downloader, API-key authentication or automatic Codex installer is included. Existing development-build exclusions, storage and saved work are retained on migration.

## 0.2.0 — internal development

Transitioned the assistant from local inference to the Codex app-server protocol. Not released to the Community directory.

## 0.1.0 — internal development

Initial sidebar, context, attachments and reviewed editing. Included experimental local inference that is no longer part of this plugin. Not released to the Community directory.

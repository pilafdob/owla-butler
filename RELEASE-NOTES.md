<!-- Release log: one "# OWLA Butler <version>" section per release, newest first. Each GitHub release shows only its own section (scripts/release-notes.mjs), followed by a link to CHANGELOG.md. Add the new version's section at the top. -->

# OWLA Butler 5.0.0

The complete, measured record of this release is in the 5.0.0 entry of CHANGELOG.md.

**Warning for Hermes Agent users:** Hermes is now a legacy provider. After 5.0, OWLA's connection to it gets no more updates, not even security fixes. It keeps working for now, but security holes found later will stay open. Consider switching to another provider, then disconnect Hermes in its tab so that OWLA deletes its copy of your Hermes keys.

- **A new sidebar:** an empty chat shows the OWLA bird, your three most recent chats and **All chats**. **+** starts a new chat, opens chat history and attaches files, notes, folders and selections. The sidebar keeps OWLA at least 320 px wide so the chat never gets cramped.
- **Chat history:** chats save themselves, including links to the notes and images you attached and a read-only copy of every edit card, so you can reopen a chat and continue it. OWLA keeps up to 500 chats. Attachments are links to the originals, not copies. The history panel lets you search, rename and delete chats, and Smart Assist gives new chats a short title. **Delete chats after** (off by default) removes chats whose last message is older than the days you choose.
- **Mentions:** type `@` to attach a note or folder without leaving your draft. Names with spaces work.
- **Message actions:** hover over a message to copy it, edit and resend a prompt, or retry a reply. The composer grows as you type and shows a live timer and Stop.
- **Live edit previews:** while a reply is running, proposed note edits appear in the editor as a preview. When the reply is done, OWLA applies each edit provisionally and you accept it or decline it to put the old text back. New notes, images, moves, deletions and edits that add web content or plugin code wait for **Accept**. Each edit gets one review card with word-level differences, **Accept all** and **Decline all**, and an Undo button after you accept.
- **Smart Assist:** TL;DR above long replies, one-line edit summaries, chat titles and tag suggestions. On supported Macs, Smart Assist uses Apple Intelligence's free on-device model. Choose a Smart Assist model in **Settings → Smart Assist Features** to use it instead, or on devices without the on-device model. Smart Assist never falls back to a paid provider on its own.
- **Ask for a change:** choose **Change…** on a waiting Markdown edit and say what should be different. OWLA replaces it with a new version; if none comes, the earlier edit returns.
- **OWLA Quick Actions:** right-click in a note for actions that open in a small floating window with the result and, for changes, the usual review card with Accept, Decline and Undo. The menu is grouped into **Summarize** (this section, whole note, TL;DR line, Quiz me), **Edit selection** (rewrite clearly, fix spelling and grammar, more formal or casual, translate, bullet list, list to table) and **Organize** (title, heading, tags, links to existing notes, frontmatter description, to-dos, dates and deadlines), plus **Explain or define selection**. **Translate** only translates between English and German: German text becomes English, anything else becomes German.
- **Risky edit warning:** a review card flags an edit that empties a note, rewrites it, or removes much of it, its headings, links or properties. It uses fixed rules, not a model.
- **Hidden text on edit cards:** a card says when an edit adds text the note would not show, such as a comment or invisible characters. **Accept all** leaves those edits, and edits and new notes that add web content or plugin code, for you to accept one by one.
- **Image search:** turn it on in General settings to let the assistant find openly licensed images on Openverse and Wikimedia Commons. OWLA downloads the image itself and stages it in your note with attribution, after your review. Image search is off by default, and its settings explain what those services receive.
- **Motion:** replies appear word by word, even from providers that send text in large blocks, and cards and suggestions rise into place. **General → Reduce motion** turns this off for OWLA only.
- **German notes:** short German edit requests are handled as edits, and vault search finds parts of compound words (Diagramm finds Flussdiagramme).
- **Welcome dialog:** a short guide explains how OWLA works, usage limits, privacy and Smart Assist. It opens on first install and after major or minor updates.
- **Open file card:** the composer shows which open note goes with your message. Choose **×** to leave it out of this chat's messages.
- **Queue a message:** press Enter while a reply is running and OWLA sends your message when the reply is done. You can edit or remove it until then.
- **Highlights in editor** is the default diff view for new installs. Existing settings are kept.
- **Faster replies:** Automatic mode starts only the provider it picks instead of every provider on every message, so a follow-up's model is chosen in well under a second. Codex, Gemini, Hermes and OpenCode stay running for 90 seconds after a reply, so the next message needs no startup, and usage counts are read after the reply instead of before it ends. On supported Macs the on-device model gets an 8,192-token context. With Claude Code, Codex and Gemini, a follow-up within five minutes continues the same session, so the assistant still has the notes it just read. OWLA also tells it when one of those notes has changed.
- **Vault upkeep** is off by default. Turn it on to find broken links, orphan notes, duplicate titles and more. **Check now** runs locally. **Run /upkeep** shares the report with your selected assistant and starts a guided review. Choose an answer, type your own or skip a set of questions. You can revise answers before sending and review proposed edits separately. Siri does not support this command.
- **Highlighting** now asks the assistant to mark key words where they already appear, even in a table.
- **Chat fixes** keep your next draft separate, restore attachments when you stop a Retry or edit, check replayed text against the model’s context limit and let you stop at once while a provider connects or prepares its reply.
- **Undo after a restart:** accepted edits keep their **Undo** button when you reopen the chat later, and `/undo` offers the newest one. OWLA asks first if the note changed since.
- **Updating from 4.0.0:** edits you accepted in 4.0.0 can't be undone after the update. If an edit was still waiting, use `/undo` after you accept it, because its Undo button doesn't appear in the chat.
- **Undo for moves:** accepted note and folder moves have an **Undo move** button, and `/undo` covers them.
- **Chat titles** from Smart Assist are kept only when they match what the chat is about; otherwise the chat keeps its first message as its title.
- **Linux:** OWLA now supports desktop Obsidian on Linux. Siri AI and the features that use Apple's on-device model still need a Mac.
- **Keyboard and screen readers:** the focus stays in the chat while you review edits, a finished reply is read once instead of word by word, and diffs mark changes with more than colour.
- **Security:** showing a reply no longer contacts any website. Before, HTML or a diagram image in a reply could load from the web, and on Obsidian 1.16 a web page could stay open in the chat. The assistant can also no longer open just any web address: Codex opens pages known to OpenAI's search index, Gemini pages whose address you wrote, and the other providers only search.
- **Fixes:** OpenCode connects reliably right after it starts, and Hermes keeps its note tools after a reconnect. Automatic mode retries on another model when a provider fails after it has started answering. "Reply started after N s" counts from the moment you send. Starting Hermes from OWLA no longer rewrites your own `hermes` launchers.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually.

# OWLA Butler 4.0.0

- **Gemini through Antigravity:** OWLA can now use Google's Antigravity CLI (`agy`). Install it, run `agy login` once, then choose **Connect Gemini** in the new **Gemini** tab. OWLA runs Antigravity in its Default mode and offers your vault through OWLA's own tools. It declines every file edit, terminal command and outside read that Antigravity asks for, so every change still goes through your review. The Gemini tab shows your Antigravity quota, and each Gemini model offers its thinking levels (Low, Medium, High, Extra) as the reasoning effort.
- **Your notes and Google:** unless you turn it off in Antigravity, Google may use your Antigravity conversations, including the note content you send, to improve its products. Antigravity saves every conversation on your computer. OWLA deletes its own Gemini conversations and their transcripts when Gemini rests, and never touches your other conversations. A short title or summary can remain in Antigravity's summary index.
- **Web search and Gemini:** Antigravity runs its web search without asking, so OWLA's web search switch cannot block it. With the switch off, OWLA tells Gemini not to search and stops the reply if it searches anyway.
- **Provider terms in General:** a new section explains each provider's rules that apply to using it through OWLA, with links to the terms.
- **Hermes and Anthropic:** OWLA no longer uses Hermes when its provider is Anthropic, and hides the Anthropic models Hermes offers, because signing in to Claude through another app breaks Anthropic's terms. Use the **Claude** tab for Claude models. If your Hermes default provider is Anthropic, Hermes shows an error until you change it.
- **Claude Code with an API key or token:** a new **Use sign-in from the environment** switch in the Claude tab lets Claude Code use `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN`. An API key is billed by Anthropic at API rates. The switch is off by default.
- **Automatic selection:** Gemini models are weighed by family. Only the newest generation of each Codex family is offered. An unsupported effort never rounds up to max.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually.

# OWLA Butler 3.9.1

- **Safer start of assistants on Windows:** the bundled `cross-spawn` library is updated to 7.1.2, which fixes three Windows advisories in how arguments are passed to `.cmd` and `.bat` launchers, such as the ones npm installs for Codex and Claude Code. OWLA passed no chat text through these launchers, so no exploit through OWLA is known.
- **Claude Code on Windows:** if you installed Claude Code with npm, chat turns failed with a "Windows command shim" error since Claude Code switched to a native program. OWLA now starts that program directly.
- **PDF selections:** when a selection has to be left out to fit the model's context window, its page image is left out too.
- **German formatting requests:** "Wie sieht das besser aus?" and similar questions now get OWLA's formatting guide.
- **Shorter messages:** OWLA no longer sends the outline of your note twice.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually.

# OWLA Butler 3.9.0

- **One + button:** the composer toolbar is a single row with **+**, the model, the reasoning effort and Send. **+** attaches a file, adds a note, a folder or the text selected in your last note, and opens the command list.
- **Slash commands:** type `/` to pick a command. Commands such as `/summarize`, `/format`, `/image-to-md` or `/web` put `/<command>` in the composer; add your own words and press Send, and the model gets the full prepared request while the chat shows what you typed. `/new`, `/save`, `/open`, `/undo` and `/model` run at once. A command that cannot run right now is greyed out with the reason.
- **Tidier toolbar:** every control has the same height, and long model names are shortened with an ellipsis in a narrow sidebar.

Saved chats made with 3.9.0 still open in 3.8.x, which shows the full request instead of the slash command.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually.

# OWLA Butler 3.8.1

A patch release for the Obsidian Community review of 3.8.0. Nothing changes in how OWLA works for you.

- **Temporary PDF export copies** are removed through Obsidian's file adapter instead of `Vault.delete`. They are still removed outright rather than moved to the trash, so an export leaves no trashed copy behind.
- **Code clean-up flagged by the review:** an unbound method, a thrown value that was not an error, unnecessary type assertions and an aliased `this`. The checks for these now run in the project's own lint.
- **Canvas picture capture** no longer needs `!important` in `styles.css`.

# OWLA Butler 3.8.0

- **Export notes to PDF:** OWLA exports a note with Obsidian's own Export to PDF after you confirm it in chat. It prints a temporary copy of the note with the layout fixed (images sized to the page, the title printed once, page breaks before stranded headings), reads the PDF back and fixes what it finds, and deletes the copy; your note is not changed. Desktop only.
- **Add highlighted PDF text:** select text in a PDF and choose **Add selection to OWLA**. The page is attached as an image in the background, so models that read images can correct badly extracted text.
- **More context about your note:** OWLA now sees the active note's properties, outline, links and backlinks.
- **Edit headings and properties through review:** rename, promote, demote, move or insert headings, and rename properties. Comments, order and value types are kept, and every change can be declined.
- **Formatting help:** a new guide helps with images side by side, image sizes, callouts and a more professional layout when you ask for it.
- **Large handwritten Excalidraw drawings:** handwriting is summarised as located ink clusters, a full clean-up takes one operation, and drawing data no longer fills the chat context.
- **Settings in tabs:** General, Codex, Claude, OpenCode, Hermes, Siri AI and Automatic. Each provider's tab holds its connection, executable and usage limits, with a switch at the top to turn the provider on or off. A provider that is off is never started, warmed up or weighed by Automatic selection.
- **Provider order:** choose a primary, secondary, third provider and more in General. When one reaches its usage limit, OWLA moves to the next and returns as soon as the limit resets.
- **One Automatic switch:** **Automatic model and reasoning effort** (Automatic tab) now chooses the provider too. While it is on, the provider order is not used.
- **Faster drawing and canvas reads:** a repeated look at an unchanged canvas or drawing reuses its picture instead of rendering it again.
- **Siri AI (macOS 27):** a new provider for Apple Foundation Models. It uses Private Cloud Compute where Apple allows it; Apple currently serves Private Cloud Compute only to Terminal, so in Obsidian Siri AI uses the on-device model, which has no usage limits but a small context window. It can also be the global fallback when every other provider is out of usage. Siri AI reads text only and does not search the web.
- **One-message override search:** type any part of a provider, model or effort ("sonnet high") to pick the model for one message.
- **Safer on Windows:** a PDF export never overwrites a file created after you confirmed it, move batches and pending edits survive brief Defender or OneDrive file locks instead of rolling back, Windows device names such as `NUL` are refused as note paths, and export copies left by a crash are removed only if unchanged. PDF selections and OWLA's PDF menu also work in popout windows.
- **Codex web search on GPT-6.2:** with web search on, messages to GPT-6.2 Sol and Astra no longer fail with a `web.run` error.
- **Tested before merge on Windows and macOS:** the automated tests now run on Windows and macOS for every pull request.

Not yet verified live: Claude Code, OpenCode and Hermes turns with the new tools, and a Siri AI turn on Private Cloud Compute inside Obsidian (Apple does not offer it there). Details are in the changelog under Verification and Known limits.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually.

# OWLA Butler 3.7.2

- **Codex can edit notes again:** Codex models had stopped calling OWLA's tools, so instead of proposing an edit they replied that note access was unavailable. Reading, searching and proposing edits through Codex work again.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually.

# OWLA Butler 3.7.1

- **PDF page links are links again:** **Copy link to page** copies a link such as `[[Biology/ebooks/Kernbereiche Biologie 6.pdf#page=18|Kernbereiche Biologie 6,p.18]]`, which shows the citation and opens the page.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually.

# OWLA Butler 3.7.0

- **Tables to chat:** right-click a Markdown table and choose **Add table to OWLA Butler** to attach it, or use **Select table** to select it.
- **PDF page citations:** **Copy link to page** copies a citation like `Kernbereiche Biologie 6,p.15`.
- **Handwriting in drawings (macOS):** reading a Canvas or Excalidraw drawing also returns the handwriting recognised by macOS Vision. Requires Xcode or its command line tools; otherwise only the picture is used.
- **Better model choice for drawings:** Hermes models report their real image support, and requests about an open drawing go to a model that can see it.
- **More relevant vault search:** whole-word matching and a relevance floor keep unrelated notes out of answers.
- **Reliability and security:** provider failures show their real cause, Codex usage limits are tracked like the other providers, a Hermes usage limit is reported in seconds instead of a long silent wait, a provider pipe error can no longer crash Obsidian, and Hermes, Claude Code and OpenCode are confined more tightly.
- **Windows hardening:** safer provider launchers and private homes, better error redaction, CRLF-safe reviewed edits and inline diffs (Windows line endings are kept), UTF-16/Windows-1252 text attachments, bounded vault-graph results, and more resilient handling of transient file locks and provider limits.
- **Less repeated work:** parsed PDFs are reused for continuation reads (up to 64 MB kept between reads), review rendering is coalesced, and large routing histories prune without repeatedly serializing the whole file. Oversized attached selections can be shortened with an explicit continuation hint.
- **Platform scope:** macOS Vision OCR and Apple Foundation Models support remain intact; Automatic selection is still macOS-only. The Windows changes passed the full automated suite on Windows and a live check in Obsidian on macOS; a live pass on Windows is still to come (see `TESTING.md`).
- **Smaller download:** `main.js` is now minified (about 1 MB).

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and connect the provider CLI separately.

# OWLA Butler 3.6.3

This is a security patch. Please update.

- **Hermes stays in OWLA's sandbox.** OWLA's private Hermes home linked your running Hermes daemon, and a transport bug hid OWLA's tools. A Hermes turn could therefore use your own shell and file tools and write without review. OWLA now starts its own Hermes daemon with only OWLA's tools, answers Hermes' tool discovery, filters `HERMES_*` keys out of the mirrored `.env` and environment, and never writes through a leftover link into `~/.hermes`.
- **Codex no longer reads your global instructions.** Codex runs in a private `CODEX_HOME` that holds only links to your sign-in, so `~/.codex/AGENTS.md`, your skills and your config stay out of OWLA's sessions. Your Codex sign-in keeps working, and token refreshes stay shared.
- **Excluded folders:** a capital sharp s (`ẞ`) can no longer reach a folder excluded as `Straße`.
- **Remembered model refusals:** models your plan or privacy regions refuse are remembered across restarts. Settings has a button to reset the list.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and connect the provider CLI separately.

# OWLA Butler 3.6.2

This is a source-review patch for the Community listing. It removes the blanket lint suppression in the Hermes bridge and validates its JSON-RPC messages, model list and streamed updates at the boundary, like the other providers. There is no change to chat, tools, models or the review flow.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and connect the provider CLI separately.

# OWLA Butler 3.6.1

This is a Windows compatibility and security patch. No changes to chat, providers, models or the review flow.

- **Hermes discovery and sign-in on Windows:** the inherited PATH is now read whether Windows stores it as `Path` or `PATH`, and the child PATH uses the Windows `;` separator, so Hermes and its helpers are found. Sign-in and state are mirrored into OWLA's private home with a copy fallback when Windows refuses a symbolic link (no Developer Mode needed).
- **Command launchers:** a `.cmd`/`.bat` assistant launcher always runs through the system's own Command Prompt, even when `ComSpec` is unset; a redirected `SystemRoot` can no longer choose the interpreter or the process-termination tool.
- **Excluded folders:** folders entered with Windows backslashes now exclude correctly.
- **Credentials:** Windows provider processes no longer inherit unrelated GitHub, AWS, npm and similar tokens; OpenCode still keeps the provider keys it reads by design.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and connect the provider CLI separately.

# OWLA Butler 3.6.0

- **Hermes Agent is a fourth provider.** Connect it once per vault in Settings, then use its connected providers (OpenRouter, Anthropic, Nous, OpenAI Codex, Ollama, custom endpoints and more) with OWLA's tools, skills and review flow. Hermes runs in a private configuration home; your global Hermes configuration, plugins, skills, memory and session history are not read.
- **Automatic mode** weighs Hermes models like OpenCode's. When the same model is available on both, a failure or exhausted plan moves it to the other source before switching models. A reported Hermes usage limit temporarily excludes that provider.
- **Excalidraw drawings** in all three file forms (`.excalidraw.md`, `.excalidraw` and plain `.md` notes with `excalidraw-plugin` frontmatter) can be read, seen and changed. A drawing note opened in Excalidraw is recognised as the active file and gets an image-capable model.
- Hermes does not expose its connected providers' quota percentages to OWLA; no invented usage numbers are shown.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and connect the provider CLI separately.

# OWLA Butler 3.5.1

- A text selection you add now stays in the composer as a chip and is shown on the sent message as a card with the excerpt it carries, so you can see that it went with the prompt.
- A selection added while a reply is still running is marked **next message** and waits for the message after that.
- Automatic mode now lists OpenCode models from all connected providers, not only the CLI default store, and the selection shortlist no longer lets one source with hundreds of models crowd out the others.
- Automatic routing knows about the 3.5.0 Canvas, Excalidraw and Bases features: reading and editing them is treated as structural work, and the one-message override offers only image-capable models when a canvas or drawing is open.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and sign in to the provider CLI separately.

# OWLA Butler 3.5.0

- Canvas, Bases and Excalidraw under **Plugin Interconnectivity**. OWLA can read, see and change canvases, bases and Excalidraw drawings, and create new ones. Every change is a proposal you accept or decline in chat.
- Canvas: OWLA looks at a canvas as Obsidian draws it, using a quick background screenshot noted in Sources & activity. Turn **Background screenshots** off to keep Canvas text-only.
- Bases: Obsidian's own Bases engine checks every base OWLA reads or proposes and shows the rows it will list. Bases with errors are never staged.
- Excalidraw: OWLA reads shapes, text and arrows, sees the drawing as Excalidraw renders it, and builds new elements with Excalidraw's own scripting API. Changes stay correct while a drawing is open, and Decline restores it.
- Automatic selection picks a model that can read images for canvases and drawings.
- Fixes for the Obsidian Community review findings.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and sign in to the provider CLI separately.

# OWLA Butler 3.4.0

- Security and vault-confinement fixes on top of the working 3.2.0 code. Chat, toolbar and web-search behaviour are unchanged: the **Allow web search** setting is still the only switch.
- Excluded folders can no longer be reached through other spellings of their names (`ſecret` for `Secret`), and hardlinked files are refused.
- Codex runs without notify commands, hooks or extra capability features for OWLA's session, while your own Codex configuration stays unchanged. Stock Codex 0.169.0, including setups with `hooks.json`, connects normally.
- Every provider can run only the tools offered for the current message.
- Replies are cleaned after rendering, so injected HTML cannot load remote content or run anything. Task lists, Mermaid and math still render.
- Long notes: OWLA reads them in parts and lists every heading, and reads after a proposal now show the section asked for. A reply that keeps repeating the same tool call is stopped instead of running for minutes.
- German edit requests are recognised by automatic selection, and large-note edits are no longer sent to free models.
- Split diff view no longer has per-change or per-line buttons; Accept or Decline in chat decides the whole batch. It now opens scrolled to the first change, and clicking a diff line takes the note to that line.
- If the pending edit record cannot be loaded, a recovery button restores provisional edits safely.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and sign in to the provider CLI separately.

# OWLA Butler 3.3.2

- Restores the working 3.2.0 build exactly. The 3.3.0 and 3.3.1 updates were broken and have been withdrawn from the release channel.
- The only change from 3.2.0 is the version number, so Obsidian offers this release as an update and returns installs stuck on 3.3.0 or 3.3.1 to normal.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and sign in to the provider CLI separately.

# OWLA Butler 3.2.0

- Split diff view now lets you accept or decline individual changed hunks, and individual lines within a hunk, with floating check and X icons.
- Partial accepts merge into the accepted note text; whole-batch Accept and Decline remain in chat.
- Split diff hunks and line decisions keep the note text correct across mixed, adjacent, insert-only, delete-only and append changes.

Fixed:

- Routing no longer crashes when attachment details are missing.
- Automatic selection records the task type on every provider path, so a thin reply can still escalate properly.
- Automatic selection keeps its context-size filter on the fallback path.
- Retry selection no longer mixes model lists or ignores model size limits.
- Disconnected or unavailable models are recognised for Codex and Claude as well as OpenCode.
- Disconnecting a provider clears its temporary unavailability and switches OWLA off that provider.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and sign in to the provider CLI separately.

# OWLA Butler 3.1.9

- OpenCode Go paid models now weigh only their own Go meters for automatic selection; console budgets no longer make them look nearly used up or push selection away from them.
- The one-message override keeps listing OpenCode console models even when Go meters are exhausted.
- Other connected providers and free/limited-time free models remain unaffected.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and sign in to the provider CLI separately.

# OWLA Butler 3.1.7

- Automatic selection settles clear-cut requests locally and asks Apple’s on-device model only when the request is nuanced.
- New settings: selection priority (Cost, Balanced or Intelligence), thorough selection, privacy mode and routing details under each reply.
- Apple’s model is loaded while you type, so selection on Send is faster.
- Note edits stay on models with proven tool use unless Cost mode is on or paid plans are nearly used up.
- Short answers to simple questions are no longer re-sent to a stronger model.
- Selection learns from outcomes and latency in each vault.

Update through Obsidian Community plugins or replace `main.js`, `manifest.json` and `styles.css` together. Keep `data.json` when updating manually. Install and sign in to the provider CLI separately.

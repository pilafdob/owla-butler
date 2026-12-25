<p align="center"><img src="assets/bird.svg" alt="OWLA Butler bird" width="88" height="88"></p>

<h1 align="center">OWLA Butler</h1>

<p align="center">
  <strong>An AI assistant chat in your Obsidian sidebar, powered by Codex, Claude Code, Gemini, OpenCode or Hermes Agent.</strong><br>
  Chat with your open note, attach images and PDFs, search your vault and the web,<br>
  and accept or decline every edit.
</p>

<p align="center">
  <a href="https://github.com/pilafdob/owla-butler/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/pilafdob/owla-butler?label=release&color=blue"></a>
  <a href="https://github.com/pilafdob/owla-butler/releases"><img alt="Latest pre-release" src="https://img.shields.io/github/v/release/pilafdob/owla-butler?include_prereleases&label=pre-release&color=orange"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <a href="https://obsidian.md"><img alt="Obsidian 1.14.5+" src="https://img.shields.io/badge/Obsidian-1.14.5%2B-7c3aed"></a>
  <img alt="macOS, Windows and Linux" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> · <a href="#features">Features</a> · <a href="#how-it-works">How it works</a> · <a href="https://github.com/pilafdob/owla-butler/releases/latest">Download</a>
</p>

<p align="center">
  <img src="assets/demo.gif" alt="A tour of OWLA Butler 5.0 in Obsidian: Smart Assist question suggestions, an answer with automatic model selection, a staged budget table shown as a diff and accepted, and Quick Action windows for spelling, dates and a quiz" width="720">
</p>

OWLA Butler is a native Obsidian AI assistant sidebar (AI chat for your notes) that runs on an assistant CLI you already installed and signed in to — **Codex**, **Claude Code**, **Gemini** (through Google's Antigravity CLI), **OpenCode** or **Hermes Agent**. There are no chat modes to pick and no separate OWLA account: it reuses your existing login, models and plan limits. You **Accept** or **Decline** every change it proposes. Ordinary note edits are already in the note while they wait, and Decline puts the old text back.

### Why OWLA Butler?

- **Works with what you have.** Reuses Codex, Claude Code, Antigravity, OpenCode or Hermes Agent instead of adding another API key or subscription.
- **Vault-aware, not vault-wide.** Reads your open note (including unsaved text), selections, attachments and allowed notes on demand. No background index, no whole-vault upload.
- **You decide on every change.** Ordinary note edits go into the note provisionally, with a diff and a recovery snapshot. New notes, moves, renames and deletions wait for **Accept**.
- **Same flow everywhere.** Switch providers without learning a new interface; the review flow and bundled Obsidian skills stay the same.

## New in 5.0

- **OWLA Quick Actions in their own small windows.** Right-click in a note and open **OWLA Quick Actions**: explain a term, summarize a section or the whole note, add a TL;DR line, quiz yourself, rewrite, fix spelling and grammar, change the tone, translate, turn a list into bullets or a table, and suggest a title, heading, tags, links, a description, to-dos or dates. Each action opens a movable mini window next to the cursor with a live timer, and up to three can be open at once. Anything that would change the note arrives as a review card inside that window, with a word diff, **Accept**, **Decline** and **Undo**. [More below](#owla-quick-actions).
- **Chats that come back whole.** Chats save themselves. A reopened chat keeps up to 200 messages instead of the last 6, with links to what you attached and a read-only copy of every edit card. Search, rename and delete in the history panel, and let old chats delete themselves after a number of days you pick. [Chat history](#chat-history).
- **One review card per edit, previewed while the reply runs.** Proposed edits show in the editor as they are written. Each edit gets its own card with word-level differences, **Accept all** and **Decline all**, and an Undo button once accepted. A risky-edit warning flags edits that empty a note or remove much of it, its headings, links or properties, using fixed rules rather than a model. A card also says when an edit adds text the note would not show, such as a comment or invisible characters, and **Accept all** leaves that edit to you, as it does with edits that add web content or plugin code.
- **Vault upkeep** (off by default): a daily or on-demand local check for broken links, orphan notes, duplicate titles and nine more kinds of issue. **Run /upkeep** hands the report to your assistant, which asks before each judgement call and proposes fixes for your review. [Vault upkeep](#vault-upkeep).
- **Undo that lasts.** An accepted edit can be undone after a new chat or a restart. Accepted moves can be undone until you start a new chat or close the sidebar. [Edits and recovery](#edits-and-recovery).
- **Faster follow-ups.** With Claude Code, Codex and Gemini, a follow-up within five minutes continues the same provider session, with the notes it already read. OWLA tells the assistant which of those notes changed since.
- **Safer replies.** Showing a reply no longer contacts any website, and other plugins do not process it, so a Dataview block in a reply appears as plain code. In 4.0.0, HTML or a diagram image in a reply could load from the web.
- **Smart Assist.** TL;DR above long replies, a one-line summary on each edit card, chat titles, note suggestions and tag suggestions. On a Mac with Apple Intelligence it runs on the free on-device model; elsewhere, on a Smart Assist provider you choose. It never falls back to a paid provider on its own. [Smart Assist](#smart-assist).
- **A local task router for automatic selection on macOS.** A small classifier built into the plugin, with no model download, now decides what kind of task a message is when it is confident. On 108 held-back English and German prompts it got the task type right 82.4% of the time on macOS, up from 65.7%. [Numbers below](#automatic-provider).
- **Image search** (off by default): the assistant can find openly licensed images on Openverse and Wikimedia Commons and stage one in your note with an attribution line, after your review.
- **A new sidebar and composer:** a Home screen with your recent chats, `@` to attach notes and folders, a card that shows which open file goes with your message, one message you can queue during a reply, a composer that grows as you type, edit and resend, and a live **Thinking · N s** timer you can click to see what OWLA is doing. Replies appear word by word; **General → Reduce motion** turns OWLA's animations off.
- **Better with German notes:** short German edit requests are treated as edits, and vault search finds parts of compound words ("Diagramm" finds "Flussdiagramme") and common word endings ("Rechnung" finds "Rechnungen").
- **A welcome dialog** on install and after major or minor updates explains how OWLA works, usage limits, privacy and Smart Assist.

Measured on the same Mac for 4.0 and 5.0, in a test vault of 5,005 notes with a simulated provider: `@`-mention search takes 1.2 ms per keystroke, a word diff of a 5 MB note takes 17 ms for one change and 132 ms for many, and 80 rounds of Send then Stop left no reply stuck in either version. The full list, with what each number does and does not show, is in the 5.0.0 entry of [CHANGELOG.md](CHANGELOG.md).

## Quick start

1. **Install a provider CLI** — Codex 0.162.1+, Claude Code 2.1.322+, the Antigravity CLI (`agy`), OpenCode 2.2+ or Hermes Agent — and sign in. If it works in your terminal, OWLA can usually use it; [Setup](#setup) lists the exceptions.
2. **Install OWLA Butler** from Obsidian's Community plugins, or copy `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/pilafdob/owla-butler/releases/latest).
3. **Open Settings → OWLA Butler**, pick your provider, choose **Connect** in its tab if it is Codex, Gemini, Hermes Agent or Siri AI, then open the bird sidebar and send a message.

> Desktop Obsidian 1.14.5+ on macOS, Windows or Linux. Mobile is not supported.

The welcome dialog introduces OWLA, explains privacy and usage limits, and lets you adjust Smart Assist. It opens on first install and after major or minor updates. Turn off **Show what's new after updates** in **General**, or run **Show welcome and what's new** from the command palette to revisit it anytime.

## Requirements and cost

> [!WARNING]
> **Hermes Agent is a legacy provider.** After OWLA 5.0, OWLA's connection to Hermes Agent gets no more updates, and that includes security fixes. It stays in OWLA and keeps working for now, but security holes found later will stay open, and a new Hermes version can break it. OWLA gives Hermes your note content and, while it is connected, keeps a copy of Hermes' `.env` file, which can contain API keys. Choose another provider if you can, and disconnect Hermes in its tab to delete that copy. Hermes Agent itself is still developed by its own makers.

- **Desktop Obsidian 1.14.5 or newer on macOS, Windows or Linux.** Mobile is not supported. Linux is new in 5.0; see [Linux](#linux) for what differs.
- **Codex CLI 0.162.1 or newer, Claude Code 2.1.322 or newer (2.1.354 recommended), the Antigravity CLI (`agy`) for Gemini, OpenCode 2.2 or newer, or Hermes Agent**, installed separately, and an eligible account. On macOS 27, **Siri AI** can be used instead or as a fallback; it needs Apple's `fm` tool and uses Private Cloud Compute where Apple allows it, otherwise the on-device model. An internet connection is required for answers, sign-in, model discovery and quota checks.
- OWLA is free and MIT licensed. OpenAI may require a paid plan or credits for your chosen model or usage; access and limits depend on your account. OpenCode may serve free models and may charge for the providers you connect there. Anthropic applies the limits of your Claude plan. Google applies the limits of your Antigravity plan. There is no OWLA subscription or API-key billing integration. Check [current Codex access and pricing](https://learn.chatgpt.com/docs/pricing).

OWLA is an independent project, unaffiliated with Obsidian, OpenAI, Google, OpenCode, Anthropic, Apple or Nous Research. Install **OWLA Butler** from Community plugins, or use the three files from the [latest GitHub release](https://github.com/pilafdob/owla-butler/releases/latest).

## Features

- Chat with your open note, including unsaved text, selections and additional notes.
- Paste screenshots and attach images, documents, whole PDFs or individual PDF pages.
- Search allowed vault notes and the web, with source details.
- Ask about notes by date: when they were last saved, when they were created, or the date in their name or properties. Syncing or restoring a vault can reset the first two.
- Accept or decline provisional note edits in the chat, with an optional source diff.
- Review file and folder moves or renames as one batch, including new folders and affected links.
- Choose models and reasoning effort; see provider-reported usage limits.
- Ask about your vault's structure: backlinks, broken links, orphan notes, tags and properties come straight from Obsidian's own metadata, without reading every note.
- Change properties and headings as reviewed edits: rename, add or remove properties (comments, order and value types are kept), and rename, promote, demote, move or insert headings with their sections. Proposed links that would not resolve are caught before you review them, and cited blocks (`[[note#^id]]`) can be read exactly.
- Export a note to PDF with Obsidian's own exporter after you confirm it in chat. OWLA prints a temporary copy with the layout fixed (images sized to the page, the title printed once, page breaks before stranded headings and split tables), reads the PDF back to fix headings that still ended up stranded, and deletes the copy. The note itself is not changed, and an existing PDF is never overwritten (desktop).
- Switch between Codex, Claude Code, Gemini, OpenCode and Hermes Agent, with the same skills and review flow on all of them.
- Keep the same chat while the assistant's process stops when it is not in use.
- Right-click for **OWLA Quick Actions**, each in its own mini window with its own review card.
- Reopen saved chats in full, with their attachments as links and their edit cards.
- Smart Assist: TL;DR, edit summaries, risky-edit warnings, chat titles, note and tag suggestions.
- Check the vault for broken links, orphans and other upkeep issues, and work through them with the assistant.
- Optional Developer mode: record chats with their tool calls, save developer sessions and download a full diagnostics report.

## Setup

1. Install the assistant you want. For Codex, install Codex CLI 0.162.1 or newer and sign in with ChatGPT. For OpenCode, install OpenCode 2.2 or newer and connect a provider there. For Claude Code, install Claude Code 2.1.322 or newer and sign in. For Gemini, install the Antigravity CLI and run `agy login` once. If the tool already works in your terminal, no additional account setup is needed.
   - On Windows, use the [official standalone OpenCode CLI](https://opencode.ai/docs/) and put `opencode.exe` in `%LOCALAPPDATA%\Programs\OpenCode`. OWLA detects it there; add that directory to your user `PATH` if you also want `opencode` available in Command Prompt or PowerShell. Restart open terminals after changing `PATH`.
2. Search for **OWLA Butler** in Settings → Community plugins, install and enable it. For manual installation, create `<vault>/.obsidian/plugins/owla-butler/` and copy **main.js**, **manifest.json** and **styles.css** from the same release into it. Alternatively, unzip the distribution and move its `owla-butler` folder there. Restart Obsidian or reload Community plugins, then enable OWLA Butler.
3. Open Settings → OWLA Butler. Settings are split into tabs: **General**, **Codex**, **Claude**, **Gemini**, **OpenCode**, **Hermes**, **Siri AI** (macOS 27 only) and **Smart Assist Features**. In **General**, choose the **Primary provider**, and optionally a secondary, third provider and more. Each provider's tab starts with a **Use <provider>** switch and holds its connection, executable and usage limits. A provider that is switched off is never started, warmed up or offered to Automatic selection.
   - **Codex**: choose **Connect Codex** once per vault. OWLA waits for this action before starting Codex. It detects the CLI, reuses the existing ChatGPT login and loads the available models. If Codex is signed out, choose **Sign in** when it appears and complete the browser login.
   - **OpenCode**: nothing else is needed. OWLA detects the installed OpenCode, starts it on demand and reads the models and providers you connected there. Choose **Verify connection** to check it early.
   - **Claude Code**: nothing else is needed. OWLA detects the installed Claude Code, reuses your Claude login and reads the models your plan allows. Choose **Verify connection** to check it early. OWLA removes API keys and tokens from Claude Code's environment so that replies use your Claude login; if you sign in to Claude Code with `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` instead, turn on **Use sign-in from the environment** in the Claude tab.
   - **Gemini**: install Google's Antigravity CLI (`agy`), run `agy login` in your terminal once, then choose **Connect Gemini**. OWLA starts `agy acp` on demand in Antigravity's Default mode and offers your vault through OWLA's own tools. It declines every file edit, terminal command and read outside OWLA's tools that Antigravity asks for, so edits still go through OWLA's review. The Gemini tab shows the Antigravity quota windows that `agy usage` reports (not available when Antigravity uses a Gemini API key). Antigravity saves every conversation in its own history; OWLA deletes its own Gemini conversations with `agy conversations clean` when Gemini rests, only after a dry run names exactly that conversation, then removes that conversation's transcript folder (`~/.gemini/antigravity-cli/brain/<id>`), which `clean` leaves behind. It never touches your other conversations. Antigravity's shared summary index (`conversation_summaries.db`) can still hold a title or summary of an OWLA conversation; OWLA does not edit that file. **Web search through Gemini is not covered by OWLA's web search switch:** Antigravity runs its web search without asking, so with the switch off OWLA tells Gemini not to search and stops the reply if it searches anyway, after the query was already sent to Google. **Google may use your Antigravity conversations, including the note content you send, to improve its products** unless you turn this off in Antigravity, and breaking the [Antigravity terms](https://antigravity.google/terms) can suspend your Antigravity access.
   - **Siri AI** (macOS 27): switch it on in its tab, run `fm license` in Terminal once to accept Apple's terms, then choose **Connect Siri AI**. OWLA uses Apple Foundation Models on Private Cloud Compute, under your Apple Account's usage limits, through a private `fm serve` that reaches your vault only through OWLA's tools. Apple's on-device model is offered too: it has no usage limits but a small context window, so it gets only the core note tools and shortened tool results. If Private Cloud Compute is unavailable, Siri AI connects with the on-device model only and the tab shows Apple's reason. Siri AI reads text only and does not search the web.
   - **Hermes Agent (legacy)**: After OWLA 5.0, OWLA's connection to Hermes Agent gets no more updates, and that includes security fixes. See the [warning](#requirements-and-cost) before you connect it. To use it, choose **Connect Hermes** once per vault. OWLA detects the installed Hermes Agent, reuses the providers you connected in Hermes (run `hermes setup` or `hermes model` first if you have not) and reads the models they offer. Choose **Verify connection** to check it early. OWLA refuses Hermes when its provider is Anthropic and hides Anthropic models it offers, because signing in to Claude through another app breaks [Anthropic's terms](https://code.claude.com/docs/en/legal-and-compliance); use the **Claude** tab for Claude models.
4. Open the bird sidebar and send a message. OWLA remembers the connection across reloads and starts the assistant on demand. Each provider's tab in the settings shows whether it is connected or resting.

<p align="center">
  <img src="assets/screenshots/05-providers.png" alt="OWLA Butler settings, General tab: tabs for Codex, Claude, Gemini, OpenCode, Hermes and Smart Assist Features, with Claude Code as primary provider, the secondary provider picker and the web search switch" width="720">
</p>

The assistant settings are kept separately for each operating system: the provider order, the provider switches, **Automatic model and reasoning effort**, the Siri AI fallback, each provider's model and effort, web search, the Codex connection and the executable paths. When a vault is synced between a Mac and a Windows PC, changing them on one computer leaves the other unchanged. Each computer starts from the settings saved before 3.1.1. Excluded folders, the storage folder, the review view and Plugin Interconnectivity stay shared by the vault.

OWLA checks common install directories and its inherited PATH. If detection fails, choose the executable in settings. OWLA does not run a login shell to discover it, and it does not install or update any of these tools. For Codex it uses the official app-server protocol over private process pipes. For OpenCode it starts a private local server with its own password, and reaches the vault only through OWLA's own tools. For Claude Code it runs the CLI headless in safe mode and offers only OWLA's tools through a private in-process MCP server. Each assistant handles hosted inference and authentication; OWLA does not use a separately billed API key. It does not copy sign-ins, except for [Hermes Agent](#privacy-network-access-and-files-outside-the-vault). Codex subscription limits, OpenCode's own plan and provider limits, and your Claude plan limits apply.

On Windows, OWLA can discover and launch native executables and npm `.cmd` launchers from PATH or common install folders. The default OWLA data folder is `%LOCALAPPDATA%\OWLA Butler`; existing saved work remains in its previously chosen folder.

### Linux

- **Finding your assistant.** An app started from the desktop often does not see the `PATH` from your shell. OWLA therefore also looks in `~/.local/bin`, `~/.opencode/bin` and the folders of npm (`~/.npm-global`), pnpm, nvm, fnm, Volta, Bun, mise, asdf, Homebrew and Snap. For any other place, choose the file in the provider's tab.
- **Obsidian from Flathub** runs in a sandbox that shows OWLA your home folder but not the programs in `/usr`. Install the assistant in your home folder, for example with its own install script. If it came from npm, Node.js must be in your home folder too, for example through nvm. This setup follows Flathub's published settings and has not been tried in a real Flatpak yet.
- **Not available on Linux,** as on Windows: Siri AI, automatic model choice with Apple's on-device model, reading handwriting in drawings, and converting Pages, Keynote, Numbers or HEIC files.
- **OWLA's own files** are in `~/.local/share/OWLA Butler`, or under `XDG_DATA_HOME` if you set it.

## Everyday use

The sidebar starts with a clean message area. Choose the **model** and **reasoning effort** beside the composer; options come from the selected provider, not a hard-coded list. An empty chat shows the OWLA bird, suggestions for the open note and your three most recent chats. The composer grows as you type; send with Enter, Shift–Enter inserts a newline. Sending clears the text and attachments from the composer immediately, and the send button becomes **Stop** while the reply runs. Press Enter during a reply to queue one more message. It waits in a bar above the composer, where you can edit or remove it, and is sent when the reply is done and any edits are reviewed. If you stop the reply or it fails, the message waits until you choose **Send**. The status line counts **Thinking · N s** and then **Writing · N s**; click it to see what OWLA is doing. Type `@` to attach a note or folder without leaving your draft. Hover over a message to copy it, retry a reply, or edit and resend a prompt. Afterward, the **Copy Markdown** icon sits beside **Sources & activity**. You can also copy your sent messages. Vault links in replies open in Obsidian. Stop or a failed request restores the original draft and attachments if the composer is empty. If you have started a newer draft, **Restore draft** on the failed reply lets you recover the earlier one after sending or clearing the newer draft.

<p align="center">
  <img src="assets/screenshots/01-chat.png" alt="OWLA Butler sidebar answering a question about the open note: it totals the note's budget and checks its open questions against a linked note" width="720">
</p>

<p align="center">
  <img src="assets/screenshots/06-model-picker.png" alt="The manual model picker opened from the model button beside the composer, listing the models Claude Code offers, with the reasoning effort next to it" width="720">
</p>

Your current Markdown note includes unsaved editor text and the captured cursor/selection. Focus stays associated with that note when you move into chat. The composer shows the note, canvas, base or drawing that goes with your message as a card marked **Open**. Choose **×** on the card to leave that file out of this chat's messages; a new chat or **+ → Include … again** brings it back. Canvases, bases and drawings show a card only with **Plugin Interconnectivity** on. The assistant can still find the note itself when it searches your vault. To keep a note from it altogether, exclude its folder in settings. Right-click selected text → **Add selection to OWLA Butler**, use **+ → Add note** or **+ → Add current selection**, or name another note in your request. A selection you add stays in the composer as a chip, and the sent message shows it as a card with the excerpt it carries, so you can see that it went with the prompt. A selection added while a reply is still running is marked **next message** and waits for the message after that. The assistant can search and read allowed Markdown notes itself and cite exact paths. To search, OWLA lists Markdown notes through Obsidian, filters excluded paths and scans eligible notes up to 250 KB locally. A search word also finds its common English and German endings ("Rechnung" finds "Rechnungen", "invoice" finds "invoices"); exact words rank first. Larger notes are named in the result as not searched. The search result returns up to five matching paths and short excerpts from the top two. No vault-wide upload or index is created.

<p align="center">
  <img src="assets/screenshots/04-vault-search.png" alt="OWLA Butler answering from other notes in the vault: the open tasks and the town office's permit answer from a meeting note, with links to their sources" width="720">
</p>

Paste screenshots, drop files or use **+ → Attach file**. Add whole PDFs from the file explorer or chat. The assistant reads the relevant text or renders specific scanned pages on demand. Use **Add page to OWLA** in the PDF viewer to attach a specific page, or highlight text and choose **Add selection to OWLA** to send the text with its page citation. Models that read images also get that page as a background image, to check text the PDF text layer misread. For transcription, ask it to preserve visible symbols and mark uncertainty.

<p align="center">
  <img src="assets/screenshots/03-attachments.png" alt="An attached garden sketch image in the OWLA Butler chat, with the answer comparing the sketch to the plan in the open note" width="720">
</p>

Web search is enabled by default so the assistant can check current facts when needed. Turn it off in settings if unwanted. Selected note contents, attachments and recent chat are processed by the selected provider; web queries may draw on that context. Responses expose readable activity, used note/page sources and linked web references. Source links do not guarantee that every interpretation is correct.

**Image search** (off by default, desktop only) lets the assistant find openly licensed images on Openverse and Wikimedia Commons and stage one in a note. OWLA does the searching and downloading itself: the model sees titles, creators and licenses, never download addresses. Only PNG, JPEG, WebP and GIF files up to 10 MB are accepted, checked by their content rather than their name; SVG is refused. The image and an embed with an attribution line (title, creator, license and source) appear as a normal review card, and nothing is saved until you accept. Undo moves the image to the trash. By default only public domain, CC0, CC BY and CC BY-SA images are offered; a setting adds NonCommercial and NoDerivatives licenses. Images are saved in Obsidian's attachment folder unless you choose an **Image folder**. Turning it on shows what is shared: **Openverse and Wikimedia receive your search terms and your IP address**.

### The + menu and slash commands

The **+** button beside Send adds context: **Attach file**, **Add note**, **Add folder** and **Add current selection** (the text selected in the last focused note). **Commands** opens the slash command list.

<p align="center">
  <img src="assets/screenshots/07-slash-commands.png" alt="The slash command list above the OWLA Butler composer after typing a slash: image-to-md, table-to-md, summarize, format, mermaid, math and properties, each with a one-line description" width="720">
</p>

Type `/` at the start of the composer or after a space to open the same list. Keep typing to filter it (`/img` finds `/image-to-md`); Up and Down move, Enter or Tab picks, a click picks, Esc closes it. `//` and paths such as `/notes/2026` stay plain text. A command that cannot run now stays in the list, greyed out with the reason, for example "Attach a PDF, a PDF page or a PDF selection first."

Most commands put `/<command>` into the composer, for example `/summarize `; add your own words after it if you like and press Send. The model then gets the command's prepared request, while the chat, a restored draft and a saved chat show what you typed. Nothing is sent until you press Send. These commands are `/image-to-md` (opens the file picker when no image is attached), `/pdf-page-to-md`, `/table-to-md`, `/summarize`, `/format`, `/mermaid`, `/math`, `/properties`, `/links`, `/organize`, `/export-pdf`, `/canvas`, `/base` and `/excalidraw` (these three need Plugin Interconnectivity and the matching plugin), `/upkeep` (needs [Vault upkeep](#vault-upkeep)) and `/web` (needs web search). Five commands run at once without the model: `/new`, `/save`, `/open`, `/undo` (undo the last accepted edit, with the same checks as the command palette) and `/model`. Changes still go through the usual review.

### OWLA Quick Actions

Right-click in a note and open **OWLA Quick Actions**. The submenu is grouped:

- **Explain or define selection** (with a selection): a single term gets a plain-language definition, code or a formula is explained step by step, other text is explained briefly.
- **Summarize**: This section, Whole note, TL;DR line (adds a `**TL;DR:**` line under the title) and Quiz me (three questions with answers).
- **Edit selection** (with a selection in a note you can edit): Rewrite clearly, Fix spelling & grammar, Tone (more formal or more casual), Translate, Bullet list and List to table. Without a selection the menu offers Fix spelling & grammar for the section.
- **Organize**: Suggest title, Suggest heading, Suggest tags, Suggest links (to notes that already exist), Frontmatter description, Extract to-dos, and Dates & deadlines.

Each action opens its own small window next to the cursor. Drag it by its header; Escape or × closes it. The header shows how long the action has been running. Up to three windows can be open at once, and a fourth closes the oldest, so you can run a summary, a spelling fix and a tag suggestion side by side. A window closes when its note changes, is renamed or deleted, or when you switch to another tab in its pane.

Read-only answers (Explain, Summarize section and Whole note) offer **Copy** and **Insert below selection** (**Insert after table** inside a table). Everything that changes the note is staged as a normal review card inside the window, with a word diff, **Accept**, **Decline** and **Undo**. Closing a window that still holds a pending change asks "Discard this change?" first.

Checks run before anything is staged. Fix spelling & grammar is refused when the answer changed Markdown structure, links, code or checkboxes. Bullet list and List to table refuse an answer that is not a list or table, and List to table is built by code, not by a model. Suggest links wraps only whole, literal names of existing notes in prose, at most five, never inside code, links, embeds or URLs. Suggest tags adds only tags the note does not already have. If the selection moved while the action ran, OWLA asks you to run it again instead of writing to the wrong place.

**Translate supports English and German only:** German text becomes English, and anything else becomes German.

Quick Actions run on Apple's on-device model on a Mac with Apple Intelligence, or on the Smart Assist provider you choose (see [Smart Assist](#smart-assist)). Without either, every action is shown as "(needs a model)". Notes in excluded folders and Excalidraw drawings get no Quick Actions.

### Chat history

With **Keep chat history** on (the default), each chat saves itself under its first message, and Smart Assist can replace that with a short title. A reopened chat keeps up to 200 messages of up to 50,000 characters each, says so when older messages were dropped, and lets you continue where you stopped. The model gets the last six exchanges as context; while a provider session is kept for a follow-up (up to five minutes), it also still has what that session already read. Saved chats keep the notes, folders, images, PDFs and selections you attached as links to the originals, not copies, and a read-only copy of every edit card. Open **Chat history** from the **+** menu or the Home screen to search, rename, delete or **Delete all chats**. Up to 500 chats are kept. After that, each new chat drops the oldest auto-saved one; chats you renamed or saved yourself stay. If all 500 are chats you renamed or saved, OWLA says once that the new chat is not being saved. **General → Delete chats after** (Never by default, or 7 to 365 days) removes chats whose last message is older than that; the open chat is never deleted.

### Smart Assist

Smart Assist is on by default. Turn it off or choose individual features in **Settings → OWLA Butler → Smart Assist Features**. TL;DR expands above long replies, pending edit cards summarize changes and flag destructive edits, and an empty chat can suggest actions for the open note. Right-click in a note for [OWLA Quick Actions](#owla-quick-actions). Title and tag suggestions can be staged for review as a first heading, or as tags in the note's tag list. Only acceptance changes the note.

By default, Smart Assist uses only the Apple on-device model where available, including for tag suggestions and Quick Actions. If you choose a Smart Assist provider, it handles all Smart Assist model requests, even on supported Macs. A chosen provider can receive replies (up to 16,000 characters) for the TL;DR, the note’s path and changed text for edit summaries, your first request and the start of the reply for chat titles, the open note’s title and first 4,000 characters for note suggestions, or note text or a selection for Quick Actions. Risky edit warnings are deterministic and make no model request. **Automatic** uses cost-based routing with low effort among compatible connected providers. Provider usage limits apply. Smart Assist has no vault tools or web search and never switches to Private Cloud Compute. Context ranking is still preferences-only.

### Vault upkeep

Turn on **Vault upkeep** in **Settings → OWLA Butler → Smart Assist Features** (it is off by default). Once a day while Smart Assist is on, and whenever you choose **Check now** on the Home screen, OWLA checks the vault for broken links and orphan notes. Ten more checks can be switched off one by one: duplicate titles, stub notes, missing properties, missing embeds, unused attachments, large notes, stale tasks, inconsistent tags, links to headings or blocks that no longer exist, and folder issues. The check runs on your computer without a model, skips excluded folders and changes nothing. Its latest result (paths, link targets and similar details) is kept in the plugin's `data.json`.

**Run /upkeep** on the Home screen, or `/upkeep` in the composer, runs the check again and sends its report to the assistant you use. The assistant asks about judgement calls on a question card: choose an option or type your own answer, go back, review the set, then confirm. **Skip** dismisses the questions. Fixes arrive as normal proposals that you accept or decline. Add words after the command to limit it, for example `/upkeep only broken links`. Siri AI cannot run this command.

### Automatic provider

On macOS, turn on **Automatic model and reasoning effort** under **Smart Assist Features → Automatic model selection** to let OWLA pick the provider, model and reasoning effort for each message. A local task router built into the plugin decides what kind of task a message is when it is confident; otherwise fixed local rules settle clear-cut requests, and Apple’s on-device model on your Mac classifies the rest by difficulty, kind of work, whether vault tools are needed, and effort. OWLA then weighs the current models of every connected provider that is switched on by what they are good and bad at, their context window, their cost on your plans, historical turn outcomes and latency in the current vault, and how much usage is left, and shows the choice and the reason under the reply. Exhausted providers are skipped. If the chosen model fails before it has answered or used a vault tool, OWLA resends the message through the next choice, up to four more times, and notes under the reply which model failed and why. Requests that change notes avoid models whose tool use through OWLA is unproven, mainly free OpenCode models, unless **Cost** mode is on or the paid plans are nearly used up; answers in chat may still use them. In **Balanced** and **Intelligence** modes, an empty or uncertain reply, or a very short one to multi-step work, that used no vault tools can escalate once to the next stronger model. A short answer to a simple question is kept. Each message goes to one provider first. If that model fails or its reply is escalated, OWLA can send the same message and context to another enabled provider. Automatic selection never picks Claude Fable, because Claude Code can bill it as paid usage credits without asking. You can still choose Fable yourself; the model lists mark it **may use paid credits**.

OpenCode combines several separate sources of usage, and one of them running dry leaves the others available. An empty OpenCode console balance rules out only the console's paid models. A depleted OpenCode Go plan rules out only Go's paid models: the console's free models and Go's limited-time free models stay available. A model that another provider signed in to OpenCode lists but your plan there does not include, for example a Claude Opus model on a GitHub Copilot plan without it, is ruled out on its own after its first refusal. Plan refusals are remembered until OWLA reloads; limits and balances are tried again once their reported reset passes, or after 30 minutes.

**Why a connected provider can be missing from the one-message override.** The override lists only models that can take a message now. A connected provider that is out of usage, such as Codex after its limit is reached, is left out until its limit resets, and so is a provider that could not be reached. The override window names each provider it left out, with the reason and, for a reached limit, the reset time. Before choosing, OWLA reads a provider's usage again when its last report is older than ten minutes. Since 3.8.0 automatic provider selection and automatic model selection are one switch; while it is on, the provider order in General is greyed out. **Automatic provider selection is not available on Windows or Linux.**

### Automatic model and reasoning effort

On a supported macOS 27 Mac, open Terminal and run `fm license`. Review and accept Apple’s Foundation Models terms when prompted. You can check your acceptance with `fm license --status` or with **Check automatic selection** in OWLA settings. Then enable **Automatic model and reasoning effort** under **Smart Assist Features → Automatic model selection** of OWLA settings. This Apple Foundation Models option is hidden on Windows and Linux.

OWLA replaces the manual selectors with the model and effort chosen for each turn. By default the on-device router receives a token-budgeted workspace inventory: attachment fingerprints (kind, extension, page and size bucket), note heading outlines, recent chat topic tags, and local complexity counts. Enable **Thorough automatic selection** in settings to always invoke the on-device classifier with chain-of-thought reasoning, bounded attachment names and raw excerpts. Enable **Automatic selection privacy mode** to keep note excerpts, heading outlines, recent chat topic tags and filenames out of the on-device classifier. It still reads your request, locally on this Mac, so it can judge the task; the chosen assistant receives your full request as usual. Use **Automatic selection priority** (**Cost**, **Balanced** or **Intelligence**) to tune how strongly selection favours free/low-cost tiers versus frontier capability, and **Show automatic selection details** to inspect the top three candidate models and their scores under each reply. If local selection is unavailable or times out, OWLA uses task-aware heuristic fallback and shows a one-time notice. To tune the routing rules, copy `assets/routing-calibration.json` from the repository into OWLA’s private storage folder for the vault and run **Reload automatic selection calibration**; the notice shows the exact path. Click the automatic selection text to choose a model and reasoning effort for one message; type any part of a provider, model or effort (for example `sonnet high`) to filter the list. The next message after that returns to automatic selection. Turn the setting off to restore manual selection. [OpenAI model guidance](https://learn.chatgpt.com/docs/models)

**Local task router (new in 5.0).** A small classifier is built into the plugin, with no model download. It was trained on synthetic English and German prompts; no vault or chat content was used. When its confidence is at least 0.65, which is about 80% of requests, it decides the task type itself; below that, fixed local rules and Apple’s on-device model decide as before. **Thorough automatic selection** skips it. Scored on 108 English and German prompts that were held back from training:

| Measure | Before the router | With the router |
| --- | --- | --- |
| Task type right, macOS with Apple’s on-device model | 65.7% | 82.4% |
| Task type right, without the on-device model | 50.0% | 80.6% |
| German prompts right, macOS | 52.4% | 76.2% |
| Edit requests missed (of 26), macOS | 9 | 4 |
| Tool decision right, macOS | 83.3% | 88.0% |

The on-device classifier runs on your own Mac through Apple’s Foundation Models CLI, never in the cloud. It receives your prompt text, and a small inventory of your workspace: the kind, file extension, size and page numbers of what you attached, the headings of the open note, and topic words from the recent chat. If the open note has no headings, it receives the note’s first 600 characters instead. **Thorough automatic selection** adds attachment names, the start of the open note and up to 1,200 characters of the last messages. **Automatic selection privacy mode** leaves out headings, note text, chat text and names. Image data and the contents of attached files are never part of that request. OpenAI’s model guidance is used for Codex; for OpenCode, whose models come from many providers with no published roles, the router only weighs what OpenCode itself reports, and never assumes a quality the catalogue does not state.

## How it works

### What happens when you send a message

1. **Context.** OWLA collects the note you are looking at, including unsaved text, the cursor position or selected passage, and a short summary of that note (its properties, outline, outgoing links and the paths of notes that link to it, never from excluded folders). It also adds any images, PDFs (with the page image of a highlighted PDF selection), notes and folders you attached, and the last exchanges of this chat. If notes the chat read earlier have changed, their paths are listed. OWLA’s own instructions and guides go along as well.
2. **The assistant starts.** If the selected provider is not already running, OWLA starts it in a private working directory of its own and asks for the model you chose, or the one the local router selected.
3. **The assistant works.** It reads and searches only through OWLA’s tools. It is never given a shell, a file path outside the vault, or your credentials.
4. **The answer streams back.** Text appears word by word while it is written, and the activity behind it opens from the **Thinking** or **Writing** status line. An ordinary note edit is applied provisionally and waits for your **Accept** or **Decline**. An edit that adds web content or plugin code is written only when you accept it.
5. **The assistant rests.** After the reply, OWLA reads the usage limits the provider reported. The process stays ready for a short time, so a follow-up starts faster, and then stops (see [What runs in the background](#what-runs-in-the-background)). The chat context is kept, so a later message continues in a new process.

### How the assistant reaches your vault

**With Codex**, OWLA starts the Codex CLI and talks to it over pipes with the official app-server protocol. The session runs with a read-only sandbox, approvals switched off, and Codex’s shell, code, MCP and multi-agent features disabled. It receives a fixed list of OWLA tools and nothing else.

**With OpenCode**, OWLA starts a private OpenCode server with a random password, in a private working directory that contains nothing of yours. OpenCode’s own shell, file editing, search, subagent and web-fetch tools are removed for that session and replaced with the same OWLA tools. The session rules deny everything that is not one of those tools, and inherited MCP servers are removed. The bundled Obsidian skills are registered as OpenCode skills, so the guidance is available in the same place on both providers.

**With Claude Code**, OWLA starts the installed CLI in headless mode and offers it the same vault tools through a private in-process MCP server. The CLI runs in safe mode with permissions set not to ask, and only OWLA's tools are allowed, so it cannot run commands, read files or write anything on its own.

**In every case** the assistant can only reach your vault by asking OWLA. OWLA applies the same path rules, excluded folders and vault-containment checks to every request, and every note change is proposed for review rather than written directly.

### What runs in the background

- An assistant process while you are typing, while a reply is running, and for a short time after. Codex, Gemini, OpenCode, Hermes Agent and Siri AI stop 90 seconds after their last use. An unsent draft counts as use until 20 seconds after you stop typing.
- After a chat reply from Claude Code, Codex or Gemini, the session stays open for up to five minutes so a follow-up can continue it. OWLA keeps at most two sessions per provider. Otherwise Claude Code runs only during a reply or a check.
- With **Vault upkeep** on, a local check about once a day, without a model.
- [Smart Assist](#smart-assist) can run after replies and when pending edit cards appear. OWLA keeps no background vault index and sends no telemetry.
- Outside your vault, OWLA keeps saved chats, pending review records, recovery snapshots (the original text and the text an accepted edit added), success and timing records for automatic selection (no note or chat text), and private working directories with small helper files. By default they are under `%LOCALAPPDATA%\OWLA Butler\vaults\<vault-id>\` on Windows and `~/Library/Application Support/OWLA Butler/vaults/<vault-id>/` on macOS. Review them before sharing, syncing or deleting them.
- The provider keeps its own application state, as it does in your terminal. OWLA reads or changes only a few parts of it: it reads Hermes' `config.yaml` and `.env` files and links or copies parts of the Hermes folder, links your Codex sign-in, and deletes its own Gemini conversations.

## Privacy, network access and files outside the vault

A short summary of who receives your data is in [PRIVACY.md](PRIVACY.md).

**This is a cloud-backed assistant.** Sending a message shares your current note snapshot (including unsaved text, unless you remove the **Open** card above the composer), selections, images, attachment references and bounded recent chat with the selected provider. The assistant can request allowed note text, document excerpts and PDF pages as needed. It does not upload the whole vault. Web search is on by default; queries can include supplied context. Disable it in settings when needed. To keep note text out of web addresses, OWLA limits which pages the assistant opens: Codex only pages that OpenAI's search index knows, Gemini only addresses you wrote in the chat. Claude Code, OpenCode and Hermes can search but not open a page. With Codex, provider processing, retention and account controls follow [OpenAI’s Codex data guidance](https://developers.openai.com/codex/security).

OWLA makes no separate telemetry or advertising requests. For Codex it explicitly disables optional analytics, feedback uploads and OpenTelemetry exporters for its own child process and checks the effective settings before starting a conversation. This does not disable the network traffic needed for Codex authentication, model discovery, quota reporting, inference and optional web search. Global Codex settings are left unchanged. For Claude Code, OWLA turns off error reports and self-updates for its own child process but keeps your own Claude Code telemetry setting, because Claude Code's telemetry switches also hide the live model list. OWLA also removes `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and the Bedrock and Vertex switches from that process, so replies use your Claude login. **Use sign-in from the environment** in the Claude tab passes `ANTHROPIC_API_KEY` and `CLAUDE_CODE_OAUTH_TOKEN` through unchanged; OWLA does not read or store them. For Gemini, OWLA starts `agy acp` with `--sandbox` and `--disable-telemetry`.

OWLA uses Node/Electron to check executable paths, launch the selected assistant directly with fixed arguments, and verify that note paths resolve inside the vault. The assistant cannot supply shell commands or access native files. The plugin reads note contents and applies approved edits through Obsidian’s API. Clipboard access is limited to an explicit copy action and attachments supplied in a paste event; OWLA does not inspect the clipboard in the background. Each assistant uses its own account, configuration and application files; OWLA links your Codex sign-in instead of copying it. For Hermes Agent, OWLA links your Hermes sign-in files, reads Hermes' `.env` file and keeps a filtered copy, which can contain API keys, in its data folder outside the vault. Where Windows does not allow links, it copies the sign-in files instead. OWLA deletes these copies when you disconnect Hermes or switch it off. Browser sign-in opens the URL returned by Codex. OWLA does not install or update Codex, OpenCode or other software.

With OpenCode, OWLA starts a private server with a random password and a workspace of its own, and replaces OpenCode's shell, file editing, search and subagent tools with OWLA's own. With Claude Code, OWLA runs the CLI headless in safe mode with only OWLA's tools allowed. In both cases the assistant cannot run commands or touch files on your computer, and the vault is reached only through the tools OWLA offers. None of these assistants gets the plugins or MCP servers you set up in it: Codex runs with them switched off in a private Codex home that links only your sign-in (so your global `AGENTS.md`, skills and config are not read), Claude Code runs in safe mode (also without your CLAUDE.md, skills and hooks), and OpenCode starts with a private configuration folder, so your global OpenCode configuration and Claude Code skills are not read. Hermes Agent runs with a private configuration folder too, so only its connected providers and OWLA's tools are available. Antigravity runs from a private working folder, and OWLA refuses to start it if Antigravity would read rules or settings (`AGENTS.md`, `GEMINI.md`, `.agents/`) from that folder or its parents. Antigravity still reads your own global Antigravity configuration; OWLA answers every permission request Antigravity makes and allows only OWLA's tools, web pages whose address you wrote in the chat when web search is on, and reads of the tool descriptions Antigravity caches for OWLA. Two of Antigravity's own tools run without a permission request, so OWLA cannot decline them: reading those cached tool descriptions, and web search. Your sign-ins and connected providers keep working; providers defined only in your global OpenCode configuration file are not available in OWLA.

OWLA writes saved chats, pending review journals and recovery snapshots **outside the vault**. A snapshot holds the note’s text before the edit and, once you accept, the text the edit added, so the edit can be undone after a restart; undoing it deletes that record. The files are by default under `%LOCALAPPDATA%\OWLA Butler\vaults\<vault-id>\` on Windows or `~/Library/Application Support/OWLA Butler/vaults/<vault-id>/` on macOS. Private per-vault working directories are also created there for ephemeral Codex, OpenCode, Claude Code, Hermes Agent and Antigravity sessions (`codex-session`, `opencode-session`, `claude-session`, `hermes-session`, `gemini-session`), next to `edit-backups` and `pending-edits.json`. OWLA recreates these folders whenever it starts an assistant or records an edit, so deleting them while OWLA is in use does not remove them for good.

A vault can instead keep a storage folder chosen by an earlier build. It is stored as `storageRoot` in the vault's `.obsidian/plugins/owla-butler/data.json`, has no field in the settings and stays in use until it is cleared; OWLA then creates `OWLA Butler/vaults/<vault-id>/` inside that folder. If a folder keeps coming back somewhere unexpected, such as in Downloads, quit Obsidian, set `"storageRoot": ""` in that file, reopen Obsidian and then delete the old folder. Move its `edit-backups` to the default location first if you may still want to undo those edits. Plugin preferences and the latest Vault upkeep result live in Obsidian’s plugin `data.json`. These files can contain note text: review them before sharing, syncing or deleting them. Each assistant may separately maintain its own diagnostic and application state; ephemeral agent conversations are requested by OWLA.

## Actual usage limits

Settings → OWLA Butler shows the usage limits reported by the selected provider: percentage used/remaining, reset times and any reported available reset count. For Codex these are the account quota windows; for OpenCode they are the plan meters and budgets it reports; for Claude Code they are the plan windows it reports. For Gemini they are the Antigravity quota windows that `agy usage` reports. Hermes Agent does not report its connected providers' limits over its control interface, so OWLA cannot show them; a reported limit is handled as an exhausted provider and automatic mode uses another provider or model until the limit resets. These are provider-reported limits, not a guessed message/token counter. The tracker refreshes after responses, when settings opens and with **Refresh usage**. It shows the report timestamp and preserves a clearly labelled last snapshot if refresh fails. Unavailable data stays unavailable rather than becoming “0% used.” No background polling, automatic purchases or reset redemption occur. [Codex quota protocol](https://developers.openai.com/codex/app-server).

### When a provider runs out of usage

If the assistant you are using reports that its usage limit is reached, OWLA explains it in the chat instead of failing silently. The provider order in **General** chooses what happens next: leave **Secondary provider** on **None** to be told instead of switched, or list the providers that should serve the next messages, in order, until the limit resets. On macOS 27, **Siri AI as global fallback** lets Siri AI answer once every other enabled provider is out of usage, also with Automatic selection. OWLA then switches back on its own as soon as the provider reports that the limit has reset, and your choice of provider in settings is never overwritten: the switch is temporary and is shown as such. If every connected provider is exhausted at once, the chat says so and lists each provider with its reset time.

### Developer mode

**Developer mode** in the **General** tab of settings unlocks tools for inspecting and improving OWLA. While it is on, OWLA records the current chat locally: every message, every tool call (the commands the assistant runs) with its arguments, result and duration, and events such as tool-budget stops, repeated calls, refused paths, context shortening, retries, quality escalations and exhausted providers. Recording is bounded (the latest 100 turns and 500 events) and stays in OWLA's private storage on this device; nothing is sent to a provider, and nothing new is recorded while the toggle is off.

With Developer mode on, the **General** tab also shows:

- **Developer session** — save the current chat with its recorded tool calls and events (also in the chat's options menu and the command palette), or download it as JSON. Saved sessions are listed with download and delete buttons; up to 10 are kept.
- **Diagnostics report** — download a JSON file with everything OWLA can currently see: enabled and disabled features, provider connections, versions and plans, provider-reported usage limits, model unavailability memory, saved chats, routing history with latencies, token estimates, performance percentiles, rule violations (unoffered tools, refused paths, budget stops, repeated calls) and data/token/quality-loss indicators (edit conflicts, shortened context, retries, escalations, empty replies). **Copy summary** puts a readable Markdown overview on the clipboard.
- **Clear developer data** — delete the recorded turns, events and saved developer sessions. Saved chats and notes are not affected.

Token counts in the report are estimates (~3.5 characters per token): providers do not report exact token counts to OWLA, while the usage-limit percentages are provider-reported. The assistants have no shell or file tools by design, so the recorded tool calls are the commands they ran; each provider's own session directory (listed in the report) holds the full raw transcripts.

## Edits and recovery

Ask OWLA to make the changes you want in the note. While the reply runs, proposed Markdown edits show as a preview in the editor; nothing is written yet. Once the reply finishes, OWLA applies each edit provisionally and shows one review card per edit, named by its note, with word-level differences and a coloured state (Pending, Applied, Declined, Failed, Out of date, Undone). An edit that adds a web image, HTML, a plugin’s code block or query, or a template is not applied yet, because an open note loads or runs such content at once. Its card says that it is not in the note yet, and **Accept** writes it. **Accept all** and **Decline all** handle several pending edits at once. **Accept all** leaves out edits and new notes that add web content, plugin code or hidden text; a notice names them, and you accept each on its own card. An accepted card keeps an **Undo** button. For an applied edit, **Accept** keeps the current text, **Decline** restores the previous snapshot, and **View diff** shows the exact Markdown additions and removals, with **Accept** and **Decline** below them. Vault sources in **Sources & activity** open the exact PDF page or note heading when OWLA has one. Change cards above **Sources & activity** show affected files and folders. Open an existing file, reveal a folder in File Explorer, or preview a new note draft. The composer unlocks after you decide on every pending group. Insert and append buttons also create provisional changes.

<p align="center">
  <img src="assets/screenshots/02-review.png" alt="A proposed note edit under review: the old budget lines struck through in red in the editor above the new table, with Accept, Decline and View diff in the chat" width="720">
</p>

Choose **Change…** on a card to say what should be different, for example "shorter, keep the table". OWLA puts the original text back, asks for a new version and shows it on a new card. If you stop the reply or no new version comes, the earlier edit returns to review. This works for one waiting Markdown edit or note draft at a time, not for drawings, canvases, bases, images or Quick Actions windows. If Obsidian closes before the reply ends, the note keeps its original text and the earlier edit is gone.

OWLA stores each pending decision and a private recovery snapshot before writing. Pending decisions return when you reopen the sidebar or restart Obsidian. Decline only restores a note that still matches the applied text. If you edit the note while deciding, you can accept the current text. Undo checks that the note still holds the accepted edit before restoring. It also works after a new chat or a restart: reopen the chat and choose **Undo** on the card, or use `/undo`, which names the newest accepted edit and asks first. If you changed the note since, OWLA asks and puts back only the edited passage, or refuses when it cannot find that passage exactly once. Snapshots hold the original text and the accepted change, and at most 20 entries within 5 MB are kept per vault, so older edits can no longer be undone. Notes renamed or moved since the edit cannot be undone after a restart. The pending record is capped at 10 MB. If you rename or move a note while its edit is being written or waits for review, the edit and its card follow the note.

Hidden/configuration files, excluded paths, traversal, symlinks escaping the vault and, on Windows, device names such as `NUL` or `CON.md` are denied. Configure excluded vault-relative folders in settings. Shell execution, native filesystem access, inherited MCP integrations/connectors and direct writes are disabled for OWLA sessions on every provider.

### Organize files and folders

Ask OWLA to move or rename files and folders. Open **Review paths** to see each old and new path, the folders to create, and Markdown notes whose links may change. **Accept** runs the batch through Obsidian’s file manager. **Undo move** on the accepted card, or `/undo`, moves everything back until you start a new chat or close the sidebar; notes you edited since keep the newer text, and Undo stops if something else now uses the old path. **Decline** clears the proposal. Organization always needs a path review, regardless of the Markdown Diff view setting. Related note changes, moves and deletions can appear in one review. Each note and deletion is approved individually, and a move batch retains its own approval. Related edits wait for approval before writing. A deletion stays blocked until its required changes are accepted and their paths exist. Proposed new notes always count as prerequisites for deletions in the same review. OWLA can also suggest deleting files and folders. Review the target, folder contents, and known backlinks, then choose **Move to trash** or **Decline**. The proposal stays in the open chat until you decide or close it.

Turn on **Automatically update internal links** in Obsidian’s Files and links settings to accept a batch. OWLA refuses conflicting, overlapping or excluded paths and batches that could update links in an excluded Markdown note. If relevant files or links changed after review, reopen the preview. OWLA records progress and backs up affected Markdown before applying. If a partial failure cannot be safely reversed, the chat shows the recovery record so you can inspect the paths before continuing.

For reviewed deletions, set **Deleted files** in Obsidian’s Files and links settings to a trash option. OWLA follows that choice and requires recoverable trash.

### Canvas, Bases and Excalidraw

With **Plugin Interconnectivity** on, OWLA works with Obsidian's **Canvas** and **Bases** core plugins and the **Excalidraw** community plugin when they are enabled in the vault. It can read, see and change canvases (`.canvas`), bases (`.base`) and Excalidraw drawings in every form the plugin opens (`.excalidraw.md`, `.excalidraw` and `.md` notes with `excalidraw-plugin` frontmatter), and create new ones. Every change is a proposal you accept or decline in chat, like a note edit; the split diff shows a drawing's changes as a list of shapes, texts and arrows.

- **Canvas** — OWLA reads every card, group and connection, and can look at the canvas as Obsidian draws it. For that picture the canvas is shown over the window for under a second and captured, which works even when Obsidian is in the background; Sources & activity notes each one. Excluded files are not shown in it, and proposed cards that would load web content are drawn as text. Turn **Background screenshots** off in settings to keep Canvas text-only.
- **Bases** — Obsidian's own Bases engine checks every base OWLA reads or proposes, reports formula and view errors, and shows the rows the base will list, without rows of excluded notes. While folders are excluded, a base whose formulas can read other notes is checked without listing rows. A proposal with an error is not staged.
- **Excalidraw** — OWLA reads shapes, text, arrows and frames, and sees the drawing as Excalidraw renders it. Freehand handwriting is summarised as located ink clusters, and a clean-up can remove a cluster or all ink in one step. New shapes, texts, arrows and frames are created by Excalidraw's own scripting API.

Pictures go to the selected provider like an attached image; automatic selection picks a model that can read images.

### Companion plugins

Turn on **Plugin Interconnectivity** in OWLA settings to use **Nicons 1.4.6+**, **Pinup 1.0.5+**, and **Folder and Graphs Plus 4.4.4+** enabled in the same vault. The setting starts off and is saved per vault. Ask OWLA to find an icon and change or clear a file or folder icon override, pin or unpin a file or folder, or configure supported options in the bundled Folder2Graph graph. Graph options include folder and heading visibility, descendant weighting, and default node colours. OWLA stages changes for your review before applying them.

OWLA shows each plugin proposal with its current and proposed value in the existing review. Use **Accept** or **Decline** for each change. Note changes and deletion dependencies keep their own approvals in the same review. Request icon and pin changes for an existing path after any move or deletion affecting that path has been resolved.

The integration uses versioned Obsidian workspace events inside the vault. OWLA sends the assistant the scoped option values and icon names it requests for the conversation. Plugin writes happen locally after approval, using the companion plugin’s existing save and refresh code. Turning the setting off discards unapproved plugin proposals.

## Chat and resources

**New chat** starts over at once; chats save themselves to history. It asks first only when a reply is running or an unsent draft or attachments would be cleared, or when **Keep chat history** is off. Chats save themselves to **Chat history**, where you can search, open, rename, delete one or delete all (after a confirmation). Saves include the source note path used to resolve relative links, up to 200 messages, attachment references and read-only edit cards; at most 500 saves (see [Chat history](#chat-history)). Runtime chat context uses up to six recent exchanges / 64,000 text characters and the two most recent images; shortening is announced. Recent PDF-page/selection/attached-note context and images stay in memory for follow-up questions across backend shutdowns, so you do not need to attach them again. Raw attachments are excluded from saved-chat files; quoted material in the saved answer remains ordinary chat text.

Saved chats and recovery files live under `<storage>/vaults/<vault-id>/`. Earlier storage and recovery files are preserved during migration. A chosen folder can be synced by other software. Each provider manages its own authentication and application state; OWLA uses ephemeral agent conversations.

OWLA downloads no models, programs or OCR software and runs no Ollama server. On a Mac with Xcode or its command line tools, it compiles two small helpers from source code included in the plugin, when they are first needed, and keeps them in its folders outside the vault. One reads handwriting in canvases and drawings with macOS Vision, the other reads the context size of Apple’s on-device model. Without those tools, OWLA skips the handwriting text and assumes the smallest context size. Typing in the focused composer starts the selected assistant after a short debounce. With automatic selection on a Mac, typing also loads Apple’s on-device model with a tiny local request (at most once every 45 seconds), so selection on Send runs warm. Clear-cut requests skip the on-device model entirely. A process that is no longer needed (20 seconds without input, a cleared draft, a finished reply, or when you leave the window or close the sidebar) stops 90 seconds later, or after up to five minutes when it holds a session for a follow-up. Sending takes over the warm startup if it is still running. When the process has stopped, the next message restores recent chat context in a new one; no new chat or manual reconnect is needed. Stop, disabling the plugin and closing the chat terminate or interrupt only OWLA-owned work; your terminal or desktop sessions of either provider are left running.

## Skills and verification

Original Obsidian Markdown, Bases and JSON Canvas skills, all references and licence are bundled. OWLA also includes guidance for Mermaid diagrams and native note formatting, including coloured highlights, and a formatting and layout guide (images side by side, image sizes, callouts, professional structure) used when you ask to improve how a note looks. OWLA PDF, MathJax and image/transcription guidance is also retained and available through read_reference. These are instructions, not model training. Codex reads them through the read_reference tool; OpenCode receives the same content as registered skills, and Claude Code receives the same content through the bundled tools, so every provider works from identical guidance.

See audits/1.0.0/CAPABILITY-CHECKLIST.md and TESTING.md for the eight requested checks, real question results and limits. AUDIT.md and audits/1.0.1/RELEASE-CANDIDATE.md identify the candidate and release gate.

## Examples

- “Compare my biology notes with Exam Plan; cite the exact paths and separate evidence from your suggested schedule.”
- “What information is missing from this note? Don’t invent it.”
- “Which project notes have I not touched since summer?”
- “Improve this paragraph without changing its citation keys, links or meaning.”
- Attach an equation: “Transcribe this faithfully and prepare an insertion below Worked example.”
- Attach a PDF page: “Summarise this page with its filename and page reference.”
- “Check the official documentation for current Obsidian callout syntax and link the source.”

## Update, stop and uninstall

Disable OWLA, copy updated packaged files into the existing plugin folder, preserve `data.json`, then re-enable. For earlier local-inference development builds → 1.0, settings migrate to Codex and retain exclusions/storage; local-model configuration is removed. From 3.0 the chosen provider, its executable, its model and the exhaustion fallback are kept, and each provider keeps its own model and reasoning effort. Original backups and saved work are preserved.

Stop cancels the request. Disconnect is also available in settings. To uninstall, first disconnect Hermes in its settings tab if you use it, so that OWLA deletes its copy of your Hermes keys. Then disable and remove the plugin folder. Keep or separately remove external saved chats/recovery files after reviewing them. If you removed the plugin while Hermes was still connected, delete `hermes-private` and `smart-assist/hermes-private` in the vault's OWLA folder, which can still hold a copy of your API keys. OWLA 3.6.0 used a `Hermes Private` folder directly in the OWLA Butler folder; delete it too if it is there. OWLA does not uninstall Codex, Claude Code, Antigravity, OpenCode, Hermes Agent or Apple's `fm` tool, erase their logins or change their global configuration.

### Switch developer builds

In GitHub developer builds, open **Settings → OWLA Butler → Updates** to request the public release list from GitHub. There are no scheduled checks. Choose a developer tag, read its release notes and confirm the update or rollback. Finish running tasks and resolve pending edits first. OWLA checks again after download and never queues an install.

The updater downloads only this repository's three plugin files from GitHub. It verifies the published SHA-256 digests, plugin ID, base version and Obsidian compatibility before replacing files and reloading OWLA. It keeps temporary backups until reload succeeds and attempts to restore them on failure. If recovery fails, follow the notice or reinstall manually below. Use a regular plugin directory inside a local vault.

The installer leaves settings and chats in place. Back up before downgrading, since older versions can interpret newer data differently. Builds without this tab require manual installation to switch back. Local builds without a release tag show the base version and an Install action.

## Install the dev version

Dev builds are published as GitHub Releases marked **Pre-release**, tagged `<version>-dev` (for example `3.8.0-dev`). A dev build carries everything on `main`, including changes not yet in a stable release, under either the latest stable version or the next version before it is released. They are for testing only and are never offered through Obsidian's Community plugins. Try them in a disposable or backed-up vault.

1. Open the repository's [Releases page](https://github.com/pilafdob/owla-butler/releases) and pick the newest release labelled **Pre-release**.
2. Under **Assets**, download `main.js`, `manifest.json` and `styles.css`.
3. In Obsidian, disable OWLA Butler (Settings → Community plugins).
4. Copy the three files into `<vault>/.obsidian/plugins/owla-butler/`, replacing the existing ones. Create the folder if OWLA is not installed yet. Keep the existing `data.json`, which holds your settings. The `.obsidian` folder is hidden by default; on macOS press Cmd+Shift+. in Finder to show it.
5. Re-enable OWLA Butler, or restart Obsidian.

To go back to the stable version, install the latest non-pre-release from the same page in the same way, or reinstall OWLA through Community plugins.

## Development

New features and fixes are developed on `main`, directly or on short-lived branches merged through pull requests (see [Branches](#branches)).

```sh
npm ci
npm run check
npm run lint
npm test
npm run build
npm run check:release
node scripts/package.mjs
```

The generated ZIP includes an `owla-butler/` root, required plugin files, guides, skills and licences. The three Community installation files also contain the icon, skills/references and required licence notices. See [CONTRIBUTING.md](CONTRIBUTING.md) for checks, [CHANGELOG.md](CHANGELOG.md) for changes and [COMMUNITY-RELEASE.md](COMMUNITY-RELEASE.md) for the maintainer submission checklist. Starting with 1.0.1, GitHub release attachments contain only the three files Obsidian installs. The optional ZIP and checksum list are stored separately with the release workflow run; you can also generate them locally with the commands above.

### Branches

`main` is the development and stable line; releases are tagged on it. Feature branches are merged into `main` through a pull request and then deleted. `Developer-Prerelease` receives merges from `main` and is never merged back: it carries the same features as `main` plus dev flags (such as the Developer mode tooling described above), and dev prereleases are built from it. See [CONTRIBUTING.md](CONTRIBUTING.md#branches).

## Licence and credits

OWLA Butler: [MIT](LICENSE). The bird icon is from [Phosphor Icons](https://github.com/phosphor-icons/core) (MIT). The original Obsidian Markdown, Bases and Canvas skills are from [Steph Ango’s Obsidian Skills](https://github.com/kepano/obsidian-skills) (MIT). Reviewed diffs use [jsdiff](https://github.com/kpdecker/jsdiff) (BSD-3-Clause). Complete notices are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), the assets folder and the built plugin. Obsidian and Codex are separate products with their own terms.


### Attachments and experimental editor diff

Right-click a folder or a multi-file selection in the File Explorer and choose **Add folder to OWLA chat** or **Add files to OWLA chat**. A folder appears as one attachment. Codex can list it or search allowed notes within it and its subfolders. You can also drop multiple files from Obsidian, Finder, Windows Explorer or a Linux file manager into chat.

Drop files into chat or use **+ → Attach file**. PDFs and vault folders appear immediately as references. OWLA prepares images and converts other documents locally. PNG/JPEG/WebP images are resized on every system, including images over 10 MB. Windows and Linux use browser image decoding for other image formats; macOS also uses native conversion for formats such as HEIC, TIFF and BMP. Whole-PDF attachments also accept larger PDFs.

Word DOCX, PowerPoint PPTX, Excel XLSX and OpenDocument files provide extracted text. On macOS, Pages, Keynote and Numbers use an installed Apple app to export a temporary copy to Office format. macOS may request Automation permission. The original file is never opened for conversion. Temporary copies and exports are deleted afterward. If full extraction fails, an embedded or Quick Look preview is labelled **Preview only**. Unsupported files stay attached with **Content unavailable**, so the assistant can explain the limitation. Audio, video and arbitrary binary formats do not gain full understanding from an attachment alone.

Extraction retains paragraph, slide and sheet source names. It does not preserve every diagram, chart or page layout. Text is bounded and explicitly labelled when shortened. Large originals are converted locally. The assistant can request the prepared text when needed. Screenshots and document previews use the provider's image input.

Choose **Highlights in editor**, **None** or **Split diff view** in the Diff view setting. Highlights in editor shows temporary subtle green additions and red removed-text blocks in the Markdown editor. Split diff view opens the same source diff as View diff in a normal Obsidian split to the right of the note. When it opens, the diff and the note both scroll to the first change; clicking any diff line scrolls the note to that line. Scrolling never moves the cursor. Accept and Decline in chat decide the whole batch, and resolving the last pending edit closes the diff pane. The overlay uses theme colors, clears on Accept/Decline, and hides when the pending text changes. It never writes markers into the Markdown. Source View diff remains available in chat.

Ask OWLA to create a note from the conversation. If you leave the location unspecified, OWLA follows Obsidian’s new-note location setting. You can also name an existing folder or request the vault root. Use **View diff** to review the draft, then **Accept** to create it or **Decline** to discard it. Existing files are protected.

### PDFs

Attach or drop a PDF to give the assistant access to the whole document. Each PDF appears as a file chip. The assistant can search the PDF’s text layer, read page ranges or request a rendered image of a scan or diagram. For a single page, use **Add page to OWLA** in the PDF viewer or include a reference such as `[[Books/Study.pdf#page=3]]`. OCR uses the provider’s visual input and leaves the PDF unchanged.

Right-click a PDF page in the Obsidian viewer to add it to OWLA, copy its page link, add highlighted text with its page (**Add selection to OWLA**), or copy selected text. These actions also work in popout windows. This plugin menu provides those actions for PDF pages. The ordinary PDF toolbar remains available.

PDF comments follow a stricter review path than Markdown. Suggested comments are grouped per PDF and shown with page numbers. Review and accept them to create a separate annotated copy, or Decline to discard them. No PDF annotations are applied before acceptance. The source bytes are checked again before saving. Resolve PDF proposals before sending the next message. Annotation proposals stay in memory until resolved or the plugin is unloaded. Comments use standard PDF text annotations. They do not yet support arbitrary ink drawings, redactions or editing PDF text.

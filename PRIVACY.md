# Privacy notice

Effective date: December 24, 2026

OWLA Butler is a free, open-source Obsidian plugin. It runs entirely on your computer. **The developer of OWLA Butler does not collect, receive, store or sell any personal data from you.** There is no OWLA account, no OWLA server, no telemetry, no analytics and no advertising.

This notice explains where your data does go when you use OWLA, so you can decide what to share. The technical details, including exactly what is sent with each message, are in the README section [Privacy, network access and files outside the vault](README.md#privacy-network-access-and-files-outside-the-vault).

## What leaves your computer

OWLA is a cloud-backed assistant. When you press **Send**, OWLA passes the following to the assistant you selected (Codex, Claude Code, Gemini, OpenCode or Hermes Agent, or Siri AI on macOS 27):

- your message;
- the note you are looking at, including unsaved text and your selection, and a short summary of it (properties, outline and links), unless you remove its card above the composer;
- the images, PDFs, notes and folders you attached;
- the last exchanges of the current chat;
- note text, document excerpts and PDF pages the assistant asks for through OWLA's tools while answering, never from excluded folders.

With **Automatic model and reasoning effort** on, OWLA picks the assistant from the ones you switched on. If the chosen model fails or gives a thin answer, OWLA can send the same message and context to another of them.

OWLA does not upload your whole vault. Smart Assist can make separate requests without pressing **Send**. If web search is on (it is by default), the assistant's search queries can include that context. OWLA limits which web pages the assistant can open: with Codex, pages that OpenAI's search index knows; with Gemini, addresses you wrote in the chat; with Claude Code, OpenCode and Hermes, none, only search. You can turn web search off in settings.

**Image search** is off by default. When you turn it on and the assistant searches for images, OWLA sends the search terms from your computer to [Openverse](https://openverse.org) (run by WordPress.org, [privacy policy](https://wordpress.org/about/privacy/)) and [Wikimedia Commons](https://commons.wikimedia.org) (run by the Wikimedia Foundation, [privacy policy](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy)), and downloads the chosen image from them. Both services receive your IP address and the search terms, which the assistant writes and which can be based on your notes and chat. No other service is contacted, no cookies are sent, and the downloaded image stays in memory until you accept it.

## Smart Assist

Smart Assist is on by default. Disable it or individual features under **Settings → OWLA Butler → Smart Assist Features**. By default, Smart Assist uses only the Apple on-device model where available, including for tag suggestions and Quick Actions. If you choose a Smart Assist provider, it handles all Smart Assist model requests, even on supported Macs.

If you choose a provider, it can receive bounded reply text for the TL;DR, your first request and the start of the reply for chat titles, and the note's path with excerpts of the changed text when review cards appear, including restored pending changes. Note suggestions send the open note's title and first 4,000 characters. Editor Quick Actions can send a section, selection or note text, including unsaved edits. **Automatic** chooses among compatible connected providers. Their terms and usage limits apply. Smart Assist has no vault tools or web search, never uses Private Cloud Compute and does not add requests to chat history.

## Vault upkeep

Vault upkeep is off by default. Its check runs on your computer without a model and skips excluded folders. **Run /upkeep** sends the report, which contains note paths, link targets and tags, to the assistant you use. The latest result is stored in the plugin's `data.json` inside your vault, so it syncs if you sync that folder.

## Follow-up messages

After a reply from Claude Code, Codex or Gemini, the provider's session stays open for up to five minutes so your next message in that chat can continue it. OWLA saves no copy of it. Claude Code and Codex hold it in memory only. Antigravity (Gemini) saves its own conversation file, as it does for every OWLA message, and OWLA deletes that when the process ends.

## Who receives it

The assistant you choose sends your data to its own service, under your account with that service and under its terms and privacy policy, not OWLA's:

- **Codex:** OpenAI. See [OpenAI's Codex data guidance](https://developers.openai.com/codex/security).
- **Claude Code:** Anthropic.
- **Gemini:** Google, through the Antigravity CLI, under the [Antigravity terms](https://antigravity.google/terms). Unless you turn it off in Antigravity, Google may use these conversations, including the note content you send, to improve its products and models. Antigravity also saves each conversation on your computer; OWLA deletes its own Gemini conversations and their transcripts from that history when Gemini rests; a short title or summary can remain in Antigravity's summary index. Gemini's web search is not covered by OWLA's web search switch.
- **OpenCode:** the model providers you connected in OpenCode.
- **Hermes Agent:** the providers you connected in Hermes Agent.
- **Siri AI:** Apple, through Private Cloud Compute.

These services may process data outside your country, including in the United States. What they keep, for how long, and whether it is used for training depends on your account and plan with them. Check their settings and policies before sending sensitive notes.

## What stays on your computer

- **Automatic model selection** (macOS) runs on your Mac with Apple's on-device model. Its request is not sent to the cloud.
- **Saved chats, pending review records, recovery snapshots and working folders** are stored outside your vault, under `~/Library/Application Support/OWLA Butler/vaults/<vault-id>/` on macOS, `%LOCALAPPDATA%\OWLA Butler\vaults\<vault-id>\` on Windows and `~/.local/share/OWLA Butler/vaults/<vault-id>/` on Linux (or under `XDG_DATA_HOME`). **Settings** are stored in the vault's `.obsidian/plugins/owla-butler/data.json`. These files can contain note text; review them before sharing or syncing them, and delete them to remove the data.
- **Recovery snapshots** hold a note's text from before an edit and, once you accept, the text the edit added, so you can undo it after a restart. OWLA keeps at most 20 of them within 5 MB per vault and deletes the oldest first. Undoing an accepted edit deletes its record. Deleting a chat does not delete them.
- **Automatic selection records** note which models worked and how long they took in this vault. They hold no note or chat text.
- **Sign-ins.** Codex, Claude Code, OpenCode and Antigravity use their own sign-ins, which OWLA does not copy. For Codex, OWLA places a link to your sign-in file in a folder of its own.
- **Hermes Agent is a legacy provider.** After OWLA 5.0, OWLA's connection to Hermes Agent gets no more updates, and that includes security fixes. Security holes found later will stay open, which puts the note content and the key copy described next at growing risk. Disconnect Hermes if you do not need it.
- **Hermes Agent sign-ins.** When you connect Hermes, OWLA links your Hermes sign-in files. It also reads Hermes' `.env` file and keeps a filtered copy, which can contain your providers' API keys, in the vault's OWLA folder named above: in `hermes-private` for chat and `smart-assist/hermes-private` for Smart Assist. Where Windows does not allow links, OWLA copies the sign-in files there too. OWLA uses these copies only to run Hermes on your computer. It deletes them when you disconnect Hermes, switch it off, or a first connection fails, and deletes any that are left at the next start. If a copy cannot be deleted, a notice names it. Connecting again makes new copies. After a disconnect, the links to your own sign-in files and OWLA's private Hermes sessions and logs stay. Removing the plugin while Hermes is still connected also leaves the copies; the README's uninstall steps say how to avoid that.
- **Helper programs on a Mac.** With Xcode or its command line tools installed, OWLA compiles two small programs from source code included in the plugin, when they are first needed, and keeps them in its folders outside the vault. One reads handwriting in canvases and drawings, the other reads the context size of Apple's on-device model. Both run on your Mac and nothing is downloaded.

## Your choices and rights

Because the developer holds no data about you, there is nothing for the developer to access, correct or delete. To control the data a provider holds, use that provider's account settings or contact the provider. If you are in the EU or EEA, you can exercise your GDPR rights with each provider directly.

You can limit what OWLA shares by excluding folders in settings, turning off web search, turning on **Automatic selection privacy mode**, and not attaching sensitive files.

## Children

OWLA is a developer and productivity tool and is not directed at children. The assistant services have their own minimum age requirements.

## Changes

If OWLA's data handling changes, this notice and the README are updated in the same release, and the effective date above changes.

## Contact

Questions about this notice: open an issue at [github.com/pilafdob/owla-butler/issues](https://github.com/pilafdob/owla-butler/issues). Report security problems privately as described in [SECURITY.md](SECURITY.md).

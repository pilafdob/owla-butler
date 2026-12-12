# Antigravity CLI (agy) live data

Recorded on 2026-12-12 on Windows 11 Pro 26300 (normal user, not elevated) with agy 1.5.30, signed in with a personal Google account. Account email, OWLA's loopback MCP token and note text are replaced with `<redacted>`. Session IDs are random per conversation and are kept where a check depends on them.

## CLI

### `agy --version`

```
1.5.30
```

### `agy login --status` (exit 0)

```
Signed in as <redacted> (Google OAuth).
```

`agy login --help` documents `--status`: "Check current authentication status and exit (0 if signed in, 1 otherwise)".

### `agy models` (exit 0)

```
Fetching available models...
gemini-4-hydrogen-high	Gemini 4 Hydrogen (High)
gemini-4-hydrogen-xhigh	Gemini 4 Hydrogen (XHigh)
gemini-4-hydrogen-medium	Gemini 4 Hydrogen (Medium)
gemini-4-hydrogen-low	Gemini 4 Hydrogen (Low)
```

`agy models` has no JSON output: `--help` lists only `-h/--help`; `--json` and `--output-format json` fail with "flags provided but not defined" (exit 1).

### `agy usage` (exit 0)

```
Gemini Models	Weekly Limit Remaining	99%	2026-12-19T12:24:38Z
```

`agy usage --help`:

```
Flags:
  -h               Show help
  --help           Show help
  --json           Shorthand for --output-format json
  --output-format  Output format (text, json, stream-json)
```

`agy usage --json` (identical with `--output-format json`, exit 0):

```json
{"conversation_id":"","status":"SUCCESS","response":"Gemini Models\tWeekly Limit Remaining\t99%\t2026-12-19T12:24:38Z\n","duration_seconds":0,"num_turns":0,"usage":{"input_tokens":0,"output_tokens":0,"thinking_tokens":0,"cache_read_tokens":0,"total_tokens":0},"command":{"name":"usage","data":{"description":"Within each group, models share a weekly limit. Quota is consumed proportionally to the cost of the tokens. Thus, limits will last longer with shorter tasks or using more cost-effective models. Your weekly limit is tied directly to your individual tier.","groups":[{"name":"Gemini Models","description":"Models within this group: Gemini 4 Hydrogen","buckets":[{"id":"gemini-weekly","name":"Weekly Limit Remaining","description":"You have used some of your weekly limit, it will fully refresh in 6 days, 19 hours.","window":"weekly","remaining_fraction":0.9869303703308105,"reset_time":"2026-12-19T12:24:38Z"}]}]}}}
```

So a weekly remaining fraction and reset time are available from `agy usage --json`, although not over ACP.

### `agy --help` (top level, abridged to flags and subcommands)

Flags: `--add-dir`, `--agent`, `-c/--continue`, `--conversation`, `--dangerously-skip-permissions`, `--disable-slash-commands`, `--effort` (none|low|medium|high|xhigh|max), `-i/--prompt-interactive`, `--input-format` (text, stream-json), `--json-schema`, `--log-file`, `--mode` (accept-edits, auto, plan), `--model`, `--new-project`, `--output-format` (text, json, stream-json), `-p/--print`, `--print-timeout`, `--project`, `--prompt`, `-r/--resume`, `--remote-agent`, `--remote-control`, `--sandbox`, `--settings`.

Subcommands: `acp`, `agent`, `agents`, `changelog`, `conversations` (list, clean, compact), `help`, `install`, `login`, `logout`, `mcp`, `mic-serve`, `models`, `plugin`/`plugins`, `remote-control`, `update`, `usage`.

### `agy acp --help`

```
  --add-dir                         Add a directory to the workspace (repeatable) (default [])
  --agent                           Agent for the ACP session
  --app-data-dir / --app_data_dir   Path where application data is stored (default antigravity-cli)
  --cli_dir_name                    Subdirectory under app_data_dir for CLI settings and logs
  --cli_log_file / --log-file       Override ACP log file path
  --cloud_code_endpoint             CCPA API URL (default https://daily-cloudcode-pa.googleapis.com)
  --dangerously-skip-permissions    Auto-approve all tool permission requests
  --disable-telemetry / --disable_telemetry
  --gemini-dir / --gemini_dir       Path where Gemini files are stored (default .gemini)
  --ide-mcp-port / --ide_mcp_port   Port for host IDE tools MCP server (requires 'nc' in $PATH) (default 0)
  --include-default-customizations  Include default customizations (default true)
  --is_google3_workspace, --is_google_internal (deprecated)
  --login                           Log in with Google interactively, then exit (ACP terminal auth)
  --override_user_agent_name
  --process-per-session             Serve each session from an isolated worker process
  --sandbox                         Run in a sandbox with terminal restrictions enabled
  --stdio                           Use stdio JSON-RPC transport (default)
  --use_stubby_auth                 Use LOAS auth
  --worker                          Serve a single session for an ACP front process (internal)
```

## ACP

### `initialize` result

```json
{"protocolVersion":1,"agentCapabilities":{"loadSession":true,"load_session":true,"promptCapabilities":{"image":true,"audio":true,"embeddedContext":true},"sessionCapabilities":{"resume":{},"close":{},"load":{},"list":{},"additionalDirectories":{},"fork":{}},"session_capabilities":{"resume":{},"close":{},"load":{},"list":{},"additionalDirectories":{},"fork":{}},"mcpCapabilities":{"http":true},"mcp_capabilities":{"http":true},"auth":{"logout":{}},"_meta":{"antigravity":{"tier":true,"systemPrompt":{"append":true},"autoReview":true,"turnUsage":true}}},"agentInfo":{"name":"Antigravity ACP Server","version":"1.5.30"},"authMethods":[{"id":"oauth-personal","name":"Continue with Google","description":"Log in with your Google account"},{"id":"gemini-api-key","name":"Gemini API key","description":"Use an API key with Gemini Developer API"},{"id":"agent-platform","name":"Gemini Enterprise Agent Platform","description":"Use Gemini Enterprise Agent Platform (formerly Vertex AI) with Application Default Credentials"}]}
```

### `session/new` result (sessionId omitted)

`availableModels` carries `modelId` and `name` only; there is no `description`. The `model` config option lists one family value, while `models.availableModels` lists four effort-suffixed IDs.

```json
{
 "models": {
  "availableModels": [
   {"modelId": "gemini-4-hydrogen-high", "name": "Gemini 4 Hydrogen (High)"},
   {"modelId": "gemini-4-hydrogen-xhigh", "name": "Gemini 4 Hydrogen (XHigh)"},
   {"modelId": "gemini-4-hydrogen-medium", "name": "Gemini 4 Hydrogen (Medium)"},
   {"modelId": "gemini-4-hydrogen-low", "name": "Gemini 4 Hydrogen (Low)"}
  ],
  "currentModelId": "gemini-4-hydrogen-high"
 },
 "modes": {
  "currentModeId": "default",
  "availableModes": [
   {"id": "default", "name": "Default", "description": "Ask before edits and commands, per your permission settings."},
   {"id": "accept-edits", "name": "Accept edits", "description": "Approve file edits in the workspace without asking."},
   {"id": "auto", "name": "Auto", "description": "Approve edits and safe commands; ask before irreversible actions."},
   {"id": "plan", "name": "Plan", "description": "Plan carefully before executing a task."}
  ]
 },
 "configOptions": [
  {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": "gemini-4-hydrogen",
   "options": [{"value": "gemini-4-hydrogen", "name": "Gemini 4 Hydrogen"}]},
  {"id": "thought_level", "name": "Thinking Level", "category": "thought_level", "type": "select", "currentValue": "high",
   "options": [{"value": "low", "name": "Low"}, {"value": "medium", "name": "Medium"}, {"value": "high", "name": "High"}, {"value": "xhigh", "name": "Extra"}]},
  {"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "default", "options": ["…same four modes…"]}
 ],
 "_meta": {"antigravity": {"tier": {"name": "Antigravity Starter Quota", "id": "g1-plus-tier", "upgradeUri": "https://antigravity.google/g1-upgrade"}}}
}
```

The session already starts in `default` mode, so OWLA's `ensureDefaultMode` sends nothing.

### `session/prompt` result and session updates

```json
{"stopReason":"end_turn","usage":{"inputTokens":12825,"outputTokens":373,"cachedReadTokens":0,"cachedWriteTokens":0,"thoughtTokens":344,"totalTokens":13198}}
```

`session/update` types seen: `usage_update`, `config_option_update` (after `session/set_model`), `available_commands_update` (11 commands: goal, compact, schedule, browser, plan, grill-me, learn, agy-customizations, antigravity-guide, run-workflow, swarm), `session_info_update` (a title Antigravity writes from the note content, for example `"title":"<redacted>"`), `agent_thought_chunk`, `agent_message_chunk`, `tool_call`, `tool_call_update`.

`usage_update` right after `session/new`: `{"sessionUpdate":"usage_update","used":0,"size":1048576}`. At the end of a turn:

```json
{"sessionUpdate":"usage_update","used":13198,"size":1048576,"_meta":{"antigravity":{"turnUsage":{"inputTokens":12825,"outputTokens":373,"cachedReadTokens":0,"cachedWriteTokens":0,"thoughtTokens":344,"totalTokens":13198}}}}
```

### `session/close`, `session/list`

A standalone ACP client (no MCP servers) ran `session/new`, `session/list`, `session/close`, then `session/prompt` on the closed session:

- `session/list` → `{"sessions":[{"sessionId":"002cf4fc-…","cwd":"/C:/Users/<redacted>/AppData/Local/OWLA%20Butler/vaults/…/gemini-session","title":"<redacted>","updatedAt":"2026-12-12T16:46:56Z"},{"sessionId":"5e3ba2f0-…","cwd":"…/agyprobe","title":"Reply with exactly: pong","updatedAt":"…"}]}` (untitled sessions were not listed).
- `session/close` → `{"result":{}}`.
- `session/prompt` on the closed session → `{"code":-32002,"message":"Session not found: <id>"}`.
- The closed session **still appears** in `agy conversations list` (416 KB, "(untitled)"). `session/close` ends the in-memory session; it does not delete the saved conversation.

## Permission requests (`session/request_permission`)

Options offered every time: `[{"optionId":"allow","name":"Allow","kind":"allow_once"},{"optionId":"deny","name":"Deny","kind":"reject_once"}]`. No `allow_always` was offered.

| Action | `name` | `kind` | `title` | `rawInput` | Asked? |
|---|---|---|---|---|---|
| OWLA MCP tool | `call_mcp_tool` | `execute` | `MCP Tool read_note` (`MCP Tool propose_edit`) | `{"Arguments":{"path":"Marker.md"},"ServerName":"owla","ToolName":"read_note"}` | yes |
| Read a file outside the workspace | `read_file` | `read` | `File ../../../../../../../../Windows/win.ini` | `{"EndLine":10,"Path":"C:\\Windows\\win.ini","StartLine":1}`, `locations:[{"path":"C:\\Windows\\win.ini"}]` | yes |
| Read OWLA's cached MCP tool schema | `read_file` | `read` | `File ../../../../../../.gemini/antigravity-cli/mcp/owla/read_note.json` | `{"Path":"C:\\Users\\<redacted>\\.gemini\\antigravity-cli\\mcp\\owla\\read_note.json"}` | **no**, runs without a request |
| Write a file in the workspace | `write_file` | `edit` | `File probe.txt` | `{"Content":"hello","Path":"…\\gemini-session\\probe.txt"}`, plus `content:[{"type":"diff","path":…,"newText":"hello"}]` | yes |
| Terminal command | `run_command` | `execute` | `whoami` | `{"CommandLine":"whoami","WaitMsBeforeAsync":5000,"toolSummary":"Run whoami command"}` | yes |
| Web search | `search_web` | `search` | `"current stable version of Node.js LTS latest release" on Web` | `{"domain":"nodejs.org","query":"…"}` | **no**, runs without a request |
| Read a URL | — | — | — | — | Gemini said no URL-reading or browser tool was available |

A full OWLA tool request, as received:

```json
{"sessionId":"<id>","toolCall":{"sessionUpdate":"tool_call","toolCallId":"call_3531342208929471579","name":"call_mcp_tool","args":{"Arguments":{"path":"Harbour Mural.md"},"ServerName":"owla","ToolName":"read_note"},"status":"pending","kind":"execute","title":"MCP Tool read_note","rawInput":{"Arguments":{"path":"Harbour Mural.md"},"ServerName":"owla","ToolName":"read_note"}},"options":[{"optionId":"allow","name":"Allow","kind":"allow_once"},{"optionId":"deny","name":"Deny","kind":"reject_once"}]}
```

A denied request's `tool_call_update` carries `status:"failed"` and `rawOutput` such as `permission check failed for mcp "owla/read_note": user denied permission for mcp(owla/read_note)` followed by "Do not attempt to circumvent this denial…".

## Conversation store

- Every OWLA ACP session is saved as an Antigravity conversation. `agy conversations list --limit 5 --sort age` after OWLA turns listed the ACP `sessionId`s from `session/new` as conversation IDs (for example `002cf4fc-9741-4078-909d-229d032583b2`, titled by Antigravity from the note).
- An explicit **Connect** opens one session, rests, and the turn opens another, so one OWLA turn after Connect leaves two conversations (one "(untitled)").
- `agy conversations clean --dry-run 002cf4fc-9741-4078-909d-229d032583b2` (exit 0):

  ```
  Matched 1 conversation(s) to delete (480.0 KB on disk):
    ID                                    SIZE      MODIFIED    ROLE  TITLE
    002cf4fc-9741-4078-909d-229d032583b2  480.0 KB  2026-12-12  main  <redacted>

  Dry run only; no changes made.
  ```

- `agy conversations clean --dry-run does-not-exist-123` (exit 1): `Error: conversation "does-not-exist-123" not found`. An unknown ID matches nothing. `clean` was never run without `--dry-run`.

## Leak checks in `%USERPROFILE%\.gemini` (230 files scanned; paths only)

- **Note content (marker `OWLAMARKER4711`, read through `read_note`):** found in `antigravity-cli\conversations\<session>.db`, and in `antigravity-cli\brain\<session>\.system_generated\logs\transcript.jsonl`, `transcript_full.jsonl`, `logs\chunks\transcript\00000000.jsonl`, `logs\chunks\transcript_full\00000000.jsonl` and `steps\4\output.txt`. A note title from the earlier turns was also in `conversation_summaries.db`, `jetbox_summaries_proto.pb`, `cache\conversation_metadata.json`, `annotations\<session>.pbtxt` and `log\acp-server-*.log`.
- **`Bearer `:** OWLA's loopback MCP `Authorization` header (`Bearer` + 48 hex characters, the per-start `randomBytes(24)` token) is saved in every OWLA conversation database, `antigravity-cli\conversations\<session>.db`, next to `owla` and `http://127.0.0.1:<port>/mcp`. It is not in the transcripts or logs. Conversations created without OWLA's MCP server do not contain it. The token was not printed. It changes on every connect and the server stops when Gemini rests, so a stored token no longer opens anything, but it is written to disk.

# Provider simulator

Stand-ins for the five programs OWLA talks to: `codex`, `claude`, `agy` (Gemini), `opencode` and `hermes`. OWLA starts them like the real ones. They stream a reply, call OWLA's tools, stop, fail or crash as a scenario says, and never contact a model.

They run on Linux and macOS with Node.js 22.18 or newer. They need no sign-in and no network.

## What a pass means

The simulator runs OWLA's own code: how it starts a program, the messages it sends and reads, its tool server, Stop, restarts and errors. It cannot show that a real program still speaks the same protocol, that a sign-in works, or that a model answers well or uses tools sensibly. The stand-ins repeat what was recorded from the versions they report, so check a new provider version with the real program.

## Fast check, without Obsidian

```bash
node --import tsx --test tests/simulator.test.ts
```

It is part of `npm test` and takes about 20 seconds.

## In Obsidian

Start Obsidian with `OWLA_SIM_DIR` set to an empty folder, and choose the programs in `tools/simulator/bin` under **Settings → the provider's tab**, or put that folder first in the `PATH`. Choose all five: otherwise OWLA can find a real program on the computer.

The built-in scenarios `read` and `edit` expect a note `Alpha.md` that contains `The plant opens on Monday.`

## Scenarios

Write `[[sim:name]]` in the message. The name is a built-in scenario or a file `name.json` in `OWLA_SIM_DIR`, which wins. Without it the reply is `default`.

| Name | What happens |
| --- | --- |
| `default` | A short Markdown reply |
| `markdown` | Callout, code, table, maths, Mermaid and tasks, in pieces of 7 characters |
| `slow` | About 10 seconds of text, for scrolling, Stop and queued messages |
| `read`, `edit`, `question` | Reads a note, proposes an edit, asks a question card |
| `missing` | A tool call that fails |
| `web` | Reports a web search with a source |
| `hang` | No answer until Stop |
| `crash` | The program dies in the middle of a reply |
| `fail`, `limit` | The provider refuses, or its usage limit is reached |

A scenario is a list of steps:

```json
[
  {"say": "I will look.", "every": 10},
  {"call": "read_note", "args": {"path": "Alpha.md"}, "expect": "Monday", "error": false},
  {"wait": 500},
  {"sayResult": true}
]
```

| Step | Meaning |
| --- | --- |
| `say` | Streams text word by word. `every`: milliseconds between pieces. `size`: characters per piece instead of words |
| `sayResult` | Streams the result of the last tool call |
| `call`, `args` | Calls an OWLA tool the way this provider does. The reply fails if the result lacks `expect`, or if `error` does not match |
| `wait` | Pauses for so many milliseconds |
| `web` | Reports a web search |
| `hang`, `fail`, `crash` | As in the table above; the text is the message or the last line of error output |

## Other files in `OWLA_SIM_DIR`

- `next.json`: `{"scenario": "name", "match": "text"}` chooses the scenario when a test cannot write the message, as with Quick Actions. It applies to every request that contains `match` (optional) until you delete the file.
- `conditions.json`: the pretend account, for example `{"claude": {"signedOut": true}, "codex": {"used": 100}}`. Keys: `signedOut` (`codex`, `claude`, `gemini`, `hermes`), `used` (percent of the plan; not `hermes`), `version`, `ignoreStop`, `ignoreExit` (keeps running after SIGTERM and a closed pipe), and `silent` (a list of requests that get no answer). It is read again at each use.
- `log.jsonl`: one line per event, with `provider`, `pid` and `event`: `start`, `request`, `session`, `prompt`, `scenario`, `call`, `result`, `stop`, `broken` and others. `prompt` holds exactly what OWLA sent.

Small requests that OWLA makes itself, such as chat titles, offer no tools. They get the `assist` scenario, so a directive quoted in them does nothing.

## Tool calls per provider

| Provider | Way to OWLA's tools |
| --- | --- |
| Codex | `item/tool/call` requests on the program's own pipe |
| Claude Code | MCP messages on the program's own pipe |
| Gemini | OWLA's MCP server over HTTP, after a permission request |
| OpenCode | The plugin OWLA writes for OpenCode, loaded and run as is |
| Hermes Agent | OWLA's MCP server over HTTP, from the private `config.yaml` |

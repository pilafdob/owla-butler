# The OWLA lab

A real Obsidian on Linux with OWLA, a throwaway vault and stand-in providers from [`tools/simulator`](../simulator/README.md). One command starts it, and the tools below test and debug OWLA in it.

```bash
npm ci
npm run lab start
```

The first start downloads Obsidian's Linux package (about 110 MB). Later starts take about three seconds. Nothing is installed. It needs Node.js 22, `curl`, `dpkg-deb`, `Xvfb` and Playwright, which cloud sessions already have.

## What a pass means

The lab shows how OWLA itself behaves in Obsidian on Linux. It cannot show anything about macOS, Windows, Siri AI, text recognition in pictures, a real provider or a real sign-in. The `live` command below is the exception for real providers.

## While you write code

| Command | What it does |
| --- | --- |
| `npm run lab watch` | Builds, installs and reloads OWLA after every change, and prints new console errors |
| `npm run lab reload` | The same, once |
| `npm run lab send "Hello [[sim:edit]]"` | Sends a message; `[[sim:…]]` picks what the stand-in does |
| `npm run lab eval "owla.pendingEdits.length"` | Runs JavaScript in Obsidian. `owla` is the plugin, `view` its chat |
| `npm run lab errors` | All console errors since Obsidian started |
| `npm run lab sent` | What the stand-in received and got back |
| `npm run lab shot` | A picture of the window |
| `npm run lab layout` | Looks for cut-off, covered or overflowing parts of the chat at 240, 280, 360 and 600 px in light and dark, and puts the eight pictures on one sheet |
| `npm run lab report` | Screenshots, errors, provider messages, vault changes and OWLA's state in one folder |
| `npm run lab resume` | Brings Obsidian back after the container was idle, with the vault as it was |

Errors name the file and line in `src/`, although Obsidian runs the same minified `main.js` that users get.

`start --release` runs the newest developer prerelease instead of your files, and `start --ref <commit>` any commit. With `--lab <name>` several labs run side by side.

## Tests

```bash
npm run lab test                                   # all, about 30 seconds
npm run lab test undo                              # tests with "undo" in the name
npm run lab test undo -- --repeat 10               # is it flaky?
npm run lab test undo -- --against 5.0.0-dev.7     # did my change break it, or was it broken before?
npm run lab bisect "undo an edit: Alpha" -- --good 5.0.0-dev.6   # which merge broke it?
```

npm needs the `--` before options. Every test has its own Obsidian and vault, so the order does not matter. A test also fails when the console shows an error or when a provider process is still there after quitting. A failed test prints the folder of its report.

Tests are in `tests/`. This is a whole one:

```js
test('declining an edit leaves the file as it was', async lab => {
  const before = lab.file('Alpha.md');
  await lab.open('Alpha.md');
  await lab.ask('Change it', [
    {call: 'read_note', args: {path: 'Alpha.md'}},
    {call: 'propose_edit', args: {path: 'Alpha.md', oldText: 'Monday', newText: 'Tuesday', reason: 'Test'}},
  ]);
  await lab.button(/^Decline/).click();
  await lab.wait(2500);
  assert.equal(lab.file('Alpha.md'), before);
});
```

- Obsidian writes an open note about two seconds after a change. Use `lab.onDisk` to wait for it.
- For something that does not work yet, set `{knownLimit: 'why'}`. It is reported as known, and as a failure once it passes, so the note cannot go stale.
- Console errors that a test causes on purpose go in `{errors: [/pattern/]}`.

## Windows and WSL

On Windows the same commands work in the normal checkout, from any terminal. They run in WSL 2, on the files as they are at that moment, including files Git does not know yet. `watch` follows the Windows files. Nothing on Windows opens a real vault, and Git's index and branches stay as they are.

```bash
npm run lab doctor -- --fix     # what is missing, and how to install it
npm run lab start
npm run lab test
```

It keeps its files in `%LOCALAPPDATA%\owla-lab` on Windows, where reports, pictures and records also arrive in `out`, and in `~/.owla-lab` in WSL. If WSL has no Node.js 22, the first command puts one there. Run one command at a time. `OWLA_LAB_DISTRO` picks a Linux system when there are several.

### Live test with a real program

```bash
npm run lab live -- --provider codex
```

This works only in WSL, with the program installed and signed in there. In a throwaway vault it connects, asks a question, lets the provider edit a note, accepts and undoes the edit, presses Stop, reloads OWLA, and quits during a reply to see whether a program stays behind. That takes five short messages of the plan. OWLA's own files stay in the lab, but the program uses your real sign-in and its own settings. The result is a record with every version and step.

- Without `--window` Obsidian runs on a virtual screen, so nothing takes the focus. `--window` shows it on the Windows desktop and can take the focus; `--scale 1.5` enlarges it.
- `--open` starts it and leaves the rest to you.
- `--release` tests the newest developer prerelease.
- `--rehearse` runs the same steps with stand-ins, on any Linux.

### Pass-through, for debugging only

`--pass-through` lets OWLA in WSL use Codex or Claude Code that is signed in on Windows, so a fault can be looked at without a second sign-in. No sign-in is read or copied. It runs the Windows program, so **it is never a Linux live test**, and the record says so in its title. A `live` run that turns out to use a program from the Windows drive gets the same title.

- Codex on Windows reads your own Codex settings, because the private folder OWLA makes for it is in WSL.
- OpenCode is left out because its server on Windows cannot be reached from WSL by default. Gemini and Hermes are left out because OWLA could not clean up their conversations on Windows.

The bridge and the pass-through were tried on Linux with stand-ins for WSL, Windows and the providers. They have not run on a Windows PC yet.

## Large vaults

```bash
npm run lab bench -- --against 5.0.0-RC
```

Makes 5,000 notes, runs the actions that read the whole vault, and prints the longest time in which Obsidian could not react. With `--against` it marks what became slower or returns something else. Run nothing beside it. The times are from this computer, so compare two builds and not two computers.

## Where things are

Everything is in one folder: `OWLA_LAB_DIR`, else `/opt/owla-lab` if it exists, else `~/.owla-lab/data` in WSL, else `/tmp/owla-lab`. The cloud environment "owla-butler" fills `/opt/owla-lab` before a session starts; `owla-obsidian start` there opens the newest developer prerelease in a small test vault without this repository. `npm run lab clean` removes the lab's own vaults. The lab opens only vaults it made there, and outside `live` it gives Obsidian none of your environment variables or sign-ins. As root it runs Obsidian as the user `owla-lab`, because root ignores file permissions and hides faults.

`OWLA_LAB_OBSIDIAN=1.14.5` picks another Obsidian version, and `OWLA_LAB_PROVIDERS=<folder>` other stand-ins.

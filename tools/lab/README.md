# The OWLA lab

A real Obsidian on Linux with OWLA, a throwaway vault and stand-in providers from [`tools/simulator`](../simulator/README.md). One command starts it, and the tools below test and debug OWLA in it.

```bash
npm ci
npm run lab start
```

The first start downloads Obsidian's Linux package (about 110 MB). Later starts take about three seconds. Nothing is installed. It needs Node.js 22, `curl`, `dpkg-deb`, `Xvfb` and Playwright, which cloud sessions already have.

## What a pass means

The lab shows how OWLA itself behaves in Obsidian on Linux. It cannot show anything about macOS, Windows, Siri AI, text recognition in pictures, a real provider or a real sign-in.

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

## Large vaults

```bash
npm run lab bench -- --against 5.0.0-RC
```

Makes 5,000 notes, runs the actions that read the whole vault, and prints the longest time in which Obsidian could not react. With `--against` it marks what became slower or returns something else. Run nothing beside it. The times are from this computer, so compare two builds and not two computers.

## Where things are

Everything is in one folder: `OWLA_LAB_DIR`, else `/opt/owla-lab` if it exists, else `/tmp/owla-lab`. The cloud environment "owla-butler" fills `/opt/owla-lab` before a session starts; `owla-obsidian start` there opens the newest developer prerelease in a small test vault without this repository. `npm run lab clean` removes the lab's own vaults. The lab opens only vaults it made there, and gives Obsidian none of your environment variables or sign-ins. As root it runs Obsidian as the user `owla-lab`, because root ignores file permissions and hides faults.

`OWLA_LAB_OBSIDIAN=1.14.5` picks another Obsidian version, and `OWLA_LAB_PROVIDERS=<folder>` other stand-ins.

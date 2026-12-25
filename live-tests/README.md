# Live test records

A stable release needs a live test in a running Obsidian on **every** supported platform. The release workflow stops without one: it reads `live-tests/<version>.json` here and compares it with the files it built. Dev prereleases do not need a record.

1. On the final commit, run `npm run build`, then `node scripts/live-tests.mjs --template > live-tests/<version>.json`. Use one build for all platforms, because the files must be identical to the last byte.
2. On each platform, install those three files in a disposable vault and go through the checks. `scripts/live-tests.mjs` says what each one covers. Never use a real vault.
3. Fill in the date, the system, the Obsidian version, who tested it and the real providers used (the stand-ins in `tools/simulator` do not count). Set a check to `pass` only when it was done and worked. `evidence` is the heading of the section in `TESTING.md` that describes the run, without the `#` signs.
4. Run `npm run check:live`. Commit the record and `TESTING.md`, then tag.

Changing the plugin after the test changes `main.js`, so the record no longer fits and every platform has to be tested again. Changing only documents does not. The check cannot tell whether a test really took place. If a check could not be done, leave it as `not run`: the release then waits.

// The OWLA lab: a real Obsidian on Linux with stand-in providers. See README.md in this folder.
import {watch, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {LAB, REPO, build, create, installPlugin, instances, launch, paths, processes, readState, release, remove, stop} from './instance.mjs';
import {connect, plain, prepare} from './driver.mjs';
import {arrive, cross, needsBridge} from './bridge.mjs';
import {deliver} from './report.mjs';

if (process.argv[2] === '--from-windows') arrive(process.argv[3]);

const HELP = `npm run lab <command>

  start               build OWLA, start Obsidian in a new vault, connect a stand-in, open the chat
  resume              bring a lab back after the container was idle, with its vault as it was
  reload              build again, install, reload OWLA; prints new console errors
  watch               do that after every change in src/ or styles.css
  send "text"         send a message and print the end of the chat
  eval "code"         run JavaScript in Obsidian; owla is the plugin, view its chat
  errors              console errors since the start, with file and line in src/
  sent                what the stand-in received and got back (last 20 lines)
  shot [name]         picture of the window
  layout              check the chat at 240, 280, 360 and 600 px in light and dark; one picture
  report [title]      gather everything about the current state in one folder
  status | stop | clean

  test [words]        run the tests whose name contains one of the words, or all
       --repeat 10            find out whether a test is flaky
       --against <commit>     run on an older commit too, and say what your change broke
       --ref <commit>         test that commit instead of your files
       --jobs 3 | --list
  bisect "test" --good <commit> [--bad <commit>]    find the merge that broke a test
  bench [--notes 5000] [--against <commit>]         longest freeze per action in a large vault

  doctor [--fix]      what this computer still needs
  live --provider codex|claude|gemini|opencode|hermes
                      live test with the real program and a written record; only in WSL on Windows
       --window [--scale 1.5]  show Obsidian on the Windows desktop
       --pass-through          use Codex or Claude Code signed in on Windows; for debugging, never a live test
       --open                  only start it, for you to use; ends with stop
       --rehearse              the same steps with stand-ins, anywhere
       --release | --tag <release>

  Every command takes --lab <name> (default main), so several can run side by side.
  start takes --provider codex|claude|gemini|opencode|hermes, --ref <commit>, and
  --release (the newest developer prerelease) or --tag <release>.
  On Windows every command runs in WSL, on the files as they are now.`;

const {values, positionals: [command, ...words]} = parseArgs({allowPositionals: true, options: {
  lab: {type: 'string', default: 'main'}, provider: {type: 'string', default: 'codex'}, ref: {type: 'string'}, release: {type: 'boolean'}, tag: {type: 'string'}, against: {type: 'string'}, good: {type: 'string'}, bad: {type: 'string'},
  repeat: {type: 'string'}, jobs: {type: 'string'}, notes: {type: 'string'}, list: {type: 'boolean'}, help: {type: 'boolean', short: 'h'},
  fix: {type: 'boolean'}, window: {type: 'boolean'}, scale: {type: 'string'}, 'pass-through': {type: 'boolean'}, open: {type: 'boolean'}, rehearse: {type: 'boolean'},
}});
const name = values.lab, number = (key, fallback) => {
  if (values[key] === undefined) return fallback;
  const value = Number(values[key]);
  if (!Number.isInteger(value) || value < 1) throw Error(`--${key} needs a whole number above 0.`);
  return value;
};
// Its own lab, unless it stays open: the finished test removes it.
const liveName = values.open || values.lab !== 'main' ? name : `live-${process.pid}-run`;
const show = list => console.log(list.length ? list.join('\n\n') : 'No console errors.');

async function reload(lab, since) {
  const from = build();
  installPlugin(name, from);
  writeFileSync(paths(name).state, JSON.stringify({...readState(name), plugin: from}));
  await lab.reload();
  // The plugin keeps nothing of the old stand-in, so a changed stand-in is picked up too.
  await lab.connectProvider(await lab.eval('owla.prefs.provider')).catch(error => console.log(error.message));
  await lab.wait(300);
  show((await lab.errors(since)));
}

const commands = {
  async start() {
    const from = values.release || values.tag ? release(values.tag) : build(values.ref);
    await create(name, {from});
    const state = await launch(name), lab = await connect(name);
    await prepare(lab, {provider: values.provider});
    show(await lab.errors());
    console.log(`Obsidian ${state.version} with ${from.split('/').at(-1)} runs in ${paths(name).dir}`);
  },
  async resume() { await launch(name); const lab = await connect(name); await prepare(lab, {provider: await lab.eval('owla.prefs.provider').catch(() => values.provider)}); console.log('Running again.'); },
  async reload() { const since = Date.now(), lab = await connect(name); await reload(lab, since); },
  async watch() {
    let timer, busy = false, again = false;
    const remote = needsBridge && (() => { cross(['reload', '--lab', name]); });
    const go = async () => {
      if (busy) { again = true; return; }
      busy = true;
      const since = Date.now();
      // Connects anew each time: a window that was closed or restarted must not end the watch.
      if (remote) remote(); else try { const lab = await connect(name); await reload(lab, since); await lab.close(); console.log(new Date().toLocaleTimeString(), 'reloaded'); } catch (error) { console.log(error.message); }
      busy = false;
      if (again) { again = false; await go(); }
    };
    const changed = () => { clearTimeout(timer); timer = setTimeout(go, 200); };
    watch(join(REPO, 'src'), {recursive: true}, changed);
    watch(REPO, (event, file) => { if (file === 'styles.css' || file === 'manifest.json') changed(); });
    console.log('Watching src/ and styles.css');
    await new Promise(() => {});
  },
  async send() {
    const since = Date.now(), lab = await connect(name);
    await lab.send(words.join(' ')); await lab.idle();
    console.log((await lab.pane.innerText()).slice(-1500));
    const errors = await lab.errors(since); if (errors.length) show(errors);
  },
  async eval() { const lab = await connect(name), value = await lab.eval(words.join(' ')); console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 1)); },
  async errors() { show(await (await connect(name)).errors()); },
  async sent() { for (const line of (await connect(name)).sent().slice(-20)) console.log(JSON.stringify(line).slice(0, 600)); },
  async shot() { console.log(deliver(await (await connect(name)).shot(words[0]?.replace(/[^\w-]/g, '-') ?? 'window'))); },
  async layout() {
    const {layout} = await import('./report.mjs'), result = await layout(await connect(name));
    console.log(result.problems.length ? result.problems.join('\n') : 'Nothing is cut off, covered or outside the pane.');
    console.log(deliver(result.file));
    return result.problems.length ? 1 : 0;
  },
  async report() { const {bundle} = await import('./report.mjs'); console.log(deliver(await bundle(await connect(name), words.join(' ') || 'report'))); },
  async status() {
    const all = instances();
    if (!all.length) console.log('No lab. Run: npm run lab start');
    for (const one of all) { const list = processes(one); console.log(`${one}: ${list.some(entry => entry.kind === 'obsidian') ? 'running' : 'stopped (npm run lab resume)'}, provider processes: ${list.filter(entry => entry.kind === 'provider').length}  ${paths(one).dir}`); }
  },
  async stop() { await stop(name); console.log('Stopped. The vault is kept; clean removes it.'); },
  async clean() { for (const one of values.lab === 'main' ? instances() : [name]) await remove(one); console.log('Removed the labs. Obsidian, builds and reports stay in ' + LAB); },
  async test() {
    const {load, runTests, summary} = await import('./run.mjs');
    if (values.list) { for (const one of await load()) console.log(one.name + (one.knownLimit ? '  (known limit)' : '')); return; }
    const options = {repeat: number('repeat', 1), against: values.against, ref: values.ref, ...(values.jobs ? {jobs: number('jobs')} : {})};
    return summary(await runTests(words, options), options);
  },
  async bisect() { if (!values.good || !words[0]) throw Error('Give a test name and --good <commit>.'); await (await import('./run.mjs')).bisect(words.join(' '), values.good, values.bad); },
  async doctor() { return (await import('./doctor.mjs')).doctor({fix: values.fix}); },
  async live() {
    if (values['pass-through'] && values.rehearse) throw Error('Choose --pass-through or --rehearse.');
    const scale = values.scale && Number(values.scale);
    if (values.scale && !(scale >= 0.5 && scale <= 4)) throw Error('--scale needs a number from 0.5 to 4.');
    const mode = values['pass-through'] ? 'pass-through' : values.rehearse ? 'stand-ins' : 'live';
    const result = await (await import('./live.mjs')).live(liveName, {provider: values.provider, mode, window: values.window, scale, tag: values.tag, useRelease: values.release, open: values.open});
    if (!result) return 0;
    console.log('Record: ' + deliver(result.dir));
    return result.passed ? 0 : 1;
  },
  async bench() { return (await import('./bench.mjs')).bench({notes: number('notes', 5000), against: values.against}); },
};

if (!command || values.help || !Object.hasOwn(commands, command)) { console.log(HELP); process.exit(command && !values.help ? 1 : 0); }
if (needsBridge && command !== 'watch') { try { process.exit(cross(process.argv.slice(2))); } catch (error) { console.error(error.message); process.exit(1); } }
// Output cut short, as by `| head`, must not end the cleanup.
process.stdout.on('error', () => {});
// Ctrl+C or a timeout must not leave half-finished test windows behind.
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { for (const one of instances().filter(one => one.includes(`-${process.pid}-`))) await remove(one); process.exit(130); });
try { process.exit(await commands[command]() ?? 0); }
catch (error) { console.error(process.env.OWLA_LAB_DEBUG ? error : plain(error.message)); process.exit(1); }

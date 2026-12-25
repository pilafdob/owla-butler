// A short live test with a real provider in a throwaway vault, and its written record.
import {existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {release as kernel} from 'node:os';
import {basename, join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {LAB, WSL, build, create, launch, release, remove, startedPrograms, until} from './instance.mjs';
import {connect, prepare} from './driver.mjs';
import {bundle, deliver} from './report.mjs';
import {quit, describe, undoEdit} from './run.mjs';

const TITLES = {
  live: 'Linux live test in WSL',
  'pass-through': 'DEBUGGING RUN WITH THE WINDOWS PROGRAM. This is not a Linux live test',
  'stand-ins': 'REHEARSAL WITH STAND-INS. This is not a live test',
};
const osName = () => { try { return /^PRETTY_NAME="?([^"\n]*)/m.exec(readFileSync('/etc/os-release', 'utf8'))[1]; } catch { return 'Linux'; } };

export async function live(name, options) {
  try { return await run(name, options); }
  finally { if (!options.open) await remove(name); }
}
async function run(name, {provider, mode, window, scale, tag, useRelease, open}) {
  if (mode !== 'stand-ins' && !WSL) throw Error('Live tests on Linux run only in WSL on a Windows PC. To try the steps with stand-ins: npm run lab live -- --rehearse');
  if (mode === 'pass-through' && !['codex', 'claude'].includes(provider)) throw Error('Pass-through covers codex and claude only.');
  const from = useRelease || tag ? release(tag) : build(), started = new Date(), steps = [];
  await create(name, {from, mode});
  const state = await launch(name, {window, scale}), lab = await connect(name);
  await prepare(lab, {provider: ''});
  await lab.prefs({provider});
  if (open) {
    const problem = await lab.connectProvider(provider, 60000).then(() => '', error => error.message);
    console.log(`${{live: 'Obsidian runs with the real programs in WSL', 'pass-through': 'Obsidian runs with the program on Windows, for debugging', 'stand-ins': 'Obsidian runs with stand-ins'}[mode]}. ${problem ? provider + ' did not connect: ' + problem : provider + ' is connected.'}\nUse the window, or: npm run lab send, eval, errors, report. End it with: npm run lab stop`);
    return 0;
  }

  const real = mode !== 'stand-ins', patience = real ? 180000 : 15000;
  let program = {executable: '', version: ''}, used = [], model = '';
  const step = async (what, work) => {
    const start = Date.now();
    let problem = '';
    try { await work(); } catch (error) { problem = lab.map(error.message).split('\n')[0].replace(/^page\.evaluate: (Error: )?/, ''); }
    steps.push({what, ok: !problem, problem, seconds: (Date.now() - start) / 1000});
    console.log(`${problem ? 'FAIL' : 'ok  '} ${((Date.now() - start) / 1000).toFixed(1).padStart(6)} s  ${what}${problem ? '\n        ' + problem : ''}`);
    return !problem;
  };
  const says = async text => { const reply = await lab.eval(`view.history.filter(message => message.role === 'assistant').at(-1)?.content ?? ''`); if (!reply.includes(text)) throw Error(`The reply does not contain "${text}": ${JSON.stringify(reply.slice(0, 200))}`); };
  const ask = async (text, rehearsal) => { await lab.send(real ? text : text + ' ' + lab.scenario('live', rehearsal)); await lab.idle(patience); };

  const connected = await step('connect', async () => {
    await lab.connectProvider(provider, 60000);
    program = await lab.program(provider);
  });
  if (connected) {
    await lab.open('Alpha.md');
    await step('answer a question', async () => { await ask('Reply with the word READY and nothing else.', [{say: 'READY'}]); await says('READY'); });
    await step('read the note with a tool, propose an edit, accept it, undo it', async () => {
      const before = 'The budget is 400 euros.', after = 'The budget is 450 euros.';
      await ask(`Change "${before}" to "${after}" in the open note Alpha.md. Propose exactly this one edit and nothing else.`, [{call: 'read_note', args: {path: 'Alpha.md'}}, {call: 'propose_edit', args: {path: 'Alpha.md', oldText: before, newText: after, reason: 'Live test'}}, {say: 'Ready.'}]);
      if (await lab.pending() !== 1) throw Error(`There are ${await lab.pending()} waiting edits instead of 1.`);
      await lab.button(/^Accept/).click();
      await lab.onDisk('Alpha.md', text => text.includes(after));
      await undoEdit(lab);
      await lab.onDisk('Alpha.md', text => text.includes(before) && !text.includes(after));
    });
    await step('Stop during a reply, then get an answer to the next message', async () => {
      await lab.send(real ? 'Count from 1 to 400 in words, one number per line.' : 'Count ' + lab.scenario('live', [{say: 'one two three'}, {hang: true}]));
      const length = await lab.eval('view.history.length');
      await lab.until('the reply starts', async () => await lab.eval('!!view.controller') && (await sleep(real ? 4000 : 500), true), patience);
      await lab.pane.locator('button[aria-label*="Stop"]:visible').first().click();
      await lab.until('the reply stops', '!view.controller', 10000);
      if (await lab.eval('view.history.length') > length + 1) throw Error('The reply was finished before Stop, so Stop was not tested.');
      await lab.composer.fill('');
      await ask('Reply with the word AGAIN and nothing else.', [{say: 'AGAIN'}]); await says('AGAIN');
    });
    await step('reload OWLA and connect again', async () => { await lab.reload(); await lab.connectProvider(provider, 60000); });
  }
  await step('no console errors', async () => { const errors = await lab.errors(); if (errors.length) throw Error(errors.length + ' errors, the first: ' + errors[0].replaceAll('\n', ' ').slice(0, 300)); });
  if (steps.some(one => !one.ok)) console.log('        report: ' + deliver(await bundle(lab, 'live ' + provider)));
  if (connected) model = await lab.eval(`[...view.containerEl.querySelectorAll('.owla-model, .owla-effort')].map(one => (one.selectedOptions?.[0] ?? one).textContent.trim()).filter(Boolean).join(', ')`);
  await step(connected ? 'quit Obsidian during a reply; no program stays behind' : 'quit Obsidian', async () => {
    // Claude Code runs only while it answers, so without a reply there would be nothing to check.
    if (connected) {
      await lab.composer.fill('');
      // A reply that never ended in an earlier step serves as well.
      if (!await lab.eval('!!view.controller')) await lab.send(real ? 'Count from 1 to 400 in words, one number per line.' : 'Count ' + lab.scenario('live', [{say: 'one two three'}, {hang: true}]));
      await until(() => (used = startedPrograms(name)).length, 10000);
      await sleep(real ? 2000 : 500);
      used = startedPrograms(name);
    }
    const left = await quit(lab, {grace: 7000});
    await until(() => !used.some(one => one.runs()), 7000);
    const all = [...new Map([...left, ...used.filter(one => one.runs())].map(one => [one.pid, one])).values()];
    if (all.length) throw Error('Still running: ' + describe(all));
    if (connected && !used.length) throw Error('No program of the provider was running before quitting, so nothing could be checked.');
  });
  await lab.close().catch(() => {});

  // The record states what really ran. A program from the Windows drive turns a live test into a debugging run, whatever was asked for.
  const actual = program.executable && existsSync(program.executable) ? realpathSync(program.executable) : program.executable;
  const kind = mode === 'live' && (/^\/mnt\//.test(actual) || used.some(one => /^\/init\b|\/mnt\/[a-z]\/|\.exe\b/i.test(one.command))) ? 'pass-through' : mode, passed = steps.every(one => one.ok);
  const manifest = JSON.parse(readFileSync(join(from, 'manifest.json'), 'utf8'));
  const record = {kind, liveTest: kind === 'live', passed, provider, program: actual, programVersion: program.version, model, owla: manifest.version + ' (' + basename(from) + ')', obsidian: state.version, system: osName(), kernel: kernel(), window: !!window, started: started.toISOString(), steps};
  const dir = join(LAB, 'records', `${started.toISOString().slice(0, 16).replace(/[-:]/g, '')}-${kind}-${provider}`);
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'record.json'), JSON.stringify(record, null, 1));
  writeFileSync(join(dir, 'record.md'), `# ${TITLES[kind]}: ${provider}, ${passed ? 'passed' : 'failed'}\n\n- Date: ${record.started}\n- OWLA ${record.owla}, Obsidian ${record.obsidian}\n- ${record.system}, kernel ${record.kernel}\n- Program: \`${record.program || 'not started'}\` ${record.programVersion}\n- Chosen in the chat: ${model || 'nothing'}\n- Obsidian ${window ? 'in a window on the Windows desktop' : 'on a virtual screen'}, disposable vault, one try per step\n\n| Step | Result | Seconds |\n| --- | --- | --- |\n${steps.map(one => `| ${one.what} | ${one.ok ? 'ok' : 'FAILED: ' + one.problem.replaceAll('|', '\\|')} | ${one.seconds.toFixed(1)} |`).join('\n')}\n\nWSL is not a full Linux desktop, so this says nothing about other Linux systems.\n`);
  console.log(`\n${TITLES[kind]}: ${passed ? 'passed' : 'failed'}`);
  return {dir, passed};
}

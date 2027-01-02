// Connects to a running lab and drives OWLA the way a person would.
import {createRequire} from 'node:module';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {SourceMap} from 'node:module';
import {LAB, alive, own, paths, readState, until} from './instance.mjs';

let playwright;
export function browser() {
  try { return playwright ??= createRequire(import.meta.url)('playwright').chromium; }
  catch { /* The small package without a browser is enough for everything but the layout sheet. */ }
  try { return playwright = createRequire(join(LAB, 'tools/x.js'))('playwright-core').chromium; }
  catch { throw Error('Playwright is missing. Run: npm run lab doctor -- --fix'); }
}
export const PANE = '.workspace-leaf-content[data-type="owla-butler-chat"]';
const OWLA = `app.plugins.plugins['owla-butler']`;

/** Turns `plugin:owla-butler:120:4567` into `src/main.ts:301` with the map of the installed build. */
function mapper(from) {
  const file = from && join(from, 'main.js.map');
  let map;
  return text => {
    if (!file || !existsSync(file) || !text.includes('plugin:owla-butler:')) return text;
    map ??= new SourceMap(JSON.parse(readFileSync(file, 'utf8')));
    return text.replace(/plugin:owla-butler:(\d+):(\d+)/g, (whole, line, column) => {
      const at = map.findEntry(line - 1, column - 1);
      return at.originalSource ? at.originalSource.replace(/^.*?(src|node_modules)\//, '$1/') + ':' + (at.originalLine + 1) : whole;
    });
  };
}

/** Messages Obsidian logs on its own, with or without OWLA. */
const NOISE = [/Failed to load resource: net::ERR/, /ResizeObserver loop/, /Electron Security Warning/, /net::ERR_(INTERNET|NAME|PROXY|CONNECTION|TUNNEL)/];

/** Console errors and uncaught exceptions of every window. Chrome replays the earlier ones to a new session,
 * so nothing from startup or from between two commands is missed. */
async function consoleErrors(pages, since, map) {
  const found = [];
  for (const page of pages) {
    const session = await page.context().newCDPSession(page).catch(() => null);
    if (!session) continue;
    const frames = trace => (trace?.callFrames ?? []).slice(0, 6).map(frame => `\n    at ${frame.functionName || '(anonymous)'} (${frame.url}:${frame.lineNumber + 1}:${frame.columnNumber + 1})`).join('');
    session.on('Runtime.exceptionThrown', ({timestamp, exceptionDetails: details}) => found.push({timestamp, text: details.text + ' ' + (details.exception?.description ?? details.exception?.value ?? '')}));
    session.on('Runtime.consoleAPICalled', ({timestamp, type, args, stackTrace}) => {
      if (type !== 'error' && type !== 'assert') return;
      const text = args.map(arg => arg.description ?? arg.value ?? arg.type).join(' ');
      found.push({timestamp, text: text + (text.includes('\n    at ') ? '' : frames(stackTrace))});
    });
    await session.send('Runtime.enable').catch(() => {});
    await sleep(60);
    await session.detach().catch(() => {});
  }
  return found.filter(entry => entry.timestamp >= since && !NOISE.some(rule => rule.test(entry.text))).sort((a, b) => a.timestamp - b.timestamp).map(entry => map(entry.text).slice(0, 1500));
}

/** Playwright colours its messages. */
export const plain = text => text.replace(/\x1b\[\d*m/g, '');

export async function connect(name) {
  const at = paths(name), state = readState(name);
  if (!state?.port || !alive(state.pid)) throw Error(`Obsidian is not running in the lab "${name}". Run: npm run lab ${state ? 'resume' : 'start'}`);
  const client = await browser().connectOverCDP('http://127.0.0.1:' + state.port);
  const pages = () => client.contexts().flatMap(context => context.pages());
  const page = await until(() => pages().find(one => one.url().startsWith('app://obsidian.md/index')), 20000);
  if (!page) throw Error('The Obsidian window did not appear. See ' + at.log);
  page.setDefaultTimeout(5000);
  // Obsidian asks before it closes. Without a handler Playwright answers too late and ends this program.
  const answer = one => one.on('dialog', dialog => dialog.accept().catch(() => {}));
  pages().forEach(answer); client.contexts().forEach(context => context.on('page', answer));
  const map = mapper(state.plugin);
  const lab = {
    name, at, mode: state.mode ?? 'stand-ins', page, client, pages, map,
    wait: sleep,
    /** Runs JavaScript in Obsidian. `owla` is the plugin and `view` its chat. */
    eval: async (code, argument) => {
      try { return await page.evaluate(`(async (owla, view, argument) => { ${/\breturn\b|;/.test(code) ? code : 'return (' + code + ')'} })(${OWLA}, ${OWLA}?.view, ${JSON.stringify(argument) ?? 'undefined'})`); }
      catch (error) { error.message = map(error.message); throw error; }
    },
    /** Waits until an expression (or function here) is true, and says what it waited for if it never is. */
    until: async (what, check, ms = 8000) => {
      let last;
      const value = await until(async () => { try { last = undefined; return typeof check === 'string' ? await lab.eval(check) : await check(); } catch (error) { last = error; } }, ms);
      if (!value) throw Error(`Waited ${ms / 1000} s, but this did not happen: ${what}${last ? '. ' + last.message : ''}`);
      return value;
    },
    command: async id => { if (!await page.evaluate(id => app.commands.executeCommandById(id), id.includes(':') ? id : 'owla-butler:' + id)) throw Error('Obsidian has no such command right now: ' + id); },
    prefs: async values => { await lab.eval(`Object.assign(owla.prefs, argument); await owla.save(); return true;`, values); },
    pane: page.locator(PANE).first(),
    composer: page.locator(PANE + ' textarea.owla-composer').first(),
    open: async path => {
      await lab.eval(`const file = app.vault.getAbstractFileByPath(argument); if (!file) throw Error('No such note: ' + argument); const leaf = app.workspace.getMostRecentLeaf(app.workspace.rootSplit); await leaf.openFile(file); app.workspace.setActiveLeaf(leaf, {focus: true}); return true;`, path);
      await lab.until('the note opens: ' + path, `app.workspace.getActiveFile()?.path === ${JSON.stringify(path)}`);
    },
    /** The program OWLA really started, and the version it reported. */
    program: provider => lab.eval(`(({executable, version}) => ({executable, version}))(owla[argument + 'Bridge'])`, provider),
    /** Saves a scenario for the stand-in providers and returns the text that picks it. */
    scenario: (id, steps) => { const file = join(at.sim, id + '.json'); writeFileSync(file, JSON.stringify(steps)); own(file); return `[[sim:${id}]]`; },
    /** The pretend accounts and faults of the stand-ins; see tools/simulator/README.md. */
    conditions: value => { const file = join(at.sim, 'conditions.json'); writeFileSync(file, JSON.stringify(value)); own(file); },
    send: async text => { if (await lab.composer.evaluate(node => node.readOnly)) throw Error('OWLA takes no message now: ' + await lab.composer.getAttribute('placeholder')); await lab.composer.fill(text); await lab.composer.press('Enter'); await lab.until('OWLA starts to answer', 'view.controller || view.history.length', 4000); },
    idle: async (ms = 30000) => { await lab.until('OWLA finishes its answer', '!view.controller', ms); },
    ask: async (text, steps) => { await lab.send(steps ? text + ' ' + lab.scenario('ask', steps) : text); await lab.idle(); },
    button: (label, root = PANE) => page.locator(root).locator('button:visible, .clickable-icon:visible').filter({hasText: label}).last(),
    pending: () => lab.eval('owla.pendingEdits.length'),
    /** The file on disk, or null. Obsidian writes an open note about two seconds after a change. */
    file: path => { const file = join(at.vault, path); return existsSync(file) ? readFileSync(file, 'utf8') : null; },
    onDisk: async (path, check, ms = 6000) => { if (!await until(() => { const text = lab.file(path); return text !== null && check(text); }, ms)) throw Error(`${path} on disk is not as expected after ${ms / 1000} s: ${JSON.stringify(lab.file(path))?.slice(0, 400)}`); },
    /** What the stand-ins received and which tool results they got back. */
    sent: () => { const file = join(at.sim, 'log.jsonl'); return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []; },
    forget: () => rmSync(join(at.sim, 'log.jsonl'), {force: true}),
    errors: (since = 0) => consoleErrors(pages(), since, map),
    notices: () => page.locator('.notice').allInnerTexts(),
    shot: async (id, target = page) => { const file = join(at.shots, id + '.png'); await target.screenshot({path: file}); return file; },
    width: async width => { const set = () => lab.eval(`app.workspace.rightSplit.setSize(argument); return Math.abs(view.containerEl.getBoundingClientRect().width - argument) < 12;`, width); await until(set, 3000, 100); await sleep(150); },
    theme: async dark => { await lab.eval(`app.changeTheme(argument ? 'obsidian' : 'moonstone'); return true;`, dark); await sleep(150); },
    reload: async () => { await lab.eval(`await app.plugins.disablePlugin('owla-butler'); await app.plugins.enablePlugin('owla-butler'); return true;`); await lab.standIns(); await lab.chat(); },
    /** Points OWLA at the lab's own commands, so it never looks for a real program on this computer. */
    standIns: async () => { if (state.mode === 'live') return; await lab.prefs(Object.fromEntries(['codex', 'claude', 'opencode', 'hermes', 'gemini'].map(id => [id + 'Executable', join(at.bin, id === 'gemini' ? 'agy' : id)]).filter(([, file]) => existsSync(file)))); },
    chat: async () => { await lab.command('open-chat'); await lab.composer.waitFor({state: 'visible'}); },
    connectProvider: async (provider = 'codex', ms = 15000) => {
      await lab.eval(`await owla.connect({explicit: true, provider: argument}); return true;`, provider);
      await lab.until(provider + ' connects', `owla.isProviderConnected(${JSON.stringify(provider)})`, ms);
    },
    close: () => client.close(),
  };
  return lab;
}

/** Takes a new vault from its first start to an open chat with a connected stand-in. */
export async function prepare(lab, {provider = 'codex', prefs = {}} = {}) {
  const {page} = lab, trust = page.getByText('Trust author and enable plugins');
  await lab.until('OWLA loads', async () => { if (await trust.count()) await trust.first().click({timeout: 700}).catch(() => {}); return page.evaluate(`!!${OWLA}?.prefs && app.workspace.layoutReady`); }, 30000);
  await lab.prefs({welcomeSeenVersion: await lab.eval('owla.manifest.version'), showWelcomeOnUpdate: false, smartAssist: false, provider, ...prefs});
  await lab.reload();
  await until(async () => { const open = page.locator('.modal-close-button:visible'); if (!await open.count()) return true; await open.last().click().catch(() => {}); return false; }, 5000);
  if (provider) await lab.connectProvider(provider);
}

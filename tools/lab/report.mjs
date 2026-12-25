// What to look at when something went wrong, gathered in one folder; and the layout check.
import {spawnSync} from 'node:child_process';
import {copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {basename, join} from 'node:path';
import {LAB, processes} from './instance.mjs';
import {PANE, browser, plain} from './driver.mjs';

/** Under the bridge from Windows, copies a result to a Windows folder and returns the path there. */
export function deliver(path) {
  const share = process.env.OWLA_LAB_SHARE, windows = process.env.OWLA_LAB_SHARE_WINDOWS;
  if (!share || !existsSync(path)) return path;
  cpSync(path, join(share, 'out', basename(path)), {recursive: true});
  return windows + '\\out\\' + basename(path);
}

export const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
export function vaultChanges(lab) {
  return spawnSync('diff', ['-ruaN', '--exclude=.obsidian', 'vault-before', 'vault'], {cwd: lab.at.dir, encoding: 'utf8', maxBuffer: 1e8}).stdout;
}

/** Saves screenshots, errors, provider messages, vault changes and OWLA's state. Lab vaults hold invented notes only. */
export async function bundle(lab, title, {error, since = 0} = {}) {
  const dir = join(LAB, 'reports', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '') + '-' + slug(title) + (/-\d+$/.exec(lab.name)?.[0] ?? ''));
  mkdirSync(dir, {recursive: true});
  const files = [], save = (name, text) => { if (text) { writeFileSync(join(dir, name), text); files.push(name); } };
  const attempt = async work => { try { return await work(); } catch (problem) { return 'Not available: ' + problem.message.split('\n')[0]; } };
  for (const [i, page] of lab.pages().entries()) await attempt(async () => { await page.screenshot({path: join(dir, `window-${i + 1}.png`), timeout: 5000}); files.push(`window-${i + 1}.png`); });
  save('chat.html', await attempt(() => lab.page.locator(PANE).first().evaluate(node => node.outerHTML)));
  const state = await attempt(() => lab.eval(`return {version: owla.manifest.version, provider: owla.prefs.provider, connected: owla.isProviderConnected(owla.prefs.provider), answering: !!view?.controller, messages: view?.history?.map(m => ({role: m.role, length: m.content?.length})), pending: owla.pendingEdits.map(b => ({path: b.edit?.path, stage: b.stage})), openNote: app.workspace.getActiveFile()?.path, paneWidth: view?.containerEl.getBoundingClientRect().width}`));
  save('state.json', JSON.stringify(state, null, 1));
  const errors = await attempt(() => lab.errors(since));
  save('errors.txt', Array.isArray(errors) ? errors.join('\n\n') : errors);
  save('vault.diff', vaultChanges(lab));
  for (const [from, name] of [[join(lab.at.sim, 'log.jsonl'), 'provider-log.jsonl'], [lab.at.log, 'obsidian.log']]) if (existsSync(from)) { copyFileSync(from, join(dir, name)); files.push(name); }
  if (existsSync(lab.at.shots)) for (const name of readdirSync(lab.at.shots)) { copyFileSync(join(lab.at.shots, name), join(dir, name)); files.push(name); }
  const running = processes(lab.name).map(entry => `${entry.pid} ${entry.kind} ${entry.command.slice(0, 200)}`).join('\n');
  writeFileSync(join(dir, 'summary.md'), `# ${title}\n\n${lab.mode === 'pass-through' ? 'Pass-through to the programs on Windows: for debugging, not a Linux live test.\n\n' : ''}${error ? '```\n' + plain(lab.map(error.stack ?? String(error))) + '\n```\n\n' : ''}State: \`${JSON.stringify(state)}\`\n\nNotices: ${JSON.stringify(await attempt(() => lab.notices()))}\n\nErrors:\n\n\`\`\`\n${Array.isArray(errors) ? errors.join('\n\n').slice(0, 4000) || 'none' : errors}\n\`\`\`\n\nProcesses:\n\n\`\`\`\n${running}\n\`\`\`\n\nFiles: ${files.join(', ')}\n`);
  return dir;
}

export const WIDTHS = [240, 280, 360, 600];
/** Runs inside the page: controls outside the pane, covered controls and cut-off text. */
function problems(selector) {
  const pane = document.querySelector(selector), box = pane.getBoundingClientRect(), found = [];
  const name = node => node.tagName.toLowerCase() + [...node.classList].filter(c => !/^(is|mod)-/.test(c)).slice(0, 2).map(c => '.' + c).join('') + (node.getAttribute('aria-label') ? ` "${node.getAttribute('aria-label').slice(0, 40)}"` : node.innerText ? ` "${node.innerText.trim().replace(/\s+/g, ' ').slice(0, 30)}"` : '');
  const scrolls = node => { for (let up = node.parentElement; up && up !== pane; up = up.parentElement) if (/auto|scroll/.test(getComputedStyle(up).overflowX) && up.scrollWidth > up.clientWidth + 1) return true; return false; };
  for (const node of pane.querySelectorAll('*')) {
    if (node.closest('svg') && node.tagName !== 'svg' || !node.checkVisibility?.({opacityProperty: true, visibilityProperty: true})) continue;
    const at = node.getBoundingClientRect(), style = getComputedStyle(node);
    if (at.width < 2 || at.height < 2 || style.clipPath !== 'none' || style.position === 'absolute' && at.width <= 2) continue;
    if ((at.right > box.right + 1 || at.left < box.left - 1) && !scrolls(node)) { found.push('outside the pane: ' + name(node)); continue; }
    // Wide tables and code may scroll inside a reply; nothing else may scroll sideways.
    if (/auto|scroll/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1 && !node.closest('.markdown-rendered')) found.push('scrolls sideways: ' + name(node));
    if (node.scrollWidth > node.clientWidth + 1 && style.overflowX === 'hidden' && style.textOverflow !== 'ellipsis' && [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim())) found.push('text cut off: ' + name(node));
    if (node.matches('button, .clickable-icon, select, textarea, a')) {
      const x = at.left + at.width / 2, y = at.top + at.height / 2;
      if (y < box.top || y > box.bottom || x > box.right) continue;
      const top = document.elementFromPoint(x, y), feed = node.parentElement?.closest('.owla-feed, .view-content');
      if (top && top !== node && !node.contains(top) && !top.contains(node) && pane.contains(top) && !(feed && y > feed.getBoundingClientRect().bottom)) found.push('covered: ' + name(node) + ' by ' + name(top));
    }
  }
  return {width: Math.round(box.width), found: [...new Set(found)]};
}

/** Checks the chat as it is now at every width in light and dark, and puts the pictures on one sheet. */
export async function layout(lab, title = 'layout') {
  const seen = new Map(), shots = [], start = await lab.eval('view.containerEl.getBoundingClientRect().width'), wasDark = await lab.eval(`document.body.classList.contains('theme-dark')`);
  // OWLA keeps the sidebar at 320 px or more, but the chat can be narrower in a split of the main area, so the floor is lifted here.
  const floor = await lab.page.addStyleTag({content: 'body:not(.is-mobile) .workspace-split.workspace-split.workspace-split.owla-chat-visible { min-width: 0 !important; }'});
  for (const dark of [false, true]) {
    await lab.theme(dark);
    for (const width of WIDTHS) {
      await lab.width(width);
      const result = await lab.page.evaluate(`(${problems})(${JSON.stringify(PANE)})`), label = `${width} px ${dark ? 'dark' : 'light'}`;
      if (Math.abs(result.width - width) > 12) seen.set(`the pane is ${result.width} px wide instead of ${width}`, [label]);
      for (const text of result.found) seen.set(text, [...(seen.get(text) ?? []), label]);
      shots.push({label, data: (await lab.pane.screenshot()).toString('base64'), width});
    }
  }
  await lab.theme(wasDark); await floor.evaluate(node => node.remove()); await lab.width(start);
  // Playwright's small package has no browser of its own. Then the pictures stay single files.
  const chrome = await browser().launch().catch(() => null);
  const problemsFound = [...seen].map(([text, where]) => `${text}  [${where.length === 8 ? 'every width and theme' : where.join(', ')}]`);
  if (!chrome) {
    for (const shot of shots) writeFileSync(join(lab.at.shots, slug(title + ' ' + shot.label) + '.png'), Buffer.from(shot.data, 'base64'));
    return {file: lab.at.shots, problems: problemsFound};
  }
  const sheet = await chrome.newPage({viewport: {width: 1560, height: 900}});
  await sheet.setContent(`<body style="margin:16px;background:#888;font:14px sans-serif;display:grid;grid-template-columns:repeat(4,max-content);gap:12px">${shots.map(shot => `<figure style="margin:0"><figcaption>${shot.label}</figcaption><img width="${shot.width}" src="data:image/png;base64,${shot.data}"></figure>`).join('')}</body>`);
  const file = join(lab.at.shots, slug(title) + '-sheet.png');
  await sheet.screenshot({path: file, fullPage: true});
  await chrome.close();
  return {file, problems: problemsFound};
}

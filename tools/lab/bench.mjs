// Longest freeze per action in a large generated vault, for one build or two.
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {LAB, build, create, launch, own, remove} from './instance.mjs';
import {connect, prepare} from './driver.mjs';
import {writeLargeVault} from './vault.mjs';

/** The actions that read the whole vault or a long chat. Each returns something to compare between two builds. */
const ACTIONS = {
  'type @': `view.mentionVault = null; view.composer.value = '@in'; view.composer.setSelectionRange(3, 3); view.updateMention(); const n = view.mentionMatches.length; view.closeMention(); view.composer.value = ''; return n;`,
  'search one word': `return await tool('search_vault', {query: 'invoice'});`,
  'search three words': `return await tool('search_vault', {query: 'garden energy project'});`,
  'list files': `return (await tool('list_vault_paths', {folder: ''})).length;`,
  'links of a note': `return (await tool('query_vault_graph', {path: 'Home.md'})).length;`,
  'unresolved links': `return (await tool('query_vault_graph', {report: 'unresolved'})).length;`,
  'orphans': `return (await tool('query_vault_graph', {report: 'orphans'})).length;`,
  'tags': `return (await tool('query_vault_graph', {report: 'tags'})).length;`,
  'vault upkeep': `const r = await owla.upkeep.run(); return [r.brokenTotal, r.orphanTotal, ...Object.values(r.scans).map(scan => scan.total)].join(' ');`,
  'open a 200-message chat': `await view.openChat(view.chatStore().list()[0]); return view.history.length;`,
  'type in that chat': `for (let i = 0; i < 20; i++) { view.composer.value += 'word '; view.composer.dispatchEvent(new Event('input', {bubbles: true})); view.composer.offsetHeight; await new Promise(done => setTimeout(done)); } view.composer.value = '';`,
  'new chat': `await view.newChat();`,
};
const measure = body => `
  const tool = async (name, args) => { view.offeredToolNames = new Set([name]); const result = await view.tool(name, args, document.createElement('div'), new Map()); return typeof result === 'string' ? result : JSON.stringify(result); };
  // A message loop notes every gap between two turns of the event loop: the time in which nothing on screen can react.
  let last = performance.now(), worst = 0, on = true; const loop = new MessageChannel();
  loop.port1.onmessage = () => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; if (on) setTimeout(() => loop.port2.postMessage(0)); };
  loop.port2.postMessage(0); await new Promise(done => setTimeout(done, 60)); worst = 0;
  const start = performance.now(), result = await (async () => { ${body} })(), ms = performance.now() - start;
  await new Promise(done => setTimeout(done, 250)); on = false;
  return {ms, worst, result: String(result)};`;
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];

async function run(label, from, notes, rounds = 3) {

  const name = `bench-${process.pid}-${label}`;
  await create(name, {from, vault: dir => writeLargeVault(dir, notes)});
  await launch(name);
  const lab = await connect(name);
  try {
    lab.page.setDefaultTimeout(120000);
    await prepare(lab, {prefs: {vaultUpkeep: true, excludedFolders: 'Private'}});
    const chats = join(await lab.eval('owla.vaultStorage()'), 'saved-chats'), text = 'Some **bold** text with a [[Home]] link and a list:\n\n- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n' + 'The answer goes on with a few plain sentences. '.repeat(40);
    mkdirSync(chats, {recursive: true});
    const time = new Date().toISOString(), id = '00000000-0000-4000-8000-000000000001';
    writeFileSync(join(chats, id + '.json'), JSON.stringify({version: 2, id, title: 'Long chat', lastMessageAt: time, created: time, updated: time, autoSaved: true, messages: Array.from({length: 200}, (_, i) => i % 2 ? {role: 'assistant', content: text} : {role: 'user', content: 'Question ' + i})}));
    own(chats);
    // Obsidian's own indexing would count as OWLA's freeze.
    await lab.until('Obsidian has indexed the vault', `Object.keys(app.metadataCache.resolvedLinks).length > ${notes} && !app.metadataCache.inProgressTaskCount`, 120000);
    await lab.wait(1500);
    const out = {};
    for (const [action, body] of Object.entries(ACTIONS)) {
      const tries = [];
      for (let i = 0; i < rounds; i++) {
        if (action === 'open a 200-message chat' && i) await lab.eval('await view.newChat(); return 1;');
        tries.push(await lab.eval(measure(body)));
      }
      out[action] = {worst: Math.round(median(tries.map(one => one.worst))), ms: Math.round(median(tries.map(one => one.ms))), result: tries[0].result};
    }
    return out;
  } finally { await lab.close().catch(() => {}); await remove(name); }
}

export async function bench({notes, against}) {
  const now = await run('now', build(), notes), before = against && await run('before', build(against), notes);
  let slower = 0;
  console.log(`${notes} notes. Longest freeze and total time in ms, middle of three tries${against ? `; in brackets on ${against}` : ''}.\n`);
  for (const [action, {worst, ms, result}] of Object.entries(now)) {
    const old = before?.[action], worse = old ? worst > 50 && worst > old.worst * 1.5 && worst - old.worst > 20 : worst > 200;
    if (worse) slower++;
    console.log(`${action.padEnd(25)} freeze ${String(worst).padStart(5)}${old ? ` (${old.worst})`.padEnd(8) : ''}  total ${String(ms).padStart(6)}${old ? ` (${old.ms})`.padEnd(9) : ''} ${worse ? old ? ' SLOWER' : ' over 200 ms' : ''}${old && old.result !== result ? ' DIFFERENT RESULT' : ''}`);
  }
  const file = join(LAB, 'reports', `bench-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '')}.json`);
  mkdirSync(join(LAB, 'reports'), {recursive: true});
  writeFileSync(file, JSON.stringify({notes, against, now, before}, null, 1));
  console.log('\n' + file);
  return slower ? 1 : 0;
}

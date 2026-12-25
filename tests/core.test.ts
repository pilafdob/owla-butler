import {test} from 'node:test';import assert from 'node:assert/strict';
import {allowedPath,isPathInside,disableAutomaticSelectionOutsideMac,DEFAULTS,proposal,assertFresh,assertNoteTitle,insertion,stripFence,parseJsonLine,formatTranscription,displayMarkdown,diffHunks,applyHunkDecisions} from '../src/core';
test('vault boundary and excluded folders',()=>{assert.ok(allowedPath('Math/Equations.md'));for(const p of ['../Note.md','/tmp/Note.md','.obsidian/config.md','Notes/.env.md','a/../Note.md','a\\note.md','image.png','Private/Note.md'])assert.equal(allowedPath(p,'Private'),false,p);});
test('an excluded folder cannot be reached through a different case or Unicode spelling',()=>{
 // macOS and Windows resolve these spellings to the same folder.
 for(const p of ['private/Note.md','PRIVATE/Sub/Note.md','Private/Note.md'])assert.equal(allowedPath(p,'Private'),false,p);
 assert.equal(allowedPath('Cafe\u0301/Note.md','Caf\u00e9'),false);
 assert.equal(allowedPath('Caf\u00e9/Note.md','Cafe\u0301'),false);
 // A folder that only shares a prefix stays reachable.
 assert.equal(allowedPath('Privateer/Note.md','Private'),true);
});
test('vault containment follows Windows case-insensitive path semantics',()=>{assert.equal(isPathInside('C:\\Vault','c:\\vault\\Notes\\A.md','win32'),true);assert.equal(isPathInside('C:\\Vault','C:\\Vault\\..\\Outside.md','win32'),false);assert.equal(isPathInside('C:\\Vault','C:\\Vault','win32'),false);});
test('excluded folders typed with Windows backslashes still exclude',()=>{
 // A Windows user naturally types "Private\\Sub" in the excluded-folders setting.
 // Vault paths always use '/', so the setting must be normalised before folding.
 assert.equal(allowedPath('Private/Sub/Note.md','Private\\Sub'),false);
 assert.equal(allowedPath('Private/Sub/Deep/Note.md','Private\\Sub'),false);
 assert.equal(allowedPath('Private/Other/Note.md','Private\\Sub'),true);
 assert.equal(allowedPath('Private/Sub/Note.md','/Private/Sub/'),false);
});
test('isPathInside honours an explicit platform regardless of host OS',()=>{
 // POSIX semantics must apply when 'linux'/'darwin' is requested, even on Windows.
 assert.equal(isPathInside('/vault','/vault/Notes/A.md','linux'),true);
 assert.equal(isPathInside('/vault','/vault/../outside/A.md','linux'),false);
 assert.equal(isPathInside('/vault','/other/A.md','linux'),false);
 assert.equal(isPathInside('/vault','/vault','linux'),false);
 // Windows semantics are selected explicitly too.
 assert.equal(isPathInside('C:\\Vault','C:\\Vault\\Notes\\A.md','win32'),true);
});
test('Apple-only automatic selection settings are cleared on other platforms',()=>{const settings={...DEFAULTS,automaticProvider:true,automaticRouting:true};assert.deepEqual(disableAutomaticSelectionOutsideMac(settings,'win32'),{...settings,automaticProvider:false,automaticRouting:false});assert.equal(disableAutomaticSelectionOutsideMac(settings,'darwin'),settings);});
test('small replacement preserves academic metadata and untouched content',()=>{const s='---\ncitekey: smith2024\n---\n[[Related]]\nThe result is 4.\n![[image.png]]\n';const p=proposal('A.md',s,'The result is 4.','The result is $x=4$.','Format math');assert.equal(p.after,s.replace('The result is 4.','The result is $x=4$.'));});
test('ambiguous and missing replacements are rejected',()=>{assert.throws(()=>proposal('A.md','same same','same','new','why'));assert.throws(()=>proposal('A.md','hello','missing','new','why'));});
test('stale approval and stale undo preserve newer edits',()=>{assert.throws(()=>assertFresh('new user text','old snapshot'));assert.doesNotThrow(()=>assertFresh('same','same'));});
test('capture target and exact selection are stable across later tab changes',()=>{const p=insertion('Original.md','before selected after','replacement',7,15);assert.equal(p.path,'Original.md');assert.equal(p.after,'before replacement after');});
test('append and fenced Markdown insertion',()=>{assert.equal(proposal('A.md','heading','','$$\nx=2\n$$','Append').after,'heading\n\n$$\nx=2\n$$');assert.equal(stripFence('```markdown\n[[Note]]\n```'),'[[Note]]');});
test('stream formats',()=>{assert.deepEqual(parseJsonLine('data: {"a":1}'),{a:1});assert.equal(parseJsonLine('data: [DONE]'),null);assert.deepEqual(parseJsonLine('{"done":true}'),{done:true});});


test('simple transcribed equations become display math without changing symbols',()=>{assert.equal(formatTranscription(' Solve: 2x + 3 = 11'),'Solve:\n\n$$\n2x + 3 = 11\n$$');assert.equal(formatTranscription('This is a paragraph.'),'This is a paragraph.');});
test('Markdown insertion cannot corrupt YAML and separates multiline blocks',()=>{assert.throws(()=>insertion('A.md','---\ntitle: Test\n---\nBody','$$\nx=4\n$$',5),/Properties/);assert.equal(insertion('A.md','text here','$$\nx=4\n$$',4).after,'text\n\n$$\nx=4\n$$\n\n here');});
test('rendered model content cannot automatically embed remote images',()=>{assert.equal(displayMarkdown('![private](https://example.com/a.png)'),'[private](https://example.com/a.png)');// Raw HTML is removed on the rendered DOM (tests/security-render.test.ts), not in the Markdown text.
assert.equal(displayMarkdown('<img src="https://example.com/a">'),'<img src="https://example.com/a">');});


test('vault recovery and chat namespaces are stable and separated',async()=>{const {vaultStorageKey}=await import('../src/core');assert.equal(vaultStorageKey('/vault/A'),vaultStorageKey('/vault/A'));assert.notEqual(vaultStorageKey('/vault/A'),vaultStorageKey('/vault/B'));assert.match(vaultStorageKey('/vault/A'),/^[a-f0-9]{20}$/);});
test('edit review flags removed citations, links and changed properties',async()=>{const {editWarnings}=await import('../src/core');const before='---\ncitekey: smith2024\n---\nQuote [@smith2024, p. 3] [[Related]]';assert.equal(editWarnings(before,before).length,0);const warnings=editWarnings(before,'New paragraph');assert.ok(warnings.some(w=>w.includes('smith2024')));assert.ok(warnings.some(w=>w.includes('properties')));assert.ok(warnings.some(w=>w.includes('wikilinks')));});

test('explicit quoted edits are exact user instructions, not model prose',async()=>{const {requestedReplacement}=await import('../src/core');assert.deepEqual(requestedReplacement('replace exactly "Revise biology." with "Use active recall."'),{oldText:'Revise biology.',newText:'Use active recall.'});assert.equal(requestedReplacement('Improve my note'),null);});

test('invalid persisted setting values fall back to safe defaults',async()=>{
 const {migrateSettings}=await import('../src/core');const prefs=migrateSettings({schemaVersion:2,codexExecutable:{path:'/unexpected'},model:42,reasoning:false,excludedFolders:'Private',webSearch:false});
 assert.equal(prefs.codexExecutable,'');assert.equal(prefs.models.codex.model,'');assert.equal(prefs.models.codex.reasoning,'');assert.equal(prefs.excludedFolders,'Private');assert.equal(prefs.webSearch,false);
});

test('chat history is on by default and survives migrations',async()=>{
 const {migrateSettings,DEFAULTS}=await import('../src/core');
 assert.equal(DEFAULTS.keepChatHistory,true);
 assert.equal(migrateSettings(null).keepChatHistory,true);
 assert.equal(migrateSettings({schemaVersion:3,webSearch:false}).keepChatHistory,true);
 assert.equal(migrateSettings({schemaVersion:3,keepChatHistory:false}).keepChatHistory,false);
});

test('only a saved Codex opt-in enables automatic startup after reload',async()=>{
 const {migrateSettings}=await import('../src/core');
 assert.equal(migrateSettings(null).codexConnected,false);
 const legacy=migrateSettings({schemaVersion:2,model:'existing-model',reasoning:'high'});
 assert.equal(legacy.codexConnected,false);
 assert.equal(legacy.models.codex.model,'existing-model');
 assert.equal(migrateSettings({...legacy,codexConnected:'true'}).codexConnected,false);
 const connected=migrateSettings({...legacy,codexConnected:true});
 assert.equal(connected.codexConnected,true);
 assert.equal(migrateSettings({...connected,codexConnected:false}).codexConnected,false);
});

test('separate replacements and appends produce one proposal against the original note', async () => {
 const {stageProposal} = await import('../src/core');
 const before = 'First paragraph.\n\nSecond paragraph.\n';
 const first = stageProposal(before, {
  path:'A.md', oldText:'First paragraph.', newText:'## First', reason:'Add heading'
 });
 const second = stageProposal(before, {
  path:'A.md', oldText:'Second paragraph.', newText:'## Second', reason:'Add another heading'
 }, first);
 const combined = stageProposal(before, {
  path:'A.md', oldText:'', newText:'## Conclusion', reason:'Append conclusion'
 }, second);
 assert.equal(combined.edit.before, before);
 assert.equal(combined.edit.after, '## First\n\n## Second\n\n## Conclusion');
 assert.deepEqual(combined.reasons, ['Add heading', 'Add another heading', 'Append conclusion']);
});

test('a follow-up change can use staged text and a conflicting replacement keeps the earlier batch intact', async () => {
 const {stageProposal} = await import('../src/core');
 const before = 'Original sentence.';
 const first = stageProposal(before, {
  path:'A.md', oldText:'Original sentence.', newText:'Draft sentence.', reason:'Rewrite'
 });
 assert.throws(() => stageProposal(before, {
  path:'A.md', oldText:'Original sentence.', newText:'Conflicting sentence.', reason:'Old snapshot'
 }, first), /not found/);
 assert.equal(first.edit.after, 'Draft sentence.');
 const revised = stageProposal(before, {
  path:'A.md', oldText:'Draft sentence.', newText:'Final sentence.', reason:'Refine'
 }, first);
 assert.equal(revised.edit.before, before);
 assert.equal(revised.edit.after, 'Final sentence.');
});

test('inline titles reject a matching leading heading and allow body edits', () => {
 const properties = '---\r\ntags: [history]\r\n---\r\n\r\n';
 const body = '## Merkmale\r\n\r\nText.';
 const edit = {path:'History/Merkmale einer Zivilisation.md',before:properties+body,after:properties+body,reason:'Improve the note'};
 for (const heading of ['# Merkmale einer Zivilisation', '## merkmale einer zivilisation ##', 'Merkmale einer Zivilisation\r\n===']) {
  const duplicate = {...edit,after:properties+heading+'\r\n\r\n'+body};
  assert.throws(() => assertNoteTitle(duplicate,true), /filename/);
  assert.doesNotThrow(() => assertNoteTitle(duplicate,false));
 }
 assert.doesNotThrow(() => assertNoteTitle({...edit,after:properties+body.replace('Text.','Revised.')},true));
 const existing = {...edit,before:properties+'# Merkmale einer Zivilisation\r\n\r\n'+body};
 assert.doesNotThrow(() => assertNoteTitle(existing,true));
 assert.doesNotThrow(() => assertNoteTitle({...existing,after:existing.before.replace('Text.','Revised.')},true));
});

test('unknown inline title setting protects the existing top title while allowing section edits', () => {
 const edit = {path:'Note.md',before:'# Existing title\n\n## Section\n\nBody.',after:'',reason:'Edit the note'};
 assert.throws(() => assertNoteTitle({...edit,after:edit.before.replace('Existing title','New title')},undefined), /Preserve the top title/);
 assert.throws(() => assertNoteTitle({...edit,after:'## Section\n\nBody.'},undefined), /Preserve the top title/);
 assert.throws(() => assertNoteTitle({...edit,before:'Body.',after:edit.before},undefined), /Preserve the top title/);
 assert.doesNotThrow(() => assertNoteTitle({...edit,after:edit.before.replace('## Section','## Details')},undefined));
 assert.doesNotThrow(() => assertNoteTitle({...edit,before:'## Section',after:'## Details'},undefined));
});

test('a sent selection reads as an attachment card that carries its excerpt',async()=>{
 const {sentCards,selectionExcerpt}=await import('../src/core');
 const cards=sentCards([{path:'Latin/studying/Studying.md',text:'den Ebenfalls\n\nund mehr'}],[],['Latin/studying/Studying.md']);
 assert.equal(cards.length,2);
 assert.deepEqual(cards[0],{label:'Selection · Latin/studying/Studying.md',icon:'text-select',detail:'den Ebenfalls und mehr',tooltip:'den Ebenfalls und mehr'});
 assert.deepEqual(cards[1],{label:'Latin/studying/Studying.md',icon:'file-text'});
 // A folder keeps its own card, and an empty selection adds nothing.
 const folders=sentCards([],['Archive'],[]);
 assert.deepEqual(folders,[{label:'Archive',icon:'folder'}]);
 assert.equal(sentCards([{path:'A.md',text:'   '}],[],[])[0].detail,'');
});

test('a selection preview collapses whitespace and is clipped',async()=>{
 const {selectionExcerpt}=await import('../src/core');
 assert.equal(selectionExcerpt('  one\n\ntwo   three '),'one two three');
 assert.equal(selectionExcerpt(''),'');
 assert.equal(selectionExcerpt('word '.repeat(100)).length,140);
 assert.ok(selectionExcerpt('word '.repeat(100)).endsWith('…'));
 assert.equal(selectionExcerpt('short',600),'short');
});

test('diff view settings preserve the legacy toggle and validate selector values',async()=>{
 const {migrateSettings}=await import('../src/core');
 assert.equal(migrateSettings({editingViewDiff:true}).diffView,'highlights');
 assert.equal(migrateSettings({editingViewDiff:false}).diffView,'none');
 assert.equal(migrateSettings({diffView:'split',editingViewDiff:true}).diffView,'split');
 assert.equal(migrateSettings({diffView:'none',editingViewDiff:true}).diffView,'none');
 assert.equal(migrateSettings({diffView:'unexpected'}).diffView,'none');
});

test('AI settings are kept separately per platform while vault settings stay shared',async()=>{
 const {readSettings,writeSettings}=await import('../src/core');
 const legacy={schemaVersion:3,provider:'claude',automaticProvider:false,codexExecutable:'/usr/local/bin/codex',excludedFolders:'Private'};
 const mac=readSettings(legacy,'mac'),windows=readSettings(legacy,'windows');
 assert.equal(mac.provider,'claude');assert.equal(windows.provider,'claude');
 mac.automaticProvider=true;mac.models.codex.model='gpt-mac';mac.excludedFolders='Private\nArchive';
 const afterMac=writeSettings(mac,legacy,'mac');
 assert.equal(readSettings(afterMac,'mac').automaticProvider,true);
 assert.equal(readSettings(afterMac,'windows').automaticProvider,false);
 assert.equal(readSettings(afterMac,'windows').models.codex.model,'');
 assert.equal(readSettings(afterMac,'windows').excludedFolders,'Private\nArchive');
 windows.codexExecutable='C:\\codex.exe';windows.automaticRouting=true;
 const afterWindows=writeSettings(windows,afterMac,'windows');
 assert.equal(readSettings(afterWindows,'mac').automaticProvider,true);
 assert.equal(readSettings(afterWindows,'mac').codexExecutable,'/usr/local/bin/codex');
 // Automatic model selection and the Automatic provider are one switch since 3.8.0:
 // either stored flag turns both on, per platform.
 assert.equal(readSettings(afterWindows,'mac').automaticRouting,true);
 assert.equal(readSettings(afterWindows,'windows').codexExecutable,'C:\\codex.exe');
 assert.equal(readSettings(afterWindows,'windows').automaticProvider,true);
 assert.equal(readSettings(afterMac,'windows').automaticRouting,false);
 // A platform's later save keeps the other platform's entry, even if it synced in after load.
 assert.equal(readSettings(writeSettings(readSettings(afterWindows,'mac'),afterWindows,'mac'),'windows').automaticRouting,true);
});

test('settings migrate cleanly from 3.1.6 and persist new routing prefs per platform',async()=>{
 const {migrateSettings,readSettings,writeSettings}=await import('../src/core');
 const stored316={
  schemaVersion:3,
  provider:'codex',
  automaticProvider:true,
  codexConnected:true,
  fallback:'opencode',
  models:{codex:{model:'gpt-6.1-sol',reasoning:'medium'},opencode:{model:'',reasoning:''},claude:{model:'sonnet',reasoning:'medium'}},
  automaticRouting:true,
  webSearch:true,
  pluginInterconnectivity:false,
  diffView:'highlights',
  storageRoot:'',
  excludedFolders:'Private',
  platforms:{
   mac:{provider:'claude',automaticProvider:true,codexConnected:true,codexExecutable:'',fallback:'none',opencodeExecutable:'',claudeExecutable:'',models:{codex:{model:'gpt-6.1-sol',reasoning:'medium'},opencode:{model:'',reasoning:''},claude:{model:'sonnet',reasoning:'medium'}},automaticRouting:true,webSearch:true}
  }
 };
 const migrated=readSettings(stored316,'mac');
 assert.equal(migrated.provider,'claude');
 assert.equal(migrated.automaticProvider,true);
 assert.equal(migrated.routingMode,'balance');
 assert.equal(migrated.routingPrivacyMode,false);
 assert.equal(migrated.routingThorough,false);
 assert.equal(migrated.showRoutingDetails,false);
 assert.equal(migrateSettings({schemaVersion:3,routingMode:'invalid'}).routingMode,'balance');

 migrated.routingMode='intelligence';
 migrated.routingPrivacyMode=true;
 migrated.routingThorough=true;
 migrated.showRoutingDetails=true;
 const saved=writeSettings(migrated,stored316,'mac');
 const macReloaded=readSettings(saved,'mac');
 const winReloaded=readSettings(saved,'windows');
 assert.equal(macReloaded.routingMode,'intelligence');
 assert.equal(macReloaded.routingPrivacyMode,true);
 assert.equal(macReloaded.routingThorough,true);
 assert.equal(macReloaded.showRoutingDetails,true);
 assert.equal(winReloaded.routingMode,'balance');
 assert.equal(winReloaded.routingPrivacyMode,false);
});

test('every provider requires saved explicit consent, isolated by platform',async()=>{
 const {migrateSettings,readSettings,writeSettings}=await import('../src/core');
 for(const key of ['codexConnected','opencodeConnected','claudeConnected'] as const){
  assert.equal(migrateSettings(null)[key],false);
  assert.equal(migrateSettings({schemaVersion:3,[key]:'true'})[key],false);
  const stored={schemaVersion:3};
  const prefs=readSettings(stored,'mac');
  prefs[key]=true;
  const saved=writeSettings(prefs,stored,'mac');
  assert.equal(readSettings(saved,'mac')[key],true);
  assert.equal(readSettings(saved,'windows')[key],false);
  prefs[key]=false;
  assert.equal(readSettings(writeSettings(prefs,saved,'mac'),'mac')[key],false);
 }
});

test('diff hunks and hunk decisions: all accept, all decline, mixed', () => {
 const before = 'a\nb\nc\nd\ne\n';
 const after = 'a\nB\nc\nd\nE\nf\n';
 assert.equal(diffHunks(before, after).length, 2);
 assert.equal(applyHunkDecisions(before, after, [true, true]), after);
 assert.equal(applyHunkDecisions(before, after, [false, false]), before);
 assert.equal(applyHunkDecisions(before, after, [false, true]), 'a\nb\nc\nd\nE\nf\n');
});

test('diff hunks handle adjacent hunks separately', () => {
 const before = 'a\nb\nc\nd\ne\nf\n';
 const after = 'a\nB\nc\nd\nE\nf\n';
 // b and e are separated by unchanged c,d; two hunks
 assert.equal(diffHunks(before, after).length, 2);
 assert.equal(applyHunkDecisions(before, after, [true, false]), 'a\nB\nc\nd\ne\nf\n');
});

test('diff hunk decisions: insert-only, delete-only, append', () => {
 assert.equal(applyHunkDecisions('a\n', 'a\nb\n', [true]), 'a\nb\n');
 assert.equal(applyHunkDecisions('a\n', 'a\nb\n', [false]), 'a\n');
 assert.equal(applyHunkDecisions('a\nb\n', 'a\n', [false]), 'a\nb\n');
 assert.equal(applyHunkDecisions('a\nb\n', 'a\n', [true]), 'a\n');
 assert.equal(applyHunkDecisions('a\nb', 'a\nb\nc', [true]), 'a\nb\nc');
 assert.equal(applyHunkDecisions('a\nb', 'a\nb\nc', [false]), 'a\nb');
});

test('diff hunk decisions handle CRLF and trailing newlines', () => {
 const before = 'a\r\nb\r\n';
 const after = 'a\r\nB\r\n';
 assert.equal(applyHunkDecisions(before, after, [true]), after);
 assert.equal(applyHunkDecisions(before, after, [false]), before);
 const b2 = 'a\nb';
 const a2 = 'a\nb\nc';
 assert.equal(applyHunkDecisions(b2, a2, [true]), a2);
 assert.equal(applyHunkDecisions(b2, a2, [false]), b2);
 const b3 = 'a\nb\n';
 const a3 = 'a\nB\n';
 assert.equal(applyHunkDecisions(b3, a3, [true]), a3);
 assert.equal(applyHunkDecisions(b3, a3, [false]), b3);
});

test('diff hunk decisions support partial line decisions inside one hunk', () => {
 const before = 'a\nold1\nold2\nz\n';
 const after = 'a\nnew1\nnew2\nz\n';
 // one hunk with two removed and two added lines; accept first, decline second
 const merged = applyHunkDecisions(before, after, [[true, false, false, true]]);
 // removed lines: decline first? decisions order removed lines then added lines? Expect new1 kept, old2 kept
 assert.equal(merged, 'a\nold2\nnew2\nz\n');
});

test('diff hunk decisions support flat per-line decisions', () => {
 const before = 'a\nold\nz\n';
 const after = 'a\nnew\nz\n';
 assert.equal(applyHunkDecisions(before, after, [true]), after);
 assert.equal(applyHunkDecisions(before, after, [false]), before);
});

test('diff lines map to their line in both the original and the proposed note',async()=>{
 const {diffLineMap}=await import('../src/core');
 const before='a\nb\nc\nd\n',after='a\nB\nc\nx\nd\n';
 const lines=diffLineMap(before,after).map(l=>[l.kind,l.text.trim(),l.beforeLine,l.afterLine]);
 assert.deepEqual(lines,[['unchanged','a',0,0],['removed','b',1,1],['added','B',2,1],['unchanged','c',2,2],['added','x',3,3],['unchanged','d',3,4]]);
 assert.equal(diffLineMap('', 'new\n')[0].afterLine,0);
});

test('migration keeps saved fields from a newer schema version instead of resetting them',async()=>{
 const {migrateSettings,readSettings,writeSettings}=await import('../src/core');
 const future={schemaVersion:4,provider:'hermes',hermesConnected:true,hermesExecutable:'/usr/local/bin/hermes',automaticProvider:true,fallback:'claude',models:{codex:{model:'gpt-6-astra',reasoning:'high'},opencode:{model:'',reasoning:''},claude:{model:'',reasoning:''},hermes:{model:'nous:hermes-4',reasoning:'default'}},webSearch:false,excludedFolders:'Private'};
 const migrated=migrateSettings(future);
 assert.equal(migrated.provider,'hermes');
 assert.equal(migrated.hermesConnected,true);
 assert.equal(migrated.hermesExecutable,'/usr/local/bin/hermes');
 assert.equal(migrated.automaticProvider,true);
 assert.equal(migrated.fallback,'claude');
 assert.equal(migrated.models.hermes.model,'nous:hermes-4');
 assert.equal(migrated.webSearch,false);
 assert.equal(migrated.excludedFolders,'Private');
 // A numeric-string version is still a version; consent stays a strict boolean.
 assert.equal(migrateSettings({...future,schemaVersion:'3',hermesConnected:'true'}).hermesConnected,false);
 assert.equal(migrateSettings({...future,schemaVersion:'3'}).hermesConnected,true);
 // A round trip through writeSettings keeps every provider's saved model.
 const saved=writeSettings(migrated,future,'mac');
 assert.equal(readSettings(saved,'mac').models.hermes.model,'nous:hermes-4');
 assert.equal(readSettings(saved,'mac').hermesExecutable,'/usr/local/bin/hermes');
});

test('a platforms block keeps modern settings readable when the top-level version was lost',async()=>{
 const {readSettings,migrateSettings}=await import('../src/core');
 const stored={platforms:{mac:{provider:'claude',claudeConnected:true,claudeExecutable:'/usr/local/bin/claude',models:{codex:{model:'',reasoning:''},opencode:{model:'',reasoning:''},claude:{model:'sonnet',reasoning:'medium'},hermes:{model:'',reasoning:''}}}}};
 const mac=readSettings(stored,'mac');
 assert.equal(mac.provider,'claude');
 assert.equal(mac.claudeConnected,true);
 assert.equal(mac.claudeExecutable,'/usr/local/bin/claude');
 assert.equal(mac.models.claude.model,'sonnet');
 // Without a platforms block the legacy path still applies: no modern fields,
 // and the old local-inference model name stays out of the Codex record.
 assert.equal(migrateSettings({claudeConnected:true}).claudeConnected,false);
 assert.equal(migrateSettings({model:'qwen3:0.6b'}).models.codex.model,'');
 // The v2 top-level model remains the Codex fallback; a record still wins.
 assert.equal(migrateSettings({schemaVersion:2,model:'legacy-codex'}).models.codex.model,'legacy-codex');
 assert.equal(migrateSettings({schemaVersion:2,model:'legacy-codex',models:{codex:{model:'chosen',reasoning:''}}}).models.codex.model,'chosen');
});

test('revertRegion undoes only the edited span and keeps newer typing', async () => {
 const {revertRegion}=await import('../src/core');
 const before='# Plan\nWind 22 knots at noon.\nTide low.\n',after='# Plan\nWind 25 knots at noon.\nTide low.\n';
 assert.equal(revertRegion(before,after,after),before);
 assert.equal(revertRegion(before,after,after+'Confirm with Ada.\n'),before+'Confirm with Ada.\n');
 assert.equal(revertRegion(before,after,'# Plan\nWind 25 knots at noon. Confirm with Ada.\nTide low.\n'),'# Plan\nWind 22 knots at noon. Confirm with Ada.\nTide low.\n');
 assert.equal(revertRegion(before,after,'Something else entirely'),null);
});

test('a new note drops an opening heading that only repeats its filename', async () => {
 const {withoutFilenameHeading}=await import('../src/core');
 assert.equal(withoutFilenameHeading('Trips/Arrival brief.md','# Arrival brief\n\n- [ ] Tickets\n'),'- [ ] Tickets\n');
 assert.equal(withoutFilenameHeading('Trips/Arrival brief.md','# Before boarding\n\n- [ ] Tickets\n'),'# Before boarding\n\n- [ ] Tickets\n');
});
test('revertRegion refuses when typing in the edited line leaves only an identical line elsewhere', async () => {
 const {revertRegion}=await import('../src/core');
 const before='- [ ] milk\n- [x] bread\n- [x] milk\n- [x] bread\n',after=before.replace('[ ]','[x]');
 assert.equal(revertRegion(before,after,after.replace('milk','oat milk')),null);
 assert.equal(revertRegion(before,after,after+'- [ ] eggs\n'),before+'- [ ] eggs\n');
});

test('revertRegion never rewrites unrelated numbers that share a digit with the edit', async () => {
 const {revertRegion}=await import('../src/core');
 const before='Wind limit is 22 knots.\nWe found 5 empty nests.\n';
 const after='Wind limit is 25 knots.\nWe found 5 empty nests.\n';
 // The user replaced OWLA's 25 with 28: the edit is gone, so nothing may be reverted.
 assert.equal(revertRegion(before,after,'Wind limit is 28 knots.\nWe found 5 empty nests.\n'),null);
 // Typing elsewhere keeps the revert exact.
 assert.equal(revertRegion(before,after,'Wind limit is 25 knots.\nWe found 5 empty nests. Ada\n'),'Wind limit is 22 knots.\nWe found 5 empty nests. Ada\n');
 const b2='Salinity 8 ppt. Depth is 8 m.',a2='Salinity 9 ppt. Depth is 8 m.';
 assert.equal(revertRegion(b2,a2,'Salinity 7 ppt. Depth is 9 m.'),null);
});

test('revertRegion never splits a word the user extended at the start or end of the note', async () => {
 const {revertRegion}=await import('../src/core');
 assert.equal(revertRegion('# Foo\nDelete me','# Foo','# Foobar'),null);
 assert.equal(revertRegion('Delete me\nFoo','Foo','BarFoo'),null);
 assert.equal(revertRegion('# Foo\nDelete me','# Foo','# Foo\nnew line'),'# Foo\nDelete me\nnew line');
});

test('stripFence preserves separate fenced blocks',()=>{
 const reply='```markdown\nfirst\n```\nprose\n```markdown\nsecond\n```';
 assert.equal(stripFence(reply),reply);
 assert.equal(stripFence(reply.replace(/\n/g,'\r\n')),reply.replace(/\n/g,'\r\n'));
});

test('only absent data starts with editor highlights',async()=>{
 const {readSettings,migrateSettings}=await import('../src/core');
 for(const read of [readSettings,migrateSettings]){
  for(const absent of [null,undefined])assert.equal(read(absent).diffView,'highlights');
  for(const existing of [{},{schemaVersion:3},{platforms:{mac:{}}}])assert.equal(read(existing).diffView,'none');
  for(const diffView of ['none','split','highlights'])assert.equal(read({diffView}).diffView,diffView);
 }
});

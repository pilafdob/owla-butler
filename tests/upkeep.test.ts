import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,PLATFORM_SETTINGS,migrateSettings,readSettings,writeSettings} from '../src/core';
import type {GraphSource} from '../src/vault-graph';
import {
 INBOX_MIN_AGE_MS,
 MAX_BROKEN_LINKS,
 MAX_BROKEN_NOTES,
 MAX_INBOX_NOTES,
 MAX_MOVES,
 MAX_ORPHANS,
 PROMPT_FOLDERS_MAX_BYTES,
 PROMPT_MAX_BYTES,
 UPKEEP_INSTRUCTIONS,
 UpkeepRunner,
 buildInboxMoves,
 candidateFolders,
 collectBrokenLinks,
 collectOrphans,
 countBrokenLinks,
 countOrphans,
 addDeclined,
 declineKey,
 decodeDeclined,
 decodeUpkeepResults,
 filterExistingUpkeepResults,
 fitFolders,
 hasUpkeepResults,
 inboxFilingPrompt,
 inboxNotes,
 parseFolderAnswer,
 templatesFolder,
 upkeepDue,
 type UpkeepResults,
} from '../src/upkeep';

function makeGraph(
 notes:string[],
 resolvedLinks:Record<string,Record<string,number>>={},
 unresolvedLinks:Record<string,Record<string,number>>={},
 allowed:(path:string)=>boolean=path=>!path.startsWith('Private/')&&!path.startsWith('.obsidian/')
):GraphSource{
 return {resolvedLinks,unresolvedLinks,notes:()=>notes,tags:()=>[],properties:()=>null,allowed};
}

test('upkeepDue compares local calendar days and treats last=0 as due',()=>{
 const morning=new Date(2026,11,19,0,0,1).getTime();
 const lateSameDay=new Date(2026,11,19,23,59,59).getTime();
 const lateYesterday=new Date(2026,11,18,23,59,59).getTime();
 const nextDay=new Date(2026,11,20,0,0,0).getTime();
 const prevMonth=new Date(2026,10,30,23,59,59).getTime();
 const prevYear=new Date(2025,11,31,23,59,59).getTime();
 assert.equal(upkeepDue(0,morning),true);
 assert.equal(upkeepDue(-1,morning),true);
 assert.equal(upkeepDue(Number.NaN,morning),true);
 assert.equal(upkeepDue(morning,lateSameDay),false);
 assert.equal(upkeepDue(lateSameDay,morning),false);
 assert.equal(upkeepDue(lateYesterday,morning),true);
 assert.equal(upkeepDue(prevMonth,morning),true);
 assert.equal(upkeepDue(prevYear,morning),true);
 assert.equal(upkeepDue(nextDay,morning),false);
 assert.equal(upkeepDue(0,Number.NaN),false);
});

test('upkeep settings default off, migrate defensively and stay vault-scoped',()=>{
 assert.equal(DEFAULTS.vaultUpkeep,false);
 assert.equal(DEFAULTS.upkeepInbox,'root');
 assert.equal(DEFAULTS.upkeepInboxFolder,'');
 assert.equal(DEFAULTS.upkeepLastRun,0);
 for(const key of ['vaultUpkeep','upkeepInbox','upkeepInboxFolder','upkeepLastRun'] as const){
  assert.equal((PLATFORM_SETTINGS as readonly string[]).includes(key),false);
 }
 assert.equal(migrateSettings(null).vaultUpkeep,false);
 assert.equal(migrateSettings({vaultUpkeep:'true'}).vaultUpkeep,false);
 assert.equal(migrateSettings({vaultUpkeep:1}).vaultUpkeep,false);
 assert.equal(migrateSettings({vaultUpkeep:true}).vaultUpkeep,true);
 assert.equal(migrateSettings({upkeepInbox:'untagged'}).upkeepInbox,'untagged');
 assert.equal(migrateSettings({upkeepInbox:'folder'}).upkeepInbox,'folder');
 assert.equal(migrateSettings({upkeepInbox:'invalid'}).upkeepInbox,'root');
 assert.equal(migrateSettings({upkeepInboxFolder:'  /Inbox/Quick/  '}).upkeepInboxFolder,'Inbox/Quick');
 assert.equal(migrateSettings({upkeepLastRun:12345}).upkeepLastRun,12345);
 assert.equal(migrateSettings({upkeepLastRun:-5}).upkeepLastRun,0);
 assert.equal(migrateSettings({upkeepLastRun:'12345'}).upkeepLastRun,0);
 assert.equal(migrateSettings({upkeepLastRun:Number.NaN}).upkeepLastRun,0);
 const saved=writeSettings({...DEFAULTS,vaultUpkeep:true,upkeepInbox:'folder',upkeepInboxFolder:'Inbox',upkeepLastRun:999},{},'mac');
 const win=readSettings(saved,'windows');
 assert.equal(win.vaultUpkeep,true);
 assert.equal(win.upkeepInbox,'folder');
 assert.equal(win.upkeepInboxFolder,'Inbox');
 assert.equal(win.upkeepLastRun,999);
});

test('inboxNotes filters by mode, age, Excalidraw, exclusions, pending set and 20-note cap',()=>{
 const now=10_000_000;
 const old=now-INBOX_MIN_AGE_MS;
 const fresh=now-INBOX_MIN_AGE_MS+1;
 const entries=[
  {path:'Root.md',mtime:old-100,tags:[]},
  {path:'Tagged.md',mtime:old-50,tags:['#work']},
  {path:'Fresh.md',mtime:fresh,tags:[]},
  {path:'Drawing.excalidraw.md',mtime:old,tags:[]},
  {path:'FrontmatterDrawing.md',mtime:old,tags:[],excalidraw:true},
  {path:'Pending.md',mtime:old,tags:[]},
  {path:'Inbox/Direct.md',mtime:old-10,tags:[]},
  {path:'Inbox/Sub/Nested.md',mtime:old,tags:[]},
  {path:'Private/Secret.md',mtime:old,tags:[]},
  {path:'.hidden/Note.md',mtime:old,tags:[]},
  {path:'notes.txt',mtime:old,tags:[]},
 ];
 assert.deepEqual(
  inboxNotes(entries,{mode:'root',excluded:'Private',now,pendingPaths:new Set(['pending.md'])}).map(e=>e.path),
  ['Tagged.md','Root.md']
 );
 assert.deepEqual(
  inboxNotes(entries,{mode:'untagged',excluded:'Private',now,pendingPaths:new Set(['Pending.md'])}).map(e=>e.path),
  ['Root.md']
 );
 assert.deepEqual(
  inboxNotes(entries,{mode:'folder',folder:'inbox',excluded:'Private',now}).map(e=>e.path),
  ['Inbox/Direct.md']
 );
 assert.deepEqual(inboxNotes(entries,{mode:'folder',folder:'',now}),[]);
 assert.deepEqual(inboxNotes(entries,{mode:'folder',folder:'../Outside',now}),[]);
 assert.deepEqual(inboxNotes(entries,{mode:'folder',folder:'Private',excluded:'Private',now}),[]);
 const many=Array.from({length:30},(_,i)=>({path:`Note-${String(i).padStart(2,'0')}.md`,mtime:old-i*1000}));
 const capped=inboxNotes(many,{mode:'root',now});
 assert.equal(capped.length,MAX_INBOX_NOTES);
 assert.equal(capped[0].path,'Note-00.md');
 assert.equal(capped[19].path,'Note-19.md');
});

test('candidateFolders excludes root, inbox, hidden, excluded and templates folders, orders and caps',()=>{
 const notes=[
  'Root.md',
  'Inbox/a.md',
  'Inbox/Sub/b.md',
  'Templates/Daily.md',
  'templates/Meeting/Weekly.md',
  'TemplatesArchive/Keep.md',
  'Private/x.md',
  'Private/Sub/y.md',
  '.obsidian/cfg.md',
  'Notes/.secret/z.md',
  'Beta/1.md',
  'Beta/2.md',
  'Alpha/1.md',
  'Alpha/2.md',
  'Gamma/1.md',
 ];
 assert.deepEqual(
  candidateFolders(notes,{mode:'folder',inboxFolder:'inbox',excluded:'Private',templatesFolder:'Templates'}),
  ['Alpha','Beta','Gamma','Inbox/Sub','TemplatesArchive']
 );
 assert.deepEqual(
  candidateFolders(notes,{mode:'root',inboxFolder:'Inbox',excluded:'Private',templatesFolder:'Templates'}),
  ['Alpha','Beta','Gamma','Inbox','Inbox/Sub','TemplatesArchive']
 );
 assert.deepEqual(fitFolders(['AAAA','BBBB','CCCC'],9),['AAAA','BBBB']);
 assert.deepEqual(
  candidateFolders(['AA/1.md','BB/1.md','CC/1.md'],{maxBytes:5}),
  ['AA','BB']
 );
});

test('templatesFolder reads core plugin config defensively',()=>{
 assert.equal(templatesFolder(null),'');
 assert.equal(templatesFolder({}),'');
 assert.equal(templatesFolder({internalPlugins:{plugins:{templates:{enabled:false,instance:{options:{folder:'Templates'}}}}}}),'');
 assert.equal(templatesFolder({internalPlugins:{plugins:{templates:{enabled:true,instance:{options:{folder:' /Templates/Base/ '}}}}}}),'Templates/Base');
 const throwing={get internalPlugins(){throw Error('boom');}};
 assert.equal(templatesFolder(throwing),'');
});

test('inboxFilingPrompt stays within 2400 UTF-8 bytes with 500 folders and non-ASCII text',()=>{
 assert.ok(UPKEEP_INSTRUCTIONS.length<=160);
 const folders=Array.from({length:500},(_,i)=>`Bereich/Ordner-über-${i}`);
 const title='日本語タイトル🌳'.repeat(200);
 const body='---\ntags: [secret-frontmatter]\n---\n\n'+'émoji 🦊 '.repeat(1000);
 const prompt=inboxFilingPrompt(title,body,folders);
 assert.ok(prompt);
 assert.ok(prompt.folders.length>0&&prompt.folders.length<500);
 assert.ok(Buffer.byteLength(prompt.folders.join('\n'),'utf8')<=PROMPT_FOLDERS_MAX_BYTES);
 assert.ok(Buffer.byteLength(prompt.text,'utf8')<=PROMPT_MAX_BYTES);
 assert.equal(prompt.text.includes('secret-frontmatter'),false);
 assert.equal(prompt.text.includes('Note title: '),true);
 assert.equal(inboxFilingPrompt('Note','Body',[]),null);
});

test('parseFolderAnswer accepts only exact case-insensitive candidate matches',()=>{
 const candidates=['Projects/Alpha','Reading/Café'];
 assert.equal(parseFolderAnswer('Projects/Alpha',candidates),'Projects/Alpha');
 assert.equal(parseFolderAnswer('  "projects/alpha/"  ',candidates),'Projects/Alpha');
 assert.equal(parseFolderAnswer('`PROJECTS/ALPHA/`',candidates),'Projects/Alpha');
 assert.equal(parseFolderAnswer('Folder: "Projects/Alpha/"',candidates),'Projects/Alpha');
 assert.equal(parseFolderAnswer("Folder: 'reading/cafe\u0301/'",candidates),'Reading/Café');
 assert.equal(parseFolderAnswer('NONE',candidates),null);
 assert.equal(parseFolderAnswer('  "none"  ',candidates),null);
 assert.equal(parseFolderAnswer('Folder: NONE',candidates),null);
 assert.equal(parseFolderAnswer('Projects/Unknown',candidates),null);
 assert.equal(parseFolderAnswer('Projects/Alpha because it matches',candidates),null);
 assert.equal(parseFolderAnswer('Projects/Alpha\nExtra line',candidates),null);
 assert.equal(parseFolderAnswer('',candidates),null);
 assert.equal(parseFolderAnswer(null,candidates),null);
});

test('buildInboxMoves skips existing destinations, duplicate destinations and same-folder moves',()=>{
 const moves=buildInboxMoves(
  [
   {from:'Alpha.md',folder:'Projects'},
   {from:'Inbox/Alpha.md',folder:'Projects'},
   {from:'Taken.md',folder:'Projects'},
   {from:'Projects/Same.md',folder:'projects'},
   {from:'Secret.md',folder:'Private'},
  ],
  ['Projects/taken.md','Projects/Same.md','Alpha.md','Inbox/Alpha.md','Taken.md'],
  'Private'
 );
 assert.deepEqual(moves,[{from:'Alpha.md',to:'Projects/Alpha.md'}]);
});

test('decodeUpkeepResults drops invalid entries and enforces caps',()=>{
 assert.equal(decodeUpkeepResults(null),null);
 assert.equal(decodeUpkeepResults('nope'),null);
 assert.equal(decodeUpkeepResults([]),null);
 assert.equal(decodeUpkeepResults({at:0,broken:[],orphans:[],moves:[]}),null);
 assert.equal(decodeUpkeepResults({at:'bad',broken:[],orphans:[],moves:[]}),null);
 const mixed=decodeUpkeepResults({
  at:1234,
  broken:[
   {path:'A.md',links:['Missing1','Missing1',42,'  ','Missing2']},
   {path:'Private/X.md',links:['M']},
   {path:'../bad.md',links:['M']},
   {path:'NoLinks.md',links:['  ']},
   {path:'a.md',links:['Dup']},
  ],
  orphans:['Orphan.md','orphan.md','Private/P.md',123,'.hidden/H.md'],
  moves:[
   {from:'A.md',to:'Folder/A.md'},
   {from:'a.md',to:'Other/A.md'},
   {from:'B.md',to:'folder/A.md'},
   {from:'Same.md',to:'same.md'},
   {from:'Bad.md',to:'Folder/Bad?.md'},
   {from:'C.md',to:'Private/C.md'},
  ]
 },'Private');
 assert.deepEqual(mixed,{
  at:1234,
  broken:[{path:'A.md',links:['Missing1','Missing2']}],
  orphans:['Orphan.md'],
  moves:[{from:'A.md',to:'Folder/A.md'}],
  brokenTotal:2,
  orphanTotal:1,
  scans:{}
 });
 const oversized=decodeUpkeepResults({
  at:1234,
  broken:Array.from({length:120},(_,i)=>({path:`B${i}.md`,links:Array.from({length:8},(_,j)=>`L${j}`)})),
  orphans:Array.from({length:130},(_,i)=>`O${i}.md`),
  moves:Array.from({length:30},(_,i)=>({from:`M${i}.md`,to:`F/M${i}.md`})),
 });
 assert.ok(oversized);
 assert.equal(oversized.broken.length,MAX_BROKEN_NOTES);
 assert.equal(oversized.broken[0].links.length,MAX_BROKEN_LINKS);
 assert.equal(oversized.orphans.length,MAX_ORPHANS);
 assert.equal(oversized.moves.length,MAX_MOVES);
 assert.equal(hasUpkeepResults({at:1,broken:[],orphans:[],moves:[],brokenTotal:0,orphanTotal:0,scans:{}}),false);
 assert.equal(hasUpkeepResults(oversized),true);
 const filtered=filterExistingUpkeepResults(
  {at:1,broken:[{path:'Keep.md',links:['X']},{path:'Gone.md',links:['Y']}],orphans:['Keep.md','Gone.md'],moves:[{from:'Keep.md',to:'F/Keep.md'},{from:'Gone.md',to:'F/Gone.md'},{from:'Taken.md',to:'F/Taken.md'}],brokenTotal:2,orphanTotal:2,scans:{}},
  path=>path!=='Gone.md',
  path=>path!=='F/Taken.md'
 );
 assert.deepEqual(filtered,{at:1,broken:[{path:'Keep.md',links:['X']}],orphans:['Keep.md'],moves:[{from:'Keep.md',to:'F/Keep.md'}],brokenTotal:1,orphanTotal:1,scans:{}});
});

test('collectBrokenLinks and collectOrphans reuse vault-graph and exclude hidden/excluded notes',()=>{
 const notes=[
  'Hub.md',
  'Spoke.md',
  'OutgoingOnly.md',
  'SelfLink.md',
  'PrivateLinkOnly.md',
  'TrueOrphan.md',
  'Private/Hidden.md',
  '.obsidian/Internal.md',
 ];
 const resolved:Record<string,Record<string,number>>={
  'Hub.md':{'Spoke.md':1},
  'OutgoingOnly.md':{'Hub.md':1},
  'SelfLink.md':{'SelfLink.md':1},
  'PrivateLinkOnly.md':{'Private/Hidden.md':1},
  'Private/Hidden.md':{'TrueOrphan.md':1},
 };
 const unresolved:Record<string,Record<string,number>>={
  'Hub.md':{'Missing A':1,'Missing B':1},
  'Private/Hidden.md':{'Secret Missing':1},
  '.obsidian/Internal.md':{'Internal Missing':1},
 };
 const source=makeGraph(notes,resolved,unresolved);
 assert.deepEqual(collectBrokenLinks(source),[{path:'Hub.md',links:['Missing A','Missing B']}]);
 assert.deepEqual(collectOrphans(source),['PrivateLinkOnly.md','SelfLink.md','TrueOrphan.md']);
 const manyNotes=Array.from({length:120},(_,i)=>`N${String(i).padStart(3,'0')}.md`);
 const manyUnresolved=Object.fromEntries(manyNotes.map(p=>[p,Object.fromEntries(Array.from({length:7},(_,j)=>[`M${j}`,1]))]));
 const bigSource=makeGraph(manyNotes,{},manyUnresolved);
 const broken=collectBrokenLinks(bigSource);
 assert.equal(broken.length,MAX_BROKEN_NOTES);
 assert.ok(broken.every(item=>item.links.length===MAX_BROKEN_LINKS));
 assert.equal(collectOrphans(bigSource).length,MAX_ORPHANS);
 // The home view shows real totals, not the capped stored lists.
 assert.equal(countBrokenLinks(source),2);
 assert.equal(countOrphans(source),3);
 assert.equal(countBrokenLinks(bigSource),120*7);
 assert.equal(countOrphans(bigSource),120);
});

test('decodeUpkeepResults never reports totals below the stored lists',()=>{
 const decoded=decodeUpkeepResults({at:1,broken:[{path:'A.md',links:['X','Y']}],orphans:['B.md'],moves:[],brokenTotal:1,orphanTotal:'9'});
 assert.equal(decoded?.brokenTotal,2);
 assert.equal(decoded?.orphanTotal,1);
 assert.equal(decodeUpkeepResults({at:1,broken:[],orphans:['B.md'],moves:[],brokenTotal:640,orphanTotal:250})?.orphanTotal,250);
});

test('UpkeepRunner produces moves with fake Smart Assist and skips one failed answer',async()=>{
 const now=10_000_000;
 const old=now-INBOX_MIN_AGE_MS-1000;
 let completed:{value:UpkeepResults|null}={value:null};
 const prompts:string[]=[];
 const runner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:true}),
  graphSource:()=>makeGraph(['Alpha.md','Beta.md','Projects/Seed.md','Broken.md'],{'Projects/Seed.md':{'Projects/Seed.md':1}},{'Broken.md':{'Gone':1}}),
  inboxEntries:()=>[{path:'Alpha.md',mtime:old},{path:'Beta.md',mtime:old-100}],
  notePaths:()=>['Alpha.md','Beta.md','Projects/Seed.md','Broken.md'],
  existingPaths:()=>['Alpha.md','Beta.md','Projects/Seed.md','Broken.md','Projects'],
  readNote:async path=>`Body of ${path}`,
  templatesFolder:()=>'',
  canRunModel:()=>true,
  now:()=>now,
  assist:async req=>{
   prompts.push(req.text);
   if(req.text.includes('Note title: Alpha'))throw Error('transient');
   return '  "projects/"  ';
  },
  onComplete:results=>{completed.value=results;}
 });
 const result=await runner.run();
 assert.equal(prompts.length,2);
 assert.ok(result);
 assert.deepEqual(result,completed.value);
 assert.equal(result.at,now);
 assert.deepEqual(result.broken,[{path:'Broken.md',links:['Gone']}]);
 assert.deepEqual(result.moves,[{from:'Beta.md',to:'Projects/Beta.md'}]);
});

test('UpkeepRunner never suggests a move the user declined',async()=>{
 const now=10_000_000,old=now-INBOX_MIN_AGE_MS-1000;
 const declined=new Set(addDeclined([],[{from:'beta.md',to:'projects/BETA.md'}]));
 const runner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:true}),
  graphSource:()=>makeGraph(['Alpha.md','Beta.md','Projects/Seed.md'],{},{}),
  inboxEntries:()=>[{path:'Alpha.md',mtime:old},{path:'Beta.md',mtime:old-100}],
  notePaths:()=>['Alpha.md','Beta.md','Projects/Seed.md'],
  existingPaths:()=>['Alpha.md','Beta.md','Projects/Seed.md','Projects'],
  readNote:async path=>`Body of ${path}`,
  templatesFolder:()=>'',
  canRunModel:()=>true,
  now:()=>now,
  assist:async()=>'Projects',
  declined:()=>declined,
  onComplete:()=>{}
 });
 assert.deepEqual((await runner.run())?.moves,[{from:'Alpha.md',to:'Projects/Alpha.md'}]);
});

test('declined upkeep moves are deduplicated, capped and decoded defensively',()=>{
 const move={from:'A.md',to:'F/A.md'};
 assert.deepEqual(addDeclined(addDeclined([],[move]),[move]),[declineKey(move)]);
 const many=Array.from({length:600},(_,i)=>({from:`N${i}.md`,to:`F/N${i}.md`}));
 const kept=addDeclined([],many);
 assert.equal(kept.length,500);
 assert.equal(kept.at(-1),declineKey(many[599]));
 assert.deepEqual(decodeDeclined('x'),[]);
 assert.deepEqual(decodeDeclined([1,'no-separator',declineKey(move),declineKey(move)]),[declineKey(move)]);
});

test('UpkeepRunner still records broken links and orphans when no engine is available',async()=>{
 const now=10_000_000;
 let called=0;
 let completed:{value:UpkeepResults|null}={value:null};
 const runner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:true}),
  graphSource:()=>makeGraph(['Orphan.md','Broken.md'],{},{'Broken.md':{'Missing':1}}),
  inboxEntries:()=>[{path:'Orphan.md',mtime:now-INBOX_MIN_AGE_MS-1000}],
  notePaths:()=>['Orphan.md','Broken.md','Projects/Seed.md'],
  existingPaths:()=>['Orphan.md','Broken.md','Projects/Seed.md','Projects'],
  readNote:async()=>{throw Error('should not read');},
  templatesFolder:()=>'',
  canRunModel:()=>false,
  now:()=>now,
  assist:async()=>{called++;return 'Projects';},
  onComplete:results=>{completed.value=results;}
 });
 const result=await runner.run();
 assert.equal(called,0);
 assert.ok(result);
 assert.deepEqual(result,completed.value);
 assert.deepEqual(result.broken,[{path:'Broken.md',links:['Missing']}]);
 assert.deepEqual(result.orphans,['Broken.md','Orphan.md']);
 assert.deepEqual(result.moves,[]);
});

test('UpkeepRunner aborts further requests and stays single-flight',async()=>{
 const now=10_000_000;
 const old=now-INBOX_MIN_AGE_MS-1000;
 let assistCalls=0,completedCalls=0;
 const runner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:true}),
  graphSource:()=>makeGraph(['A.md','B.md','Projects/Seed.md']),
  inboxEntries:()=>[{path:'A.md',mtime:old},{path:'B.md',mtime:old-100}],
  notePaths:()=>['A.md','B.md','Projects/Seed.md'],
  existingPaths:()=>['A.md','B.md','Projects/Seed.md','Projects'],
  readNote:async()=>'text',
  templatesFolder:()=>'',
  canRunModel:()=>true,
  now:()=>now,
  assist:async req=>{
   assistCalls++;
   runner.abort();
   assert.equal(req.signal.aborted,true);
   return null;
  },
  onComplete:()=>{completedCalls++;}
 });
 const first=runner.run();
 const second=runner.run();
 assert.equal(first,second);
 assert.equal(await first,null);
 assert.equal(assistCalls,1);
 assert.equal(completedCalls,0);
 assert.equal(runner.running,false);
});

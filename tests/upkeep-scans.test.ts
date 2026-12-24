import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {DEFAULTS,PLATFORM_SETTINGS,allowedPath,migrateSettings,readSettings,writeSettings} from '../src/core';
import type {GraphSource} from '../src/vault-graph';
import {
 LARGE_NOTE_WORD_CANDIDATE_BYTES,
 MAX_CANVAS_FILE_BYTES,
 MAX_CANVAS_FILES,
 MAX_LARGE_READS,
 MAX_RELATED_PATHS,
 MAX_SCAN_DETAIL,
 MAX_SCAN_ITEMS,
 MAX_STUB_READS,
 STALE_TASK_MS,
 UPKEEP_SCANS,
 UPKEEP_SCAN_IDS,
 UpkeepRunner,
 decodeUpkeepResults,
 filterExistingUpkeepResults,
 formatFindingDetail,
 hasUpkeepResults,
 upkeepReport,
 type UpkeepFileInfo,
 type UpkeepNoteMeta,
 type UpkeepResults,
 type UpkeepScanId,
 type UpkeepSource,
} from '../src/upkeep';
import {loadMain} from './helpers/load-main';

interface FixtureOptions{
 notes?:UpkeepFileInfo[];
 files?:UpkeepFileInfo[];
 folders?:string[];
 metas?:Record<string,UpkeepNoteMeta|null>;
 bodies?:Record<string,string>;
 resolvedLinks?:Record<string,Record<string,number>>;
 unresolvedLinks?:Record<string,Record<string,number>>;
 linkMap?:Record<string,string>;
 templatesFolder?:string;
 excludedFolders?:string;
 configDir?:string;
 readFile?:(path:string)=>Promise<string>;
}

function makeFixture(opts:FixtureOptions={}){
 const notes=opts.notes??[];
 const files=opts.files??[];
 const folders=opts.folders??[];
 const metas=opts.metas??{};
 const bodies=opts.bodies??{};
 const resolvedLinks=opts.resolvedLinks??{};
 const unresolvedLinks=opts.unresolvedLinks??{};
 const excluded=opts.excludedFolders??'';
 const configDir=opts.configDir??'.obsidian';
 const allByPath=new Map<string,string>();
 for(const n of notes)allByPath.set(n.path.toLowerCase(),n.path);
 for(const f of files)allByPath.set(f.path.toLowerCase(),f.path);
 const byName=new Map<string,string>();
 for(const n of notes){
  const name=n.path.slice(n.path.lastIndexOf('/')+1).replace(/\.md$/i,'').toLowerCase();
  if(!byName.has(name))byName.set(name,n.path);
 }
 for(const f of files){
  const name=f.path.slice(f.path.lastIndexOf('/')+1).toLowerCase();
  if(!byName.has(name))byName.set(name,f.path);
 }
 const readPaths:string[]=[];
 const isAllowed=(path:string,ext:string|null=null)=>allowedPath(path,excluded,ext)&&!(configDir&&(path===configDir||path.startsWith(configDir+'/')));
 const graphSource:GraphSource={
  resolvedLinks,
  unresolvedLinks,
  notes:()=>notes.map(n=>n.path),
  tags:path=>[...(metas[path]?.tags??[])],
  properties:path=>metas[path]?.frontmatter??null,
  allowed:path=>isAllowed(path,'md'),
 };
 const upkeepSource:UpkeepSource={
  resolvedLinks,
  unresolvedLinks,
  notes:()=>notes,
  files:()=>files,
  folders:()=>folders,
  meta:path=>metas[path]??null,
  resolveLink:(linkpath)=>{
   if(opts.linkMap&&linkpath in opts.linkMap)return opts.linkMap[linkpath];
   const low=linkpath.toLowerCase();
   return allByPath.get(low)??allByPath.get(low+'.md')??byName.get(low)??null;
  },
  allowed:path=>isAllowed(path,null),
  allowedNote:path=>isAllowed(path,'md'),
  readFile:async path=>{
   readPaths.push(path);
   if(opts.readFile)return opts.readFile(path);
   if(!(path in bodies))throw Error('missing '+path);
   return bodies[path];
  },
  templatesFolder:()=>opts.templatesFolder??'',
  excludedFolders:excluded,
  configDir,
 };
 return {graphSource,upkeepSource,readPaths};
}

async function runScans(
 fixture:ReturnType<typeof makeFixture>,
 overrides:{only?:UpkeepScanId[];excludedFolders?:string;now?:number;yield?:()=>Promise<void>}={}
):Promise<UpkeepResults>{
 const upkeepScans=Object.fromEntries(
  UPKEEP_SCAN_IDS.map(id=>[id,overrides.only?overrides.only.includes(id):true])
 ) as Record<UpkeepScanId,boolean>;
 let completed:{value:UpkeepResults|null}={value:null};
 const runner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:false,upkeepScans,excludedFolders:overrides.excludedFolders??''}),
  graphSource:()=>fixture.graphSource,
  upkeepSource:()=>fixture.upkeepSource,
  yield:overrides.yield??(async()=>{}),
  inboxEntries:()=>[],
  notePaths:()=>[],
  existingPaths:()=>[],
  readNote:async()=>'',
  templatesFolder:()=>'',
  assist:async()=>null,
  canRunModel:()=>false,
  now:()=>overrides.now??Date.UTC(2026,11,19),
  onComplete:r=>{completed.value=r;}
 });
 const res=await runner.run();
 assert.ok(res);
 assert.deepEqual(res,completed.value);
 return res;
}

const note=(path:string,size=100,mtime=Date.UTC(2026,11,1)):UpkeepFileInfo=>({path,stat:{size,mtime}});
const file=(path:string,size=1024,mtime=Date.UTC(2026,11,1)):UpkeepFileInfo=>({path,stat:{size,mtime}});

test('UPKEEP_SCANS lists all 10 scans with complete metadata',()=>{
 assert.deepEqual(UPKEEP_SCANS.map(s=>s.id),UPKEEP_SCAN_IDS);
 assert.equal(UPKEEP_SCANS.length,10);
 for(const scan of UPKEEP_SCANS){
  assert.ok(scan.label.singular.length>0);
  assert.ok(scan.label.plural.length>0);
  assert.ok(scan.title.length>0);
  assert.ok(scan.description.length>0);
 }
});

test('upkeepScans settings default all true, drop unknown keys, fill missing keys and stay vault-scoped',()=>{
 assert.equal((PLATFORM_SETTINGS as readonly string[]).includes('upkeepScans'),false);
 for(const id of UPKEEP_SCAN_IDS)assert.equal(DEFAULTS.upkeepScans[id],true);
 const migrated=migrateSettings({upkeepScans:{duplicateTitles:false,stubNotes:'false',bogusKey:false}});
 assert.equal(migrated.upkeepScans.duplicateTitles,false);
 assert.equal(migrated.upkeepScans.stubNotes,true);
 assert.equal(migrated.upkeepScans.folderIssues,true);
 assert.equal('bogusKey' in migrated.upkeepScans,false);
 assert.deepEqual(Object.keys(migrated.upkeepScans).sort(),[...UPKEEP_SCAN_IDS].sort());
 const saved=writeSettings({...DEFAULTS,upkeepScans:{...DEFAULTS.upkeepScans,largeNotes:false,tagHygiene:false}},{},'mac');
 const win=readSettings(saved,'windows');
 assert.equal(win.upkeepScans.largeNotes,false);
 assert.equal(win.upkeepScans.tagHygiene,false);
 assert.equal(win.upkeepScans.deadAnchors,true);
});

test('duplicateTitles catches case, umlaut, sharp-s and Unicode normalization twins across folders only',async()=>{
 const fx=makeFixture({
  notes:[
   note('A/Straße.md'),
   note('B/STRAẞE.md'),
   note('A/Cafe\u0301.md'),
   note('B/café.md'),
   note('A/Same.md'),
   note('A/same.md'), // same folder: must not flag
   note('A/Unique.md'),
   note('Private/Unique.md'), // excluded
   note('.hidden/Unique.md'), // hidden
  ],
  excludedFolders:'Private',
 });
 const res=await runScans(fx,{only:['duplicateTitles'],excludedFolders:'Private'});
 const got=res.scans.duplicateTitles!;
 assert.equal(got.total,4);
 assert.deepEqual(got.items.map(i=>i.path),['A/Cafe\u0301.md','B/café.md','A/Straße.md','B/STRAẞE.md']);
 assert.equal(got.items[0].detail,undefined);
 assert.deepEqual(got.items[0].related,['B/café.md']);
 assert.match(formatFindingDetail('duplicateTitles',got.items[0])??'',/Also in: B\/café\.md/);
});

test('duplicateTitles caps at 100 items, preserves real total and abbreviates large groups',async()=>{
 const notes=Array.from({length:120},(_,i)=>note(`F${i}/Shared.md`));
 const res=await runScans(makeFixture({notes}),{only:['duplicateTitles']});
 const got=res.scans.duplicateTitles!;
 assert.equal(got.total,120);
 assert.equal(got.items.length,MAX_SCAN_ITEMS);
 assert.equal(got.items[0].detail,undefined);
 assert.equal(got.items[0].related?.length,MAX_RELATED_PATHS);
 assert.equal(got.items[0].relatedExtra,114);
 assert.match(formatFindingDetail('duplicateTitles',got.items[0])??'',/\+114 more$/);
});

test('stubNotes uses sizes before bounded reads, catches embed-only/umlaut stubs and skips templates/Excalidraw',async()=>{
 const bodies:Record<string,string>={
  'ReadShort.md':'---\ntitle: x\n---\n![[photo.png]]',
  'ReadLink.md':'[[Other note]]',
  'ReadUmlaut.md':'äöüß '.repeat(6), // 30 chars, 54 bytes
  'ReadFull.md':'a'.repeat(50),
  'ReadBoundary40.md':'x'.repeat(40),
 };
 const fx=makeFixture({
  notes:[
   note('Empty.md',0),
   note('FmOnly.md',40),
   note('TinyNoRead.md',15),
   note('ReadShort.md',60),
   note('ReadLink.md',60),
   note('ReadUmlaut.md',54),
   note('ReadFull.md',50),
   note('ReadBoundary40.md',40),
   note('Big.md',500),
   note('Templates/Tiny.md',5),
   note('Drawing.excalidraw.md',5),
   note('FmDrawing.md',5),
   note('Private/Tiny.md',5),
  ],
  metas:{
   'FmOnly.md':{frontmatter:{title:'x'},frontmatterEndOffset:40},
   'ReadShort.md':{frontmatter:{title:'x'},frontmatterEndOffset:17},
   'ReadLink.md':{},
   'ReadUmlaut.md':{},
   'ReadFull.md':{},
   'ReadBoundary40.md':{},
   'Big.md':{},
   'FmDrawing.md':{frontmatter:{'excalidraw-plugin':'parsed'}},
  },
  bodies,
  templatesFolder:'Templates',
  excludedFolders:'Private',
 });
 const res=await runScans(fx,{only:['stubNotes'],excludedFolders:'Private'});
 const got=res.scans.stubNotes!;
 assert.deepEqual(got.items.map(i=>i.path),['Empty.md','FmOnly.md','ReadLink.md','ReadShort.md','ReadUmlaut.md','TinyNoRead.md']);
 assert.equal(fx.readPaths.includes('Empty.md'),false);
 assert.equal(fx.readPaths.includes('FmOnly.md'),false);
 assert.equal(fx.readPaths.includes('TinyNoRead.md'),false);
 assert.equal(fx.readPaths.includes('Big.md'),false);
 assert.equal(fx.readPaths.includes('ReadShort.md'),true);
});

test('stubNotes bounds the number of body reads',async()=>{
 const notes=Array.from({length:MAX_STUB_READS+50},(_,i)=>note(`N${i}.md`,80));
 const bodies=Object.fromEntries(notes.map(n=>[n.path,'short']));
 const metas=Object.fromEntries(notes.map(n=>[n.path,{}]));
 const fx=makeFixture({notes,bodies,metas});
 const res=await runScans(fx,{only:['stubNotes']});
 assert.equal(fx.readPaths.length,MAX_STUB_READS);
 assert.equal(res.scans.stubNotes!.total,MAX_STUB_READS);
 assert.equal(res.scans.stubNotes!.items.length,MAX_SCAN_ITEMS);
});

test('missingProperties checks >=70% in folders with >=5 notes, ignores position, templates and Excalidraw',async()=>{
 const notes=[
  ...Array.from({length:4},(_,i)=>note(`Projects/P${i}.md`)),
  note('Projects/P4.md'),
  note('Projects/Draw.excalidraw.md'),
  note('Projects/FmDraw.md'),
  ...Array.from({length:10},(_,i)=>note(`Ten/T${i}.md`)),
  ...Array.from({length:4},(_,i)=>note(`Small/S${i}.md`)),
  ...Array.from({length:5},(_,i)=>note(`Templates/Tpl${i}.md`)),
  ...Array.from({length:5},(_,i)=>note(`Root${i}.md`)),
 ];
 const metas:Record<string,UpkeepNoteMeta>={
  'Projects/P0.md':{frontmatter:{status:'open',owner:'a',position:{start:{line:0}}}},
  'Projects/P1.md':{frontmatter:{Status:'done',owner:'b',position:{start:{line:0}}}},
  'Projects/P2.md':{frontmatter:{status:'open',owner:'c',position:{start:{line:0}}}},
  'Projects/P3.md':{frontmatter:{status:'open',position:{start:{line:0}}}},
  'Projects/P4.md':{frontmatter:{extra:'yes'}},
  'Projects/FmDraw.md':{frontmatter:{'excalidraw-plugin':'parsed'}},
  // 7 of 10 have `übersicht` (exact 70%)
  ...Object.fromEntries(Array.from({length:7},(_,i)=>[`Ten/T${i}.md`,{frontmatter:{übersicht:'ja'}}])),
  // 3 of 4 in Small
  'Small/S0.md':{frontmatter:{a:1}},'Small/S1.md':{frontmatter:{a:1}},'Small/S2.md':{frontmatter:{a:1}},
  // 4 of 5 in Templates (skipped)
  ...Object.fromEntries(Array.from({length:4},(_,i)=>[`Templates/Tpl${i}.md`,{frontmatter:{tpl:true}}])),
  // 4 of 5 in root (skipped)
  ...Object.fromEntries(Array.from({length:4},(_,i)=>[`Root${i}.md`,{frontmatter:{root:true}}])),
 };
 const res=await runScans(makeFixture({notes,metas,templatesFolder:'Templates'}),{only:['missingProperties']});
 assert.deepEqual(res.scans.missingProperties!.items,[
  {path:'Projects/P4.md',detail:'status'},
  {path:'Ten/T7.md',detail:'übersicht'},
  {path:'Ten/T8.md',detail:'übersicht'},
  {path:'Ten/T9.md',detail:'übersicht'},
 ]);
});

test('missingEmbeds reports unresolved embeds only here and removes them from brokenLinks and brokenTotal',async()=>{
 const fx=makeFixture({
  notes:[note('A.md'),note('B.md'),note('Private/X.md')],
  files:[file('Assets/ok.png'),file('Assets/my pic.png')],
  metas:{
   'A.md':{
    embeds:[
     {link:'missing.png'},
     {link:'Missing Note#Heading'},
     {link:'ok.png'},
     {link:'my%20pic.png'},
     {link:'https://example.com/remote.png'},
     {link:'#SelfHeading'},
    ],
    links:[{link:'RealBroken'}],
   },
   'B.md':{
    embeds:[{link:'both.png'}],
    links:[{link:'both.png'}],
   },
   'Private/X.md':{embeds:[{link:'secret.png'}]},
  },
  unresolvedLinks:{
   'A.md':{'missing.png':1,'Missing Note':1,'RealBroken':1},
   'B.md':{'both.png':2},
   'Private/X.md':{'secret.png':1},
  },
  excludedFolders:'Private',
 });
 const res=await runScans(fx,{only:['missingEmbeds'],excludedFolders:'Private'});
 assert.deepEqual(res.scans.missingEmbeds!.items,[
  {path:'A.md',detail:'Missing Note#Heading'},
  {path:'A.md',detail:'missing.png'},
  {path:'B.md',detail:'both.png'},
 ]);
 assert.equal(res.scans.missingEmbeds!.total,3);
 assert.deepEqual(res.broken,[
  {path:'A.md',links:['RealBroken']},
  {path:'B.md',links:['both.png']},
 ]);
 assert.equal(res.brokenTotal,2);
});

test('unusedAttachments respects resolvedLinks, frontmatter, canvas file/text nodes and excludes special paths',async()=>{
 const fx=makeFixture({
  notes:[note('Main.md'),note('Private/Secret.md')],
  files:[
   file('Assets/unused.png',2048),
   file('Assets/linked.png'),
   file('Assets/fm-link.pdf'),
   file('Assets/fm-raw.jpg'),
   file('Assets/canvas-file.png'),
   file('Assets/canvas-text.svg'),
   file('Assets/private-ref.png'),
   file('Assets/café.png'),
   file('Boards/board.canvas',200),
   file('Data/view.base',200),
   file('Draw/sketch.excalidraw',200),
   file('.hidden/skip.png'),
   file('Private/skip.png'),
   file('custom-config/plugins/a/icon.png'),
  ],
  resolvedLinks:{
   'Main.md':{'Assets/linked.png':1},
   'Private/Secret.md':{'Assets/private-ref.png':1},
  },
  metas:{
   'Main.md':{
    frontmatterLinks:[{link:'fm-link.pdf'}],
    frontmatter:{banner:'Assets/fm-raw.jpg',photo:'[[cafe\u0301.png]]'},
   },
  },
  bodies:{
   'Boards/board.canvas':JSON.stringify({
    nodes:[
     {id:'1',type:'file',file:'Assets/canvas-file.png',x:0,y:0,width:100,height:100},
     {id:'2',type:'text',text:'See ![[canvas-text.svg]]',x:0,y:0,width:100,height:100},
    ],
    edges:[],
   }),
  },
  excludedFolders:'Private',
  configDir:'custom-config',
 });
 const res=await runScans(fx,{only:['unusedAttachments'],excludedFolders:'Private'});
 assert.deepEqual(res.scans.unusedAttachments!.items,[{path:'Assets/unused.png',detail:'2 KB'}]);
});

test('unusedAttachments returns empty when canvas count, size or JSON parsing fails',async()=>{
 const manyCanvases=Array.from({length:MAX_CANVAS_FILES+1},(_,i)=>file(`C/${i}.canvas`,10));
 const r1=await runScans(makeFixture({files:[file('Assets/a.png'),...manyCanvases]}),{only:['unusedAttachments']});
 assert.deepEqual(r1.scans.unusedAttachments,{items:[],total:0});

 const r2=await runScans(makeFixture({files:[file('Assets/a.png'),file('C/huge.canvas',MAX_CANVAS_FILE_BYTES+1)]}),{only:['unusedAttachments']});
 assert.deepEqual(r2.scans.unusedAttachments,{items:[],total:0});

 const totalTooBig=Array.from({length:11},(_,i)=>file(`C/${i}.canvas`,MAX_CANVAS_FILE_BYTES));
 const rTotal=await runScans(makeFixture({files:[file('Assets/a.png'),...totalTooBig]}),{only:['unusedAttachments']});
 assert.deepEqual(rTotal.scans.unusedAttachments,{items:[],total:0});

 const r3=await runScans(makeFixture({files:[file('Assets/a.png'),file('C/bad.canvas',50)],bodies:{'C/bad.canvas':'{not json'}}),{only:['unusedAttachments']});
 assert.deepEqual(r3.scans.unusedAttachments,{items:[],total:0});

 const r4=await runScans(makeFixture({files:[file('Assets/a.png'),file('C/err.canvas',50)],readFile:async()=>{throw Error('io');}}),{only:['unusedAttachments']});
 assert.deepEqual(r4.scans.unusedAttachments,{items:[],total:0});

 // An excluded canvas cannot be checked, so nothing may be called unused.
 const r5=await runScans(makeFixture({files:[file('Assets/a.png'),file('Private/board.canvas',50)],excludedFolders:'Private'}),{only:['unusedAttachments'],excludedFolders:'Private'});
 assert.deepEqual(r5.scans.unusedAttachments,{items:[],total:0});
});

test('largeNotes flags >200KB without reading and >15000 words with bounded reads, skipping Excalidraw',async()=>{
 const manyWords='word '.repeat(15_001);
 const fx=makeFixture({
  notes:[
   note('HugeBytes.md',200*1024+1),
   note('Exact200KB.md',200*1024),
   note('ManyWords.md',90_000),
   note('SmallNoRead.md',LARGE_NOTE_WORD_CANDIDATE_BYTES-1),
   note('Draw.excalidraw.md',300*1024),
   note('FmDraw.md',300*1024),
   note('Private/Big.md',300*1024),
  ],
  metas:{'FmDraw.md':{frontmatter:{'excalidraw-plugin':'parsed'}}},
  bodies:{
   'Exact200KB.md':'word '.repeat(100),
   'ManyWords.md':'---\ntitle: long\n---\n'+manyWords,
  },
  excludedFolders:'Private',
 });
 const res=await runScans(fx,{only:['largeNotes'],excludedFolders:'Private'});
 assert.deepEqual(res.scans.largeNotes!.items.map(i=>i.path),['HugeBytes.md','ManyWords.md']);
 assert.equal(res.scans.largeNotes!.items[0].detail,'201 KB');
 assert.equal(res.scans.largeNotes!.items[1].detail,'15,001 words');
 assert.equal(fx.readPaths.includes('HugeBytes.md'),false);
 assert.equal(fx.readPaths.includes('SmallNoRead.md'),false);

 const many=Array.from({length:MAX_LARGE_READS+10},(_,i)=>note(`W${i}.md`,50_000+i));
 const bounded=makeFixture({notes:many,bodies:Object.fromEntries(many.map(n=>[n.path,'word '.repeat(15_001)]))});
 const rBounded=await runScans(bounded,{only:['largeNotes']});
 assert.equal(bounded.readPaths.length,MAX_LARGE_READS);
 assert.equal(rBounded.scans.largeNotes!.total,MAX_LARGE_READS);
});

test('staleTasks reports only notes older than 180 days with unchecked tasks',async()=>{
 const now=Date.UTC(2026,11,19);
 const fx=makeFixture({
  notes:[
   note('OldOpen.md',100,now-STALE_TASK_MS-1),
   note('OldOne.md',100,now-STALE_TASK_MS-5000),
   note('Boundary180.md',100,now-STALE_TASK_MS),
   note('FreshOpen.md',100,now-86_400_000),
   note('OldDone.md',100,now-STALE_TASK_MS-1000),
   note('Private/Old.md',100,now-STALE_TASK_MS-1000),
  ],
  metas:{
   'OldOpen.md':{listItems:[{task:' '},{task:'x'},{task:' '},{task:' '},{}]},
   'OldOne.md':{listItems:[{task:' '}]},
   'Boundary180.md':{listItems:[{task:' '}]},
   'FreshOpen.md':{listItems:[{task:' '}]},
   'OldDone.md':{listItems:[{task:'x'},{task:'-'},{}]},
   'Private/Old.md':{listItems:[{task:' '}]},
  },
  excludedFolders:'Private',
 });
 const res=await runScans(fx,{only:['staleTasks'],now,excludedFolders:'Private'});
 assert.deepEqual(res.scans.staleTasks!.items,[
  {path:'OldOpen.md',detail:'3 open tasks'},
  {path:'OldOne.md',detail:'1 open task'},
 ]);
});

test('tagHygiene groups case, hyphen/underscore, simple English plurals and nested full paths, ignoring German -en/-er',async()=>{
 const notes=[
  ...Array.from({length:12},(_,i)=>note(`Common${i}.md`)),
  note('Rare.md'),
  note('Plural.md'),
  note('German.md'),
  note('Nested.md'),
  note('Private/Ignore.md'),
 ];
 const metas:Record<string,UpkeepNoteMeta>={
  ...Object.fromEntries(Array.from({length:12},(_,i)=>[`Common${i}.md`,{tags:['#todo_list']}])),
  'Rare.md':{tags:['#todo-list','#Todo_List','#boxes','#bücher','#ideen','#haus','#tagen']},
  'Plural.md':{tags:['#box','#status','#statuses','#Übung','#übung','#buch','#idea','#häuser','#tag']},
  'German.md':{tags:['#work/note','#work/notes','#work']},
  'Nested.md':{tags:['#work/note','#Work/my-tag','#work/my_tag']},
  'Private/Ignore.md':{tags:['#todo-list']},
 };
 const res=await runScans(makeFixture({notes,metas,excludedFolders:'Private'}),{only:['tagHygiene'],excludedFolders:'Private'});
 const items=res.scans.tagHygiene!.items;
 assert.ok(items.some(i=>i.path==='Rare.md'&&i.detail==='#todo-list → #todo_list (12 notes)'));
 assert.ok(items.some(i=>i.path==='Rare.md'&&i.detail==='#Todo_List → #todo_list (12 notes)'));
 assert.ok(items.some(i=>i.path==='Rare.md'&&i.detail==='#boxes → #box (1 note)'));
 assert.ok(items.some(i=>i.detail==='#statuses → #status (1 note)'));
 assert.ok(items.some(i=>i.detail==='#Übung → #übung (1 note)'));
 assert.ok(items.some(i=>i.detail==='#work/notes → #work/note (2 notes)'));
 assert.ok(items.some(i=>i.detail==='#Work/my-tag → #work/my_tag (1 note)'));
 // German -en/-er and prefix-only #work must never be grouped
 assert.equal(items.some(i=>/bücher|buch|ideen|idea|häuser|haus|tagen|#tag\b/.test(i.detail??'')),false);
 assert.equal(items.some(i=>i.detail?.includes('#work →')),false);
 assert.equal(items.some(i=>i.path==='Private/Ignore.md'),false);
});

test('deadAnchors checks headings, nested headings, block IDs, same-note links, embeds and Obsidian normalization',async()=>{
 const fx=makeFixture({
  notes:[note('Source.md'),note('Target.md'),note('Private/Hidden.md')],
  files:[file('Docs/manual.pdf')],
  metas:{
   'Source.md':{
    headings:[{heading:'Self Heading',level:1}],
    links:[
     {link:'#Self Heading'},
     {link:'#Missing Self'},
     {link:'Target#Café Overview (2026)'},
     {link:'Target#foo bar'},
     {link:'Target#Bold Title'},
     {link:'Target#See the alpha'},
     {link:'Target#Section A#Child B'},
     {link:'Target#Section A#Wrong Child'},
     {link:'Target#Section A#Only In Second'},
     {link:'Target#^myblock'},
     {link:'Target#^missing'},
     {link:'Target#Missing%20Heading'},
     {link:'MissingNote#Heading'},
     {link:'manual.pdf#page=2'},
     {link:'Private/Hidden#No'},
     {link:'https://example.com#frag'},
    ],
    embeds:[{link:'Target#GoneEmbed'}],
    frontmatterLinks:[{link:'Target#GoneFm'}],
   },
   'Target.md':{
    headings:[
     {heading:'Café: Overview (2026)',level:2},
     {heading:'foo:#|^\\%%[[]]bar',level:2},
     {heading:'**Bold**  Title',level:2},
     {heading:'See [[Alpha|the alpha]]',level:2},
     {heading:'Section A',level:1},
     {heading:'Other A',level:2},
     {heading:'Section C',level:1},
     {heading:'Wrong Child',level:2},
     {heading:'Section A',level:1},
     {heading:'Sub',level:2},
     {heading:'Child B',level:3},
     {heading:'Only In Second',level:2},
    ],
    blocks:['myblock'],
   },
   'Private/Hidden.md':{headings:[]},
  },
  excludedFolders:'Private',
 });
 const res=await runScans(fx,{only:['deadAnchors'],excludedFolders:'Private'});
 assert.deepEqual(res.scans.deadAnchors!.items,[
  {path:'Source.md',detail:'[[#Missing Self]]'},
  {path:'Source.md',detail:'[[Target#^missing]]',related:['Target.md']},
  {path:'Source.md',detail:'[[Target#GoneEmbed]]',related:['Target.md']},
  {path:'Source.md',detail:'[[Target#GoneFm]]',related:['Target.md']},
  {path:'Source.md',detail:'[[Target#Missing%20Heading]]',related:['Target.md']},
  {path:'Source.md',detail:'[[Target#Section A#Wrong Child]]',related:['Target.md']},
 ]);
});

test('folderIssues detects case-duplicate folders and topmost empty folders only, excluding hidden/excluded/config folders',async()=>{
 const fx=makeFixture({
  notes:[
   note('Docs/a.md'),
   note('Parent/file.md'),
   note('HasExcluded/Private/secret.md'),
  ],
  files:[file('Assets/img.png')],
  folders:[
   'Docs',
   'docs',
   'Empty',
   'Empty/Sub',
   'Empty/Sub/Deep',
   'Parent',
   'Parent/EmptyChild',
   'Parent/EmptyChild/Grandchild',
   'HasExcluded',
   'HasExcluded/Private',
   'Assets',
   'Private',
   'Private/Empty',
   '.obsidian/plugins',
   'custom-config/empty',
  ],
  excludedFolders:'Private',
  configDir:'custom-config',
 });
 const res=await runScans(fx,{only:['folderIssues'],excludedFolders:'Private'});
 assert.deepEqual(res.scans.folderIssues!.items,[
  {path:'docs',related:['Docs']},
  {path:'docs',detail:'Empty folder'},
  {path:'Docs',related:['docs']},
  {path:'Empty',detail:'Empty folder'},
  {path:'Parent/EmptyChild',detail:'Empty folder'},
 ]);
 assert.equal(formatFindingDetail('folderIssues',res.scans.folderIssues!.items[0]),'Differs only by case from Docs');
 assert.equal(formatFindingDetail('folderIssues',res.scans.folderIssues!.items[2]),'Differs only by case from docs');
});

test('decodeUpkeepResults handles legacy data, invalid entries, caps, folders, attachments and duplicates',()=>{
 const legacy=decodeUpkeepResults({at:100,broken:[{path:'A.md',links:['X']}],orphans:[],moves:[],brokenTotal:1,orphanTotal:0});
 assert.deepEqual(legacy?.scans,{});

 const decoded=decodeUpkeepResults({
  at:200,
  broken:[],
  orphans:[],
  moves:[],
  scans:{
   unknownScan:{items:[{path:'A.md'}],total:1},
   stubNotes:'bad-type',
   duplicateTitles:{
    items:[
     {path:'A.md',related:['B.md']},
     {path:'a.md',related:['b.md']}, // duplicate
     {path:'A.md',related:['C.md']}, // distinct related kept
     {path:'Legacy.md',detail:'Also in: Private/Plan.md'}, // dropped: no structured related
     {path:'OnlyExcluded.md',related:['Private/Plan.md']}, // dropped: no allowed related left
     {path:'Private/P.md',related:['B.md']},
     {path:'../outside.md',related:['B.md']},
     {path:'image.png',related:['B.md']},
     {path:'D.md',related:['E.md'],relatedExtra:10},
    ],
    total:1,
   },
   largeNotes:{
    items:[{path:'Big.md',detail:'x'.repeat(500)}],
    total:1,
   },
   unusedAttachments:{
    items:[{path:'Assets/a.png',detail:'3 KB'},{path:'Private/b.png'}],
    total:10,
   },
   deadAnchors:{
    items:[
     {path:'A.md',detail:'[[#Self]]'},
     {path:'A.md',detail:'[[Private/X#H]]'}, // dropped: cross-note without related
     {path:'A.md',detail:'[[Private/X#H]]',related:['Private/X.md']}, // dropped: related excluded
     {path:'A.md',detail:'[[B#H]]',related:['B.md']},
    ],
    total:4,
   },
   folderIssues:{
    items:[
     {path:'',detail:'Root empty'},
     {path:'/',detail:'Root slash'},
     {path:'..',detail:'Parent'},
     {path:'A/../B',detail:'Traversal'},
     {path:'Trailing/',detail:'Slash'},
     {path:'.hidden',detail:'Hidden'},
     {path:'Private/Empty',detail:'Excluded'},
     {path:'docs',detail:'Differs only by case from Docs'}, // dropped: no structured related
     {path:'docs',related:['Docs']},
     {path:'Docs',related:['docs']},
     {path:'Empty',detail:'Empty folder'},
    ],
    total:11,
   },
  },
 },'Private');
 assert.ok(decoded);
 assert.equal('unknownScan' in decoded.scans,false);
 assert.equal('stubNotes' in decoded.scans,false);
 assert.deepEqual(decoded.scans.duplicateTitles?.items,[
  {path:'A.md',related:['B.md']},
  {path:'A.md',related:['C.md']},
  {path:'D.md',related:['E.md'],relatedExtra:10},
 ]);
 assert.equal(decoded.scans.duplicateTitles?.total,3);
 assert.equal(decoded.scans.largeNotes?.items[0].detail?.length,MAX_SCAN_DETAIL);
 assert.deepEqual(decoded.scans.unusedAttachments,{items:[{path:'Assets/a.png',detail:'3 KB'}],total:10});
 assert.deepEqual(decoded.scans.deadAnchors,{
  items:[
   {path:'A.md',detail:'[[#Self]]'},
   {path:'A.md',detail:'[[B#H]]',related:['B.md']},
  ],
  total:4,
 });
 assert.deepEqual(decoded.scans.folderIssues,{
  items:[
   {path:'docs',related:['Docs']},
   {path:'Docs',related:['docs']},
   {path:'Empty',detail:'Empty folder'},
  ],
  total:11,
 });
});

test('filterExistingUpkeepResults checks kinds, hides disabled scans and updates hasUpkeepResults',()=>{
 const base:UpkeepResults={
  at:1,broken:[],orphans:[],moves:[],brokenTotal:0,orphanTotal:0,
  scans:{
   duplicateTitles:{items:[{path:'A.md',detail:'x'}],total:1},
   unusedAttachments:{items:[{path:'Assets/a.png'},{path:'Assets/gone.png'}],total:2},
   folderIssues:{items:[{path:'Empty',detail:'Empty folder'}],total:1},
  }
 };
 assert.equal(hasUpkeepResults(base),true);
 const filtered=filterExistingUpkeepResults(
  base,
  path=>path==='A.md',
  ()=>true,
  '',
  {
   existsPath:(path,kind)=>kind==='folder'?path==='Empty':kind==='file'?path==='Assets/a.png':path==='A.md',
   enabled:{duplicateTitles:false,unusedAttachments:true,folderIssues:true},
  }
 );
 assert.equal('duplicateTitles' in filtered.scans,false);
 assert.deepEqual(filtered.scans.unusedAttachments,{items:[{path:'Assets/a.png'}],total:1});
 assert.deepEqual(filtered.scans.folderIssues,{items:[{path:'Empty',detail:'Empty folder'}],total:1});
 const allOff=filterExistingUpkeepResults(base,()=>true,()=>true,'',{enabled:{duplicateTitles:false,unusedAttachments:false,folderIssues:false}});
 assert.equal(hasUpkeepResults(allOff),false);
});

test('upkeepReport includes header, counts, first 10 items, +N more, trims trailing items and strips control chars only',()=>{
 const items=Array.from({length:12},(_,i)=>({path:`Note\n${i}\t<b>.md`,detail:`detail\r\x07 & "${i}"`}));
 const res:UpkeepResults={
  at:Date.UTC(2026,11,19),
  broken:[{path:'B.md',links:['Missing & <link>']}],
  orphans:[],
  moves:[],
  brokenTotal:1,
  orphanTotal:0,
  scans:{
   largeNotes:{items,total:15},
   duplicateTitles:{items:[{path:'A/Plan.md',related:['B/Plan.md']}],total:1},
   folderIssues:{items:[{path:'Empty',detail:'Empty folder'}],total:1},
  },
 };
 const full=upkeepReport(res,6000);
 assert.match(full,/^Vault upkeep report \(2026-12-19\)/);
 assert.ok(full.includes('Broken links: 1'));
 assert.ok(full.includes('Large notes: 15'));
 assert.ok(full.includes('Duplicate titles: 1'));
 assert.ok(full.includes('Also in: B/Plan.md'));
 assert.ok(full.includes('Folder issues: 1'));
 assert.ok(full.includes('+5 more'));
 assert.ok(full.includes('Note 0 <b>.md'));
 assert.ok(full.includes('detail  & "0"'));
 assert.ok(full.includes('Missing & <link>'));
 assert.equal(full.includes('Note 10'),false);
 assert.equal(full.includes('\x07'),false);
 assert.equal(full.includes('\r'),false);
 assert.equal(full.includes('Orphan notes'),false);

 const tight=upkeepReport(res,180);
 assert.ok(tight.length<=180);
 assert.ok(tight.includes('Broken links: 1'));
 assert.ok(tight.includes('Large notes: 15'));
 assert.ok(tight.includes('Folder issues: 1'));

 const empty=upkeepReport({at:Date.UTC(2026,11,19),broken:[],orphans:[],moves:[],brokenTotal:0,orphanTotal:0,scans:{}});
 assert.equal(empty,'Vault upkeep report (2026-12-19)\nNo issues found.');
});

test('UpkeepRunner yields between scans, skips one throwing scan, respects disabled scans and aborts',async()=>{
 let yields=0;
 const fx=makeFixture({
  notes:[note('A/Same.md',10),note('B/Same.md',10)],
  folders:['Empty'],
 });
 let completed:{value:UpkeepResults|null}={value:null};
 const runner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:false,upkeepScans:{...DEFAULTS.upkeepScans,staleTasks:false}}),
  graphSource:()=>fx.graphSource,
  upkeepSource:()=>fx.upkeepSource,
  yield:async()=>{yields++;},
  inboxEntries:()=>[],notePaths:()=>[],existingPaths:()=>[],readNote:async()=>'',
  templatesFolder:()=>'',assist:async()=>null,canRunModel:()=>false,now:()=>1234,
  onComplete:r=>{completed.value=r;}
 });
 const res=await runner.run();
 assert.ok(res);
 assert.deepEqual(res,completed.value);
 assert.equal(yields,9); // 10 scans minus disabled staleTasks
 assert.equal('staleTasks' in res.scans,false);
 assert.equal(res.scans.duplicateTitles?.total,2);
 assert.equal(res.scans.folderIssues?.total,1);

 let abortYields=0;
 const aborter=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:false}),
  graphSource:()=>fx.graphSource,
  upkeepSource:()=>fx.upkeepSource,
  yield:async()=>{abortYields++;if(abortYields===2)aborter.abort();},
  inboxEntries:()=>[],notePaths:()=>[],existingPaths:()=>[],readNote:async()=>'',
  templatesFolder:()=>'',assist:async()=>null,canRunModel:()=>false,now:()=>1234,
  onComplete:()=>{assert.fail('should not complete when aborted');}
 });
 assert.equal(await aborter.run(),null);
 assert.equal(abortYields,2);
});

test('UpkeepRunner isolates a scan that throws mid-loop',async()=>{
 let calls=0;
 const withLinks=makeFixture({
  notes:[note('A/One.md',500),note('B/One.md',500)],
  metas:{'A/One.md':{embeds:[{link:'x.png'}],links:[{link:'B/One#H'}]}},
  folders:['Empty'],
 });
 const runner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:false}),
  graphSource:()=>withLinks.graphSource,
  upkeepSource:()=>({
   ...withLinks.upkeepSource,
   resolveLink:()=>{calls++;throw Error('broken resolver');},
  }),
  yield:async()=>{},
  inboxEntries:()=>[],notePaths:()=>[],existingPaths:()=>[],readNote:async()=>'',
  templatesFolder:()=>'',assist:async()=>null,canRunModel:()=>false,now:()=>1234,
  onComplete:()=>{},
 });
 const res=await runner.run();
 assert.ok(res);
 assert.ok(calls>0);
 assert.equal('missingEmbeds' in res.scans,false);
 assert.equal('deadAnchors' in res.scans,false);
 assert.equal(res.scans.duplicateTitles?.total,2);
 assert.equal(res.scans.folderIssues?.total,1);
});

test('5,000-note synthetic vault finishes all scans together well under 1 s',async()=>{
 const now=Date.UTC(2026,11,19);
 const notes:UpkeepFileInfo[]=[];
 const files:UpkeepFileInfo[]=[];
 const folders:string[]=[];
 const metas:Record<string,UpkeepNoteMeta>={};
 const resolvedLinks:Record<string,Record<string,number>>={};
 const unresolvedLinks:Record<string,Record<string,number>>={};
 const bodies:Record<string,string>={};
 for(let f=0;f<50;f++){
  const dir=`Folder${f}`;
  folders.push(dir);
  for(let i=0;i<100;i++){
   const path=`${dir}/Note${i}.md`;
   const isStub=i===0;
   const size=isStub?10:i===1?210*1024:800;
   const mtime=i===2?now-STALE_TASK_MS-10_000:now-1000;
   notes.push({path,stat:{size,mtime}});
   metas[path]={
    frontmatter:i<80?{status:'active',type:'note'}:{type:'note'},
    frontmatterEndOffset:isStub?0:20,
    tags:i%5===0?['#project-tag']:['#project_tag'],
    headings:[{heading:'Overview',level:1},{heading:'Details',level:2}],
    blocks:[`b${i}`],
    listItems:i===2?[{task:' '}]:[{task:'x'}],
    links:[{link:`Folder${(f+1)%50}/Note${i}#Overview`}],
    embeds:i===3?[{link:'missing.png'}]:[],
   };
   const next=`Folder${(f+1)%50}/Note${i}.md`;
   resolvedLinks[path]={[next]:1};
   if(i===3)unresolvedLinks[path]={'missing.png':1};
  }
 }
 folders.push('TrulyEmpty','TrulyEmpty/Nested');
 files.push(file('Boards/map.canvas',120),file('Assets/orphan.png',4096));
 bodies['Boards/map.canvas']=JSON.stringify({nodes:[{id:'1',type:'file',file:'Folder0/Note0.md',x:0,y:0,width:10,height:10}],edges:[]});
 const fx=makeFixture({notes,files,folders,metas,resolvedLinks,unresolvedLinks,bodies});
 const start=performance.now();
 const res=await runScans(fx,{now});
 const elapsed=performance.now()-start;
 assert.ok(elapsed<1000,`expected < 1000ms, got ${elapsed.toFixed(1)}ms`);
 assert.equal(res.scans.duplicateTitles?.total,5000);
 assert.equal(res.scans.stubNotes?.total,50);
 assert.equal(res.scans.largeNotes?.total,50);
 assert.equal(res.scans.staleTasks?.total,50);
 assert.equal(res.scans.missingEmbeds?.total,50);
 assert.equal(res.brokenTotal,0);
 assert.equal(res.scans.unusedAttachments?.total,1);
 assert.equal(res.scans.folderIssues?.total,1);
 assert.equal(res.scans.deadAnchors?.total,0);
});

test('ButlerView home rows, runUpkeepNow notice and UpkeepListModal integrate scans cleanly',async()=>{
 const {Butler,ButlerView,obsidian}=await loadMain();
 const openedFiles:string[]=[];
 const revealed:string[]=[];
 const notices:string[]=[];
 const origNotice=obsidian.Notice;
 // Capture Notice messages created by main.ts without touching global prototypes elsewhere.
 class FakeNotice{constructor(public message:string){notices.push(message);}}
 obsidian.Notice=FakeNotice;
 try{
   const folderObj=new obsidian.TFolder('EmptyFolder');
   const noteObj=new obsidian.TFile('A.md');
   const twinNoteObj=new obsidian.TFile('B/A.md');
   const attObj=new obsidian.TFile('Assets/unused.png');
   const abstract=new Map<string,unknown>([
    ['EmptyFolder',folderObj],
    ['A.md',noteObj],
    ['B/A.md',twinNoteObj],
    ['Assets/unused.png',attObj],
   ]);
   const makeApp=(canReveal:boolean)=>({
    vault:{
     getAbstractFileByPath:(p:string)=>abstract.get(p)??null,
     getFileByPath:(p:string)=>{const e=abstract.get(p);return e instanceof obsidian.TFile?e:null;},
     getFolderByPath:(p:string)=>{const e=abstract.get(p);return e instanceof obsidian.TFolder?e:null;},
     getFiles:()=>[noteObj,twinNoteObj,attObj],
     getAllFolders:()=>[folderObj],
    },
   workspace:{
    getLeaf:()=>({openFile:async(f:{path:string})=>{openedFiles.push(f.path);}}),
    getLeavesOfType:(t:string)=>t==='file-explorer'&&canReveal?[{view:{revealInFolder:async(f:{path:string})=>{revealed.push(f.path);}},loadIfDeferred:async()=>{}}]:[],
    revealLeaf:async()=>{},
   },
  });
  const makeEl=(tag:string,opts:Record<string,unknown>={},bag:Array<Record<string,unknown>>)=>{
   const node:Record<string,unknown>={
    tag,...opts,
    setAttribute:(name:string,value:string)=>{(node.attr as Record<string,string>)[name]=value;},
    remove:()=>{},
    createDiv:(o:unknown)=>makeEl('div',typeof o==='string'?{cls:o}:(o as Record<string,unknown>??{}),bag),
    createSpan:(o:unknown)=>makeEl('span',typeof o==='string'?{cls:o}:(o as Record<string,unknown>??{}),bag),
    createEl:(t:string,o:Record<string,unknown>={})=>makeEl(t,o,bag),
   };
   bag.push(node);
   return node;
  };
  const modalEls:Array<Record<string,unknown>>=[];
  const origOpen=obsidian.Modal.prototype.open;
  obsidian.Modal.prototype.open=function(this:{contentEl:unknown;setTitle:(t:string)=>void;onOpen:()=>void;close:()=>void}){
   modalEls.length=0;
   this.contentEl=makeEl('div',{},modalEls);
   this.setTitle=()=>{};
   this.close=()=>{};
   this.onOpen();
  };
  try{
   const butler=Object.create(Butler.prototype);
   Object.assign(butler,{
    app:makeApp(true),pending:[],organization:{blocked:false},
    prefs:{...DEFAULTS,vaultUpkeep:true,excludedFolders:'',upkeepScans:{...DEFAULTS.upkeepScans,stubNotes:false}},
    upkeepResults:{
     at:Date.UTC(2026,11,19),
     broken:[{path:'A.md',links:['Missing']}],
     orphans:['A.md'],
     moves:[],
     brokenTotal:1,
     orphanTotal:1,
     scans:{
      duplicateTitles:{items:[{path:'A.md',related:['B/A.md']}],total:2},
      stubNotes:{items:[{path:'A.md',detail:'Empty note'}],total:1},
      unusedAttachments:{items:[{path:'Assets/unused.png',detail:'4 KB'}],total:1},
      folderIssues:{items:[{path:'EmptyFolder',detail:'Empty folder'}],total:1},
     },
    },
    allowedNote:(p:string)=>allowedPath(p,'','md'),
    allowedVaultFile:(p:string)=>allowedPath(p,'',null),
    ownModal:()=>{},
   });
   const view=new ButlerView({app:butler.app},butler);
   const homeEls:Array<Record<string,unknown>>=[];
   view.feed={createDiv:(o:Record<string,unknown>)=>makeEl('div',o,homeEls),querySelector:()=>null};
   view.chatStore=()=>({list:()=>[]});
   view.renderHome();

   const buttons=homeEls.filter(el=>el.tag==='button'&&el.cls==='owla-home-row owla-enter').map(el=>el.text);
   assert.deepEqual(buttons,[
    '1 broken link',
    '1 orphan note',
    '2 duplicate titles',
    '1 unused attachment',
    '1 folder issue',
   ]);
   const find=(text:string)=>{
    const el=homeEls.find(item=>item.text===text);
    assert.ok(el);return el;
   };
   const toggle=find('Vault upkeep'),attrs=toggle.attr as Record<string,string>;
   assert.equal(toggle.tag,'button');
   assert.equal(attrs.type,'button');
   assert.equal(attrs['aria-expanded'],'true');
   const group=homeEls.find(el=>el.cls==='owla-home-upkeep');
   assert.ok(group);
   assert.equal(attrs['aria-controls'],(group.attr as Record<string,string>).id);
   const summary=find(buttons.join(', '));
   assert.equal((summary.attr as Record<string,string>).title,summary.text);
   assert.equal(summary.hidden,true);
   const saved:boolean[]=[];
   butler.save=async()=>{saved.push(butler.prefs.upkeepCollapsed);};
   (toggle.onclick as ()=>void)();
   assert.equal(group.hidden,true);assert.equal(summary.hidden,false);
   assert.equal(attrs['aria-expanded'],'false');
   assert.equal(find('Vault upkeep'),toggle);
   assert.deepEqual(saved,[true]);
   const prefs=readSettings(writeSettings(butler.prefs,{},'mac'),'windows');
   assert.equal(prefs.upkeepCollapsed,true);
   assert.equal(readSettings({upkeepCollapsed:'true'}).upkeepCollapsed,false);
   assert.equal(DEFAULTS.upkeepCollapsed,false);
   (toggle.onclick as ()=>void)();
   assert.deepEqual(saved,[true,false]);
   assert.equal(group.hidden,false);
   let ran=0;
   view.runUpkeepCommand=()=>{ran++;};
   (find('Run /upkeep').onclick as ()=>void)();
   assert.equal(ran,1);
   const original=butler.upkeepResults;
   butler.upkeep={run:async()=>original};
   view.status={setText:()=>{}};
   butler.prefs.excludedFolders='Assets';
   const report=await view.liveUpkeepReport(new AbortController().signal);
   assert.match(report,/A.md/);
   assert.doesNotMatch(report,/Assets|unused.png|Stub notes|Empty note/);
   butler.prefs.excludedFolders='';
   view.composer={value:'draft'};
   await ButlerView.prototype.runUpkeepCommand.call(view);
   assert.equal(notices.at(-1),'Send or clear your draft first.');
   for(const results of [null,{at:original.at,broken:[],brokenTotal:0,orphans:[],orphanTotal:0,scans:{},moves:[]}]){
    butler.upkeepResults=results;
    homeEls.length=0;view.renderHome();
    assert.equal(find('Check now').tag,'button');
    assert.match(String(find('Run /upkeep').cls),/mod-cta/);
    assert.ok(homeEls.some(el=>el.cls==='owla-home-date'&&el.text===(results?'No issues found':'Not checked yet')));
   }
   butler.upkeepResults=original;
   homeEls.length=0;view.renderHome();
   // Opening the duplicate titles row renders detail built from related paths.
   const dupRow=homeEls.find(el=>el.text==='2 duplicate titles')!;
   (dupRow.onclick as ()=>void)();
   assert.equal(modalEls.some(el=>el.cls==='owla-upkeep-detail'&&el.text==='Also in: B/A.md'),true);

   // Opening the attachment modal item includes the excluded-frontmatter warning and opens the file.
   const attRow=homeEls.find(el=>el.text==='1 unused attachment')!;
   (attRow.onclick as ()=>void)();
   assert.equal(modalEls.some(el=>el.cls==='owla-upkeep-detail'&&/search.*before deleting/i.test(String(el.text??''))),true);
   const attBtn=modalEls.find(el=>el.tag==='button'&&el.text==='Assets/unused.png')!;
   (attBtn.onclick as ()=>void)();
   await new Promise(r=>setImmediate(r));
   assert.deepEqual(openedFiles,['Assets/unused.png']);

   // Opening the folder row reveals the folder when revealInFolder is present.
   const folderRow=homeEls.find(el=>el.text==='1 folder issue')!;
   (folderRow.onclick as ()=>void)();
   const folderBtn=modalEls.find(el=>el.tag==='button'&&el.text==='EmptyFolder')!;
   (folderBtn.onclick as ()=>void)();
   await new Promise(r=>setImmediate(r));
   assert.deepEqual(revealed,['EmptyFolder']);

   // Without revealInFolder, the folder renders as plain text without throwing.
   butler.app=makeApp(false);
   view.app=butler.app;
   (folderRow.onclick as ()=>void)();
   assert.equal(modalEls.some(el=>el.tag==='button'&&el.text==='EmptyFolder'),false);
   assert.equal(modalEls.some(el=>el.tag==='div'&&el.text==='EmptyFolder'),true);

   // runUpkeepNow notice includes new scan totals.
   butler.upkeep={running:false,run:async()=>butler.upkeepResults};
   notices.length=0;
   await butler.runUpkeepNow();
   assert.equal(notices.length,1);
   assert.match(notices[0],/2 duplicate titles/);
   assert.match(notices[0],/1 unused attachment/);
   assert.match(notices[0],/1 folder issue/);

   // Settings UI shows all 10 scan toggles only when vaultUpkeep is on.
   const stopped=Symbol('captured-tab');
   let capturedTab:{
    butler:typeof butler;
    tab:string;
    assistSettings:()=>{name:string;visible?:boolean|(()=>boolean)}[];
    on:(t:string,extra?:()=>boolean)=>()=>boolean;
   }|undefined;
   let command:(()=>Promise<void>)|undefined;
   const loader=Object.create(Butler.prototype);
   Object.assign(loader,{
    devJournal:{enabled:false,load:()=>{}},
    app:{vault:{adapter:{},getName:()=>'test'},workspace:{}},
    loadData:async()=>({}),saveData:async()=>{},save:async()=>{},
    vaultStorage:()=>'/tmp/owla-upkeep-tab-test',
    registerEditorExtension:()=>{},registerMarkdownPostProcessor:()=>{},registerView:()=>{},addRibbonIcon:()=>{},addCommand:(item:{id:string;callback:()=>Promise<void>})=>{
     if(item.id==='run-upkeep-chat')command=item.callback;
    },
    codexBridge:{},opencodeBridge:{},claudeBridge:{},hermesBridge:{},geminiBridge:{},siriBridge:{},
    addSettingTab:(t:typeof capturedTab)=>{capturedTab=t;throw stopped;},
   });
   try{await loader.onload();}catch(err){if(err!==stopped)throw err;}
   assert.ok(command);
   loader.open=async()=>view;
   await command();
   assert.equal(ran,2);
   assert.ok(capturedTab);
   capturedTab.butler=butler;
   capturedTab.tab='automatic';
   capturedTab.on=(t,extra)=>()=>capturedTab!.tab===t&&(extra?extra():true);
   const onDefs=capturedTab.assistSettings();
   for(const scan of UPKEEP_SCANS){
    const def=onDefs.find(d=>d.name===scan.title);
    assert.ok(def,`missing setting toggle for ${scan.id}`);
    assert.equal(typeof def.visible==='function'?def.visible():def.visible,true);
   }
   butler.prefs.vaultUpkeep=false;
   const offDefs=capturedTab.assistSettings();
   for(const scan of UPKEEP_SCANS){
    const def=offDefs.find(d=>d.name===scan.title);
    assert.ok(def);
    assert.equal(typeof def.visible==='function'?def.visible():def.visible,false);
   }
  }finally{
   obsidian.Modal.prototype.open=origOpen;
  }
 }finally{
  obsidian.Notice=origNotice;
 }
});

test('unusedAttachments counts canvas group backgrounds, markdown links/images and HTML src/href',async()=>{
 const fx=makeFixture({
  notes:[note('Main.md')],
  files:[
   file('Assets/unused.png'),
   file('Assets/bg.png'),
   file('Assets/md-img.png'),
   file('Assets/md-doc.pdf'),
   file('Assets/url space.png'),
   file('Assets/angle space.png'),
   file('Assets/img(1).png'),
   file('Assets/rel.png'),
   file('Assets/frag.pdf'),
   file('Assets/html-img.png'),
   file('Assets/html link.pdf'),
   file('Assets/unquoted.mp4'),
   file('Assets/a&b.png'),
   file('Boards/board.canvas',400),
  ],
  metas:{'Main.md':{}},
  bodies:{
   'Boards/board.canvas':JSON.stringify({
    nodes:[
     {id:'g1',type:'group',background:'Assets/bg.png',x:0,y:0,width:200,height:200},
     {id:'g2',type:'group',background:'https://example.com/remote.png',x:0,y:0,width:100,height:100},
     {id:'t1',type:'text',text:[
      '![](Assets/md-img.png)',
      '[doc](Assets/md-doc.pdf)',
      '[url](Assets/url%20space.png)',
      '![](<Assets/angle space.png> "title")',
      '![](Assets/img(1).png)',
      '![](../Assets/rel.png)',
      '[frag](Assets/frag.pdf#page=2)',
      '<img src="Assets/html-img.png" alt="x">',
      "<a href='Assets/html%20link.pdf#page=3'>link</a>",
      '<source src=Assets/unquoted.mp4>',
      '<img src="Assets/a&amp;b.png">',
      'prose src="Assets/unused.png"',
      '[ext](https://example.com/Assets/unused.png)',
     ].join('\n'),x:0,y:0,width:300,height:300},
    ],
    edges:[],
   }),
  },
 });
 const res=await runScans(fx,{only:['unusedAttachments']});
 assert.deepEqual(res.scans.unusedAttachments?.items.map(i=>i.path),['Assets/unused.png']);
});

test('unusedAttachments returns empty when any nonzero allowed note lacks metadata cache',async()=>{
 const base={
  files:[file('Assets/unused.png')],
  metas:{'Empty.md':null,'Private/Secret.md':null,'Ready.md':{}},
  excludedFolders:'Private',
 };
 const ready=await runScans(makeFixture({...base,notes:[note('Empty.md',0),note('Ready.md',50),note('Private/Secret.md',50)]}),{only:['unusedAttachments'],excludedFolders:'Private'});
 assert.deepEqual(ready.scans.unusedAttachments?.items.map(i=>i.path),['Assets/unused.png']);

 const incomplete=await runScans(makeFixture({...base,notes:[note('Empty.md',0),note('Unindexed.md',10),note('Private/Secret.md',50)]}),{only:['unusedAttachments'],excludedFolders:'Private'});
 assert.deepEqual(incomplete.scans.unusedAttachments,{items:[],total:0});
});

test('unusedAttachments never reads excluded note metadata and always includes the report hint',async()=>{
 const metaCalls:string[]=[];
 const fx=makeFixture({
  notes:[note('Main.md'),note('Private/Secret.md')],
  files:[file('Assets/unused.png'),file('Assets/only-in-excluded-fm.png'),file('Assets/private-resolved.png')],
  resolvedLinks:{'Private/Secret.md':{'Assets/private-resolved.png':1}},
  metas:{
   'Main.md':{},
   'Private/Secret.md':{frontmatter:{banner:'Assets/only-in-excluded-fm.png'}},
  },
  excludedFolders:'Private',
 });
 const origMeta=fx.upkeepSource.meta;
 fx.upkeepSource.meta=path=>{metaCalls.push(path);return origMeta(path);};
 const res=await runScans(fx,{only:['unusedAttachments'],excludedFolders:'Private'});
 assert.equal(metaCalls.includes('Private/Secret.md'),false);
 assert.deepEqual(res.scans.unusedAttachments?.items.map(i=>i.path),['Assets/only-in-excluded-fm.png','Assets/unused.png']);
 const report=upkeepReport(res);
 assert.match(report,/Unused attachments: 2 \(.*searching for the file name before deleting/i);
});

test('filterExistingUpkeepResults drops excluded/missing related paths, removes orphaned duplicates and avoids zero-item counts',()=>{
 const base:UpkeepResults={
  at:1,
  broken:[{path:'Private/Broken.md',links:['X']}],
  orphans:['Private/Orphan.md'],
  moves:[],
  brokenTotal:5,
  orphanTotal:3,
  scans:{
   duplicateTitles:{
    items:[
     {path:'A/Plan.md',related:['Private/Plan.md']},
     {path:'Private/Plan.md',related:['A/Plan.md']},
     {path:'Keep/One.md',related:['Private/One.md','Other/One.md'],relatedExtra:2},
    ],
    total:12,
   },
   folderIssues:{
    items:[
     {path:'docs',related:['Docs']},
     {path:'Docs',related:['docs']},
    ],
    total:2,
   },
   deadAnchors:{
    items:[
     {path:'A.md',detail:'[[Private/S#H]]',related:['Private/S.md']},
     {path:'A.md',detail:'[[#Self]]'},
     {path:'Keep/A.md',detail:'[[A#Gone]]'},
    ],
    total:2,
   },
   largeNotes:{
    items:[],
    total:4,
   },
  },
 };
 const filtered=filterExistingUpkeepResults(
  base,
  ()=>true,
  ()=>true,
  'Private',
  {existsPath:(path,kind)=>kind==='folder'?path==='docs':true}
 );
 assert.equal(filtered.brokenTotal,0);
 assert.equal(filtered.orphanTotal,0);
 assert.deepEqual(filtered.scans.duplicateTitles,{
  items:[{path:'Keep/One.md',related:['Other/One.md']}],
  total:1,
 });
 assert.equal('folderIssues' in filtered.scans,false);
 assert.deepEqual(filtered.scans.deadAnchors,{
  items:[{path:'A.md',detail:'[[#Self]]'},{path:'Keep/A.md',detail:'[[A#Gone]]'}],
  total:2,
 });
 assert.equal('largeNotes' in filtered.scans,false);
 assert.doesNotMatch(upkeepReport(filtered),/Private|related|Docs|largeNotes/i);
});

test('UpkeepRunner filters in-flight results when exclusions change mid-run',async()=>{
 const fx=makeFixture({
  notes:[note('A/Plan.md',10),note('Private/Plan.md',10),note('B/Only.md',10)],
  metas:{'A/Plan.md':{},'Private/Plan.md':{},'B/Only.md':{}},
 });
 const settings={...DEFAULTS,vaultUpkeep:true,smartAssist:false,excludedFolders:'',upkeepScans:Object.fromEntries(UPKEEP_SCAN_IDS.map(id=>[id,id==='duplicateTitles'])) as Record<UpkeepScanId,boolean>};
 let completed:{value:UpkeepResults|null}={value:null};
 const runner=new UpkeepRunner({
  settings:()=>settings,
  graphSource:()=>fx.graphSource,
  upkeepSource:()=>fx.upkeepSource,
  yield:async()=>{settings.excludedFolders='Private';},
  inboxEntries:()=>[],notePaths:()=>[],existingPaths:()=>[],readNote:async()=>'',
  templatesFolder:()=>'',assist:async()=>null,canRunModel:()=>false,now:()=>1234,
  onComplete:r=>{completed.value=r;},
 });
 const res=await runner.run();
 assert.ok(res);
 assert.deepEqual(res,completed.value);
 assert.equal('duplicateTitles' in res.scans,false);
 assert.doesNotMatch(JSON.stringify(res),/Private/);
});

test('duplicateTitles handles 20,000 notes of the same name without quadratic work',async()=>{
 const notes=Array.from({length:20_000},(_,i)=>note(`F${i}/Same.md`,100));
 const fx=makeFixture({notes});
 const start=performance.now();
 const res=await runScans(fx,{only:['duplicateTitles']});
 const elapsed=performance.now()-start;
 // About 20-100 ms on a busy machine; the quadratic version needed over a second.
 assert.ok(elapsed<600,`expected < 600ms, got ${elapsed.toFixed(1)}ms`);
 const got=res.scans.duplicateTitles!;
 assert.equal(got.total,20_000);
 assert.equal(got.items.length,MAX_SCAN_ITEMS);
 assert.equal(got.items[0].related?.length,MAX_RELATED_PATHS);
 assert.equal(got.items[0].relatedExtra,19_994);
});

test('UpkeepRunner builds only needed indexes, batches with bounded cache lifetime and aborts mid-batch',async()=>{
 const notes=Array.from({length:1200},(_,i)=>note(`F${i%20}/N${i}.md`,100));
 const fx=makeFixture({notes,files:[file('Assets/a.png')],folders:['Empty']});
 let filesCalls=0,foldersCalls=0,metaCalls=0;
 const origFiles=fx.upkeepSource.files,origFolders=fx.upkeepSource.folders,origMeta=fx.upkeepSource.meta;
 fx.upkeepSource.files=()=>{filesCalls++;return origFiles();};
 fx.upkeepSource.folders=()=>{foldersCalls++;return origFolders();};
 fx.upkeepSource.meta=p=>{metaCalls++;return origMeta(p);};
 let cacheDepth=0,cacheEntries=0,yields=0;
 const onlyDup=Object.fromEntries(UPKEEP_SCAN_IDS.map(id=>[id,id==='duplicateTitles'])) as Record<UpkeepScanId,boolean>;
 const runner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:false,upkeepScans:onlyDup}),
  graphSource:()=>fx.graphSource,
  upkeepSource:()=>fx.upkeepSource,
  withPathCache:fn=>{cacheDepth++;cacheEntries++;try{return fn();}finally{cacheDepth--;}},
  yield:async()=>{assert.equal(cacheDepth,0,'path cache must not outlive batch');yields++;},
  inboxEntries:()=>[],notePaths:()=>[],existingPaths:()=>[],readNote:async()=>'',
  templatesFolder:()=>'',assist:async()=>null,canRunModel:()=>false,now:()=>1234,
  onComplete:()=>{},
 });
 const res=await runner.run();
 assert.ok(res);
 assert.equal(filesCalls,0);
 assert.equal(foldersCalls,0);
 assert.equal(metaCalls,0);
 assert.ok(cacheEntries>=5);
 assert.ok(yields>=5);

 // Only folderIssues enabled must not call source.meta.
 const onlyFolders=Object.fromEntries(UPKEEP_SCAN_IDS.map(id=>[id,id==='folderIssues'])) as Record<UpkeepScanId,boolean>;
 const folderRunner=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:false,upkeepScans:onlyFolders}),
  graphSource:()=>fx.graphSource,
  upkeepSource:()=>fx.upkeepSource,
  yield:async()=>{},
  inboxEntries:()=>[],notePaths:()=>[],existingPaths:()=>[],readNote:async()=>'',
  templatesFolder:()=>'',assist:async()=>null,canRunModel:()=>false,now:()=>1234,
  onComplete:()=>{},
 });
 const folderRes=await folderRunner.run();
 assert.ok(folderRes);
 assert.equal(metaCalls,0);

 // Abort mid-batch never calls onComplete.
 let abortYields=0;
 const aborter=new UpkeepRunner({
  settings:()=>({...DEFAULTS,vaultUpkeep:true,smartAssist:false,upkeepScans:onlyDup}),
  graphSource:()=>fx.graphSource,
  upkeepSource:()=>fx.upkeepSource,
  yield:async()=>{abortYields++;if(abortYields===1)aborter.abort();},
  inboxEntries:()=>[],notePaths:()=>[],existingPaths:()=>[],readNote:async()=>'',
  templatesFolder:()=>'',assist:async()=>null,canRunModel:()=>false,now:()=>1234,
  onComplete:()=>{assert.fail('aborted run must not complete');},
 });
 assert.equal(await aborter.run(),null);
 assert.equal(abortYields,1);
});

test('stubNotes decides multibyte frontmatter notes by bounded read instead of mixed units',async()=>{
 const fm='---\ntitle: '+'日'.repeat(180)+'\n---\n';
 const shortRaw=fm+'short body';
 const longRaw=fm+'x'.repeat(50);
 const fx=makeFixture({
  notes:[
   note('ShortMulti.md',Buffer.byteLength(shortRaw,'utf8')),
   note('LongMulti.md',Buffer.byteLength(longRaw,'utf8')),
  ],
  metas:{
   'ShortMulti.md':{frontmatter:{title:'x'},frontmatterEndOffset:fm.length},
   'LongMulti.md':{frontmatter:{title:'x'},frontmatterEndOffset:fm.length},
  },
  bodies:{'ShortMulti.md':shortRaw,'LongMulti.md':longRaw},
 });
 // Sanity: byte size minus char offset exceeds STUB_CANDIDATE_MAX_BYTES (200).
 assert.ok(Buffer.byteLength(shortRaw,'utf8')-fm.length>200);
 const res=await runScans(fx,{only:['stubNotes']});
 assert.deepEqual(res.scans.stubNotes?.items,[{path:'ShortMulti.md',detail:'10 characters'}]);
 assert.equal(fx.readPaths.includes('ShortMulti.md'),true);
 assert.equal(fx.readPaths.includes('LongMulti.md'),true);
});

test('largeNotes uses exact minimum byte prefilter for short words and keeps largest-first read budget',async()=>{
 assert.equal(LARGE_NOTE_WORD_CANDIDATE_BYTES,30_001);
 const exact='a '.repeat(15_000)+'a';
 assert.equal(Buffer.byteLength(exact,'utf8'),30_001);
 const fx=makeFixture({
  notes:[
   note('ShortWords.md',30_001),
   note('JustBelow.md',30_000),
  ],
  bodies:{'ShortWords.md':exact,'JustBelow.md':'a '.repeat(15_000)},
 });
 const res=await runScans(fx,{only:['largeNotes']});
 assert.deepEqual(res.scans.largeNotes?.items,[{path:'ShortWords.md',detail:'15,001 words'}]);
 assert.equal(fx.readPaths.includes('ShortWords.md'),true);
 assert.equal(fx.readPaths.includes('JustBelow.md'),false);
});

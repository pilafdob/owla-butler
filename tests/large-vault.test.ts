// Passes over a whole vault let Obsidian draw in between, and give the same answers as one pass.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadMain} from './helpers/load-main';
import {mentionMatches} from '../src/chat-ui';
import {UpkeepRunner} from '../src/upkeep';

/* eslint-disable @typescript-eslint/no-explicit-any */
let Butler:any,ButlerView:any,obsidian:any,scratch:string,vault:string;
const paths=Array.from({length:60},(_,i)=>'Notes/Garden '+String(i).padStart(2,'0')+'.md');
const log={createDiv:()=>({})};
before(async()=>{
 ({Butler,ButlerView,obsidian}=await loadMain());
 scratch=mkdtempSync(join(tmpdir(),'owla-large-'));vault=join(scratch,'Vault');
 mkdirSync(join(vault,'Notes'),{recursive:true});
 for(const path of paths)writeFileSync(join(vault,path),'garden');
 (globalThis as any).window??=new EventTarget();
});
after(()=>{if(scratch)rmSync(scratch,{recursive:true,force:true});});

/** A view on 60 notes whose permission check takes about 2 ms each, as on a slow disk. */
function setup(readDelay:(index:number)=>number=()=>0){
 const files=paths.map(path=>{const file=new obsidian.TFile(path);file.stat={size:6};return file;});
 const byPath=new Map(files.map(file=>[file.path,file]));
 const app={
  vault:{
   adapter:new obsidian.FileSystemAdapter(vault),getName:()=>'Vault',getMarkdownFiles:()=>files.slice(),
   getFileByPath:(path:string)=>byPath.get(path)??null,getAbstractFileByPath:(path:string)=>byPath.get(path)??null,getFolderByPath:()=>null,
   cachedRead:async(file:any)=>{const ms=readDelay(files.indexOf(file));if(ms)await new Promise(resolve=>setTimeout(resolve,ms));return 'garden';},
  },
  workspace:{getLeavesOfType:()=>[],getActiveViewOfType:()=>null,getActiveFile:()=>null},
  metadataCache:{resolvedLinks:{},unresolvedLinks:{},getFileCache:()=>null},
 };
 const butler=new Butler(app,{id:'owla-butler',version:'t'});butler.app=app;
 butler.prefs.storageRoot=join(scratch,'storage');
 butler.organization={blocked:false};
 const check=butler.allowedNote.bind(butler);
 butler.allowedNote=(path:string)=>{const until=performance.now()+2;while(performance.now()<until);return check(path);};
 const view=new ButlerView({app},butler);
 view.offeredToolNames=new Set(['search_vault','query_vault_graph']);
 return {butler,view};
}
/** How often a timer got its turn while `work` ran. */
async function turns(work:()=>Promise<unknown>){
 let count=0;const timer=setInterval(()=>count++,1);
 try{await work();return count;}finally{clearInterval(timer);}
}

test('vault search and vault reports let the interface run in between',async()=>{
 const {butler,view}=setup();
 assert.ok(await turns(()=>view.tool('search_vault',{query:'garden'},log,new Map()))>=3);
 assert.ok(await turns(()=>view.tool('query_vault_graph',{report:'orphans'},log))>=3);
 assert.equal(butler.pathCheckCache,null,'no cached permission outlives a slice');
});

test('notes with equal search scores keep the vault order when reads finish out of order',async()=>{
 const instant=JSON.parse(await setup().view.tool('search_vault',{query:'garden'},log,new Map()));
 const uneven=JSON.parse(await setup(index=>index%8===0?20:index%3).view.tool('search_vault',{query:'garden'},log,new Map()));
 assert.deepEqual(instant.matches,paths.slice(0,5));
 assert.deepEqual(uneven,instant);
});

test('Stop ends a running search and report',async()=>{
 for(const [name,args] of [['search_vault',{query:'garden'}],['query_vault_graph',{report:'tags'}]] as const){
  const {view}=setup();
  const controller=view.controller=new AbortController();
  const run=view.tool(name,args,log,new Map());
  setTimeout(()=>{controller.abort();view.controller=undefined;},1);
  await assert.rejects(run,/Stopped/);
  assert.equal(view.snapshots.size,0);
 }
});

test('a note excluded while the search runs is left out',async()=>{
 const {butler,view}=setup();
 setTimeout(()=>{butler.prefs.excludedFolders='Notes';},1);
 const result=JSON.parse(await view.tool('search_vault',{query:'garden 59'},log,new Map()));
 assert.ok(!result.matches.includes(paths[59]));
});

test('@ suggestions check only as many entries as they need and never offer a refused one',()=>{
 const asked:string[]=[];
 const refuse=new Set([paths[0],paths[2],'Secret']);
 const found=mentionMatches(paths,['Garden','Secret'],'garden',5,({path})=>{asked.push(path);return !refuse.has(path);});
 assert.deepEqual(found.map(match=>match.path),[1,3,4,5,6].map(i=>paths[i]));
 assert.equal(asked.length,7);
 assert.deepEqual(mentionMatches([],['Garden','Secret'],'',5,({path,isFolder})=>isFolder&&!refuse.has(path)).map(match=>match.path),['Garden']);
});

test('upkeep checks link permissions in batches with a pause between them',async()=>{
 const notes=Array.from({length:1200},(_,i)=>'N'+i+'.md');
 let pauses=0,batch=0,largest=0;
 const runner=new UpkeepRunner({
  settings:()=>({excludedFolders:'',smartAssist:false}) as any,
  graphSource:()=>({resolvedLinks:{},unresolvedLinks:{'N1.md':{Gone:1},'N2.md':{Hidden:1}},notes:()=>notes,tags:()=>[],properties:()=>null,allowed:path=>{largest=Math.max(largest,++batch);return path!=='N2.md';}}),
  yield:async()=>{pauses++;batch=0;},
  inboxEntries:()=>[],notePaths:()=>notes,existingPaths:()=>notes,readNote:async()=>'',templatesFolder:()=>'',
  assist:async()=>null,canRunModel:()=>false,onComplete:()=>{},
 });
 const results=await runner.run();
 assert.deepEqual(results?.broken,[{path:'N1.md',links:['Gone']}]);
 assert.equal(results?.orphanTotal,1199);
 assert.ok(pauses>=2&&largest<=500);
});

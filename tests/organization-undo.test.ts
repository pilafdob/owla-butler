// Accepted note moves can be undone: paths, links and created folders return,
// and text written after the move is never lost.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync,rmSync,rmdirSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadMain,stubObsidian} from './helpers/load-main';

stubObsidian();
/* eslint-disable @typescript-eslint/no-explicit-any */
/** A vault on disk whose renameFile rewrites full-path links, as Obsidian does. */
async function vaultOf(notes:Record<string,string>){
 const stub=await import('obsidian' as string),obsidian=(stub as any).default??stub;
 const {Organization}=await import('../src/organization');
 const base=mkdtempSync(join(tmpdir(),'owla-undo-vault-')),storage=mkdtempSync(join(tmpdir(),'owla-undo-store-'));
 const entries=new Map<string,any>();
 const text=(path:string)=>readFileSync(join(base,path),'utf8');
 const write=(path:string,value:string)=>writeFileSync(join(base,path),value);
 const addFolder=(path:string)=>{mkdirSync(join(base,path));entries.set(path,new obsidian.TFolder(path));};
 for(const [path,value] of Object.entries(notes)){
  const folder=path.split('/').slice(0,-1).join('/');
  if(folder&&!entries.has(folder))addFolder(folder);
  write(path,value);
  const file=new obsidian.TFile(path);file.stat={size:1};entries.set(path,file);
 }
 const isFile=(entry:any)=>entry instanceof obsidian.TFile;
 const files=()=>[...entries.values()].filter(isFile);
 const links=(path:string)=>[...text(path).matchAll(/\[\[([^\]]+)\]\]/g)].map(match=>({link:match[1]}));
 let onRename:()=>void=()=>{};
 const app={
  vault:{
   getMarkdownFiles:files,getFiles:files,getAllFolders:()=>[...entries.values()].filter(entry=>!isFile(entry)),
   getAbstractFileByPath:(p:string)=>entries.get(p)??null,
   getFileByPath:(p:string)=>isFile(entries.get(p))?entries.get(p):null,
   getFolderByPath:(p:string)=>entries.has(p)&&!isFile(entries.get(p))?entries.get(p):null,
   read:async(file:any)=>text(file.path),createFolder:async(p:string)=>addFolder(p),
  },
  fileManager:{
   renameFile:async(file:any,to:string)=>{
    onRename();
    const from=file.path;
    renameSync(join(base,from),join(base,to));entries.delete(from);file.path=to;entries.set(to,file);
    // Obsidian normalises a link it rewrites, so the original wording is not restored by moving back.
    for(const note of files())write(note.path,text(note.path).replaceAll('[['+from+']]','[['+to+']]').replaceAll('[['+from+'|same]]','[['+to+']]'));
   },
   trashFile:async(entry:any)=>{rmdirSync(join(base,entry.path));entries.delete(entry.path);},
  },
  workspace:{getLeavesOfType:()=>[]},
  metadataCache:{resolvedLinks:{},getFileCache:(file:any)=>({links:links(file.path).map(({link})=>({link:link.split('|')[0]}))})},
 };
 const org:any=new Organization(app as never,()=>storage,()=>base,()=>true,()=>'',()=>true,()=>true,async path=>text(path),async(path,expected,value)=>{assert.equal(text(path),expected);write(path,value);});
 const accept=async(moves:{from:string;to:string}[])=>{org.stage(await org.preview(moves,'tidy'));return org.accept(org.review);};
 return {org,accept,text,write,base,entries,addFile:(path:string,value:string)=>{write(path,value);const file=new obsidian.TFile(path);file.stat={size:1};entries.set(path,file);},
  failRename:(fn:()=>void)=>{onRename=fn;},exists:(path:string)=>existsSync(join(base,path)),
  journal:()=>readdirSync(storage),cleanup:()=>{for(const dir of [base,storage])rmSync(dir,{recursive:true,force:true});}};
}

test('undo restores paths, exact link text and removes the created folder',async()=>{
 const v=await vaultOf({'Inbox/a.md':'A','index.md':'See [[Inbox/a.md|same]].'});
 try{
  const done=await v.accept([{from:'Inbox/a.md',to:'Topics/a.md'}]);
  assert.equal(v.text('index.md'),'See [[Topics/a.md]].');
  assert.deepEqual(await v.org.undo(done),[]);
  assert.equal(v.text('Inbox/a.md'),'A');
  assert.equal(v.text('index.md'),'See [[Inbox/a.md|same]].');
  assert.equal(v.exists('Topics'),false);
  assert.equal(v.org.blocked,false);
  assert.deepEqual(v.journal(),[]);
 }finally{v.cleanup();}
});

test('undo keeps text written after the move, and a folder that is in use',async()=>{
 const v=await vaultOf({'Inbox/a.md':'A','index.md':'See [[Inbox/a.md|same]].'});
 try{
  const done=await v.accept([{from:'Inbox/a.md',to:'Topics/a.md'}]);
  v.write('Topics/a.md','A plus new text');
  v.write('index.md',v.text('index.md')+' New line.');
  v.addFile('Topics/other.md','O');
  assert.deepEqual(await v.org.undo(done),['Topics']);
  assert.equal(v.text('Inbox/a.md'),'A plus new text');
  assert.equal(v.text('index.md'),'See [[Inbox/a.md]]. New line.');
  assert.ok(statSync(join(v.base,'Topics/other.md')).isFile());
 }finally{v.cleanup();}
});

test('undo removes the empty created folder when the system trash refuses it',async()=>{
 const v=await vaultOf({'Inbox/a.md':'A'});
 try{
  const done=await v.accept([{from:'Inbox/a.md',to:'Topics/a.md'}]);
  // Obsidian 1.15.1 and later resolve to false and leave the folder in place.
  v.org.app.fileManager.trashFile=async()=>false;
  const removed:unknown[]=[];
  v.org.app.vault.adapter={rmdir:async(path:string,recursive:boolean)=>{removed.push([path,recursive]);rmdirSync(join(v.base,path));}};
  assert.deepEqual(await v.org.undo(done),[]);
  assert.deepEqual(removed,[['Topics',false]]);
  assert.equal(v.exists('Topics'),false);
 }finally{v.cleanup();}
});

test('undo refuses an occupied original path and changes nothing',async()=>{
 const v=await vaultOf({'Inbox/a.md':'A','Topics/z.md':'Z'});
 try{
  const done=await v.accept([{from:'Inbox/a.md',to:'Topics/a.md'}]);
  v.addFile('Inbox/a.md','someone else');
  await assert.rejects(v.org.undo(done),/already exists: Inbox\/a\.md/);
  assert.equal(v.text('Topics/a.md'),'A');
  assert.equal(v.text('Inbox/a.md'),'someone else');
  assert.equal(v.org.blocked,false);
 }finally{v.cleanup();}
});

test('an undo that fails halfway is reversed and can be tried again',async()=>{
 const v=await vaultOf({'Inbox/a.md':'A','Inbox/b.md':'B','Topics/z.md':'Z'});
 try{
  const done=await v.accept([{from:'Inbox/a.md',to:'Topics/a.md'},{from:'Inbox/b.md',to:'Topics/b.md'}]);
  let calls=0;
  v.failRename(()=>{if(++calls===2)throw Error('disk busy');});
  await assert.rejects(v.org.undo(done),/reversed.*disk busy/);
  assert.equal(v.text('Topics/a.md'),'A');assert.equal(v.text('Topics/b.md'),'B');
  assert.equal(v.org.blocked,false,'no half-finished review is left behind');
  v.failRename(()=>{});
  await v.org.undo(done);
  assert.equal(v.text('Inbox/a.md'),'A');assert.equal(v.text('Inbox/b.md'),'B');
 }finally{v.cleanup();}
});

test('the accepted card and /undo both undo the move, once',async()=>{
 const {ButlerView}=await loadMain();
 const review={moves:[{from:'Inbox/a.md',to:'Topics/a.md'}],folders:['Topics'],reason:'tidy',affected:[],fingerprint:'f'};
 const accepted={review,before:{},after:{}};
 for(const route of ['card','command']){
  let undone=0,blocked=true;
  const butler={get reviewBlocked(){return blocked;},organization:{undo:async(value:unknown)=>{assert.equal(value,accepted);undone++;return [];}}};
  const view=new ButlerView({app:{vault:{getFolderByPath:()=>null}}},butler) as any;
  const cards:string[]=[],buttons:any[]=[];
  view.changeCard=(_:unknown,path:string,status:string)=>{cards.push(path+' '+status);};
  view.status={setText:()=>{}};view.renderPendingEdits=()=>{};
  view.organizationSummary={empty:()=>{cards.length=0;buttons.length=0;},createDiv:()=>({createEl:(_:string,o:{text:string})=>{const button={text:o.text,disabled:false} as any;buttons.push(button);return button;}})};
  view.organizationDecided('done',review,'accepted',accepted);
  assert.deepEqual(cards,['Topics/a.md Moved or renamed','Topics Folder created']);
  assert.equal(buttons[0].text,'Undo move');
  const press=async()=>{if(route==='card')buttons[0].onclick();else await view.undoLatest();await new Promise(resolve=>setImmediate(resolve));};
  await press();
  assert.equal(undone,0,'pending changes come first');
  blocked=false;
  await press();
  assert.equal(undone,1);
  assert.deepEqual(cards,['Inbox/a.md Move undone']);
  assert.equal(buttons.length,0);
  assert.equal(view.latestUndo,null);
 }
});

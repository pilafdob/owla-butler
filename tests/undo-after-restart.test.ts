// Accepted edits stay undoable after Obsidian restarts: the recovery record
// holds what is needed to check the note, and newer text is never lost.
import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {loadMain} from './helpers/load-main';
import {acceptedEditIds,backupEdit,readAcceptedEdit,recordAcceptedEdit,removeAcceptedEdit} from '../src/recovery';
import {ChatStore} from '../src/chats';

/* eslint-disable @typescript-eslint/no-explicit-any */
let Butler:any,ButlerView:any,obsidian:any,scratch:string;
before(async()=>{({Butler,ButlerView,obsidian}=await loadMain());scratch=mkdtempSync(join(tmpdir(),'owla-undo-restart-'));});
after(()=>{if(scratch)rmSync(scratch,{recursive:true,force:true});});
const folder=()=>mkdtempSync(join(scratch,'root-'));
const files=(root:string)=>readdirSync(join(root,'edit-backups')).sort();
const edit=(before:string,after:string,path='A.md')=>({path,before,after,reason:'Fix it'});

/** A vault on disk with every note closed. restart() returns a new plugin on the same vault and storage. */
function vault(notes:Record<string,string>){
 const base=folder(),entries=new Map<string,any>(),trashed:string[]=[];
 mkdirSync(join(base,'vault'));
 const disk=(path:string)=>join(base,'vault',path);
 for(const path of Object.keys(notes))mkdirSync(dirname(disk(path)),{recursive:true});
 const add=(path:string,text:string|Uint8Array)=>{writeFileSync(disk(path),text);const file=new obsidian.TFile(path);file.stat={size:text.length,mtime:1};entries.set(path,file);};
 for(const [path,text] of Object.entries(notes))add(path,text);
 const read=(path:string)=>readFileSync(disk(path),'utf8');
 const adapter=new obsidian.FileSystemAdapter(join(base,'vault'));
 adapter.exists=async(path:string)=>existsSync(disk(path));
 const app={
  vault:{adapter,getName:()=>'test',getFiles:()=>[...entries.values()],
   getFileByPath:(p:string)=>entries.get(p)??null,getAbstractFileByPath:(p:string)=>entries.get(p)??null,
   cachedRead:async(file:any)=>read(file.path),readBinary:async(file:any)=>readFileSync(disk(file.path)),
   process:async(file:any,change:(text:string)=>string)=>writeFileSync(disk(file.path),change(read(file.path)))},
  fileManager:{trashFile:async(file:any)=>{trashed.push(file.path);rmSync(disk(file.path));entries.delete(file.path);}},
  workspace:{getLeavesOfType:()=>[],getActiveViewOfType:()=>null,getActiveFile:()=>null},
 };
 const restart=()=>{
  const butler=new Butler(app,{id:'owla-butler',version:'test'});
  butler.app=app;butler.prefs.storageRoot=join(base,'storage');butler.organization={blocked:false,busy:false,loadError:''};
  return butler;
 };
 const accept=async(butler:any,change:any,images?:any[])=>{
  const batch={edit:change,reasons:['r'],...(images?{images,deferred:true as const}:{})};
  await butler.applyProvisional(batch);
  assert.equal(await butler.resolveEdit(batch,true),true);
  return batch;
 };
 return {app,restart,accept,read,add,disk,trashed,write:(path:string,text:string)=>writeFileSync(disk(path),text),
  /** Renames a note or folder the way Obsidian reports it: the item first, then each note in a folder. */
  rename:(butler:any,from:string,to:string)=>{
   renameSync(disk(from),disk(to));
   const inside=[...entries.keys()].filter(path=>path===from||path.startsWith(from+'/'));
   for(const path of inside){const file=entries.get(path),next=to+path.slice(from.length);entries.delete(path);file.path=next;entries.set(next,file);}
   butler.followAcceptedRename(to,from);
   for(const path of inside)if(path!==from)butler.followAcceptedRename(to+path.slice(from.length),path);
  },
  remove:(path:string)=>{rmSync(disk(path));entries.delete(path);},exists:(path:string)=>existsSync(disk(path))};
}
/** A sidebar with only what undo touches. confirm answers the question dialog. */
function sidebar(butler:any,confirm=true){
 const view=Object.create(ButlerView.prototype),asked:string[]=[];
 Object.assign(view,{app:butler.app,butler,undoneCards:new Map(),latestUndo:null,undoing:false,history:[]});
 Object.defineProperty(view,'awaitingReview',{value:false,configurable:true});
 const open=obsidian.Modal.prototype.open;
 obsidian.Modal.prototype.open=function(this:any){
  asked.push(this.message+(this.changed?' [changed]':''));
  this.confirmed=confirm;this.contentEl={empty(){}};this.onClose();
 };
 return {view,asked,done:()=>{obsidian.Modal.prototype.open=open;}};
}

test('an accepted edit replaces its plain backup and reads back exactly',()=>{
 const root=folder();
 for(const [from,to] of [['a\r\nb 😀 c','a\r\nb 😁 c'],['','new'],['old',''],['aaa','aaaa'],['same','same']]){
  const change=edit(from,to),backup=backupEdit(root,change),count=files(root).length;
  const id=recordAcceptedEdit(root,change,[{path:'pic.png',hash:'h'}],backup)!;
  assert.equal(files(root).length,count);
  const stored=readAcceptedEdit(root,id)!;
  assert.deepEqual(stored.edit,change);
  assert.deepEqual(stored.images,[{path:'pic.png',hash:'h'}]);
  assert.equal(acceptedEditIds(root)[0],id);
 }
});

test('records share the 20-file limit, stay in order and never block an edit',()=>{
 const root=folder(),ids:string[]=[];
 for(let i=0;i<25;i++){const change=edit('v'+i,'v'+(i+1));ids.unshift(recordAcceptedEdit(root,change,[],backupEdit(root,change))!);}
 assert.deepEqual(acceptedEditIds(root),ids.slice(0,20));
 // Earlier versions prune by this pattern; the files must keep matching it.
 assert.ok(files(root).every(file=>/^\d+-[a-f\d-]+\.json$/.test(file)));
 const large=edit('x'.repeat(4_999_000),'y'.repeat(4_999_000)),backup=backupEdit(root,large);
 assert.equal(recordAcceptedEdit(root,large,[],backup),null);
 assert.ok(files(root).includes(backup+'.json'),'the plain backup is kept');
});

test('damaged, foreign and excluded records are refused',()=>{
 const root=folder(),id=recordAcceptedEdit(root,edit('old','new','Private/A.md'))!;
 assert.ok(readAcceptedEdit(root,id));
 assert.equal(readAcceptedEdit(root,id,'Private'),null);
 assert.equal(readAcceptedEdit(root,'../../'+id),null);
 assert.equal(readAcceptedEdit(root,backupEdit(root,edit('old','new'))),null);
 const file=join(root,'edit-backups',id+'.json'),good=JSON.parse(readFileSync(file,'utf8'));
 for(const bad of [{change:{start:0,end:9,text:'x'}},{change:{start:2,end:1,text:'x'}},{change:null},{accepted:'soon'},{path:'../out.md'},{before:1}]){
  writeFileSync(file,JSON.stringify({...good,...bad}));
  assert.equal(readAcceptedEdit(root,id),null,JSON.stringify(bad));
 }
 writeFileSync(file,'{');
 assert.equal(readAcceptedEdit(root,id),null);
 removeAcceptedEdit(root,id);
 assert.deepEqual(acceptedEditIds(root),[]);
});

test('an accepted edit is undone after a restart, and only once',async()=>{
 const v=vault({'A.md':'one\r\ntwo\r\nthree'});
 await v.accept(v.restart(),edit('one\ntwo\nthree','one\nTWO\nthree'));
 assert.equal(v.read('A.md'),'one\r\nTWO\r\nthree');
 const butler=v.restart(),stored=await butler.latestStoredEdit();
 assert.equal(await butler.storedEditChanged(stored),false);
 await butler.restoreStoredEdit(stored);
 assert.equal(v.read('A.md'),'one\r\ntwo\r\nthree');
 assert.equal(butler.hasStoredUndo(),false);
 assert.equal(await butler.latestStoredEdit(),null);
});

test('declined edits, drafts and edits undone in the same session leave nothing to undo',async()=>{
 const v=vault({'A.md':'one two'}),butler=v.restart();
 const declined={edit:edit('one two','one 2'),reasons:['r']};
 await butler.applyProvisional(declined);await butler.resolveEdit(declined,false);
 assert.equal(butler.hasStoredUndo(),false);
 const {edit:change}=await v.accept(butler,edit('one two','one 2'));
 assert.equal(butler.hasStoredUndo(butler.undoRecord(change)),true);
 await butler.restoreEdit(change);
 assert.equal(v.read('A.md'),'one two');
 assert.equal(v.restart().hasStoredUndo(),false);
});

test('text written after the edit survives, or the undo is refused',async()=>{
 const text='# Plan\n\nBudget is 22 euros for the whole trip.\n\nEnd.';
 const v=vault({'A.md':text});
 await v.accept(v.restart(),edit(text,text.replace('22','25')));
 const butler=v.restart(),stored=await butler.latestStoredEdit();
 v.write('A.md',v.read('A.md')+'\nMy newer line.');
 assert.equal(await butler.storedEditChanged(stored),true);
 const rewritten=v.read('A.md').replace('25 euros','a secret');
 v.write('A.md',rewritten);
 await assert.rejects(butler.storedEditChanged(stored),/newer text/);
 await assert.rejects(butler.restoreStoredEdit(stored),/newer text/);
 assert.equal(v.read('A.md'),rewritten);
 assert.equal(butler.hasStoredUndo(stored.id),true,'a refused undo keeps its record');
 v.write('A.md',text.replace('22','25')+'\nMy newer line.');
 await butler.restoreStoredEdit(stored);
 assert.equal(v.read('A.md'),text+'\nMy newer line.');
});

test('a canvas changed since the edit is refused as a whole',async()=>{
 const canvas=(x:number)=>JSON.stringify({nodes:[{id:'a',type:'text',text:'t',x,y:0,width:10,height:10}],edges:[]});
 const v=vault({'A.canvas':canvas(1)});
 await v.accept(v.restart(),edit(canvas(1),canvas(2),'A.canvas'));
 const butler=v.restart(),stored=await butler.latestStoredEdit();
 v.write('A.canvas',canvas(3));
 await assert.rejects(butler.storedEditChanged(stored),/newer text/);
 await assert.rejects(butler.restoreStoredEdit(stored));
 assert.equal(v.read('A.canvas'),canvas(3));
});

test('an image added by the edit is trashed only while it is unchanged',async()=>{
 for(const changed of [false,true]){
  const v=vault({'A.md':'one'}),bytes=new Uint8Array([1,2,3]);
  const first=v.restart(),change=edit('one','one\n![[pic.png]]');
  v.add('pic.png',bytes);
  first.writtenImages.set('pic.png',createHash('sha256').update(bytes).digest('hex'));
  await first.apply(change);first.recordAccepted({edit:change,reasons:[],images:[{path:'pic.png',source:'web'}]});
  if(changed)v.add('pic.png',new Uint8Array([9]));
  const butler=v.restart();
  await butler.restoreStoredEdit(await butler.latestStoredEdit());
  assert.equal(v.read('A.md'),'one');
  assert.deepEqual(v.trashed,changed?[]:['pic.png']);
 }
});

test('/undo names an earlier edit and asks before touching it',async()=>{
 const v=vault({'A.md':'one two','B.md':'three four'}),first=v.restart();
 await v.accept(first,edit('one two','one 2'));
 await v.accept(first,edit('three four','three 4','B.md'));
 const butler=v.restart();
 let s=sidebar(butler,false);
 try{await s.view.undoLatest();}finally{s.done();}
 assert.match(s.asked[0],/“B\.md” accepted on .+Fix it/);
 assert.equal(v.read('B.md'),'three 4','Cancel changes nothing');
 // A deleted note has nothing to undo; the next one is offered.
 v.remove('B.md');
 s=sidebar(butler);
 try{await s.view.undoLatest();await s.view.undoLatest();}finally{s.done();}
 assert.equal(s.asked.length,1);
 assert.match(s.asked[0],/“A\.md”/);
 assert.equal(v.read('A.md'),'one two');
});

test('Undo on a card asks only when the note changed, and refuses during a reply',async()=>{
 const text='First line here.\nSecond line here.';
 const v=vault({'A.md':text}),change=edit(text,text.replace('First','1st'));
 await v.accept(v.restart(),change);
 const butler=v.restart(),stored=await butler.latestStoredEdit();
 let marked=0;
 const s=sidebar(butler);s.view.undoneCards.set(stored.id,()=>{marked++;});
 try{
  s.view.controller=new AbortController();
  assert.equal(await s.view.undoStoredEdit(stored),false);
  s.view.controller=undefined;
  assert.equal(v.read('A.md'),change.after);
  v.write('A.md',change.after+' More.');
  assert.equal(await s.view.undoStoredEdit(stored),true);
  assert.equal(s.asked.length,1);assert.match(s.asked[0],/\[changed\]$/);
  assert.equal(v.read('A.md'),text+' More.');
  assert.equal(marked,1);
  assert.equal(await s.view.undoStoredEdit(butler.storedEdit(stored.id)),false,'gone after the undo');
  await v.accept(butler,edit(text+' More.',text+' Less.'));
  assert.equal(await s.view.undoStoredEdit(await butler.latestStoredEdit()),true);
  assert.equal(s.asked.length,1,'an unchanged note needs no question');
 }finally{s.done();}
});

test('a saved chat keeps the undo id of accepted edits only',()=>{
 const store=new ChatStore(folder()),id='1766470000000-'+'0'.repeat(8)+'-0000-4000-8000-'+'0'.repeat(12)+'-acc';
 const base={path:'A.md',undo:id};
 store.save('T',[{role:'assistant',content:'x',edits:[{...base,status:'accepted'},{...base,status:'undone'},{...base,status:'accepted',undo:'../x'}]}]);
 assert.deepEqual(store.list()[0].messages[0].edits,[{path:'A.md',status:'accepted',undo:id},{path:'A.md',status:'undone'},{path:'A.md',status:'accepted'}]);
});

test('Undo follows a renamed note or folder, in the same session and after a restart',async()=>{
 const v=vault({'Old/A.md':'one two','Old/B.md':'three four'}),first=v.restart();
 const {edit:a}=await v.accept(first,edit('one two','one 2','Old/A.md'));
 await v.accept(first,edit('three four','three 4','Old/B.md'));
 v.rename(first,'Old','New');
 v.rename(first,'New/A.md','New/C.md');
 // Another note now has the old name; it is never touched.
 mkdirSync(dirname(v.disk('Old/A.md')),{recursive:true});v.add('Old/A.md','one 2');
 await first.restoreEdit(a);
 assert.equal(v.read('New/C.md'),'one two');
 assert.equal(v.read('Old/A.md'),'one 2');
 const second=v.restart();
 // Moved again before anything was undone in this session.
 v.rename(second,'New/B.md','New/D.md');
 const butler=v.restart(),stored=await butler.latestStoredEdit();
 assert.equal(stored?.edit.path,'New/D.md');
 await butler.restoreStoredEdit(stored);
 assert.equal(v.read('New/D.md'),'three four');
 assert.equal(butler.hasStoredUndo(),false);
});

/** Just enough of Obsidian's element helpers to build and click a card. */
class El{
 children:El[]=[];dataset:Record<string,string>={};disabled=false;onclick:any=null;text='';
 constructor(readonly cls='',private readonly parent?:El){}
 createEl(_tag:string,options:any={}){const child=new El(options.cls??'',this);child.text=options.text??'';this.children.push(child);return child;}
 createDiv(options:any={}){return this.createEl('div',typeof options==='string'?{cls:options}:options);}
 createSpan(options:any={}){return this.createEl('span',options);}
 addClass(){}setAttribute(){}setText(text:string){this.text=text;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);}
 find(cls:string):El|undefined{for(const child of this.children){if(child.cls.split(' ').includes(cls))return child;const found=child.find(cls);if(found)return found;}return undefined;}
}
test('a reopened chat offers Undo on its accepted cards while the record exists',async()=>{
 const v=vault({'A.md':'one two'}),first=v.restart(),{edit:change}=await v.accept(first,edit('one two','one 2'));
 const butler=v.restart(),record:any={path:'A.md',status:'accepted',undo:first.undoRecord(change)};
 const s=sidebar(butler);let saved=0;s.view.saveCardChanges=()=>{saved++;};
 try{
  const row=new El();s.view.archivedEdit(row,record);
  const button=row.find('owla-change-undo')!;
  assert.ok(button);
  button.onclick();button.onclick();
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(v.read('A.md'),'one two');
  assert.deepEqual(record,{path:'A.md',status:'undone'});
  assert.equal(row.children[0].dataset.state,'undone');
  assert.equal(row.find('owla-state-pill')!.text,'Undone');
  assert.equal(row.find('owla-change-undo'),undefined);
  assert.equal(saved,1);
  const again=new El();s.view.archivedEdit(again,{path:'A.md',status:'accepted',undo:first.undoRecord(change)??'1-gone'});
  assert.equal(again.find('owla-change-undo'),undefined,'no button without a record');
 }finally{s.done();}
});

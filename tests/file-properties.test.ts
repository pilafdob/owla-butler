// Generated canvases, bases, moves and renames: OWLA changes only what was accepted, and Undo brings back the rest.
import {after as afterAll,before as beforeAll,test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as fc from 'fast-check';
import {loadMain} from './helpers/load-main';
import {moveVault} from './helpers/move-vault';
import {DISK_RUNS,rule} from './helpers/properties';
import {loadPendingEdits} from '../src/recovery';
import {applyCanvasOperations,parseCanvas,serializeCanvas,type CanvasData} from '../src/canvas';

/* eslint-disable @typescript-eslint/no-explicit-any */
let Butler:any,Organization:any,scratch:string;
beforeAll(async()=>{({Butler}=await loadMain());({Organization}=await import('../src/organization'));scratch=mkdtempSync(join(tmpdir(),'owla-file-properties-'));});
afterAll(()=>{if(scratch)rmSync(scratch,{recursive:true,force:true});});

// Canvases. Other plugins add fields of their own, null included; OWLA must carry them along.
const number=fc.integer({min:-5000,max:5000}),size=fc.integer({min:1,max:900}),words=fc.constantFrom('','Idea','a\nb','"quoted"','Größe 😀','\u2028');
const extra=fc.dictionary(fc.constantFrom('styleAttributes','zIndex','collapsed','portal'),fc.oneof(fc.constant(null),fc.boolean(),fc.integer(),words,fc.constant({align:null,list:[1,null]})),{maxKeys:2});
const box=fc.record({x:number,y:number,width:size,height:size,color:fc.option(fc.constantFrom('1','6','#a0B1c2'),{nil:undefined})});
const kind=fc.oneof(fc.record({type:fc.constant('text'),text:words}),fc.record({type:fc.constant('file'),file:fc.constantFrom('A.md','Pics/b c.png')}),fc.record({type:fc.constant('link'),url:fc.constant('https://example.com/?a=1&b=2')}),fc.record({type:fc.constant('group'),label:words}));
const canvas=fc.record({nodes:fc.array(fc.tuple(box,kind,extra),{maxLength:6}),edges:fc.array(fc.record({from:fc.nat(99),to:fc.nat(99),side:fc.constantFrom(undefined,'top','left'),extra}),{maxLength:5}),top:extra})
 .map(({nodes,edges,top}):CanvasData=>JSON.parse(JSON.stringify({
  nodes:nodes.map(([place,what,more],index)=>({id:'n'+index,...what,...place,...more})),
  edges:nodes.length?edges.map(({from,to,side,extra:more},index)=>({id:'e'+index,fromNode:'n'+from%nodes.length,fromSide:side,toNode:'n'+to%nodes.length,...more})):[],
  ...top,
 })));
const layout=fc.constantFrom<(data:CanvasData)=>string>(data=>serializeCanvas(data),data=>serializeCanvas(data).replace(/\n/g,'\r\n'),data=>JSON.stringify(data,null,2),data=>JSON.stringify(data)+'\n');

rule('a canvas written the way Obsidian writes it stays byte for byte the same',
 fc.property(canvas,fc.constantFrom('','\n','\r\n'),(data,end)=>{
  const text=serializeCanvas(data,end);
  assert.equal(serializeCanvas(parseCanvas(text),text),text);
  assert.deepEqual(parseCanvas(text),data);
 }));

type Change={do:'move'|'text'|'color'|'add'|'group'|'remove'|'connect'|'disconnect';pick:number};
const changes=fc.array(fc.record({do:fc.constantFrom<Change['do'][]>('move','text','color','add','group','remove','connect','disconnect'),pick:fc.nat(99)}),{minLength:1,maxLength:5});
rule('canvas operations change only the cards and lines they name',
 fc.property(canvas,layout,changes,(data,write,list)=>{
  const text=write(data),next=structuredClone(data),operations:unknown[]=[];
  for(const [index,{do:what,pick}] of list.entries()){
   const node=next.nodes[pick%next.nodes.length],edge=next.edges[pick%next.edges.length],id='new'+index;
   if(what==='add'||what==='group'){
    const card={id,type:what==='add'?'text':'group',x:pick,y:0,width:10,height:10,...(what==='add'?{text:'New'}:{label:'G'})} as any;
    operations.push({op:'add_node',node:card});if(what==='add')next.nodes.push(card);else next.nodes.unshift(card);
   }else if(what==='disconnect'){if(edge){operations.push({op:'remove_edge',id:edge.id});next.edges=next.edges.filter(item=>item!==edge);}}
   else if(!node)continue;
   else if(what==='connect'){const line={id,fromNode:node.id,toNode:next.nodes[0].id};operations.push({op:'add_edge',edge:line});next.edges.push(line);}
   else if(what==='remove'){operations.push({op:'remove_node',id:node.id});next.nodes=next.nodes.filter(item=>item!==node);next.edges=next.edges.filter(item=>item.fromNode!==node.id&&item.toNode!==node.id);}
   else if(what==='move'){operations.push({op:'update_node',id:node.id,changes:{x:pick}});node.x=pick;}
   else if(what==='text'&&node.type==='text'){operations.push({op:'update_node',id:node.id,changes:{text:'Changed'}});node.text='Changed';}
   else if(what==='color'){operations.push({op:'update_node',id:node.id,changes:{color:null}});delete node.color;}
  }
  if(!operations.length)return;
  const before=parseCanvas(text),after=serializeCanvas(applyCanvasOperations(before,operations),text);
  assert.deepEqual(parseCanvas(after),next);
  assert.equal(after.includes('\r\n'),text.includes('\r\n'),'the file keeps its line breaks');
  assert.deepEqual(before,data,'the canvas that was read is not touched');
 }));

/** The plugin on a vault of closed files. */
function plugin(vault:Awaited<ReturnType<typeof moveVault>>){
 const butler=new Butler(vault.app,{id:'owla-butler',version:'test'});
 butler.app=vault.app;butler.prefs.storageRoot=vault.storage;butler.organization={blocked:false,busy:false,loadError:''};
 butler.inlineTitle=()=>false;butler.addsActiveContent=()=>false;
 return butler;
}
const accept=async(butler:any,path:string,after:string)=>{
 const batch={edit:{path,before:await butler.currentText(path),after,reason:'r'},reasons:['r']};
 await butler.applyProvisional(batch);
 assert.equal(await butler.resolveEdit(batch,true),true);
 return batch;
};
const undo=async(vault:any,butler:any,batch:any,restart:boolean)=>{
 if(!restart)return butler.restoreEdit(batch.edit);
 const next=plugin(vault);return next.restoreStoredEdit(next.storedEdit(butler.undoRecord(batch.edit)));
};
const baseText=fc.record({eol:fc.constantFrom('\n','\r\n'),lines:fc.array(fc.constantFrom('# mine','  - type: table','    name: "Ü"','views:',''),{maxLength:6}),end:fc.boolean()}).map(({eol,lines,end})=>lines.join(eol)+(end?eol:''));

rule('a canvas or base is byte for byte as before after Undo, and a later change by the user is never overwritten',
 fc.asyncProperty(fc.oneof(fc.tuple(canvas,layout).map(([data,write])=>({path:'Map.canvas',text:write(data)})),baseText.map(text=>({path:'List.base',text}))),fc.boolean(),fc.boolean(),async({path,text},restart,edited)=>{
  const vault=await moveVault(scratch,{[path]:text}),butler=plugin(vault);
  const after=path==='List.base'?'views:\n  - type: cards\n':serializeCanvas(applyCanvasOperations(parseCanvas(text),[{op:'add_node',id:'mine',node:{type:'text',text:'OWLA',x:0,y:0,width:10,height:10}}]),text);
  const batch=await accept(butler,path,after);
  assert.equal(vault.text(path),after);
  if(!edited){await undo(vault,butler,batch,restart);assert.equal(vault.text(path),text);return;}
  const mine=path==='List.base'?after+'# later\n':serializeCanvas(applyCanvasOperations(parseCanvas(after),[{op:'update_node',id:'mine',changes:{x:7}}]),after);
  vault.write(path,mine);
  await assert.rejects(undo(vault,butler,batch,restart));
  assert.equal(vault.text(path),mine);
 }),{runs:DISK_RUNS});

// Moves and renames. Few names, so that a path is left by one note and taken by another.
const PLACES=['A.md','B.md','F/A.md','F/B.md','G/A.md','F/Sub/C.md'];
const part=fc.oneof(fc.constantFrom('Text. ','Größe 😀 ','\n'),fc.constantFrom(...PLACES,'F/Sub/none.md').chain(path=>fc.constantFrom('[['+path+']] ','[['+path+'|same]] ')));
const notes=fc.uniqueArray(fc.constantFrom(...PLACES),{minLength:1,maxLength:5}).chain(paths=>fc.tuple(...paths.map(path=>fc.array(part,{maxLength:5}).map(parts=>[path,parts.join('')] as const)))).map(list=>Object.fromEntries(list));
const targets=fc.uniqueArray(fc.constantFrom('X.md','Y/X.md','Y/Z/W.md','F/new.md','New/A.md','G/B2.md'),{minLength:1,maxLength:3});
function organize(vault:Awaited<ReturnType<typeof moveVault>>){
 return new Organization(vault.app,()=>vault.storage,()=>vault.base,()=>true,()=>'',()=>true,()=>true,async(path:string)=>vault.text(path),
  async(path:string,expected:string,text:string)=>{assert.equal(vault.text(path),expected);vault.write(path,text);});
}
/** Moves the first notes, or the folder F as a whole, to the generated places. */
const planOf=(all:Record<string,string>,to:string[],wholeFolder:boolean)=>wholeFolder&&Object.keys(all).some(path=>path.startsWith('F/'))
 ?[{from:'F',to:'Moved/F2'}]:Object.keys(all).slice(0,to.length).map((from,index)=>({from,to:to[index]}));

rule('undoing accepted moves returns every note, link and folder',
 fc.asyncProperty(notes,targets,fc.boolean(),async(all,to,wholeFolder)=>{
  const vault=await moveVault(scratch,all),start=vault.contents(),organization=organize(vault),moves=planOf(all,to,wholeFolder);
  organization.stage(await organization.preview(moves,'tidy'));
  const done=await organization.accept(organization.review);
  for(const move of moves)assert.ok(vault.entries.has(move.to)&&!vault.entries.has(move.from));
  assert.deepEqual(await organization.undo(done),[]);
  assert.deepEqual(vault.contents(),start);
  assert.deepEqual(readdirSync(vault.storage),[]);
 }),{runs:DISK_RUNS});

rule('undoing accepted moves keeps what was typed since',
 fc.asyncProperty(notes,targets,fc.boolean(),fc.nat(9),async(all,to,wholeFolder,pick)=>{
  const vault=await moveVault(scratch,all),organization=organize(vault),paths=Object.keys(all);
  organization.stage(await organization.preview(planOf(all,to,wholeFolder),'tidy'));
  const done=await organization.accept(organization.review);
  const typed=vault.app.vault.getFiles()[pick%paths.length];
  vault.write(typed.path,vault.text(typed.path)+'typed later');
  await organization.undo(done);
  assert.deepEqual(Object.keys(vault.contents()).filter(path=>!path.endsWith('/')).sort(),[...paths].sort());
  assert.ok(vault.text(typed.path).endsWith('typed later'));
  for(const path of paths)if(path!==typed.path)assert.equal(vault.text(path),all[path]);
 }),{runs:DISK_RUNS});

let reversed=0,paused=0,relinked=0;
rule('a move that fails partway is reversed, or stops with every original text on record',
 fc.asyncProperty(notes,targets,fc.constantFrom(0,1,1,2,2),fc.boolean(),async(all,to,failAt,afterMoving)=>{
  const vault=await moveVault(scratch,all),start=vault.contents(),organization=organize(vault);
  organization.stage(await organization.preview(planOf(all,to,false),'tidy'));
  let calls=0,linksChanged=false;
  vault.app.fileManager.renameFile=async(entry:any,path:string)=>{
   if(calls++===failAt){if(afterMoving)await vault.rename(entry,path,false);throw Error('disk busy');}
   await vault.rename(entry,path);
   linksChanged||=Object.values(all).some(text=>text.includes('[['+Object.keys(all)[calls-1]+'|same]]'));
  };
  try{await organization.accept(organization.review);assert.ok(calls<=failAt);return;}catch(error){assert.match(String(error),/disk busy|recovery paused/i);}
  if(!organization.progress){reversed++;if(linksChanged)relinked++;assert.deepEqual(vault.contents(),start);return;}
  assert.ok(afterMoving,'a move that did nothing is always reversed');paused++;
  const {review,progress}=JSON.parse(readFileSync(join(vault.storage,'pending-organization.json'),'utf8'));
  for(const path of review.affected)assert.equal(progress.before[path],all[path]);
 }),{runs:DISK_RUNS*4,then:()=>assert.ok(reversed>=20&&paused>=20&&relinked>=5,`every ending must come up: ${reversed} reversed (${relinked} with links to restore), ${paused} paused`)});

const renames=fc.array(fc.record({pick:fc.nat(99),to:fc.constantFrom(...PLACES,'Y.md','F/Y.md'),folder:fc.constantFrom(undefined,undefined,'F','G','H','F/Sub'),restart:fc.boolean()}),{maxLength:6});
async function renameAll(vault:Awaited<ReturnType<typeof moveVault>>,list:{pick:number;to:string;folder?:string;restart:boolean}[],restartPlugin:()=>void){
 for(const {pick,to,folder,restart} of list){
  if(restart)restartPlugin();
  const folders=vault.app.vault.getAllFolders(),files=vault.app.vault.getFiles(),whole=!!folder&&folders.length>0;
  const item=whole?folders[pick%folders.length]:files[pick%files.length],path=whole?folder:to;
  // Obsidian refuses a taken name, a missing folder and a folder moved into itself.
  if(vault.entries.has(path)||path.startsWith(item.path+'/')||(path.includes('/')&&!vault.entries.has(path.slice(0,path.lastIndexOf('/')))))continue;
  await vault.rename(item,path,false);
 }
}

rule('Undo of accepted edits finds each note after any order of renames and restarts',
 fc.asyncProperty(notes,renames,async(all,list)=>{
  const vault=await moveVault(scratch,all);let butler=plugin(vault);
  vault.renamed.push((path,oldPath)=>butler.followAcceptedRename(path,oldPath));
  const texts=new Map<any,string>(),records=new Map<any,string>();
  for(const [path,text] of Object.entries(all)){
   const file=vault.entries.get(path),batch=await accept(butler,path,text+'\nadded in '+path);
   texts.set(file,text);records.set(file,butler.undoRecord(batch.edit));
  }
  await renameAll(vault,list,()=>{butler=plugin(vault);});
  for(const [file,id] of records){
   const stored=butler.storedEdit(id);
   assert.equal(stored?.edit.path,file.path);
   await butler.restoreStoredEdit(stored);
   assert.equal(vault.text(file.path),texts.get(file));
  }
 }),{runs:DISK_RUNS});

let taken=0;
rule('waiting edits and a waiting draft survive renames and a restart, and are then accepted or declined for the right note',
 fc.asyncProperty(notes,renames,fc.array(fc.boolean(),{minLength:5,maxLength:5}),async(all,list,answers)=>{
  const vault=await moveVault(scratch,all),load=()=>{const next=plugin(vault);next.pending=loadPendingEdits(next.vaultStorage());return next;};
  let butler=plugin(vault);
  vault.renamed.push((path,oldPath)=>butler.followPendingRename(path,oldPath));
  const files=[...Object.keys(all)].map(path=>({file:vault.entries.get(path),text:all[path]}));
  for(const {file,text} of files)await butler.applyProvisional({edit:{path:file.path,before:text,after:text+'\nadded',reason:'r'},reasons:['r']});
  await butler.applyProvisional({edit:{path:'Y.md',before:'',after:'Draft',reason:'r',create:true},reasons:['r']});
  await renameAll(vault,list,()=>{butler=load();});
  butler=load();
  assert.equal(butler.pending.length,files.length+1);
  const waiting=[...butler.pending],draft=waiting.pop();
  for(const [index,{file,text}] of files.entries()){
   assert.equal(waiting[index].edit.path,file.path);
   assert.equal(await butler.resolveEdit(waiting[index],answers[index]),true);
   assert.equal(vault.text(file.path),answers[index]?text+'\nadded':text);
  }
  if(!vault.entries.has('Y.md'))return;
  // The name went to another note: the draft cannot replace it, and declining the draft leaves that note alone.
  taken++;const there=vault.text('Y.md');
  await assert.rejects(butler.resolveEdit(draft,true),/different file now exists/);
  assert.equal(await butler.resolveEdit(draft,false),true);
  assert.equal(vault.text('Y.md'),there);
 }),{runs:DISK_RUNS,then:()=>assert.ok(taken>=5,`the draft's name must be taken sometimes: ${taken}`)});

test('a change to one canvas card keeps fields that another plugin left empty',()=>{
 const data=parseCanvas('{"nodes":[{"id":"a","type":"text","text":"A","x":0,"y":0,"width":1,"height":1,"color":"1","zIndex":null}],"edges":[{"id":"e","fromNode":"a","toNode":"a","label":"L","pathfinding":null}]}');
 const next=applyCanvasOperations(data,[{op:'update_node',id:'a',changes:{x:5,color:null}},{op:'update_edge',id:'e',changes:{label:null}}]);
 assert.deepEqual(next.nodes[0],{id:'a',type:'text',text:'A',x:5,y:0,width:1,height:1,zIndex:null});
 assert.deepEqual(next.edges[0],{id:'e',fromNode:'a',toNode:'a',pathfinding:null});
});

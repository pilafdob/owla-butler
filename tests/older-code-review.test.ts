// Bugs found by reviewing code the December 2026 follow-up review did not cover.
import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadMain} from './helpers/load-main';
import {miniYaml} from './helpers/mini-yaml';
import {ChatStore} from '../src/chats';
import {brokenLinks,findSection,frontmatterBlock,linkTargets,noteChunk,textHasSubpath} from '../src/note-tools';
import {missingTags,noteTags,suggestionEdit} from '../src/smart-assist';

/* eslint-disable @typescript-eslint/no-explicit-any */
let Butler:any,ButlerView:any,obsidian:any,scratch:string;
before(async()=>{
 ({Butler,ButlerView,obsidian}=await loadMain());
 obsidian.parseYaml=miniYaml.parse;obsidian.stringifyYaml=miniYaml.stringify;
 scratch=mkdtempSync(join(tmpdir(),'owla-older-review-'));
 (globalThis as any).window??=new EventTarget();
});
after(()=>{if(scratch)rmSync(scratch,{recursive:true,force:true,maxRetries:5,retryDelay:50});});

const user=(content:string)=>({role:'user' as const,content});

test('a chat is still saved after a crash left a temporary file behind',()=>{
 const root=mkdtempSync(join(scratch,'chats-')),store=new ChatStore(root);
 const {chat}=store.saveAuto('One',[user('one')]);
 const leftover=join(root,'saved-chats',chat.id+'.json.tmp');
 writeFileSync(leftover,'{"half":');
 store.saveAuto('One',[user('one'),user('two')],chat.id);
 assert.equal(new ChatStore(root).list()[0].messages.length,2);
 assert.equal(existsSync(leftover),false);
});

test('deleting a chat also deletes what an interrupted save left on disk',()=>{
 const root=mkdtempSync(join(scratch,'chats-')),store=new ChatStore(root);
 const {chat}=store.saveAuto('One',[user('secret')]);
 writeFileSync(join(root,'saved-chats',chat.id+'.json.tmp'),'secret');
 store.remove(chat.id);
 assert.deepEqual(readdirSync(join(root,'saved-chats')),[]);
});

/** A vault held in memory, with a sidebar that has the note tools. */
function setup(notes:Record<string,string>){
 const raw={...notes},base=mkdtempSync(join(scratch,'vault-'));
 const files=new Map(Object.keys(raw).map(path=>{const file=new obsidian.TFile(path);file.stat={size:raw[path].length,mtime:1};return [path,file];}));
 for(const [path,text] of Object.entries(raw)){mkdirSync(join(base,'v',path,'..'),{recursive:true});writeFileSync(join(base,'v',path),text);}
 const app={
  vault:{adapter:new obsidian.FileSystemAdapter(join(base,'v')),getName:()=>'Vault',getMarkdownFiles:()=>[...files.values()],getFiles:()=>[...files.values()],getAllFolders:()=>[],
   getFileByPath:(p:string)=>files.get(p)??null,getAbstractFileByPath:(p:string)=>files.get(p)??null,getFolderByPath:()=>null,
   cachedRead:async(f:any)=>raw[f.path],read:async(f:any)=>raw[f.path]},
  workspace:{getLeavesOfType:()=>[],getActiveViewOfType:()=>null,getActiveFile:()=>null},
  metadataCache:{resolvedLinks:{},unresolvedLinks:{},getFileCache:()=>null,getFirstLinkpathDest:()=>null},
 };
 const butler=new Butler(app,{id:'owla-butler',version:'t'});
 butler.app=app;Object.assign(butler.prefs,{storageRoot:join(base,'storage'),excludedFolders:''});
 butler.organization={blocked:false,busy:false,loadError:''};butler.inlineTitle=()=>false;
 const view=new ButlerView({app},butler);
 view.offeredToolNames=new Set(['read_note','propose_outline','propose_properties','propose_edit','propose_note']);
 const batches=new Map<string,any>();
 return {butler,view,batches,raw,tool:(name:string,args:object)=>view.tool(name,args,{createDiv:()=>({})},batches)};
}

test('a heading can be added to a note that holds only blank lines',async()=>{
 for(const text of ['\n','\n\n\n']){
  const v=setup({'A.md':text});
  await v.tool('read_note',{path:'A.md'});
  await v.tool('propose_outline',{path:'A.md',op:'insert',title:'X',reason:'r'});
  assert.match(v.batches.get('A.md').edit.after,/^## X$|^# X$/m);
 }
});

test('a Markdown link with a stray percent sign does not fail the proposal',async()=>{
 assert.deepEqual(linkTargets('[x](100%.md)').map(item=>item.link),['100%.md']);
 const v=setup({'A.md':'one\n'});
 await v.tool('read_note',{path:'A.md'});
 await v.tool('propose_edit',{path:'A.md',oldText:'one',newText:'[x](100%.md)',reason:'r'});
 assert.equal(v.batches.get('A.md').edit.after,'[x](100%.md)\n');
});

test('a title suggestion replaces the title below a blank line',()=>{
 const before='---\ntags: [a]\n---\n\n# Old\nBody\n';
 assert.equal(suggestionEdit('title','A.md',before,'New').after,'---\ntags: [a]\n---\n\n# New\nBody\n');
 assert.equal(suggestionEdit('title','A.md','\n# Old','New').after,'\n# New');
});

test('tag suggestions read and extend a YAML list without indentation',()=>{
 const before='---\ntags:\n- shore\n- "sea"\ntitle: x\n---\nBody\n';
 assert.deepEqual([...noteTags(before)],['shore','sea']);
 assert.equal(missingTags(before,'#shore #terns'),'#terns');
 assert.equal(suggestionEdit('tags','A.md',before,'#terns').after,'---\ntags:\n- shore\n- "sea"\n- terns\ntitle: x\n---\nBody\n');
 assert.equal(suggestionEdit('tags','A.md','---\ntags:\n---\n','#terns').after,'---\ntags:\n  - terns\n---\n');
});

test('a property value that ends in three dashes does not end the frontmatter',()=>{
 const text='---\ntitle: draft ---\nstatus: open\n---\nBody\n';
 assert.equal(frontmatterBlock(text),'---\ntitle: draft ---\nstatus: open\n---\n');
 assert.equal(frontmatterBlock('---\n---\nBody'),'---\n---\n');
 assert.equal(frontmatterBlock('---\r\na: 1\r\n---'),'---\r\na: 1\r\n---');
});

test('a heading whose title contains # can be read and linked',()=>{
 const text='# Intro\n\n## Issue #12 fix\nbody\n\n# C#\nend\n';
 assert.equal(findSection(text,'Issue #12 fix')?.title,'Issue #12 fix');
 assert.equal(textHasSubpath(text,'#C'),true);
 assert.equal(textHasSubpath(text,'#C#'),true);
});

test('a heading link as Obsidian writes it is not reported as broken',()=>{
 const text='# Plan: step 1 | draft\nbody\n';
 assert.deepEqual(brokenLinks('','[[A#Plan step 1 draft]]',()=>'A.md',(_note,sub)=>textHasSubpath(text,sub)),[]);
 assert.equal(textHasSubpath(text,'#Plan step 2'),false);
});

test('a long canvas or base summary names the tool that continues it',()=>{
 assert.match(noteChunk('abcdef',0,next=>({path:'A.canvas',offset:next}),3,'read_canvas'),/Continue with read_canvas/);
});

/** A chat view with one pending edit whose card and saved record are known. */
function reviewed(path:string,edit:object={}){
 const v=setup({[path]:'new text'}),{butler,view}=v,statuses:string[]=[];
 const batch={edit:{path,before:'old text',after:'new text',reason:'r',...edit},reasons:['r']};
 butler.pending=[batch];butler.view=view;
 Object.assign(view,{renderPendingEdits(){},saveCardChanges(){},renderAttachments(){},changeCard:()=>(status:string,_action:unknown,extra:{path?:string}={})=>{statuses.push(extra.path?'Renamed to '+extra.path:status);}});
 const records:any[]=[];
 view.showEditCard({},batch,records);
 const move=(from:string,to:string)=>{butler.allowedEditable=()=>true;butler.followPendingRename(to,from);view.followRename(to,from);};
 return {...v,records,statuses,move,pending:()=>butler.pendingEdits[0]};
}

test('a pending edit keeps its card and saved record when its note is renamed',async()=>{
 const v=reviewed('A.md');
 v.move('A.md','B.md');
 assert.equal(v.pending().edit.path,'B.md');
 v.butler.resolveEdit=async()=>true;v.butler.undoRecord=()=>undefined;v.view.status={setText(){}};
 await v.view.decideEdit(v.pending(),true);
 assert.deepEqual(v.statuses,['Renamed to B.md','Edited']);
 assert.equal(v.records[0].status,'accepted');
 assert.equal(v.records[0].path,'B.md');
});

test('a proposed new note follows its folder when that is renamed',()=>{
 const v=reviewed('Old/New note.md',{create:true,before:''});
 v.move('Old','Renamed');
 assert.equal(v.pending().edit.path,'Renamed/New note.md');
 assert.equal(v.records[0].path,'Renamed/New note.md');
});

test('files attached to the next or the waiting message follow a rename',()=>{
 const v=setup({'Old/A.md':'x'}),{view}=v;
 view.renderAttachments=()=>{};
 const selection=()=>({path:'Old/A.md',text:'x'});
 Object.assign(view,{notes:new Set(['Old/A.md','B.md']),folders:new Set(['Old/Sub']),selections:[selection()],
  queuedMessage:{open:['Old/A.md'],held:false,draft:{text:'',images:[],pdfs:[],selections:[selection()],notes:['Old/A.md'],folders:['Old']}}});
 view.followRename('New','Old');
 assert.deepEqual([...view.notes],['New/A.md','B.md']);
 assert.deepEqual([...view.folders],['New/Sub']);
 assert.equal(view.selections[0].path,'New/A.md');
 const {draft,open}=view.queuedMessage;
 assert.deepEqual([open,draft.notes,draft.folders,draft.selections[0].path],[['New/A.md'],['New/A.md'],['New'],'New/A.md']);
});

test('a deletion is not blocked for ever when a note it waits for was edited and then moved',()=>{
 const v=setup({'New/A.md':'x'}),{view}=v,review={path:'Trash.md'};
 v.butler.allowedVaultFile=()=>true;
 view.relatedReview={container:{},decisions:new Map([['Old/A.md','accepted'],['New/A.md','pending']])};
 view.removalDrafts.set(review,{update(){},requires:['Old/A.md','New/A.md']});
 view.followRename('New/A.md','Old/A.md');
 assert.match(view.removalBlocker(review),/Accept the required change first/);
 view.relatedReview.decisions.set('New/A.md','accepted');
 assert.equal(view.removalBlocker(review),undefined);
});

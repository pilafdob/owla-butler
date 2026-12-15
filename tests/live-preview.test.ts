import {before,test} from 'node:test';
import assert from 'node:assert/strict';
import {EditorState,StateField,TransactionSpec} from '@codemirror/state';
import type {EditBatch} from '../src/core';
import {loadMain,stubObsidian} from './helpers/load-main';

let live:typeof import('../src/live-preview');
let main:Awaited<ReturnType<typeof loadMain>>;
const info=StateField.define({create:()=>({file:{path:'A.md'}}),update:value=>value});
before(async()=>{
 stubObsidian();
 const obsidian=await import('obsidian' as string);
 obsidian.default.editorInfoField=info;
 Object.assign(globalThis,{window:new EventTarget()});
 live=await import('../src/live-preview');
 main=await loadMain();
});

const doc='first\nkeep\nlast';
const change=(path:string,after:string):EditBatch=>({edit:{path,before:doc,after,reason:'test'},reasons:['test']});

test('preview rejects a stale editor and unchanged text',()=>{
 assert.deepEqual(live.previewRanges(doc+'!',doc,'different'),[]);
 assert.deepEqual(live.previewRanges(doc,doc,doc),[]);
});

test('CRLF snapshots use LF editor offsets and stagger new lines by 60 ms',()=>{
 assert.deepEqual(live.previewRanges(doc,'first\r\nkeep\r\nlast','first\r\nkeep\r\nnew\r\nend'),[
  {kind:'removed',from:11,text:'last',delay:0},
  {kind:'added',from:15,text:'new\n',delay:60},
  {kind:'added',from:15,text:'end',delay:120},
 ]);
});

test('restaging animates only new ranges, including duplicate lines in merged changes',()=>{
 const first=live.previewRanges(doc,doc,'one\nkeep\nlast');
 const both=live.previewRanges(doc,doc,'one\nkeep\nthree',first);
 assert.deepEqual(both.map(line=>line.delay),[null,null,0,60]);
 const merged=live.previewRanges(doc,doc,'one\none\nthree',both);
 assert.deepEqual(merged.map(line=>line.delay),[null,0,null,null,60,null]);
 assert.ok(live.previewRanges(doc,doc,'one\none\nthree',merged).every(line=>line.delay===null));
});

test('insertions do not advance source offsets and deletes need no widget',()=>{
 const lines=live.previewRanges(doc,doc,'intro\nfirst\nlast');
 assert.deepEqual(lines.map(({kind,from})=>[kind,from]),[['added',0],['removed',6]]);
});

test('combined snapshot limit includes exactly 200,000 characters',()=>{
 const full='a'.repeat(100000);
 assert.equal(live.previewRanges(full,full,'b'.repeat(100000)).length,2);
 assert.deepEqual(live.previewRanges(full,full,full+'x'),[]);
});

test('excluded notes, drafts, oversized and deferred replacements have no preview',()=>{
 const store=new live.LivePreviews(path=>path!=='Private.md');
 store.publish(change('Private.md','private'));
 assert.equal(store.get('Private.md'),undefined);
 const draft=change('New.md','draft');
 draft.edit.create=true;
 store.publish(draft);
 assert.equal(store.get('New.md'),undefined);
 store.publish(change('A.md','a'.repeat(200000)));
 assert.equal(store.get('A.md'),undefined);
 store.publish(change('A.md','first'));
 store.publish({...change('A.md','image'),deferred:true});
 assert.equal(store.get('A.md'),undefined);
});

test('propose_edit publishes cumulative drafts per note, cancellation drops one and Stop clears the turn',async()=>{
 const butler=new main.Butler({},{});
 butler.allowedNote=()=>true;
 butler.inlineTitle=()=>false;
 const view=new main.ButlerView({app:butler.app},butler);
 view.offeredToolNames=new Set(['propose_edit']);
 const batches=new Map<string,EditBatch>();
 for(const path of ['A.md','B.md'])view.snapshots.set(path,doc);
 const stage=(path:string,oldText:string,newText:string)=>view.tool('propose_edit',{path,oldText,newText,reason:'test'},{},batches);
 await stage('A.md','first','one');
 assert.equal(view.previews.get('A.md').after,'one\nkeep\nlast');
 await stage('B.md','last','three');
 await stage('A.md','last','end');
 assert.deepEqual(view.previews.get('A.md'),{path:'A.md',before:doc,after:'one\nkeep\nend'});
 assert.equal(view.previews.get('B.md').after,'first\nkeep\nthree');
 await stage('B.md','three','last');
 assert.equal(view.previews.get('B.md'),undefined);
 assert.ok(view.previews.get('A.md'));
 view.stop();
 assert.equal(view.previews.get('A.md'),undefined);
 assert.equal(batches.get('A.md')?.edit.after,'one\nkeep\nend');
});

test('effect-only refresh decorates both editors and typing discards the preview even after undo',async()=>{
 const store=new live.LivePreviews(()=>true);
 const extensions=live.livePreview(()=>store);
 const [field,plugin]=extensions as any;
 function editor(){
  let state=EditorState.create({doc,extensions:[info,extensions]});
  const instance=plugin.create({get state(){return state;},dispatch});
  function dispatch(spec:TransactionSpec){
   const tr=state.update(spec);
   state=tr.state;
   instance.update(tr);
  }
  return {dispatch,get state(){return state;},get size(){return (state.field(field) as any).decorations.size;},destroy:()=>instance.destroy()};
 }
 const a=editor(),b=editor();
 try{
  store.publish(change('A.md','one\nkeep\nlast'));
  assert.equal(a.size,2);
  assert.equal(b.size,2);
  assert.equal(a.state.doc.toString(),doc);
  a.dispatch({changes:{from:0,insert:'!'}});
  assert.equal(a.size,0);
  await Promise.resolve();
  assert.equal(b.size,0);
  a.dispatch({changes:{from:0,to:1}});
  assert.equal(a.size,0);
  assert.equal(store.get('A.md'),undefined);
  store.publish(change('A.md','one\nkeep\nlast'));
  store.clear();
  assert.equal(a.size,0);
  assert.equal(b.size,0);
 }finally{a.destroy();b.destroy();}
});

// Windows CRLF regression for the inline editor diff (src/editor-diff.ts).
// CodeMirror normalises the document to \n on load, so a CRLF proposal must be
// normalised before it is compared and diffed: otherwise a Windows note shows
// no highlights at all, and ranges sit \r-count characters off. LF (macOS)
// behaviour must stay byte-identical.
import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {EditorState} from '@codemirror/state';
import type {DecorationSet} from '@codemirror/view';
import {stubObsidian} from './helpers/load-main';

let editorDiff:typeof import('../src/editor-diff').editorDiff;
let diffDecorations:(docText:string,before:string,after:string)=>DecorationSet;
before(async()=>{
 stubObsidian();
 ({diffDecorations,editorDiff}=await import('../src/editor-diff'));
});

/** The decorations as plain ranges; removed widgets carry their text. */
function lineClasses(deco:DecorationSet){
 const out:{from:number;cls:string}[]=[];
 for(const cursor=deco.iter();cursor.value;cursor.next())if(!cursor.value.spec.widget)out.push({from:cursor.from,cls:String(cursor.value.spec.class)});
 return out;
}
function ranges(deco:DecorationSet){
 const out:{from:number;to:number;kind:string;text?:string}[]=[];
 const cursor=deco.iter();
 while(cursor.value){
  const widget=cursor.value.spec.widget as {text?:string}|undefined;
  out.push({from:cursor.from,to:cursor.to,kind:widget?'removed':'added',...(widget?{text:widget.text}:{})});
  cursor.next();
 }
 return out;
}

const LF_BEFORE='alpha\nbeta\ngamma\n';
const LF_AFTER='alpha\nBETA\ngamma\n';
// Added lines are line decorations (full-width blocks), so each sits at its line start.
const EXPECTED=[{from:6,to:6,kind:'removed',text:'beta\n'},{from:6,to:6,kind:'added'}];

test('LF notes keep their exact decoration ranges (POSIX behaviour unchanged)',()=>{
 assert.deepEqual(ranges(diffDecorations(LF_AFTER,LF_BEFORE,LF_AFTER)),EXPECTED);
});

test('a CRLF note shows the same highlights as its LF form',()=>{
 const before='alpha\r\nbeta\r\ngamma\r\n',after='alpha\r\nBETA\r\ngamma\r\n';
 // The editor document is the LF-normalised proposal, exactly as CodeMirror stores it.
 assert.deepEqual(ranges(diffDecorations(LF_AFTER,before,after)),EXPECTED);
});

test('a CRLF note with an LF proposal diffs only the changed line, not the whole file',()=>{
 const before='alpha\r\nbeta\r\ngamma\r\n';
 assert.deepEqual(ranges(diffDecorations(LF_AFTER,before,LF_AFTER)),EXPECTED);
});

test('lone CR line endings are normalised the way the editor splits them',()=>{
 assert.deepEqual(ranges(diffDecorations(LF_AFTER,'alpha\rbeta\rgamma\r',LF_AFTER)),EXPECTED);
});

test('a document that does not show the proposal gets no decorations',()=>{
 assert.deepEqual(ranges(diffDecorations(LF_BEFORE,LF_BEFORE,LF_AFTER)),[]);
});

test('an unchanged proposal has no decorations',()=>{
 assert.deepEqual(ranges(diffDecorations(LF_AFTER,LF_AFTER,LF_AFTER)),[]);
});

test('oversized proposals stay undecorated',()=>{
 const before='x'.repeat(120000)+'\n',after='y'.repeat(120000)+'\n';
 assert.deepEqual(ranges(diffDecorations(after,before,after)),[]);
});

test('removed text widgets never carry carriage returns into the DOM',()=>{
 const before='alpha\r\nbeta\r\ngamma\r\n',after='alpha\r\nBETA\r\ngamma\r\n';
 const removed=ranges(diffDecorations(LF_AFTER,before,after)).find(r=>r.kind==='removed');
 assert.equal(removed?.text,'beta\n');
 assert.ok(!removed?.text?.includes('\r'));
});
test('a multi-line addition decorates every added line, marking the first and last for even padding',()=>{
 const before='# Title\nkeep\n',after='# Title\n1. one\n2. two\n> [!note] three\nkeep\n';
 assert.deepEqual(lineClasses(diffDecorations(after,before,after)),[
  {from:8,cls:'owla-editor-added owla-editor-added-first'},
  {from:15,cls:'owla-editor-added'},
  {from:22,cls:'owla-editor-added owla-editor-added-last'},
 ]);
});

test('a one-line addition without a final newline is both first and last',()=>{
 const before='alpha\n',after='alpha\nomega';
 assert.deepEqual(lineClasses(diffDecorations(after,before,after)),[{from:6,cls:'owla-editor-added owla-editor-added-first owla-editor-added-last'}]);
});

test('a measure still queued when the plugin is unloaded finds no field and clears the marks',()=>{
 type Measure={read:(view:unknown)=>{el:unknown;on:boolean}[];write:(blocks:{el:unknown;on:boolean}[])=>void};
 const scope=globalThis as unknown as {window?:unknown};
 const saved=scope.window;scope.window=new EventTarget();
 try{
  const [,updates]=editorDiff(()=>({enabled:true,pending:[]}));
  const queued:Measure[]=[];
  const toggled:unknown[]=[];
  const el={toggleClass:(...args:unknown[])=>toggled.push(args)};
  // The state after a reload no longer holds the extension's field.
  const view={state:EditorState.create({doc:LF_AFTER}),requestMeasure:(measure:Measure)=>queued.push(measure),contentDOM:{querySelectorAll:()=>[el]},posAtDOM:()=>0};
  (updates as unknown as {create:(view:unknown)=>{destroy():void}}).create(view).destroy();
  assert.equal(queued.length,1);
  queued[0].write(queued[0].read(view));
  assert.deepEqual(toggled,[['owla-editor-added-block',false]]);
 }finally{scope.window=saved;}
});

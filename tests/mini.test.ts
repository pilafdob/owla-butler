import {after,test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DEFAULTS,type Proposal} from '../src/core';
import {insertBelow,miniPosition,miniStack,miniTransition} from '../src/mini';
import {SmartAssist} from '../src/smart-assist';
import {quizPieces,quizPrompt} from '../src/quick-actions';
import {loadMain} from './helpers/load-main';

test('clamp both edges, including after content growth and a narrow viewport',()=>{
 assert.deepEqual(miniPosition(32,90,360,120,800,600),{left:32,top:90});
 assert.deepEqual(miniPosition(-20,-10,360,120,800,600),{left:8,top:8});
 assert.deepEqual(miniPosition(790,500,480,300,800,600),{left:312,top:292});
 assert.deepEqual(miniPosition(790,500,480,300,800,600,1),{left:290,top:270});
 assert.deepEqual(miniPosition(300,120,224,184,240,200),{left:8,top:8});
});
test('stack offsets are per note, reuse gaps and evict only the oldest at three',()=>{
 const a={path:'A',slot:0},b={path:'A',slot:1},c={path:'B',slot:0};
 assert.equal(miniStack([a],'A').slot,1);
 assert.equal(miniStack([a,b],'A').slot,2);
 assert.equal(miniStack([a,b],'B').slot,0);
 assert.deepEqual(miniStack([a,b,c],'A'),{oldest:a,slot:0});
 assert.deepEqual(miniStack([b,c],'A'),{oldest:undefined,slot:0});
});
test('late completions, confirmation and terminal decisions',()=>{
 assert.deepEqual(miniTransition('working','close'),{state:'closed',effect:'abort'});
 assert.equal(miniTransition('closed','result').state,'closed');
 const result=miniTransition('working','result').state;
 assert.equal(result,'result');
 assert.equal(miniTransition(result,'accept').state,result);
 const pending=miniTransition(result,'stage').state;
 assert.deepEqual(miniTransition(pending,'close'),{state:'pending',effect:'confirm'});
 assert.deepEqual(miniTransition(pending,'discard'),{state:'closed',effect:'decline'});
 for(const event of ['accept','decline'] as const){
  const decided=miniTransition(pending,event).state;
  assert.equal(decided,event==='accept'?'accepted':'declined');
  assert.deepEqual(miniTransition(decided,'close'),{state:'closed'});
 }
});
test('insertion preserves the selected line and following text when inserting multiline text',()=>{
 for(const end of [2,5])assert.equal(insertBelow('A.md','First\nNext',end,'One\nTwo').after,'First\n\nOne\nTwo\nNext');
 assert.equal(insertBelow('A.md','First\nNext',6,'Summary','First\n').after,'First\n\nSummary\nNext');
 assert.throws(()=>insertBelow('A.md','---\nx: y\n---\nBody',5,'bad'),/Properties/);
});

type Options=string|{cls?:string;text?:string;attr?:Record<string,string>};
class El{
 /** Set on the body only. */
 doc:any;
 get ownerDocument():any{return this.doc??this.parent?.ownerDocument;}
 get isConnected():boolean{return !!this.doc||!!this.parent?.children.includes(this)&&this.parent.isConnected;}
 listeners:Record<string,((event:any)=>void)[]>={};
 disabled=false;
 addEventListener(name:string,fn:(event:any)=>void){(this.listeners[name]??=[]).push(fn);}
 contains(el:El|null):boolean{for(let at=el;at;at=at.parent??null)if(at===this)return true;return false;}
 focus(){
  const doc=this.ownerDocument,from=doc.focused as El|null;
  if(this.disabled)return;
  doc.focused=this;
  for(let at:El|undefined=from??undefined;at;at=at.parent)for(const fn of at.listeners.focusout??[])fn({target:from,relatedTarget:this});
  for(let at:El|undefined=this;at;at=at.parent)for(const fn of at.listeners.focusin??[])fn({target:this});
 }
 children:El[]=[];
 tagName='div';
 attributes=[];
 motion=false;
 onerror?:()=>void;
 classList={contains:(name:string)=>this.cls.split(' ').includes(name)};
 querySelectorAll(selector='*'):El[]{
  const all=(el:El):El[]=>el.children.flatMap(child=>[child,...all(child)]);
  return all(this).filter(el=>selector==='*'||el.tagName===selector);
 }
 dispatchEvent(event:Event){if(event.type==='error')this.onerror?.();return true;}
 dataset:Record<string,string>={};
 cls='';text='';label='';
 onclick=()=>{};
 constructor(private parent?:El,opts:Options={}){
  if(typeof opts==='string')this.cls=opts;
  else{this.cls=opts.cls??'';this.text=opts.text??'';this.label=opts.attr?.['aria-label']??'';}
 }
 createEl(tag:string,opts?:Options){const el=new El(this,opts);el.tagName=tag;this.children.push(el);return el;}
 createDiv(opts?:Options){return this.createEl('div',opts);}
 createSpan(opts?:Options){return this.createEl('span',opts);}
 append(el:El){el.remove();el.parent=this;this.children.push(el);}
 empty(){this.children=[];}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
 setText(text:string){this.text=text;}
 addClass(){}
 click(){this.onclick();}
 getBoundingClientRect(){return {top:0};}
 setCssProps(){}
 toggleClass(_:string,on:boolean){this.motion=on;}
 removeClass(){this.motion=false;}
 find(key:string):El|undefined{
  if(this.cls===key||this.label===key||this.text===key)return this;
  for(const child of this.children){const found=child.find(key);if(found)return found;}
 }
 querySelector(sel:string){return this.find(sel.slice(1));}
}
/** Accepted edits are recorded for undo; keep those files out of the real storage folder. */
const storage=mkdtempSync(join(tmpdir(),'owla-mini-'));
after(()=>rmSync(storage,{recursive:true,force:true}));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(){
 const {Butler}=await loadMain();
 const body=new El(),feed=new El();
 const observers=new Set<()=>void>(),hide=new Set<()=>void>();
 const doc:any={focused:null,get activeElement(){const at=doc.focused;return at?.isConnected&&!at.disabled?at:body;},body,implementation:{createHTMLDocument:()=>({body:{createDiv:()=>new El()}})},defaultView:{
  MutationObserver:class{
   constructor(private callback:()=>void){}
   observe(){observers.add(this.callback);}
   disconnect(){observers.delete(this.callback);}
  },innerWidth:800,innerHeight:600,ResizeObserver:class{observe(){}disconnect(){}},
  setTimeout:(fn:()=>void,ms:number)=>ms<1000?setImmediate(fn):undefined,clearTimeout:(id:any)=>clearImmediate(id),focus(){},
  setInterval(){},clearInterval(){},addEventListener(name:string,fn:()=>void){if(name==='pagehide')hide.add(fn);},
  removeEventListener(name:string,fn:()=>void){if(name==='pagehide')hide.delete(fn);}}};
 body.doc=doc;
 const plugin=new Butler({workspace:{}},{id:'owla-butler'});
 let note='Body';
 Object.assign(plugin,{prefs:{...DEFAULTS,smartAssistProvider:'codex'},organization:{blocked:false},view:{feed,isBusy:()=>false,resetAssist(){},clearWarmup(){},stop(){}},
  allowedNote:(path:string)=>path==='A.md',currentText:async()=>note,inlineTitle:()=>false,
  assist:{run:async()=>'#math'},
  apply:async(edit:Proposal)=>{assert.equal(edit.before,note);note=edit.after;},
  restoreEdit:async(edit:Proposal)=>{assert.equal(edit.after,note);note=edit.before;},vaultStorage:()=>storage});
 const run=(action='tags',path='A.md',extra={})=>plugin.quickAction(action,{path,before:note,selection:'Bo',cursor:0,end:2,doc,x:20,y:60,current:()=>true,...extra});
 return {body,doc,observers,hide,feed,plugin,run,note:()=>note,setNote:(value:string)=>note=value};
}
test('Quick Action creates a mini in the source document, no chat row, with deferred review and Undo',async()=>{
 const {plugin,body,feed,run,note}=await fixture();
 plugin.prefs.tagSuggestions=false;
 run();
 plugin.prefs.tagSuggestions=true;
 run('tags','B.md');
 assert.equal(body.children.length,0);
 run();
 assert.ok(body.find('owla-stream-dot'));
 await tick();
 assert.equal(feed.children.length,0);
 assert.equal(plugin.pendingEdits.length,0);
 const panel=body.find('owla-mini')!;
 assert.equal(panel.find('owla-mini-footer'),undefined);
 assert.equal(panel.find('owla-stream-status'),undefined);
 assert.ok(panel.find('owla-word-diff'));
 assert.ok(panel.find('View diff'));
 assert.ok(panel.find('Close'));
 assert.equal(panel.label,'');
 for(const button of panel.querySelectorAll().filter(el=>el.tagName==='button'&&el.text))assert.equal(button.label,'');
 assert.ok(panel.find('Decline'));
 assert.equal(note(),'Body');
 panel.find('Accept')!.onclick();
 await tick();
 assert.equal(note(),'Body\n\n#math');
 panel.find('Undo')!.onclick();
 await tick();
 assert.equal(note(),'Body');
});
test('text insertion only stages, close asks before declining and rename clears all panels',async()=>{
 const {plugin,body,run,note}=await fixture();
 run('explain');await tick();
 assert.ok(body.find('Copy'));
 body.find('Insert below selection')!.onclick();await tick();
 assert.equal(plugin.miniEdits.size,1);
 body.find('Close')!.onclick();
 assert.ok(body.find('Discard this change?'));
 body.find('Cancel')!.onclick();
 assert.equal(plugin.miniEdits.size,1);
 body.find('Close')!.onclick();body.find('Discard')!.onclick();
 assert.equal(plugin.miniEdits.size,0);
 assert.equal(body.children.length,0);
 run();await tick();
 plugin.pruneMinis('A.md');
 assert.equal(body.children.length,0);
 assert.equal(plugin.miniEdits.size,0);
 assert.equal(note(),'Body');
});
test('fourth request aborts only the oldest and ignores its late completion',async()=>{
 const {plugin,body,run}=await fixture();
 const signals:AbortSignal[]=[];
 let finish!:()=>void;
 plugin.assist.run=(_:string,r:{signal:AbortSignal})=>new Promise(resolve=>{
  if(!signals.length)finish=()=>resolve('late');
  signals.push(r.signal);
 });
 for(let i=0;i<4;i++)run('section');
 assert.deepEqual(signals.map(s=>s.aborted),[true,false,false,false]);
 finish();await tick();
 assert.equal(body.children.length,3);
 assert.equal(body.find('owla-mini-footer'),undefined);
 plugin.pruneMinis('A.md');
 assert.ok(signals.every(s=>s.aborted));
});
test('a fourth action waits for confirmation when the oldest panel has a proposal',async()=>{
 const {body,plugin,run,note}=await fixture();
 run();run();run();await tick();
 assert.equal(plugin.miniEdits.size,3);
 run('explain');
 assert.equal(body.children.length,3);
 assert.ok(body.find('Discard the change to A.md?'));
 body.find('Discard')!.onclick();await tick();
 assert.equal(body.children.length,3);
 assert.equal(plugin.miniEdits.size,2);
 assert.ok(body.find('Insert below selection'));
 body.find('Decline')!.onclick();await tick();
 assert.equal(plugin.miniEdits.size,1);
 assert.equal(note(),'Body');
});

for(const action of ['Accept','Undo'])for(const forced of [false,true])
test(action+' keeps ownership until settlement on '+(forced?'source teardown':'Close'),async()=>{
 const {plugin,body,run,note,setNote}=await fixture();
 run();await tick();
 if(action==='Undo'){body.find('Accept')!.onclick();await tick();}
 const before=note();
 delete plugin.apply;delete plugin.restoreEdit;
 let release!:()=>void;
 plugin.writeEdit=async(edit:Proposal,check:()=>void)=>{
  await new Promise<void>(resolve=>release=resolve);
  check();setNote(edit.after);
 };
 body.find(action)!.onclick();await tick();
 if(forced)plugin.pruneMinis('A.md');
 else body.find('Close')!.onclick();
 assert.ok(body.find('owla-mini'));
 assert.equal(body.find('Discard'),undefined);
 release();await tick();
 assert.equal(note(),forced?before:action==='Accept'?'Body\n\n#math':'Body');
 assert.equal(plugin.miniEdits.size,0);
 assert.equal(plugin.minis.size,0);
});
test('failed write after Close stays reviewable and Discard releases it',async()=>{
 const {plugin,body,run,note}=await fixture();
 run();await tick();
 plugin.apply=async()=>{throw Error('write failed');};
 body.find('Accept')!.onclick();body.find('Close')!.onclick();await tick();
 assert.ok(body.find('owla-card-problem')!.text);
 body.find('Close')!.onclick();body.find('Discard')!.onclick();
 assert.equal(plugin.miniEdits.size,0);
 assert.equal(note(),'Body');
});
test('chat reviews block both mini writes independently of pending edits',async()=>{
 const {plugin,body,run,note}=await fixture();
 run();await tick();
 plugin.view.awaitingReview=true;
 body.find('Accept')!.onclick();await tick();
 assert.equal(note(),'Body');
 plugin.view.awaitingReview=false;
 body.find('Accept')!.onclick();await tick();
 plugin.view.awaitingReview=true;
 body.find('Undo')!.onclick();await tick();
 assert.equal(note(),'Body\n\n#math');
 assert.ok(body.find('owla-card-problem')!.text);
});
test('a tab switch aborts only the panel in that tab group',async()=>{
 const {plugin,run}=await fixture();
 const parent={};
 run('section','A.md',{leaf:{parent}});
 run('section','A.md',{leaf:{parent:{}}});
 const [first,second]=plugin.minis;
 plugin.pruneMinis(undefined,{parent});
 assert.ok(first.controller.signal.aborted);
 assert.ok(!second.controller.signal.aborted);
 await tick();
 assert.equal(plugin.minis.size,1);
});
test('table cell insertion uses mapped table end or offers only Copy',async()=>{
 const {plugin,body,run,setNote}=await fixture();
 const before='Intro\n\n| H |\n| --- |\n| Cell |\n\nNext';
 setNote(before);
 const cell={getSelection:()=>'Cell',cm:{dom:{closest:()=>({})}}};
 const main={getValue:()=>before,getCursor:()=>({line:0}),posToOffset:({line}:{line:number})=>line===2?7:0,
  offsetToPos:()=>({line:2}),cm:{posAtDOM:()=>7}};
 run('explain','A.md',plugin.quickAnchor(cell,main));await tick();
 body.find('Insert after table')!.onclick();await tick();
 assert.equal([...plugin.miniEdits][0].edit.after,before.replace('\n\nNext','\n\n#math\n\nNext'));
 plugin.pruneMinis('A.md');
 run('explain','A.md',plugin.quickAnchor({...cell,cm:null},main));await tick();
 assert.ok(body.find('Copy'));
 assert.equal(body.find('Insert below selection'),undefined);
});
test('remote eviction asks in the requesting document and drops cancelled handlers',async()=>{
 const {plugin,body,run}=await fixture(),other=await fixture();
 run();run();run();await tick();
 const request=()=>run('explain','A.md',{doc:other.doc});
 request();
 assert.equal(body.find('Discard'),undefined);
 assert.ok(other.body.find('Discard the change to A.md?'));
 const discard=other.body.find('Discard')!;
 other.body.find('Cancel')!.onclick();
 assert.equal(discard.onclick,null);
 assert.equal(other.body.children.length,0);
 request();other.body.find('Discard')!.onclick();await tick();
 assert.ok(other.body.find('Copy'));
 assert.equal(plugin.miniEdits.size,2);
});
test('motion updates after the last panel closes and releases documents on pagehide and unload',async()=>{
 const {plugin,body,run}=await fixture(),other=await fixture();
 plugin.prefs.reduceMotion=true;
 run();body.find('Close')!.onclick();
 assert.ok(body.motion);
 plugin.prefs.reduceMotion=false;plugin.applyMotionPreference();
 assert.ok(!body.motion);
 plugin.prefs.reduceMotion=true;plugin.applyMotionPreference();
 plugin.applyMotionPreference(other.doc);
 for(const close of other.hide)close();
 assert.equal(plugin.motionDocs.size,1);
 plugin.onunload();
 assert.ok(!body.motion);
 assert.equal(plugin.motionDocs.size,0);
});
test('mini Markdown is sanitized before attachment, observed until close and disconnected',async t=>{
 const {obsidian}=await loadMain();
 const {run,body,observers}=await fixture();
 let rendered!:El,attached=false;
 t.mock.method(obsidian.MarkdownRenderer,'render',async(_:unknown,text:string,content:El)=>{
  rendered=content;
  content.createEl('strong',{text:'safe'});
  const image=content.createEl('img',{text:'unsafe'});
  attached=!!body.find('safe');
  // Obsidian waits for every image, and one in an inert document never loads.
  await new Promise<void>(resolve=>image.onerror=resolve);
 });
 run('explain');await tick();
 assert.ok(!attached);
 assert.ok(body.find('safe'));
 assert.equal(body.find('unsafe'),undefined);
 rendered.createEl('img',{text:'late'});
 for(const sanitize of observers)sanitize();
 assert.equal(body.find('late'),undefined);
 body.find('Close')!.onclick();
 assert.equal(observers.size,0);
});
for(const reset of ['disabled','excluded','provider','before send'])
test('queued note text is withheld on '+reset,async()=>{
 const {plugin,run}=await fixture();
 let release!:()=>void,sent=0;
 plugin.assist=new SmartAssist({settings:()=>plugin.prefs,supported:()=>false,resolve:async()=>({
  model:'mini',cwd:'',effort:'',executable:'',bridge:{id:'codex',run:async()=>{
   if(++sent===1)await new Promise<void>(resolve=>release=resolve);
   return {text:'#math'};
  }} as never
 })},'linux');
 run();run();await tick();
 const panels=[...plugin.minis];
 if(reset==='disabled')plugin.prefs.smartAssist=false;
 if(reset==='excluded'||reset==='before send')plugin.allowedNote=()=>false;
 if(reset!=='before send'){
  plugin.resetAssist(true,reset==='excluded');
  assert.ok(panels.every(p=>p.controller.signal.aborted));
 }
 release();await tick();
 assert.equal(sent,1);
 assert.equal(plugin.miniEdits.size,0);
});
test('a chat review opened during a write blocks mutation and the old Discard handler is gone',async()=>{
 const {plugin,body,run,note}=await fixture();
 run();await tick();
 body.find('Close')!.onclick();
 const discard=body.find('Discard')!;
 delete plugin.apply;
 plugin.writeEdit=async(_:Proposal,check:()=>void)=>{
  plugin.view.awaitingReview=true;
  check();
  assert.fail('write guard missed the new review');
 };
 body.find('Accept')!.onclick();await tick();
 assert.equal(discard.onclick,null);
 assert.match(body.find('owla-card-problem')!.text,/resolve pending changes/);
 assert.equal(note(),'Body');
 assert.equal(plugin.miniEdits.size,1);
 body.find('Decline')!.onclick();await tick();
 assert.equal(plugin.miniEdits.size,0);
});

test('quick replacement refuses stale snapshots at stage and Accept',async()=>{
 for(const early of [true,false]){
  const {run,body,setNote,note}=await fixture();
  run('rewrite','A.md',{from:0});
  if(!early)await tick();
  setNote('new text');
  if(!early)body.find('Accept')!.onclick();
  await tick();
  assert.ok(body.find('The note changed; run the action again.'));
  assert.equal(note(),'new text');
 }
});
test('quiz has three collapsed answers and never stages a change',async()=>{
 const {plugin,body,run}=await fixture();
 plugin.assist.run=async()=>'Q: One?\nA: First\nQ: Two?\nA: Second\nQ: Three?\nA: Third';
 run('quiz');await tick();
 assert.equal(body.querySelectorAll().filter(el=>el.tagName==='details'&&el.find('Show answer')).length,3);
 assert.equal(plugin.miniEdits.size,0);
 assert.ok(!body.find('Accept'));
});
test('date buttons stage a single line with decline, retry, accept and undo',async()=>{
 const {plugin,body,run,note}=await fixture();
 plugin.assist.run=async()=>'- Monday meeting\n- Tuesday review';
 run('dates');await tick();
 const buttons=body.querySelectorAll().filter(el=>el.text==='Add as to-do');
 assert.equal(buttons.length,2);
 buttons[0].onclick();await tick();
 assert.equal(note(),'Body');
 body.find('Decline')!.onclick();await tick();
 buttons[1].onclick();await tick();
 body.find('Accept')!.onclick();await tick();
 assert.equal(note(),'Body\n\n- [ ] Tuesday review');
 body.find('Undo')!.onclick();await tick();
 assert.equal(note(),'Body');
});
test('whole note includes the tail before offering Copy and deferred Insert, long rewrites refuse truncation',async()=>{
 const {plugin,body,run,setNote,note}=await fixture();
 const before='word '.repeat(3500)+'last line';
 setNote(before);
 const seen:string[]=[];
 plugin.assist=new SmartAssist({settings:()=>plugin.prefs,supported:()=>false,resolve:async()=>({
  model:'mini',cwd:'',effort:'',executable:'',bridge:{id:'codex',run:async({text}:{text:string})=>{
   seen.push(text);return {text:'Short summary'};
  }} as never
 })},'linux');
 run('rewrite','A.md',{from:0,end:before.length,selection:before});await tick();
 assert.equal(seen.length,0);
 assert.equal(plugin.miniEdits.size,0);
 run('whole');await tick();
 assert.equal(seen.slice(0,-1).join(''),before);
 assert.ok(body.find('Copy'));
 assert.equal(plugin.miniEdits.size,0);
 body.find('Insert')!.onclick();await tick();
 assert.equal(plugin.miniEdits.size,1);
 assert.equal(note(),before);
});
/** Smart Assist on a fake on-device model (2,600 bytes per request at a 4,096-token context) or provider. */
async function assisted(answer:(text:string,instructions:string)=>string,local=true){
 const all=await fixture(),{plugin}=all,seen:string[]=[];
 const prefs={...DEFAULTS,smartAssistProvider:local?'' as const:'codex' as const};
 const bridge={id:local?'siri':'codex',resolveModel:()=>({id:'system',context:4096}),run:async({text,instructions}:{text:string;instructions:string})=>{
  seen.push(text);return {text:answer(text,instructions)};}};
 plugin.prefs={...plugin.prefs,smartAssistProvider:'codex'};
 plugin.assist=new SmartAssist({settings:()=>prefs,supported:()=>local,resolve:async()=>({model:local?'system':'mini',cwd:'',effort:'',executable:'',bridge:bridge as never})},'darwin');
 return {...all,seen};
}
const shown=(body:El)=>body.querySelectorAll().map(el=>el.text);
const settle=()=>new Promise(resolve=>setTimeout(resolve,30));
const longSection=Array.from({length:1200},(_,i)=>'fact'+i).join(' ');
for(const local of [true,false])test('a summary of a long section covers its end on '+(local?'the on-device model':'a provider'),async()=>{
 const text=local?longSection:longSection.repeat(3),{run,setNote,seen,body}=await assisted(()=>'Short summary',local);
 setNote(text);run('section');await settle();
 assert.ok(seen.length>2);
 assert.equal(seen.slice(0,seen.findIndex(part=>part.startsWith('Short'))).join(''),text);
 assert.ok(body.find('Copy'));
});
test('a quiz on a long section asks about its start, middle and end',async()=>{
 const pair=(n:string)=>'Q: About '+n+'?\nA: '+n;
 const {run,setNote,seen,body}=await assisted((text,instructions)=>/exactly one/.test(instructions)?pair(text.match(/fact\d+/)![0]):[1,2,3].map(n=>pair('cut'+n)).join('\n'));
 setNote(longSection);run('quiz');await settle();
 assert.equal(seen.length,3);
 assert.ok(seen[0].startsWith('fact0 '));assert.ok(seen[2].endsWith('fact1199'));
 assert.equal(shown(body).filter(text=>/^About fact\d+\?$/.test(text)).length,3);
});
test('long quiz answers are shown whole',async()=>{
 const answer='word '.repeat(60)+'end',{run,body}=await assisted(()=>[1,2,3].map(n=>'Q: Question '+n+'?\nA: '+answer).join('\n'));
 run('quiz');await settle();
 assert.equal(shown(body).filter(text=>text===answer).length,3);
});
test('an explanation is shown whole, and a selection too long to read is refused instead of cut',async()=>{
 const long='Step. '.repeat(300)+'Done.',{run,body,seen}=await assisted(()=>long);
 run('explain');await settle();
 assert.ok(body.find('Copy'));
 assert.ok(!shown(body).some(text=>text.startsWith('Text too long')));
 const other=await assisted(()=>'Short');
 other.setNote(longSection);other.run('explain','A.md',{selection:longSection,end:longSection.length});await settle();
 assert.equal(other.seen.length,0);assert.equal(seen.length,1);
 assert.ok(other.body.find('Text too long. Try a shorter selection.'));
 const endless=await assisted(()=>'word '.repeat(2000));
 endless.run('explain');await settle();
 assert.ok(endless.body.find('The answer was too long. Try a shorter selection or section.'));
});
test('quiz pieces share three questions and skip a few leftover words',()=>{
 const long=(n:number)=>String(n).repeat(300);
 assert.deepEqual(quizPieces([long(1),'rest']).map(piece=>piece.count),[3]);
 assert.deepEqual(quizPieces([long(1),long(2)]).map(piece=>piece.count),[2,1]);
 assert.deepEqual(quizPieces([1,2,3,4,5].map(long)),[1,3,5].map(n=>({text:long(n),count:1})));
 for(const count of [1,2,3])assert.ok(quizPrompt(count).length<=160);
});
test('link candidates exclude private and self notes, and are checked again at Accept',async()=>{
 const {plugin,body,run,setNote,note}=await fixture();
 const files=['A','Public','Private'].map(basename=>({basename,path:basename+'.md'}));
 let available=true,input='';
 plugin.app.vault={getMarkdownFiles:()=>files};
 plugin.app.metadataCache={getFirstLinkpathDest:(name:string)=>available?files.find(file=>file.basename===name):null};
 plugin.allowedNote=(path:string)=>path!=='Private.md';
 plugin.assist.run=async(_:string,{text}:{text:string})=>{input=text;return 'Public\nPrivate\nInvented';};
 setNote('A Public Private Invented');
 run('links');await tick();
 assert.equal(input.split('\n\n')[0],'Candidates:\nPublic');
 assert.equal([...plugin.miniEdits][0].edit.after,'A [[Public]] Private Invented');
 available=false;
 body.find('Accept')!.onclick();await tick();
 assert.equal(note(),'A Public Private Invented');
 assert.ok(body.find('Link targets changed. Run the action again.'));
});
test('empty task result does not stage an edit',async()=>{
 const {plugin,body,run,note}=await fixture();
 plugin.assist.run=async()=>'NONE';
 run('todos');await tick();
 assert.ok(body.find('No to-dos found'));
 assert.equal(plugin.miniEdits.size,0);
 assert.equal(note(),'Body');
});

test('list to table keeps every item and uses two columns for key: value items',async()=>{
 const {listToTable,dateLines}=await import('../src/mini');
 assert.equal(listToTable('- passport\n- sun | screen\n- [x] towel'),'| Item |\n| --- |\n| passport |\n| sun \\| screen |\n| towel |');
 assert.equal(listToTable('1. Ferry: 08:00\n2. Bus: 10:15'),'| Item | Details |\n| --- | --- |\n| Ferry | 08:00 |\n| Bus | 10:15 |');
 assert.equal(listToTable('not a list'),'');
 assert.deepEqual(dateLines('- <31 January>: report due'),['31 January: report due']);
 assert.deepEqual(dateLines('- Freitag, 20. Dezember: Tickets kaufen\n- We go to the ferry together.\n- Tickets arrive tomorrow\nNONE'),['Freitag, 20. Dezember: Tickets kaufen','Tickets arrive tomorrow']);
});
test('a window opened from the keyboard takes the focus, keeps it through a decision and returns it to the note',async()=>{
 const {obsidian}=await loadMain();
 const {plugin,body,doc,run}=await fixture();
 let back=0;
 const view=Object.assign(Object.create(obsidian.MarkdownView.prototype),{containerEl:{isShown:()=>true},editor:{focus(){back++;}}});
 run('tags','A.md',{leaf:{view},keyboard:true});
 const panel=body.find('owla-mini')!;
 assert.equal(doc.activeElement,panel);
 await tick();
 assert.equal(doc.activeElement,panel);
 body.find('Close')!.onclick();
 assert.equal(doc.activeElement,body.find('Cancel'),'the question starts on the safe answer');
 body.find('Cancel')!.onclick();
 assert.equal(doc.activeElement,panel);
 const accept=body.find('Accept')!;
 accept.focus();accept.onclick();await tick();
 assert.equal(doc.activeElement,panel,'not on Undo, so a second Enter does nothing');
 assert.equal(plugin.minis.size,1);
 body.find('Close')!.onclick();
 assert.equal(back,1);
});
test('a window opened with the mouse leaves the focus in the note, and the command reaches it',async()=>{
 const {plugin,body,doc,run}=await fixture();
 run();await tick();
 assert.equal(doc.activeElement,body);
 [...plugin.minis][0].focus();
 assert.equal(doc.activeElement,body.find('owla-mini'));
});
test('View diff decides through the card, and only on the text it shows',async()=>{
 const {obsidian}=await loadMain(),{plugin,body,run,note}=await fixture();
 let modal:any;
 obsidian.Modal.prototype.open=function(){modal=this;this.modalEl=new El();this.contentEl=new El();this.setTitle=()=>{};this.closed=false;this.onOpen();};
 obsidian.Modal.prototype.close=function(){this.closed=true;this.onClose();};
 run();
 await tick();
 const card=body.find('owla-mini')!,before=note();
 card.find('View diff')!.onclick();
 const [batch]=plugin.pendingEdits.length?plugin.pendingEdits:[modal.batch];
 const shown=batch.edit;
 batch.edit={...shown,after:shown.after+' more'};
 modal.contentEl.find('Accept').onclick();
 assert.equal(modal.closed,false,'a changed edit is shown again instead of accepted');
 await tick();
 assert.equal(note(),before);
 batch.edit=shown;
 card.find('View diff')!.onclick();
 card.find('Accept')!.disabled=true;
 modal.contentEl.find('Accept').onclick();
 await tick();
 assert.equal(note(),before,'a card that cannot be accepted cannot be accepted from View diff');
 card.find('Accept')!.disabled=false;
 card.find('View diff')!.onclick();
 modal.contentEl.find('Accept').onclick();
 await tick();
 assert.equal(modal.closed,true);
 assert.equal(note(),shown.after);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,type Proposal} from '../src/core';
import {insertBelow,miniPosition,miniStack,miniTransition} from '../src/mini';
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
 children:El[]=[];
 dataset:Record<string,string>={};
 cls='';text='';label='';
 onclick=()=>{};
 constructor(private parent?:El,opts:Options={}){
  if(typeof opts==='string')this.cls=opts;
  else{this.cls=opts.cls??'';this.text=opts.text??'';this.label=opts.attr?.['aria-label']??'';}
 }
 createEl(tag:string,opts?:Options){const el=new El(this,opts);this.children.push(el);return el;}
 createDiv(opts?:Options){return this.createEl('div',opts);}
 createSpan(opts?:Options){return this.createEl('span',opts);}
 append(el:El){el.remove();this.children.push(el);}
 empty(){this.children=[];}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
 setText(text:string){this.text=text;}
 setCssProps(){}
 toggleClass(){}
 find(key:string):El|undefined{
  if(this.cls===key||this.label===key||this.text===key)return this;
  for(const child of this.children){const found=child.find(key);if(found)return found;}
 }
 querySelector(sel:string){return this.find(sel.slice(1));}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(){
 const {Butler}=await loadMain();
 const body=new El(),feed=new El();
 const doc={body,defaultView:{innerWidth:800,innerHeight:600,ResizeObserver:class{observe(){}disconnect(){}},
  setInterval(){},clearInterval(){},addEventListener(){},removeEventListener(){}}};
 const plugin=new Butler({workspace:{}},{id:'owla-butler'});
 let note='Body';
 Object.assign(plugin,{prefs:{...DEFAULTS,smartAssistProvider:'codex'},organization:{blocked:false},view:{feed,isBusy:()=>false},
  allowedNote:(path:string)=>path==='A.md',currentText:async()=>note,inlineTitle:()=>false,
  assist:{run:async(_:string,r:{onModel:CallableFunction})=>{r.onModel('codex','mini-model');return '#math';}},
  apply:async(edit:Proposal)=>{assert.equal(edit.before,note);note=edit.after;},
  restoreEdit:async(edit:Proposal)=>{assert.equal(edit.after,note);note=edit.before;}});
 const run=(action='tags',path='A.md')=>plugin.quickAction(action,{path,before:note,selection:'Bo',cursor:0,end:2,doc,x:20,y:60,current:()=>true});
 return {body,feed,plugin,run,note:()=>note};
}
test('Quick Action creates a mini in the source document, no chat row, with deferred review and Undo',async()=>{
 const {plugin,body,feed,run,note}=await fixture();
 plugin.prefs.smartAssistProvider='';
 run();
 plugin.prefs.smartAssistProvider='codex';
 run('tags','B.md');
 assert.equal(body.children.length,0);
 run();
 assert.ok(body.find('owla-stream-dot'));
 await tick();
 assert.equal(feed.children.length,0);
 assert.equal(plugin.pendingEdits.length,0);
 const panel=body.find('owla-mini')!;
 assert.match(panel.find('owla-mini-footer')!.text,/mini-model · \d+\.\d s/);
 assert.ok(panel.find('owla-word-diff'));
 assert.ok(panel.find('View diff'));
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
 assert.ok(body.find('Discard this change?'));
 body.find('Discard')!.onclick();await tick();
 assert.equal(body.children.length,3);
 assert.equal(plugin.miniEdits.size,2);
 assert.ok(body.find('Insert below selection'));
 body.find('Decline')!.onclick();await tick();
 assert.equal(plugin.miniEdits.size,1);
 assert.equal(note(),'Body');
});

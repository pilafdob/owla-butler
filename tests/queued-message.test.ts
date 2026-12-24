import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadMain} from './helpers/load-main';
import {MAX_TOOL_CALLS_HARD} from '../src/tool-guard';
import type {ProviderRunOptions} from '../src/provider';

/* eslint-disable @typescript-eslint/no-explicit-any */
const noop=()=>{};
const settle=()=>new Promise(resolve=>setTimeout(resolve,20));
type Button={text:string;label:string;onclick?:()=>void};

/** A chat whose provider answers only when told to, with a fake workspace holding the open notes. */
async function chat(t:TestContext){
 const {Butler,ButlerView,obsidian}=await loadMain();
 const file=(path:string)=>Object.assign(new obsidian.TFile(),{path,name:path,extension:path.split('.').pop()});
 const noteView=(path:string)=>Object.assign(Object.create(obsidian.MarkdownView.prototype),{file:file(path),
  editor:{getValue:()=>'Text of '+path,getCursor:()=>0,posToOffset:()=>0},getViewType:()=>'markdown'});
 const world={open:[noteView('A.md')] as any[],focused:null as any};
 world.focused=world.open[0];
 const app={
  vault:{adapter:{},getName:()=>'V',getAbstractFileByPath:(path:string)=>file(path)},
  metadataCache:{getFileCache:()=>null,resolvedLinks:{}},
  workspace:{getActiveFile:()=>world.focused?.file??null,getMostRecentLeaf:()=>world.focused?{view:world.focused}:null,
   getActiveViewOfType:()=>world.focused,getLeavesOfType:(type:string)=>type==='markdown'?world.open.map(view=>({view})):[]},
 };
 const replies:{options:ProviderRunOptions;finish:(text?:string)=>void;fail:(message:string)=>void}[]=[];
 const model={id:'m',model:'m',displayName:'m',isDefault:true,defaultReasoningEffort:'low',supportedReasoningEfforts:[]};
 const bridge={models:[model],selectableModels:[model],usage:null,plan:'',hold:()=>async()=>{},resolveModel:()=>model,
  run:(options:ProviderRunOptions)=>new Promise((resolve,reject)=>{
   options.signal?.addEventListener('abort',()=>reject(Error('aborted')));
   replies.push({options,finish:(text='Done.')=>resolve({text,sources:[]}),fail:message=>reject(Error(message))});
  })};
 const base:any={app,last:null,prefs:{provider:'codex',keepChatHistory:true,excludedFolders:''},allowedNote:()=>true,allowedEditable:()=>true};
 const butler:any={...base,reviewBlocked:false,
  openNoteView:Butler.prototype.openNoteView,capture:Butler.prototype.capture,
  automaticModels:false,activeProvider:'codex',modelPrefs:{model:'m',reasoning:'low'},bridge,bridgeFor:()=>bridge,
  devJournal:{startTurn:()=>null,event:noop,newChat:noop},validUpkeepResults:()=>null,
  slashCommands:{all:()=>[]},isProviderConnected:()=>true,providerName:String,connect:async()=>{},
  isExcalidrawFile:()=>false,noteContextText:String,
  buildToolSpecs:()=>({specs:[],pluginTurn:{specs:[],changes:[],enabled:()=>false,handles:()=>false}}),inlineTitle:noop,
  visualFeatures:()=>({canvas:true,base:true,excalidraw:true}),
  sessionAvailability:{available:()=>true,rejectsEffort:()=>false},recordExhaustion:()=>({exhausted:false}),exhaustionOf:()=>({exhausted:false}),
  exhaustedProviders:()=>[],providerExecutable:noop,providerSessionDirectory:noop,recordModelRefusal:noop,isRegionRestricted:()=>false,
  applyFallback:noop,pendingEdits:[],stagedImages:new Map()};
 const view:any=new ButlerView({app},butler);
 const element:any={children:[],createDiv:()=>element,createEl:()=>element,createSpan:()=>element,addClass:noop,removeClass:noop,toggleClass:noop,appendChild:noop,
  remove:noop,empty:noop,addEventListener:noop,setText:noop,getText:()=>'',appendText:noop,append:noop,querySelector:()=>null,focus:noop};
 // The bar above the composer, recorded so a test can read it and press its buttons.
 const bar={text:'',hidden:true,buttons:[] as Button[],empty(){bar.text='';bar.buttons=[];},toggleClass(_:string,on:boolean){bar.hidden=on;},
  createDiv(){return bar;},createSpan(o:{text:string}){bar.text=o.text;},createEl(_:string,o:any){const button:Button={text:o.text,label:o.attr['aria-label']??o.text};bar.buttons.push(button);return button;}};
 const press=(text:string)=>bar.buttons.find(button=>button.text===text)!.onclick!();
 const composer={value:'',placeholder:'',disabled:false,focus:noop};
 Object.assign(view,{feed:{...element},composer,automaticLabel:element,status:element,queuedBar:bar,userMessage:()=>element,replyHeading:()=>element,
  keepScroll:(_:unknown,__:unknown,fn:()=>void)=>fn(),followLatest:false,renderReply:async()=>{}});
 for(const name of ['clearNoteSuggestions','closeSlash','closeMention','resizeComposer','renderAttachments','clearWarmup','refreshMessageActions','scrollToLatest','refreshModel','renderConnection','replyMessageActions','assistReply','autoSaveCurrentChat','updateScrollLatest','applyOverrideLabel','scheduleNoteSuggestions','renderHome','syncFeedStarted','rebuildPendingArea'])view[name]=noop;
 // The end of renderPendingEdits, which send() calls once a reply is over.
 view.renderPendingEdits=()=>{view.renderQueued();if(view.queuedMessage)queueMicrotask(()=>view.sendQueued());};
 butler.view=view;
 // A reply left running keeps its status timer, and so the test process, alive.
 t.after(async()=>{view.queuedMessage=undefined;view.stop();await settle();});
 const type=async(text:string)=>{composer.value=text;const turn=view.send();await settle();return turn;};
 return {view,butler,world,noteView,replies,bar,press,composer,type};
}
const requestOf=(reply:{options:ProviderRunOptions})=>reply.options.text;

test('a message sent during a reply waits and goes out with its own attachments and open note',async t=>{
 const {view,world,noteView,replies,bar,composer,type}=await chat(t);
 void type('first');await settle();
 assert.equal(replies.length,1);
 assert.match(composer.placeholder,/Queue your next message/);
 view.notes.add('Second.md');
 await type('second');
 assert.equal(replies.length,1,'nothing is sent while the reply runs');
 assert.equal(composer.value,'');assert.equal(view.notes.size,0);
 assert.equal(bar.hidden,false);
 assert.equal(bar.text,'Next: second · 1 attachment');
 // The user goes on writing, and moves to another note, before the reply ends.
 composer.value='third';view.notes.add('Third.md');
 const b=noteView('B.md');world.open.push(b);world.focused=b;
 replies[0].finish();await settle();
 assert.equal(replies.length,2);
 const sent=requestOf(replies[1]);
 assert.match(sent,/second/);assert.match(sent,/Second\.md/);
 assert.match(sent,/ACTIVE NOTE: A\.md/);
 assert.doesNotMatch(sent,/B\.md|third|Third\.md/);
 assert.equal(composer.value,'third');assert.deepEqual([...view.notes],['Third.md']);
 assert.equal(bar.hidden,true);
 replies[1].finish();await settle();
 assert.equal(replies.length,2);
});

test('only one message waits; it can be edited or removed',async t=>{
 const {view,replies,bar,press,composer,type}=await chat(t);
 void type('first');await settle();
 await type('   ');
 assert.equal(view.queuedMessage,undefined,'blank text is not queued');
 await type('second');
 await type('third');
 assert.equal(composer.value,'third','a second message stays in the composer');
 assert.equal(view.queuedMessage.draft.text,'second');
 press('Edit');
 assert.equal(view.queuedMessage.draft.text,'second','Edit does not overwrite the draft');
 composer.value='';press('Edit');
 assert.equal(composer.value,'second');assert.equal(bar.hidden,true);
 await type('second again');press('×');
 replies[0].finish();await settle();
 assert.equal(replies.length,1);
});

test('Stop and a failed reply hold the waiting message until the user sends it',async t=>{
 for(const end of ['stop','fail']){
  const {view,replies,bar,press,composer,type}=await chat(t);
  void type('first');await settle();
  await type('second');
  if(end==='stop')view.stop(true);else replies[0].fail('refused');
  await settle();
  assert.equal(replies.length,1,end);
  assert.equal(bar.text,'Not sent: second');
  assert.equal(composer.value,'first','the unanswered message returns to the composer');
  press('Send');await settle();
  assert.equal(replies.length,2);
  assert.match(requestOf(replies[1]),/second/);
  assert.equal(composer.value,'first');
 }
});

test('a reply OWLA stops for too many tool calls holds the waiting message',async t=>{
 const {replies,bar,type}=await chat(t);
 void type('first');await settle();
 await type('second');
 for(let i=0;i<=MAX_TOOL_CALLS_HARD;i++)await replies[0].options.tool('read_note',{path:i+'.md'}).catch(noop);
 await settle();
 assert.equal(replies[0].options.signal.aborted,true);
 assert.equal(replies.length,1);
 assert.equal(bar.text,'Not sent: second');
});

test('a pending review delays the waiting message, and a refused send keeps it',async t=>{
 const {view,butler,replies,bar,type}=await chat(t);
 void type('first');await settle();
 await type('second');
 butler.reviewBlocked=true;
 Object.defineProperty(view,'awaitingReview',{configurable:true,get:()=>butler.reviewBlocked});
 replies[0].finish();await settle();
 assert.equal(replies.length,1);
 assert.equal(bar.text,'Sends after your review: second');
 butler.isProviderConnected=()=>false;butler.reviewBlocked=false;
 view.renderPendingEdits();await settle();
 assert.equal(replies.length,1);
 assert.equal(bar.text,'Not sent: second');
 assert.equal(view.queuedMessage.draft.text,'second');
});

test('a new chat drops the waiting message and opening a saved chat waits for it',async t=>{
 const {view,replies,type}=await chat(t);
 void type('first');await settle();
 await type('second');
 view.stop(true);await settle();
 await view.openChat({id:'other',messages:[]});
 assert.equal(view.queuedMessage.draft.text,'second');
 assert.equal(view.newChat(),true);
 assert.equal(view.queuedMessage,undefined);
 await settle();
 assert.equal(replies.length,1);
});

test('× leaves the open note out of every message of the chat until a new chat',async t=>{
 const {view,replies,type}=await chat(t);
 assert.deepEqual(view.openFiles(),['A.md']);
 view.leaveOut('A.md');
 assert.deepEqual(view.openFiles(),[]);
 for(const [index,text] of ['first','second'].entries()){
  void type(text);await settle();
  assert.doesNotMatch(requestOf(replies[index]),/A\.md/);
  replies[index].finish();await settle();
 }
 assert.equal(view.newChat(),true);
 assert.deepEqual(view.openFiles(),['A.md']);
 void type('third');await settle();
 assert.match(requestOf(replies[2]),/ACTIVE NOTE: A\.md/);
});

test('an open canvas is shown and left out on its own',async t=>{
 const {view,world,replies,type}=await chat(t);
 world.focused={file:{path:'Board.canvas',extension:'canvas'},getViewType:()=>'canvas'};
 view.butler.openNoteView=()=>world.open[0];
 view.butler.capture=()=>({path:'A.md',text:'Text of A.md',start:0,end:0});
 assert.deepEqual(view.openFiles(),['Board.canvas','A.md']);
 view.leaveOut('Board.canvas');
 assert.deepEqual(view.openFiles(),['A.md']);
 assert.deepEqual(view.openFiles(true),['Board.canvas','A.md']);
 void type('first');await settle();
 assert.doesNotMatch(requestOf(replies[0]),/Board\.canvas/);
 assert.match(requestOf(replies[0]),/ACTIVE NOTE: A\.md/);
 view.includeAgain('Board.canvas');
 assert.deepEqual(view.openFiles(),['Board.canvas','A.md']);
});

test('controls stay quiet, the sent bubble fits its text and sources have no frame',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.match(css,/\.owla-user\{width:fit-content;max-width:calc\(100% - 16px\);[^}]*margin:12px 0 14px auto/);
 assert.doesNotMatch(css.match(/\.owla-sources\{[^}]*\}/)![0],/border:/);
 assert.match(css,/\.owla-toolbar select\.owla-effort \{[^}]*background-color: transparent/);
});

test('the status line of a silent reply says so, and a new word clears it',async t=>{
 const {view,replies,type}=await chat(t),labels:string[]=[];
 const element=view.replyHeading();element.setText=(text:string)=>{if(/^(Thinking|Writing)/.test(text))labels.push(text);};
 const started=Date.now();let offset=0;
 t.mock.method(Date,'now',()=>started+offset);
 void type('first');await settle();
 offset=200_000;await new Promise(resolve=>setTimeout(resolve,1_100));
 assert.match(labels.at(-1)!,/^Thinking · 200 s · nothing new for 3 min$/);
 replies[0].options.onText('Hi');
 assert.equal(labels.at(-1),'Writing · 200 s');
 replies[0].finish('Hi');await settle();
});

test('changing a waiting edit sends its description and leaves the draft, its attachments and a queued message alone',async t=>{
 const {view,replies,composer}=await chat(t);
 composer.value='my draft';view.notes.add('Second.md');
 view.revising=true;view.queuedMessage={draft:{text:'later',images:[],pdfs:[],selections:[],notes:[],folders:[]},open:[]};
 view.sendQueued();
 const turn=view.send('/upkeep but shorter',undefined,undefined,'\nPROPOSAL TO CHANGE: "A.md"');await settle();
 assert.equal(replies.length,1);
 assert.match(requestOf(replies[0]),/REQUEST: \/upkeep but shorter/);
 assert.match(requestOf(replies[0]),/PROPOSAL TO CHANGE: "A\.md"/);
 assert.equal(composer.value,'my draft');assert.deepEqual([...view.notes],['Second.md']);
 replies[0].fail('offline');await turn;await settle();
 assert.equal(composer.value,'my draft');assert.deepEqual([...view.notes],['Second.md']);
 assert.equal(replies.length,1,'the queued message still waits');
});

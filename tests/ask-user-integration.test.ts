import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadMain} from './helpers/load-main';
import {ChatStore} from '../src/chats';
import {ON_DEVICE_TOOLS,chatTools} from '../src/siri';
import {PROVIDER_IDS,prefixToolNames,toolName,type ToolSpec} from '../src/provider';
import {OPENCODE_PLUGIN_SOURCE} from '../src/opencode-plugin';
import {hermesPrivateConfig} from '../src/hermes';
import {formatAskReplay,type AskRecord} from '../src/ask-user';

type Listener=(event:FakeEvent)=>void;
type FakeEvent={type:string;key:string;target:MiniDom;isComposing:boolean;ctrlKey:boolean;metaKey:boolean;altKey:boolean;defaultPrevented:boolean;propagationStopped:boolean;preventDefault():void;stopPropagation():void};

class MiniClassList{
 private set=new Set<string>();
 constructor(initial=''){for(const c of initial.split(/\s+/).filter(Boolean))this.set.add(c);}
 add(...names:string[]){for(const n of names)for(const p of n.split(/\s+/).filter(Boolean))this.set.add(p);}
 remove(...names:string[]){for(const n of names)this.set.delete(n);}
 toggle(name:string,force?:boolean){const next=force===undefined?!this.set.has(name):force;if(next)this.set.add(name);else this.set.delete(name);return next;}
 contains(name:string){return this.set.has(name);}
 toString(){return [...this.set].join(' ');}
}

class MiniDom{
 readonly tagName:string;
 readonly ownerDocument:MiniDoc;
 parentElement:MiniDom|null=null;
 children:MiniDom[]=[];
 classList:MiniClassList;
 private ownText='';
 value='';
 disabled=false;
 private attrs=new Map<string,string>();
 private listeners=new Map<string,Listener[]>();
 constructor(tag:string,doc:MiniDoc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.classList=new MiniClassList();}
 get textContent():string{return this.children.length?this.children.map(child=>child.textContent).join(''):this.ownText;}
 set textContent(value:string){this.children=[];this.ownText=value;}
 get firstChild(){return this.children[0]??null;}
 get isConnected(){return true;}
 append(...nodes:MiniDom[]){for(const child of nodes){child.remove();child.parentElement=this;this.children.push(child);}}
 get childNodes(){return this.children;}
 remove(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(c=>c!==this);this.parentElement=null;}}
 removeChild(child:MiniDom){if(child.parentElement===this)child.remove();}
 contains(node:MiniDom|null):boolean{let cur=node;while(cur){if(cur===this)return true;cur=cur.parentElement;}return false;}
 setAttribute(name:string,value:string){this.attrs.set(name,value);if(name==='class')this.classList=new MiniClassList(value);if(name==='disabled')this.disabled=true;}
 getAttribute(name:string){if(name==='class')return this.classList.toString()||null;return this.attrs.get(name)??null;}
 removeAttribute(name:string){this.attrs.delete(name);if(name==='disabled')this.disabled=false;}
 createEl(tag:string,opts?:string|{cls?:string;text?:string;attr?:Record<string,string>}){
  const el=new MiniDom(tag,this.ownerDocument);
  if(typeof opts==='string')el.classList.add(opts);
  else if(opts){if(opts.cls)el.classList.add(opts.cls);if(opts.text!==undefined)el.textContent=opts.text;if(opts.attr)for(const [k,v] of Object.entries(opts.attr))el.setAttribute(k,v);}
  this.append(el);return el;
 }
 createDiv(opts?:string|{cls?:string;text?:string;attr?:Record<string,string>}){return this.createEl('div',opts);}
 createSpan(opts?:string|{cls?:string;text?:string;attr?:Record<string,string>}){return this.createEl('span',opts);}
 addClass(cls:string){this.classList.add(cls);}
 removeClass(cls:string){this.classList.remove(cls);}
 toggleClass(cls:string,force?:boolean){this.classList.toggle(cls,force);}
 empty(){this.children=[];}
 setText(text:string){this.textContent=text;}
 focus(){this.ownerDocument.activeElement=this;}
 addEventListener(type:string,listener:Listener){const list=this.listeners.get(type)??[];list.push(listener);this.listeners.set(type,list);}
 removeEventListener(type:string,listener:Listener){const list=this.listeners.get(type);if(list)this.listeners.set(type,list.filter(item=>item!==listener));}
 closest(selector:string):MiniDom|null{
  const cls=selector.startsWith('.')?selector.slice(1):'';
  let cur:MiniDom|null=this;
  while(cur){if(cls&&cur.classList.contains(cls))return cur;cur=cur.parentElement;}
  return null;
 }
 querySelector(selector:string):MiniDom|null{
  const cls=selector.startsWith('.')?selector.slice(1):'';
  return this.queryAll(el=>!!cls&&el.classList.contains(cls))[0]??null;
 }
 querySelectorAll(selector:string):MiniDom[]{
  if(selector==='*')return this.queryAll(()=>true);
  const cls=selector.startsWith('.')?selector.slice(1):'';
  return cls?this.queryAll(el=>el.classList.contains(cls)):[];
 }
 on(){}
 hasClass(cls:string){return this.classList.contains(cls);}
 scrollTo(){}
 get attributes(){return [...this.attrs].map(([name,value])=>({name,value}));}
 hasAttribute(name:string){return this.attrs.has(name);}
 queryAll(predicate:(el:MiniDom)=>boolean):MiniDom[]{
  const out:MiniDom[]=[];const walk=(el:MiniDom)=>{for(const c of el.children){if(predicate(c))out.push(c);walk(c);}};walk(this);return out;
 }
 findByClass(cls:string){return this.queryAll(el=>el.classList.contains(cls));}
 getBoundingClientRect(){return {top:0,left:0,right:0,bottom:0,width:0,height:0};}
 dispatch(type:string,init:Partial<FakeEvent>={}){
  const event:FakeEvent={type,key:init.key??'',target:this,isComposing:init.isComposing??false,ctrlKey:false,metaKey:false,altKey:false,defaultPrevented:false,propagationStopped:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.propagationStopped=true;}};
  let cur:MiniDom|null=this;
  while(cur){for(const l of [...(cur.listeners.get(type)??[])])l(event);if(event.propagationStopped)break;cur=cur.parentElement;}
  return event;
 }
 click(){if(!this.disabled)this.dispatch('click');}
}

class MiniDoc{
 implementation={createHTMLDocument:()=>new MiniDoc()};
 body:MiniDom;
 documentElement:MiniDom;
 activeElement:MiniDom|null=null;
 defaultView={matchMedia:()=>({matches:false})};
 constructor(){this.documentElement=new MiniDom('html',this);this.body=new MiniDom('body',this);this.body.classList.add('owla-reduce-motion');this.documentElement.append(this.body);this.activeElement=this.body;}
}

function makeViewHarness(Butler:any,ButlerView:any){
 const doc=new MiniDoc();
 const containerEl=doc.body.createDiv('owla-root');
 const feed=containerEl.createDiv('owla-feed');
 const assistant=feed.createDiv('owla-assistant');
 const toolCards=assistant.createDiv('owla-tool-cards');
 const disclosure=assistant.createDiv('owla-sources');
 const log=disclosure.createDiv('owla-tool-content');
 const composer=containerEl.createEl('textarea','owla-composer');
 const app={vault:{adapter:{},getName:()=>'V',getMarkdownFiles:()=>[],getAbstractFileByPath:()=>null,getFileByPath:()=>null},workspace:{getActiveFile:()=>null,getLeavesOfType:()=>[]},metadataCache:{resolvedLinks:{},unresolvedLinks:{}}};
 const butler=new Butler(app,{id:'owla-butler',version:'t'});
 butler.app=app;
 butler.prefs={excludedFolders:'',pluginInterconnectivity:false,keepChatHistory:false};
 butler.organization={blocked:false,review:undefined,progress:undefined,busy:false,loadError:''};
 const view=new ButlerView({app},butler);
 const keepScrollCalls:boolean[]=[];
 Object.assign(view,{
  containerEl,
  contentEl:containerEl,
  feed,
  composer,
  chips:containerEl.createDiv('owla-chips'),
  status:containerEl.createDiv('owla-status'),
  controller:new AbortController(),
  closing:false,
  attachmentEpoch:1,
  followLatest:false,
  offeredToolNames:new Set(['ask_user_questions','propose_edit']),
  snapshots:new Map([['A.md','hello']]),
  history:[],
  images:[],
  pdfs:[],
  selections:[],
  notes:new Set(),
  folders:new Set(),
  pdfCache:{destroyAll(){}},
  pdfSelectionImageCache:new Map(),
  pdfExportDrafts:new Map(),
  pdfExportFindings:new Map(),
  pdfAttachments:new Map(),
  textAttachments:new Map(),
  annotationDrafts:new Map(),
  turnSources:new Set(),
  sourceLinks:new Map(),
  pictureCache:new Map(),
  conversionAbort:new AbortController(),
  replyStops:new Set(),
  freshnessTimers:new Map(),
  pluginDrafts:new Map(),
  enteredCards:new Set(),
  sidebar:null,
  resizeComposer(){},
  renderAttachments(){},
  updateScrollLatest(){},
  syncFeedStarted(){},
  applyOverrideLabel(){},
  dismissNewChatPrompt(){},
  setMessageEdit(){},
  clearWarmup(){},
  resetAssist(){},
  scheduleNoteSuggestions(){},
  renderHome(){},
  keepScroll(_anchor:unknown,follow:boolean,mutate:()=>void){keepScrollCalls.push(follow);mutate();},
 });
 return {doc,view,toolCards,disclosure,log,composer,keepScrollCalls,butler};
}

const sampleArgs={questions:[{id:'q1',header:'Tone',question:'Which tone?',options:[{label:'Brief'},{label:'Detailed'}]}]};

test('ask_user_questions is registered with full schema, prefixed per provider, excluded from Siri on-device',async()=>{
 const {Butler}=await loadMain();
 const app={vault:{adapter:{},getName:()=>'V'},workspace:{}};
 const butler=new Butler(app,{id:'owla-butler',version:'t'});
 butler.app=app;
 const specs:ToolSpec[]=butler.baseToolSpecs();
 const ask=specs.find(spec=>spec.name==='ask_user_questions');
 assert.ok(ask);
 assert.match(ask.description,/decisions the user must make/i);
 assert.match(ask.description,/batch related questions/i);
 assert.match(ask.description,/2-4/);
 assert.match(ask.description,/waits/i);
 assert.match(ask.description,/never repeat a question that was skipped/i);
 const schema=ask.inputSchema as {properties:{questions:{minItems:number;maxItems:number;items:{properties:{options:{minItems:number;maxItems:number}}}}}};
 assert.equal(schema.properties.questions.minItems,1);
 assert.equal(schema.properties.questions.maxItems,6);
 assert.equal(schema.properties.questions.items.properties.options.minItems,2);
 assert.equal(schema.properties.questions.items.properties.options.maxItems,4);

 for(const id of PROVIDER_IDS){
  const text=prefixToolNames('call ask_user_questions now',id);
  assert.ok(text.includes(toolName(id,'ask_user_questions')),id);
 }
 assert.equal(ON_DEVICE_TOOLS.has('ask_user_questions'),false);
 assert.equal(chatTools(specs,'system').some(tool=>tool.function.name==='ask_user_questions'),false);
 assert.equal(chatTools(specs,'pcc').some(tool=>tool.function.name==='ask_user_questions'),true);
});

test('provider timeouts allow long-running ask_user_questions calls',()=>{
 assert.match(hermesPrivateConfig(false,{url:'http://127.0.0.1:1/mcp',token:'t'}),/tool_timeout: 3600/);
 assert.match(OPENCODE_PLUGIN_SOURCE,/timeout:\s*false/);
});

test('propose_edit names missing or non-string fields specifically',async()=>{
 const {Butler,ButlerView}=await loadMain();
 const {view,log}=makeViewHarness(Butler,ButlerView);
 const batches=new Map();
 await assert.rejects(
  view.tool('propose_edit',{path:'A.md',oldText:'hello',newText:'world'},log,batches),
  /propose_edit needs reason as a string\. Provide path, oldText, newText and reason\./
 );
 await assert.rejects(
  view.tool('propose_edit',{path:'A.md',oldText:42,newText:'world'},log,batches),
  /propose_edit needs oldText, reason as strings\. Provide path, oldText, newText and reason\./
 );
});

test('ask_user_questions mounts outside Sources & activity, blocks send with Notice, and handles confirm, skip, stop, new chat and close',async()=>{
 const {Butler,ButlerView}=await loadMain();
 const patched=makeViewHarness(Butler,ButlerView);

 // Confirm flow (and verify abort listener is removed on settle)
 {
  const {view,toolCards,disclosure,log,composer,keepScrollCalls}=patched;
  const signal=view.controller.signal;
  let added=0,removed=0;
  const origAdd=signal.addEventListener.bind(signal);
  const origRemove=signal.removeEventListener.bind(signal);
  signal.addEventListener=((...args:Parameters<typeof signal.addEventListener>)=>{added++;return origAdd(...args);}) as typeof signal.addEventListener;
  signal.removeEventListener=((...args:Parameters<typeof signal.removeEventListener>)=>{removed++;return origRemove(...args);}) as typeof signal.removeEventListener;
  const records:AskRecord[]=[];
  const pending=view.tool('ask_user_questions',sampleArgs,log,new Map(),undefined,'',records);
  assert.equal(added,1);
  assert.equal(toolCards.children.length,1,'card must mount in .owla-tool-cards');
  assert.equal(disclosure.findByClass('owla-question-card').length,0,'card must not mount inside Sources & activity');
  assert.deepEqual(keepScrollCalls,[false]);
  // send() is blocked while a question card is pending and keeps the draft.
  composer.value='keep this draft';
  await view.send();
  assert.equal(composer.value,'keep this draft');

  const card=toolCards.children[0];
  card.findByClass('owla-question-option')[1].click();
  card.findByClass('owla-question-confirm')[0].click();
  const output=JSON.parse(await pending);
  assert.deepEqual(output,{answers:[{id:'q1',question:'Which tone?',selected:['Detailed']}]});
  assert.equal(records.length,1);
  assert.equal(records[0].status,'answered');
  assert.equal(removed,1,'abort listener must be detached on settle');
 }

 // Skip flow
 {
  const {view,toolCards,log}=makeViewHarness(Butler,ButlerView);
  const records:AskRecord[]=[];
  const pending=view.tool('ask_user_questions',sampleArgs,log,new Map(),undefined,'',records);
  toolCards.children[0].findByClass('owla-question-skip')[0].click();
  assert.deepEqual(JSON.parse(await pending),{skipped:true});
  assert.equal(records[0].status,'skipped');
 }

 // Stop flow
 {
  const {view,toolCards,log}=makeViewHarness(Butler,ButlerView);
  const records:AskRecord[]=[];
  const pending=view.tool('ask_user_questions',sampleArgs,log,new Map(),undefined,'',records);
  view.stop(true);
  assert.deepEqual(JSON.parse(await pending),{cancelled:true});
  assert.equal(records[0].status,'unanswered');
  assert.equal(toolCards.children[0].getAttribute('data-state'),'unanswered');
 }

 // New chat flow
 {
  const {view,log}=makeViewHarness(Butler,ButlerView);
  const records:AskRecord[]=[];
  const pending=view.tool('ask_user_questions',sampleArgs,log,new Map(),undefined,'',records);
  assert.equal(view.newChat(),true);
  assert.deepEqual(JSON.parse(await pending),{cancelled:true});
  assert.equal(records[0].status,'unanswered');
 }

 // Close flow
 {
  const {view,log}=makeViewHarness(Butler,ButlerView);
  const records:AskRecord[]=[];
  const pending=view.tool('ask_user_questions',sampleArgs,log,new Map(),undefined,'',records);
  await view.onClose();
  assert.deepEqual(JSON.parse(await pending),{cancelled:true});
  assert.equal(records[0].status,'unanswered');
 }

 // While a reply runs its activity log is detached: the card goes to the area send() passes.
 {
  const {view,toolCards,log,disclosure}=makeViewHarness(Butler,ButlerView);
  disclosure.remove();
  const call=new AbortController();
  const records:AskRecord[]=[];
  const pending=view.tool('ask_user_questions',sampleArgs,log,new Map(),undefined,'',records,toolCards,call.signal);
  assert.equal(toolCards.children.length,1);
  assert.equal(log.findByClass('owla-question-card').length,0);
  // The provider gives up on this one call; the reply itself goes on.
  call.abort();
  assert.deepEqual(JSON.parse(await pending),{cancelled:true});
  assert.equal(records[0].status,'unanswered');
  assert.equal(view.controller.signal.aborted,false);
  assert.equal(view.activeQuestionCard,null);
 }

 // Invalid args throw readable error
 {
  const {view,log}=makeViewHarness(Butler,ButlerView);
  await assert.rejects(view.tool('ask_user_questions',{questions:[]},log,new Map(),undefined,'',[]),/1-6 questions each with 2-4 options/);
 }

 // Verify exact Notice wording in send() and abort listener cleanup.
 const mainSource=readFileSync('src/main.ts','utf8');
 assert.match(mainSource,/if \(this\.activeQuestionCard\) \{\s*new Notice\('Answer or dismiss the questions first\.'\);\s*return;\s*\}/);
 assert.match(mainSource,/signal\?\.removeEventListener\('abort',onAbort\)/);
 assert.match(mainSource,/replayHistory\(this\.history\.slice\(-12\)\.map\(/);
});

test('saved chats persist and whitelist questions while keeping old chats loadable and replay includes USER ANSWERS without mutating display',async()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-ask-chat-'));
 try{
  const store=new ChatStore(root);
  const questions:AskRecord[]=[{status:'answered',questions:[{question:'Style?',header:'Tone',selected:['Brief'],other:'Bullet points'}]}];
  const saved=store.save('Q&A',[
   {role:'user',content:'Help me draft'},
   {role:'assistant',content:'Let me check.',questions},
  ]);
  const loaded=store.list().find(chat=>chat.id===saved.id)!;
  assert.deepEqual(loaded.messages[1].questions,questions);
  // Old chat without questions field still loads cleanly.
  const old=store.save('Legacy',[{role:'user',content:'Hi'},{role:'assistant',content:'Hello'}]);
  const oldFile=join(root,'saved-chats',old.id+'.json');
  const rawOld=JSON.parse(readFileSync(oldFile,'utf8'));
  delete rawOld.messages[1].questions;
  writeFileSync(oldFile,JSON.stringify(rawOld));
  assert.equal(store.list().find(chat=>chat.id===old.id)?.messages[1].questions,undefined);

  // Unknown fields on persisted questions are stripped.
  const file=join(root,'saved-chats',saved.id+'.json');
  const raw=JSON.parse(readFileSync(file,'utf8'));
  raw.messages[1].questions[0].extra='drop';
  raw.messages[1].questions[0].questions[0].bad='drop';
  writeFileSync(file,JSON.stringify(raw));
  const cleaned=store.list().find(chat=>chat.id===saved.id)!.messages[1].questions!;
  assert.deepEqual(cleaned,questions);

  // Replay text carries USER ANSWERS without altering message content.
  const assistant=cleaned;
  const originalContent=loaded.messages[1].content;
  const replayed=loaded.messages.map(m=>m.role==='assistant'&&m.questions?.length?{...m,content:m.content+'\n\n'+formatAskReplay(m.questions)}:m);
  assert.equal(loaded.messages[1].content,originalContent);
  assert.match(replayed[1].content,/USER ANSWERS:/);
  assert.match(replayed[1].content,/Tone: Style\? -> Brief · Other: Bullet points/);
  assert.equal(assistant[0].status,'answered');

  // Reopening a saved chat renders the read-only summary including unanswered state.
  const {Butler,ButlerView}=await loadMain();
  const {view}=makeViewHarness(Butler,ButlerView);
  view.controller=null;
  view.feed=view.contentEl.createDiv('owla-feed');
  view.scrollLatestBtn=view.contentEl.createEl('button','owla-scroll-latest');
  view.register=()=>{};
  view.refreshMessageActions=()=>{};
  view.replyMessageActions=()=>{};
  view.replyHeading=()=>{};
  view.userMessage=()=>{};
  const g=globalThis as Record<string,unknown>;
  const prevMO=g.MutationObserver;
  const prevWin=g.window;
  g.MutationObserver=class{observe(){}disconnect(){}};
  g.window={requestAnimationFrame:(cb:()=>void)=>{cb();return 1;},cancelAnimationFrame(){},setTimeout,clearTimeout};
  try{
   await view.openChat({
    id:saved.id,
    title:'Reopen',
    created:saved.created,
    updated:saved.updated,
    lastMessageAt:saved.lastMessageAt,
    messages:[
     {role:'user',content:'Hi'},
     {role:'assistant',content:'Done.',questions:[{status:'unanswered',questions:[{question:'Which one?',selected:[]}]}]},
    ],
   });
  }finally{
   g.MutationObserver=prevMO;
   g.window=prevWin;
  }
  const summaries=view.feed.findByClass('owla-question-card');
  assert.equal(summaries.length,1);
  assert.equal(summaries[0].getAttribute('data-state'),'unanswered');
  assert.match(summaries[0].textContent,/Not answered/);
 }finally{
  rmSync(root,{recursive:true,force:true});
 }
});

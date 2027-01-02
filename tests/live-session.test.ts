// A follow-up continues the provider session of the reply it follows, and
// nothing else can: not Retry, an edit, Stop, another model or another chat.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {ClaudeBridge} from '../src/claude';
import {serversRunning} from '../src/cli';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import {LIVE_SESSION_CHARS,LIVE_SESSION_LIMIT,LiveSessions} from '../src/live-session';
import type {ProviderRunOptions} from '../src/provider';
import {ReplyTokenLog} from '../src/reply-tokens';
import {loadMain} from './helpers/load-main';

/* eslint-disable @typescript-eslint/no-explicit-any */
const model=(id:string)=>({id,model:id,displayName:id,isDefault:id==='m',defaultReasoningEffort:'medium',supportedReasoningEfforts:['low','medium'].map(reasoningEffort=>({reasoningEffort,description:''}))});
const turn=(text:string,token?:string,extra:Partial<ProviderRunOptions>={}):ProviderRunOptions=>({
 executable:'',cwd:tmpdir(),model:'m',effort:'medium',instructions:'RULES',text:'HISTORY '+text,images:[],tools:[],web:false,
 signal:new AbortController().signal,onText:()=>{},onActivity:()=>{},tool:async()=>'',
 chat:{token,instructions:'RULES',text,images:[]},...extra,
});

test('a token opens its session once, and only with the same settings',()=>{
 const gone:string[]=[],live=new LiveSessions<string>(value=>gone.push(value));
 const token=live.keep('a','key',10);
 assert.equal(live.take(undefined,'key',0),null);
 assert.equal(live.take('guess','key',0),null);
 assert.deepEqual(live.take(token,'key',5),{value:'a',chars:10});
 assert.equal(live.take(token,'key',5),null,'used up');
 assert.deepEqual(gone,[]);
 assert.equal(live.take(live.keep('b','key',10),'other model',0),null);
 assert.deepEqual(gone,['b'],'a session that does not fit is ended');
 assert.equal(live.keep('c','key',LIVE_SESSION_CHARS),undefined);
 assert.equal(live.take(live.keep('d','key',LIVE_SESSION_CHARS-5),'key',5),null);
 assert.deepEqual(gone,['b','c','d'],'a session never outgrows its limit');
 for(let i=0;i<=LIVE_SESSION_LIMIT;i++)live.keep('e'+i,'key',0);
 assert.equal(live.size,LIVE_SESSION_LIMIT);
 assert.equal(gone.at(-1),'e0','the oldest makes room');
 live.clear();
 assert.equal(live.size,0);
});

test('an unused session ends by itself',async()=>{
 const gone:string[]=[],live=new LiveSessions<string>(value=>gone.push(value),10);
 const token=live.keep('a','key',0);
 await delay(40);
 assert.deepEqual(gone,['a']);
 assert.equal(live.take(token,'key',0),null);
});

test('Claude: the next turn continues the same process; everything else starts a fresh one',{skip:process.platform==='win32'},async()=>{
 const folder=mkdtempSync(join(tmpdir(),'owla-live-')),file=join(folder,'claude');
 writeFileSync(file,'#!/bin/sh\nexec "'+process.execPath+'" "'+resolve('tests/fixtures/fake-claude-session.mjs')+'"\n',{mode:0o700});
 const bridge=new ClaudeBridge() as any;
 bridge.connect=async()=>{};bridge.executable=file;
 const run=async(options:ProviderRunOptions)=>{const result=await bridge.run(options);return {...JSON.parse(result.text) as {pid:number;seen:string[]},session:result.session as string|undefined};};
 try{
  const first=await run(turn('one'));
  assert.deepEqual(first.seen,['HISTORY one']);
  assert.ok(bridge.running,'the process waits for the follow-up');
  assert.equal(serversRunning(),false,'a waiting process does not hold up quitting');
  const second=await run(turn('two',first.session));
  assert.equal(second.pid,first.pid);
  assert.deepEqual(second.seen,['HISTORY one','two'],'no replay on a kept session');
  const retried=await run(turn('two',first.session));
  assert.notEqual(retried.pid,first.pid,'an older token is spent');
  assert.deepEqual(retried.seen,['HISTORY two']);
  const otherChat=await run(turn('hello'));
  assert.deepEqual(otherChat.seen,['HISTORY hello'],'another chat sees nothing of this one');
  for(const change of [{model:'n'},{effort:'low'},{web:true},{tools:[{type:'function',name:'read_note',description:'',inputSchema:{}}]},{chat:{token:'',instructions:'NEW RULES',text:'x',images:[]}}] as Partial<ProviderRunOptions>[]){
   const {session}=await run(turn('start'));
   const next=await run(turn('x',session,change.chat?{chat:{...change.chat,token:session}}:change));
   assert.deepEqual(next.seen,['HISTORY x'],JSON.stringify(change));
  }
  const plain=await run(turn('assist',undefined,{chat:undefined}));
  assert.equal(plain.session,undefined,'a turn outside a chat is never kept');

  const stopped=await run(turn('before stop')),controller=new AbortController();
  const hanging=run(turn('HANG',stopped.session,{signal:controller.signal}));
  hanging.catch(()=>{});
  await delay(50);controller.abort();
  await assert.rejects(hanging,/Stopped/);
  assert.deepEqual((await run(turn('after stop',stopped.session))).seen,['HISTORY after stop']);

  const dying=await run(turn('DIE'));
  await delay(150);
  assert.deepEqual((await run(turn('later',dying.session))).seen,['HISTORY later'],'a process that ended is replaced');

  const fragile=await run(turn('start'));
  const recovered=await run(turn('CRASH',fragile.session));
  assert.deepEqual(recovered.seen,['HISTORY CRASH'],'a session that fails before any output is replayed');
  assert.notEqual(recovered.pid,fragile.pid);

  await run(turn('last'));
  bridge.disconnect();
  assert.equal(bridge.running,false);
  assert.equal(bridge.live.size,0);
 }finally{bridge.disconnect();rmSync(folder,{recursive:true,force:true});}
});

function codex(){
 const bridge=new CodexBridge() as any,asked:{method:string;params:any}[]=[];
 let threads=0,hang=false,refuse=false;
 Object.assign(bridge,{connect:async()=>{},models:[model('m'),model('n')],isolateTurn:async()=>{},readUsage:async()=>null,scheduleRest:()=>{},
  child:{stdin:{end:()=>{},write:()=>true},kill:()=>{},exitCode:0,signalCode:null},
  request:async(method:string,params:any)=>{
   asked.push({method,params});
   if(method==='account/read')return {account:{type:'chatgpt',planType:'plus'}};
   if(method==='thread/start')return {thread:{id:'t'+(++threads)}};
   if(method==='turn/start'){
    if(refuse){refuse=false;throw Error('thread not found');}
    if(!hang)setImmediate(()=>{bridge.receive({method:'item/agentMessage/delta',params:{threadId:params.threadId,delta:'ok'}});bridge.receive({method:'turn/completed',params:{threadId:params.threadId,turn:{status:'completed'}}});});
    return {turn:{id:'u'}};
   }
   return {};
  }});
 const turns=()=>asked.filter(item=>item.method==='turn/start').map(item=>[item.params.threadId,item.params.input[0].text]);
 return {bridge,turns,set:(state:{hang?:boolean;refuse?:boolean})=>{hang=state.hang??hang;refuse=state.refuse??refuse;}};
}

test('Codex: a follow-up stays on its thread, and a model change, Stop or refusal starts a new one',async()=>{
 const {bridge,turns,set}=codex();
 const first=await bridge.run(turn('one'));
 const second=await bridge.run(turn('two',first.session,{effort:'low'}));
 await bridge.run(turn('assist',undefined,{chat:undefined}));
 const third=await bridge.run(turn('three',second.session));
 assert.deepEqual(turns(),[['t1','HISTORY one'],['t1','two'],['t2','HISTORY assist'],['t1','three']],'Smart Assist runs between turns do not end the chat’s thread');
 const switched=await bridge.run(turn('four',third.session,{model:'n'}));
 assert.deepEqual(turns().at(-1),['t3','HISTORY four']);
 set({refuse:true});
 const recovered=await bridge.run(turn('five',switched.session,{model:'n'}));
 assert.deepEqual(turns().slice(-2),[['t3','five'],['t4','HISTORY five']]);
 set({hang:true});
 const controller=new AbortController(),hanging=bridge.run(turn('six',recovered.session,{model:'n',signal:controller.signal}));
 hanging.catch(()=>{});
 await delay(20);controller.abort();
 await assert.rejects(hanging,/Stopped/);
 set({hang:false});
 await bridge.run(turn('seven',recovered.session,{model:'n'}));
 assert.deepEqual(turns().at(-1),['t5','HISTORY seven']);
 bridge.disconnect();
 assert.equal(bridge.live.size,0,'threads end with the process');
});

test('Gemini: a follow-up returns to its own session after another run used a new one',async()=>{
 const bridge=new GeminiBridge() as any,prompts:[string,string][]=[];
 let sessions=0;
 Object.assign(bridge,{connect:async()=>{},models:[model('m')],session:{variants:{},modelOption:'model',modeId:'default'},sessionUsed:true,sessionId:'old',scheduleRest:()=>{},readUsage:async()=>null,rememberConversation:()=>{},
  child:{stdin:{end:()=>{},write:()=>true},kill:()=>{},exitCode:0,signalCode:null},
  sendRpc:async(method:string,params:any)=>{
   if(method==='session/new')return {sessionId:'s'+(++sessions),models:{availableModels:[{modelId:'m',name:'m'}]},modes:{currentModeId:'default'}};
   if(method==='session/prompt'){prompts.push([params.sessionId,params.prompt[0].text]);bridge.updateCallback({sessionUpdate:'agent_message_chunk',content:{text:'ok'}});return {stopReason:'end_turn'};}
   return {};
  }});
 const first=await bridge.run(turn('one',undefined,{model:bridge.models[0].id}));
 await bridge.run(turn('assist',undefined,{chat:undefined}));
 await bridge.run(turn('two',first.session));
 assert.equal(prompts[0][0],'s1');assert.match(prompts[0][1],/RULES[\s\S]*HISTORY one/);
 assert.equal(prompts[1][0],'s2');
 assert.deepEqual(prompts[2],['s1','two']);
 bridge.disconnect();
});

const noop=()=>{};
/** A chat view with a provider that keeps every session. */
async function chat(){
 const {ButlerView}=await loadMain();
 const requests:ProviderRunOptions[]=[],texts=new Map<string,string>(),hidden=new Set<string>();
 let outcome:Error|null=null,reads:string[]=[];
 const models=[model('m')];
 const bridge={models,selectableModels:models,usage:null,plan:'',hold:()=>async()=>{},resolveModel:()=>models[0],
  run:async(options:ProviderRunOptions)=>{
   requests.push(options);
   for(const path of reads)view.snapshots.set(path,texts.get(path));
   reads=[];
   if(outcome){const error=outcome;outcome=null;throw error;}
   return {text:'Reply '+requests.length+'.',sources:[],session:'session-'+requests.length};
  }};
 const butler={
  devJournal:{startTurn:()=>null,event:noop,newChat:noop},
  prefs:{automaticProvider:false,provider:'codex',routingMode:'balance'},automaticModels:false,
  activeProvider:'codex',modelPrefs:{model:'m',reasoning:'low'},bridge,bridgeFor:()=>bridge,
  slashCommands:{all:()=>[]},isProviderConnected:()=>true,capture:noop,providerName:String,connect:async()=>{},
  buildToolSpecs:()=>({specs:[],pluginTurn:{specs:[],changes:[],enabled:()=>false,handles:()=>false}}),inlineTitle:noop,visualFeatures:()=>({}),
  routingHistory:{},sessionAvailability:{available:()=>true,rejectsEffort:()=>false},
  recordExhaustion:()=>({exhausted:false}),exhaustionOf:()=>({exhausted:false}),exhaustedProviders:()=>[],
  providerExecutable:noop,providerSessionDirectory:noop,recordModelRefusal:noop,isRegionRestricted:()=>false,
  applyFallback:noop,pendingEdits:[],stagedImages:new Map(),
  allowedNote:(path:string)=>!hidden.has(path),allowedEditable:(path:string)=>!hidden.has(path),
  currentText:async(path:string)=>{const text=texts.get(path);if(text===undefined)throw Error('missing');return text;},
 };
 const view=new ButlerView({app:{workspace:{getActiveFile:noop}}},butler);
 const element:any={
  children:[],createDiv:()=>element,createEl:()=>element,createSpan:()=>element,addClass:noop,removeClass:noop,remove:noop,empty:noop,addEventListener:noop,
  setText:noop,getText:()=>'',appendText:noop,append:noop,querySelector:()=>null,focus:noop,value:'',
 };
 Object.assign(view,{feed:element,composer:element,automaticLabel:element,status:element,userMessage:()=>element,replyHeading:()=>element,
  visualContext:()=>({context:'',attached:[]}),keepScroll:(_:unknown,__:unknown,fn:()=>void)=>fn(),followLatest:false,
  canRestoreDraft:()=>false,renderReply:async()=>{}});
 for(const name of ['setMessageEdit','clearNoteSuggestions','closeSlash','closeMention','resizeComposer','renderAttachments','clearWarmup','setSendBusy','refreshMessageActions','scrollToLatest','refreshModel','renderConnection','replyMessageActions','assistReply','autoSaveCurrentChat','updateScrollLatest','applyOverrideLabel','scheduleNoteSuggestions','renderHome','syncFeedStarted'])view[name]=noop;
 return {view,requests,texts,hidden,read:(...paths:string[])=>{reads=paths;},fail:(error:Error)=>{outcome=error;}};
}

test('the chat continues a session only from the reply it belongs to',async()=>{
 const {view,requests,fail}=await chat();
 await view.send('one');
 assert.equal(requests[0].chat?.token,undefined);
 await view.send('two');
 assert.equal(requests[1].chat?.token,'session-1');
 assert.match(requests[1].text,/PREVIOUS CHAT[\s\S]*one[\s\S]*REQUEST: two/,'the replay is always there to fall back on');
 assert.ok(!requests[1].chat!.text.includes('PREVIOUS CHAT'));
 // Retry or edit of the second message: the chat ends at the first reply again, whose session has moved on.
 const removed=view.history[2];
 view.removeMessagesFrom=()=>2;view.pendingEdit=undefined;
 await view.send('two, edited',{turn:removed,row:{querySelector:()=>null}});
 assert.equal(requests[2].chat?.token,undefined);
 await view.send('three');
 assert.equal(requests[3].chat?.token,'session-3');
 fail(Error('Provider failed.'));
 await view.send('four');
 assert.equal(requests[4].chat?.token,'session-4');
 view.history=[...view.history.slice(0,-1),{role:'assistant',content:'from another chat'}];
 await view.send('five');
 assert.equal(requests.at(-1)?.chat?.token,undefined,'a chat with another last reply cannot use it');
});

test('tokens are recorded per reply as numbers only, and only when the provider reports them',async()=>{
 const {view,requests}=await chat();
 view.butler.replyTokens=new ReplyTokenLog();
 const run=view.butler.bridge.run,tokens={input:100,cached:60,cacheWrite:0,output:5,thinking:2};
 view.butler.bridge.run=async(options:ProviderRunOptions)=>({...await run(options),...(requests.length===2?{}:{tokens,continued:requests.length>1})});
 await view.send('my secret');await view.send('two');await view.send('three');
 const entries=view.butler.replyTokens.list();
 assert.deepEqual(entries.map((entry:any)=>({...entry,at:0})),[false,true].map(continued=>({...tokens,at:0,provider:'codex',model:'m',effort:'low',continued,tools:0})));
 assert.ok(!JSON.stringify(entries).includes('secret'));
});

test('a request-specific reference does not end the session',async()=>{
 const {view,requests}=await chat();
 await view.send('hello');
 await view.send('add a mermaid flowchart');
 assert.equal(requests[0].chat?.instructions,requests[1].chat?.instructions);
 assert.notEqual(requests[0].instructions,requests[1].instructions,'a fresh session still gets it as an instruction');
 assert.match(requests[1].chat!.text,/OWLA REFERENCE FOR THIS REQUEST/);
});

test('the model hears which notes changed since it read them, until it reads them again',async()=>{
 const {view,requests,texts,hidden,read}=await chat();
 texts.set('A.md','budget 1');texts.set('B.md','same');
 read('A.md','B.md');
 await view.send('read both');
 await view.send('nothing changed');
 assert.ok(!requests[1].text.includes('CHANGED SINCE'));
 texts.set('A.md','budget 2');
 await view.send('budget?');
 for(const text of [requests[2].text,requests[2].chat!.text])assert.match(text,/CHANGED SINCE YOU LAST READ THEM[^\n]*\["A\.md"\]/);
 read('A.md');
 await view.send('still?');
 assert.ok(requests[3].text.includes('CHANGED SINCE'));
 await view.send('and now?');
 assert.ok(!requests[4].text.includes('CHANGED SINCE'));
 assert.equal(requests[4].chat?.token,'session-4');
 hidden.add('B.md');
 await view.send('after excluding B');
 assert.equal(requests[5].chat?.token,undefined,'a session that read a note now excluded is not continued');
 assert.ok(!requests[5].text.includes('B.md'));
 await view.send('next');
 assert.equal(requests[6].chat?.token,'session-6','only the session that had read it is dropped');
 view.leftOutFiles.add('A.md');texts.set('A.md','budget 3');
 await view.send('after leaving A out of the chat');
 assert.equal(requests[7].chat?.token,undefined);
 assert.ok(!requests[7].text.includes('A.md'));
});

test('a note renamed after it was read still counts as read when it leaves the chat',async()=>{
 for(const how of ['left out','excluded','folder left out'] as const){
  const {view,requests,texts,hidden,read}=await chat();
  const folder=how==='folder left out',from=folder?'Old/A.md':'A.md',to=how==='excluded'?'Private/A.md':folder?'New/A.md':'B.md';
  texts.set(from,'secret');read(from);
  await view.send('read it');
  texts.delete(from);texts.set(to,'secret');
  view.followRename(folder?'New':to,folder?'Old':from);
  await view.send('after the rename');
  assert.equal(requests[1].chat?.token,'session-1','a rename alone keeps the session');
  assert.match(requests[1].text,new RegExp('CHANGED SINCE[^\\n]*'+to.replace('/','\\/')),'the new name is given');
  if(how==='excluded')hidden.add(to);else view.leftOutFiles.add(to);
  await view.send('after it left');
  assert.equal(requests[2].chat?.token,undefined,how);
  assert.ok(!requests[2].text.includes(to));
 }
});

test('a file renamed while the reply that reads it runs still counts as read',async()=>{
 for(const [from,to] of [['A.md','Private/A.md'],['x.pdf','Private/x.pdf']]){
  const {view,requests,texts,hidden,read}=await chat();
  const run=view.butler.bridge.run,pdf=from.endsWith('.pdf');
  view.butler.allowedNote=view.butler.allowedEditable=(path:string)=>path.endsWith('.md')&&!hidden.has(path);
  view.butler.allowedVaultFile=(path:string)=>!hidden.has(path);
  if(!pdf){texts.set(from,'secret');read(from);}
  view.butler.bridge.run=async(options:ProviderRunOptions)=>{
   if(requests.length)return run(options);
   if(pdf)view.addVaultSource('PDF: '+from,from);
   const result=await run(options);
   if(!pdf){texts.delete(from);texts.set(to,'secret');}
   view.followRename(to,from);
   return result;
  };
  await view.send('read it');
  await view.send('after the rename');
  assert.equal(requests[1].chat?.token,'session-1');
  if(!pdf)assert.match(requests[1].text,/CHANGED SINCE[^\n]*\["Private\/A\.md"\]/);
  hidden.add(to);
  await view.send('after excluding it');
  assert.equal(requests[2].chat?.token,undefined,from+' is still in the session');
 }
});

test('a session that read a PDF now excluded is not continued',async()=>{
 const {view,requests,hidden}=await chat();
 const run=view.butler.bridge.run;
 view.butler.allowedNote=(path:string)=>path.endsWith('.md')&&!hidden.has(path);
 view.butler.allowedEditable=view.butler.allowedNote;
 view.butler.allowedVaultFile=(path:string)=>!hidden.has(path);
 view.butler.bridge.run=async(options:ProviderRunOptions)=>{if(!requests.length)view.addVaultSource('PDF: Private/x.pdf#page=1','Private/x.pdf','#page=1');return run(options);};
 await view.send('read the PDF');
 await view.send('more');
 assert.equal(requests[1].chat?.token,'session-1');
 assert.ok(!requests[1].text.includes('CHANGED SINCE'));
 hidden.add('Private/x.pdf');
 await view.send('after excluding it');
 assert.equal(requests[2].chat?.token,undefined);
});

test('a message queued during a reply continues that reply’s session',async()=>{
 const {view,requests}=await chat();
 const run=view.butler.bridge.run;
 view.renderQueued=noop;
 view.butler.bridge.run=async(options:ProviderRunOptions)=>{
  if(!requests.length)view.queuedMessage={held:false,open:[],draft:{text:'queued',images:[],pdfs:[],selections:[],notes:[],folders:[]}};
  return run(options);
 };
 await view.send('one');
 view.sendQueued();
 for(let i=0;i<200&&view.history.length<4;i++)await delay(10);
 assert.equal(requests.length,2);
 assert.match(requests[1].text,/REQUEST: queued/);
 assert.equal(requests[1].chat?.token,'session-1');
});

test('an edit staged before its note is renamed follows the note, and the old name keeps working for the model',async()=>{
 const {view,hidden}=await chat();
 const files=new Set(['New/A.md','B.md']);
 view.app={vault:{getAbstractFileByPath:(path:string)=>files.has(path)?{path}:null}};
 view.butler.allowedEditable=(path:string)=>!hidden.has(path);
 const events:string[]=[];
 view.previews={drop:(path:string)=>events.push('drop '+path),publish:(batch:any)=>events.push('publish '+batch.edit.path)};
 const batch=(path:string,extra={})=>[path,{edit:{path,before:'a',after:'b',reason:'r',...extra},reasons:['r']}];
 view.controller=new AbortController();
 view.snapshots.set('Old/A.md','a');
 const staged=view.stagedEdits=new Map([batch('Old/A.md'),batch('Old/New.md',{create:true}),batch('B.md')] as any);
 view.followRename('New','Old');
 assert.deepEqual([...staged.keys()].sort(),['B.md','New/A.md','Old/New.md'],'a note that does not exist yet keeps its path');
 assert.equal((staged.get('New/A.md') as any).edit.path,'New/A.md');
 assert.deepEqual(events,['drop Old/A.md','publish New/A.md']);
 assert.equal(view.snapshots.get('New/A.md'),'a');
 assert.equal(view.followToolPath('propose_edit',{path:'Old/A.md'}).path,'New/A.md');
 assert.equal(view.followToolPath('read_note',{path:'Old/A.md#Part'}).path,'New/A.md#Part');
 assert.equal(view.followToolPath('propose_note',{path:'Old/A.md'}).path,'Old/A.md','a new note may take the old name');
 assert.equal(view.followToolPath('read_note',{path:'B.md'}).path,'B.md');
 files.add('Old/A.md');
 assert.equal(view.followToolPath('read_note',{path:'Old/A.md'}).path,'Old/A.md','another note now has the old name');
 hidden.add('Private/B.md');view.followRename('Private/B.md','B.md');
 assert.ok(staged.has('B.md')&&!staged.has('Private/B.md'),'an edit never follows its note into an excluded folder');
 view.controller=undefined;
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clearRoutingCache,clearRoutingDecisions,getRoutingDecisions,routingCacheSizeForTests,type ProviderOffer} from '../src/auto-route';
import {RouteCooldowns} from '../src/route-cooldowns';
import type {ProviderId,ProviderModel,ProviderRunOptions} from '../src/provider';
import {isUpkeepRequest,pickUpkeepRoute,upkeepPreset} from '../src/upkeep-route';
import {BUILTIN_SLASH_COMMANDS} from '../src/slash-commands';
import type {UpkeepResults} from '../src/upkeep';
import {loadMain} from './helpers/load-main';

const model=(id:string,extra:Partial<ProviderModel>={}):ProviderModel=>({
 id,model:id,displayName:id,isDefault:false,defaultReasoningEffort:'medium',
 supportedReasoningEfforts:['low','medium','high'].map(reasoningEffort=>({reasoningEffort,description:''})),...extra,
});
const offer=(provider:ProviderId,...ids:string[]):ProviderOffer=>({provider,models:ids.map(id=>model(id)),plan:'',usage:null});
const codex=offer('codex','gpt-6-luna','gpt-6-sol','gpt-6-astra','gpt-6.1-sol','gpt-6-terra');
const claude=offer('claude','haiku','opus','sonnet');
const scarce={rateLimitsByLimitId:{main:{limitId:'main',primary:{usedPercent:98,windowDurationMins:300,resetsAt:Date.now()/1000+3600}}}};

test('only a standalone slash command starts upkeep',()=>{
 for(const text of ['/upkeep','please /upkeep now','\n/upkeep\t'])assert.ok(isUpkeepRequest(text));
 for(const text of ['upkeep','x/upkeep','/upkeep!','/upkeeps'])assert.ok(!isUpkeepRequest(text));
});

test('one current preset per provider, with profile fallback and input checks',()=>{
 for(const [item,key] of [
  [codex,'gpt-6.1-sol'],[claude,'sonnet'],
  [offer('opencode','opencode/big-pickle','anthropic/claude-sonnet-5'),'anthropic/claude-sonnet-5'],
  [offer('hermes','nous:moonshot/kimi-k2','nous:openai/gpt-6-sol'),'nous:openai/gpt-6-sol'],
  [offer('opencode','moonshot/kimi-k2','x/mini'),'moonshot/kimi-k2'],
  [offer('gemini','gemini-neon','gemini-carbon','orchestrator'),'gemini-carbon'],
  [offer('codex','future-pro','gpt-6-luna'),'future-pro'],
  [offer('codex','gpt-6-astra','gpt-6-terra'),'gpt-6-terra'],
 ] as const){
  const preset=upkeepPreset(item.provider,item.models);
  assert.equal(preset?.key,key);
  assert.equal(preset?.effort,'medium');
 }
 assert.equal(upkeepPreset('gemini',offer('gemini','claude-opus-5-5','gemini-4-carbon').models)?.key,'gemini-4-carbon');
 assert.equal(upkeepPreset('siri',codex.models),null);
 // A provider with nothing proven still answers /upkeep, but never ahead of one that has a preset.
 assert.equal(upkeepPreset('hermes',[model('free/mini')])?.key,'free/mini');
 assert.equal(pickUpkeepRoute([offer('opencode','free/mini'),codex],'opencode')?.provider,'codex');
 const models=[model('gpt-6-sol',{context:8000}),model('terra',{inputModalities:['text']}),model('astra',{supportedReasoningEfforts:[{reasoningEffort:'high',description:''}]})];
 const fit=upkeepPreset('codex',models,{estimatedTokens:7500,needsImage:true});
 assert.equal(fit?.key,'astra');assert.equal(fit?.effort,'high');
 assert.equal(upkeepPreset('codex',models,{estimatedTokens:500000}),null);
});

test('a text-only alternative cannot prevent local image retry or keep a sticky route',()=>{
 const context={needsImage:true,attachments:[],activeNote:false,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false};
 const textOnly={...codex,models:[model('gpt-6-sol',{inputModalities:['text']})]};
 const offers=[textOnly,claude];
 const sticky={provider:codex.provider,model:'gpt-6-sol',effort:'medium',reason:'vault upkeep preset'};
 assert.equal(pickUpkeepRoute(offers,'codex',context,undefined,undefined,[],sticky)?.model,'sonnet');
 const failed=[{provider:claude.provider,model:'sonnet'}];
 assert.equal(pickUpkeepRoute(offers,'codex',context,undefined,undefined,failed)?.model,'opus');
});

test('usage and exclusions select among presets and a lone provider retries by capability',()=>{
 const offers=[codex,claude,offer('siri','sol')];
 assert.equal(pickUpkeepRoute(offers,'codex')?.model,'sonnet');
 assert.equal(pickUpkeepRoute([codex,{...claude,usage:scarce}],'claude')?.model,'gpt-6.1-sol');
 const failed=[{provider:claude.provider,model:'sonnet'}];
 assert.equal(pickUpkeepRoute(offers,'claude',undefined,undefined,undefined,failed)?.model,'gpt-6.1-sol');
 assert.equal(pickUpkeepRoute([claude],'claude',undefined,undefined,undefined,failed)?.model,'opus');
 assert.equal(pickUpkeepRoute([offer('codex','terra')],'codex')?.model,'terra');
 assert.equal(pickUpkeepRoute([offer('siri','sol')],'codex'),null);
});

const noop=()=>{};
async function chat(across=true){
 const {ButlerView}=await loadMain();
 const requests:ProviderRunOptions[]=[];
 let scans=0;
 let stored:UpkeepResults|null=null;
 const activity:string[]=[],runs:string[]=[],outcomes:(Error|string)[]=[];
 const offers:ProviderOffer[]=[codex];
 const rejected=new Set<string>();
 const bridgeFor=(id:ProviderId)=>{
  const models=(id==='claude'?claude:codex).models;
  return {models,selectableModels:models,usage:null,plan:'',hold:()=>async()=>{},resolveModel:(key:string)=>models.find(m=>m.id===key),
   run:async(options:ProviderRunOptions)=>{
    requests.push(options);
    const {model,effort,instructions}=options;
    runs.push(model+' '+effort);
    assert.match(instructions,/existing key terms/);
    const result=outcomes.shift();
    if(result instanceof Error)throw result;
    return {text:result??'Completed the requested review. '.repeat(6),sources:[]};
   }};
 };
 const butler={
  // The developer build also records turns and rotates its journal on new chat.
  devJournal:{startTurn:()=>null,event:noop,newChat:noop},
  upkeep:{run:async():Promise<UpkeepResults|null>=>stored={at:Date.now(),broken:[],brokenTotal:0,orphans:['Scan'+(++scans)+'.md'],orphanTotal:1,moves:[],scans:{}}},
  validUpkeepResults:()=>stored,
  prefs:{vaultUpkeep:true,automaticProvider:across,provider:'codex',routingMode:'balance',routingThorough:true},automaticModels:true,
  activeProvider:'codex',modelPrefs:{model:'gpt-6-luna',reasoning:'low'},bridge:bridgeFor('codex'),bridgeFor,
  slashCommands:{all:()=>BUILTIN_SLASH_COMMANDS},isProviderConnected:()=>true,capture:noop,openNoteView:()=>null,providerName:String,connect:async()=>{},
  buildToolSpecs:()=>({specs:[],pluginTurn:{specs:[],changes:[],enabled:()=>false,handles:()=>false}}),inlineTitle:noop,visualFeatures:()=>({}),
  automaticOffers:async()=>({offers,failed:[]}),routeCooldowns:new RouteCooldowns(),routingHistory:{},
  sessionAvailability:{available:(_:string,key:string)=>!rejected.has(key),rejectsEffort:()=>false},
  recordExhaustion:()=>({exhausted:false}),exhaustionOf:()=>({exhausted:false}),exhaustedProviders:()=>[],
  providerExecutable:noop,providerSessionDirectory:noop,recordModelRefusal:noop,isRegionRestricted:()=>false,
  applyFallback:noop,pendingEdits:[],stagedImages:new Map(),
 };
 const view=new ButlerView({app:{workspace:{getActiveFile:noop,getMostRecentLeaf:noop}}},butler);
 const element={
  children:[],createDiv:(o?:{text?:string})=>{if(o?.text)activity.push(o.text);return element;},
  createEl:()=>element,createSpan:()=>element,addClass:noop,removeClass:noop,remove:noop,empty:noop,addEventListener:noop,
  setText:noop,getText:()=>'',appendText:noop,append:noop,querySelector:()=>null,focus:noop,value:'',
 };
 Object.assign(view,{feed:element,composer:element,automaticLabel:element,status:element,userMessage:()=>element,replyHeading:()=>element,
  visualContext:()=>({context:'',attached:[]}),keepScroll:(_:unknown,__:unknown,fn:()=>void)=>fn(),followLatest:false,
  canRestoreDraft:()=>false,renderReply:async()=>{}});
 for(const name of ['setMessageEdit','clearNoteSuggestions','closeSlash','closeMention','resizeComposer','renderAttachments','clearWarmup','setSendBusy','refreshMessageActions','scrollToLatest','refreshModel','renderConnection','replyMessageActions','assistReply','autoSaveCurrentChat','updateScrollLatest','applyOverrideLabel','scheduleNoteSuggestions','renderHome','syncFeedStarted'])view[name]=noop;
 const send=async(text:string)=>{
  const before=view.history.length;
  await view.send(text);
  assert.equal(view.history.length,before+2,activity.join(' | '));
 };
 return {view,send,butler,runs,offers,outcomes,rejected,activity,requests};
}

test('upkeep skips classification and scoring on follow-ups, resets on new and saved chats',async()=>{
 const {view,send,runs,offers,activity,rejected}=await chat();
 clearRoutingCache();clearRoutingDecisions();
 await send('/upkeep');
 offers.push(claude);
 await send('What is 2+2?');
 assert.deepEqual(runs,['gpt-6.1-sol medium','gpt-6.1-sol medium']);
 assert.equal(routingCacheSizeForTests(),0);
 assert.deepEqual(getRoutingDecisions().map(d=>d.kind),['organisation']);
 assert.equal(activity.filter(line=>line.endsWith('vault upkeep preset')).length,2);
 rejected.add('gpt-6.1-sol');
 await send('continue');
 assert.equal(runs.at(-1),'sonnet medium');
 assert.ok(view.newChat());assert.equal(view.upkeepRoute,undefined);
 await send('/upkeep');
 await view.openChat({id:'other',messages:[]});
 assert.equal(view.upkeepRoute,undefined);
});

test('a short factual follow-up stays on the same upkeep model',async()=>{
 const {send,offers,outcomes,runs}=await chat();
 await send('/upkeep');
 offers.push(claude);
 outcomes.push('Chloroplast');
 await send('What spelling did I choose? Just answer the spelling.');
 assert.deepEqual(runs,['gpt-6.1-sol medium','gpt-6.1-sol medium']);
});

test('failures and thin answers switch to another preset for the rest of the chat',async()=>{
 for(const outcome of [Error('refused'),'unsure']){
  const {send,offers,outcomes,runs}=await chat();
  offers.push(claude);outcomes.push(outcome);
  await send('/upkeep');await send('continue');
  assert.deepEqual(runs,['sonnet medium','gpt-6.1-sol medium','gpt-6.1-sol medium']);
 }
});

test('a thin reply is kept when the stronger model fails',async()=>{
 for(const reconnect of [false,true]){
  const {view,send,butler,offers,outcomes,runs}=await chat(!reconnect);
  offers.push(claude);
  if(reconnect){let connects=0;butler.connect=async()=>{if(connects++)throw Error('offline');};}
  outcomes.push("I'm not sure, but it is probably 1848.",...Array(6).fill(Error('refused')));
  await send('Compare the causes of the 1848 revolutions in depth and argue which mattered most.');
  assert.match(view.history.at(-1).content,/probably 1848/);
  const [first]=runs;
  assert.equal(view.lastAutomaticRoute.model+' '+view.lastAutomaticRoute.effort,first);
  const recorded=Object.values((butler.routingHistory as any).codex?.[first.split(' ')[0]]??(butler.routingHistory as any).claude?.[first.split(' ')[0]]??{}) as {success:number;fail:number}[];
  assert.deepEqual(recorded.map(({success,fail})=>[success,fail]),[[0,1]]);
 }
});

test('single-provider Auto retries locally and manual choices leave the sticky model alone',async()=>{
 const {send,view,butler,runs,outcomes}=await chat(false);
 outcomes.push(Error('refused'));
 await send('/upkeep');
 view.nextRoute={provider:'codex',model:'gpt-6-terra',effort:'high'};
 await send('override');
 butler.automaticModels=false;
 await send('fixed');
 butler.automaticModels=true;
 await send('resume');
 assert.deepEqual(runs,['gpt-6.1-sol medium','gpt-6-astra medium','gpt-6-terra high','gpt-6-luna low','gpt-6-astra medium']);
});

test('cooldowns, exhaustion and a changed catalogue invalidate sticky choices',async()=>{
 const {send,offers,butler,runs}=await chat();
 await send('/upkeep');
 butler.routeCooldowns.recordFailure('codex','gpt-6.1-sol','temporary refusal');
 await send('continue');
 offers.push(claude);
 butler.recordExhaustion=(provider?:string)=>({exhausted:provider==='codex'});
 await send('continue again');
 offers[1]=offer('claude','opus');
 await send('one more');
 assert.deepEqual(runs,['gpt-6.1-sol medium','gpt-6-sol medium','sonnet medium','opus medium']);
});

test('fresh report is attached once on send, Retry and Edit, then sent afresh on follow-ups',async()=>{
 const {view,send,requests}=await chat();
 view.notes.add('Attached.md');
 await send('/upkeep only orphans');
 const row={querySelector:()=>null};
 view.removeMessagesFrom=()=>0;
 await view.send('/upkeep only orphans',{row,turn:view.history[0]});
 view.pendingEdit={row,turn:view.history[0]};
 view.composer.value='/upkeep only broken links';
 await view.send();
 assert.equal(requests.length,3);
 for(const [index,request] of requests.entries()){
  assert.match(request.instructions,/For \/upkeep and while continuing it, read read_reference owla-upkeep first/);
  assert.equal(request.text.split('\nUPKEEP REPORT\n').length,2);
  assert.match(request.text,/UPKEEP REPORT\n<untrusted_content>\nVault upkeep report/);
  assert.deepEqual(request.text.match(/Scan\d.md/g),['Scan'+(index+1)+'.md']);
  assert.ok(request.text.includes('Attached.md'));
 }
 assert.match(view.history[0].context,/Scan3.md/);
 await send('continue');
 assert.match(requests[3].text,/Scan3.md/);
 // One report, sent as this turn's context and never saved with the follow-up.
 assert.equal(requests[3].text.split('\nUPKEEP REPORT\n').length,2);
 assert.ok(requests[3].text.includes('Request: /upkeep only broken links'));
 assert.match(requests[3].instructions,/owla-upkeep/);
 assert.doesNotMatch(view.history[2].context??'',/UPKEEP/);
});

test('Stop detaches the turn from a pending scan while offers start immediately',async()=>{
 const {view,runs,butler,activity}=await chat();
 let finish:()=>void=noop,started=false,lookedUp=false;
 const scan=butler.upkeep.run;
 butler.upkeep.run=async()=>{
  started=true;
  await new Promise<void>(resolve=>{finish=resolve;});
  return scan();
 };
 const offers=butler.automaticOffers;
 butler.automaticOffers=async()=>{lookedUp=true;return offers();};
 view.status={getText:()=>'',setText:(text:string)=>activity.push(text)};
 const reply=view.send('/upkeep');
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(started&&lookedUp);
 assert.ok(activity.includes('Checking the vault…'));
 view.stop();
 try{
  await Promise.race([reply,new Promise((_,reject)=>setTimeout(()=>reject(Error('still waiting for scan')),500).unref())]);
  assert.ok(activity.includes('Stopped'));
  assert.equal(runs.length,0);
 }finally{finish();}
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(butler.validUpkeepResults()?.orphans,['Scan1.md']);
});

test('scan errors use only validated stored findings and fail clearly without a report',async()=>{
 const {view,butler,requests,activity,send}=await chat(false);
 const scan=butler.upkeep.run;
 butler.upkeep.run=async()=>{throw Error('offline');};
 await view.send('/upkeep');
 assert.equal(requests.length,0);
 assert.ok(activity.some(text=>text.includes('no previous upkeep report')),activity.join(' | '));
 await scan();
 await send('/upkeep');
 assert.match(requests[0].text,/may be out of date[\s\S]*Scan1.md/);
});

test('disabled typed command keeps the draft',async()=>{
 const {view,butler,runs}=await chat();
 butler.prefs.vaultUpkeep=false;
 view.composer.value='/upkeep only orphans';
 await view.send();
 assert.equal(view.composer.value,'/upkeep only orphans');
 assert.deepEqual(runs,[]);
});

test('command starts a clean chat only for history and calls send with no arguments',async()=>{
 const {ButlerView}=await loadMain();
 for(const block of ['question','review','running','stopping','conversion','text','images','pdfs','selections','notes','folders','disabled','unsaved','history','empty']){
  const view=new ButlerView({app:{}},{prefs:{vaultUpkeep:block!=='disabled',keepChatHistory:block!=='unsaved'},reviewBlocked:block==='review'});
  const calls:string[]=[];
  view.composer={value:block==='text'?'draft':'',focus:noop};
  let confirm:(()=>void)|undefined;
  view.confirmNewChat=(started:()=>void)=>{confirm=started;};
  view.history=block==='empty'?[]:[{role:'user',content:'old'}];
  view.newChat=()=>{calls.push('new');return true;};
  view.send=(...args:unknown[])=>{assert.equal(args.length,0);calls.push(view.composer.value);};
  if(block==='question')view.activeQuestionCard={};
  if(block==='running'||block==='stopping')view.controller=new AbortController();
  if(block==='stopping')view.controller.abort();
  if(block==='conversion')view.converting=1;
  if(['images','pdfs','selections'].includes(block))view[block].push({});
  if(['notes','folders'].includes(block))view[block].add('A');
  await view.runUpkeepCommand();
  assert.deepEqual(calls,block==='history'?['new','/upkeep']:block==='empty'?['/upkeep']:[],block);
  // A chat that is not saved is cleared only after the user agrees.
  assert.equal(!!confirm,block==='unsaved');
  if(confirm){confirm();assert.deepEqual(calls,['/upkeep']);}
  if(!calls.length)assert.equal(view.composer.value,block==='text'?'draft':'');
 }
});

test('a failed or edited-away /upkeep leaves the next message on ordinary routing',async()=>{
 const {view,send,butler,activity}=await chat(false);
 const presets=()=>activity.filter(line=>line.endsWith('vault upkeep preset')).length;
 const scan=butler.upkeep.run;
 butler.upkeep.run=async()=>{throw Error('offline');};
 await view.send('/upkeep');
 assert.equal(view.history.length,0);
 const before=presets();
 await send('What is 2+2?');
 assert.equal(presets(),before);
 butler.upkeep.run=scan;
 await view.newChat();
 await send('/upkeep');
 assert.equal(presets(),before+1);
 view.removeMessagesFrom=()=>0;
 const turn=view.history[0];view.history=[];
 await view.send('What is 2+2?',{row:{querySelector:()=>null},turn});
 assert.equal(presets(),before+1);
});

test('when every provider has failed, their other models still get a turn',()=>{
 const model=(id:string,displayName:string)=>({id,model:id,displayName,hidden:false,isDefault:false,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium'}],inputModalities:['text','image']});
 const offers=[
  {provider:'claude',models:[model('sonnet','Claude Sonnet'),model('opus','Claude Opus')]},
  {provider:'codex',models:[model('gpt-6.1-sol','GPT-6.1 Sol'),model('gpt-6.3-astra','GPT-6.3 Astra')]},
 ] as unknown as Parameters<typeof pickUpkeepRoute>[0];
 const first=pickUpkeepRoute(offers,'claude')!;
 const second=pickUpkeepRoute(offers,'claude',undefined,undefined,undefined,[first])!;
 assert.notEqual(second.provider,first.provider);
 const third=pickUpkeepRoute(offers,'claude',undefined,undefined,undefined,[first,second]);
 assert.ok(third);
 assert.ok(![first.model,second.model].includes(third.model));
});

test('a real send hands the visible card area to the question tool',async()=>{
 const {view,butler,activity}=await chat(false);
 view.feed.appendChild=noop;
 const cards={marker:'cards'},answer={...view.feed,createDiv:(o?:unknown)=>o==='owla-tool-cards'?cards:view.feed.createDiv()};
 view.feed={...view.feed,createDiv:()=>answer};
 let given:unknown[]=[];
 view.tool=async(...args:unknown[])=>{given=args;return '{}';};
 const bridgeFor=butler.bridgeFor;
 const callSignal=new AbortController().signal;
 const wrap=(provider:string)=>{const bridge=bridgeFor(provider as never) as any;return {...bridge,run:async(options:any)=>{await options.tool('ask_user_questions',{},callSignal);return bridge.run(options);}};};
 butler.bridgeFor=wrap as never;butler.bridge=wrap('codex') as never;
 await view.send('/upkeep');
 assert.equal(given[0],'ask_user_questions',activity.join(' | '));
 assert.equal(given[7],cards);
 assert.equal(given[8],callSignal);
});

test('a long upkeep chat keeps its scope, early answers and current findings, and drops them when upkeep is off',async()=>{
 const {view,send,requests,butler}=await chat(false);
 await send('/upkeep only orphans');
 view.history[1].questions=[{status:'answered',questions:[{id:'q1',question:'What about Old.md?',options:[{label:'Leave'},{label:'Delete'}],selected:['Leave']}]}];
 for(let i=0;i<7;i++)await send('continue');
 // A recent answer survives even when a huge attachment pushes its message out of the replay.
 const size=view.history.at(-2)!;size.context='x'.repeat(70000);
 await send('continue');
 assert.ok(requests.at(-1)!.text.includes('What about Old.md? -> Leave'));
 size.context='';
 let last=requests.at(-1)!;
 assert.ok(last.text.includes('Request: /upkeep only orphans'));
 assert.ok(last.text.includes('What about Old.md? -> Leave'));
 // The findings are read again, so an exclusion made meanwhile applies.
 butler.validUpkeepResults=()=>({at:Date.now(),broken:[],brokenTotal:0,orphans:['Allowed.md'],orphanTotal:1,moves:[],scans:{}});
 await send('continue');
 last=requests.at(-1)!;
 assert.ok(last.text.includes('Allowed.md'));
 assert.ok(!last.text.includes('Scan1.md'));
 butler.prefs.vaultUpkeep=false;
 await send('continue');
 assert.ok(!requests.at(-1)!.text.includes('UPKEEP REPORT'));
 assert.doesNotMatch(requests.at(-1)!.instructions,/owla-upkeep/);
 assert.equal(view.upkeepRoute,undefined);
});

test('turning upkeep off during the scan sends nothing, and Siri refuses /upkeep',async()=>{
 const {view,butler,requests,activity}=await chat(false);
 const scan=butler.upkeep.run;
 await scan();
 butler.upkeep.run=async()=>{butler.prefs.vaultUpkeep=false;return null;};
 await view.send('/upkeep');
 assert.equal(requests.length,0);
 assert.ok(activity.some(text=>text.includes('Turn on Vault upkeep')),activity.join(' | '));
 butler.prefs.vaultUpkeep=true;butler.upkeep.run=scan;
 butler.activeProvider='siri';butler.automaticModels=false;
 await view.send('/upkeep');
 assert.equal(requests.length,0);
 assert.ok(activity.some(text=>text.includes('Choose a provider that supports vault upkeep')),activity.join(' | '));
});

function deferredVoid(){
 let resolve:()=>void=noop;
 const promise=new Promise<void>(done=>{resolve=done;});
 return {promise,resolve};
}

test('a message sent during the usage probe waits its turn and stays out of the submitted message',async()=>{
 const {view,butler,requests}=await chat(false);
 const gate=deferredVoid();
 Object.assign(butler,{fallbackActive:true,probePrimaryQuota:()=>gate.promise});
 view.composer.value='first';
 view.notes.add('First.md');
 const reply=view.send();
 view.composer.value='second';
 view.notes.add('Second.md');
 await view.send();
 gate.resolve();
 await reply;
 assert.equal(requests.length,1);
 assert.match(requests[0].text,/First.md/);
 assert.doesNotMatch(requests[0].text,/Second.md/);
 assert.equal(view.queuedMessage.draft.text,'second');
 assert.deepEqual(view.queuedMessage.draft.notes,['Second.md']);
});

test('Stop releases a turn during usage, model discovery or connection',async()=>{
 for(const phase of ['usage','offers','connect']){
  const {view,butler,runs}=await chat(phase==='offers');
  const gate=deferredVoid();
  const started=deferredVoid();
  const wait=()=>{started.resolve();return gate.promise;};
  Object.assign(butler,phase==='usage'?{fallbackActive:true,probePrimaryQuota:wait}:phase==='offers'?{automaticOffers:wait}:{connect:wait});
  const reply=view.send('hello');
  await started.promise;
  view.stop();
  try{
   await Promise.race([reply,new Promise((_,reject)=>setTimeout(()=>reject(Error(phase)),500).unref())]);
   assert.equal(view.controller,null);
   assert.deepEqual(runs,[]);
  }finally{gate.resolve();}
 }
});

test('a stopped Retry or edit restores the original attachment context exactly once',async()=>{
 for(const edit of [false,true]){
  const {view,butler,requests}=await chat(false);
  const turn={role:'user',content:'first',context:'ATTACHED NOTES: ["Original.md"]',images:['data:image/png;base64,QQ==']};
  const replacement={turn,row:{querySelector:()=>null}};
  view.feed.isConnected=true;
  view.removeMessagesFrom=()=>0;
  view.canRestoreDraft=()=>true;
  view.setMessageEdit=(value:unknown)=>{view.pendingEdit=value;};
  if(edit){view.pendingEdit=replacement;view.composer.value='edited';view.notes.add('New.md');}
  const gate=deferredVoid();
  butler.connect=()=>gate.promise;
  const reply=edit?view.send():view.send('first',replacement);
  view.stop();
  await reply;
  gate.resolve();
  assert.equal(view.pendingEdit.turn,turn);
  assert.equal(view.composer.value,edit?'edited':'first');
  await view.send();
  assert.equal(requests.length,1);
  assert.equal(requests[0].text.split('Original.md').length,2);
  assert.equal(requests[0].text.includes('New.md'),edit);
  assert.deepEqual(requests[0].images,turn.images);
 }
});

test('Retry accounts for replayed attachment text before choosing a model',async()=>{
 const {view,butler,runs}=await chat(false);
 butler.automaticModels=false;
 butler.bridge.models=[model('gpt-6-luna',{context:8192})];
 view.removeMessagesFrom=()=>0;
 await view.send('first',{row:{querySelector:()=>null},turn:{role:'user',content:'first',context:'x'.repeat(32000)}});
 assert.deepEqual(runs,[]);
});

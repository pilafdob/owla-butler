import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clearRoutingCache,clearRoutingDecisions,getRoutingDecisions,routingCacheSizeForTests,type ProviderOffer} from '../src/auto-route';
import {RouteCooldowns} from '../src/route-cooldowns';
import type {ProviderId,ProviderModel,ProviderRunOptions} from '../src/provider';
import {isUpkeepRequest,pickUpkeepRoute,upkeepPreset} from '../src/upkeep-route';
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
 const activity:string[]=[],runs:string[]=[],outcomes:(Error|string)[]=[];
 const offers:ProviderOffer[]=[codex];
 const rejected=new Set<string>();
 const bridgeFor=(id:ProviderId)=>{
  const models=(id==='claude'?claude:codex).models;
  return {models,selectableModels:models,usage:null,plan:'',hold:()=>async()=>{},resolveModel:(key:string)=>models.find(m=>m.id===key),
   run:async({model,effort,instructions}:ProviderRunOptions)=>{
    runs.push(model+' '+effort);
    assert.match(instructions,/existing key terms/);
    const result=outcomes.shift();
    if(result instanceof Error)throw result;
    return {text:result??'Completed the requested review. '.repeat(6),sources:[]};
   }};
 };
 const butler={
  prefs:{automaticProvider:across,provider:'codex',routingMode:'balance',routingThorough:true},automaticModels:true,
  activeProvider:'codex',modelPrefs:{model:'gpt-6-luna',reasoning:'low'},bridge:bridgeFor('codex'),bridgeFor,
  slashCommands:{all:()=>[]},isProviderConnected:()=>true,capture:noop,providerName:String,connect:async()=>{},
  buildToolSpecs:()=>({specs:[],pluginTurn:{specs:[],changes:[],enabled:()=>false}}),inlineTitle:noop,visualFeatures:()=>({}),
  automaticOffers:async()=>({offers,failed:[]}),routeCooldowns:new RouteCooldowns(),routingHistory:{},
  sessionAvailability:{available:(_:string,key:string)=>!rejected.has(key),rejectsEffort:()=>false},
  recordExhaustion:()=>({exhausted:false}),exhaustionOf:()=>({exhausted:false}),exhaustedProviders:()=>[],
  providerExecutable:noop,providerSessionDirectory:noop,recordModelRefusal:noop,isRegionRestricted:()=>false,
  applyFallback:noop,pendingEdits:[],stagedImages:new Map(),
 };
 const view=new ButlerView({app:{workspace:{getActiveFile:noop}}},butler);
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
 return {view,send,butler,runs,offers,outcomes,rejected,activity};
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
 assert.ok(view.newChat());assert.equal(view.upkeepChat,false);assert.equal(view.upkeepRoute,undefined);
 await send('/upkeep');
 await view.openChat({id:'other',messages:[]});
 assert.equal(view.upkeepChat,false);assert.equal(view.upkeepRoute,undefined);
});

test('failures and thin answers switch to another preset for the rest of the chat',async()=>{
 for(const outcome of [Error('refused'),'unsure']){
  const {send,offers,outcomes,runs}=await chat();
  offers.push(claude);outcomes.push(outcome);
  await send('/upkeep');await send('continue');
  assert.deepEqual(runs,['sonnet medium','gpt-6.1-sol medium','gpt-6.1-sol medium']);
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

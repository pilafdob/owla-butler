import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {loadMain} from './helpers/load-main';
import {migrateSettings} from '../src/core';
import {setFoundationModelsCLIOverrideForTests} from '../src/routing';
import type {ProviderModel} from '../src/provider';

function fakeBridge(id:string,name:string){
 const model:ProviderModel={id:name,model:name,displayName:name,isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium',description:''}],context:128_000};
 return {
  id,running:false,models:[] as ProviderModel[],accountType:'chatgpt',plan:'',usage:null,usageUpdatedAt:0,reads:0,starts:0,
  get selectableModels(){return this.models;},
  hold:()=>async()=>{},
  async connect(){this.starts++;this.running=true;this.models=[model];},
  disconnect(){this.running=false;this.models=[];},
  async readUsage(){this.reads++;return new Promise<null>(()=>{});},
 };
}

async function setup(){
 const {Butler,ButlerView}=await loadMain();
 const app={workspace:{getActiveFile:()=>null}};
 const plugin=new Butler(app,{});
 plugin.prefs=migrateSettings({schemaVersion:3,provider:'codex',codexConnected:true,hermesConnected:true,automaticProvider:true});
 // Never this computer's own OWLA folder: disconnecting Hermes deletes its key copies there.
 plugin.prefs.storageRoot=join(tmpdir(),'owla-automatic-offers-none');plugin.vaultStorage=()=>plugin.prefs.storageRoot;
 const codex=fakeBridge('codex','gpt-6.1-sol'),hermes=fakeBridge('hermes','nous:test');
 Object.assign(plugin,{codexBridge:codex,hermesBridge:hermes,automaticCandidates:()=>['hermes'],providerSessionDirectory:()=>'',save:async()=>{},buildToolSpecs:()=>({specs:[],pluginTurn:{specs:[],changes:[],enabled:()=>false}})});
 return {plugin,codex,hermes,ButlerView,app};
}

test('Automatic offers a recent cold catalogue without a start or usage read, and refreshes it after 30 minutes',async()=>{
 const {plugin,hermes}=await setup();
 await plugin.connect({automatic:true,provider:'hermes'});
 hermes.disconnect();
 const fresh=await plugin.automaticOffers([]);
 assert.equal(fresh.offers[0].models[0].id,'nous:test');
 assert.equal(hermes.starts,1);
 assert.equal(hermes.reads,0);
 plugin.offerCache.get('hermes').at-=30*60_000;
 assert.equal((await plugin.automaticOffers([])).offers.length,1);
 assert.equal(hermes.starts,2);
 assert.equal(hermes.reads,1);
 hermes.disconnect();
 await plugin.automaticOffers([],true);
 assert.equal(hermes.starts,3,'manual picker still checks the bridge');
});

test('a live catalogue wins and a slow stale usage read never delays an offer',{timeout:5000},async()=>{
 const {plugin,hermes}=await setup();
 await hermes.connect();
 const result=await plugin.automaticOffers([]);
 assert.equal(result.offers[0].usage,null);
 assert.equal(hermes.starts,1);
 assert.equal(hermes.reads,1);
 hermes.disconnect();
 assert.equal((await plugin.automaticOffers([])).offers.length,1);
 assert.equal(hermes.starts,1);
 assert.equal(hermes.reads,1);
});

test('a sign-out, failed verification, disable or explicit disconnect forgets the catalogue',async()=>{
 const {plugin,hermes}=await setup();
 const cached=()=>plugin.offerCache.has('hermes');
 await plugin.automaticOffers([]);
 assert.ok(cached());
 plugin.recordModelRefusal('hermes','nous:test','401 Unauthorized');
 assert.ok(!cached());
 await plugin.automaticOffers([]);
 const connect=hermes.connect;
 hermes.connect=async()=>{assert.ok(!cached());throw Error('offline');};
 await assert.rejects(plugin.verifyProvider('hermes'),/offline/);
 assert.ok(!cached());
 hermes.connect=connect;
 await plugin.automaticOffers([]);
 await plugin.setProviderEnabled('hermes',false);
 assert.ok(!cached());
 assert.ok(!hermes.running);
 await plugin.setProviderEnabled('hermes',true);
 await plugin.automaticOffers([]);
 await plugin.disconnectProvider('hermes');
 assert.ok(!cached());
 assert.ok(!hermes.running);
});

test('send retries a cold connection failure on another automatic provider',async()=>{
 const {plugin,hermes,codex,ButlerView,app}=await setup();
 plugin.automaticCandidates=()=>['codex','hermes'];
 await plugin.automaticOffers([]);
 const attempts:string[]=[];
 for(const bridge of [codex,hermes]){
  bridge.disconnect();
  const connect=bridge.connect.bind(bridge);
  bridge.connect=async()=>{attempts.push(bridge.id);if(attempts.length===1)throw Error('offline');await connect();};
  Object.assign(bridge,{run:async()=>({text:'The other provider answered the question.',sources:[]})});
 }
 const noop=()=>{};
 Object.assign(plugin,{organization:{blocked:false},capture:()=>null,inlineTitle:()=>false,visualFeatures:()=>({}),vaultStorage:()=>{throw Error('no disk');}});
 const errors:string[]=[];
 const el={children:[],createDiv:(o?:{cls?:string;text:string})=>{if(o?.cls==='owla-error')errors.push(o.text);return el;},createEl:()=>el,createSpan:()=>el,
  setText:noop,getText:()=>'',addClass:noop,removeClass:noop,remove:noop,empty:noop,appendText:noop,addEventListener:noop};
 const view=new ButlerView({app},plugin);
 Object.assign(view,{feed:el,composer:{value:'Summarize this.'},status:el,automaticLabel:el,userMessage:()=>el,replyHeading:()=>el,followLatest:false,
  visualContext:()=>({context:'',attached:[]}),keepScroll:(_:unknown,follow:boolean,fn:()=>void)=>fn(),canRestoreDraft:()=>false});
 for(const method of ['closeSlash','closeMention','resizeComposer','renderAttachments','setSendBusy','refreshMessageActions','scrollToLatest','refreshModel','renderConnection','updateScrollLatest','renderReply','autoSaveCurrentChat','replyMessageActions','assistReply','clearNoteSuggestions'])view[method]=noop;
 setFoundationModelsCLIOverrideForTests(false);
 try{await view.send();}finally{setFoundationModelsCLIOverrideForTests(null);}
 assert.deepEqual(errors,[]);
 assert.equal(attempts.length,2);
 assert.notEqual(attempts[0],attempts[1]);
 assert.equal(plugin.offerCache.has(attempts[0]),false);
 assert.equal(plugin.autoProvider,attempts[1]);
 assert.equal(view.history.at(-1)?.content,'The other provider answered the question.');
});

test('cached OpenCode offers still respect pool limits learned after the last connect',async()=>{
 const {plugin}=await setup();
 const bridge=plugin.opencodeBridgeRef;
 const make=(id:string)=>({model:id,id,displayName:id,isDefault:false,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium',description:''}]});
 const free=make('opencode/test-free'),paid=make('opencode-go/paid');
 plugin.automaticCandidates=()=>['opencode'];
 plugin.rememberOffer('opencode',[free,paid]);
 bridge.availability.recordFailure(free,'free usage limit reached',null);
 const result=await plugin.automaticOffers([]);
 assert.deepEqual(result.offers[0].models,[paid]);
});

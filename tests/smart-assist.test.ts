import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,readSettings,writeSettings} from '../src/core';
import {PROVIDER_IDS,type ProviderBridge,type ProviderRunOptions} from '../src/provider';
import {boundedText,chooseSmartAssistEngine,features,SmartAssist,type Feature} from '../src/smart-assist';

const keys=Object.keys(features) as Feature[];
test('Smart Assist switches migrate on, persist across devices and isolate provider preferences',()=>{
 const prefs=readSettings({});
 for(const key of ['smartAssist' as const,...keys]){
  assert.equal(prefs[key],true);
  prefs[key]=false;
 }
 assert.equal(readSettings({smartAssistProvider:'unknown'}).smartAssistProvider,'');
 const saved=writeSettings({...prefs,smartAssistProvider:'automatic',smartAssistModel:'small',smartAssistEffort:'low'}, {},'macos');
 assert.deepEqual(readSettings(saved,'windows'),prefs);
 const mac=readSettings(saved,'macos');
 assert.deepEqual([mac.smartAssistProvider,mac.smartAssistModel,mac.smartAssistEffort],['automatic','small','low']);
});
for(const key of keys)test('routing matrix for '+key,()=>{
 for(const platform of ['darwin','win32','linux'] as const)
 for(const available of [true,false])
 for(const provider of ['',...PROVIDER_IDS,'automatic'] as const)
 for(const master of [true,false])
 for(const enabled of [true,false]){
  const local=platform==='darwin'&&available&&['followUps','tldr','editSummaries','quickActions','chatTitles','noteSuggestions'].includes(key);
  const remote=['','siri','gemini'].includes(provider)?null:provider;
  assert.equal(chooseSmartAssistEngine(key,platform,available,{...DEFAULTS,smartAssist:master,[key]:enabled,smartAssistProvider:provider}),
   !master||!enabled?null:local?'system':remote);
 }
});
const request={instructions:'Summarize',text:'🌳'.repeat(10000),signal:new AbortController().signal,maxChars:4};
test('health miss uses selected provider with no tools, images or web and caps both directions',async()=>{
 const calls:string[]=[];
 let options!:ProviderRunOptions;
 const bridge={id:'codex',run:(o:ProviderRunOptions)=>{options=o;return {text:' answer '};}} as unknown as ProviderBridge;
 const assist=new SmartAssist({settings:()=>({...DEFAULTS,smartAssistProvider:'codex'}),supported:()=>true,
  resolve:async engine=>{calls.push(engine);return engine==='system'?null:{bridge,model:'small',effort:'low',executable:'',cwd:''};}},'darwin');
 assert.equal(await assist.run('tldr',request),'answ');
 assert.deepEqual(calls,['system','codex']);
 assert.deepEqual([options.tools,options.images,options.web],[[],[],false]);
 await assert.rejects(options.tool('read_note',{}));
 assert.equal(options.text.length,16000);
 assert.equal(Buffer.byteLength(boundedText(request.text,true)),2600);
});
test('refuse PCC substitution, skip disabled requests and cancel unresponsive work',async()=>{
 let runs=0;
 const bridge={id:'siri',resolveModel:()=>({id:'pcc'}),run:()=>{runs++;}} as unknown as ProviderBridge;
 const assist=new SmartAssist({settings:()=>({...DEFAULTS,followUps:false}),supported:()=>true,
  resolve:async()=>({bridge,model:'system',effort:'',executable:'',cwd:''})},'darwin');
 assert.equal(await assist.run('tldr',request),null);
 assert.equal(await assist.run('followUps',request),null);
 assert.equal(runs,0);
 const cancel=new AbortController();
 const stalled=new SmartAssist({settings:()=>DEFAULTS,supported:()=>true,resolve:()=>new Promise(()=>cancel.abort())},'darwin');
 assert.equal(await stalled.run('tldr',{...request,signal:cancel.signal}),null);
});

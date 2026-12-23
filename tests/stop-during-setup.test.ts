// Stop must end a turn while its provider is still connecting or preparing the
// turn, even when the provider's process no longer answers.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ClaudeBridge} from '../src/claude';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import {HermesBridge} from '../src/hermes';
import {OpencodeBridge} from '../src/opencode';
import type {ProviderRunOptions} from '../src/provider';

/* eslint-disable @typescript-eslint/no-explicit-any */
const never=()=>new Promise<never>(()=>{});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const model={id:'m',model:'m',displayName:'m',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium',description:''}]};
const options=(signal:AbortSignal):ProviderRunOptions=>({executable:'',cwd:process.cwd(),model:'m',effort:'medium',instructions:'',text:'hi',images:[],tools:[],web:false,signal,onText:()=>{},onActivity:()=>{},tool:async()=>''} as ProviderRunOptions);
/** Stops a turn that waits on `reached`, and fails unless it ends at once. */
async function stops(bridge:any,reached:()=>boolean){
 const controller=new AbortController();
 const turn=bridge.run(options(controller.signal));
 turn.catch(()=>{});
 for(let i=0;i<20&&!reached();i++)await tick();
 assert.ok(reached(),'the turn reached the step that never answers');
 controller.abort();
 let timer:ReturnType<typeof setTimeout>|undefined;
 const late=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('still waiting after Stop')),1000);});
 try{await assert.rejects(Promise.race([turn,late]),/^Error: Stopped\.$|aborted/);}
 finally{clearTimeout(timer);}
 assert.equal(bridge.active??null,null,'the bridge is free for the next message');
}

for(const Bridge of [CodexBridge,ClaudeBridge,GeminiBridge,HermesBridge,OpencodeBridge]){
 test(Bridge.name+': Stop ends a turn whose connection never finishes',async()=>{
  const bridge=new Bridge() as any;
  let asked=false;
  bridge.connect=()=>{asked=true;return never();};
  await stops(bridge,()=>asked);
 });
}

for(const silent of ['account/read','config/read','thread/start']){
 test('Codex: Stop does not wait for a silent '+silent,async()=>{
  const bridge=new CodexBridge() as any,asked:string[]=[];
  Object.assign(bridge,{connect:async()=>{},models:[model],request:(method:string)=>{
   asked.push(method);
   if(method===silent)return never();
   if(method==='account/read')return Promise.resolve({account:{type:'chatgpt',planType:'plus'}});
   return Promise.resolve({config:{}});
  }});
  if(silent==='thread/start')bridge.isolateTurn=async()=>{};
  await stops(bridge,()=>asked.includes(silent));
 });
}

for(const Bridge of [GeminiBridge,HermesBridge]){
 const ready=(rpc:(method:string,params:any)=>Promise<unknown>)=>{
  const bridge=new Bridge() as any;
  return Object.assign(bridge,{connect:async()=>{},models:[model],session:{variants:{},modelOption:'model',modeId:'default'},sessionUsed:true,sessionId:'old',sendRpc:rpc,prepareSpare:()=>{},scheduleRest:()=>{}});
 };
 for(const silent of ['session/new','session/set_model']){
  test(Bridge.name+': Stop does not wait for a silent '+silent,async()=>{
   const asked:string[]=[];
   const bridge=ready(async method=>{asked.push(method);return method===silent?never():{sessionId:'new',models:{availableModels:[{modelId:'m',name:'m'}]},modes:{currentModeId:'default'}};});
   await stops(bridge,()=>asked.includes(silent));
  });
 }
 test(Bridge.name+': a session that arrives after Stop does not replace the next turn’s session',async()=>{
  const waiting:((value:unknown)=>void)[]=[];
  const bridge=ready(method=>method==='session/new'?new Promise(resolve=>{waiting.push(resolve);}):Promise.resolve({}));
  const remembered:string[]=[];bridge.rememberConversation=(id:string)=>{remembered.push(id);};
  await stops(bridge,()=>waiting.length>0);
  bridge.sessionId='next turn';
  waiting[0]({sessionId:'late',modes:{currentModeId:'default'}});
  await tick();await tick();
  assert.equal(bridge.sessionId,'next turn');
  // Gemini still cleans the late conversation up from Antigravity's storage.
  if(Bridge===GeminiBridge)assert.deepEqual(remembered,['late']);
 });
}

test('Hermes: Stop leaves a spare session that is still starting for the next turn',async()=>{
 const bridge=new HermesBridge() as any;
 const spare={generation:bridge.generation,id:never()};
 Object.assign(bridge,{connect:async()=>{},models:[model],sessionUsed:true,sessionId:'old',spare,sendRpc:never,scheduleRest:()=>{}});
 await stops(bridge,()=>bridge.active!==null);
 assert.equal(bridge.spare,spare);
});

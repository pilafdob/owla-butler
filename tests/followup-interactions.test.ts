// A follow-up falls back to the replayed chat only when its kept session is what failed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import type {ProviderRunOptions} from '../src/provider';

/* eslint-disable @typescript-eslint/no-explicit-any */
const model={id:'m',model:'m',displayName:'m',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium',description:''}]};
const turn=(text:string,token?:string):ProviderRunOptions=>({
 executable:'',cwd:tmpdir(),model:'m',effort:'medium',instructions:'RULES',text:'HISTORY '+text,images:[],tools:[],web:false,
 signal:new AbortController().signal,onText:()=>{},onActivity:()=>{},tool:async()=>'',
 chat:{token,instructions:'RULES',text,images:[]},
});

for(const [type,expected] of [['webSearch',/web search is turned off/],['commandExecution',/outside OWLA tools/]] as const){
 test('Codex: a follow-up OWLA stopped for '+type+' is not started again',async()=>{
  const bridge=new CodexBridge() as any;
  let turns=0;
  const child={stdin:{end:()=>{},write:()=>true},kill:()=>{},exitCode:0,signalCode:null};
  Object.assign(bridge,{connect:async()=>{bridge.child??=child;},models:[model],isolateTurn:async()=>{},readUsage:async()=>null,scheduleRest:()=>{},child,
   request:async(method:string,params:any)=>{
    if(method==='account/read')return {account:{type:'chatgpt',planType:'plus'}};
    if(method==='thread/start')return {thread:{id:'t'+turns}};
    if(method==='turn/start'){
     turns++;
     const {threadId}=params;
     setImmediate(()=>turns===1
      ?(bridge.receive({method:'item/agentMessage/delta',params:{threadId,delta:'ok'}}),bridge.receive({method:'turn/completed',params:{threadId,turn:{status:'completed'}}}))
      :bridge.receive({method:'item/started',params:{threadId,item:{type}}}));
     return {turn:{id:'u'}};
    }
    return {};
   }});
  const first=await bridge.run(turn('one'));
  await assert.rejects(bridge.run(turn('two',first.session)),expected);
  assert.equal(turns,2,'the stopped request was sent a second time');
  bridge.disconnect();
 });
}

test('Gemini: a follow-up stopped for a web search is not started again',async()=>{
 const bridge=new GeminiBridge() as any;
 let sessions=0,prompts=0;
 Object.assign(bridge,{connect:async()=>{},models:[model],session:{variants:{},modelOption:'model',modeId:'default'},sessionUsed:true,sessionId:'old',scheduleRest:()=>{},readUsage:async()=>null,rememberConversation:()=>{},
  child:{stdin:{end:()=>{},write:()=>true},kill:()=>{},exitCode:0,signalCode:null},
  sendRpc:async(method:string)=>{
   if(method==='session/new')return {sessionId:'s'+(++sessions),models:{availableModels:[{modelId:'m',name:'m'}]},modes:{currentModeId:'default'}};
   if(method==='session/prompt'){
    if(++prompts===1)bridge.updateCallback({sessionUpdate:'agent_message_chunk',content:{text:'ok'}});
    else{bridge.updateCallback({sessionUpdate:'tool_call',name:'search_web',title:'Search'});await new Promise(resolve=>setTimeout(resolve,20));}
    return {stopReason:'end_turn'};
   }
   return {};
  }});
 const first=await bridge.run(turn('one'));
 await assert.rejects(bridge.run(turn('two',first.session)),/web search is off/);
 assert.equal(prompts,2,'the stopped request was sent a second time');
 bridge.disconnect();
});

test('a follow-up whose session is already gone is tried once',async()=>{
 const bridge=new CodexBridge() as any;
 let connects=0;
 Object.assign(bridge,{scheduleRest:()=>{},connect:async()=>{connects++;throw Error('Codex was not found.');}});
 await assert.rejects(bridge.run(turn('two','expired')),/not found/);
 assert.equal(connects,1);
});

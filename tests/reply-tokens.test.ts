// The tokens a provider reports for a reply are recorded without any text.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {ClaudeBridge} from '../src/claude';
import {CodexBridge} from '../src/codex';
import type {ProviderRunOptions} from '../src/provider';
import {ReplyTokenLog,acpTokens,claudeTokens,codexTokens,tokensSince} from '../src/reply-tokens';

/* eslint-disable @typescript-eslint/no-explicit-any */
const turn=(text:string,token?:string):ProviderRunOptions=>({
 executable:'',cwd:tmpdir(),model:'m',effort:'medium',instructions:'RULES',text:'HISTORY '+text,images:[],tools:[],web:false,
 signal:new AbortController().signal,onText:()=>{},onActivity:()=>{},tool:async()=>'',chat:{token,instructions:'RULES',text,images:[]},
});

test('each provider\'s counts become the same five numbers',()=>{
 assert.deepEqual(claudeTokens({input_tokens:3,cache_creation_input_tokens:40,cache_read_input_tokens:100,output_tokens:9}),{input:143,cached:100,cacheWrite:40,output:9,thinking:0});
 assert.deepEqual(codexTokens({last:{},total:{inputTokens:50,cachedInputTokens:20,outputTokens:8,reasoningOutputTokens:5,totalTokens:58}}),{input:50,cached:20,cacheWrite:0,output:8,thinking:5});
 // The real shape, from docs/agy-live-data.md.
 assert.deepEqual(acpTokens({inputTokens:12825,outputTokens:373,cachedReadTokens:0,cachedWriteTokens:0,thoughtTokens:344,totalTokens:13198}),{input:12825,cached:0,cacheWrite:0,output:373,thinking:344});
 for(const read of [claudeTokens,codexTokens,acpTokens])for(const value of [undefined,null,'x',{},{input_tokens:'5',inputTokens:NaN,outputTokens:-3}])assert.equal(read(value),undefined);
 assert.deepEqual(tokensSince({input:90,cached:60,cacheWrite:0,output:12,thinking:6},{input:50,cached:20,cacheWrite:0,output:8,thinking:5}),{input:40,cached:40,cacheWrite:0,output:4,thinking:1});
});

test('the log keeps the latest 200 replies and hands out copies',()=>{
 const log=new ReplyTokenLog(),entry={input:1,cached:0,cacheWrite:0,output:1,thinking:0,at:0,provider:'codex',model:'m',effort:'low',continued:false,tools:0};
 for(let at=0;at<205;at++)log.add({...entry,at});
 assert.equal(log.list().length,200);assert.equal(log.list()[0].at,5);
 log.list()[0].input=99;assert.equal(log.list()[0].input,1);
 log.clear();assert.deepEqual(log.list(),[]);
});

test('Claude Code: usage comes with the result, and a continued turn says so',{skip:process.platform==='win32'},async()=>{
 const folder=mkdtempSync(join(tmpdir(),'owla-tokens-')),file=join(folder,'claude');
 writeFileSync(file,'#!/bin/sh\nexec "'+process.execPath+'" "'+resolve('tests/fixtures/fake-claude-session.mjs')+'"\n',{mode:0o700});
 const bridge=new ClaudeBridge() as any;bridge.connect=async()=>{};bridge.executable=file;
 try{
  const first=await bridge.run(turn('one'));
  assert.deepEqual(first.tokens,{input:143,cached:100,cacheWrite:40,output:9,thinking:0});assert.equal(first.continued,undefined);
  const second=await bridge.run(turn('two',first.session));
  assert.equal(second.tokens.cached,200);assert.equal(second.continued,true);
 }finally{bridge.disconnect();rmSync(folder,{recursive:true,force:true});}
});

test('Codex: a kept conversation counts on, so each reply gets only its own tokens',async()=>{
 const bridge=new CodexBridge() as any;let threads=0,report=true;const totals=new Map<string,number>();
 Object.assign(bridge,{connect:async()=>{},isolateTurn:async()=>{},readUsage:async()=>null,scheduleRest:()=>{},
  models:[{id:'m',model:'m',displayName:'m',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium',description:''}]}],
  child:{stdin:{end:()=>{},write:()=>true},kill:()=>{},exitCode:0,signalCode:null},
  request:async(method:string,params:any)=>{
   if(method==='account/read')return {account:{type:'chatgpt',planType:'plus'}};
   if(method==='thread/start')return {thread:{id:'t'+(++threads)}};
   if(method==='turn/start')setImmediate(()=>{
    const threadId=params.threadId;
    // One update per model call; the last one is the total.
    if(report)for(let step=0;step<2;step++){const total=(totals.get(threadId)??0)+100;totals.set(threadId,total);bridge.receive({method:'thread/tokenUsage/updated',params:{threadId,turnId:'u',tokenUsage:{last:{inputTokens:100},total:{inputTokens:total,cachedInputTokens:total/2,outputTokens:total/10,reasoningOutputTokens:0,totalTokens:total}}}});}
    bridge.receive({method:'item/agentMessage/delta',params:{threadId,delta:'ok'}});bridge.receive({method:'turn/completed',params:{threadId,turn:{status:'completed'}}});
   });
   return {turn:{id:'u'}};
  }});
 const first=await bridge.run(turn('one')),second=await bridge.run(turn('two',first.session)),other=await bridge.run(turn('new chat'));
 for(const result of [first,second,other])assert.deepEqual(result.tokens,{input:200,cached:100,cacheWrite:0,output:20,thinking:0});
 assert.deepEqual([first,second,other].map(result=>!!result.continued),[false,true,false]);
 report=false;
 assert.equal((await bridge.run(turn('three',second.session))).tokens,undefined,'nothing is made up when Codex reports nothing');
});

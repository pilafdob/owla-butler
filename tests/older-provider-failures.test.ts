// Failures that used to shut out a provider or a model for longer than the failure lasted.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {claudeExhaustion,claudeModelFull,exhaustionLabel} from '../src/exhaustion';
import {claudeModelUsage,decodeClaudeUsage,usageWindows} from '../src/usage';
import {remainingUsage} from '../src/auto-route';
import {SessionModelAvailability} from '../src/opencode-availability';
import {providerOutageKind} from '../src/route-cooldowns';
import {ClaudeBridge} from '../src/claude';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import {HermesBridge} from '../src/hermes';
import {OpencodeBridge} from '../src/opencode';

/* eslint-disable @typescript-eslint/no-explicit-any */
const NOW=1_800_000_000,later=new Date((NOW+86_400)*1000).toISOString();
const usage=(windows:Record<string,number>)=>decodeClaudeUsage({rate_limits:Object.fromEntries(Object.entries({five_hour:10,seven_day:20,...windows}).map(([name,utilization])=>[name,{utilization,resets_at:later}]))});

test('limits of other Claude apps and extra usage do not exhaust Claude Code',()=>{
 for(const name of ['extra_usage','seven_day_oauth_apps','seven_day_cowork','seven_day_omelette']){
  const full=usage({[name]:100});
  assert.equal(claudeExhaustion(full,undefined,NOW).exhausted,false,name);
  assert.equal(usageWindows(full).length,2,name);
 }
 for(const name of ['five_hour','seven_day'])assert.equal(claudeExhaustion(usage({[name]:100}),undefined,NOW).exhausted,true,name);
});

test('a full weekly Opus window blocks Opus only',()=>{
 const full=usage({seven_day_opus:100});
 assert.equal(claudeExhaustion(full,undefined,NOW).exhausted,false);
 assert.equal(claudeModelFull(full,'claude-opus-5-6',NOW),true);
 assert.equal(claudeModelFull(full,'opus',NOW+90_000),false,'its reset has passed');
 assert.equal(claudeModelFull(full,'sonnet',NOW),false);
 assert.equal(remainingUsage(claudeModelUsage(full,'sonnet'),NOW)?.remaining,80);
 assert.equal(remainingUsage(claudeModelUsage(full,'opus'),NOW)?.remaining,0);
});

test('a Claude limit error without a reset time is retried, and not shown as a reset',()=>{
 const state=claudeExhaustion(null,'429 Too Many Requests',NOW);
 assert.equal(state.resetsAt,NOW+900);
 assert.match(exhaustionLabel(state),/tries it again after/);
 assert.doesNotMatch(exhaustionLabel(state),/resets/);
});

test('only a refusal that names a model or a plan is remembered across restarts',()=>{
 const gate=new SessionModelAvailability();
 for(const message of ['Codex was not found. Install and sign in to Codex, or choose its executable in settings.','Claude Code was not found. Install Claude Code or choose its executable in settings.','HTTP 403 Forbidden','404 page not found','The selected Codex model is unavailable. Choose a model and retry.'])
  assert.equal(gate.recordFailure('codex','m',message).refused,false,message);
 assert.equal(gate.size,0);
 for(const message of ['Model not found: m','permission denied for model m','This is not included in your plan. 403'])assert.equal(gate.recordFailure('codex','m',message).refused,true,message);
 assert.equal(providerOutageKind('Claude Code was not found. Install Claude Code or choose its executable in settings.'),'missing');
});

test('a Codex that stopped answering is replaced on the next try',async()=>{
 const bridge=new CodexBridge() as any;
 const child={exitCode:0,signalCode:null,pid:undefined,stdin:{end(){},write(){}},once(){},kill(){}};
 Object.assign(bridge,{child,initialized:true,accountType:'chatgpt',connect:async()=>{},request:async(method:string)=>{throw Error('Codex timed out during '+method+'. Reconnect and retry.');}});
 await assert.rejects(bridge.run({executable:'',cwd:'',model:'m',effort:'',instructions:'',text:'',images:[],tools:[],web:false,signal:new AbortController().signal,onText(){},onActivity(){},tool:async()=>''}),/timed out during account\/read/);
 assert.equal(bridge.running,false);
});

test('a signed-out Codex starts again only after its sign-in file changed',async()=>{
 const home=mkdtempSync(join(tmpdir(),'owla-codex-signin-')),before=process.env.CODEX_HOME;
 process.env.CODEX_HOME=home;
 try{
  const bridge=new CodexBridge() as any;let starts=0;
  const child={exitCode:0,signalCode:null,pid:undefined,stdin:{end(){},write(){}},once(){},kill(){}};
  Object.assign(bridge,{child,initialized:true,accountType:'',connectionKey:JSON.stringify(['','x',false]),start:async()=>{starts++;}});
  await bridge.connect('','x',false);
  assert.equal(starts,0);
  writeFileSync(join(home,'auth.json'),'{}');
  await bridge.connect('','x',false);
  assert.equal(starts,1);
 }finally{if(before===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=before;rmSync(home,{recursive:true,force:true});}
});

const deadChild=()=>({exitCode:0,signalCode:null,pid:undefined,stdin:{end(){},write(){}},once(){},kill(){}});
const model={id:'m',model:'m',displayName:'m',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium',description:''}]};
const turn=()=>({executable:'',cwd:'',model:'m',effort:'',instructions:'',text:'hi',images:[],tools:[],web:false,signal:new AbortController().signal,onText(){},onActivity(){},tool:async()=>''});
for(const Bridge of [GeminiBridge,HermesBridge]){
 const ready=()=>Object.assign(new Bridge() as any,{connect:async()=>{},child:deadChild(),models:[model],session:{variants:{},modelOption:'model',modeId:'default'},sessionId:'s',prepareSpare(){},scheduleRest(){}});
 test(Bridge.name+': a crash during a reply names its reason',async()=>{
  const bridge=ready();
  const send=bridge.sendRpc.bind(bridge);
  bridge.sendRpc=(method:string,params:unknown,timeout:number|null)=>{
   if(method!=='session/prompt')return Promise.resolve({});
   const reply=send(method,params,timeout);
   bridge.fail(Error('disconnected. Last error: out of memory'));
   return reply;
  };
  await assert.rejects(bridge.run(turn()),/Last error: out of memory/);
 });
 test(Bridge.name+': a process that leaves a request unanswered is replaced',async()=>{
  const bridge=ready();
  await assert.rejects(bridge.sendRpc('session/new',{},10),/timed out/);
  assert.equal(bridge.running,false);
 });
}

test('OpenCode: a server that dies during a reply names its reason',async()=>{
 const server=createServer((request,response)=>{response.writeHead(200,{'content-type':'application/json'});response.end(JSON.stringify({data:{id:'s'}}));});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',()=>resolve()));
 try{
  const bridge=new OpencodeBridge() as any;
  Object.assign(bridge,{connect:async()=>{},child:deadChild(),models:[model],port:(server.address() as any).port,password:'p',scheduleRest(){},
   prompt:async()=>{setTimeout(()=>bridge.fail(Error('OpenCode disconnected. Last error: database is locked')),60);throw Error('The OpenCode event stream closed.');}});
  await assert.rejects(bridge.run(turn()),/database is locked/);
 }finally{server.close();server.closeAllConnections();}
});

test('Claude: text shown before a tool call stays in the finished reply',{skip:process.platform==='win32'},async()=>{
 const folder=mkdtempSync(join(tmpdir(),'owla-claude-parts-')),file=join(folder,'claude');
 writeFileSync(join(folder,'fake.mjs'),`import {createInterface} from 'node:readline';
const send=value=>process.stdout.write(JSON.stringify(value)+'\\n'),event=event=>send({type:'stream_event',parent_tool_use_id:null,event});
const say=text=>{event({type:'message_start'});event({type:'content_block_delta',delta:{type:'text_delta',text}});};
for await(const line of createInterface({input:process.stdin})){
 const message=JSON.parse(line);
 if(message.request_id==='owla-init')send({type:'control_response',response:{subtype:'success',request_id:'owla-init',response:{}}});
 else if(message.type==='user'){say('The answer is 42.');say('I also proposed the edit.');send({type:'result',subtype:'success',is_error:false,result:message.message.content[0].text==='other'?'Another text.':'I also proposed the edit.'});}
}`);
 writeFileSync(file,'#!/bin/sh\nexec "'+process.execPath+'" "'+join(folder,'fake.mjs')+'"\n',{mode:0o700});
 const bridge=new ClaudeBridge() as any;bridge.connect=async()=>{};bridge.executable=file;
 try{
  assert.equal((await bridge.run(turn())).text,'The answer is 42.\n\nI also proposed the edit.');
  assert.equal((await bridge.run({...turn(),text:'other'})).text,'Another text.','a result that was not streamed wins');
 }finally{bridge.disconnect();rmSync(folder,{recursive:true,force:true});}
});

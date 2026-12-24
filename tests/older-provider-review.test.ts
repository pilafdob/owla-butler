import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {runCli} from '../src/cli';
import {CodexBridge,friendlyError} from '../src/codex';
import {ClaudeBridge} from '../src/claude';
import {GeminiBridge} from '../src/gemini';
import {HermesBridge} from '../src/hermes';
import {OpencodeBridge} from '../src/opencode';
import {OpencodeAvailability} from '../src/opencode-availability';
import {ChatStreamReader,SiriBridge} from '../src/siri';
import type {ProviderModel,ToolSpec} from '../src/provider';
import {removeTempFolder} from './helpers/remove-temp';

const posix=process.platform==='win32'?'uses a shell script as the program':false;
const model=(id:string):ProviderModel=>({id,model:id,displayName:id,isDefault:true,defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low',description:''}]});
const tools:ToolSpec[]=[{type:'function',name:'read_note',description:'Read',inputSchema:{type:'object',properties:{}}}];
const turn=(extra:Record<string,unknown>={})=>({executable:'',cwd:tmpdir(),model:'m',effort:'low',instructions:'RULES',text:'Hi',images:[],tools,web:false,signal:new AbortController().signal,onText:()=>{},onActivity:()=>{},tool:async()=>'ok',...extra});
const child={stdin:{end:()=>{},write:()=>true},kill:()=>{},exitCode:0,signalCode:null};
/** Runs a turn and returns what was streamed and what was returned. */
async function reply(bridge:any,extra:Record<string,unknown>={}){
 let streamed='';
 const result=await bridge.run(turn({onText:(delta:string)=>{streamed+=delta;},...extra}));
 return {streamed,text:result.text};
}

function codex(onStart:(bridge:any,threadId:string,params:any)=>void){
 const bridge=new CodexBridge() as any;
 Object.assign(bridge,{connect:async()=>{},models:[model('m')],isolateTurn:async()=>{},readUsage:async()=>null,scheduleRest:()=>{},child,
  request:async(method:string,params:any)=>{
   if(method==='account/read')return {account:{type:'chatgpt',planType:'plus'}};
   if(method==='thread/start')return {thread:{id:'t'}};
   if(method==='turn/start'){setImmediate(()=>onStart(bridge,'t',params));return {turn:{id:'u'}};}
   return {};
  }});
 return bridge;
}
const finish=(bridge:any,threadId:string)=>bridge.receive({method:'turn/completed',params:{threadId,turn:{status:'completed'}}});

test('Codex: a second message of one reply starts a new paragraph',async()=>{
 const bridge=codex((bridge,threadId)=>{
  for(const [itemId,delta] of [['a','I will read '],['a','the note.'],['b','It says '],['b','hello.']])bridge.receive({method:'item/agentMessage/delta',params:{threadId,itemId,delta}});
  finish(bridge,threadId);
 });
 assert.deepEqual(await reply(bridge),{streamed:'I will read the note.\n\nIt says hello.',text:'I will read the note.\n\nIt says hello.'});
});

test('Codex: a model that refused reasoning settings still runs, without one',async()=>{
 let sent:any;
 const bridge=codex((bridge,threadId,params)=>{sent=params;bridge.receive({method:'item/agentMessage/delta',params:{threadId,delta:'ok'}});finish(bridge,threadId);});
 assert.equal((await reply(bridge,{effort:''})).text,'ok');
 assert.equal('effort' in sent,false);
 await assert.rejects(reply(bridge,{effort:'wild'}),/supported reasoning level/);
});

test('Codex: a tool error about a note named like a limit reaches the model unchanged',async()=>{
 const bridge=codex((bridge,threadId)=>bridge.receive({id:'call',method:'item/tool/call',params:{threadId,tool:'read_note',arguments:{}}}));
 let answer:any;
 bridge.reply=(_id:string,result:unknown)=>{answer=result;finish(bridge,'t');};
 await reply(bridge,{tool:async()=>{throw Error('No note at School/Usage limit 429.');}});
 assert.equal(answer.contentItems[0].text,'Error: No note at School/Usage limit 429.');
});

test('errors about a vault file or from Gemini are not shown as Codex errors',()=>{
 for(const text of ['Read School/Quota.md before proposing an edit.','Unauthorized access.pdf is no longer in the vault.','Gemini usage limit reached. Wait for your Antigravity quota to reset.'])
  assert.equal(friendlyError(Error(text)),text);
 assert.match(friendlyError(Error('HTTP 429')),/^Codex usage limit/);
});

function acp(Bridge:new()=>any,prompt:(bridge:any,emit:(update:unknown,sessionId?:string)=>void,sessionId:string)=>Promise<unknown>,beforeSession=async(_bridge:any,_emit:(update:unknown,sessionId?:string)=>void)=>{}){
 const bridge=new Bridge();
 let sessions=0;
 const emit=(update:unknown,sessionId=bridge.sessionId)=>bridge.handleStdout(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId,update}})+'\n');
 Object.assign(bridge,{connect:async()=>{},models:[model('m')],session:{variants:{},modelOption:'models',modeId:'default'},sessionUsed:true,sessionId:'old',scheduleRest:()=>{},prepareSpare:()=>{},readUsage:async()=>null,rememberConversation:()=>{},child,
  sendRpc:async(method:string)=>{
   if(method==='session/new'){await beforeSession(bridge,emit);return {sessionId:'s'+(++sessions),models:{availableModels:[{modelId:'m',name:'m'}]},modes:{currentModeId:'default'}};}
   if(method==='session/prompt')return prompt(bridge,emit,bridge.sessionId);
   return {};
  }});
 return bridge;
}
const say=(text:string)=>({sessionUpdate:'agent_message_chunk',content:{type:'text',text}});

for(const [name,Bridge] of [['Gemini',GeminiBridge],['Hermes',HermesBridge]] as [string,new()=>any][]){
 test(name+': late words of a stopped reply do not enter the next one',async()=>{
  const bridge=acp(Bridge,async(_bridge,emit)=>{emit(say('Fresh.'));return {stopReason:'end_turn'};},async(_bridge,emit)=>emit(say('stale words '),'old'));
  assert.deepEqual(await reply(bridge),{streamed:'Fresh.',text:'Fresh.'});
 });
 test(name+': text after a tool call starts a new paragraph',async()=>{
  const bridge=acp(Bridge,async(_bridge,emit)=>{
   emit(say('I will read it.'));emit({sessionUpdate:'tool_call',toolCallId:'1',title:'read_note'});emit({sessionUpdate:'tool_call_update',toolCallId:'1'});emit(say('It says '));emit(say('hello.'));
   return {stopReason:'end_turn'};
  });
  assert.deepEqual(await reply(bridge),{streamed:'I will read it.\n\nIt says hello.',text:'I will read it.\n\nIt says hello.'});
 });
}

test('Gemini: a used-up quota is reported as Gemini’s',async()=>{
 const bridge=acp(GeminiBridge,async()=>{throw Error('RESOURCE_EXHAUSTED: quota exceeded (429)');});
 await assert.rejects(reply(bridge),error=>{assert.match(friendlyError(error),/^Gemini usage limit reached/);return true;});
 assert.equal(bridge.exhaustion.exhausted,true);
});

test('Siri AI: a missing fm program is reported instead of raising an uncaught error',{skip:process.platform!=='linux'&&'needs a host without /usr/bin/fm'},async()=>{
 const bridge=new SiriBridge() as any;
 await assert.rejects(bridge.start(),/Siri AI/);
 assert.equal(bridge.running,false);
 assert.ok(ChatStreamReader);
});

test('a letter split between two output chunks survives',async()=>{
 const code="const b=Buffer.from('Größe');process.stdout.write(b.subarray(0,3));setTimeout(()=>process.stdout.write(b.subarray(3)),80)";
 assert.equal(await runCli(process.execPath,['-e',code],{timeout:10000,maxBuffer:1000}),'Größe');
});

test('OpenCode: a model that only refuses reasoning settings stays available',()=>{
 const availability=new OpencodeAvailability(),entry={...model('groq/a'),providerID:'groq'};
 assert.equal(availability.recordFailure(entry,'reasoning_effort is not supported with this model',null).kind,'effort');
 assert.equal(availability.available(entry),true);
 availability.recordFailure(entry,'Model not found',null);
 assert.equal(availability.available(entry),false);
});

test('OpenCode: a changed tool schema reaches the server',()=>{
 const folder=mkdtempSync(join(tmpdir(),'owla-opencode-schema-')),bridge=new OpencodeBridge() as any;
 mkdirSync(join(folder,'config','opencode'),{recursive:true});
 const spec=(property:string)=>[{type:'function',name:'read_note',description:'Read',inputSchema:{type:'object',properties:{[property]:{type:'string'}}}}];
 bridge.writeWorkspace(folder,spec('path'));bridge.writeWorkspace(folder,spec('heading'));
 assert.match(readFileSync(join(folder,'owla-tools.json'),'utf8'),/heading/);
});

const OPENCODE=(prompt:string)=>`
import {createServer} from 'node:http';
const port=Number(process.argv[process.argv.indexOf('--port')+1]);
if(process.argv.includes('--version')){console.log('2.2.7');process.exit(0);}
let events;const send=(type,data={})=>events.write('data: '+JSON.stringify({type,data:{sessionID:'s',...data}})+'\\n\\n');
createServer((req,res)=>{req.resume();req.on('end',()=>{
 const json=data=>{res.writeHead(200);res.end(JSON.stringify({data}));};
 if(req.url==='/api/event'){res.writeHead(200,{'content-type':'text/event-stream'});res.write(':\\n\\n');events=res;return;}
 if(req.url==='/api/model')return json([{id:'m',modelID:'m',providerID:'p',variants:[{id:'low'}]}]);
 if(req.url.endsWith('/prompt')){${prompt}return;}
 json({id:'s'});
});}).listen(port,'127.0.0.1');
`;
async function opencode(prompt:string,use:(bridge:any,options:Record<string,unknown>)=>Promise<void>){
 const folder=mkdtempSync(join(tmpdir(),'owla-opencode-review-')),server=join(folder,'server.mjs'),executable=join(folder,'opencode');
 writeFileSync(server,OPENCODE(prompt));
 writeFileSync(executable,'#!/bin/sh\nexec "'+process.execPath+'" "'+server+'" "$@"\n',{mode:0o700});
 const bridge=new OpencodeBridge() as any;
 try{await use(bridge,{executable,cwd:join(folder,'session'),model:'p/m'});}
 finally{bridge.disconnect();await bridge.closing;await removeTempFolder(folder);}
}

test('OpenCode: text after a tool call starts a new paragraph',{skip:posix},()=>opencode(
 "json({});send('session.text.delta',{delta:'I will read it.'});send('session.tool.input.started',{name:'owla_read_note'});send('session.text.delta',{delta:'It says '});send('session.text.delta',{delta:'hello.'});send('session.execution.succeeded');",
 async(bridge,options)=>assert.equal((await reply(bridge,options)).text,'I will read it.\n\nIt says hello.')));

test('OpenCode: Stop does not wait for a server that never accepts the message',{skip:posix},()=>opencode('',async(bridge,options)=>{
 const controller=new AbortController(),running=reply(bridge,{...options,signal:controller.signal});
 const outcome=running.then(()=>'answered',error=>String(error));
 for(const until=Date.now()+8000;!bridge.sessionId&&Date.now()<until;)await delay(20);
 await delay(200);controller.abort();
 assert.match(await Promise.race([outcome,delay(4000).then(()=>'still waiting')]),/Stopped/);
}));

test('Claude Code: a second message of one reply starts a new paragraph',{skip:posix},async()=>{
 const folder=mkdtempSync(join(tmpdir(),'owla-claude-review-')),executable=join(folder,'claude'),script=join(folder,'claude.mjs');
 writeFileSync(script,`
import {createInterface} from 'node:readline';
const send=value=>process.stdout.write(JSON.stringify(value)+'\\n');
const say=text=>send({type:'stream_event',parent_tool_use_id:null,event:{type:'content_block_delta',delta:{type:'text_delta',text}}});
const start=()=>send({type:'stream_event',parent_tool_use_id:null,event:{type:'message_start'}});
createInterface({input:process.stdin}).on('line',line=>{const message=JSON.parse(line);
 if(message.type==='control_request')send({type:'control_response',response:{subtype:'success',request_id:message.request_id,response:{}}});
 if(message.type==='user'){start();say('I will read it.');start();say('It says ');say('hello.');send({type:'result',subtype:'success',result:'It says hello.'});}
});`);
 writeFileSync(executable,'#!/bin/sh\nexec "'+process.execPath+'" "'+script+'" "$@"\n',{mode:0o700});
 const bridge=new ClaudeBridge() as any;
 Object.assign(bridge,{connect:async()=>{},executable});
 try{assert.equal((await reply(bridge)).streamed,'I will read it.\n\nIt says hello.');}
 finally{bridge.disconnect();await removeTempFolder(folder);}
});

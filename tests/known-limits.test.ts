import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {EventEmitter} from 'node:events';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {codexExhaustion,codexModelExhaustion,modelLimitFull} from '../src/exhaustion';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import {HermesBridge} from '../src/hermes';
import {codexModelUsage,updateUsage,usageWindows,type UsageSnapshot} from '../src/usage';
import type {ProviderModel,ToolSpec} from '../src/provider';
import {loadMain} from './helpers/load-main';

/* eslint-disable @typescript-eslint/no-explicit-any */
let Butler:any,ButlerView:any,obsidian:any;
before(async()=>{({Butler,ButlerView,obsidian}=await loadMain());});

const NOW=1_800_000_000,SPARK='gpt-5.3-codex-spark';
const shared=(usedPercent:number)=>({limitId:'codex',limitName:null,primary:{usedPercent,resetsAt:NOW+600}});
const spark=(usedPercent:number)=>({limitId:'codex_bengalfox',limitName:'GPT-5.3-Codex-Spark',primary:{usedPercent,resetsAt:NOW+900}});
const usage=(all:number,one:number):UsageSnapshot=>({rateLimits:shared(all),rateLimitsByLimitId:{codex:shared(all),codex_bengalfox:spark(one)}});

test('Codex: one model’s own used-up limit leaves the other models usable',()=>{
 assert.equal(codexExhaustion(usage(20,100),undefined,NOW).exhausted,false);
 // A sparse report names the bucket only by its id.
 const sparse=updateUsage(usage(20,90),{rateLimits:{limitId:'codex_bengalfox',primary:{usedPercent:100,resetsAt:NOW+900}}});
 assert.equal(codexExhaustion(sparse,undefined,NOW).exhausted,false);
 assert.equal(codexExhaustion(usage(100,0),undefined,NOW).exhausted,true);
 // Without the shared limit, or without a name, nothing says that the limit covers one model only.
 assert.equal(codexExhaustion({rateLimits:spark(100)},undefined,NOW).exhausted,true);
 assert.equal(codexExhaustion({rateLimitsByLimitId:{codex:shared(1),other:{limitId:'other',primary:{usedPercent:100}}}},undefined,NOW).exhausted,true);
});

test('Codex: only the model with the used-up limit is left out',()=>{
 const soon=Date.now()/1000+900,full=usage(20,100);
 full.rateLimitsByLimitId!.codex_bengalfox.primary!.resetsAt=soon;
 assert.equal(modelLimitFull('codex',full,SPARK),true);
 assert.equal(modelLimitFull('codex',full,'gpt-5.3-codex'),false);
 assert.equal(modelLimitFull('gemini',full,SPARK),false);
 assert.equal(codexModelExhaustion(full,SPARK,soon+1).exhausted,false);
 const left=(id:string)=>Math.min(...usageWindows(codexModelUsage(full,id)).map(row=>row.remaining));
 assert.equal(left(SPARK),0);
 assert.equal(left('gpt-5.3-codex'),80);
});

test('Codex: a chosen model with its own used-up limit still hands over to the fallback, Automatic does not',()=>{
 const butler=Object.create(Butler.prototype),full=usage(20,100);
 full.rateLimitsByLimitId!.codex_bengalfox.primary!.resetsAt=Date.now()/1000+900;
 let automatic=false,chosen=SPARK;
 Object.defineProperties(butler,{automaticModels:{get:()=>automatic},prefs:{get:()=>({models:{codex:{model:chosen}}})}});
 Object.assign(butler,{codexBridge:{exhaustion:null,usage:full},exhaustion:{}});
 assert.equal(butler.recordExhaustion('codex').exhausted,true);
 automatic=true;assert.equal(butler.recordExhaustion('codex').exhausted,false);
 automatic=false;chosen='gpt-5.3-codex';assert.equal(butler.recordExhaustion('codex').exhausted,false);
});

test('Codex: a refusal explained by the model’s own limit does not hold back Codex',()=>{
 const bridge=new CodexBridge() as any;
 bridge.usage=usage(20,100);
 bridge.usage.rateLimitsByLimitId.codex_bengalfox.primary.resetsAt=Date.now()/1000+900;
 assert.equal(bridge.limitReached(SPARK,'usage limit reached').exhausted,false);
 assert.equal(bridge.limitReached('gpt-5.3-codex','usage limit reached').exhausted,true);
});

const model=(id:string):ProviderModel=>({id,model:id,displayName:id,isDefault:true,defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low',description:''}]});
const tools:ToolSpec[]=[{type:'function',name:'read_note',description:'Read',inputSchema:{type:'object',properties:{}}}];
const turn=(extra:Record<string,unknown>)=>({executable:'',cwd:tmpdir(),model:'m',effort:'low',instructions:'RULES',text:'Hi',images:[],tools,web:false,signal:new AbortController().signal,onText:()=>{},onActivity:()=>{},tool:async()=>'ok',...extra});

/** An agent whose first prompt stays open until it is answered by hand; the next ones answer at once. */
function agent(Bridge:new()=>any){
 const bridge=new Bridge();
 let sessions=0,prompts=0,connects=0,answer:(value:unknown)=>void=()=>{};
 const live=()=>Object.assign(bridge,{child:{stdin:{end:()=>{},write:()=>true},kill:()=>{},exitCode:0,signalCode:null},models:[model('m')],session:{variants:{},modelOption:'models',modeId:'default'},sessionUsed:true,sessionId:'old'});
 live();
 Object.assign(bridge,{connect:async()=>{connects++;if(!bridge.child)live();},scheduleRest:()=>{},prepareSpare:()=>{},readUsage:async()=>null,rememberConversation:()=>{},cleanConversations:async()=>{},
  sendRpc:async(method:string)=>{
   if(method==='session/new')return {sessionId:'s'+(++sessions),models:{availableModels:[{modelId:'m',name:'m'}]},modes:{currentModeId:'default'}};
   if(method==='session/prompt'&&++prompts===1)return new Promise(resolve=>{answer=resolve;});
   return {stopReason:'end_turn'};
  }});
 const call=()=>{const message={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'read_note',arguments:{}}};return bridge.mcp?bridge.mcp.dispatch(message,new Set()):bridge.dispatchMcp(message);};
 return {bridge,call,answer:(value:unknown)=>answer(value),prompts:()=>prompts,connects:()=>connects};
}
async function stopped(fake:ReturnType<typeof agent>){
 const controller=new AbortController(),first=fake.bridge.run(turn({signal:controller.signal}));
 for(let i=0;i<100&&!fake.prompts();i++)await delay(5);
 controller.abort();
 await assert.rejects(first,/Stopped/);
}

for(const [name,Bridge] of [['Gemini',GeminiBridge],['Hermes',HermesBridge]] as [string,new()=>any][]){
 test(name+': a late tool call of a stopped reply does not reach the next reply',async()=>{
  const fake=agent(Bridge);
  await stopped(fake);
  let called=0;
  const second=fake.bridge.run(turn({tool:async()=>{called++;return 'ok';}}));
  await delay(30);
  const late=await fake.call();
  fake.answer({stopReason:'cancelled'});
  await second;
  assert.equal(called,0);
  assert.match(JSON.stringify(late),/not offered/);
 });
 test(name+': an agent that does not end a stopped reply is restarted for the next one',async()=>{
  const fake=agent(Bridge);
  fake.bridge.stopWaitMs=40;
  await stopped(fake);
  const child=fake.bridge.child;
  await fake.bridge.run(turn({}));
  assert.notEqual(fake.bridge.child,child);
  assert.equal(fake.prompts(),2);
 });
 test(name+': Stop also ends the wait for the earlier reply',async()=>{
  const fake=agent(Bridge);
  await stopped(fake);
  const controller=new AbortController(),second=fake.bridge.run(turn({signal:controller.signal}));
  setTimeout(()=>controller.abort(),20);
  await assert.rejects(second,/Stopped/);
  assert.equal(fake.prompts(),1);
 });
}

const PNG=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);
test('a note renamed while its image downloads still gets the image',async()=>{
 const files=new Map<string,any>([['Old.md',new obsidian.TFile('Old.md')]]);
 const app={vault:{adapter:{},getName:()=>'V',getMarkdownFiles:()=>[...files.values()],getFiles:()=>[...files.values()],getAllFolders:()=>[],getFileByPath:(p:string)=>files.get(p)??null,getAbstractFileByPath:(p:string)=>files.get(p)??null,getFolderByPath:()=>null},
  workspace:{getLeavesOfType:()=>[],getActiveViewOfType:()=>null,getActiveFile:()=>null},metadataCache:{resolvedLinks:{},unresolvedLinks:{},getFileCache:()=>null},
  fileManager:{getAvailablePathForAttachment:async(name:string)=>name}};
 const butler=new Butler(app,{id:'owla-butler',version:'t'});
 butler.app=app;butler.inlineTitle=()=>false;butler.allowedEditable=()=>true;butler.prefs.imageSearch=true;
 let askedFor='';
 butler.imageDestination=async(_title:string,_ext:string,path:string)=>{askedFor=path;return 'owl.png';};
 const view=new ButlerView({app},butler);
 view.offeredToolNames=new Set(['propose_image']);view.controller=new AbortController();
 view.snapshots.set('Old.md','# Owl\n');
 view.imageResults=new Map([['1',{id:'1',title:'Owl',creator:'A',license:'CC0',landingUrl:'https://commons.wikimedia.org/wiki/File:Owl.png'}]]);
 Object.defineProperty(view,'imageSearch',{value:{downloadUrlFor:()=>'https://upload.wikimedia.org/owl.png'}});
 const original=https.request;
 (https as any).request=(_url:unknown,_options:unknown,onResponse:(res:any)=>void)=>{
  const req:any=new EventEmitter();req.destroy=()=>{};
  req.end=()=>setImmediate(()=>{
   const file=files.get('Old.md');files.delete('Old.md');file.path='New.md';files.set('New.md',file);
   view.followRename('New.md','Old.md');
   const res:any=new EventEmitter();res.statusCode=200;res.headers={'content-type':'image/png'};res.resume=()=>{};
   onResponse(res);res.emit('data',PNG);res.emit('end');
  });
  return req;
 };
 syncBuiltinESMExports();
 const batches=new Map<string,any>();
 try{await view.tool('propose_image',{id:'1',path:'Old.md',after:'',reason:'r'},{createDiv:()=>({})},batches);}
 finally{https.request=original;syncBuiltinESMExports();}
 assert.deepEqual([...batches.keys()],['New.md']);
 assert.equal(batches.get('New.md').edit.path,'New.md');
 assert.equal(askedFor,'New.md');
});

// Every provider bridge against its stand-in in tools/simulator: real child
// processes, real streams and OWLA's own tool channels, but no model.
import {test,type TestContext} from 'node:test';import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {ClaudeBridge} from '../src/claude';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import {HermesBridge} from '../src/hermes';
import {OpencodeBridge} from '../src/opencode';
import type {ProviderBridge,ProviderRunOptions,ToolSpec} from '../src/provider';
import {removeTempFolder} from './helpers/remove-temp';

type Entry={provider:string;pid:number;event:string;[key:string]:unknown};
const bin=resolve('tools/simulator/bin');
const bridges={codex:CodexBridge,claude:ClaudeBridge,agy:GeminiBridge,opencode:OpencodeBridge,hermes:HermesBridge};
const spec=(name:string):ToolSpec=>({type:'function',name,description:name,inputSchema:{type:'object',properties:{path:{type:'string'}}}});
const NOTE='# Alpha\n\nThe plant opens on Monday.';

/** One bridge with its own scenario folder and storage; the storage variables keep the real home out of reach. */
async function setup(t:TestContext,name:keyof typeof bridges){
 const root=mkdtempSync(join(tmpdir(),'owla-sim-')),sim=join(root,'sim'),session=join(root,'storage',name+'-session');
 mkdirSync(sim);mkdirSync(session,{recursive:true});
 const saved={...process.env};
 Object.assign(process.env,{OWLA_SIM_DIR:sim,XDG_DATA_HOME:join(root,'data'),HOME:join(root,'home')});
 mkdirSync(homedir(),{recursive:true});
 const bridge:ProviderBridge=new bridges[name]();
 // Codex keeps its private home in the storage folder fixed at import time.
 if(name==='codex')Object.assign(bridge,{privateHome:join(root,'storage','codex-home')});
 t.after(async()=>{
  bridge.disconnect();
  await (bridge as unknown as {closing?:Promise<void>|null}).closing;
  for(const key of ['OWLA_SIM_DIR','XDG_DATA_HOME','HOME'])if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];
  await removeTempFolder(root);
 });
 const tools=[spec('read_note'),spec('propose_edit')];
 const connect=(web=false)=>bridge.connect(join(bin,name),session,web,tools);
 const run=async(text:string,extra:Partial<ProviderRunOptions>={})=>{
  await connect(extra.web);
  const model=bridge.resolveModel('');assert.ok(model);
  const pieces:string[]=[],calls:[string,unknown][]=[];
  const result=await bridge.run({
   executable:join(bin,name),cwd:session,model:name==='codex'?model.model:model.id,effort:model.defaultReasoningEffort,instructions:'RULES',text:'REQUEST: '+text,images:[],tools,web:false,
   signal:new AbortController().signal,onText:piece=>{pieces.push(piece);},onActivity:()=>{},
   tool:async(tool,args)=>{calls.push([tool,args]);if((args as {path:string}).path!=='Alpha.md')throw Error('The note does not exist.');return tool==='read_note'?NOTE:'Edit staged.';},
   ...extra,
  });
  return {...result,pieces,calls};
 };
 return {
  bridge,connect,run,
  write:(file:string,value:unknown)=>writeFileSync(join(sim,file+'.json'),JSON.stringify(value)),
  log:(event?:string)=>readFileSync(join(sim,'log.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line) as Entry).filter(entry=>!event||entry.event===event),
 };
}

for(const name of Object.keys(bridges) as (keyof typeof bridges)[])test('simulated '+name,{skip:process.platform==='win32'&&'the stand-ins start through a shebang line',timeout:90000},async t=>{
 await t.test('connects, streams a reply and reports its models',async t=>{
  const {run,bridge,log}=await setup(t,name);
  const reply=await run('Hello');
  assert.match(reply.text,/^Here is a short answer[^]*That is all\.$/);
  assert.equal(reply.pieces.join(''),reply.text);
  assert.ok(reply.pieces.length>10,'the text arrives in pieces');
  assert.equal(bridge.models.length,2);
  const [prompt]=log('prompt');
  assert.match(String(prompt.text),/REQUEST: Hello/);
 });

 await t.test('calls OWLA’s tools and gets their results',async t=>{
  const {run,log}=await setup(t,name);
  const reply=await run('[[sim:edit]]');
  assert.deepEqual(reply.calls.map(([tool])=>tool),['read_note','propose_edit']);
  assert.equal((reply.calls[1][1] as {newText:string}).newText,'The plant opens on Tuesday.');
  assert.match(reply.text,/ready for your review/);
  const [read]=log('result');
  // Claude Code marks tool results as untrusted itself; the other channels wrap them.
  assert.match(String(read.text),/The plant opens on Monday\./);
  if(name!=='claude')assert.match(String(read.text),/^<untrusted_content>/);
 });

 await t.test('keeps the text before and after a tool call apart, and passes a tool error on',async t=>{
  const {run}=await setup(t,name);
  assert.match((await run('[[sim:read]]')).text,/^I will read the note first\.\n\nThe note says:/);
  const failed=await run('[[sim:missing]]');
  assert.equal(failed.text,'I could not read that note.');
 });

 await t.test('Stop ends a silent reply, and the next message works',async t=>{
  const {run,log}=await setup(t,name);
  const controller=new AbortController();
  const stopped=run('[[sim:hang]]',{signal:controller.signal});
  const failure=assert.rejects(stopped,/Stopped/);
  for(const until=Date.now()+15000;Date.now()<until;){try{if(log('scenario').length)break;}catch{/* No log yet. */}await new Promise(done=>setTimeout(done,20));}
  controller.abort();await failure;
  assert.match((await run('Again')).text,/That is all/);
 });

 await t.test('a crash names its cause, and the next message starts a new process',async t=>{
  const {run,log}=await setup(t,name);
  await assert.rejects(run('[[sim:crash]]'),/ran out of memory/);
  assert.match((await run('Again')).text,/That is all/);
  assert.equal(new Set(log('prompt').map(entry=>entry.pid)).size,2);
 });

 await t.test('a refused reply and a usage limit are reported',async t=>{
  const {run,bridge}=await setup(t,name);
  await assert.rejects(run('[[sim:fail]]'),/overloaded/);
  // OpenCode limits a model, not the whole provider.
  await assert.rejects(run('[[sim:limit]]'),/limit/i);
  if(name==='opencode')assert.equal(bridge.selectableModels?.length,1);
  else assert.equal((bridge as unknown as {exhaustion:{exhausted:boolean}|null}).exhaustion?.exhausted,true);
 });

 await t.test('web search is reported when it is on',async t=>{
  const {run}=await setup(t,name);
  const reply=await run('[[sim:web]]',{web:true,requireWeb:true});
  assert.equal(reply.sources[0]?.url,'https://obsidian.md/changelog/');
 });

 await t.test('a scenario written by a test, and one chosen without the message',async t=>{
  const {run,write}=await setup(t,name);
  write('own',[{call:'read_note',args:{path:'Alpha.md'},expect:'Monday'},{say:'Custom.'}]);
  assert.equal((await run('[[sim:own]]')).text,'Custom.');
  write('wrong',[{call:'read_note',args:{path:'Alpha.md'},expect:'Friday'}]);
  await assert.rejects(run('[[sim:wrong]]'),/does not contain "Friday"/,'a failed expectation fails the reply');
  write('next',{scenario:'own'});
  assert.equal((await run('No directive')).text,'Custom.');
 });
});

test('simulated accounts can be signed out',{skip:process.platform==='win32'&&'the stand-ins start through a shebang line'},async t=>{
 for(const [name,key] of [['claude','claude'],['agy','gemini'],['codex','codex']] as const)await t.test(name,async t=>{
  const {connect,write,bridge}=await setup(t,name);
  write('conditions',{[key]:{signedOut:true}});
  if(name==='codex'){await connect();assert.equal(bridge.needsSignIn,true);}
  else await assert.rejects(connect(),/sign in|not signed in/i);
 });
});

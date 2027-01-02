// Smart Assist single-flight and provider startup races: an aborted request keeps the queue until its work has
// settled, and a start cancelled by disconnect() never writes config files or spawns a child.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {DEFAULTS} from '../src/core';
import type {ProviderBridge} from '../src/provider';
import {SmartAssist} from '../src/smart-assist';
import {OpencodeBridge} from '../src/opencode';
import {HermesBridge} from '../src/hermes';

const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
const target=(text:string)=>({bridge:{id:'codex',run:()=>({text})} as unknown as ProviderBridge,model:'small',effort:'low',executable:'',cwd:''});
const base={instructions:'Summarize',text:'note',maxChars:100};
const settings=()=>({...DEFAULTS,smartAssistProvider:'codex' as const});

test('an aborted request keeps the queue until its work has settled, but its caller returns at once',async()=>{
 const started:number[]=[];
 const release:(()=>void)[]=[];
 const assist=new SmartAssist({settings,supported:()=>false,
  resolve:async()=>{
   const index=started.push(started.length+1);
   // Work that ignores the abort, like a start still writing files before its cleanup runs.
   if(index===1)await new Promise<void>(resolve=>release.push(resolve));
   return target('answer '+index);
  }},'linux');
 const first=new AbortController();
 const one=assist.run('tldr',{...base,signal:first.signal});
 const two=assist.run('tldr',{...base,signal:new AbortController().signal});
 await tick();
 assert.deepEqual(started,[1]);
 first.abort();
 assert.equal(await one,null,'the caller gets the abort result immediately');
 await tick();await tick();
 assert.deepEqual(started,[1],'request 2 must not start while request 1 is still running');
 release[0]();
 assert.equal(await two,'answer 2');
 assert.deepEqual(started,[1,2]);
});

test('a timed out request also keeps the queue until its work has settled',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const started:number[]=[];
 const release:(()=>void)[]=[];
 const assist=new SmartAssist({settings,supported:()=>false,
  resolve:async()=>{
   const index=started.push(started.length+1);
   if(index===1)await new Promise<void>(resolve=>release.push(resolve));
   return target('answer '+index);
  }},'linux');
 const one=assist.run('tldr',{...base,signal:new AbortController().signal});
 await Promise.resolve();
 t.mock.timers.tick(45000);
 assert.equal(await one,null);
 const two=assist.run('tldr',{...base,signal:new AbortController().signal});
 await tick();
 assert.deepEqual(started,[1]);
 release[0]();
 assert.equal(await two,'answer 2');
});

test('a failing request still releases the queue',async()=>{
 let calls=0;
 const assist=new SmartAssist({settings,supported:()=>false,
  resolve:async()=>{if(++calls===1)throw Error('boom');return target('fine');}},'linux');
 assert.equal(await assist.run('tldr',{...base,signal:new AbortController().signal}),null);
 assert.equal(await assist.run('tldr',{...base,signal:new AbortController().signal}),'fine');
});

// A fake CLI that records every start that gets as far as spawning.
const spawnSource=(marker:string)=>`
import {writeFileSync} from 'node:fs';
if(process.argv.includes('--version')){console.log('opencode v2.2.7');process.exit(0);}
writeFileSync(${JSON.stringify(marker)},'spawned');
process.exit(0);
`;
function fakeCli(name:string,source:string,args=''){
 const root=mkdtempSync(join(tmpdir(),'owla-single-flight-'));
 const file=join(root,'fake.mjs'),executable=join(root,name),workdir=join(root,'session');
 mkdirSync(workdir,{recursive:true});
 writeFileSync(file,source);
 writeFileSync(executable,'#!/bin/sh\nexec "'+process.execPath+'" "'+file+'" '+args+' "$@"\n',{mode:0o700});chmodSync(executable,0o700);
 return {root,executable,workdir,cleanup:()=>rmSync(root,{recursive:true,force:true})};
}
type Internals=Record<string,unknown>;
const wrap=<T>(bridge:object,name:string,around:(original:(...args:unknown[])=>unknown,...args:unknown[])=>T)=>{
 const target=bridge as Internals,original=(target[name] as (...args:unknown[])=>unknown).bind(bridge);
 target[name]=(...args:unknown[])=>around(original,...args);
};

for(const stage of ['version probe','loopback endpoint','workspace write'] as const)
test('OpenCode: a disconnect during the '+stage+' spawns nothing',{timeout:20000},async()=>{
 if(process.platform==='win32')return;
 const root=mkdtempSync(join(tmpdir(),'owla-single-flight-marker-'));
 const marker=join(root,'spawned');
 const fake=fakeCli('opencode',spawnSource(marker));
 const bridge=new OpencodeBridge();
 try{
  if(stage==='version probe')wrap(bridge,'readVersion',async(original,...args)=>{const version=await original(...args);bridge.disconnect();return version;});
  // The endpoint is created after the disconnect: a cancelled start must not keep it.
  if(stage==='loopback endpoint')wrap(bridge,'ensureCallback',async original=>{bridge.disconnect();await original();});
  // The disconnect lands while the port is reserved, after the workspace was written.
  if(stage==='workspace write')wrap(bridge,'writeWorkspace',(original,...args)=>{original(...args);bridge.disconnect();});
  await assert.rejects(bridge.connect(fake.executable,fake.workdir,false,[]),/cancelled/);
  assert.equal(existsSync(marker),false,'no child may be spawned');
  assert.equal((bridge as unknown as Internals).child,null);
  assert.equal((bridge as unknown as Internals).callback,null,'no loopback endpoint may be left listening');
  if(stage!=='workspace write'){
   assert.equal(existsSync(join(fake.workdir,'owla-workspace.sha256')),false);
   assert.equal(existsSync(join(fake.workdir,'plugins')),false);
   assert.equal(existsSync(join(fake.workdir,'config','opencode','opencode.json')),false);
   assert.equal(existsSync(join(fake.workdir,'owla-tools.json')),false);
  }
 }finally{bridge.disconnect();fake.cleanup();rmSync(root,{recursive:true,force:true});}
});

const hermesSource=(marker:string)=>`
import {writeFileSync} from 'node:fs';
if(process.argv.includes('--version')){process.stdout.write('0.1.0\\n');process.exit(0);}
writeFileSync(${JSON.stringify(marker)},'spawned');
process.exit(0);
`;
for(const stage of ['loopback endpoint','private home write'] as const)
test('Hermes: a disconnect during the '+stage+' spawns nothing and writes no config',{timeout:20000},async()=>{
 if(process.platform==='win32')return;
 const root=mkdtempSync(join(tmpdir(),'owla-single-flight-marker-'));
 const marker=join(root,'spawned'),home=join(root,'private');
 const fake=fakeCli('hermes',hermesSource(marker));
 const bridge=new HermesBridge();
 let writes=0;
 try{
  wrap(bridge,'privateHomePath',()=>home);
  wrap(bridge,'ensurePrivateHome',()=>{writes++;if(stage==='private home write')bridge.disconnect();});
  if(stage==='loopback endpoint')wrap(bridge,'ensureCallback',async original=>{bridge.disconnect();await original();});
  else wrap(bridge,'ensureCallback',async()=>{});
  await assert.rejects(bridge.connect(fake.executable,fake.workdir),/cancelled/);
  assert.equal(existsSync(marker),false,'no child may be spawned');
  assert.equal((bridge as unknown as Internals).child,null);
  assert.equal((bridge as unknown as Internals).callback,null,'no loopback endpoint may be left listening');
  assert.equal(writes,stage==='loopback endpoint'?0:1,'a cancelled start must not write the private home');
  assert.equal(existsSync(home),false);
  assert.deepEqual(readdirSync(fake.workdir),[]);
 }finally{bridge.disconnect();fake.cleanup();rmSync(root,{recursive:true,force:true});}
});

test('Hermes: a disconnect while waiting for a closing process tree starts nothing',{timeout:20000},async()=>{
 if(process.platform==='win32')return;
 const root=mkdtempSync(join(tmpdir(),'owla-single-flight-marker-'));
 const marker=join(root,'spawned');
 const fake=fakeCli('hermes',hermesSource(marker));
 const bridge=new HermesBridge();
 let writes=0;
 try{
  wrap(bridge,'ensurePrivateHome',()=>{writes++;});
  wrap(bridge,'ensureCallback',async()=>{});
  (bridge as unknown as Internals).closing=new Promise<void>(resolve=>setTimeout(resolve,50));
  const connecting=bridge.connect(fake.executable,fake.workdir);
  bridge.disconnect();
  await assert.rejects(connecting,/cancelled/);
  assert.equal(existsSync(marker),false);
  assert.equal(writes,0);
 }finally{bridge.disconnect();fake.cleanup();rmSync(root,{recursive:true,force:true});}
});

test('work that never settles releases the queue 60 s after it started',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const started:number[]=[];
 const assist=new SmartAssist({settings,supported:()=>false,
  resolve:async()=>{const index=started.push(started.length+1);if(index===1)await new Promise<void>(()=>{});return target('answer '+index);}},'linux');
 const one=assist.run('tldr',{...base,signal:new AbortController().signal});
 await Promise.resolve();
 t.mock.timers.tick(45000);
 assert.equal(await one,null);
 const two=assist.run('tldr',{...base,signal:new AbortController().signal});
 await tick();
 assert.deepEqual(started,[1]);
 t.mock.timers.tick(15000);
 await tick();
 assert.deepEqual(started,[1,2]);
 assert.equal(await two,'answer 2');
});

test('watchdog releases hung work at 60 seconds and clears on settlement',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const timers=(await import('node:timers')).default;
 const start=t.mock.method(timers,'setTimeout'),clear=t.mock.method(timers,'clearTimeout');
 let calls=0;
 const assist=new SmartAssist({settings,supported:()=>false,resolve:async()=>{
  if(++calls===1)await new Promise(()=>{});
  return target('ok');
 }},'linux');
 const first=assist.run('tldr',{...base,signal:new AbortController().signal});
 await tick();
 t.mock.timers.tick(45000);
 assert.equal(await first,null);
 const next=assist.run('tldr',{...base,signal:new AbortController().signal});
 t.mock.timers.tick(14999);await tick();
 assert.equal(calls,1);
 t.mock.timers.tick(1);
 assert.equal(await next,'ok');
 const clocks=start.mock.calls.filter(call=>call.arguments[1]===60000);
 assert.equal(clocks.length,2);
 assert.ok(clear.mock.calls.some(call=>call.arguments[0]===clocks[1].result));
});

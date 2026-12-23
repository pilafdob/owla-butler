// A child's 'exit' event can arrive before its last stderr is read: Node only
// promises that on 'close'. Each fake CLI here provokes that order (certain on
// POSIX; on Windows it lost the cause for some providers and not others). It
// starts a helper that shares its stderr, exits, and the helper writes the
// cause only once the CLI is gone. No model turn, no provider contact.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {afterOutput} from '../src/cli';
import {ClaudeBridge} from '../src/claude';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import {HermesBridge} from '../src/hermes';
import {OpencodeBridge} from '../src/opencode';
import type {ProviderRunOptions} from '../src/provider';
import {removeTempFolder} from './helpers/remove-temp';

const WIN=process.platform==='win32';
const LATE=`
const pid=Number(process.argv[2]);
process.send('ready');process.disconnect();
const timer=setInterval(()=>{
 try{process.kill(pid,0);return;}catch{/* gone */}
 clearInterval(timer);
 process.stderr.write('late cause: config.rs\\n',()=>process.exit(0));
},5);
`;
const FAKE=`
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
const [version,mode,late,...args]=process.argv.slice(2);
if(args.includes('--version')){process.stdout.write(version+'\\n');process.exit(0);}
if(args.includes('auth')){process.stdout.write(JSON.stringify({loggedIn:true,authMethod:'claude.ai'})+'\\n');process.exit(0);}
const die=()=>{
 // On Windows OWLA's child is the cmd.exe that runs the shim, this process's parent.
 const helper=spawn(process.execPath,[late,String(process.platform==='win32'?process.ppid:process.pid)],{detached:true,stdio:['ignore','ignore','inherit','ipc']});
 helper.once('message',()=>process.exit(1));
};
if(mode==='turn'){
 // Claude Code: the connection check (no model) works, the turn dies.
 for await(const line of createInterface({input:process.stdin})){
  const message=JSON.parse(line);
  if(args.includes('--model')){die();break;}
  process.stdout.write(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:message.request_id,response:{models:[{value:'sonnet',displayName:'Sonnet'}],account:{}}}})+'\\n');
 }
}else die();
`;

function setup(name:string,version:string,mode='start'){
 const folder=mkdtempSync(join(tmpdir(),'owla-late-stderr-'));
 const fake=join(folder,'fake.mjs'),late=join(folder,'late.cjs'),cwd=join(folder,'session');
 mkdirSync(cwd);writeFileSync(fake,FAKE);writeFileSync(late,LATE);
 const file=join(folder,WIN?name+'.cmd':name);
 const command='"'+process.execPath+'" "'+fake+'" "'+version+'" '+mode+' "'+late+'"';
 writeFileSync(file,WIN?'@echo off\r\n'+command+' %*\r\n':'#!/bin/sh\nexec '+command+' "$@"\n',{mode:0o700});
 return {folder,file,cwd,cleanup:()=>removeTempFolder(folder)};
}
const tools=[{type:'function' as const,name:'read_note',description:'',inputSchema:{type:'object'}}];
const CAUSE=/late cause: config\.rs/;

test('Codex names a cause that arrives after its exit',{timeout:30000},async()=>{
 const {file,cwd,cleanup}=setup('codex','codex-cli 0.169.0');
 const bridge=new CodexBridge();
 try{
  await assert.rejects(bridge.connect(file,cwd),CAUSE);
  assert.match(bridge.status,CAUSE);
  assert.equal(bridge.running,false);
 }finally{bridge.disconnect();await cleanup();}
});

test('OpenCode names a cause that arrives after its exit',{timeout:30000},async()=>{
 const {file,cwd,cleanup}=setup('opencode','opencode v2.3.0');
 const bridge=new OpencodeBridge();
 try{
  await assert.rejects(bridge.connect(file,cwd,false,tools),CAUSE);
  assert.equal(bridge.running,false);
 }finally{bridge.disconnect();await cleanup();}
});

test('Gemini names a cause that arrives after its exit',{timeout:30000},async()=>{
 const {file,cwd,cleanup}=setup('agy','1.5.30');
 const bridge=new GeminiBridge(100);
 try{
  await assert.rejects(bridge.connect(file,cwd,false,tools),CAUSE);
  assert.equal(bridge.running,false);
 }finally{bridge.disconnect();await cleanup();}
});

test('Hermes names a cause that arrives after its exit',{timeout:30000,skip:WIN&&'the Hermes fakes are POSIX only'},async()=>{
 const {folder,file,cwd,cleanup}=setup('hermes','0.1.0');
 const bridge=new HermesBridge(100);
 Object.assign(bridge,{ensurePrivateHome:()=>{},ensureCallback:async()=>{},privateHomePath:()=>folder});
 try{
  await assert.rejects(bridge.connect(file,cwd,false,tools),CAUSE);
  assert.equal(bridge.running,false);
 }finally{bridge.disconnect();await cleanup();}
});

test('Claude Code names a cause that arrives after its exit, connecting and replying',{timeout:30000,skip:WIN&&'the Claude fakes are POSIX only'},async()=>{
 const connecting=setup('claude','2.1.322 (Claude Code)'),replying=setup('claude','2.1.322 (Claude Code)','turn');
 const first=new ClaudeBridge(),second=new ClaudeBridge();
 try{
  await assert.rejects(first.connect(connecting.file,connecting.cwd),CAUSE);
  const options:ProviderRunOptions={executable:replying.file,cwd:replying.cwd,model:'sonnet',effort:'default',instructions:'',text:'hi',images:[],web:false,
   signal:new AbortController().signal,onText:()=>{},onActivity:()=>{},tools,tool:async()=>''};
  await assert.rejects(second.run(options),CAUSE);
 }finally{first.disconnect();second.disconnect();await connecting.cleanup();await replying.cleanup();}
});

test('Codex keeps the cause of a crash while Obsidian is busy',{timeout:60000},async()=>{
 // The plain crash seen failing once on Windows: stderr, then exit. A blocked
 // event loop lets both arrive before either is handled.
 const folder=mkdtempSync(join(tmpdir(),'owla-busy-crash-'));
 const fake=join(folder,'fake.mjs'),file=join(folder,WIN?'codex.cmd':'codex');
 writeFileSync(fake,`if(process.argv.includes('--version')){process.stdout.write('codex-cli 0.169.0\\n');process.exit(0);}
process.stderr.write('late cause: config.rs\\n');setTimeout(()=>process.exit(1),20);`);
 const command='"'+process.execPath+'" "'+fake+'"';
 writeFileSync(file,WIN?'@echo off\r\n'+command+' %*\r\n':'#!/bin/sh\nexec '+command+' "$@"\n',{mode:0o700});
 const busy=setInterval(()=>{const until=Date.now()+150;while(Date.now()<until);},1);
 const lost:string[]=[];
 try{
  for(let run=0;run<8;run++){
   const bridge=new CodexBridge();
   await assert.rejects(bridge.connect(file,join(folder,'session')));
   if(!CAUSE.test(bridge.status))lost.push(bridge.status);
   bridge.disconnect();
  }
 }finally{clearInterval(busy);await removeTempFolder(folder);}
 assert.deepEqual(lost,[]);
});

test('the wait for the last output is bounded and ends once',async()=>{
 const child=new EventEmitter() as unknown as Parameters<typeof afterOutput>[0];
 let calls=0;
 // A process that the child started can hold the pipes: 'close' never comes.
 await new Promise<void>(resolve=>afterOutput(child,()=>{calls++;resolve();},20));
 child.emit('close');
 assert.equal(calls,1);
 afterOutput(child,()=>{calls++;},60_000);
 child.emit('close');child.emit('close');
 assert.equal(calls,2,'close ends the wait at once');
});

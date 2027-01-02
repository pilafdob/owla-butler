import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseSystemContext,probeSystemContext,startSystemContextProbe,systemContext} from '../src/siri-context';
import type {runCli} from '../src/cli';

test('only an integer in the supported system context range is trusted',()=>{
 for(const bad of ['','4095','65537','-8192','8192.5','8e3','8192 tokens','8192\n16384','NaN'])assert.equal(parseSystemContext(bad),4096);
 assert.equal(parseSystemContext(' 8192\n'),8192);
 assert.equal(parseSystemContext('65536'),65536);
});

test('the Swift probe builds once per OS release, with separate compile and execution deadlines',async t=>{
 const storage=mkdtempSync(join(process.cwd(),'test-siri-'));
 t.after(()=>rmSync(storage,{recursive:true,force:true}));
 const compiler=async()=>'/fake/swiftc';
 const commands:{file:string;timeout:number}[]=[];
 const fake:typeof runCli=async(file,args,{timeout})=>{
  commands.push({file,timeout});
  if(file===await compiler()){
   const source=readFileSync(args[0],'utf8');
   assert.match(source,/import FoundationModels/);
   assert.match(source,/SystemLanguageModel.default.contextSize/);
   writeFileSync(args[args.indexOf('-o')+1],'fake');
   return '';
  }
  return '8192\n';
 };
 for(const kernel of ['27.4.0','27.4.0','27.5.0'])assert.equal(await probeSystemContext(kernel,storage,compiler,fake),8192);
 assert.deepEqual(commands.map(c=>c.timeout),[60000,5000,5000,60000,5000]);
 assert.match(commands[1].file,/owla-context-\d+-27\.4\.0$/);
 assert.equal(commands[1].file,commands[2].file);
 assert.notEqual(commands[1].file,commands[4].file);
 const timeout=async()=>{throw Error('timed out');};
 assert.equal(await probeSystemContext('27.4.0',storage,compiler,timeout),4096);
 assert.equal(await probeSystemContext('27.6.0',storage,compiler,timeout),4096);
 assert.equal(await probeSystemContext('27.6.0',storage,async()=>null,fake),4096);
 assert.equal(commands.length,5);
});

test('the probe is macOS-only, shared while pending, and failures are cached per release',async()=>{
 let calls=0;
 const probe=async()=>{calls++;throw Error('compile failed');};
 for(const platform of ['linux','win32'] as const)await startSystemContextProbe(platform,'test',probe);
 assert.equal(calls,0);
 const start=()=>startSystemContextProbe('darwin','test',probe);
 await Promise.all([start(),start()]);
 await start();
 assert.equal(systemContext('test').size,4096);
 assert.equal(calls,1);
 await startSystemContextProbe('darwin','next',probe);
 assert.equal(calls,2);
});

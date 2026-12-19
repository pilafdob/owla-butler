import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,chmodSync,readFileSync,existsSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {OpencodeBridge} from '../src/opencode';
import {removeTempFolder} from './helpers/remove-temp';

const FAKE_SERVER=`
import {createServer} from 'node:http';
const args=process.argv.slice(2);
if(args.includes('--version')){console.log('opencode v2.2.7');process.exit(0);}
const port=Number(args[args.indexOf('--port')+1]);
const password=process.env.OPENCODE_SERVER_PASSWORD||'';
const clients=[];
const models=[{id:'free-model',modelID:'free-model',providerID:'opencode',name:'Free Model',type:'chat',enabled:true,
 capabilities:{tools:true,input:['text','image'],output:['text']},variants:[{id:'low'},{id:'high'}],
 cost:[{input:0,output:0,cache:{read:0,write:0}}],limit:{context:128000}}];
function send(event){for(const client of clients)client.write('data: '+JSON.stringify(event)+'\\n\\n');}
const server=createServer((req,res)=>{
 const auth=req.headers.authorization||'';\n const expected='Basic '+Buffer.from('opencode:'+password).toString('base64');
 if(auth!==expected){res.writeHead(401);res.end();return;}
 let body='';
 req.on('data',chunk=>body+=chunk);
 req.on('end',async()=>{
  const url=req.url||'';
  if(url==='/api/info'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({version:'2.2.7',pid:process.pid}));return;}
  if(url==='/api/model'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({location:{directory:'/tmp'},data:models}));return;}
  if(url==='/api/experimental/usage/limits'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({location:{directory:'/tmp'},data:{workspace:{id:'w',usageURL:'https://example.com'},go:{rolling:{percent:12,limited:true,resetsAt:1800000000000},weekly:{percent:0,limited:false,resetsAt:0},monthly:{percent:0,limited:false,resetsAt:0}},budgets:[]}}));return;}
  if(url==='/api/event'){res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'});clients.push(res);res.write('data: '+JSON.stringify({type:'server.connected'})+'\\n\\n');return;}
  if(url==='/api/session'&&req.method==='POST'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({data:{id:'ses_test',location:{directory:'/tmp'}}}));return;}
  if(url.startsWith('/api/session/')&&url.endsWith('/prompt')){
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({data:{id:'msg_1'}}));
   const prompt=JSON.parse(body).text;
   let toolResult='';
   try{
    const response=await fetch(process.env.OWLA_TOOL_ENDPOINT+'/tool',{method:'POST',
     headers:{'content-type':'application/json',authorization:'Bearer '+process.env.OWLA_TOOL_TOKEN},
     body:JSON.stringify({tool:'read_note',args:{path:'Note.md'}})});
    const payload=await response.json();
    toolResult=payload.error?('ERROR '+payload.error):String(payload.text);
    const forged=await fetch(process.env.OWLA_TOOL_ENDPOINT+'/tool',{method:'POST',
     headers:{'content-type':'application/json',authorization:'Bearer '+process.env.OWLA_TOOL_TOKEN},
     body:JSON.stringify({tool:'propose_edit',args:{}})});
    toolResult+=' | forged: '+((await forged.json()).error||'ACCEPTED');
    const wrong=await fetch(process.env.OWLA_TOOL_ENDPOINT+'/tool',{method:'POST',
     headers:{'content-type':'application/json',authorization:'Bearer wrong'},
     body:JSON.stringify({tool:'read_note',args:{}})});
    toolResult+=' | wrong token: '+wrong.status+' | prompt: '+prompt;
   }catch(error){toolResult='CALLBACK FAILED '+String(error);}
   setTimeout(()=>{
    send({type:'session.tool.input.started',data:{sessionID:'ses_test',assistantMessageID:'msg_2',id:'call_1',name:'owla_read_note'}});
    send({type:'session.text.delta',data:{sessionID:'ses_test',assistantMessageID:'msg_2',ordinal:0,delta:'Tool said: '+toolResult}});
    send({type:'session.execution.succeeded',data:{sessionID:'ses_test'}});
   },10);
   return;}
  if(url.startsWith('/api/session/')&&req.method==='DELETE'){res.writeHead(200,{'content-type':'application/json'});res.end('true');return;}
  res.writeHead(404);res.end();
 });
});
server.listen(port,'127.0.0.1',()=>console.log('server listening on http://127.0.0.1:'+port));
`;

test('the OpenCode bridge starts a private server, runs a turn and calls back into OWLA',async()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-opencode-bridge-'));
 const workdir=join(root,'session');
 mkdirSync(workdir,{recursive:true});
 const serverFile=join(root,'fake-opencode.mjs');
 writeFileSync(serverFile,FAKE_SERVER);
 const executable=join(root,process.platform==='win32'?'opencode.cmd':'opencode');
 if(process.platform==='win32')writeFileSync(executable,'@echo off\r\n\"'+process.execPath+'\" \"'+serverFile+'\" %*\r\n');
 else{writeFileSync(executable,'#!/bin/sh\nexec "'+process.execPath+'" "'+serverFile+'" "$@"\n',{mode:0o700});chmodSync(executable,0o700);}
 const bridge=new OpencodeBridge();
 const calls:{name:string;args:unknown}[]=[];
 const seen:string[]=[];
 try{
  writeFileSync(join(workdir,'opencode.json'),'{"plugins":["stale"]}');
  await bridge.connect(executable,workdir,true,[{type:'function',name:'read_note',description:'Read a note',inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path']}}]);
  assert.equal(bridge.models.length,1);
  assert.equal(bridge.models[0].id,'opencode/free-model');
  assert.match(bridge.version,/2\.2\.7/);
  // OWLA's config is the private global config; nothing is left for project discovery.
  assert.ok(existsSync(join(workdir,'config','opencode','opencode.json')));
  assert.equal(existsSync(join(workdir,'opencode.json')),false);
  assert.ok(existsSync(join(workdir,'plugins','owla','index.ts')));
  assert.ok(existsSync(join(workdir,'owla-tools.json')));
  assert.ok(existsSync(join(workdir,'owla-skills.json')));
  const tools=JSON.parse(readFileSync(join(workdir,'owla-tools.json'),'utf8'));
  assert.equal(tools[0].name,'read_note');
  const skills=JSON.parse(readFileSync(join(workdir,'owla-skills.json'),'utf8'));
  assert.ok(skills.some((skill:{id:string})=>skill.id==='owla-formatting'));
  const read=bridge.readUsage.bind(bridge);
  let refresh!:()=>void;
  bridge.readUsage=async timeout=>{await new Promise<void>(done=>{refresh=done;});return read(timeout);};
  const result=await bridge.run({
   executable,cwd:workdir,model:'opencode/free-model',effort:'low',instructions:'Read the note.',text:'Read Note.md',
   images:[],tools:[{type:'function',name:'read_note',description:'Read a note',inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path']}}],
   web:true,signal:new AbortController().signal,
   onText:delta=>seen.push(delta),
   onActivity:()=>{},
   tool:async(name,args)=>{calls.push({name,args});return 'Note body';}
  });
  assert.match(result.text,/Tool said: <untrusted_content>\s+Note body\s+<\/untrusted_content>/);
  // A valid token does not unlock tools that were not offered in this turn.
  assert.match(result.text,/forged: OWLA did not offer that tool/);
  assert.match(result.text,/wrong token: 401/);
  // OpenCode has no system field on this endpoint: the instructions must lead the prompt.
  assert.match(result.text,/prompt: OWLA INSTRUCTIONS [^\n]*\nRead the note\.\n\nRead Note\.md/);
  assert.equal(seen.length,1);
  assert.equal(calls.length,1);
  assert.equal(calls[0].name,'read_note');
  assert.deepEqual(calls[0].args,{path:'Note.md'});
  assert.equal(bridge.running,true);
  refresh();
  for(const until=Date.now()+5000;!bridge.usage&&Date.now()<until;)await new Promise(done=>setTimeout(done,20));
  assert.ok(bridge.usage);
  assert.equal(bridge.usage?.rateLimitsByLimitId?.['opencode-go-rolling']?.primary?.usedPercent,12);
  bridge.disconnect();
  assert.equal(bridge.running,false);
 }finally{
  bridge.disconnect();
   await (bridge as unknown as {closing:Promise<void>}).closing;
  await removeTempFolder(root);
 }
});

const REGION_SERVER=`
import {createServer} from 'node:http';
const args=process.argv.slice(2);
if(args.includes('--version')){console.log('opencode v2.2.7');process.exit(0);}
const port=Number(args[args.indexOf('--port')+1]);
const password=process.env.OPENCODE_SERVER_PASSWORD||'';
const clients=[];
const models=[
 {id:'glm-5.3',modelID:'glm-5.3',providerID:'opencode-go',name:'GLM-5.3',type:'chat',enabled:true,
  capabilities:{tools:true,input:['text'],output:['text']},variants:[{id:'low'},{id:'high'}],
  cost:[{input:1.4,output:4.4,cache:{read:0,write:0}}],limit:{context:1000000}},
 {id:'gpt-6-luna',modelID:'gpt-6-luna',providerID:'opencode-go',name:'GPT-6 Luna',type:'chat',enabled:true,
  capabilities:{tools:true,input:['text'],output:['text']},variants:[{id:'low'},{id:'high'}],
  cost:[{input:0.1,output:0.5,cache:{read:0,write:0}}],limit:{context:1000000}}];
let sessionModel='';
function send(event){for(const client of clients)client.write('data: '+JSON.stringify(event)+'\\n\\n');}
const server=createServer((req,res)=>{
 const auth=req.headers.authorization||'';
 const expected='Basic '+Buffer.from('opencode:'+password).toString('base64');
 if(auth!==expected){res.writeHead(401);res.end();return;}
 let body='';
 req.on('data',chunk=>body+=chunk);
 req.on('end',()=>{
  const url=req.url||'';
  if(url==='/api/info'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({version:'2.2.7',pid:process.pid}));return;}
  if(url==='/api/model'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({location:{directory:'/tmp'},data:models}));return;}
  if(url==='/api/experimental/usage/limits'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({data:{}}));return;}
  if(url==='/api/event'){res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'});clients.push(res);res.write('data: '+JSON.stringify({type:'server.connected'})+'\\n\\n');return;}
  if(url==='/api/session'&&req.method==='POST'){
   try{sessionModel=String(JSON.parse(body).model.id);}catch{sessionModel='';}
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({data:{id:'ses_test',location:{directory:'/tmp'}}}));return;}
  if(url.startsWith('/api/session/')&&url.endsWith('/prompt')){
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({data:{id:'msg_1'}}));
   setTimeout(()=>{
    if(sessionModel==='glm-5.3')
     send({type:'session.execution.failed',data:{sessionID:'ses_test',error:{message:'This OpenCode Go model is hosted outside Europe and the United States. Select Global at https://opencode.ai/console/org_00000000000000000000EXAMPLE/settings/privacy#regions to use it.'}}});
    else{
     send({type:'session.text.delta',data:{sessionID:'ses_test',assistantMessageID:'msg_2',ordinal:0,delta:'ok'}});
     send({type:'session.execution.succeeded',data:{sessionID:'ses_test'}});
    }
   },10);
   return;}
  if(url.startsWith('/api/session/')&&req.method==='DELETE'){res.writeHead(200,{'content-type':'application/json'});res.end('true');return;}
  res.writeHead(404);res.end();
 });
});
server.listen(port,'127.0.0.1',()=>console.log('server listening on http://127.0.0.1:'+port));
`;

test('a model refused for its hosting region is explained once and dropped from automatic offers',async()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-opencode-region-'));
 const workdir=join(root,'session');
 mkdirSync(workdir,{recursive:true});
 const serverFile=join(root,'fake-opencode-region.mjs');
 writeFileSync(serverFile,REGION_SERVER);
 const executable=join(root,process.platform==='win32'?'opencode.cmd':'opencode');
 if(process.platform==='win32')writeFileSync(executable,'@echo off\r\n\"'+process.execPath+'\" \"'+serverFile+'\" %*\r\n');
 else{writeFileSync(executable,'#!/bin/sh\nexec "'+process.execPath+'" "'+serverFile+'" "$@"\n',{mode:0o700});chmodSync(executable,0o700);}
 const bridge=new OpencodeBridge();
 const turn=(model:string)=>bridge.run({
  executable,cwd:workdir,model,effort:'low',instructions:'Answer.',text:'Hello',
  images:[],tools:[],web:false,signal:new AbortController().signal,
  onText:()=>{},onActivity:()=>{},tool:async()=>''});
 try{
  await bridge.connect(executable,workdir,true,[]);
  assert.equal(bridge.models.length,2);
  assert.equal(bridge.selectableModels.length,2);
  // The refusal is translated; the org-specific console link is not repeated.
  await assert.rejects(turn('opencode-go/glm-5.3'),/privacy regions setting does not allow/);
  assert.equal(bridge.isRegionRestricted('opencode-go/glm-5.3'),true);
  assert.deepEqual(bridge.selectableModels.map(model=>model.id),['opencode-go/gpt-6-luna']);
  // One refused model leaves OpenCode usable, so automatic selection can retry within it.
  assert.equal(bridge.exhaustion,null);
  assert.equal(bridge.lastFailure?.kind,'region');
  // The memory survives a reconnect, so automatic selection does not re-offer the model.
  bridge.disconnect('testing');
  await (bridge as unknown as {closing:Promise<void>}).closing;
  await bridge.connect(executable,workdir,true,[]);
  assert.equal(bridge.models.length,2);
  assert.deepEqual(bridge.selectableModels.map(model=>model.id),['opencode-go/gpt-6-luna']);
  // An explicit user choice still reaches the model and gets the friendly explanation.
  await assert.rejects(turn('opencode-go/glm-5.3'),/Choose another model/);
  // A model in an allowed region answers normally.
  const answer=await turn('opencode-go/gpt-6-luna');
  assert.match(answer.text,/ok/);
 }finally{
  bridge.disconnect();
  await (bridge as unknown as {closing:Promise<void>}).closing;
  await removeTempFolder(root);
 }
});

test('connect waits briefly while OpenCode 2.5 still answers with an empty model catalogue',async()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-opencode-empty-'));
 const workdir=join(root,'session');
 mkdirSync(workdir,{recursive:true});
 const serverFile=join(root,'fake-opencode.mjs');
 // The first two catalogue reads are empty, as a freshly started OpenCode 2.5 server answers.
 writeFileSync(serverFile,FAKE_SERVER.replace("if(url==='/api/model'){","if(url==='/api/model'&&(globalThis.reads=(globalThis.reads||0)+1)<3){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({location:{directory:'/tmp'},data:[]}));return;}\n  if(url==='/api/model'){"));
 const executable=join(root,process.platform==='win32'?'opencode.cmd':'opencode');
 if(process.platform==='win32')writeFileSync(executable,'@echo off\r\n"'+process.execPath+'" "'+serverFile+'" %*\r\n');
 else{writeFileSync(executable,'#!/bin/sh\nexec "'+process.execPath+'" "'+serverFile+'" "$@"\n',{mode:0o700});chmodSync(executable,0o700);}
 const bridge=new OpencodeBridge();
 try{
  await bridge.connect(executable,workdir,false,[]);
  assert.deepEqual(bridge.models.map(model=>model.id),['opencode/free-model']);
 }finally{
  bridge.disconnect();
  await (bridge as unknown as {closing:Promise<void>}).closing;
  // On Windows the fake server, started through a .cmd shim, can hold its session folder after cmd.exe exits.
  await removeTempFolder(root);
 }
});

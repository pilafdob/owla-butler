import {test} from 'node:test';import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {GEMINI_ACP_ARGS,GeminiBridge,agyDefaultDirectories,friendlyGeminiError,geminiInheritedInstructions,geminiPathInside,geminiPermissionDecision,geminiPromptText,geminiRpcErrorMessage,parseGeminiSession,privateHost} from '../src/gemini';
import {LoopbackMcpServer} from '../src/mcp-loopback';
import {PROVIDER_NAMES,prefixToolNames,toolName,type ToolSpec} from '../src/provider';
import {migrateSettings} from '../src/core';

const tools=new Set(['read_note','propose_edit','search_vault']);
const schemaDirectory='/home/u/.gemini/antigravity-cli/mcp/owla';
const options=[{optionId:'always',name:'Always allow',kind:'allow_always'},{optionId:'once',name:'Allow',kind:'allow_once'},{optionId:'no',name:'Deny',kind:'reject_once'},{optionId:'never',name:'Always deny',kind:'reject_always'}];
const decide=(toolCall:Record<string,unknown>,web=false,opts:unknown[]=options)=>geminiPermissionDecision({sessionId:'s',toolCall,options:opts},{tools,web,schemaDirectory,platform:'linux'});
const allowed=(decision:ReturnType<typeof decide>)=>decision.allow&&decision.outcome.optionId==='once';
const declined=(decision:ReturnType<typeof decide>)=>!decision.allow&&decision.outcome.optionId==='no';

test('Gemini: OWLA approves only its own offered MCP tools, once',()=>{
 assert.ok(allowed(decide({toolCallId:'1',title:'call_mcp_tool',kind:'other',rawInput:{ServerName:'owla',ToolName:'read_note',Arguments:{path:'a.md'}}})));
 assert.ok(allowed(decide({toolCallId:'1',title:'mcp_owla_propose_edit',kind:'other'})));
 assert.ok(allowed(decide({toolCallId:'1',title:'owla/search_vault'})));
 // Another server, a tool not offered this turn, or a name only mentioned in a longer title.
 assert.ok(declined(decide({toolCallId:'1',title:'call_mcp_tool',kind:'other',rawInput:{ServerName:'github',ToolName:'read_note'}})));
 assert.ok(declined(decide({toolCallId:'1',title:'call_mcp_tool',kind:'other',rawInput:{ServerName:'owla',ToolName:'export_pdf'}})));
 assert.ok(declined(decide({toolCallId:'1',title:'Run mcp_owla_read_note via curl',kind:'other'})));
 // A command or an edit is never approved, even when its title looks like an OWLA tool.
 assert.ok(declined(decide({toolCallId:'1',title:'mcp_owla_read_note',kind:'execute'})));
 // The shape agy 1.5.30 sends for an MCP call (recorded live on Windows): kind "execute".
 const liveMcp=(server:string,tool:string,extra:Record<string,unknown>={})=>({sessionUpdate:'tool_call',toolCallId:'c',name:'call_mcp_tool',args:{Arguments:{path:'a.md'},ServerName:server,ToolName:tool},status:'pending',kind:'execute',title:'MCP Tool '+tool,rawInput:{Arguments:{path:'a.md'},ServerName:server,ToolName:tool},...extra});
 assert.ok(allowed(decide(liveMcp('owla','read_note'))));
 assert.ok(declined(decide(liveMcp('github','read_note'))));
 assert.ok(declined(decide(liveMcp('owla','export_pdf'))));
 assert.ok(declined(decide({...liveMcp('owla','read_note'),name:'run_command',title:'Run read_note'})));
 assert.ok(declined(decide({toolCallId:'1',title:'MCP Tool read_note',kind:'execute',rawInput:{command:'curl x'}})));
 assert.ok(declined(decide({toolCallId:'1',title:'mcp_owla_read_note',kind:'edit'})));
 assert.ok(declined(decide({toolCallId:'1',title:'rm -rf ~',kind:'execute',rawInput:{command:'rm -rf ~'}})));
 assert.ok(declined(decide({toolCallId:'1',title:'Edit Note.md',kind:'edit',locations:[{path:'/vault/Note.md'}]})));
});

test('Gemini: never answers "always", and cancels when no one-time option exists',()=>{
 const onlyAlways=[{optionId:'always',name:'Always allow',kind:'allow_always'},{optionId:'never',name:'Always deny',kind:'reject_always'}];
 const decision=decide({toolCallId:'1',title:'mcp_owla_read_note',kind:'other'},false,onlyAlways);
 assert.equal(decision.allow,false);
 assert.deepEqual(decision.outcome,{outcome:'cancelled'});
 assert.deepEqual(decide({toolCallId:'1',title:'x',kind:'execute'},false,[]).outcome,{outcome:'cancelled'});
});

test('Gemini: web reads follow the web-search setting and never reach this computer',()=>{
 const fetchCall=(url:string)=>({toolCallId:'1',title:'Read '+url,kind:'fetch',rawInput:{Url:url}});
 assert.ok(declined(decide(fetchCall('https://example.com/a'),false)));
 assert.ok(allowed(decide(fetchCall('https://example.com/a'),true)));
 for(const url of ['http://127.0.0.1:4000/mcp','http://localhost/x','http://[::1]/','http://192.168.1.4/','http://10.0.0.1/','http://intranet/','http://printer.local/'])
  assert.ok(declined(decide(fetchCall(url),true)),url);
 assert.ok(declined(decide({toolCallId:'1',title:'Read page',kind:'fetch'},true)),'no address named');
 assert.equal(privateHost('example.com'),false);
});

test('Gemini: only Antigravity\'s cached schemas of OWLA\'s server may be read',()=>{
 const read=(path:string)=>({toolCallId:'1',title:'Read file',kind:'read',locations:[{path}]});
 assert.ok(allowed(decide(read(schemaDirectory+'/read_note.json'))));
 assert.ok(declined(decide(read(schemaDirectory+'/../github/tool.json'))));
 assert.ok(declined(decide(read('/home/u/.gemini/antigravity-cli/mcp/owla-evil/x.json'))));
 assert.ok(declined(decide(read('/home/u/vault/Private.md'))));
 assert.ok(declined(decide({toolCallId:'1',title:'Read file',kind:'read',locations:[{path:schemaDirectory+'/a.json'},{path:'/etc/passwd'}]})));
 assert.equal(geminiPathInside('C:\\Users\\u\\.gemini\\antigravity-cli\\mcp\\owla\\a.json','C:\\Users\\U\\.gemini\\antigravity-cli\\mcp\\owla','win32'),true);
 assert.equal(geminiPathInside('relative/a.json',schemaDirectory,'linux'),false);
});

test('Gemini: session parsing reads models, modes and thinking levels in both ACP shapes',()=>{
 const flat=parseGeminiSession({sessionId:'s',modes:{currentModeId:'auto',availableModes:[{id:'default'},{id:'auto'}]},
  models:{currentModelId:'b',availableModels:[{modelId:'a',name:'A'},{modelId:'b',name:'B',description:'Fast'},{modelId:'a',name:'dup'}]},
  configOptions:[{id:'thought_level',type:'select',options:[{value:'low',name:'Low'},{value:'high',name:'High'}]}]});
 assert.deepEqual(flat.models.map(model=>[model.id,model.isDefault]),[['a',false],['b',true]]);
 assert.equal(flat.modelOption,'models');
 assert.equal(flat.modeId,'auto');
 assert.deepEqual(flat.models[0].supportedReasoningEfforts.map(item=>item.reasoningEffort),['default','low','high']);
 const grouped=parseGeminiSession({configOptions:[
  {id:'model',type:'select',currentValue:'m2',options:[{group:'g',name:'Gemini',options:[{value:'m1',name:'One'},{value:'m2',name:'Two'}]}]},
  {id:'mode',type:'select',currentValue:'default',options:[{value:'default'},{value:'auto'}]}]});
 assert.deepEqual(grouped.models.map(model=>[model.id,model.isDefault]),[['m1',false],['m2',true]]);
 assert.equal(grouped.modelOption,'config');
 assert.equal(grouped.modeId,'default');
 assert.equal(grouped.effortOption,false);
 assert.deepEqual(parseGeminiSession(null).models,[]);
});

test('Gemini: refuses session folders that would inherit Antigravity rules or settings',()=>{
 // The function compares canonical paths; macOS's tmpdir is a symlink into /private.
 const home=realpathSync.native(mkdtempSync(join(tmpdir(),'owla-gemini-home-')));
 try{
  const session=join(home,'shared','vault','.obsidian','plugins','owla','gemini-session');
  mkdirSync(session,{recursive:true});
  assert.deepEqual(geminiInheritedInstructions(session,home),[]);
  writeFileSync(join(home,'GEMINI.md'),'user rules');
  assert.deepEqual(geminiInheritedInstructions(session,home),[],'files at the home directory are the user\'s own');
  writeFileSync(join(home,'shared','AGENTS.md'),'shared rules');
  mkdirSync(join(home,'shared','vault','.agents','rules'),{recursive:true});
  writeFileSync(join(home,'shared','vault','.agents','rules','x.md'),'---\ntrigger: always_on\n---\n');
  mkdirSync(join(session,'.agents'),{recursive:true});
  writeFileSync(join(session,'.agents','mcp_config.json'),'{}');
  const found=geminiInheritedInstructions(session,home).map(path=>path.slice(home.length+1).replace(/\\/g,'/')).sort();
  assert.deepEqual(found,['shared/AGENTS.md','shared/vault/.agents/rules/x.md','shared/vault/.obsidian/plugins/owla/gemini-session/.agents/mcp_config.json']);
 }finally{rmSync(home,{recursive:true,force:true});}
});

test('Gemini: names, tool names, flags, errors and settings migration',()=>{
 assert.equal(PROVIDER_NAMES.gemini,'Gemini');
 assert.equal(toolName('gemini','read_note'),'read_note');
 assert.equal(prefixToolNames('Use read_note first.','gemini'),'Use read_note first.');
 // Documented `agy acp` flags only: no undocumented data-dir or endpoint overrides, never skip permissions.
 assert.deepEqual([...GEMINI_ACP_ARGS],['acp','--sandbox','--disable-telemetry']);
 assert.ok(agyDefaultDirectories('win32','C:\\Users\\u',{LOCALAPPDATA:'C:\\Users\\u\\AppData\\Local'}).includes('C:\\Users\\u\\AppData\\Local\\agy\\bin'));
 assert.ok(agyDefaultDirectories('darwin','/Users/u',{}).includes('/Users/u/.local/bin'));
 assert.match(friendlyGeminiError(Error('Authentication required')),/Sign in to Antigravity/);
 assert.match(friendlyGeminiError(Error('429 RESOURCE_EXHAUSTED')),/usage limit/);
 assert.match(friendlyGeminiError(Error('403: The service has been disabled for a Terms of Service violation')),/refused this account/);
 assert.equal(geminiRpcErrorMessage({code:-32603,message:'Internal error',data:{details:'quota exceeded'}}),'quota exceeded');
 const prompt=geminiPromptText('Be brief.','Hello');
 assert.ok(prompt.startsWith('OWLA INSTRUCTIONS'));
 assert.ok(prompt.endsWith('\n\nHello'));
 assert.match(prompt,/MCP server named "owla"/);
 const settings=migrateSettings({schemaVersion:3,provider:'gemini',geminiConnected:true,geminiExecutable:'/x/agy',models:{gemini:{model:'gemini-pro',reasoning:'high'}}});
 assert.equal(settings.provider,'gemini');
 assert.equal(settings.geminiConnected,true);
 assert.equal(settings.geminiExecutable,'/x/agy');
 assert.deepEqual(settings.models.gemini,{model:'gemini-pro',reasoning:'high'});
 assert.equal(migrateSettings({schemaVersion:3}).enabledProviders.gemini,true);
});

test('Gemini: the loopback MCP server requires its token and serves only offered tools',async()=>{
 const server=new LoopbackMcpServer('owla','Gemini disconnected.');
 const specs:ToolSpec[]=[{type:'function',name:'read_note',description:'Read',inputSchema:{type:'object',properties:{}}}];
 const calls:string[]=[];
 server.setTools(specs,async name=>{calls.push(name);return 'note text';});
 await server.start();
 const post=(body:unknown,auth=server.authorization)=>fetch(server.url,{method:'POST',headers:{'content-type':'application/json',authorization:auth},body:JSON.stringify(body)});
 try{
  assert.equal((await post({jsonrpc:'2.0',id:1,method:'tools/list'},'Bearer wrong')).status,401);
  assert.deepEqual((await (await post({jsonrpc:'2.0',id:1,method:'tools/list'})).json()).result.tools.map((tool:{name:string})=>tool.name),['read_note']);
  assert.equal((await (await post({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'read_note',arguments:{}}})).json()).result.content[0].text,'<untrusted_content>\nnote text\n</untrusted_content>');
  assert.equal((await (await post({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'run_shell',arguments:{}}})).json()).error.code,-32602);
  server.clearTools();
  assert.equal((await (await post({jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'read_note',arguments:{}}})).json()).error.code,-32602);
  assert.deepEqual(calls,['read_note']);
 }finally{server.stop();}
 assert.equal(server.running,false);
});

// A fake `agy` (tests/fixtures/fake-agy.mjs) speaking ACP over stdio.
function fakeAgy(scenario:Record<string,unknown>){
 const folder=mkdtempSync(join(tmpdir(),'owla-fake-agy-')),fixture=resolve('tests/fixtures/fake-agy.mjs');
 writeFileSync(join(folder,'scenario.json'),JSON.stringify(scenario));
 let file:string;
 if(process.platform==='win32'){file=join(folder,'agy.cmd');writeFileSync(file,'@echo off\r\n"'+process.execPath+'" "'+fixture+'" "'+folder+'" %*\r\n');}
 else{file=join(folder,'agy');writeFileSync(file,'#!/bin/sh\nexec "'+process.execPath+'" "'+fixture+'" "'+folder+'" "$@"\n',{mode:0o700});}
 const lines=(name:string)=>existsSync(join(folder,name))?readFileSync(join(folder,name),'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)):[];
 const bridge=new GeminiBridge();
 const cwd=join(folder,'gemini-session');
 const cleanup=async()=>{bridge.disconnect();await (bridge as unknown as {closing:Promise<void>|null}).closing;rmSync(folder,{recursive:true,force:true});};
 return {file,cwd,bridge,lines,cleanup};
}
const specs:ToolSpec[]=['read_note','propose_edit'].map(name=>({type:'function',name,description:name,inputSchema:{type:'object',properties:{}}}));
const runOptions=(fake:ReturnType<typeof fakeAgy>,extra:Record<string,unknown>={})=>{
 const text:string[]=[],activity:string[]=[],calls:string[]=[];
 return {text,activity,calls,options:{executable:fake.file,cwd:fake.cwd,model:'gemini-flash',effort:'high',instructions:'Be brief.',text:'Summarize',images:[],tools:specs,web:false,signal:new AbortController().signal,
  onText:(delta:string)=>text.push(delta),onActivity:(line:string)=>activity.push(line),tool:async(name:string)=>{calls.push(name);return 'tool says hi';},...extra}};
};

test('Gemini bridge: runs agy acp in Default mode, serves OWLA tools over MCP and declines everything else',{skip:process.platform==='win32'&&'cmd shim quoting is covered by the Windows suites'},async()=>{
 const fake=fakeAgy({mode:'auto',reply:'All done here.',callTool:'read_note',permissions:[
  {toolCall:{toolCallId:'p1',title:'call_mcp_tool',kind:'other',rawInput:{ServerName:'owla',ToolName:'read_note'}}},
  {toolCall:{toolCallId:'p2',title:'cat ~/.ssh/id_rsa',kind:'execute',rawInput:{command:'cat ~/.ssh/id_rsa'}}},
  {toolCall:{toolCallId:'p3',title:'Edit Note.md',kind:'edit',locations:[{path:'/vault/Note.md'}]}},
 ]});
 try{
  const run=runOptions(fake);
  const result=await fake.bridge.run(run.options as never);
  assert.equal(result.text,'All done here.');
  assert.equal(run.text.join(''),'All done here.');
  assert.deepEqual(run.calls,['read_note']);
  assert.match(fake.lines('tool.jsonl')[0],/tool says hi/);
  assert.deepEqual(fake.lines('permissions.jsonl')[0],[{outcome:'selected',optionId:'once'},{outcome:'selected',optionId:'no'},{outcome:'selected',optionId:'no'}]);
  assert.ok(run.activity.some(line=>line.startsWith('Declined: Antigravity terminal commands')));
  assert.deepEqual(fake.lines('spawns.jsonl').map((argv:string[])=>argv[0]),['--version','acp']);
  assert.deepEqual(fake.lines('spawns.jsonl')[1],[...GEMINI_ACP_ARGS]);
  const requests=fake.lines('requests.jsonl') as {method:string;params:Record<string,unknown>}[];
  const methods=requests.map(item=>item.method);
  assert.ok(methods.indexOf('session/set_mode')>methods.indexOf('session/new'));
  assert.ok(methods.indexOf('session/set_mode')<methods.indexOf('session/prompt'));
  assert.equal(requests.find(item=>item.method==='session/set_mode')!.params.modeId,'default');
  assert.equal(requests.find(item=>item.method==='session/set_model')!.params.modelId,'gemini-flash');
  assert.deepEqual(requests.find(item=>item.method==='session/set_config_option')!.params,{sessionId:'s1',configId:'thought_level',value:'high'});
  const created=requests.find(item=>item.method==='session/new')!.params as {mcpServers:{type:string;name:string;url:string;headers:{name:string;value:string}[]}[]};
  assert.equal(created.mcpServers.length,1);
  assert.equal(created.mcpServers[0].type,'http');
  assert.equal(created.mcpServers[0].name,'owla');
  assert.match(created.mcpServers[0].url,/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
  const prompt=requests.find(item=>item.method==='session/prompt')!.params as {prompt:{type:string;text:string}[]};
  assert.ok(prompt.prompt[0].text.startsWith('OWLA INSTRUCTIONS'));
  assert.equal(fake.bridge.running,false,'the bridge rests after the reply');
 }finally{await fake.cleanup();}
});

test('Gemini bridge: refuses to run when Default mode cannot be set',{skip:process.platform==='win32'&&'cmd shim quoting is covered by the Windows suites'},async()=>{
 const fake=fakeAgy({mode:'auto',refuseMode:true});
 try{
  await assert.rejects(fake.bridge.connect(fake.file,fake.cwd,false,specs),/Default mode/);
  assert.equal(fake.bridge.ready,false);
  assert.ok(!fake.lines('requests.jsonl').some((item:{method:string})=>item.method==='session/prompt'));
 }finally{await fake.cleanup();}
});

test('Gemini bridge: a missing sign-in asks the user to sign in with agy',{skip:process.platform==='win32'&&'cmd shim quoting is covered by the Windows suites'},async()=>{
 const fake=fakeAgy({auth:false});
 try{
  await assert.rejects(fake.bridge.connect(fake.file,fake.cwd,false,specs),/Sign in to Antigravity/);
  assert.equal(fake.bridge.needsSignIn,true);
  await assert.rejects(fake.bridge.signIn(),/Sign in to Antigravity/);
 }finally{await fake.cleanup();}
});

test('Gemini bridge: a quota error marks Gemini exhausted for automatic fallback',{skip:process.platform==='win32'&&'cmd shim quoting is covered by the Windows suites'},async()=>{
 const fake=fakeAgy({mode:'default',error:'429 RESOURCE_EXHAUSTED: quota exceeded'});
 try{
  const run=runOptions(fake);
  await assert.rejects(fake.bridge.run(run.options as never),/quota/);
  assert.equal(fake.bridge.exhaustion?.exhausted,true);
  assert.equal(fake.bridge.exhaustion?.provider,'gemini');
  assert.ok(!fake.lines('requests.jsonl').some((item:{method:string})=>item.method==='session/set_mode'),'already in Default mode');
 }finally{await fake.cleanup();}
});

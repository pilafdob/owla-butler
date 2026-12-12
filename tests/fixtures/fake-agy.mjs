// A stand-in for `agy acp` used by tests/gemini.test.ts. It never contacts a
// model. Usage: node fake-agy.mjs <scenario-dir> <agy arguments...>
//
// <scenario-dir>/scenario.json:
//   {"auth": true, "mode": "auto", "refuseMode": false, "reply": "text",
//    "permissions": [{toolCall, expect: "allow"|"reject"}], "callTool": "read_note"}
// Every request is appended to <scenario-dir>/requests.jsonl, the argv to spawns.jsonl.
import {appendFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

const folder=process.argv[2];
const scenario=JSON.parse(readFileSync(join(folder,'scenario.json'),'utf8'));
appendFileSync(join(folder,'spawns.jsonl'),JSON.stringify(process.argv.slice(3))+'\n');
if(process.argv[3]==='--version'){process.stdout.write('1.5.30\n');process.exit(0);}
const SESSION='0a1b2c3d-1111-4222-8333-444455556666';
// `agy conversations clean [--dry-run|--yes] <id>`, shaped like agy 1.5.30's output.
if(process.argv[3]==='conversations'){
 const id=process.argv[process.argv.length-1];
 if(id!==SESSION||scenario.conversationGone){process.stderr.write('Error: conversation "'+id+'" not found\n');process.exit(1);}
 if(process.argv.includes('--dry-run')){process.stdout.write('Matched 1 conversation(s) to delete (480.0 KB on disk):\n  ID  SIZE\n  '+id+'  480.0 KB\n\nDry run only; no changes made.\n');process.exit(0);}
 appendFileSync(join(folder,'cleaned.jsonl'),JSON.stringify(id)+'\n');process.exit(0);
}
// `agy usage --json`, recorded live from agy 1.5.30.
if(process.argv[3]==='usage'){
 process.stdout.write(JSON.stringify({status:'SUCCESS',command:{name:'usage',data:{groups:[{name:'Gemini Models',buckets:[{id:'gemini-weekly',name:'Weekly Limit Remaining',window:'weekly',remaining_fraction:scenario.remaining??0.75,reset_time:'2026-12-19T12:24:38Z'}]}]}}})+'\n');process.exit(0);
}

const send=message=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');
let nextId=1000;const waiting=new Map();
const ask=(method,params)=>new Promise(resolve=>{const id=nextId++;waiting.set(id,resolve);send({id,method,params});});
let mcp=null;let mode=scenario.mode??'auto';
const update=(sessionId,body)=>send({method:'session/update',params:{sessionId,update:body}});

async function prompt(id,params){
 const sessionId=params.sessionId;
 const answers=[];
 for(const item of scenario.permissions??[]){
  const result=await ask('session/request_permission',{sessionId,toolCall:item.toolCall,options:[
   {optionId:'always',name:'Always allow',kind:'allow_always'},
   {optionId:'once',name:'Allow',kind:'allow_once'},
   {optionId:'no',name:'Deny',kind:'reject_once'},
  ]});
  answers.push(result.outcome);
 }
 appendFileSync(join(folder,'permissions.jsonl'),JSON.stringify(answers)+'\n');
 let toolText='';
 if(scenario.callTool&&mcp){
  const headers={'content-type':'application/json'};
  for(const header of mcp.headers??[])headers[header.name]=header.value;
  const response=await fetch(mcp.url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:scenario.callTool,arguments:{path:'Note.md'}}})});
  const body=await response.json();
  toolText=body.result?.content?.[0]?.text??JSON.stringify(body.error);
  update(sessionId,{sessionUpdate:'tool_call',toolCallId:'t1',title:'mcp_owla_'+scenario.callTool,kind:'other',status:'completed'});
 }
 if(scenario.webSearch)update(sessionId,{sessionUpdate:'tool_call',toolCallId:'w1',name:'search_web',kind:'search',title:'"node lts" on Web',status:'in_progress'});
 appendFileSync(join(folder,'tool.jsonl'),JSON.stringify(toolText)+'\n');
 if(scenario.error){send({id,error:{code:-32603,message:'Internal error',data:{details:scenario.error}}});return;}
 for(const piece of (scenario.reply??'Done.').match(/.{1,4}/gs)??[])update(sessionId,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:piece}});
 send({id,result:{stopReason:'end_turn'}});
}

createInterface({input:process.stdin}).on('line',line=>{
 let message;try{message=JSON.parse(line);}catch{return;}
 appendFileSync(join(folder,'requests.jsonl'),JSON.stringify({method:message.method,params:message.params,id:message.id})+'\n');
 if(message.method===undefined){const resolve=waiting.get(message.id);if(resolve){waiting.delete(message.id);resolve(message.result);}return;}
 const {id,method,params}=message;
 if(method==='initialize')return send({id,result:{protocolVersion:1,agentCapabilities:{loadSession:true,promptCapabilities:{image:true},mcpCapabilities:{http:scenario.http!==false}},agentInfo:{name:'Antigravity ACP Server',version:'1.5.30'},authMethods:[]}});
 if(method==='session/new'){
  if(scenario.auth===false)return send({id,error:{code:-32000,message:'Authentication required'}});
  mcp=(params.mcpServers??[])[0]??null;
  return send({id,result:{sessionId:SESSION,
   modes:{currentModeId:mode,availableModes:[{id:'default',name:'Default'},{id:'accept-edits',name:'Accept edits'},{id:'auto',name:'Auto'},{id:'plan',name:'Plan'}]},
   models:{currentModelId:'gemini-pro',availableModels:[{modelId:'gemini-pro',name:'Gemini Pro'},{modelId:'gemini-flash',name:'Gemini Flash'}]},
   configOptions:[{id:'thought_level',name:'Thinking level',type:'select',currentValue:'medium',options:[{value:'low',name:'Low'},{value:'medium',name:'Medium'},{value:'high',name:'High'}]}]}});
 }
 if(method==='session/set_mode'){
  if(scenario.refuseMode)return send({id,error:{code:-32601,message:'Method not found'}});
  mode=params.modeId;return send({id,result:{}});
 }
 if(method==='session/set_config_option'){
  if(params.configId==='mode'&&scenario.refuseMode)return send({id,error:{code:-32602,message:'Unknown option'}});
  return send({id,result:{}});
 }
 if(method==='session/set_model')return send({id,result:{}});
 if(method==='session/prompt'){void prompt(id,params);return;}
 if(method==='session/cancel')return;
 if(id!==undefined)send({id,error:{code:-32601,message:'Method not found'}});
});

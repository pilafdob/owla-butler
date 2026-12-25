// Stand-in for `claude -p` with stream-json: OWLA is the "sdk" MCP server on the other end of the same pipe.
import {choose,condition,jsonLines,logger,mayIgnoreExit,mcpResult,play,ProviderFailure,stopper} from './scenario.mjs';

const args=process.argv.slice(2),log=logger('claude');
const flag=name=>{const index=args.indexOf(name);return index<0?undefined:args[index+1];};
if(args[0]==='--version'){console.log(condition('claude','version','2.1.330 (Claude Code)'));process.exit(0);}
if(args[0]==='auth'){
 const signedOut=condition('claude','signedOut',false);
 console.log(JSON.stringify(signedOut?{loggedIn:false}:{loggedIn:true,authMethod:'claude.ai'}));
 process.exit(signedOut?1:0);
}
const config=JSON.parse(flag('--mcp-config')??'{"mcpServers":{}}'),server=Object.keys(config.mcpServers)[0];
log('start',{args});
mayIgnoreExit('claude');
const efforts=['low','medium','high'];
const models=[
 {value:'default',resolvedModel:'sim-sonnet',displayName:'Default'},
 {value:'sonnet',resolvedModel:'sim-sonnet',displayName:'Sonnet (stand-in)',description:'Stand-in',supportsEffort:true,supportedEffortLevels:efforts},
 {value:'opus',resolvedModel:'sim-opus',displayName:'Opus (stand-in)',description:'Stand-in',supportsEffort:true,supportedEffortLevels:efforts},
];
const usage=()=>({rate_limits_available:true,rate_limits:{five_hour:{utilization:condition('claude','used',20),resets_at:new Date(Date.now()+9e6).toISOString()},seven_day:{utilization:35,resets_at:new Date(Date.now()+3e8).toISOString()}}});

let number=0,stop=stopper(),tools=null;
const waiting=new Map();
const mcp=(method,params)=>new Promise((resolve,reject)=>{
 const request='mcp-'+ ++number;
 waiting.set(request,response=>response.error?reject(Error(response.error.message)):resolve(response.result));
 send({type:'control_request',request_id:request,request:{subtype:'mcp_message',server_name:server,message:{jsonrpc:'2.0',id:number,method,params}}});
});
const stream=event=>send({type:'stream_event',parent_tool_use_id:null,event});

async function run(text){
 let started=false,said='',result='';
 const begin=()=>{if(!started){started=true;said='';stream({type:'message_start'});}};
 const close=()=>{if(said)send({type:'assistant',parent_tool_use_id:null,message:{role:'assistant',content:[{type:'text',text:said}]}});started=false;};
 const io={
  say(delta){begin();said+=delta;result=said;stream({type:'content_block_delta',index:0,delta:{type:'text_delta',text:delta}});},
  async call(name,input){
   close();
   send({type:'assistant',parent_tool_use_id:null,message:{role:'assistant',content:[{type:'tool_use',id:'tool-'+ ++number,name:'mcp__'+server+'__'+name,input}]}});
   try{return mcpResult(await mcp('tools/call',{name,arguments:input}));}catch(error){return {text:error.message,error:true,images:0};}
  },
  async web(query){close();send({type:'assistant',parent_tool_use_id:null,message:{role:'assistant',content:[{type:'server_tool_use',id:'web-'+ ++number,name:'WebSearch',input:{query}}]}});},
 };
 try{
  if(tools===null){
   tools=[];
   if(server){await mcp('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'owla-simulator',version:'1'}});tools=(await mcp('tools/list',{})).tools.map(tool=>tool.name);}
   log('session',{tools,model:flag('--model'),instructions:flag('--system-prompt')});
  }
  await play(choose(text,tools.length>0),io,stop,log);
  close();
  if(stop.on)send({type:'result',subtype:'error_during_execution',is_error:true,errors:['Interrupted.']});
  else send({type:'result',subtype:'success',is_error:false,result,usage:{input_tokens:100,cache_creation_input_tokens:0,cache_read_input_tokens:0,output_tokens:20}});
 }catch(error){
  if(!(error instanceof ProviderFailure))log('broken',{message:error.message});
  send({type:'result',subtype:'success',is_error:true,result:error.message});
 }
}

const send=jsonLines(message=>{
 if(message.type==='control_response'){
  const {request_id:request,response}=message.response,resolve=waiting.get(request);
  waiting.delete(request);resolve?.(response?.mcp_response??{});return;
 }
 if(message.type==='control_request'){
  const {subtype}=message.request;
  log('request',{method:subtype});
  if(condition('claude','silent',[]).includes(subtype))return;
  const ok=response=>send({type:'control_response',response:{subtype:'success',request_id:message.request_id,response}});
  if(subtype==='initialize')ok({models,account:{subscriptionType:'max'}});
  else if(subtype==='get_usage')ok(usage());
  else if(subtype==='interrupt'){log('stop');if(!condition('claude','ignoreStop',false)){ok({});stop.stop();}}
  else send({type:'control_response',response:{subtype:'error',request_id:message.request_id,error:'Not simulated: '+subtype}});
  return;
 }
 if(message.type==='user'){
  const content=message.message.content,text=content.filter(part=>part.type==='text').map(part=>part.text).join('\n');
  log('prompt',{text,model:flag('--model'),effort:flag('--effort'),images:content.filter(part=>part.type==='image').length});
  stop=stopper();void run(text);
 }
},log);

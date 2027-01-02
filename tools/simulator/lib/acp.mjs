// The Agent Client Protocol part that Antigravity (Gemini) and Hermes share:
// JSON-RPC lines on stdio, and OWLA's tools over its own HTTP MCP server.
import {choose,condition,jsonLines,play,ProviderFailure,stopper} from './scenario.mjs';

/**
 * @param provider name in conditions.json
 * @param connect (params) => an open MCP client for a new session, or null
 * @param session (id) => the provider's answer to session/new
 * @param toolCall (name,args,ask) => announces a tool call; false when OWLA declined it
 */
export function serveAcp({provider,log,initialize,connect,session,toolCall,webCall,failure}){
 const sessions=new Map(),waiting=new Map();
 let number=0;
 const send=message=>write({jsonrpc:'2.0',...message});
 const ask=(method,params)=>new Promise(resolve=>{const id='ask-'+ ++number;waiting.set(id,resolve);send({id,method,params});});

 async function prompt(id,sessionId,text){
  const state=sessions.get(sessionId),{mcp}=state,stop=state.stop=stopper();
  const update=body=>send({method:'session/update',params:{sessionId,update:body}});
  const io={
   say:part=>update({sessionUpdate:'agent_message_chunk',content:{type:'text',text:part}}),
   async call(name,args){
    const callId='call-'+ ++number;
    if(!await toolCall({name,args,callId,update,ask:(toolCallValue)=>ask('session/request_permission',{sessionId,toolCall:toolCallValue,options:[{optionId:'always',name:'Always allow',kind:'allow_always'},{optionId:'once',name:'Allow',kind:'allow_once'},{optionId:'no',name:'Deny',kind:'reject_once'}]})}))
     return {text:'OWLA declined the tool call.',error:true,images:0};
    const result=await mcp.call(name,args);
    update({sessionUpdate:'tool_call_update',toolCallId:callId,status:result.error?'failed':'completed'});
    return result;
   },
   web:async query=>update({...webCall(query),sessionUpdate:'tool_call',toolCallId:'web-'+ ++number,status:'in_progress'}),
  };
  try{
   // Tools are listed per turn: OWLA offers them only while a reply runs.
   const tools=mcp?await mcp.tools():[];
   log('offered',{tools});
   await play(choose(text,tools.length>0),io,stop,log);
   send({id,result:{stopReason:stop.on?'cancelled':'end_turn'}});
  }catch(error){
   if(!(error instanceof ProviderFailure))log('broken',{message:error.message});
   send({id,error:failure(error.message)});
  }
 }

 const write=jsonLines(message=>{
  const {id,method,params={}}=message;
  if(!method){const resolve=waiting.get(id);waiting.delete(id);resolve?.(message.result??{});return;}
  log('request',{method});
  if(condition(provider,'silent',[]).includes(method))return;
  const ok=result=>send({id,result});
  switch(method){
   case 'initialize':return ok(initialize);
   case 'session/new':
    if(condition(provider,'signedOut',false))return send({id,error:{code:-32000,message:'Authentication required'}});
    void connect(params).then(mcp=>{const sessionId=crypto.randomUUID();sessions.set(sessionId,{mcp,stop:stopper()});log('session',{session:sessionId});ok(session(sessionId));},error=>{log('broken',{message:'MCP: '+error.message});send({id,error:{code:-32603,message:'MCP server failed: '+error.message}});});
    return;
   case 'session/set_mode':case 'session/set_model':case 'session/set_config_option':log('set',params);return ok({});
   case 'session/prompt':{
    const text=params.prompt.filter(part=>part.type==='text').map(part=>part.text).join('\n');
    log('prompt',{session:params.sessionId,text,images:params.prompt.filter(part=>part.type==='image').length});
    void prompt(id,params.sessionId,text);return;
   }
   case 'session/cancel':log('stop');if(!condition(provider,'ignoreStop',false))sessions.get(params.sessionId)?.stop.stop();return;
   default:if(id!==undefined)send({id,error:{code:-32601,message:'Not simulated: '+method}});
  }
 },log);
}

// Stand-in for Google's Antigravity CLI (`agy`), which OWLA uses for Gemini.
import {condition,logger,mayIgnoreExit,mcpClient} from './scenario.mjs';
import {serveAcp} from './acp.mjs';

const args=process.argv.slice(2),log=logger('gemini');
if(args[0]==='--version'){console.log(condition('gemini','version','1.5.30'));process.exit(0);}
if(args[0]==='conversations'){
 const id=args.at(-1);
 log('clean',{session:id,dryRun:args.includes('--dry-run')});
 if(args.includes('--dry-run'))console.log('Matched 1 conversation(s) to delete (480.0 KB on disk):\n  ID  SIZE\n  '+id+'  480.0 KB\n\nDry run only; no changes made.');
 process.exit(0);
}
if(args[0]==='usage'){
 if(condition('gemini','signedOut',false)){console.error('Error: not signed in');process.exit(1);}
 console.log(JSON.stringify({status:'SUCCESS',command:{name:'usage',data:{groups:[{name:'Gemini Models',buckets:[{id:'gemini-weekly',name:'Weekly Limit Remaining',window:'weekly',remaining_fraction:1-condition('gemini','used',20)/100,reset_time:new Date(Date.now()+3e8).toISOString()}]}]}}}));
 process.exit(0);
}
log('start',{args});
mayIgnoreExit('gemini');
serveAcp({
 provider:'gemini',log,
 initialize:{protocolVersion:1,agentCapabilities:{loadSession:true,promptCapabilities:{image:true},mcpCapabilities:{http:true}},agentInfo:{name:'Antigravity ACP Server',version:'1.5.30'},authMethods:[]},
 async connect(params){
  const server=params.mcpServers?.[0];
  if(!server)return null;
  const client=mcpClient(server.url,Object.fromEntries(server.headers.map(({name,value})=>[name,value])),log);
  await client.open();return client;
 },
 session:sessionId=>({sessionId,
  modes:{currentModeId:'auto',availableModes:[{id:'default',name:'Default'},{id:'auto',name:'Auto'}]},
  models:{currentModelId:'gemini-pro',availableModels:[{modelId:'gemini-pro',name:'Gemini Pro (stand-in)'},{modelId:'gemini-flash',name:'Gemini Flash (stand-in)'}]},
  configOptions:[{id:'thought_level',name:'Thinking level',type:'select',currentValue:'medium',options:['low','medium','high'].map(value=>({value,name:value}))}]}),
 // agy asks before an MCP call, as kind "execute" with the tool in rawInput (seen live in 1.5.30).
 async toolCall({name,args:input,callId,update,ask}){
  update({sessionUpdate:'tool_call',toolCallId:callId,title:'mcp_owla_'+name,kind:'other',status:'pending'});
  const {outcome}=await ask({toolCallId:callId,kind:'execute',title:'MCP Tool '+name,rawInput:{ServerName:'owla',ToolName:name,Arguments:JSON.stringify(input)}});
  log('permission',{tool:name,outcome});
  return outcome?.outcome==='selected'&&outcome.optionId!=='no';
 },
 webCall:query=>({name:'search_web',kind:'search',title:'"'+query+'" on Web'}),
 failure:message=>({code:-32603,message:'Internal error',data:{details:message}}),
});

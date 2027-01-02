// Stand-in for `opencode serve`: an HTTP server with an event stream. It loads the
// plugin OWLA writes for OpenCode and calls tools through that plugin's own code.
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {choose,condition,logger,mayIgnoreExit,play,ProviderFailure,stopper} from './scenario.mjs';

const args=process.argv.slice(2),log=logger('opencode');
const version=condition('opencode','version','2.2.7');
if(args.includes('--version')){console.log('opencode v'+version);process.exit(0);}
log('start',{args,dataHome:process.env.XDG_DATA_HOME});
mayIgnoreExit('opencode');

registerHooks({
 resolve:(name,context,next)=>name==='@opencode/plugin'?{url:'owla-sim:plugin',shortCircuit:true}:next(name,context),
 load:(url,context,next)=>url==='owla-sim:plugin'?{format:'module',source:'export const Plugin={define:value=>value}',shortCircuit:true}
  :url.endsWith('.ts')?{format:'module',source:stripTypeScriptTypes(readFileSync(fileURLToPath(url),'utf8')),shortCircuit:true}:next(url,context),
});
const config=JSON.parse(readFileSync(join(process.env.XDG_CONFIG_HOME,'opencode','opencode.json'),'utf8'));
const tools=new Map(['read','edit','shell','webfetch','websearch'].map(name=>[name,null])),skills=[];
for(const folder of config.plugins){
 const plugin=(await import(pathToFileURL(join(folder,'index.ts')).href)).default;
 await plugin.setup({
  tool:{transform:async change=>change({remove:name=>tools.delete(name),add:tool=>tools.set(tool.options.namespace+'_'+tool.name,tool)})},
  skill:{transform:async change=>change({add:skill=>skills.push(skill.id)})},
  mcp:{transform:async change=>change({list:()=>[],remove:()=>{}})},
 });
}
log('session',{tools:[...tools.keys()],skills});

const cost=value=>[{input:value,output:value,cache:{read:0,write:0}}];
const models=[['opencode','sim-free','Stand-in free',0],['opencode-go','sim-go','Stand-in Go',1]].map(([providerID,id,name,price])=>({id,modelID:id,providerID,name,type:'chat',enabled:true,capabilities:{tools:true,input:['text','image'],output:['text']},variants:[{id:'low'},{id:'high'}],cost:cost(price),limit:{context:128000}}));
const listeners=new Set(),sessions=new Map();
const emit=(type,data)=>{for(const response of listeners)response.write('data: '+JSON.stringify({type,data})+'\n\n');};
let number=0;

async function run(sessionID,text){
 const session=sessions.get(sessionID),{stop}=session;
 const offered=name=>session.permissions.some(rule=>rule.effect==='allow'&&(rule.action===name||rule.action==='*'));
 const names=[...tools.keys()].filter(name=>name.startsWith('owla_')&&offered(name));
 log('offered',{tools:names});
 const io={
  say:delta=>emit('session.text.delta',{sessionID,assistantMessageID:'msg',ordinal:0,delta}),
  async call(name,input){
   emit('session.tool.input.started',{sessionID,assistantMessageID:'msg',id:'call-'+ ++number,name:'owla_'+name});
   const tool=tools.get('owla_'+name);
   if(!tool)return {text:'Unknown tool '+name,error:true,images:0};
   try{
    const {content}=await tool.execute(input,{signal:session.abort.signal});
    const parts=typeof content==='string'?[{type:'text',text:content}]:content;
    return {text:parts.filter(part=>part.type==='text').map(part=>part.text).join('\n'),error:false,images:parts.filter(part=>part.type==='image').length};
   }catch(error){return {text:error.message,error:true,images:0};}
  },
  web:async()=>emit('session.tool.input.started',{sessionID,assistantMessageID:'msg',id:'web-'+ ++number,name:'websearch'}),
 };
 try{await play(choose(text,names.length>0),io,stop,log);if(!stop.on)emit('session.execution.succeeded',{sessionID});}
 catch(error){if(!(error instanceof ProviderFailure))log('broken',{message:error.message});emit('session.execution.failed',{sessionID,error:{message:error.message}});}
}

const expected='Basic '+Buffer.from('opencode:'+process.env.OPENCODE_SERVER_PASSWORD).toString('base64');
createServer(async(request,response)=>{
 const {method,url}=request;
 const json=(value,status=200)=>{response.writeHead(status,{'content-type':'application/json'});response.end(JSON.stringify(value));};
 if(request.headers.authorization!==expected)return json({error:'unauthorized'},401);
 let body='';for await(const chunk of request)body+=chunk;
 const route=method+' '+url.replace(/^\/api\/session\/[^/]+/,'/api/session/*'),id=url.split('/')[3];
 log('request',{method:route});
 if(condition('opencode','silent',[]).includes(route))return;
 switch(route){
  case 'GET /api/info':return json({version,pid:process.pid});
  case 'GET /api/model':return json({location:{directory:process.cwd()},data:models});
  case 'GET /api/experimental/usage/limits':{const used=condition('opencode','used',20);return json({location:{directory:process.cwd()},data:{workspace:{id:'sim'},go:{rolling:{percent:used,limited:used>=100,resetsAt:Date.now()+9e6},weekly:{percent:35,limited:false,resetsAt:Date.now()+3e8},monthly:{percent:10,limited:false,resetsAt:Date.now()+2e9}},budgets:[]}});}
  case 'GET /api/event':response.writeHead(200,{'content-type':'text/event-stream'});response.write('data: {"type":"server.connected"}\n\n');listeners.add(response);response.on('close',()=>listeners.delete(response));return;
  case 'POST /api/session':{const input=JSON.parse(body),session='ses_'+ ++number;sessions.set(session,{permissions:input.permissions??[],stop:stopper(),abort:new AbortController()});return json({data:{id:session,location:input.location}});}
  case 'POST /api/session/*/prompt':{const {text,files=[]}=JSON.parse(body);log('prompt',{session:id,text,images:files.length});json({data:{id:'msg_'+ ++number}});void run(id,text);return;}
  case 'DELETE /api/session/*':{const session=sessions.get(id);if(session){log('stop');session.stop.stop();session.abort.abort();sessions.delete(id);}return json(true);}
  default:return json({error:'Not simulated: '+route},404);
 }
}).listen(Number(args[args.indexOf('--port')+1]),args[args.indexOf('--hostname')+1]);

// Stand-in for `codex app-server`: JSON lines on stdio, tools as item/tool/call requests to OWLA.
import {choose,condition,jsonLines,logger,mayIgnoreExit,play,ProviderFailure,stopper} from './scenario.mjs';

const args=process.argv.slice(2),log=logger('codex');
if(args[0]==='--version'){console.log(condition('codex','version','codex-cli 0.169.0'));process.exit(0);}
log('start',{args});
mayIgnoreExit('codex');
const web=args.includes('web_search="indexed"')?'indexed':args.includes('web_search="live"')?'live':'disabled';
const features={};
for(const arg of args){const match=/^features\.([^=]+)=(true|false)$/.exec(arg);if(match)features[match[1]]=match[2]==='true';}

const threads=new Map(),turns=new Map(),calls=new Map();
let number=0;
const model=(id,displayName,isDefault=false)=>({id,model:id,displayName,description:'Stand-in',isDefault,inputModalities:['text','image'],defaultReasoningEffort:'medium',supportedReasoningEfforts:['low','medium','high'].map(reasoningEffort=>({reasoningEffort,description:reasoningEffort}))});
const used=()=>condition('codex','used',20);

async function run(threadId,turnId,text){
 const {tools}=threads.get(threadId),stop=turns.get(turnId);
 const note=(method,params)=>send({method,params:{threadId,turnId,...params}});
 let item=0,open='',said='';
 const close=()=>{if(open){note('item/completed',{item:{type:'agentMessage',id:open,text:said}});open='';said='';}};
 const io={
  say(delta){if(!open){open='m'+ ++item;note('item/started',{item:{type:'agentMessage',id:open,text:''}});}said+=delta;note('item/agentMessage/delta',{itemId:open,delta});},
  async call(name,argumentsValue){
   close();
   const callId='c'+ ++number;
   note('item/started',{item:{type:'dynamicToolCall',id:callId,tool:name}});
   const result=await new Promise(resolve=>{calls.set(callId,resolve);send({id:callId,method:'item/tool/call',params:{threadId,turnId,callId,tool:name,arguments:argumentsValue}});});
   const content=result.contentItems??[];
   return {text:content.filter(part=>part.type==='inputText').map(part=>part.text).join('\n'),error:result.success!==true,images:content.filter(part=>part.type==='inputImage').length};
  },
  async web(){close();note('item/started',{item:{type:'webSearch',id:'w'+ ++number}});},
 };
 note('turn/started',{turn:{id:turnId}});
 let status='completed',error=null;
 try{await play(choose(text,tools.length>0),io,stop,log);if(stop.on)status='interrupted';}
 catch(cause){status='failed';error={message:cause.message};if(!(cause instanceof ProviderFailure))log('broken',{message:cause.message});}
 close();turns.delete(turnId);
 note('turn/completed',{turn:{id:turnId,status,error}});
}

const send=jsonLines(message=>{
 const {id,method,params={}}=message;
 if(!method){const resolve=calls.get(id);calls.delete(id);resolve?.(message.result??{});return;}
 if(id===undefined)return;
 log('request',{method});
 if(condition('codex','silent',[]).includes(method))return;
 const ok=result=>send({id,result});
 switch(method){
  case 'initialize':return ok({});
  case 'config/read':return ok({config:{notify:[],hooks:null,sandbox_mode:'read-only',approval_policy:'never',web_search:web,mcp_servers:{},plugins:{},features,analytics:{enabled:false},feedback:{enabled:false},otel:{exporter:'none',trace_exporter:'none',metrics_exporter:'none'}}});
  case 'hooks/list':return ok({data:[{cwd:params.cwds[0],hooks:[],warnings:[],errors:[]}]});
  case 'account/read':return ok(condition('codex','signedOut',false)?{account:null,requiresOpenaiAuth:true}:{account:{type:'chatgpt',planType:'plus'}});
  case 'model/list':return ok({data:[model('gpt-6.1-sol','GPT-6.1 Sol',true),model('gpt-6-luna','GPT-6 Luna')],nextCursor:null});
  case 'account/rateLimits/read':{const now=Math.floor(Date.now()/1000);return ok({rateLimits:{primary:{usedPercent:used(),windowDurationMins:300,resetsAt:now+9000},secondary:{usedPercent:35,windowDurationMins:10080,resetsAt:now+300000}}});}
  case 'thread/start':{const thread='thread-'+ ++number;threads.set(thread,{tools:(params.dynamicTools??[]).map(tool=>tool.name)});log('session',{session:thread,model:params.model,tools:threads.get(thread).tools,instructions:params.baseInstructions});return ok({thread:{id:thread}});}
  case 'turn/start':{
   const turn='turn-'+ ++number,text=(params.input??[]).filter(part=>part.type==='text').map(part=>part.text).join('\n');
   turns.set(turn,stopper());
   log('prompt',{session:params.threadId,model:params.model,effort:params.effort,text,images:params.input.filter(part=>part.type==='image').length});
   ok({turn:{id:turn}});void run(params.threadId,turn,text);return;
  }
  case 'turn/interrupt':log('stop');if(!condition('codex','ignoreStop',false)){turns.get(params.turnId)?.stop();ok({});}return;
  default:send({id,error:{code:-32601,message:'Not simulated: '+method}});
 }
},log);

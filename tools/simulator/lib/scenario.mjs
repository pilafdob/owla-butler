// The part every stand-in shares: which scenario a turn plays, the steps, the
// conditions of the pretend account and the log. See ../README.md.
import {appendFileSync,existsSync,readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const BUILT_IN=join(dirname(fileURLToPath(import.meta.url)),'..','scenarios');
export const DIR=process.env.OWLA_SIM_DIR||'';
const NAME=/^[A-Za-z0-9_-]+$/;
const json=file=>JSON.parse(readFileSync(file,'utf8'));

/** One line per event, so a test can check what the provider received and got back. */
export function logger(provider){
 return (event,data={})=>{if(DIR)appendFileSync(join(DIR,'log.jsonl'),JSON.stringify({at:Date.now(),provider,pid:process.pid,event,...data})+'\n');};
}
/** conditions.json, read again each time so a test can change it while the process runs. */
export function condition(provider,key,fallback){
 if(!DIR||!existsSync(join(DIR,'conditions.json')))return fallback;
 return json(join(DIR,'conditions.json'))[provider]?.[key]??fallback;
}

function load(name){
 if(!NAME.test(name))throw Error('Simulator: "'+name+'" is not a scenario name.');
 for(const folder of [DIR,BUILT_IN]){
  const file=folder&&join(folder,name+'.json');
  if(file&&existsSync(file)){
   const steps=json(file);
   if(!Array.isArray(steps))throw Error('Simulator: '+file+' must hold an array of steps.');
   return steps;
  }
 }
 throw Error('Simulator: there is no scenario "'+name+'".');
}
/**
 * The scenario of a turn. next.json wins, for requests whose text a test cannot
 * write. Otherwise the first [[sim:name]] of the current message counts: OWLA
 * replays earlier messages before "REQUEST: ", and their directives are over.
 * A turn without tools is one of OWLA's own small jobs (titles, summaries) that
 * may quote a message, so a directive in it is ignored.
 */
export function choose(text,hasTools){
 const next=DIR&&join(DIR,'next.json');
 if(next&&existsSync(next)){
  const {scenario,match=''}=json(next);
  if(text.includes(match))return {name:scenario,steps:load(scenario)};
 }
 if(!hasTools)return {name:'assist',steps:load('assist')};
 const start=text.lastIndexOf('REQUEST: '),current=start<0?text:text.slice(start);
 const name=/\[\[sim:([^\]]+)\]\]/.exec(current)?.[1]??'default';
 return {name,steps:load(name)};
}

/** A turn's Stop. `stopped` settles when OWLA asks for it. */
export function stopper(){
 let stop;const state={on:false,stopped:new Promise(resolve=>{stop=()=>{state.on=true;resolve();};})};
 return Object.assign(state,{stop:()=>stop()});
}
const pause=(ms,stop)=>{let timer;return Promise.race([new Promise(resolve=>{timer=setTimeout(resolve,ms);}),stop.stopped]).finally(()=>clearTimeout(timer));};
const pieces=(text,size)=>size?text.match(new RegExp('[^]{1,'+size+'}','g'))??[]:text.match(/\s*\S+\s*/g)??[text];

/** The provider's own failure of a turn, as opposed to a broken scenario. */
export class ProviderFailure extends Error{}

/**
 * Plays the steps. `io` is what differs between providers:
 *   say(text)          streams one piece of the reply
 *   call(name,args)    calls an OWLA tool through this provider's own channel,
 *                      resolves to {text,error,images}
 *   web(query)         reports a web search
 * Resolves to the whole reply. Rejects with ProviderFailure for a "fail" step.
 */
export async function play({name,steps},io,stop,log){
 log('scenario',{name});
 let reply='',last={text:'',error:false,images:0};
 for(const step of steps){
  if(stop.on)break;
  if('say' in step||'sayResult' in step){
   const text='say' in step?String(step.say):last.text;
   for(const piece of pieces(text,step.size)){
    if(stop.on)break;
    reply+=piece;io.say(piece);
    await pause(step.every??10,stop);
   }
  }else if('call' in step){
   log('call',{tool:step.call,args:step.args??{}});
   last=await io.call(step.call,step.args??{});
   log('result',{tool:step.call,...last});
   if('error' in step&&step.error!==last.error&&!stop.on)throw Error('Simulator: '+step.call+(last.error?' failed: '+last.text:' did not fail.'));
   if(step.expect&&!last.text.includes(step.expect)&&!stop.on)throw Error('Simulator: the result of '+step.call+' does not contain "'+step.expect+'".');
  }else if('wait' in step)await pause(step.wait,stop);
  else if('web' in step)await io.web(String(step.web));
  else if('hang' in step)await stop.stopped;
  else if('fail' in step)throw new ProviderFailure(String(step.fail));
  else if('crash' in step){
   log('crash');
   await new Promise(resolve=>process.stderr.write(String(step.crash)+'\n',resolve));
   process.exit(1);
  }else throw Error('Simulator: unknown step '+JSON.stringify(step));
 }
 return reply;
}

let stubborn=false;
/** "ignoreExit": the program outlives SIGTERM and a closed stdin, to prove that a check for leftover processes can fail. */
export function mayIgnoreExit(provider){
 if(!condition(provider,'ignoreExit',false))return;
 stubborn=true;
 process.on('SIGTERM',()=>{});process.stdout.on('error',()=>{});
 setInterval(()=>{},60000);
}

/** Newline-delimited JSON on stdin and stdout, as Codex, Claude Code and ACP use it. */
export function jsonLines(handle,log){
 let buffer='';
 process.stdin.setEncoding('utf8');
 process.stdin.on('data',chunk=>{
  buffer+=chunk;
  for(let end;(end=buffer.indexOf('\n'))>=0;){
   const line=buffer.slice(0,end);buffer=buffer.slice(end+1);
   if(line.trim())handle(JSON.parse(line));
  }
 });
 process.stdin.on('end',()=>{log('end');if(!stubborn)process.exit(0);});
 return message=>process.stdout.write(JSON.stringify(message)+'\n');
}
/** Reads an MCP tools/call result. */
export function mcpResult(result){
 const content=result?.content??[];
 return {text:content.filter(part=>part.type==='text').map(part=>part.text).join('\n'),error:result?.isError===true,images:content.filter(part=>part.type==='image').length};
}
/** A small MCP client for OWLA's own HTTP server, used by the ACP providers. */
export function mcpClient(url,headers,log){
 let id=0;
 const request=async(method,params,notification=false)=>{
  const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...headers},body:JSON.stringify({jsonrpc:'2.0',...(notification?{}:{id:++id}),method,params})});
  if(notification)return null;
  const body=await response.json();
  if(body.error)throw Error(body.error.message);
  return body.result;
 };
 return {
  async open(){
   const info=await request('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'owla-simulator',version:'1'}});
   await request('notifications/initialized',{},true);
   log('mcp',{server:info.serverInfo?.name});
  },
  tools:async()=>(await request('tools/list',{})).tools.map(tool=>tool.name),
  call:async(name,args)=>{try{return mcpResult(await request('tools/call',{name,arguments:args}));}catch(error){return {text:error.message,error:true,images:0};}},
 };
}

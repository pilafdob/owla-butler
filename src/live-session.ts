import {randomUUID} from 'node:crypto';
import {setTimeout,clearTimeout} from 'node:timers';
import {TurnRefused,type ProviderRunOptions,type ToolOutput} from './provider';

/** How long a finished chat turn stays available for its follow-up. */
export const LIVE_SESSION_MS=5*60_000;
/** Text, replies and tool results one provider session may hold before OWLA starts a fresh one from the replayed chat. */
export const LIVE_SESSION_CHARS=200_000;
/** Chats (sidebar and mini windows) each provider keeps at once; the oldest is dropped first. */
export const LIVE_SESSION_LIMIT=2;
const IMAGE_CHARS=6_000;

type Entry<T>={value:T;key:string;chars:number;timer:NodeJS.Timeout};

/**
 * Provider sessions kept in memory between two turns of one chat, so a
 * follow-up continues with the tool results already read instead of a replay.
 *
 * A session is reachable only through the random token given to the turn that
 * created it, and a token works once. The chat view keeps the token with the
 * last reply, so Retry, an edited message, a stopped turn, a new chat or
 * another chat cannot reach it. Everything else that shapes a session (model,
 * instructions, tools, web search) is in `key`; a mismatch drops the session
 * and the turn replays the chat as before.
 */
export class LiveSessions<T>{
 private entries=new Map<string,Entry<T>>();
 constructor(private readonly dispose:(value:T)=>void=()=>{},private readonly ms=LIVE_SESSION_MS){}
 get size(){return this.entries.size;}
 keep(value:T,key:string,chars:number):string|undefined{
  if(chars>=LIVE_SESSION_CHARS){this.dispose(value);return undefined;}
  while(this.entries.size>=LIVE_SESSION_LIMIT)this.drop(this.entries.keys().next().value!);
  const token=randomUUID(),timer=setTimeout(()=>this.drop(token),this.ms);
  timer.unref();
  this.entries.set(token,{value,key,chars,timer});
  return token;
 }
 /** Hands the session over to one turn; an unusable one is disposed. */
 take(token:string|undefined,key:string,addedChars:number):{value:T;chars:number}|null{
  const entry=token===undefined?undefined:this.entries.get(token);
  if(!entry||token===undefined)return null;
  if(entry.key!==key||entry.chars+addedChars>=LIVE_SESSION_CHARS){this.drop(token);return null;}
  clearTimeout(entry.timer);this.entries.delete(token);
  return {value:entry.value,chars:entry.chars};
 }
 /** Forgets one session, for example when its process ended on its own. */
 remove(value:T){for(const [token,entry] of this.entries)if(entry.value===value)this.drop(token);}
 clear(){for(const token of [...this.entries.keys()])this.drop(token);}
 private drop(token:string){
  const entry=this.entries.get(token);
  if(!entry)return;
  clearTimeout(entry.timer);this.entries.delete(token);
  this.dispose(entry.value);
 }
}

/** What a session was started with. Anything different needs a fresh session. */
export function liveSessionKey(options:ProviderRunOptions,extra:unknown[]=[]):string{
 return JSON.stringify([options.executable,options.cwd,options.model,options.chat?.instructions,options.tools,options.web,...extra]);
}

const outputChars=(output:ToolOutput)=>typeof output==='string'?output.length:output.text.length+IMAGE_CHARS;
export const promptChars=(text:string,images:string[])=>text.length+images.length*IMAGE_CHARS;

/**
 * Runs a turn on the kept session when there is one, and replays the chat into
 * a fresh session when that attempt fails before it produced anything. The
 * attempt calls `continued` once it has taken a kept session: without one it
 * already was a fresh session, and trying again would only repeat the failure.
 */
export async function runWithReplayFallback<R extends object>(options:ProviderRunOptions,attempt:(options:ProviderRunOptions,continued:()=>void)=>Promise<R>,limited:()=>boolean):Promise<R&{continued?:boolean}>{
 if(!options.chat?.token)return attempt(options,()=>{});
 let touched=false,kept=false;
 try{
  const result=await attempt({...options,
   onText:delta=>{touched=true;options.onText(delta);},
   tool:(name,args,signal)=>{touched=true;return options.tool(name,args,signal);},
  },()=>{kept=true;});
  return kept?{...result,continued:true}:result;
 }catch(error){
  if(!kept||touched||error instanceof TurnRefused||options.signal.aborted||limited())throw error;
  return attempt({...options,chat:{...options.chat,token:undefined}},()=>{});
 }
}

/** Counts what one turn adds to its session. */
export function countingTurn(options:ProviderRunOptions,start:number):{options:ProviderRunOptions;chars:()=>number}{
 let chars=start;
 return {chars:()=>chars,options:{...options,
  onText:delta=>{chars+=delta.length;options.onText(delta);},
  tool:async(name,args,signal)=>{const output=await options.tool(name,args,signal);chars+=outputChars(output)+JSON.stringify(args??null).length;return output;},
 }};
}

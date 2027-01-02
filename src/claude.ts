/**
 * Claude Code provider.
 *
 * OWLA runs the Claude Code CLI in print mode with the stream-json protocol,
 * one process per chat turn, kept for a few minutes so the chat's next turn can
 * continue it (live-session.ts). The OWLA vault tools are offered as an in-process
 * ("sdk") MCP server: Claude Code sends each MCP message to OWLA over stdio
 * as a control request, so no port or extra file is needed.
 *
 * Isolation mirrors the Codex bridge:
 *  - `--safe-mode` drops the user's CLAUDE.md, skills, plugins, hooks and MCP
 *    servers; `--strict-mcp-config` and `--setting-sources ""` keep it that way.
 *  - `--tools ""` removes every built-in tool (shell, file edits, subagents).
 *    Only `WebSearch` is added back when web search is allowed.
 *  - `--no-session-persistence` keeps the conversation out of Claude Code's
 *    resumable history, and API keys are removed from the environment so the
 *    user's Claude subscription login is used, as Codex uses ChatGPT.
 *
 * Verified against Claude Code 2.1.322 (claude.ai login, haiku probes).
 */

import {ChildProcessWithoutNullStreams} from 'node:child_process';
import {mkdirSync,readFileSync,statSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,delimiter,dirname,join,resolve} from 'node:path';
import {setTimeout,clearTimeout} from 'node:timers';
import {nextParagraph,ProviderBridge,ProviderModel,ProviderRunOptions,ProviderRunResult,ToolOutput,ToolSpec,waitForTurn} from './provider';
import {claudeExhaustion,ProviderExhaustion} from './exhaustion';
import {claudeTokens} from './reply-tokens';
import {UsageSnapshot,decodeClaudeRateLimit,decodeClaudeUsage,updateUsage} from './usage';
import {list,record,untrustedToolText} from './validation';
import {RecordSplitter} from './stream';
import {countingTurn,LiveSessions,liveSessionKey,promptChars,runWithReplayFallback} from './live-session';
import {afterOutput,defaultCliDirectories,envPath,findCliExecutable,isCliExecutable,runCli,sandboxHint,sanitizedEnv,spawnCli,terminateProcessTree,trackServer} from './cli';

export const CLAUDE_MCP_SERVER='owla';
export const CLAUDE_TOOL_PREFIX='mcp__'+CLAUDE_MCP_SERVER+'__';
/** Models without an effort parameter carry this placeholder effort. */
export const CLAUDE_NO_EFFORT='default';
/** One stream-json message per line, each at most 16 MiB, as for Codex. */
const MAX_CLAUDE_LINE=16*1024*1024;

const defaultBinDirectories=()=>defaultCliDirectories([join(homedir(),'.claude','local')]);
export function findClaudeExecutable(path:string,directories=defaultBinDirectories()):string{
 return findCliExecutable('claude',path,directories);
}

/**
 * Resolves an npm-style Windows command shim (.cmd/.bat) to the node script it
 * launches. cmd.exe truncates the wrapped /c command line at an embedded CR/LF
 * (probe-verified), silently dropping the tail of a multi-line --system-prompt;
 * spawnCli refuses such shim arguments fail-closed. Launching node directly
 * passes every argument verbatim, so multi-line instructions work through the
 * npm install shape. Only the standard npm cmd-shim layout is recognised —
 * quoted "%~dp0\….js" targets relative to the shim's own directory, launched by
 * node; anything else returns null and the caller keeps the guarded shim path.
 */
export function windowsShimScript(shim:string,platform:NodeJS.Platform=process.platform):{node:string;script:string}|null{
 if(platform!=='win32'||!/\.(?:cmd|bat)$/i.test(shim))return null;
 let text:string;try{text=readFileSync(shim,'utf8');}catch{return null;}
 if(!/\bnode(?:\.exe)?\b/i.test(text))return null;
 const dir=dirname(shim),scripts=new Map<string,string>();
 for(const match of text.matchAll(shimTargets(text,'js'))){
  const rel=match[1].replace(/^[\\/]+/,'').replace(/\\/g,'/');
  // Fail closed on anything but a plain relative path inside the shim folder.
  for(const ch of rel)if(ch.charCodeAt(0)<32)return null;
  if(rel.includes('%')||/^[a-z]:/i.test(rel)||rel.split('/').includes('..'))return null;
  const script=join(dir,rel),key=platform==='win32'?script.toLowerCase():script;
  if(!scripts.has(key))scripts.set(key,script);
 }
 if(scripts.size!==1)return null;
 const script=[...scripts.values()][0];
 try{if(!statSync(script).isFile())return null;}catch{return null;}
 const localNode=join(dir,'node.exe');
 // Never hand bare `node` to cross-spawn: which searches the child cwd BEFORE
 // PATH on Windows, allowing a session-local node.cmd to run instead. The
 // current binary is safe only in Node (Obsidian's Electron is not Node).
 let node='';
 try{if(statSync(localNode).isFile())node=localNode;}catch{/* No bundled Node. */}
 if(!node&&/^node(?:\.exe)?$/i.test(basename(process.execPath))&&isCliExecutable(process.execPath))node=process.execPath;
 if(!node)node=findCliExecutable('node.exe',envPath(process.env),[],platform);
 // No trusted absolute binary: keep the original guarded shim, never guess.
 return node?{node,script}:null;
}

/**
 * Quoted shim targets with the given extension, relative to the shim folder.
 * Older npm cmd-shims write `"%~dp0\…"`; current ones set `dp0=%~dp0` and
 * write `"%dp0%\…"`, which is accepted only when the shim sets it that way.
 */
function shimTargets(text:string,extension:'js'|'exe'):RegExp{
 const dp0=/^\s*@?SET\s+"?dp0=%~dp0"?\s*$/im.test(text)?'(?:%~dp0|%dp0%)':'%~dp0';
 return new RegExp('"'+dp0+'([^"]+\\.'+extension+')"','gi');
}

/** The only native binary an npm shim may be unwrapped to: Claude Code's own. */
const CLAUDE_NATIVE_SUFFIX=['node_modules','@anthropic-ai','claude-code','bin','claude.exe'];

/**
 * Resolves the npm shim of Claude Code's native build (2.1.3xx and later:
 * `"%dp0%\node_modules\@anthropic-ai\claude-code\bin\claude.exe" %*`, or
 * `..\@anthropic-ai\…` from a local `node_modules\.bin`) to that claude.exe.
 * Launching it directly passes a multi-line --system-prompt verbatim, as the
 * node launch does for the JavaScript build. Fail closed: exactly one .exe
 * target, no node launch in the shim, no control characters or `%` in the
 * path, and the resolved file must be an existing claude.exe at the end of
 * `node_modules\@anthropic-ai\claude-code\bin`, reached from the shim's own
 * folder or from `node_modules\.bin` inside that same node_modules.
 */
export function windowsShimNative(shim:string,platform:NodeJS.Platform=process.platform):string|null{
 if(platform!=='win32'||!/\.(?:cmd|bat)$/i.test(shim))return null;
 let text:string;try{text=readFileSync(shim,'utf8');}catch{return null;}
 if(/\bnode(?:\.exe)?\b/i.test(text.replace(/node_modules/gi,'')))return null;
 const dir=dirname(shim),targets=new Map<string,string>();
 for(const match of text.matchAll(shimTargets(text,'exe'))){
  const rel=match[1].replace(/^[\\/]+/,'');
  for(const ch of rel)if(ch.charCodeAt(0)<32)return null;
  if(rel.includes('%')||/^[a-z]:/i.test(rel))return null;
  const exe=resolve(dir,...rel.split(/[\\/]+/));
  targets.set(exe.toLowerCase(),exe);
 }
 if(targets.size!==1)return null;
 const exe=[...targets.values()][0];
 const parts=exe.split(/[\\/]+/).map(part=>part.toLowerCase());
 const tail=CLAUDE_NATIVE_SUFFIX.length;
 if(parts.slice(-tail).join('/')!==CLAUDE_NATIVE_SUFFIX.join('/'))return null;
 // The shim sits next to that node_modules (a global npm prefix) or in its .bin.
 const owner=parts.slice(0,-tail).join('/');
 const shimDir=dir.split(/[\\/]+/).map(part=>part.toLowerCase()).join('/');
 if(shimDir!==owner&&shimDir!==owner+'/node_modules/.bin')return null;
 try{return statSync(exe).isFile()?exe:null;}catch{return null;}
}

/** The launch command for a probe/turn: node + script, or Claude's own claude.exe, when the shim resolves; else the file itself. */
export function shimLaunch(file:string,args:string[],platform:NodeJS.Platform=process.platform):{file:string;args:string[]}{
 const resolved=windowsShimScript(file,platform);
 if(resolved)return {file:resolved.node,args:[resolved.script,...args]};
 const native=windowsShimNative(file,platform);
 return native?{file:native,args}:{file,args};
}

const MINIMUM_CLAUDE_VERSION='2.1.322';
/** OWLA needs the stream-json control protocol with in-process MCP servers and safe mode. */
export function supportedClaudeVersion(version:string):boolean{return claudeVersionAtLeast(version,MINIMUM_CLAUDE_VERSION);}

/**
 * Versions 2.1.352 to 2.1.354 fixed `claude -p` results that kept only their last
 * part, made-up tool calls with built-in tools off, and turns that ended with an
 * error after a usage-limit update. Older versions still connect; the connection
 * status recommends the update.
 */
export const RECOMMENDED_CLAUDE_VERSION='2.1.354';
export function claudeUpdateHint(version:string):string{
 return claudeVersionAtLeast(version,RECOMMENDED_CLAUDE_VERSION)?'':' · update to '+RECOMMENDED_CLAUDE_VERSION+' recommended';
}

function claudeVersionAtLeast(version:string,minimum:string):boolean{
 const parts=(text:string)=>text.match(/(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number);
 const found=parts(version),wanted=parts(minimum);
 if(!found||!wanted)return false;
 const differs=found.findIndex((part,index)=>part!==wanted[index]);
 return differs<0||found[differs]>wanted[differs];
}

export function friendlyClaudeError(error:unknown):string{
 const text=error instanceof Error?error.message:String(error);
 if(/rate.?limit|usage limit|429|quota|limit reached/i.test(text))return 'Claude usage limit reached. Wait for your plan allowance to reset.';
 if(/401|unauthorized|not logged in|login|authentication|oauth/i.test(text))return 'Claude Code needs you to sign in again. Run claude in your terminal and sign in.';
 return text.slice(0,800);
}

/** Decodes the model catalogue from Claude Code's initialize response. */
export function decodeClaudeModels(value:unknown):ProviderModel[]{
 const entries=list(value).map(record);
 const defaultResolved=entries.find(entry=>entry.value==='default')?.resolvedModel;
 const seen=new Set<string>();
 const models:ProviderModel[]=[];
 for(const entry of entries){
  const id=typeof entry.value==='string'?entry.value:'';
  // "default" is an alias of another listed model. OWLA lists the concrete model instead.
  if(!id||id==='default'||seen.has(id))continue;
  seen.add(id);
  const levels=list(entry.supportedEffortLevels).filter((level):level is string=>typeof level==='string');
  const efforts=entry.supportsEffort===true&&levels.length?levels:[CLAUDE_NO_EFFORT];
  const defaultEffort=efforts.includes('medium')?'medium':efforts[0];
  const resolved=typeof entry.resolvedModel==='string'?entry.resolvedModel:id;
  models.push({
   id,model:id,
   displayName:typeof entry.displayName==='string'?entry.displayName:id,
   description:typeof entry.description==='string'?entry.description:undefined,
   isDefault:resolved===defaultResolved&&id!==resolved,
   defaultReasoningEffort:defaultEffort,
   supportedReasoningEfforts:efforts.map(reasoningEffort=>({reasoningEffort,description:''})),
   inputModalities:['text','image'],
  });
 }
 if(!models.some(model=>model.isDefault)&&models.length)models[0].isDefault=true;
 return models;
}

/** Claude Code's own sign-in variables, as set in the inherited environment (any key spelling). */
export const CLAUDE_ENVIRONMENT_SIGN_IN=['ANTHROPIC_API_KEY','CLAUDE_CODE_OAUTH_TOKEN'] as const;
export function claudeEnvironmentSignIn(source:NodeJS.ProcessEnv):NodeJS.ProcessEnv{
 const kept:NodeJS.ProcessEnv={};
 for(const [key,value] of Object.entries(source))if(value&&(CLAUDE_ENVIRONMENT_SIGN_IN as readonly string[]).includes(key.toUpperCase()))kept[key]=value;
 return kept;
}

/** Splits a data URL into an MCP or Anthropic image block. */
export function imageBlock(url:string):{mediaType:string;data:string}|null{
 const match=url.match(/^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/);
 return match?{mediaType:match[1],data:match[2]}:null;
}

export function toolContent(output:ToolOutput){
 if(typeof output==='string')return [{type:'text',text:untrustedToolText(output)}];
 const image=imageBlock(output.imageUrl);
 return [{type:'text',text:untrustedToolText(output.text)},...(image?[{type:'image',data:image.data,mimeType:image.mediaType}]:[])];
}

/** The command line for one turn. Exported for tests. */
export function claudeArguments(model:string,effort:string,instructions:string,tools:ToolSpec[],web:boolean):string[]{
 const allowed=tools.map(tool=>CLAUDE_TOOL_PREFIX+tool.name);
 return [
  '-p','--input-format','stream-json','--output-format','stream-json','--verbose','--include-partial-messages',
  '--no-session-persistence','--safe-mode','--disable-slash-commands','--setting-sources','',
  '--strict-mcp-config','--mcp-config',JSON.stringify({mcpServers:{[CLAUDE_MCP_SERVER]:{type:'sdk',name:CLAUDE_MCP_SERVER}}}),
  '--tools',web?'WebSearch':'',
  '--permission-mode','dontAsk','--allowedTools',[...allowed,...(web?['WebSearch']:[])].join(','),
  '--model',model,
  ...(effort&&effort!==CLAUDE_NO_EFFORT?['--effort',effort]:[]),
  '--system-prompt',instructions,
 ];
}

type Message=Record<string,unknown>;
type ClaudeSession={child:ChildProcessWithoutNullStreams;lines:RecordSplitter};

/**
 * Sources are the links the reply cites, as with Codex. Search results that
 * the reply does not cite are left out; if it cites none, the first few
 * results stand in so the answer stays traceable.
 */
export function webSources(text:string,results:Map<string,string>):{url:string;title:string}[]{
 const sources:{url:string;title:string}[]=[];
 const add=(url:string,title:string)=>{if(sources.length<20&&!sources.some(source=>source.url===url))sources.push({url,title:results.get(url)??title});};
 for(const match of text.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g))add(match[2],match[1]);
 if(!sources.length)for(const [url,title] of [...results].slice(0,5))add(url,title);
 return sources;
}

export class ClaudeBridge implements ProviderBridge{
 readonly id='claude' as const;
 models:ProviderModel[]=[];
 usage:UsageSnapshot|null=null;usageUpdatedAt=0;usageError='';
 accountType:string|undefined;plan='';version='';status='Not connected';executable='';private cwd='';
 onStatus:(status:string)=>void=()=>{};onUsage:()=>void=()=>{};
 /** The latest usage-limit failure, for the fallback decision. */
 exhaustion:ProviderExhaustion|null=null;
 private loggedIn=false;private connectionKey='';private connecting:Promise<void>|null=null;
 private children=new Set<ChildProcessWithoutNullStreams>();private generation=0;

 get ready(){return this.loggedIn&&this.models.length>0;}
 /** Processes of finished chat turns, waiting for the follow-up. The conversation exists only in their memory (`--no-session-persistence`). */
 private live=new LiveSessions<ClaudeSession>(({child})=>{this.untrack(child);this.release(child);});
 /** Claude Code runs while a reply or check is under way, and for a few minutes after a chat reply. */
 get running(){return this.children.size>0;}
 get selectableModels(){return this.models;}
 private track(child:ChildProcessWithoutNullStreams){this.children.add(child);this.onStatus(this.status);}
 private untrack(child:ChildProcessWithoutNullStreams){if(this.children.delete(child))this.onStatus(this.status);}
 get needsSignIn(){return this.accountType==='';}
 get signInPending(){return false;}

 private env():NodeJS.ProcessEnv{
  const env:NodeJS.ProcessEnv=sanitizedEnv();for(const key of Object.keys(env))if(key.toLowerCase()==='path')delete env[key];env.PATH=[process.env.PATH,...defaultBinDirectories()].filter(Boolean).join(delimiter);
   // DISABLE_TELEMETRY and CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC also hide the live model
   // catalogue (verified with 2.1.322: Fable 5.2 and pinned versions disappear), so OWLA keeps the
   // user's own Claude Code telemetry choice and turns off only error reports and self-updates.
   env.DISABLE_ERROR_REPORTING='1';env.DISABLE_AUTOUPDATER='1';
  for(const key of ['CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX'])delete env[key];
  // Redirectors would route the turn through another backend, model, config or
  // telemetry pipeline than the one OWLA reports (SECURITY-AUDIT-3.6.2 M4).
  // The user's DISABLE_TELEMETRY / NONESSENTIAL_TRAFFIC choice above is kept.
  for(const key of Object.keys(env)){
   const k=key.toUpperCase();
   if(k.startsWith('CLAUDE_CODE_USE_')||k.startsWith('ANTHROPIC_FOUNDRY_')||k.startsWith('OTEL_')
    ||['ANTHROPIC_BEDROCK_BASE_URL','ANTHROPIC_VERTEX_BASE_URL','ANTHROPIC_CUSTOM_HEADERS','ANTHROPIC_MODEL','ANTHROPIC_DEFAULT_SONNET_MODEL','ANTHROPIC_DEFAULT_OPUS_MODEL','ANTHROPIC_DEFAULT_HAIKU_MODEL','CLAUDE_CODE_OAUTH_TOKEN','CLAUDE_CONFIG_DIR','CLAUDE_CODE_ENABLE_TELEMETRY','AWS_CONFIG_FILE','AWS_SHARED_CREDENTIALS_FILE','CLOUD_ML_REGION'].includes(k))delete env[key];
  }
  // Claude → "Use sign-in from the environment": Anthropic's conditions for
  // running Claude Code in a product say no built-in sign-in method may be
  // restricted, so the user can let Claude Code see its own API key or
  // long-lived OAuth token again (code.claude.com/docs/en/legal-and-compliance).
  if(this.environmentSignIn)Object.assign(env,claudeEnvironmentSignIn(process.env));
  return env;
 }
 /** Keep ANTHROPIC_API_KEY and CLAUDE_CODE_OAUTH_TOKEN for Claude Code (off by default). */
 environmentSignIn=false;
 private setStatus(status:string){this.status=status;this.onStatus(status);}

 hold():()=>Promise<void>{return async()=>{};}

 resolveModel(preferred:string):ProviderModel|undefined{
  if(preferred)return this.models.find(model=>model.id===preferred);
  return this.models.find(model=>model.isDefault)??this.models[0];
 }

 /** Makes the next connect run the full check again, without stopping a reply in progress. */
 recheck(){if(!this.connecting)this.connectionKey='';}

 async connect(executable='',cwd=''):Promise<void>{
  const key=JSON.stringify([executable,cwd]);
  if(this.connecting){
   if(this.connectionKey!==key)throw Error('Wait for the current Claude Code connection to finish.');
   return this.connecting;
  }
  if(this.ready&&this.connectionKey===key)return;
  this.connectionKey=key;
  const starting=this.start(executable,cwd);
  this.connecting=starting;
  try{await starting;}
  catch(e){this.setStatus(friendlyClaudeError(e));throw e;}
  finally{if(this.connecting===starting)this.connecting=null;}
 }

 private async start(executable:string,cwd:string){
  const generation=this.generation;
  this.setStatus('Connecting…');
  const env=this.env(),file=executable||findClaudeExecutable(env.PATH??'');
  if(!file||!isCliExecutable(file))throw Error('Claude Code was not found. Install Claude Code or choose its executable in settings.'+sandboxHint());
  const run=(args:string[],answerCode?:number)=>{const launch=shimLaunch(file,args);return runCli(launch.file,launch.args,{env,timeout:15000,maxBuffer:200000,answerCode});};
  this.version=(await run(['--version'])).trim();
  if(!supportedClaudeVersion(this.version))throw Error('Update Claude Code to version '+MINIMUM_CLAUDE_VERSION+' or newer (claude update), then reconnect.');
  // Signed out, the command prints its JSON and exits with code 1.
  let authStatus:unknown;try{authStatus=JSON.parse(await run(['auth','status'],1));}catch{throw Error('Claude Code returned an unreadable sign-in status. Run claude in your terminal, then reconnect.');}
  const auth=record(authStatus);
  if(generation!==this.generation)throw Error('Claude Code connection cancelled.');
  this.executable=file;
  if(auth.loggedIn!==true){this.loggedIn=false;this.accountType='';throw Error('Sign in to Claude Code first: run claude in your terminal and log in, then reconnect.');}
  if(cwd)mkdirSync(cwd,{recursive:true,mode:0o700});
  // The initialize handshake lists models and the plan without sending a prompt.
  const [init,usage]=await this.handshake(file,cwd||homedir(),env,true);
  if(generation!==this.generation)throw Error('Claude Code connection cancelled.');
  this.cwd=cwd||homedir();
  this.acceptUsage(usage);
  this.models=decodeClaudeModels(init.models);
  if(!this.models.length)throw Error('Claude Code did not report any models.');
  const account=record(init.account);
  this.loggedIn=true;
  this.accountType=typeof auth.authMethod==='string'?auth.authMethod:'claude.ai';
  this.plan=typeof account.subscriptionType==='string'?account.subscriptionType:'';
  this.setStatus('Connected to Claude Code'+(this.plan?' · '+this.plan:'')+claudeUpdateHint(this.version));
 }

 /**
  * Starts Claude Code without a prompt and sends control requests: initialize
  * (models and plan) and, optionally, get_usage (plan limits). No model turn
  * runs, so neither request uses the plan.
  */
 private handshake(file:string,cwd:string,env:NodeJS.ProcessEnv,withUsage=false):Promise<[Message,Message|null]>{
  return new Promise((resolve,reject)=>{
   let init:Message|null=null;
   // Detached like a turn, so terminateProcessTree can signal the whole group.
   const launch=shimLaunch(file,['-p','--input-format','stream-json','--output-format','stream-json','--verbose','--no-session-persistence','--safe-mode','--disable-slash-commands','--setting-sources','','--strict-mcp-config','--tools','']);
   const child=spawnCli(launch.file,launch.args,{cwd,env,detached:process.platform!=='win32'});
   this.track(child);
   const lines=new RecordSplitter('\n',MAX_CLAUDE_LINE);let done=false;
   const finish=(error:Error|null,usage:Message|null=null)=>{if(done)return;done=true;clearTimeout(timer);this.untrack(child);child.stdout.removeAllListeners('data');child.stderr.removeAllListeners('data');if(!child.stdin.destroyed)child.stdin.end();this.stopChild(child);error||!init?reject(error??Error('Claude Code refused the connection.')):resolve([init,usage]);};
   const timer=setTimeout(()=>finish(Error('Claude Code did not respond. Check that it runs in your terminal.')),30000);
   child.stdout.setEncoding('utf8');
   child.stdout.on('data',(chunk:string)=>{
    if(done)return;
    for(const raw of lines.push(chunk)){
     if(done)return;
     const line=raw.trim();
     if(!line)continue;
     let message:Message;try{message=record(JSON.parse(line.trim()));}catch{continue;}
     const response=record(message.response);
     if(message.type==='control_response'&&response.request_id==='owla-init'){
      if(response.subtype!=='success'){finish(Error(typeof response.error==='string'?response.error:'Claude Code refused the connection.'));continue;}
      init=record(response.response);
      if(!withUsage)finish(null);
      else child.stdin.write(JSON.stringify({type:'control_request',request_id:'owla-usage',request:{subtype:'get_usage'}})+'\n');
     }
     // Older Claude Code versions may not know get_usage; the connection still succeeds.
     if(message.type==='control_response'&&response.request_id==='owla-usage')finish(null,response.subtype==='success'?record(response.response):null);
    }
    if(lines.overflow)finish(Error('Claude Code sent a protocol message that was too large.'));
   });
   // A bounded stderr tail names the cause of a handshake death instead of a
   // bare "exited during connection." (failure audit P3, the codex F4 class).
   let stderrTail='';child.stderr.setEncoding('utf8');child.stderr.on('data',(chunk:string)=>{stderrTail=(stderrTail+chunk).slice(-4000);});
   const stderrCause=()=>{const line=stderrTail.split('\n').map(item=>item.trim()).filter(Boolean).pop();return line?' Last error: '+line.slice(0,300):'';};
   child.on('error',error=>finish(Error('Claude Code could not be started: '+error.message+stderrCause())));
   child.on('exit',()=>afterOutput(child,()=>finish(Error('Claude Code exited during connection.'+stderrCause()))));
   child.stdin.on('error',()=>{});
   child.stdin.write(JSON.stringify({type:'control_request',request_id:'owla-init',request:{subtype:'initialize'}})+'\n');
  });
 }

 private acceptRateLimit(info:unknown){
  const snapshot=decodeClaudeRateLimit(info);
  if(!snapshot)return;
  // Older Claude reports carry only the triggering window; merging keeps the
  // other plan windows alive (providers U2). get_usage reports stay replace=true.
  this.usage=updateUsage(this.usage,snapshot);
  this.usageUpdatedAt=Date.now();this.usageError='';
  this.exhaustion=claudeExhaustion(this.usage);
  this.onUsage();
 }

 async run(options:ProviderRunOptions):Promise<ProviderRunResult>{
  return runWithReplayFallback(options,(turn,continued)=>this.runTurn(turn,continued),()=>!!this.exhaustion?.exhausted);
 }

 private async runTurn(requested:ProviderRunOptions,continued:()=>void):Promise<ProviderRunResult>{
  let options=requested;
  await waitForTurn(this.connect(options.executable,options.cwd),options.signal);
  options.signal.throwIfAborted();
  const env=this.env(),generation=this.generation;
  const sessionKey=liveSessionKey(options,[options.effort,this.environmentSignIn]);
  const kept=this.live.take(options.chat?.token,sessionKey,promptChars(options.chat?.text??'',options.chat?.images??[]));
  let child:ChildProcessWithoutNullStreams,lines:RecordSplitter;
  if(kept&&options.chat){
   continued();
   ({child,lines}=kept.value);
   child.removeAllListeners();child.stdout.removeAllListeners('data');child.stderr.removeAllListeners('data');child.stdin.removeAllListeners('error');
   options={...options,text:options.chat.text,images:options.chat.images};
  }else{
   const launch=shimLaunch(this.executable,claudeArguments(options.model,options.effort,options.instructions,options.tools,options.web));
   child=spawnCli(launch.file,launch.args,{cwd:options.cwd||homedir(),env,detached:process.platform!=='win32'});
   lines=new RecordSplitter('\n',MAX_CLAUDE_LINE);
   this.track(child);
  }
  // Claude Code would write the rest of this reply after Obsidian quit.
  const replied=trackServer(child);
  const counted=countingTurn(options,(kept?.chars??0)+promptChars(options.text,options.images));options=counted.options;
  let resting=false;
  const sources=new Map<string,string>();
  // Bounded so a long turn with many searches cannot grow the map without limit.
  const addSource=(url:string,title:string)=>{if(sources.size<500||sources.has(url))sources.set(url,title.slice(0,200));};
  let streamed='',lastAssistant='',stderr='',usedWeb=false,newMessage=false;
  this.exhaustion=null;
  try{
   const result=await new Promise<ProviderRunResult>((resolve,reject)=>{
    let settled=false;
    const send=(value:unknown)=>{if(settled||child.stdin.destroyed||child.stdin.writableEnded)return;child.stdin.write(JSON.stringify(value)+'\n');};
    const finish=(error:Error|null,result?:ProviderRunResult)=>{
     if(settled)return;settled=true;
     options.signal.removeEventListener('abort',abort);
     // Release the turn's buffers and callbacks at once: nothing may stream into
     // a finished view, run a tool or hold the reply text alive after settling.
     child.stdout.removeAllListeners('data');
     child.stderr.removeAllListeners('data');
     streamed='';lastAssistant='';stderr='';sources.clear();
     error?reject(error):resolve(result!);
    };
    const abort=()=>{
     send({type:'control_request',request_id:'owla-interrupt',request:{subtype:'interrupt'}});
     finish(Error('Stopped.'));
    };
    options.signal.addEventListener('abort',abort,{once:true});
    if(options.signal.aborted){finish(Error('Stopped.'));return;}
    const openCalls=new Map<unknown,AbortController>();
    const answerMcp=async(requestId:string,message:Message)=>{
     const id=message.id,method=message.method,params=record(message.params);
     let result:unknown={};
     try{
      if(method==='initialize')result={protocolVersion:typeof params.protocolVersion==='string'?params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:CLAUDE_MCP_SERVER,version:'1'}};
      else if(method==='tools/list')result={tools:options.tools.map(tool=>({name:tool.name,description:tool.description,inputSchema:tool.inputSchema}))};
      else if(method==='tools/call'){
       const name=typeof params.name==='string'?params.name:'';
       // A cancelled turn must not start new vault work, whatever arrives next.
       if(settled||options.signal.aborted)result={content:[{type:'text',text:'Stopped.'}],isError:true};
       // Only the tools offered for this turn may run, whatever the model names.
       else if(!options.tools.some(tool=>tool.name===name))result={content:[{type:'text',text:'This tool is not available in this mode.'}],isError:true};
       else{
        const call=new AbortController();
        openCalls.set(id,call);
        try{result={content:toolContent(await options.tool(name,params.arguments??{},call.signal))};}
        catch(error){result={content:[{type:'text',text:error instanceof Error?error.message:String(error)}],isError:true};}
        finally{openCalls.delete(id);}
       }
      // Claude Code gave up on one call; a question card must not outlive it.
      }else if(method==='notifications/cancelled')openCalls.get(params.requestId)?.abort();
     }finally{
      send({type:'control_response',response:{subtype:'success',request_id:requestId,response:{mcp_response:id===undefined?{}:{jsonrpc:'2.0',id,result}}}});
     }
    };
    const ask=()=>{
     const images=options.images.flatMap(url=>{const image=imageBlock(url);return image?[{type:'image',source:{type:'base64',media_type:image.mediaType,data:image.data}}]:[];});
     send({type:'user',message:{role:'user',content:[{type:'text',text:options.text},...images]},parent_tool_use_id:null,session_id:''});
    };
    const handle=(message:Message)=>{
     if(settled)return;
     const type=message.type;
     if(type==='control_request'){
      const request=record(message.request),requestId=typeof message.request_id==='string'?message.request_id:'';
      if(request.subtype==='mcp_message')void answerMcp(requestId,record(request.message));
      // OWLA allows tools up front; anything else that asks is denied.
      else if(request.subtype==='can_use_tool')send({type:'control_response',response:{subtype:'success',request_id:requestId,response:{behavior:'deny',message:'Not available in OWLA.'}}});
      else send({type:'control_response',response:{subtype:'error',request_id:requestId,error:'Unsupported by OWLA.'}});
      return;
     }
     if(type==='control_response'){
      const response=record(message.response);
      if(response.request_id==='owla-init'){
       if(response.subtype!=='success'){finish(Error(typeof response.error==='string'?response.error:'Claude Code refused the session.'));return;}
       ask();
      }
      return;
     }
     if(type==='stream_event'){
      const event=record(message.event),delta=record(event.delta);
      if(message.parent_tool_use_id==null&&event.type==='content_block_delta'&&delta.type==='text_delta'&&typeof delta.text==='string'){const part=newMessage?nextParagraph(streamed,delta.text):delta.text;newMessage=false;streamed+=part;options.onText(part);}
      else if(message.parent_tool_use_id==null&&event.type==='message_start')newMessage=true;
      return;
     }
     if(type==='assistant'){
      const content=list(record(message.message).content).map(record);
      const text=content.filter(block=>block.type==='text').map(block=>typeof block.text==='string'?block.text:'').join('');
      if(text)lastAssistant=text;
      for(const block of content)if(block.type==='tool_use'||block.type==='server_tool_use'){
       const name=(typeof block.name==='string'?block.name:'').replace(CLAUDE_TOOL_PREFIX,'');
       if(name==='WebSearch'||name==='web_search'){usedWeb=true;const query=record(block.input).query;options.onActivity('Searched the web'+(typeof query==='string'?': '+query:''));}
      }
      return;
     }
     if(type==='user'){
      // WebSearch results arrive as tool results; collect the links as sources.
      for(const block of list(record(message.message).content).map(record)){
       if(block.type!=='tool_result')continue;
       const collect=(value:unknown)=>{
        if(!value||typeof value!=='object')return;
        if(Array.isArray(value)){for(const item of value)collect(item);return;}
        const recordValue=value as Record<string,unknown>;
        const title=recordValue.title,url=recordValue.url;
        if(typeof title==='string'&&typeof url==='string'&&/^https?:\/\//.test(url))addSource(url,title);
        for(const key of Object.keys(recordValue))collect(recordValue[key]);
       };
       if(typeof block.content==='string'){try{collect(JSON.parse(block.content));}catch{for(const match of block.content.matchAll(/"title":"([^"]{1,200})","url":"(https?:\/\/[^"]+)"/g))addSource(match[2],match[1]);}}else collect(block.content);
      }
      return;
     }
     if(type==='rate_limit_event'){this.acceptRateLimit(message.rate_limit_info);return;}
     if(type==='result'){
      if(message.is_error===true||message.subtype!=='success'){
       const errors=list(message.errors).filter((item):item is string=>typeof item==='string');
       const detail=[typeof message.result==='string'?message.result:'',...errors,typeof message.api_error_status==='number'?'HTTP '+message.api_error_status:''].filter(Boolean).join(' ')||'Claude Code could not complete the reply.';
       this.exhaustion=this.exhaustion?.exhausted?this.exhaustion:claudeExhaustion(this.usage,detail);
       finish(Error(friendlyClaudeError(detail)));
       return;
      }
      const last=typeof message.result==='string'&&message.result?message.result:(lastAssistant||streamed);
      // The result holds only the message after the last tool call. What was shown before it is part of the reply, as with the other providers.
      const text=streamed.trimEnd().endsWith(last.trim())?streamed:last;
      if(options.requireWeb&&!usedWeb){finish(Error('Claude Code did not run live web search. No online answer was verified.'));return;}
      const tokens=claudeTokens(message.usage);
      finish(null,{text,sources:usedWeb?webSources(text,sources):[],...(tokens?{tokens}:{})});
     }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',(chunk:string)=>{
     if(settled)return;
     for(const raw of lines.push(chunk)){
      const line=raw.trim();
      if(!line)continue;
      let message:Message;try{message=record(JSON.parse(line.trim()));}catch{continue;}
      try{handle(message);}catch(error){finish(error instanceof Error?error:Error(String(error)));}
     }
     if(lines.overflow)finish(Error('Claude Code sent a protocol message that was too large.'));
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data',(chunk:string)=>{stderr=(stderr+chunk).slice(-4000);});
    child.on('error',error=>finish(Error('Claude Code could not be started: '+error.message)));
    child.on('exit',()=>afterOutput(child,()=>{
     if(settled)return;
     if(generation!==this.generation){finish(Error('Claude Code disconnected.'));return;}
     const detail=stderr.trim();
     if(detail)this.exhaustion=this.exhaustion?.exhausted?this.exhaustion:claudeExhaustion(this.usage,detail);
     finish(Error(detail?friendlyClaudeError(detail):'Claude Code exited before replying. Your draft is preserved; try again.'));
    }));
    child.stdin.on('error',()=>{});
    if(kept)ask();
    else send({type:'control_request',request_id:'owla-init',request:{subtype:'initialize',sdkMcpServers:[CLAUDE_MCP_SERVER]}});
   });
   // Only a turn that completed is continued; a stopped or failed one is replayed.
   if(!options.chat||generation!==this.generation||child.exitCode!==null||child.signalCode!==null||child.stdin.destroyed)return result;
   const session=this.keepSession({child,lines},sessionKey,counted.chars());
   resting=true;replied(); // A waiting process ends with its stdin. keepSession owns the process now, also when it refused to keep it.
   return session?{...result,session}:result;
  }finally{
   if(!resting){this.untrack(child);this.release(child);}
  }
 }

 /** Keeps a finished turn's process for the follow-up. One that exits, or asks for anything while no turn runs, is dropped. */
 private keepSession(session:ClaudeSession,key:string,chars:number):string|undefined{
  const {child,lines}=session,drop=()=>this.live.remove(session);
  child.removeAllListeners();child.stdin.removeAllListeners('error');
  child.on('error',drop);child.on('exit',drop);child.stdin.on('error',drop);
  child.stderr.on('data',()=>{/* Drained so the process cannot block. */});
  child.stdout.on('data',(chunk:string)=>{
   for(const raw of lines.push(chunk)){
    let message:Message;try{message=record(JSON.parse(raw));}catch{continue;}
    if(message.type==='control_request'){drop();return;}
   }
   if(lines.overflow)drop();
  });
  return this.live.keep(session,key,chars);
 }

 /** Ends a process that serves no turn any more. */
 private release(child:ChildProcessWithoutNullStreams){
   if(!child.stdin.destroyed)child.stdin.end();
   // A child that never spawned (no PID) or already exited needs no grace timer:
   // on POSIX a failed spawn never emits 'exit', so the timer would linger dead.
   if(child.pid===undefined||child.exitCode!==null||child.signalCode!==null)this.stopChild(child);
   else{
    // Give Claude a moment to flush and exit on its own, then stop the tree.
    const timer=setTimeout(()=>this.stopChild(child),2000);
    child.once('exit',()=>clearTimeout(timer));
   }
 }

 async signIn():Promise<void>{throw Error('Claude Code uses your existing sign-in. Run claude in your terminal and log in, then reconnect.');}

 /**
  * Claude Code reports usage only while a reply runs. OWLA keeps the last
  * report and treats a window as reset once its reset time has passed.
  */
 async readUsage():Promise<UsageSnapshot|null>{
  if(this.executable){
   try{const [,usage]=await this.handshake(this.executable,this.cwd||homedir(),this.env(),true);this.acceptUsage(usage);}
   catch(e){if(!this.usage){this.usageError=friendlyClaudeError(e);throw e;}}
  }
  if(this.usage){this.exhaustion=claudeExhaustion(this.usage);return this.usage;}
  this.usageError='Claude Code did not report plan usage. Connect Claude Code, then refresh.';
  throw Error(this.usageError);
 }

 private acceptUsage(response:Message|null){
  const snapshot=response&&decodeClaudeUsage(response);
  if(!snapshot)return;
  this.usage=updateUsage(this.usage,snapshot,true);
  this.usageUpdatedAt=Date.now();this.usageError='';
  this.exhaustion=claudeExhaustion(this.usage);
  this.onUsage();
 }

 /**
  * Stops a child's whole process tree: SIGTERM first, then SIGKILL if it has
  * not exited shortly after, so a hung or SIGTERM-ignoring CLI cannot outlive
  * the turn, the connection or the plugin. An already-exited child is only
  * swept once for lingering group members (never re-targeted on Windows,
  * where its PID may already be reused); a child that never spawned has no
  * tree to stop and schedules no escalation timer. On Windows the first
  * taskkill /T /F already terminates unconditionally, so the escalation is
  * a no-op there beyond the exit-cleared timer.
  */
 private stopChild(child:ChildProcessWithoutNullStreams){
  const exited=child.exitCode!==null||child.signalCode!==null;
  terminateProcessTree(child,'SIGTERM');
  if(exited||child.pid===undefined)return;
  const force=setTimeout(()=>terminateProcessTree(child,'SIGKILL'),2000);
  child.once('exit',()=>clearTimeout(force));
 }

 disconnect(status='Not connected'):void{
  this.generation++;
  for(const child of this.children)this.stopChild(child);
  this.live.clear();
  this.children.clear();
  this.loggedIn=false;this.models=[];this.accountType='';this.connectionKey='';this.connecting=null;
  this.setStatus(status);
 }
}

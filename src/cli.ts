import {ChildProcessWithoutNullStreams, spawn as nativeSpawn} from 'node:child_process';
import {accessSync,constants,existsSync,readdirSync,statSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,delimiter,dirname,extname,isAbsolute,join,posix,win32} from 'node:path';
import {clearTimeout as cancelTimeout,setImmediate as scheduleImmediate,setTimeout as scheduleTimeout} from 'node:timers';
import spawn from 'cross-spawn';

const windowsExtensions=['.com','.exe','.bat','.cmd'];

export function isCliExecutable(file:string,platform:NodeJS.Platform=process.platform):boolean{
 const absolute=(value:string)=>platform==='win32'?win32.isAbsolute(value):isAbsolute(value);
 if(!absolute(file))return false;
 if(platform==='win32'&&!windowsExtensions.includes(win32.extname(file).toLowerCase()))return false;
 try{
  if(!statSync(file).isFile())return false;
  if(platform!=='win32')accessSync(file,constants.X_OK);
  return true;
 }catch{return false;}
}

export function findCliExecutable(name:string,path:string,directories:string[]=[],platform:NodeJS.Platform=process.platform):string{
 // Windows PATH entries are ';'-separated and absolute with a drive letter. The
 // platform is a parameter so the Windows rules can be tested from any host.
 const separator=platform==='win32'?';':delimiter;
 const absolute=(value:string)=>platform==='win32'?win32.isAbsolute(value):isAbsolute(value);
 // Linux: a program in a version manager's folder is used only when neither the
 // usual folders nor the PATH has it, so the user's own order wins.
 const late=platform==='linux'?new Set(linuxCliDirectories()):new Set<string>();
 const paths=[...new Set([...directories.filter(value=>!late.has(value)),...path.split(separator).map(value=>value.trim().replace(/^"(.*)"$/,'$1')),...directories.filter(value=>late.has(value))])]
  .filter(absolute);
 const extensions=platform==='win32'
  ?(extname(name)?['']:windowsExtensions)
  :[''];
 const joinPath=(...parts:string[])=>platform==='win32'?win32.join(...parts):join(...parts);
 for(const directory of paths){
  for(const extension of extensions){
   const candidate=joinPath(directory,name+extension);
   if(isCliExecutable(candidate,platform))return candidate;
  }
 }
 return '';
}

/** Node.js versions installed with nvm, newest first. */
function nvmDirectories(home:string,env:NodeJS.ProcessEnv):string[]{
 const root=posix.join(env.NVM_DIR||posix.join(home,'.nvm'),'versions','node');
 let names:string[];try{names=readdirSync(root);}catch{return [];}
 const version=(name:string)=>(/^v(\d+)\.(\d+)\.(\d+)$/.exec(name)??[]).slice(1).map(Number);
 return names.filter(name=>version(name).length===3)
  .sort((a,b)=>{const x=version(a),y=version(b);return y[0]-x[0]||y[1]-x[1]||y[2]-x[2];})
  .map(name=>posix.join(root,name,'bin'));
}
/**
 * Where Linux package and version managers put command line programs. They add
 * these folders to the PATH in a shell profile (often only ~/.bashrc), which an
 * app started from the desktop does not read.
 */
export function linuxCliDirectories(home=homedir(),env:NodeJS.ProcessEnv=process.env):string[]{
 const data=posix.join(home,'.local','share');
 return [
  ...(env.PNPM_HOME?[env.PNPM_HOME]:[]),
  // npm's documented prefix for global installs without sudo.
  posix.join(home,'.npm-global','bin'),
  posix.join(data,'pnpm'),posix.join(data,'pnpm','bin'),
  posix.join(home,'.volta','bin'),posix.join(home,'.bun','bin'),
  posix.join(data,'mise','shims'),posix.join(home,'.asdf','shims'),
  posix.join(data,'fnm','aliases','default','bin'),
  ...nvmDirectories(home,env),
  '/home/linuxbrew/.linuxbrew/bin','/snap/bin',
 ];
}

export function defaultCliDirectories(extra:string[]=[],platform:NodeJS.Platform=process.platform,home=homedir(),env:NodeJS.ProcessEnv=process.env):string[]{
 if(platform==='win32'){
  // npm's global shims, the Claude Code native installer and the per-user
  // package managers that install CLI tools on Windows. win32.join keeps the
  // separators correct when the rules are exercised from a POSIX host.
  const dirs=[win32.join(home,'.local','bin'),win32.join(home,'.claude','local')];
  if(env.APPDATA)dirs.push(win32.join(env.APPDATA,'npm'));
  if(env.LOCALAPPDATA){
   dirs.push(win32.join(env.LOCALAPPDATA,'Programs','OpenCode'));
   dirs.push(win32.join(env.LOCALAPPDATA,'pnpm'));
   // OpenAI's install.ps1. An Obsidian that was already open does not see the PATH it adds.
   dirs.push(win32.join(env.LOCALAPPDATA,'Programs','OpenAI','Codex','bin'));
  }
  dirs.push(win32.join(home,'scoop','shims'),win32.join(home,'.volta','bin'),win32.join(home,'.bun','bin'));
  return [...dirs,...extra];
 }
 if(platform==='linux')return ['/usr/local/bin',posix.join(home,'.local','bin'),...extra,...linuxCliDirectories(home,env)];
 return ['/usr/local/bin','/opt/homebrew/bin',posix.join(home,'.local','bin'),...extra];
}

export function defaultStorageDirectory(platform=process.platform,home=homedir(),env:NodeJS.ProcessEnv=process.env):string{
 const path=platform==='win32'?win32:{join};
 if(platform==='win32')return path.join(env.LOCALAPPDATA||path.join(home,'AppData','Local'),'OWLA Butler');
 if(platform==='darwin')return path.join(home,'Library','Application Support','OWLA Butler');
 return path.join(env.XDG_DATA_HOME||path.join(home,'.local','share'),'OWLA Butler');
}
/**
 * The PATH handed to a provider child: the inherited PATH plus private bin
 * directories, joined with the host's separator. Windows uses ';', macOS and
 * Linux ':' (W3); the platform is a parameter so this is tested everywhere.
 */
export function extendedPath(pathValue:string|undefined,directories:string[],platform:NodeJS.Platform=process.platform):string{
 return [pathValue,...directories].filter(Boolean).join(platform==='win32'?';':':');
}
/**
 * Reads PATH from an environment regardless of key casing. Windows exposes the
 * variable as `Path` in a normal GUI/Explorer-launched process; spreading
 * `process.env` into a plain object keeps that casing, and a plain object is
 * case-sensitive, so `env.PATH` is then undefined. Node's process.env itself is
 * case-insensitive on Windows, but a copy of it is not. Every caller builds the
 * child PATH explicitly with extendedPath, so the inherited value must be found
 * by comparing lower-cased keys.
 */
export function envPath(env:NodeJS.ProcessEnv):string{
 for(const [key,value] of Object.entries(env))if(key.toLowerCase()==='path')return value??'';
 return '';
}

type CliSpawnOptions={cwd?:string;env?:NodeJS.ProcessEnv;detached?:boolean};

/**
 * Variables that change how a spawned assistant executes before its own code
 * runs: module preload hooks and search paths (Node, Bun, Python, Perl),
 * dynamic library injection and disabled TLS checks. No
 * assistant needs them, so every provider drops them. Proxies and custom
 * certificate bundles stay, because enterprise setups need them to reach the
 * provider at all.
 */
export const UNSAFE_EXECUTION_ENV=[
 'NODE_OPTIONS','NODE_PATH','NODE_MODULE_PATH','NODE_TLS_REJECT_UNAUTHORIZED',
 'ELECTRON_RUN_AS_NODE','BUN_OPTIONS','BUN_INSTALL',
 'DYLD_INSERT_LIBRARIES','DYLD_LIBRARY_PATH','DYLD_FRAMEWORK_PATH',
 'LD_PRELOAD','LD_LIBRARY_PATH','PYTHONPATH','PYTHONHOME','PYTHONSTARTUP',
 'PERL5LIB','PERL5OPT','RUBYOPT','RUBYLIB','BASH_ENV','ENV','ZDOTDIR',
 // Git can execute commands from inherited config (core.sshCommand, aliases,
 // pager, template hooks); editors/pagers launch programs of the variable's
 // choosing; UV_PYTHON/VIRTUAL_ENV pick a foreign Python interpreter
 // (SECURITY-AUDIT-3.6.2 L9).
 'GIT_CONFIG_COUNT','GIT_SSH_COMMAND','GIT_EXEC_PATH','GIT_TEMPLATE_DIR','GIT_PAGER',
 'PAGER','EDITOR','VISUAL','UV_PYTHON','VIRTUAL_ENV',
 // Windows resolution hijacks: PATHEXT chooses which extension runs and
 // PSModulePath chooses PowerShell's modules; unset, both fall back to the
 // system defaults (Hermes .env parity, round-2 security W-F5).
 'PATHEXT','PSMODULEPATH',
];
/** Environment-key families stripped by prefix: git's inline config pairs. */
export const UNSAFE_EXECUTION_ENV_PREFIXES=['GIT_CONFIG_KEY_','GIT_CONFIG_VALUE_'];

/**
 * API keys and endpoint overrides. Codex and Claude Code sign in with their
 * own subscription, so a key would switch them to API billing and an endpoint
 * override would send the conversation and the signed-in session somewhere
 * other than the provider the user chose. OpenCode is the exception: it reads
 * provider keys from the environment by design, so it keeps them.
 */
export const UNSAFE_CREDENTIAL_ENV=[
 'OPENAI_API_KEY','CODEX_API_KEY','AZURE_OPENAI_API_KEY',
 'OPENAI_BASE_URL','OPENAI_API_BASE','OPENAI_ORGANIZATION',
 'ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','ANTHROPIC_BASE_URL',
];
/**
 * Unrelated service credentials stripped from subscription-only children on
 * every host. OpenCode's explicit keepCredentials path keeps provider keys.
 */
export const WINDOWS_CREDENTIAL_ENV=[
 'AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','AWS_SESSION_TOKEN','AWS_PROFILE',
 'GH_TOKEN','GITHUB_TOKEN','GITHUB_PAT',
 'NPM_TOKEN','NPM_CONFIG_TOKEN','NPM_CONFIG_AUTHTOKEN',
 'AZURE_CLIENT_SECRET','AZURE_STORAGE_KEY','GOOGLE_APPLICATION_CREDENTIALS',
 'CLOUDFLARE_API_TOKEN','DATABASE_URL','SLACK_TOKEN','DISCORD_TOKEN','TELEGRAM_BOT_TOKEN',
];

/** The Windows system directory, as Windows itself records it. */
export function windowsSystemDirectory(env:NodeJS.ProcessEnv=process.env):string{
 // Windows env names are case-insensitive, but a spread copy of process.env
 // keeps the host's casing (SYSTEMROOT/WINDIR on a normal Windows install), so
 // the keys are scanned rather than indexed (the envPath rule, W4).
 let systemRoot='',windir='';
 for(const [key,value] of Object.entries(env)){
  const lower=key.toLowerCase();
  if(lower==='systemroot'&&!systemRoot&&value)systemRoot=value;
  else if(lower==='windir'&&!windir&&value)windir=value;
 }
 return systemRoot||windir||'C:\\Windows';
}
/**
 * The environment-derived system directory, checked before it is used on a real
 * Windows host. A redirected SystemRoot/windir could otherwise choose both the
 * interpreter for a command shim and the tool that kills a process tree. The
 * value must be absolute, free of traversal and contain the system's own
 * cmd.exe; anything else falls back to the default Windows directory. Off
 * Windows the composition stays pure so the rules are testable on every host.
 */
export function trustedSystemDirectory(env:NodeJS.ProcessEnv=process.env):string{
 const configured=windowsSystemDirectory(env);
 if(process.platform!=='win32')return configured;
 const normalized=win32.normalize(configured);
 if(configured.split(/[\\/]+/).includes('..')||!win32.isAbsolute(normalized))return 'C:\\Windows';
 // Existence of cmd.exe alone is not system identity: an attacker-owned folder
 // can plant one. Require the characteristic core system DLLs too, which a
 // planted fake directory does not carry; anything short falls back to the
 // default directory. The validated spelling is kept so the pinned ComSpec
 // matches the caller environment exactly. (The protected SYSTEM registry hive
 // is not statable by a normal user, so it cannot serve as the probe.)
 const system32=win32.join(normalized,'System32');
 const required=['cmd.exe','ntdll.dll','kernel32.dll'];
 if(!required.every(name=>existsSync(win32.join(system32,name))))return 'C:\\Windows';
 return normalized;
}
/** The system's own cmd.exe: the only interpreter OWLA lets run a Windows command shim. */
export function comSpecPath(env:NodeJS.ProcessEnv=process.env):string{
 return win32.join(windowsSystemDirectory(env),'System32','cmd.exe');
}
/** The validated system cmd.exe used at runtime. */
export function trustedComSpecPath(env:NodeJS.ProcessEnv=process.env):string{
 return win32.join(trustedSystemDirectory(env),'System32','cmd.exe');
}
/** The system's own tool for terminating a whole process tree by PID. */
export function taskkillPath(env:NodeJS.ProcessEnv=process.env):string{
 return win32.join(windowsSystemDirectory(env),'System32','taskkill.exe');
}
/** The validated system taskkill.exe used at runtime. */
export function trustedTaskkillPath(env:NodeJS.ProcessEnv=process.env):string{
 return win32.join(trustedSystemDirectory(env),'System32','taskkill.exe');
}
/**
 * Whether Windows command shims (.cmd, .bat) can run safely. cross-spawn
 * interprets them with `process.env.comspec || 'cmd.exe'`, read from this
 * process's environment rather than the child's
 * (node_modules/cross-spawn/lib/parse.js), so a redirected ComSpec variable
 * would choose which program interprets an assistant. OWLA runs a shim only
 * when the variable names the system's own cmd.exe, or is unset. The comparison
 * uses the validated system path so a redirected SystemRoot cannot make a
 * foreign interpreter look trusted.
 */
export function shimInterpreterTrusted(platform:NodeJS.Platform=process.platform,env:NodeJS.ProcessEnv=process.env):boolean{
 if(platform!=='win32')return true;
 // Scan for any casing: a copied Windows env may carry COMSPEC or ComSpec.
 let comspec='';
 for(const [key,value] of Object.entries(env))if(key.toLowerCase()==='comspec'&&value){comspec=value;break;}
 if(!comspec)return true;
 const normalize=(value:string)=>value.replace(/\//g,'\\').toLowerCase();
 return normalize(comspec)===normalize(trustedComSpecPath(env));
}

/**
 * Obsidian from Flathub runs in a Flatpak sandbox that points the XDG folders at
 * its own private copies. An assistant started from there would not find the
 * sign-in and settings the user made in a terminal, so it gets the user's real
 * folders back: Flatpak passes them on as HOST_XDG_*, and leaves those unset
 * when the user has the defaults.
 */
function restoreHostFolders(env:NodeJS.ProcessEnv):void{
 if(!env.FLATPAK_ID)return;
 for(const key of ['XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_CACHE_HOME','XDG_STATE_HOME']){
  const host=env['HOST_'+key];
  if(host)env[key]=host;else delete env[key];
 }
}
/** Appended to "… was not found" when Obsidian's sandbox can be the reason. */
export function sandboxHint(platform:NodeJS.Platform=process.platform,env:NodeJS.ProcessEnv=process.env):string{
 if(platform!=='linux'||!env.FLATPAK_ID)return '';
 return ' Obsidian runs as a Flatpak here, so OWLA can only start programs installed in your home folder, such as ~/.local/bin, and not those in /usr.';
}

/** The environment of a spawned assistant, without the variables above. */
export function sanitizedEnv(env:NodeJS.ProcessEnv=process.env,{keepCredentials=false,platform=process.platform}:{keepCredentials?:boolean;platform?:NodeJS.Platform}={}):NodeJS.ProcessEnv{
 const result:NodeJS.ProcessEnv={...env};
 const blocked=new Set([
  ...UNSAFE_EXECUTION_ENV,
  ...(!keepCredentials?[...UNSAFE_CREDENTIAL_ENV,...WINDOWS_CREDENTIAL_ENV]:[]),
  ...(platform==='win32'?['COMSPEC']:[]),
 ].map(key=>key.toUpperCase()));
 // Windows treats environment names case-insensitively; a plain object does
 // not. Strip every spelling before Node picks which duplicate to forward.
 for(const key of Object.keys(result)){
  const upper=key.toUpperCase();
  if(blocked.has(upper)||UNSAFE_EXECUTION_ENV_PREFIXES.some(prefix=>upper.startsWith(prefix)))delete result[key];
 }
 if(platform==='win32'){
  // Command shims, and anything the assistant itself runs, interpret through
  // ComSpec; it is pinned to the validated system cmd.exe rather than inherited.
  result.ComSpec=trustedComSpecPath(result);
 }
 if(platform==='linux')restoreHostFolders(result);
 return result;
}

/**
 * cross-spawn reads `process.env.comspec` from THIS process when it picks the
 * interpreter for a `.cmd`/`.bat` shim (node_modules/cross-spawn/lib/parse.js).
 * When the variable is unset it falls back to a PATH-resolved `cmd.exe`, which
 * could select a different program. Pin the validated system interpreter for
 * the single synchronous spawn call, then restore the environment (W1). No-op
 * off Windows and when the parent already names an interpreter.
 */
export function withPinnedShimInterpreter<T>(run:()=>T):T{
 if(process.platform!=='win32'||process.env.comspec)return run();
 process.env.ComSpec=trustedComSpecPath();
 try{return run();}finally{delete process.env.ComSpec;}
}

/**
 * Control characters cmd.exe misparses in a wrapped shim command line. A CR or
 * LF truncates the /c command at that point (probe-verified on Windows): the
 * shim receives only the arguments before it and the rest of the command line
 * — including any isolation overrides after it — is silently dropped. Tab is
 * safe inside the quoted arguments; NUL is rejected by Node itself.
 */
// eslint-disable-next-line no-control-regex -- control characters must be detected in a shim command line so it can be refused
const SHIM_CONTROL_CHARS=/[\u0000-\u0008\u000A-\u001F]/;

/**
 * Assistants installed with npm start through `#!/usr/bin/env node`. On Linux
 * the first `node` on a desktop app's PATH is often the distribution's older
 * one, not the one the assistant was installed with, which sits beside it. When
 * the PATH has no `node` at all, the one from a version manager is added last.
 */
export function withOwnNode(file:string,env:NodeJS.ProcessEnv,platform:NodeJS.Platform=process.platform,directories?:string[]):NodeJS.ProcessEnv{
 if(platform!=='linux'||!env.PATH)return env;
 const directory=dirname(file);
 if(isCliExecutable(join(directory,'node')))return {...env,PATH:directory+':'+env.PATH};
 if(findCliExecutable('node',env.PATH,[],platform))return env;
 const node=findCliExecutable('node','',directories??linuxCliDirectories(),platform);
 return node?{...env,PATH:env.PATH+':'+dirname(node)}:env;
}

export function spawnCli(file:string,args:string[],options:CliSpawnOptions={}):ChildProcessWithoutNullStreams{
 // A Windows command shim is interpreted by the program ComSpec names in this
 // process's environment; OWLA refuses a shim unless that is the system's own
 // cmd.exe (see shimInterpreterTrusted), and pins it if the variable is unset.
 const shim=process.platform==='win32'&&/\.(?:cmd|bat)$/i.test(file);
 if(shim){
  if(!shimInterpreterTrusted())
   throw Error('OWLA cannot run this Windows command shim: the ComSpec variable names a program other than the system Command Prompt. Choose the program’s executable file in settings, or set ComSpec to the Windows cmd.exe.');
  if(SHIM_CONTROL_CHARS.test(file)||args.some(arg=>SHIM_CONTROL_CHARS.test(arg)))
   throw Error('OWLA cannot run this Windows command shim: the command or an argument contains a control character the Command Prompt would misread. Choose the program’s executable file in settings.');
 }
 const spawnChild=()=>spawn(file,args,{...options,...(options.env?{env:withOwnNode(file,options.env)}:{}),shell:false,windowsHide:true,stdio:'pipe'}) as ChildProcessWithoutNullStreams;
 const child=shim?withPinnedShimInterpreter(spawnChild):spawnChild();
 // A pipe error (EPIPE when the child dies mid-write, ERR_STREAM_DESTROYED on
 // end after exit) is emitted asynchronously; with no listener it becomes an
 // uncaught exception and takes the whole plugin host down. Every bridge still
 // receives the event through its own listeners; this default only guarantees
 // that a stream error can never crash Obsidian.
 child.stdin.on('error',()=>{});
 child.stdout.on('error',()=>{});
 child.stderr.on('error',()=>{});
 return child;
}

/**
 * Runs `done` once the child's remaining output has been read. Call it when a
 * child exits or its stdin breaks: the last stderr, which names the cause, can
 * still be unread then, and only 'close' promises that it is not. The wait is
 * bounded because a process the child started can hold the pipes open.
 */
export function afterOutput(child:ChildProcessWithoutNullStreams,done:()=>void,grace=500):void{
 let called=false;
 const run=()=>{if(called)return;called=true;cancelTimeout(timer);child.off('close',run);done();};
 // After a blocked event loop the timer is due before output that is already
 // waiting is read; one more turn of the loop reads it first.
 const timer=scheduleTimeout(()=>scheduleImmediate(run),grace);
 child.once('close',run);
}

export function terminateProcessTree(child:ChildProcessWithoutNullStreams,signal:NodeJS.Signals,platform:NodeJS.Platform=process.platform):void{
 if(platform==='win32'){
  // The tree is terminated by PID. Windows reuses PIDs quickly, so an already
  // exited child is never targeted again: its PID may belong to another
  // process now. taskkill is resolved from the validated system directory and
  // only spawned when it is there; the direct child is the fallback.
  if(child.exitCode!==null||child.signalCode!==null)return;
  const pid=child.pid;
  if(pid){
   const taskkill=trustedTaskkillPath();
   if(existsSync(taskkill)){
    // Re-check at fallback time too: the child may have exited (and Windows
    // may have reused its PID) while taskkill was running. child.kill is
    // handle-based and safe, but an exited child is never targeted again.
    const fallback=()=>{if(child.exitCode!==null||child.signalCode!==null)return;try{child.kill(signal);}catch{return;}};
    try{
     const killer=nativeSpawn(taskkill,['/PID',String(pid),'/T','/F'],{stdio:'ignore',windowsHide:true});
     killer.on('error',fallback);
     killer.on('exit',code=>{if(code!==0)fallback();});
     killer.unref();
    }catch{fallback();}
    return;
   }
  }
  try{child.kill(signal);}catch{return;}
  return;
 }
 try{
  if(process.platform!=='win32'&&child.pid)process.kill(-child.pid,signal);
  else child.kill(signal);
 }catch{
  try{child.kill(signal);}catch{return;}
 }
}

/**
 * Programs that do not end by themselves when Obsidian closes: servers that listen
 * on a socket, and Claude Code, which finishes its reply after its stdin closed.
 * Obsidian does not unload plugins when it quits, so the quit event stops every
 * program listed here.
 */
const servers=new Set<ChildProcessWithoutNullStreams>();
/** Returns a function that takes the program off the list again. */
export function trackServer(child:ChildProcessWithoutNullStreams):()=>void{
 servers.add(child);
 const forget=()=>{servers.delete(child);};
 child.once('exit',forget);
 // A program that could not be started never reports an exit.
 child.once('error',()=>{if(!child.pid)forget();});
 return forget;
}
export const serversRunning=():boolean=>servers.size>0;
/** Asks every tracked server to stop, before the first await, and ends those still there after the grace time. */
export async function stopServers(grace=1500):Promise<void>{
 await Promise.all([...servers].map(child=>new Promise<void>(resolve=>{
  const force=scheduleTimeout(()=>{terminateProcessTree(child,'SIGKILL');resolve();},grace);
  child.once('exit',()=>{cancelTimeout(force);resolve();});
  terminateProcessTree(child,'SIGTERM');
 })));
}

export async function runCli(file:string,args:string[],options:CliSpawnOptions&{
 signal?:AbortSignal;timeout:number;maxBuffer:number;
 /** For commands that report an ordinary answer with this exit code besides 0. */
 answerCode?:number;
}):Promise<string>{
 // Async so an already-aborted signal rejects instead of throwing synchronously
 // at callers that chain .catch() on the returned promise.
 options.signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const {signal,timeout,maxBuffer,answerCode,...spawnOptions}=options;
  const child=spawnCli(file,args,spawnOptions);
  // No runCli caller writes to the child; closing stdin at once lets a command
  // that reads its input to EOF finish instead of hanging until the timeout.
  child.stdin.end();
  const name=basename(file);
  let stdout='',stderr='',settled=false;
  const finish=(error?:Error)=>{
   if(settled)return;
   settled=true;
   cancelTimeout(timer);
   signal?.removeEventListener('abort',abort);
   error?reject(error):resolve(stdout);
  };
  const abort=()=>{
   terminateProcessTree(child,'SIGKILL');
   finish(signal?.reason instanceof Error?signal.reason:Error('The command was cancelled.'));
  };
  const timer=scheduleTimeout(()=>{
   terminateProcessTree(child,'SIGKILL');
   finish(Error('The command '+name+' timed out after '+timeout+' ms.'));
  },timeout);
  const collect=(current:string,chunk:Buffer|string)=>{
   if(settled)return current;
   const next=current+chunk.toString();
   if(Buffer.byteLength(next)>maxBuffer){
    terminateProcessTree(child,'SIGKILL');
    finish(Error('Command output exceeded the '+maxBuffer+' byte limit.'));
    return current;
   }
   return next;
  };
  // Decoded as a stream: a character can be split between two chunks.
  child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
  child.stdout.on('data',(chunk:Buffer|string)=>{stdout=collect(stdout,chunk);});
  child.stderr.on('data',(chunk:Buffer|string)=>{stderr=collect(stderr,chunk);});
  child.on('error',error=>finish(Error('Could not start '+name+': '+error.message)));
  child.on('close',(code,signal)=>{
   if(code===0||(answerCode!==undefined&&code===answerCode))finish();
   else finish(Error(stderr.trim()||'The command '+name+' exited '+(signal?'after '+signal:'with code '+String(code))+'.'));
  });
  if(signal?.aborted)abort();
  else signal?.addEventListener('abort',abort,{once:true});
 });
}

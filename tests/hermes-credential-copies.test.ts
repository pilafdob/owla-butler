// OWLA's private Hermes home holds copies of the user's sign-ins. They exist
// only while Hermes is in use, are readable by the user alone, and removing
// them never reaches the user's own Hermes home.
import {test,type TestContext} from 'node:test';import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chmodSync,existsSync,linkSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,realpathSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {HermesBridge,clearHermesCredentialCopies,hermesCredentialCopies} from '../src/hermes';
import {migrateSettings} from '../src/core';
import {loadMain} from './helpers/load-main';

const isWin=process.platform==='win32';
type Home={sessionCwd:string;ensurePrivateHome(executable:string,web:boolean,endpoint?:{url:string;token:string},realHome?:string):void};
const KEY='OPENROUTER_API_KEY'+'=k1\n';
const dirLink=(target:string,path:string)=>symlinkSync(target,path,isWin?'junction':undefined);

function setup(t:TestContext){
 const root=realpathSync(mkdtempSync(join(tmpdir(),'owla-hermes-copies-')));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const userHome=join(root,'user'),vault=join(root,'storage','vaults','v'),home=join(vault,'hermes-private');
 mkdirSync(join(userHome,'shared'),{recursive:true});mkdirSync(join(userHome,'installs'));
 writeFileSync(join(userHome,'.env'),KEY);writeFileSync(join(userHome,'auth.json'),'user sign-in');
 writeFileSync(join(userHome,'shared','token.json'),'user token');writeFileSync(join(userHome,'installs','big'),'install');
 const connect=()=>{const bridge=new HermesBridge() as unknown as Home;bridge.sessionCwd=join(vault,'hermes-session');bridge.ensurePrivateHome('',false,undefined,userHome);};
 /** A stand-in for the hermes command that records its arguments and whether the key copy still existed. */
 const hermes=join(root,isWin?'hermes.cmd':'hermes'),calls=join(root,'calls');
 writeFileSync(hermes,isWin?'@echo off\r\nif exist "%HERMES_HOME%\\.env" (echo key %*>>"'+calls+'") else (echo nokey %*>>"'+calls+'")\r\n'
  :'#!/bin/sh\nif [ -e "$HERMES_HOME/.env" ]; then echo "key $@"; else echo "nokey $@"; fi >> '+JSON.stringify(calls)+'\n',{mode:0o755});
 const called=()=>existsSync(calls)?readFileSync(calls,'utf8').replace(/"/g,'').trim().split(/\r?\n/):[];
 return {root,userHome,vault,home,connect,hermes,called};
}
/** Every file of the user's home with its content. */
const snapshot=(directory:string):string=>readdirSync(directory,{recursive:true,withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>join(entry.parentPath,entry.name)).sort().map(path=>path+'\n'+readFileSync(path,'utf8')).join('\n');

test('clearing removes the key copy and copied sign-ins, keeps links and gateway state, and a reconnect restores it',async t=>{
 const {userHome,home,connect}=setup(t),before=snapshot(userHome);
 connect();
 assert.equal(readFileSync(join(home,'.env'),'utf8'),KEY);
 // What the Windows fallback leaves when links are refused, and an old build's vault copy.
 rmSync(join(home,'auth.json'));writeFileSync(join(home,'auth.json'),'copied sign-in');
 rmSync(join(home,'shared'),{recursive:true,force:true});mkdirSync(join(home,'shared'));writeFileSync(join(home,'shared','token.json'),'copied token');
 dirLink(userHome,join(home,'shared','into-user-home'));
 mkdirSync(join(home,'vault'));writeFileSync(join(home,'vault','key'),'copied vault');
 writeFileSync(join(home,'state.db'),'owla sessions');
 assert.deepEqual(await clearHermesCredentialCopies({homes:[home],executable:'missing',unused:()=>true,userHome}),[]);
 for(const name of ['.env','auth.json','shared','vault'])assert.equal(existsSync(join(home,name)),false,name);
 assert.equal(readFileSync(join(home,'state.db'),'utf8'),'owla sessions');
 assert.ok(lstatSync(join(home,'installs')).isSymbolicLink(),'a link holds no copy and stays');
 assert.equal(snapshot(userHome),before,'the user’s own Hermes home is unchanged');
 connect();
 assert.equal(readFileSync(join(home,'.env'),'utf8'),KEY);
 assert.equal(readFileSync(join(home,'auth.json'),'utf8'),'user sign-in');
 assert.equal(readFileSync(join(home,'state.db'),'utf8'),'owla sessions');
 assert.equal(snapshot(userHome),before);
});

test('a running private gateway is stopped before its key copy goes, and only when there is one to delete',async t=>{
 const {userHome,home,connect,hermes,called}=setup(t);
 connect();
 writeFileSync(join(home,'gateway_state.json'),JSON.stringify({gateway_state:'running',hermes_home:home}));
 const order:string[]=[];
 const closed=new Promise<void>(resolve=>setTimeout(()=>{order.push(existsSync(join(home,'.env'))?'closed first':'too early');resolve();},50));
 const clear=()=>clearHermesCredentialCopies({homes:[home],executable:hermes,unused:()=>true,closed,userHome});
 assert.deepEqual(await clear(),[]);
 assert.deepEqual(order,['closed first']);
 assert.deepEqual(called(),['key gateway stop']);
 assert.equal(existsSync(join(home,'.env')),false);
 await clear();
 assert.equal(called().length,1,'nothing left to delete: no process is started');
});

test('a home that is a link, or is the user’s own, is never cleared',async t=>{
 const {root,userHome}=setup(t),before=snapshot(userHome),link=join(root,'link');
 dirLink(userHome,link);
 assert.deepEqual(hermesCredentialCopies(link,userHome),[]);
 assert.deepEqual(hermesCredentialCopies(userHome,userHome),[]);
 dirLink(root,join(root,'parent'));
 assert.deepEqual(hermesCredentialCopies(join(root,'parent','user'),userHome),[],'also through a linked parent folder');
 assert.deepEqual(hermesCredentialCopies(join(root,'absent'),userHome),[]);
 await clearHermesCredentialCopies({homes:[link,userHome],executable:'missing',unused:()=>true,userHome});
 assert.equal(snapshot(userHome),before);
});

test('a hard link planted in the private home loses only its name',async t=>{
 const {root,userHome,home,connect}=setup(t),victim=join(root,'victim');
 connect();writeFileSync(victim,'victim');linkSync(victim,join(home,'planted'));
 await clearHermesCredentialCopies({homes:[home],executable:'missing',unused:()=>true,userHome});
 assert.equal(existsSync(join(home,'planted')),false);assert.equal(readFileSync(victim,'utf8'),'victim');
});

test('the key copy is tightened to the user alone, also when an older one was not',{skip:isWin&&'POSIX modes'},t=>{
 const {home,connect}=setup(t);
 connect();
 const mode=(path:string)=>statSync(path).mode&0o777;
 assert.equal(mode(join(home,'.env')),0o600);assert.equal(mode(home),0o700);
 chmodSync(join(home,'.env'),0o644);chmodSync(home,0o755);
 connect();
 assert.equal(mode(join(home,'.env')),0o600);assert.equal(mode(home),0o700);
});

test('on Windows the key copy grants nothing to other accounts',{skip:!isWin&&'Windows access lists'},t=>{
 const {home,connect}=setup(t);
 connect();
 // Well-known groups by SID, so the check does not depend on the display language.
 // Through .NET: Get-Acl cannot load when PowerShell 7 started the tests and passed on its module path.
 const sids=execFileSync('powershell.exe',['-NoProfile','-Command','(New-Object System.IO.FileInfo $env:OWLA_FILE).GetAccessControl().GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]) | ForEach-Object { $_.IdentityReference.Value }'],{encoding:'utf8',env:{...process.env,OWLA_FILE:join(home,'.env')}}).trim().split(/\s+/);
 assert.ok(sids.length>0&&sids[0]!=='');
 for(const group of ['S-1-1-0','S-1-5-11','S-1-5-32-545','S-1-5-32-546'])assert.ok(!sids.includes(group),group+' in '+sids.join(' '));
});

async function plugin(root:string){
 const {Butler}=await loadMain();
 const butler=new Butler({workspace:{getActiveFile:()=>null}},{});
 butler.prefs=migrateSettings({schemaVersion:3,provider:'codex',codexConnected:true,hermesConnected:true,hermesExecutable:join(root,'missing')});
 butler.prefs.storageRoot=join(root,'storage');
 Object.assign(butler,{vaultStorage:()=>join(root,'storage','vaults','v'),save:async()=>{},refreshConnection:()=>{}});
 // Every cleanup the plugin starts, so a test can wait for it.
 const runs:Promise<void>[]=[],clear=butler.clearHermesCopies.bind(butler);
 butler.clearHermesCopies=()=>{const run=clear();runs.push(run);return run;};
 return {butler,settled:()=>Promise.all(runs)};
}
const plant=(root:string)=>['vaults/v/hermes-private','vaults/v/smart-assist/hermes-private','Hermes Private'].map(name=>{
 const home=join(root,'storage',name);mkdirSync(home,{recursive:true});writeFileSync(join(home,'.env'),KEY);return join(home,'.env');
});

test('disconnecting or switching off Hermes clears every private home; another provider does not',async t=>{
 const {root}=setup(t);
 for(const remove of ['disconnectProvider','setProviderEnabled']){
  const {butler,settled}=await plugin(root),copies=plant(root);
  await butler.clearHermesCopies();
  await butler[remove]('claude',false);await settled();
  assert.ok(copies.every(existsSync),'kept while Hermes is connected');
  await butler[remove]('hermes',false);await settled();
  assert.deepEqual(copies.filter(existsSync),[],remove);
 }
});

test('a copy written by a Smart Assist request that was still starting is cleared too',async t=>{
 const {root}=setup(t),{butler,settled}=await plugin(root),copies=plant(root);
 let end=()=>{};
 butler.assist.tail=new Promise<void>(resolve=>{end=resolve;});
 await butler.disconnectProvider('hermes');
 while(copies.some(existsSync))await new Promise(resolve=>setTimeout(resolve,5));
 writeFileSync(copies[1],KEY);end();await settled();
 assert.equal(existsSync(copies[1]),false);
});

test('a first connection that fails leaves no copy; a reconnect in progress keeps its own',async t=>{
 const {root}=setup(t),{butler,settled}=await plugin(root);
 butler.prefs.hermesConnected=false;
 let copies:string[]=[];
 butler.hermesBridge.connect=async()=>{copies=plant(root);throw Error('refused');};
 await assert.rejects(butler.connect({explicit:true,provider:'hermes'}),/refused/);await settled();
 assert.deepEqual(copies.filter(existsSync),[]);
 copies=plant(root);butler.hermesBridge.connecting=new Promise(()=>{});
 await butler.clearHermesCopies();
 assert.ok(copies.every(existsSync));
});

test('a connect waits for a running cleanup, so it never loses the files it writes',async t=>{
 const {userHome,vault,home,connect}=setup(t);
 connect();
 let release=()=>{};
 const cleanup=clearHermesCredentialCopies({homes:[home],executable:'missing',unused:()=>true,closed:new Promise<void>(resolve=>{release=resolve;}),userHome});
 const bridge=new HermesBridge();
 let started=false;
 Object.assign(bridge,{start:async()=>{started=true;connect();}});
 const connecting=bridge.connect('hermes',join(vault,'hermes-session'));
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(started,false);
 release();await cleanup;await connecting;
 assert.ok(started);assert.equal(readFileSync(join(home,'.env'),'utf8'),KEY);
});

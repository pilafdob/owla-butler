import {test} from 'node:test';import assert from 'node:assert/strict';
import {chmodSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {defaultCliDirectories,findCliExecutable,linuxCliDirectories,runCli,sandboxHint,sanitizedEnv,withOwnNode} from '../src/cli';
import {isolatedOpencodeEnv} from '../src/opencode';

const posixOnly={skip:process.platform==='win32'&&'uses POSIX paths and permissions'};
const program=(file:string,text='#!/bin/sh\n')=>{mkdirSync(join(file,'..'),{recursive:true});writeFileSync(file,text);chmodSync(file,0o755);};

test('Linux looks where package and version managers install, newest nvm version first',posixOnly,()=>{
 const home=mkdtempSync(join(tmpdir(),'owla-linux-'));
 try{
  for(const version of ['v9.11.2','v22.4.0','v22.23.5','system'])mkdirSync(join(home,'.nvm','versions','node',version,'bin'),{recursive:true});
  const dirs=defaultCliDirectories([join(home,'extra')],'linux',home,{});
  assert.deepEqual(dirs.slice(0,3),['/usr/local/bin',join(home,'.local','bin'),join(home,'extra')]);
  for(const dir of ['.npm-global/bin','.local/share/pnpm','.volta/bin','.bun/bin','.local/share/mise/shims','.asdf/shims'])assert.ok(dirs.includes(join(home,dir)),dir);
  assert.ok(!dirs.includes('/opt/homebrew/bin'),'a macOS folder');
  assert.deepEqual(dirs.filter(dir=>dir.includes('.nvm')).map(dir=>dir.split('/').at(-2)),['v22.23.5','v22.4.0','v9.11.2']);
  assert.ok(linuxCliDirectories(home,{PNPM_HOME:'/opt/pnpm'}).includes('/opt/pnpm'));
  assert.deepEqual(linuxCliDirectories(join(home,'nobody'),{}).filter(dir=>dir.includes('.nvm')),[],'no nvm is not an error');
 }finally{rmSync(home,{recursive:true,force:true});}
});

test('on Linux a version manager folder is searched after the PATH',posixOnly,()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-linux-order-'));
 const saved=process.env.PNPM_HOME;
 try{
  const managed=join(root,'pnpm'),onPath=join(root,'path'),usual=join(root,'usual');
  process.env.PNPM_HOME=managed;
  for(const dir of [managed,onPath,usual])program(join(dir,'codex'));
  assert.equal(findCliExecutable('codex',onPath,[usual,managed],'linux'),join(usual,'codex'));
  assert.equal(findCliExecutable('codex',onPath,[managed],'linux'),join(onPath,'codex'));
  assert.equal(findCliExecutable('codex','/nowhere',[managed],'linux'),join(managed,'codex'));
  assert.equal(findCliExecutable('codex',onPath,[managed],'darwin'),join(managed,'codex'),'other systems keep their order');
 }finally{
  if(saved===undefined)delete process.env.PNPM_HOME;else process.env.PNPM_HOME=saved;
  rmSync(root,{recursive:true,force:true});
 }
});

test('an assistant runs with the Node.js it was installed beside',{skip:process.platform!=='linux'&&'Linux only'},async()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-linux-node-'));
 try{
  const old=join(root,'old'),own=join(root,'own');
  program(join(old,'node'),'#!/bin/sh\necho old\n');
  program(join(own,'node'),'#!/bin/sh\necho own\n');
  program(join(own,'codex'),'#!/usr/bin/env node\n');
  const env={PATH:old+':/usr/bin:/bin'};
  assert.equal((await runCli(join(own,'codex'),[],{env,timeout:5000,maxBuffer:1000})).trim(),'own');
  assert.equal(env.PATH,old+':/usr/bin:/bin','the caller’s environment is not changed');
  assert.equal(withOwnNode(join(own,'codex'),env,'darwin'),env);
  assert.equal(withOwnNode(join(root,'claude'),env,'linux',[]),env,'no Node.js beside it');
  // A desktop PATH without any Node.js: the version manager's one is added, last.
  const empty=join(root,'empty'),bare={PATH:empty};mkdirSync(empty);
  assert.equal(withOwnNode(join(root,'opencode'),bare,'linux',[join(root,'none'),own]).PATH,empty+':'+own);
  assert.equal(withOwnNode(join(root,'opencode'),bare,'linux',[]),bare);
  program(join(empty,'node'));
  assert.equal(withOwnNode(join(root,'opencode'),bare,'linux',[own]),bare,'the user’s own Node.js on the PATH wins');
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('in a Flatpak, assistants get the user’s own XDG folders and an error names the sandbox',()=>{
 const inside={FLATPAK_ID:'md.obsidian.Obsidian',XDG_CONFIG_HOME:'/home/u/.var/app/x/config',XDG_DATA_HOME:'/home/u/.var/app/x/data',XDG_CACHE_HOME:'/home/u/.var/app/x/cache',XDG_STATE_HOME:'/home/u/.var/app/x/state',HOST_XDG_DATA_HOME:'/data/u'};
 const env=sanitizedEnv(inside,{platform:'linux'});
 assert.equal(env.XDG_DATA_HOME,'/data/u');
 for(const key of ['XDG_CONFIG_HOME','XDG_CACHE_HOME','XDG_STATE_HOME'])assert.equal(key in env,false,key);
 assert.equal(sanitizedEnv({XDG_DATA_HOME:'/own'},{platform:'linux'}).XDG_DATA_HOME,'/own','outside a Flatpak nothing changes');
 if(process.platform==='linux')assert.equal(isolatedOpencodeEnv(inside,'/session').XDG_DATA_HOME,'/data/u');
 assert.match(sandboxHint('linux',inside),/Flatpak.*home folder/);
 assert.equal(sandboxHint('linux',{}),'');assert.equal(sandboxHint('win32',inside),'');
});

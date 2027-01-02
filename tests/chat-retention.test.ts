import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,utimesSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ChatStore} from '../src/chats';
import {DEFAULTS,readSettings,writeSettings} from '../src/core';
import {loadMain} from './helpers/load-main';

const now=Date.parse('2026-10-10T12:00:00Z'),cutoff=now-7*86_400_000;
const iso=(ms:number)=>new Date(ms).toISOString();
function fixture(t:TestContext){
 const root=mkdtempSync(join(tmpdir(),'owla-retention-')),folder=join(root,'saved-chats');
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(folder);
 function put(fields:Record<string,unknown>,mtime=now,id=randomUUID() as string){
  const path=join(folder,id+'.json');
  writeFileSync(path,JSON.stringify({id,title:'Chat',messages:[{role:'user',content:'hi'}],...fields}));
  utimesSync(path,mtime/1000,mtime/1000);
  return {id,path};
 }
 return {root,store:new ChatStore(root),folder,put};
}

test('retention defaults to Never and only supported dropdown choices survive settings migration',()=>{
 assert.equal(DEFAULTS.deleteChatsAfterDays,0);
 for(const value of [undefined,1,-1,Infinity,'7'])assert.equal(readSettings({schemaVersion:3,deleteChatsAfterDays:value}).deleteChatsAfterDays,0);
 for(const days of [0,7,14,30,60,90,180,365]){
  const stored=writeSettings({...DEFAULTS,deleteChatsAfterDays:days},{});
  assert.equal(readSettings(stored).deleteChatsAfterDays,days);
 }
});

test('strict cutoff, Never and open chat protection use last message even after a rename',t=>{
 const {store,put}=fixture(t);
 const old=put({lastMessageAt:iso(cutoff-1),updated:iso(now)}),open=put({lastMessageAt:iso(cutoff-1)});
 const edge=put({lastMessageAt:iso(cutoff)}),fresh=put({lastMessageAt:iso(cutoff+1),updated:iso(cutoff-1)});
 assert.equal(store.rename(old.id,'New title').lastMessageAt,iso(cutoff-1));
 store.cleanup(0,null,now);
 assert.ok(existsSync(old.path));
 store.cleanup(7,open.id,now);
 assert.ok(!existsSync(old.path));
 for(const item of [open,edge,fresh])assert.ok(existsSync(item.path));
 store.cleanup(7,null,now);
 assert.ok(!existsSync(open.path));
});

test('legacy timestamps fall back through updated, created and file mtime',t=>{
 const {store,put}=fixture(t),past=iso(cutoff-1);
 const old=[put({updated:past,created:iso(now)}),put({updated:'bad',created:past}),put({},cutoff-1000)];
 const fresh=[put({updated:iso(now),created:past}),put({created:iso(now)},cutoff-1000),put({created:'bad'})];
 store.cleanup(7,null,now);
 for(const item of old)assert.ok(!existsSync(item.path));
 for(const item of fresh)assert.ok(existsSync(item.path));
});

test('an unusable mtime with no other timestamp gets a persisted fresh date',t=>{
 const {store,put}=fixture(t),{path,id}=put({}),start=Date.now();
 // Simulate a filesystem without a usable mtime at the store read boundary.
 store['load'](path,id+'.json',{mtimeMs:NaN,size:readFileSync(path).length});
 const stamp=JSON.parse(readFileSync(path,'utf8')).lastMessageAt;
 assert.ok(Date.parse(stamp)>=start&&Date.parse(stamp)<=Date.now());
 assert.equal(store.list()[0].lastMessageAt,stamp);
});

test('card changes preserve age, a new message advances it and autosave triggers cleanup',async t=>{
 const {store,put,root}=fixture(t),past=iso(cutoff-1),expired=put({created:past});
 const saved=store.save('Test',[{role:'assistant',content:'Edit',edits:[{path:'Test.md',status:'pending'}]}],past);
 saved.messages[0].edits![0].status='accepted';
 assert.equal(store.saveAuto('',saved.messages,saved.id).chat.lastMessageAt,past);
 const {Butler,ButlerView}=await loadMain();
 const plugin=Object.assign(Object.create(Butler.prototype),{prefs:{keepChatHistory:true,deleteChatsAfterDays:7},vaultStorage:()=>root});
 const view=plugin.view=new ButlerView({app:{}},plugin);
 view.currentChatId=saved.id;
 view.history=[...saved.messages,{role:'user',content:'Next'}];
 view.autoSaveCurrentChat(false);
 assert.ok(!existsSync(expired.path));
 assert.equal(store.list()[0].id,saved.id);
 assert.ok(Date.parse(store.list()[0].lastMessageAt)>cutoff);
});

test('cleanup skips invalid names, mismatches, malformed files, other extensions and symlinks',t=>{
 const {store,put,folder,root}=fixture(t),fields={created:iso(cutoff-1)};
 const invalid=put(fields,now,'a'.repeat(36)),mismatch=put({...fields,id:randomUUID()}),broken=put({...fields,messages:[null]});
 const other=join(folder,randomUUID()+'.txt'),outside=join(root,'outside.json'),id=randomUUID(),link=join(folder,id+'.json');
 const data=JSON.stringify({...fields,id,title:'Outside',messages:[]});
 writeFileSync(other,data);writeFileSync(outside,data);
 // File symlinks need Developer Mode or admin on Windows (EPERM otherwise); keep the rest of the check there.
 let linked=true;
 try{symlinkSync(outside,link);}catch(error){
  if(process.platform!=='win32'||(error as NodeJS.ErrnoException).code!=='EPERM')throw error;
  linked=false;t.diagnostic('file symlinks unavailable on this Windows host; symlink case not exercised');
 }
 store.cleanup(7,null,now);
 for(const path of [invalid.path,mismatch.path,broken.path,other,outside,...(linked?[link]:[])])assert.ok(existsSync(path));
});

test('plugin load and registered daily callback clean up using the current open chat',async t=>{
 const {root,put}=fixture(t),old={created:iso(Date.now()-10*86_400_000)};
 const {Butler}=await loadMain(),expired=put(old),open=put(old);
 let daily:(()=>void)|undefined,registered=0;
 const stop=new Error('timer registered');
 const previous=Object.getOwnPropertyDescriptor(globalThis,'window');
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'window',previous);else Reflect.deleteProperty(globalThis,'window');});
 Object.defineProperty(globalThis,'window',{configurable:true,value:{setInterval(fn:()=>void,delay:number){
  assert.equal(delay,86_400_000);daily=fn;return 42;
 }}});
 const plugin=Object.assign(Object.create(Butler.prototype),{
  view:{currentChatId:open.id},vaultStorage:()=>root,loadData:async()=>({schemaVersion:3,deleteChatsAfterDays:7}),save:async()=>{},
  codexBridge:{},opencodeBridge:{},claudeBridge:{},hermesBridge:{},geminiBridge:{},siriBridge:{},
  registerInterval(id:number){registered=id;throw stop;},
 });
 await assert.rejects(plugin.onload(),error=>error===stop);
 assert.equal(registered,42);
 assert.ok(!existsSync(expired.path)&&existsSync(open.path));
 plugin.view.currentChatId=null;
 daily!();
 assert.ok(!existsSync(open.path));
});

test('reopening restores chips and read-only edits from metadata without refreshing age',async t=>{
 const {store}=fixture(t);
 const saved=store.save('Test',[
  {role:'user',content:'Question',attachments:[{kind:'note',path:'Doc.md',name:'Doc.md'},{kind:'folder',path:'Gone',name:'Gone'},{kind:'image',name:'Paste'}]},
  {role:'assistant',content:'Answer',edits:[{path:'Doc.md',status:'pending',diff:[{removed:'old',added:'new'}]}]},
 ],iso(cutoff-1));
 const {ButlerView}=await loadMain(),opened:string[]=[],nodes:ElementStub[]=[];
 type Options=string|{cls?:string;text?:string};
 class ElementStub{
  dataset={};onclick?:()=>void;cls:string;text?:string;
  constructor(readonly tag:string,options:Options=''){
   this.cls=typeof options==='string'?options:options.cls??'';
   if(typeof options!=='string')this.text=options.text;
   nodes.push(this);
  }
  empty(){}
  addClass(cls:string){this.cls+=' '+cls;}
  createEl(tag:string,options?:Options){return new ElementStub(tag,options);}
  createDiv(options?:Options){return this.createEl('div',options);}
  createSpan(options?:Options){return this.createEl('span',options);}
 }
 const lookup=(path:string)=>path==='Doc.md'?{path}:null,noop=()=>{};
 const view=new ButlerView({app:{vault:{getFileByPath:lookup,getAbstractFileByPath:lookup}}},{});
 Object.assign(view,{feed:new ElementStub('div'),composer:{value:'',focus:noop},newChat:()=>true,clearNoteSuggestions:noop,
  copyButton:noop,refreshMessageActions:noop,replyHeading:noop,renderReply:noop,replyMessageActions:noop,scrollToLatest:noop,
  openChangedPath:(path:string)=>opened.push(path)});
 await view.openChat(store.list()[0]);
 assert.equal(view.lastMessageAt,saved.lastMessageAt);
 assert.deepEqual(view.history,saved.messages);
 assert.ok(nodes.some(n=>n.cls==='owla-sent-attachments'));
 assert.ok(nodes.some(n=>n.cls.includes('owla-missing')));
 assert.ok(nodes.some(n=>n.cls==='owla-edit-card'));
 assert.deepEqual(nodes.filter(n=>['del','ins'].includes(n.tag)).map(n=>n.text),['old','new']);
 const buttons=nodes.filter(n=>n.tag==='button'&&!n.cls.includes('owla-rewrite-action'));
 assert.equal(buttons.length,2);
 for(const button of buttons)button.onclick?.();
 assert.deepEqual(opened,['Doc.md','Doc.md']);
});

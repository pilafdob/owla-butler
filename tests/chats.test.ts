import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,statSync,readFileSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID} from 'node:crypto';import {ChatStore,MAX_CHAT_TITLE_LENGTH} from '../src/chats';
test('saved chats retain bounded plain messages, never attachments or tool instructions',()=>{const root=mkdtempSync(join(tmpdir(),'owla-chat-'));try{const store=new ChatStore(root);const saved=store.save('My chat',[{role:'system',content:'secret context'},...Array.from({length:10},(_,i)=>({role:i%2?'assistant':'user',content:'message '+i}))]);assert.equal(saved.messages.length,6);assert.ok(saved.messages.every(m=>m.role!=='system' as any));assert.equal(store.list()[0].title,'My chat');if(process.platform!=='win32')assert.equal(statSync(join(root,'saved-chats',saved.id+'.json')).mode&0o777,0o600);assert.throws(()=>store.remove('../outside'));store.remove(saved.id);assert.equal(store.list().length,0);}finally{rmSync(root,{recursive:true,force:true});}});
test('chat limit refuses further saves without deleting previous conversations',()=>{const root=mkdtempSync(join(tmpdir(),'owla-chat-'));try{const store=new ChatStore(root);for(let i=0;i<20;i++)store.save('chat '+i,[{role:'user',content:'hi'}]);assert.throws(()=>store.save('overflow',[{role:'user',content:'hi'}]),/20 saved chats/);assert.equal(store.list().length,20);}finally{rmSync(root,{recursive:true,force:true});}});

test('invalid saved messages are skipped and unrecognized stored fields are ignored',async()=>{
 const {writeFileSync}=await import('node:fs');const root=mkdtempSync(join(tmpdir(),'owla-chat-validate-'));const store=new ChatStore(root);
 try{const good=store.save('Good',[{role:'user',content:'Original'}]),bad=store.save('Bad',[{role:'user',content:'Malformed fixture'}]);const file=(id:string)=>join(root,'saved-chats',id+'.json');
 writeFileSync(file(good.id),JSON.stringify({...good,unexpected:'ignore',messages:[{role:'user',content:'Original',images:['unused']}]}));writeFileSync(file(bad.id),JSON.stringify({...bad,messages:[null]}));
 assert.deepEqual(store.list(),[good]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('reopened replies retain their source note path for relative links', () => {
 const root = mkdtempSync(join(tmpdir(), 'owla-chat-source-'));
 try {
  const store = new ChatStore(root);
  const sourcePath = 'Schoolwork/Source.md';
  store.save('Relative link', [
   {role:'user', content:'Find the related note'},
   {role:'assistant', content:'[[Sibling note#Section]]', sourcePath}
  ]);
  assert.deepEqual(store.list()[0].messages, [
   {role:'user', content:'Find the related note'},
   {role:'assistant', content:'[[Sibling note#Section]]', sourcePath}
  ]);
 } finally {
  rmSync(root, {recursive:true, force:true});
 }
});

test('a saved user message keeps what the chat showed, such as a slash command',()=>{const root=mkdtempSync(join(tmpdir(),'owla-chat-'));try{const store=new ChatStore(root);store.save('Slash',[{role:'user',content:'Summarize the current note.',display:'/summarize'},{role:'assistant',content:'Done.',display:'ignored'}]);const [user,reply]=store.list()[0].messages;assert.equal(user.content,'Summarize the current note.');assert.equal(user.display,'/summarize');assert.equal(reply.display,undefined);}finally{rmSync(root,{recursive:true,force:true});}});

/** Gives a chat a distinct creation time so list order is deterministic in tests. */
function setCreated(root:string,id:string,minutesAgo:number){
 const file=join(root,'saved-chats',id+'.json');
 const chat=JSON.parse(readFileSync(file,'utf8'));
 delete chat.updated; // Legacy file: last activity falls back to creation.
 chat.created=new Date(Date.now()-minutesAgo*60_000).toISOString();
 writeFileSync(file,JSON.stringify(chat));
}

test('renaming a saved chat keeps its id, creation time and messages and makes it evictable no more',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-rename-'));
 try{
  const store=new ChatStore(root);
  const saved=store.saveAuto('Old title',[{role:'user',content:'hello'},{role:'assistant',content:'hi'}],null);
  const renamed=store.rename(saved.chat.id,'  New  title ');
  assert.equal(renamed.id,saved.chat.id);
  assert.equal(renamed.created,saved.chat.created);
  assert.deepEqual(renamed.messages,saved.chat.messages);
  assert.equal(renamed.title,'New  title');
  assert.equal(renamed.autoSaved,false,'a renamed chat is no longer an auto-saved chat');
  assert.equal(store.list()[0].title,'New  title');
  assert.throws(()=>store.rename(saved.chat.id,'   '),/Enter a chat name/);
  assert.throws(()=>store.rename('not-a-uuid','x'),/Invalid saved chat/);
  assert.throws(()=>store.rename(randomUUID(),'x'),/Saved chat not found/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('search covers titles and message text, case-insensitively, newest first',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-search-'));
 try{
  const store=new ChatStore(root);
  const first=store.saveAuto('Alpha plan',[{role:'user',content:'launch the rocket'}],null);
  const second=store.saveAuto('Beta notes',[{role:'user',content:'buy milk'}],null);
  const third=store.saveAuto('Gamma',[{role:'user',content:'nothing relevant'}],null);
  setCreated(root,first.chat.id,3);setCreated(root,second.chat.id,2);setCreated(root,third.chat.id,1);
  assert.deepEqual(store.search('ROCKET').map(chat=>chat.id),[first.chat.id]);
  assert.deepEqual(store.search('milk').map(chat=>chat.id),[second.chat.id]);
  assert.deepEqual(store.search('  gamma  ').map(chat=>chat.id),[third.chat.id]);
  assert.equal(store.search('nothing').length,1);
  assert.equal(store.search('zzz').length,0);
  assert.deepEqual(store.search('').map(chat=>chat.id),[third.chat.id,second.chat.id,first.chat.id],'an empty query returns the full list');
  assert.deepEqual(store.search('   ').map(chat=>chat.id),[third.chat.id,second.chat.id,first.chat.id]);
  // A message added by auto-save becomes searchable without changing the chat.
  const updated=store.saveAuto('Alpha plan',[{role:'user',content:'launch the rocket'},{role:'assistant',content:'see the mars plan'}],first.chat.id);
  assert.deepEqual(store.search('mars').map(chat=>chat.id),[updated.chat.id]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('auto-save creates once and updates the current chat in place, keeping its auto title',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-auto-'));
 try{
  const store=new ChatStore(root);
  const first=store.saveAuto('Project notes',[{role:'user',content:'Project notes overview'},{role:'assistant',content:'Understood'}],null);
  assert.equal(first.isNew,true);
  const updated=store.saveAuto('Project notes',[{role:'user',content:'Project notes overview'},{role:'assistant',content:'Understood'},{role:'user',content:'Now rewrite it'}],first.chat.id);
  assert.equal(updated.isNew,false);
  assert.equal(updated.chat.id,first.chat.id);
  assert.equal(updated.chat.created,first.chat.created);
  assert.equal(updated.chat.title,'Project notes');
  assert.equal(updated.chat.messages.length,3);
  const later=store.saveAuto('A completely different later title',Array.from({length:12},(_,index)=>index%2?{role:'assistant',content:'reply'}:{role:'user',content:'later '+index}),first.chat.id);
  assert.equal(later.chat.title,'Project notes','an auto chat keeps the title it was created with');
  assert.equal(later.chat.messages.length,6,'the existing message limit still applies');
  assert.equal(store.list().length,1);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('auto-saving a manually saved chat updates it and keeps it out of the auto eviction pool',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-auto-manual-'));
 try{
  const store=new ChatStore(root);
  const manual=store.save('Manual title',[{role:'user',content:'hello'}]);
  const updated=store.saveAuto('Ignored auto title',[{role:'user',content:'hello'},{role:'assistant',content:'hi'}],manual.id);
  assert.equal(updated.chat.id,manual.id);
  assert.equal(updated.chat.title,'Manual title','a manual chat keeps its manual name');
  assert.equal(updated.chat.autoSaved,undefined);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('auto-save at the cap drops the oldest auto chat, never a renamed one',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-auto-cap-'));
 try{
  const store=new ChatStore(root);
  const ids:string[]=[];
  for(let index=0;index<20;index++){
   const saved=store.saveAuto('chat '+index,[{role:'user',content:'message '+index}],null);
   ids.push(saved.chat.id);
   setCreated(root,saved.chat.id,20-index);
  }
  const renamed=store.rename(ids[0],'Never drop this');
  const result=store.saveAuto('brand new',[{role:'user',content:'new'}],null);
  assert.equal(result.isNew,true);
  const listed=store.list();
  assert.equal(listed.length,20);
  assert.ok(listed.some(chat=>chat.id===renamed.id),'the renamed chat survives the cap');
  assert.equal(listed.find(chat=>chat.id===renamed.id)?.title,'Never drop this');
  assert.ok(!listed.some(chat=>chat.id===ids[1]),'the oldest remaining auto chat is dropped instead');
  assert.ok(listed.some(chat=>chat.id===result.chat.id));
  assert.equal(listed.find(chat=>chat.id===result.chat.id)?.title,'brand new');
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('auto-save at the cap with every chat renamed refuses and deletes nothing',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-auto-cap-renamed-'));
 try{
  const store=new ChatStore(root);
  const ids:string[]=[];
  for(let index=0;index<20;index++){
   const saved=store.saveAuto('chat '+index,[{role:'user',content:'message '+index}],null);
   ids.push(saved.chat.id);
   setCreated(root,saved.chat.id,20-index);
   store.rename(saved.chat.id,'mine '+index);
  }
  assert.throws(()=>store.saveAuto('brand new',[{role:'user',content:'new'}],null),/20 saved chats/);
  assert.equal(store.list().length,20);
  assert.deepEqual(store.list().map(chat=>chat.id),[...ids].reverse(),'no chat was removed');
  assert.ok(store.list().every(chat=>chat.title.startsWith('mine ')));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('auto-save at the cap spares a manually saved chat',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-auto-cap-manual-'));
 try{
  const store=new ChatStore(root);
  const manual=store.save('Manual oldest',[{role:'user',content:'old'}]);
  setCreated(root,manual.id,30);
  for(let index=1;index<20;index++){
   const saved=store.saveAuto('auto '+index,[{role:'user',content:'a '+index}],null);
   setCreated(root,saved.chat.id,20-index);
  }
  assert.equal(store.list().length,20);
  store.saveAuto('brand new',[{role:'user',content:'new'}],null);
  const listed=store.list();
  assert.ok(listed.some(chat=>chat.id===manual.id),'the manual chat survives the cap');
  assert.ok(!listed.some(chat=>chat.title==='auto 1'),'the oldest auto chat is dropped');
  assert.equal(listed.length,20);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('an automatic retitle keeps an auto-saved chat evictable; a user rename protects it',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-chats-auto-'));
 const store=new ChatStore(root);
 const {chat}=store.saveAuto('first',[{role:'user',content:'hi'},{role:'assistant',content:'hello'}]);
 assert.equal(chat.autoSaved,true);
 assert.equal(store.rename(chat.id,'Smart title',true).autoSaved,true);
 assert.equal(store.rename(chat.id,'My name').autoSaved,false);
 assert.equal(store.list()[0].autoSaved,undefined);
 rmSync(root,{recursive:true,force:true});
});

test('a chat of long non-Latin messages stays readable after auto-save', () => {
 const root = mkdtempSync(join(tmpdir(), 'owla-chat-bytes-'));
 try {
  const store = new ChatStore(root);
  const long = '日本語'.repeat(1990);
  const messages = Array.from({length:6}, (_, i) => ({role:i % 2 ? 'assistant' : 'user', content:long + i, ...(i % 2 ? {} : {display:long})}));
  const {chat} = store.saveAuto('CJK', messages);
  assert.ok(statSync(join(root, 'saved-chats', chat.id + '.json')).size <= 100000);
  const listed = store.list();
  assert.equal(listed.length, 1);
  assert.ok(listed[0].messages.length >= 1 && listed[0].messages.length < 6);
  assert.equal(listed[0].messages.at(-1)?.content, long + 5);
  assert.equal(store.saveAuto('CJK', messages, chat.id).isNew, false);
 } finally { rmSync(root, {recursive:true, force:true}); }
});

test('continuing a legacy chat persists the activity time and moves it to the top',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-activity-'));
 try{
  const store=new ChatStore(root),messages=[{role:'user',content:'hi'}];
  const older=store.save('Older',messages),recent=store.saveAuto('Recent',messages).chat;
  assert.equal(older.updated,older.created);
  assert.equal(recent.updated,recent.created);
  setCreated(root,older.id,10);setCreated(root,recent.id,5);
  const [first,last]=store.list();
  assert.equal(first.id,recent.id);assert.equal(last.id,older.id);assert.equal(last.updated,last.created);
  const {chat}=store.saveAuto('',[...messages,{role:'assistant',content:'hello'}],older.id);
  assert.equal(chat.created,last.created);assert.ok(chat.updated>first.updated);
  assert.deepEqual(new ChatStore(root).list(),[chat,first]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('saving and renaming enforce the same title limit',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-title-'));
 try{
  const store=new ChatStore(root),title='x'.repeat(MAX_CHAT_TITLE_LENGTH);
  const chat=store.save(title+'tail',[{role:'user',content:'hi'}]);
  assert.equal(chat.title,title);
  assert.equal(store.rename(chat.id,title+'end').title,title);
 }finally{rmSync(root,{recursive:true,force:true});}
});

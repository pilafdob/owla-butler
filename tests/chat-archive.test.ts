import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,utimesSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ChatStore,archiveDiff,type AttachmentRef,type EditRecord} from '../src/chats';
import {wordDiff} from '../src/change-cards';

function fixture(t:TestContext){
 const root=mkdtempSync(join(tmpdir(),'owla-archive-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 return {store:new ChatStore(root),file:(id:string)=>join(root,'saved-chats',id+'.json')};
}

test('archive round-trips references only, including pasted images and PDF selections',t=>{
 const {store,file}=fixture(t);
 const refs:AttachmentRef[]=[
  {kind:'note',path:'Docs/A.md',name:'A.md'},{kind:'folder',path:'Docs',name:'Docs'},
  {kind:'image',path:'Docs/pic.png',name:'pic.png'},{kind:'image',name:'Screenshot'},
  {kind:'pdf',path:'Docs/a.pdf',name:'a.pdf',page:3},{kind:'pdf',name:'outside.pdf'},
  {kind:'selection',path:'Docs/a.pdf',page:4,name:'Selection'},
 ];
 const message={role:'user',content:'Question',context:'PRIVATE',images:['PRIVATE'],attachments:refs.map(r=>({...r,url:'PRIVATE',text:'PRIVATE',file:'PRIVATE'}))};
 const {id}=store.save('Test',[message]);
 const raw=readFileSync(file(id),'utf8');
 assert.equal(JSON.parse(raw).version,2);
 assert.ok(!raw.includes('PRIVATE'));
 utimesSync(file(id),1,1);
 const [chat]=store.list();
 assert.deepEqual(chat.messages,[{role:'user',content:'Question',attachments:refs}]);
 store.saveAuto('',[...chat.messages,{role:'assistant',content:'Answer'}],id);
 assert.deepEqual(store.list()[0].messages[0].attachments,refs);
});

test('edit records keep changed words only and cap hunks and both sides',t=>{
 const {store,file}=fixture(t);
 assert.deepEqual(archiveDiff(wordDiff('same old ending','same new ending')),[{removed:'old',added:'new'}]);
 const diff=Array.from({length:25},()=>({removed:'a'.repeat(500),added:'b'.repeat(500),before:'PRIVATE'}));
 const edit:EditRecord={path:'Doc.md',status:'pending',summary:'Fix',diff};
 const {id}=store.save('Test',[{role:'assistant',content:'Done',edits:[edit]}]);
 assert.ok(!readFileSync(file(id),'utf8').includes('PRIVATE'));
 utimesSync(file(id),1,1);
 const [chat]=store.list(),saved=chat.messages[0].edits![0];
 assert.deepEqual(saved,{...edit,diff:Array.from({length:20},()=>({removed:'a'.repeat(400),added:'b'.repeat(400)}))});
 saved.status='accepted';
 assert.equal(store.list()[0].messages[0].edits![0].status,'pending');
 store.saveAuto('',chat.messages,id);
 assert.equal(store.list()[0].messages[0].edits![0].status,'accepted');
});

test('byte pressure drops oldest hunks first, then oldest messages',t=>{
 const {store,file}=fixture(t);
 const messages=Array.from({length:40},(_,i)=>({role:'assistant',content:String(i).padEnd(49500,'a'),edits:[{path:'Doc.md',status:'accepted' as const,diff:[{removed:'é'.repeat(400),added:'x'.repeat(400)}]}]}));
 const saved=store.save('Test',messages);
 assert.equal(saved.messages.length,40);
 assert.equal(saved.messages[0].edits![0].diff,undefined);
 assert.ok(saved.messages.at(-1)!.edits![0].diff);
 assert.ok(readFileSync(file(saved.id)).length<=2_000_000);
 const {chat}=store.saveAuto('',[...messages,...messages.slice(0,2)],saved.id);
 assert.ok(chat.messages.length<42);
 assert.equal(chat.messages[0].content,messages[42-chat.messages.length].content);
 assert.ok(chat.messages.every(m=>!m.edits![0].diff));
});

test('unversioned and version 1 transcripts reopen and continue as version 2',t=>{
 const {store,file}=fixture(t),messages=[{role:'user',content:'Old'}];
 const {id,created}=store.save('Old',messages);
 for(const version of [undefined,1]){
  writeFileSync(file(id),JSON.stringify({version,id,title:'Old',created,messages}));
  assert.deepEqual(store.list()[0].messages,messages);
  store.saveAuto('',[...store.list()[0].messages,{role:'assistant',content:'New'}],id);
  assert.equal(JSON.parse(readFileSync(file(id),'utf8')).version,2);
 }
});

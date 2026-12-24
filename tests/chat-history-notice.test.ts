import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadMain} from './helpers/load-main';
import {ChatStore} from '../src/chats';

test('a full history names the auto-saved chat the next new chat deletes, once per new chat',async t=>{
 const root=mkdtempSync(join(tmpdir(),'owla-full-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const {ButlerView,obsidian}=await loadMain(),notices:string[]=[];
 const original=obsidian.Notice;t.after(()=>{obsidian.Notice=original;});
 obsidian.Notice=class{constructor(text:string){notices.push(text);}};
 const store=new ChatStore(root),message=(content:string)=>[{role:'user' as const,content}];
 const tick=()=>new Promise(resolve=>setTimeout(resolve,2));
 store.save('Mine',message('kept'));await tick();
 for(let n=1;n<=17;n++){store.saveAuto('Chat '+n,message('text '+n));await tick();}
 const view=new ButlerView({app:{}},{prefs:{keepChatHistory:true},assist:{run:()=>new Promise(()=>{})}});
 view.chatStore=()=>store;
 const reply=async(text:string,fresh=true)=>{if(fresh)view.currentChatId=null;view.history=message(text);view.autoSaveCurrentChat(false);await tick();};
 await reply('Nineteenth');
 assert.deepEqual(notices,[]);
 await reply('Twentieth');
 assert.deepEqual(notices,['You have 20 saved chats. The next new chat deletes “Chat 1”. Rename it to keep it.']);
 // Later replies in the same chat stay quiet.
 await reply('Twentieth again',false);
 assert.equal(notices.length,1);
 // The named chat is the one that goes, and renaming protects it.
 store.rename(store.list().find(chat=>chat.title==='Chat 2')!.id,'Kept 2');
 await reply('Twenty-first');
 const titles=store.list().map(chat=>chat.title);
 assert.equal(titles.includes('Chat 1'),false);assert.equal(titles.includes('Kept 2'),true);assert.equal(titles.includes('Mine'),true);
 assert.match(notices[1],/deletes “Chat 3”/);
});

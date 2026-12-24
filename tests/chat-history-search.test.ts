// The history panel searches a long history in short steps: a newer search or closing the panel ends an older one.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadMain} from './helpers/load-main';

(globalThis as any).window??={setTimeout};
async function panelWith(matches:(chat:any,query:string)=>boolean){
 const {ChatHistoryPanel}=await loadMain(),rendered:string[][]=[];
 const view={chatStore:()=>({matches})};
 const panel=new ChatHistoryPanel({},{},view,{createDiv:()=>({})},{});
 let open=true;
 panel.isOpen=()=>open;
 panel.chats=Array.from({length:4},(_,n)=>({id:String(n),title:'Chat '+n}));
 panel.render=()=>{rendered.push((panel.query.trim()?panel.found:panel.chats).map((chat:any)=>chat.title));};
 return {panel,rendered,close:()=>{open=false;}};
}
const slow=()=>{const end=performance.now()+20;while(performance.now()<end);};

test('a short history shows its matches at once and an empty search shows everything',async()=>{
 const {panel,rendered}=await panelWith((chat,query)=>chat.title.includes(query));
 panel.query='2';void panel.runSearch();
 assert.deepEqual(rendered,[['Chat 2']]);
 panel.query=' ';void panel.runSearch();
 assert.equal(rendered[1].length,4);
});

test('typing on ends the older search, which never shows its results',async()=>{
 const {panel,rendered}=await panelWith((chat,query)=>{slow();return chat.title.includes(query);});
 panel.query='1';const first=panel.runSearch();
 assert.deepEqual(rendered,[],'the long search gave way after its first step');
 panel.query='3';await Promise.all([first,panel.runSearch()]);
 assert.deepEqual(rendered,[['Chat 3']]);
});

test('closing the panel ends its search',async()=>{
 let checked=0;
 const {panel,rendered,close}=await panelWith(()=>{checked++;slow();return true;});
 panel.query='x';const search=panel.runSearch();close();await search;
 assert.deepEqual(rendered,[]);
 assert.ok(checked<4);
});

import {before,test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ChatStore,MAX_CHAT_TITLE_LENGTH} from '../src/chats';
import {chatRowDate} from '../src/chat-ui';
import {stubObsidian} from './helpers/load-main';

let ButlerView:any,ChatHistoryPanel:any,obsidian:any;
before(async()=>{
 stubObsidian();
 ({ButlerView,ChatHistoryPanel}=await import('../src/main'));
 obsidian=(await import('obsidian' as string)).default;
});

test('send closes open History before capturing the new turn',async()=>{
 const events:string[]=[],captured=Error('captured');
 const view=new ButlerView({app:{}},{slashCommands:{all:()=>[]},prefs:{},isProviderConnected:()=>true,capture:()=>{events.push('capture');throw captured;}});
 view.historyPanel={isOpen:()=>true,close:()=>events.push('close')};
 view.composer={value:''};
 await view.send();
 assert.deepEqual(events,[]);
 await assert.rejects(view.send('Hello'),captured);
 assert.deepEqual(events,['close','capture']);
});

test('model picker keeps the effort on reselect and across compatible models',async()=>{
 const model=(id:string,efforts:string[])=>({id,defaultReasoningEffort:'medium',supportedReasoningEfforts:efforts.map(reasoningEffort=>({reasoningEffort}))});
 const prefs={model:'one',reasoning:'low'};
 let modal:any;
 const butler={activeProvider:'codex',isProviderConnected:()=>true,connect:async()=>{},save:async()=>{},ownModal:(m:any)=>{modal=m;},modelPrefs:prefs,
  bridge:{models:[model('one',['low','medium']),model('two',['low','medium']),model('three',['medium'])]}};
 const view=new ButlerView({app:{}},butler);
 view.refreshModel=()=>{};
 for(const [id,effort] of [['one','low'],['two','low'],['three','medium']]){
  await view.chooseModel();
  modal.onChooseItem(id);
  assert.deepEqual(prefs,{model:id,reasoning:effort});
 }
});

test('finishing a reply dismisses New chat and preserves focus outside the prompt',()=>{
 for(const pending of [false,true])for(const inside of [false,true]){
  const view=new ButlerView({app:{}},{reviewBlocked:pending});
  let removed=false,focused=false;
  view.resetPrompt={ownerDocument:{activeElement:{}},contains:()=>inside,remove:()=>{removed=true;}};
  view.addButton={focus:()=>{focused=true;}};
  view.setSendBusy(false);
  assert.equal(removed,true);
  assert.equal(view.resetPrompt,undefined);
  assert.equal(focused,inside);
  assert.equal(view.awaitingReview,pending);
 }
});

test('New chat closes History before rendering Home and respects pending review',()=>{
 const butler={reviewBlocked:true},view=new ButlerView({app:{}},butler),events:string[]=[];
 view.historyPanel={isOpen:()=>true,close:()=>events.push('close')};
 view.feed={empty(){},querySelector:()=>null};view.composer={value:''};view.status={setText(){}};
 view.renderAttachments=view.scheduleNoteSuggestions=()=>{};
 view.renderHome=()=>events.push('home');
 assert.equal(view.newChat(),false);
 assert.deepEqual(events,[]);
 butler.reviewBlocked=false;
 assert.equal(view.newChat(),true);
 assert.deepEqual(events,['close','home']);
});

function renderHome(chats:unknown[]){
 const view=new ButlerView({app:{}},{}),elements:any[]=[];
 function element(tag:string,options:any={}){
  const node={tag,...options,createDiv:(o:any)=>element('div',o),createSpan:(o:any)=>element('span',o),createEl:element};
  elements.push(node);return node;
 }
 view.feed={createDiv:(o:any)=>element('div',o),querySelector:()=>null};
 view.chatStore=()=>({list:()=>chats});
 view.renderHome();
 return {view,elements};
}

test('Home shows the saved chat activity date',()=>{
 const updated='2024-06-03T12:00:00Z';
 const {elements}=renderHome([{title:'Continued',created:'2020-01-01',updated}]);
 assert.equal(elements.find(el=>el.cls==='owla-home-date').text,chatRowDate(updated));
});

test('Home recent chats are native buttons that open the corresponding conversation',()=>{
 const chat={id:'a',title:'Harbor',created:'2024-01-01',updated:'2024-06-03'};
 const {view,elements}=renderHome([chat]);
 const button=elements.find(el=>el.cls==='owla-home-row owla-enter');
 assert.equal(button.tag,'button');
 assert.equal(button.attr['aria-label'],undefined);
 assert.equal(button.attr.role,undefined);
 let opened:unknown;
 view.openChat=(selected:unknown)=>{opened=selected;};
 button.onclick();
 assert.equal(opened,chat);
});

function renameDialog(t:TestContext){
 const input={maxLength:-1,value:'New'},buttons=new Map<string,()=>void>();
 const proto=obsidian.Setting.prototype;
 Object.assign(proto,{
  setName(){return this;},
  addText(build:Function){build({inputEl:input,setValue(){return this;},onChange(){}});return this;},
  addButton(build:Function){
   let label='';
   build({setButtonText(text:string){label=text;return this;},setCta(){return this;},onClick(click:()=>void){buttons.set(label,click);}});
   return this;
  }
 });
 t.after(()=>{delete proto.setName;delete proto.addText;delete proto.addButton;});
 let modal:any;
 const view=new ButlerView({app:{}},{ownModal:(m:any)=>{modal=m;}});
 const panel=new ChatHistoryPanel({},view.butler,view,{createDiv:()=>({})},{});
 view.historyPanel=panel;
 panel.rename({id:'id',title:'Old'});
 modal.contentEl={createEl(){},createDiv(){return {hidden:false,setText(){}};},empty(){}};modal.setTitle=()=>{};
 modal.onOpen();
 return {input,buttons,panel,view,modal};
}

test('the rename input enforces the store title limit',t=>{
 assert.equal(renameDialog(t).input.maxLength,MAX_CHAT_TITLE_LENGTH);
});

test('History focuses the renamed options button after closing the modal and refreshing',t=>{
 const {panel,view,buttons,modal}=renameDialog(t),events:string[]=[];
 const renamed={id:'id',title:'New',messages:[]};
 panel.query='Old';panel.search={value:'Old'};panel.isOpen=()=>true;
 panel.render=()=>{events.push('render '+panel.query);};
 panel.list={querySelector:(selector:string)=>{
  assert.equal(selector,'[data-chat-id="id"]');
  return {focus:()=>events.push('focus')};
 }};
 view.chatStore=()=>({rename:()=>renamed,list:()=>[renamed]});
 panel.overlay={hasClass:()=>false};
 modal.close=()=>events.push('close');
 buttons.get('Rename')!();
 assert.deepEqual(events,['close','render Old','render ','focus']);
 assert.equal(panel.search.value,'');
});

test('rewriting the first exchange refreshes the automatic title and ignores late suggestions',async t=>{
 const root=mkdtempSync(join(tmpdir(),'owla-retitle-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const requests:{text:string;finish:(title:string)=>void}[]=[];
 const view=new ButlerView({app:{}},{prefs:{keepChatHistory:true},assist:{run:(_key:string,{text}:{text:string})=>new Promise<string>(finish=>requests.push({text,finish}))}});
 const store=new ChatStore(root);view.chatStore=()=>store;
 const exchange=(prompt:string,answer:string)=>[{role:'user',content:prompt},{role:'assistant',content:answer}];
 view.history=exchange('Five colors','Blue');
 view.autoSaveCurrentChat(false);
 view.history=exchange('Three clouds','Nimbus');
 view.autoSaveCurrentChat(true);
 assert.equal(store.list()[0].title,'About three clouds');
 assert.equal(requests[1].text,'Request: Three clouds\n\nReply: Nimbus');
 requests[1].finish('Three cloud names');await Promise.resolve();
 requests[0].finish('Common color names');await Promise.resolve();
 assert.equal(store.list()[0].title,'Three cloud names');
 view.history.push(...exchange('More','Cirrus'));view.autoSaveCurrentChat(false);
 assert.equal(requests.length,2);
 assert.equal(store.list()[0].title,'Three cloud names');
 view.history=exchange('Ferries','North');view.autoSaveCurrentChat(true);
 store.rename(view.currentChatId,'My title');
 requests[2].finish('Common ferry names');await Promise.resolve();
 view.history=exchange('Ships','South');view.autoSaveCurrentChat(true);
 assert.equal(requests.length,3);
 assert.equal(store.list()[0].title,'My title');
});

test('All chats opens History from an empty Home',()=>{
 const {elements,view}=renderHome([]);
 const buttons=elements.filter(el=>el.tag==='button');
 assert.deepEqual(buttons.map(el=>el.text),['All chats']);
 let opened=false;view.openChatHistory=()=>{opened=true;};
 buttons[0].onclick();
 assert.equal(opened,true);
});

test('the add menu has a single separator immediately after Chat history',t=>{
 const items:string[]=[],proto=obsidian.Menu.prototype;
 Object.assign(proto,{
  addItem(build:Function){build({setTitle(title:string){items.push(title);return this;},setIcon(){return this;},setDisabled(){return this;},onClick(){}});},
  addSeparator(){items.push('|');},showAtMouseEvent(){}
 });
 t.after(()=>{delete proto.addItem;delete proto.addSeparator;delete proto.showAtMouseEvent;});
 new ButlerView({app:{}},{}).showAddMenu({detail:1},{});
 assert.deepEqual(items,['New chat','Chat history','|','Attach file…','Add note…','Add folder…','Add current selection (select text in a note first)','Commands…']);
});

test('a history full of kept chats is reported once per chat and saves again after one is deleted',t=>{
 const root=mkdtempSync(join(tmpdir(),'owla-history-full-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const store=new ChatStore(root);
 // OWLA 4 only had manual saves, so an updated vault can start with all 20 places taken.
 const kept=Array.from({length:20},(_,index)=>store.save('Kept '+index,[{role:'user',content:'Question '+index}]));
 const notices:string[]=[],Notice=obsidian.Notice;
 obsidian.Notice=class{constructor(text:string){notices.push(text);}};t.after(()=>{obsidian.Notice=Notice;});
 const view=new ButlerView({app:{}},{prefs:{keepChatHistory:true}});view.chatStore=()=>store;view.suggestChatTitle=()=>{};
 view.history=[{role:'user',content:'New'},{role:'assistant',content:'Reply'}];
 view.autoSaveCurrentChat(false);view.autoSaveCurrentChat(false);
 assert.equal(notices.length,1);assert.match(notices[0],/not being saved.*Delete one in Chat history/);
 assert.equal(store.list().length,20);assert.equal(view.currentChatId,null);
 store.remove(kept[0].id);view.autoSaveCurrentChat(false);
 assert.ok(store.list().some(chat=>chat.id===view.currentChatId));
 assert.deepEqual(notices.slice(1),['You have 20 saved chats. The next new chat deletes this one. Rename it to keep it.']);
});

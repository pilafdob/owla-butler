import {before,test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {MAX_CHAT_TITLE_LENGTH} from '../src/chats';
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
 const button=elements.find(el=>el.attr?.['aria-label']==='Open chat: Harbor');
 assert.equal(button.tag,'button');
 assert.equal(button.attr.role,undefined);
 let opened:unknown;
 view.openChat=(selected:unknown)=>{opened=selected;};
 button.onclick();
 assert.equal(opened,chat);
});

function renameDialog(t:TestContext){
 const input={maxLength:-1},buttons=new Map<string,()=>void>();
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
 modal.contentEl={createEl(){},empty(){}};modal.setTitle=()=>{};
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

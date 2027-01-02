import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadMain} from './helpers/load-main';

test('send/stop button is styled as a 30x30 circle with a filled square stop icon',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.match(css,/\.owla-root\s+\.owla-toolbar\s+button\.owla-send\.mod-cta[\s\S]*?width:\s*30px[\s\S]*?height:\s*30px[\s\S]*?border-radius:\s*50%/);
 assert.match(css,/\.owla-root\s+\.owla-toolbar\s+button\.owla-send\.is-stop\s+svg\s*\{[^}]*fill:\s*currentColor/);
 assert.equal(/\.owla-send[^}]*min-width:\s*30px/.test(css),false,'no min-width rule stretches the circular button');
 assert.equal(/\.owla-toolbar[^}]*\.owla-send[^}]*--button-radius/.test(css),false,'no grouped toolbar rule overrides border-radius with --button-radius');
});

test('bouncing OWLA speaker letters are removed while is-working and stream label sweep remain',()=>{
 const css=readFileSync('styles.css','utf8');
 const main=readFileSync('src/main.ts','utf8');
 assert.equal(/owla-speaker|owla-speaking-letter|owla-letter-bounce/.test(css),false);
 assert.equal(/owla-speaker|owla-speaking-letter/.test(main),false);
 assert.match(main,/heading\.addClass\('is-working'\)/);
 assert.match(css,/owla-label-sweep/);
});

test('narrow model button keeps the real model name truncated with an ellipsis',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.equal(/\.owla-model::after\s*\{\s*content:\s*["']Model["']/.test(css),false,'must not replace model name with literal "Model"');
 assert.equal(/\.owla-model\s+span\s*\{\s*display:\s*none/.test(css),false,'must not hide the model name span at narrow widths');
 assert.match(css,/\.owla-toolbar\s+button\.owla-model\s*\{[^}]*min-width:\s*0[^}]*overflow:\s*hidden[^}]*text-overflow:\s*ellipsis/);
});

test('chat selectors only inspect direct children and expanded sidebars use visibility state',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.doesNotMatch(css,/:has\(\.(?:workspace-leaf|owla-user|owla-activities)/);
 assert.doesNotMatch(css,/:has\(/);
 assert.equal(css.split('.owla-feed-started').length-1,4);
 assert.doesNotMatch(css,/owla-working/);
 for(const side of ['left','right'])assert.ok(css.includes('.workspace-split.mod-'+side+'-split:not(.is-sidedock-collapsed).owla-chat-visible'));
});

test('reduce motion resets the stream label gradient to plain muted text',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.match(css,/body\.owla-reduce-motion\s+\.owla-stream-label\s*\{[^}]*background:\s*none[^}]*background-clip:\s*border-box[^}]*color:\s*var\(--text-muted\)/);
});

test('word diff container is focusable and keeps focus when a gap button expands',async()=>{
 const css=readFileSync('styles.css','utf8');
 assert.match(css,/\.owla-word-diff:focus-visible\s*\{[^}]*outline:/);
 await loadMain();
 const {renderWordDiff}=await import('../src/main');
 let focused=0,replacedWith:{tag:string;textContent:string}|null=null;
 let bodyAttr:Record<string,string>={},gapOpts:{text?:string;attr?:Record<string,string>}={};
 let gapClick:(()=>void)|undefined;
 const body={
  ownerDocument:{createElement:(tag:string)=>({tag,textContent:''})},
  focus(){focused++;},
  createSpan(){},
  createDiv(){},
  createEl(tag:string,opts?:{text?:string;attr?:Record<string,string>}){
   if(tag==='button'){
    gapOpts=opts??{};
    const btn={onclick:undefined as (()=>void)|undefined,replaceWith(node:{tag:string;textContent:string}){replacedWith=node;}};
    return new Proxy(btn,{set(target,prop,value){if(prop==='onclick')gapClick=value;return Reflect.set(target,prop,value);}});
   }
   return {};
  },
 };
 const parent={createDiv(opts?:{attr?:Record<string,string>}){bodyAttr=opts?.attr??{};return body;}};
 renderWordDiff(parent as unknown as HTMLElement,{added:0,removed:0,truncated:false,blocks:[{kind:'gap',lines:3,text:'a\nb\nc\n'}]});
 assert.equal(bodyAttr.tabindex,'0');
 assert.equal(gapOpts.attr?.['aria-label'],undefined);
 assert.equal(gapOpts.text,'… 3 unchanged lines …');
 const g=globalThis as Record<string,unknown>,prevCreateSpan=g.createSpan;
 g.createSpan=(opts?:{text?:string})=>({tag:'span',textContent:opts?.text??''});
 try{gapClick?.();}finally{g.createSpan=prevCreateSpan;}
 assert.deepEqual(replacedWith,{tag:'span',textContent:'a\nb\nc\n'});
 assert.equal(focused,1);
});

test('new chat focuses the composer and confirms before clearing unsaved history',async()=>{
 const {Butler,ButlerView}=await loadMain();
 const app={vault:{adapter:{},getName:()=>'V',getMarkdownFiles:()=>[]},workspace:{getLeavesOfType:()=>[],getActiveViewOfType:()=>null,getActiveFile:()=>null,getMostRecentLeaf:()=>null},metadataCache:{resolvedLinks:{},unresolvedLinks:{}}};
 const butler=new Butler(app,{id:'owla-butler',version:'t'});
 butler.app=app;
 butler.organization={blocked:false,review:undefined,progress:undefined,busy:false,loadError:''};
 const focusLog:string[]=[];
 type FakeNode={text?:string;cls?:string;children:FakeNode[];removed:boolean;onclick?:()=>void;onkeydown?:(e:{key:string;stopPropagation:()=>void})=>void;focus:()=>void;remove:()=>void;before:(n:FakeNode)=>void;empty:()=>void;createDiv:(cls?:string)=>FakeNode;createEl:(tag:string,opts?:{text?:string;cls?:string})=>FakeNode;querySelector:()=>null};
 const makeNode=(label='',opts?:{text?:string;cls?:string}):FakeNode=>{
  const node:FakeNode={text:opts?.text,cls:opts?.cls,children:[],removed:false,focus(){focusLog.push(label);},remove(){node.removed=true;},before(n){node.children.push(n);},empty(){node.children.length=0;},createDiv(cls?:string){const c=makeNode(cls??'div',{cls});node.children.push(c);return c;},createEl(tag:string,o?:{text?:string;cls?:string}){const c=makeNode(o?.text??tag,o);node.children.push(c);return c;},querySelector:()=>null};
  return node;
 };
 const prevCreateDiv=(globalThis as Record<string,unknown>).createDiv;
 (globalThis as Record<string,unknown>).createDiv=(opts?:{cls?:string})=>makeNode(opts?.cls??'panel',opts);
 try{
  const view=new ButlerView({app},butler) as Record<string,unknown>&{confirmNewChat:()=>void;history:unknown[]};
  const getPrompt=()=>view.resetPrompt as FakeNode|undefined;
  view.addButton={focus(){focusLog.push('add');}};
  view.composer={value:'',focus(){focusLog.push('composer');}};
  view.composerWrap=makeNode('wrap');
  view.feed=makeNode('feed');
  view.chips=makeNode('chips');
  view.status={setText(){}};
  view.automaticLabel={setText(){}};
  view.resizeComposer=()=>{};
  view.updateScrollLatest=()=>{};
  view.scheduleNoteSuggestions=()=>{};
  view.renderHome=()=>{};

  // With Keep chat history on, New chat clears immediately and focuses the composer.
  butler.prefs.keepChatHistory=true;
  view.history=[{role:'user',content:'hello'}];
  view.confirmNewChat();
  assert.equal(getPrompt(),undefined);
  assert.equal(view.history.length,0);
  assert.deepEqual(focusLog,['composer']);

  // With Keep chat history off and messages present, New chat asks first.
  focusLog.length=0;
  butler.prefs.keepChatHistory=false;
  view.history=[{role:'user',content:'unsaved'}];
  view.confirmNewChat();
  const prompt=getPrompt();
  assert.ok(prompt,'confirmation prompt is shown when history is not kept');
  assert.equal(view.history.length,1,'history is kept until confirmed');
  const buttons=prompt.children[1].children;
  buttons[0].onclick?.(); // Cancel returns focus to trigger and keeps history.
  assert.equal(getPrompt(),undefined);
  assert.equal(view.history.length,1);
  assert.equal(focusLog.at(-1),'add');

  // Confirming clears the chat and focuses the composer, not the + button.
  focusLog.length=0;
  view.confirmNewChat();
  const second=getPrompt();
  assert.ok(second);
  second.children[1].children[1].onclick?.();
  assert.equal(view.history.length,0);
  assert.equal(focusLog.at(-1),'composer');

  // With Keep chat history off and no messages, no confirmation is needed.
  focusLog.length=0;
  view.confirmNewChat();
  assert.equal(getPrompt(),undefined);
  assert.deepEqual(focusLog,['composer']);
 }finally{
  (globalThis as Record<string,unknown>).createDiv=prevCreateDiv;
 }
});

test('effort select sizes to its labels instead of a fixed 70px or 66px width',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.equal(/\.owla-(?:effort|mode)[^{]*\{[^}]*width:\s*(?:70|66)px/.test(css),false,'no fixed 70px or 66px width clips effort labels');
 assert.match(css,/\.owla-toolbar\s+select\.owla-effort\s*\{[^}]*width:\s*auto[^}]*min-width:[^}]*max-width:[^}]*overflow:\s*hidden[^}]*text-overflow:\s*ellipsis/);
 assert.match(css,/\.owla-composer-models>\.owla-model[^{]*\{[^}]*flex:\s*0 1 auto/);
});

test('the edit-and-resend bar stays hidden until a sent message is being edited',()=>{
 const css=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
 assert.match(css,/\.owla-editing-bar\.owla-hidden\s*\{\s*display:\s*none/);
});


test('reply status provides a linked, initially closed activity button and cleans up on completion',()=>{
 const main=readFileSync('src/main.ts','utf8'),css=readFileSync('styles.css','utf8');
 assert.doesNotMatch(main,/owla-working/);
 assert.match(main,/cls:'owla-stream-status',attr:\{'aria-live':'off'\}/);
 assert.match(main,/createEl\('button',\{cls:'owla-stream-toggle'.*'aria-expanded':'false','aria-controls':statusPanelId/);
 assert.match(main,/cls:'owla-status-panel',attr:\{id:statusPanelId,hidden:''\}/);
 assert.match(main,/if\(statusPanelOpen\)this\.keepScroll\(content,this\.followLatest,renderStatusPanel\)/);
 assert.match(main,/streamStatus\.remove\(\);statusPanel\.remove\(\)/);
 assert.match(css,/\.owla-status-panel\[hidden\]\s*\{\s*display:\s*none/);
 assert.doesNotMatch(css,/!important/);
});

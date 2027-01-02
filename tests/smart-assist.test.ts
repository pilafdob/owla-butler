import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,readSettings,writeSettings} from '../src/core';
import {PROVIDER_IDS,type ProviderBridge,type ProviderRunOptions} from '../src/provider';
import {boundedText,chooseSmartAssistEngine,features,noteSuggestionPrompt,noteSuggestionPrompts,summarizeAll,SmartAssist,type Feature} from '../src/smart-assist';

const keys=Object.keys(features) as Feature[];
test('Smart Assist switches migrate on, persist across devices and isolate provider preferences',()=>{
 const prefs=readSettings({});
 for(const key of ['smartAssist' as const,...keys]){
  assert.equal(prefs[key],key!=='vaultUpkeep');
  prefs[key]=false;
 }
 assert.equal(readSettings({smartAssistProvider:'unknown'}).smartAssistProvider,'');
 const saved=writeSettings({...prefs,smartAssistProvider:'automatic',smartAssistModel:'small',smartAssistEffort:'low'}, {},'macos');
 assert.deepEqual(readSettings(saved,'windows'),prefs);
 const mac=readSettings(saved,'macos');
 assert.deepEqual([mac.smartAssistProvider,mac.smartAssistModel,mac.smartAssistEffort],['automatic','small','low']);
});
for(const key of keys)test('routing matrix for '+key,()=>{
 for(const platform of ['darwin','win32','linux'] as const)
 for(const available of [true,false])
 for(const provider of ['',...PROVIDER_IDS,'automatic'] as const)
 for(const master of [true,false])
 for(const enabled of [true,false]){
  const local=platform==='darwin'&&available&&['tldr','editSummaries','quickActions','chatTitles','noteSuggestions','tagSuggestions','vaultUpkeep'].includes(key);
  const remote=['','siri','gemini'].includes(provider)?null:provider;
  assert.equal(chooseSmartAssistEngine(key,platform,available,{...DEFAULTS,smartAssist:master,[key]:enabled,smartAssistProvider:provider}),
   !master||!enabled?null:provider?remote:local?'system':null);
 }
});
const request={instructions:'Summarize',text:'🌳'.repeat(10000),signal:new AbortController().signal,maxChars:4};
test('override skips device checks with no tools, images or web and caps both directions',async()=>{
 const calls:string[]=[];
 let options!:ProviderRunOptions;
 const bridge={id:'codex',run:(o:ProviderRunOptions)=>{options=o;return {text:' answer '};}} as unknown as ProviderBridge;
 const assist=new SmartAssist({settings:()=>({...DEFAULTS,smartAssistProvider:'codex'}),supported:()=>assert.fail('device probe'),
  resolve:async engine=>{calls.push(engine);return engine==='system'?null:{bridge,model:'small',effort:'low',executable:'',cwd:''};}},'darwin');
 assert.equal(await assist.run('tldr',request),'answ');
 assert.deepEqual(calls,['codex']);
 assert.deepEqual([options.tools,options.images,options.web],[[],[],false]);
 await assert.rejects(options.tool('read_note',{}));
 assert.equal(options.text.length,16000);
 assert.equal(options.maxOutputTokens,66);
 assert.equal(Buffer.byteLength(boundedText(request.text,true,8192)),5200);
 assert.equal(Buffer.byteLength(boundedText(request.text,true)),2600);
});
test('refuse PCC substitution, skip disabled requests and cancel unresponsive work',async()=>{
 let runs=0;
 const bridge={id:'siri',resolveModel:()=>({id:'pcc'}),run:()=>{runs++;}} as unknown as ProviderBridge;
 const assist=new SmartAssist({settings:()=>({...DEFAULTS,tldr:false}),supported:()=>true,
  resolve:async()=>({bridge,model:'system',effort:'',executable:'',cwd:''})},'darwin');
 assert.equal(await assist.run('tldr',request),null);
 assert.equal(await assist.run('tagSuggestions',request),null);
 assert.equal(runs,0);
 const cancel=new AbortController();
 const stalled=new SmartAssist({settings:()=>DEFAULTS,supported:()=>true,resolve:()=>new Promise(()=>cancel.abort())},'darwin');
 assert.equal(await stalled.run('tldr',{...request,signal:cancel.signal}),null);
});

import {changeText,sectionAt,suggestion,suggestionEdit} from '../src/smart-assist';
import {wordDiff} from '../src/change-cards';

test('section follows nested headings, ignoring fenced code and YAML',()=>{
 const text='---\n# property\n---\nIntro\n# A\n## B\n```\n# example\n```\n## C\n# D';
 assert.equal(sectionAt(text,text.indexOf('example')),'## B\n```\n# example\n```\n');
 assert.equal(sectionAt(text,text.indexOf('# A')),text.slice(text.indexOf('# A'),text.indexOf('# D')));
 assert.equal(sectionAt('no headings',5),'no headings');
});
test('suggested edits preserve properties, body and snapshot',()=>{
 const before='---\naliases: []\n---\n# Old\nBody';
 const title=suggestion('title','# New\nIgnore');
 const edit=suggestionEdit('title','A.md',before,title);
 assert.equal(edit.before,before);
 assert.equal(edit.after,before.replace('# Old','# New'));
 assert.equal(suggestionEdit('title','A.md','Body',title).after,'# New\n\nBody');
 const tags=suggestion('tags','#a, #a #school/math #123 #münchen ![[unsafe]]');
 assert.equal(tags,'#a #school/math #münchen');
 // A model that echoes the note gives no tags; a short unmarked line still counts.
 assert.equal(suggestion('tags','# Harbour cleanup\n\n## Plan\nWe meet at the pier at 9:00.'),'');
 assert.equal(suggestion('tags','harbour volunteering'),'#harbour #volunteering');
 assert.equal(suggestionEdit('tags','A.md',before,tags).after,before+'\n\n'+tags);
});
test('note suggestion prompt includes the title and at most 4000 Unicode characters',()=>{
 const prompt=noteSuggestionPrompt('Example','🌲'.repeat(5000));
 assert.match(prompt.instructions,/up to three/);
 assert.ok(prompt.text.startsWith('Note title: Example\n\nNote content:\n'));
 assert.equal([...prompt.text.slice(prompt.text.indexOf('Note content:\n')+'Note content:\n'.length)].length,4000);
});
test('note suggestion parser accepts numbered and bulleted lines, deduplicates and caps at three',()=>{
 assert.deepEqual(noteSuggestionPrompts('1. Review links\n- Review links\n* Add tags\n3) Check headings\n4. More'),['Review links','Add tags','Check headings']);
 assert.deepEqual(noteSuggestionPrompts('• Summarize\n  2. Find gaps\n'),['Summarize','Find gaps']);
});
test('note suggestion parser drops empty and overlong lines and accepts plain lines',()=>{
 assert.deepEqual(noteSuggestionPrompts('\n- \n1. '+ 'x'.repeat(81)+'\n- '+ 'y'.repeat(80)+'\nSummarize\n- Summarize\nExplore links'),['y'.repeat(80),'Summarize','Explore links']);
});
test('summary input includes the reason and changed words, without collapsed gaps',()=>{
 const before='secret\n2\n3\n4\n5\n6\nold\n7\n8\n9\n10\n11\n12';
 const input=changeText(['Update'],wordDiff(before,before.replace('old','new')));
 assert.match(input,/Update/);assert.match(input,/del: old/);assert.match(input,/add: new/);
 assert.doesNotMatch(input,/secret/);
});
test('deadlines stop both local and provider calls including queued work',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const local of [true,false]){
  let count=0;
  let active!:AbortSignal;
  const assist=new SmartAssist({settings:()=>({...DEFAULTS,smartAssistProvider:local?'':'codex'}),supported:()=>local,
   resolve:(_,signal)=>{active=signal;count++;return new Promise(()=>{});}},'darwin');
  const first=assist.run('tldr',request),queued=assist.run('tldr',request);
  await Promise.resolve();
  t.mock.timers.tick(local?15000:45000);
  assert.deepEqual(await Promise.all([first,queued]),[null,null]);
  assert.equal(active.aborted,true);assert.equal(count,1);
 }
});

import {loadMain} from './helpers/load-main';

class ElementStub{
 children:ElementStub[]=[];
 isConnected=true;
 onclick=()=>{};
 constructor(public tag='div',public text=''){}
 createEl(tag:string,options?:{text?:string}){
  const child=new ElementStub(tag,options?.text);
  this.children.push(child);return child;
 }
 createDiv(options?:{text?:string}){return this.createEl('div',options);}
 setText(value:string){this.text=value;}
 remove(){this.isConnected=false;}
 querySelector(){return null;}
}

test('view fills the collapsed summary, inserts chips without sending and reuses a batch summary',async()=>{
 const {ButlerView}=await loadMain();
 const calls:string[]=[];
 const butler={prefs:{...DEFAULTS,smartAssistProvider:'automatic'},allowedEditable:()=>true,
  assist:{run:async(key:string)=>{calls.push(key);return 'Summary';}}};
 const view=new ButlerView({app:{}},butler);
 view.followLatest=false;view.composer={value:'draft',focus:()=>{}};view.resizeComposer=()=>{};
 const row=new ElementStub(),heading=new ElementStub();
 view.assistReply(row,heading,'x'.repeat(1201));
 assert.equal(heading.children[0].tag,'details');
 assert.equal(heading.children[0].children[0].text,'TL;DR');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(heading.children[0].children[1].text,'Summary');
 assert.equal(row.children.length,0);
 const batch={edit:{path:'A.md'},reasons:['reason']};
 for(let i=0;i<2;i++)view.summarizeEdit(new ElementStub(),batch,wordDiff('a','b'));
 assert.deepEqual(calls,['tldr','editSummaries']);
 assert.deepEqual(view.history,[]);
});

test('note suggestions debounce, fill the composer, and reuse path/mtime cache entries',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {ButlerView}=await loadMain();
 const file={path:'A.md',basename:'A',stat:{mtime:1}};
 let active={file,getMode:()=>'source',editor:{getValue:()=> 'A'.repeat(5000)}};
 let calls=0,payload='';
 const butler={prefs:{...DEFAULTS},allowedNote:()=>true,assist:{run:async(_feature:string,request:{text:string})=>{
  calls++;payload=request.text;return '1. Review links\n- Summarize';
 }}};
 const view=new ButlerView({app:{}},butler);
 view.app={workspace:{getActiveViewOfType:()=>active}};
 view.feed=new ElementStub();
 view.composer={value:'',focus:()=>{}};
 view.resizeComposer=()=>{};
 view.scheduleNoteSuggestions();
 t.mock.timers.tick(799);
 assert.equal(calls,0);
 t.mock.timers.tick(1);
 await Promise.resolve();await Promise.resolve();
 assert.equal(calls,1);
 assert.ok(payload.startsWith('Note title: A\n\nNote content:\n'));
 assert.equal(payload.length,'Note title: A\n\nNote content:\n'.length+4000);
 const row=view.feed.children[0];
 assert.deepEqual(row.children.map((child:ElementStub)=>child.text),['Review links','Summarize']);
 row.children[0].onclick();
 assert.equal(view.composer.value,'Review links');
 active={file:{path:'B.md',basename:'B',stat:{mtime:2}},getMode:()=>'source',editor:{getValue:()=> 'B'}};
 view.scheduleNoteSuggestions();
 active={file,getMode:()=>'source',editor:{getValue:()=> 'A'.repeat(5000)}};
 view.scheduleNoteSuggestions();
 t.mock.timers.tick(800);
 assert.equal(calls,1);
 assert.deepEqual(view.feed.children.at(-1)?.children.map((child:ElementStub)=>child.text),['Review links','Summarize']);
});

test('note suggestion requests are aborted when the active note changes',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {ButlerView}=await loadMain();
 const first={path:'A.md',basename:'A',stat:{mtime:1}};
 let active={file:first,getMode:()=>'source',editor:{getValue:()=> 'Note'}};
 let signal!:AbortSignal;
 const butler={prefs:{...DEFAULTS},allowedNote:()=>true,assist:{run:(_feature:string,request:{signal:AbortSignal})=>{
  signal=request.signal;
  return new Promise<null>(resolve=>signal.addEventListener('abort',()=>resolve(null),{once:true}));
 }}};
 const view=new ButlerView({app:{}},butler);
 view.app={workspace:{getActiveViewOfType:()=>active}};
 view.feed=new ElementStub();
 view.composer={value:'',focus:()=>{}};
 view.resizeComposer=()=>{};
 view.scheduleNoteSuggestions();
 t.mock.timers.tick(800);
 await Promise.resolve();
 active={file:{path:'B.md',basename:'B',stat:{mtime:2}},getMode:()=>'source',editor:{getValue:()=> 'Other'}};
 view.scheduleNoteSuggestions();
 assert.equal(signal.aborted,true);
});

test('a provider mismatch cannot silently send text to another bridge',async()=>{
 let runs=0;
 const bridge={id:'claude',run:()=>{runs++;}} as unknown as ProviderBridge;
 const assist=new SmartAssist({settings:()=>({...DEFAULTS,smartAssistProvider:'codex'}),supported:()=>false,
  resolve:async()=>({bridge,model:'other',effort:'low',executable:'',cwd:''})});
 assert.equal(await assist.run('tagSuggestions',request),null);
 assert.equal(await assist.run('tagSuggestions',request),null);
 assert.equal(runs,0);
});

test('tags and Quick Actions stop on a failed local check without trying a provider',async()=>{
 const calls:string[]=[];
 const assist=new SmartAssist({settings:()=>DEFAULTS,supported:()=>true,resolve:async engine=>{calls.push(engine);return null;}},'darwin');
 for(const key of ['tagSuggestions','quickActions'] as const)assert.equal(await assist.run(key,request),null);
 assert.deepEqual(calls,['system','system']);
});
test('a provider deselected during connection gets no input',async()=>{
 const prefs={...DEFAULTS,smartAssistProvider:'codex' as const} as typeof DEFAULTS;
 let sent=false;
 const assist=new SmartAssist({settings:()=>prefs,supported:()=>false,resolve:async()=>{
  prefs.smartAssistProvider='';
  return {bridge:{id:'codex',run:()=>{sent=true;}} as never,model:'small',effort:'',executable:'',cwd:''};
 }},'darwin');
 assert.equal(await assist.run('tagSuggestions',request),null);
 assert.equal(sent,false);
});
test('complete quick edits keep longer replies and refuse over-limit output instead of clipping it',async()=>{
 const text='line '.repeat(250).trim();
 const bridge={id:'codex',run:()=>({text})} as unknown as ProviderBridge;
 const assist=new SmartAssist({settings:()=>({...DEFAULTS,smartAssistProvider:'codex'}),supported:()=>false,
  resolve:async()=>({bridge,model:'small',effort:'low',executable:'',cwd:''})},'linux');
 const limits:number[]=[];
 const input={...request,text:'input',overflow:(size:number)=>limits.push(size)};
 assert.equal(await assist.run('quickActions',{...input,maxChars:2000}),text);
 assert.equal(await assist.run('quickActions',input),null);
 assert.deepEqual(limits,[0]);
});

test('every Smart Assist instruction fits the 160 characters the runner keeps',async()=>{
 const {readdirSync,readFileSync}=await import('node:fs');
 const found:string[]=[];
 for(const file of readdirSync('src').filter(name=>name.endsWith('.ts'))){
  const source=readFileSync('src/'+file,'utf8');
  for(const match of source.matchAll(/instructions:'((?:[^'\\]|\\.)*)'|_INSTRUCTIONS='((?:[^'\\]|\\.)*)'/g)){
   const text=match[1]??match[2];found.push(text);
   assert.ok(text.length<=160,file+': '+text.length+' characters would be cut: '+text);
  }
 }
 assert.ok(found.some(text=>text.startsWith('Write a 3 to 6 word')),'the chat title instruction is checked');
});

test('the TL;DR of a long reply covers its end on the on-device model',async()=>{
 const reply=Array.from({length:900},(_,i)=>'fact'+i).join(' '),seen:string[]=[];
 const bridge={id:'siri',resolveModel:()=>({id:'system',context:4096}),run:async({text}:{text:string})=>{seen.push(text);return {text:'Short'};}} as unknown as ProviderBridge;
 const assist=new SmartAssist({settings:()=>DEFAULTS,supported:()=>true,resolve:async()=>({bridge,model:'system',effort:'',executable:'',cwd:''})},'darwin');
 assert.equal(await summarizeAll(assist,'tldr',{...request,text:reply,maxChars:800}),'Short');
 assert.equal(seen.slice(0,-1).join(''),reply);
});

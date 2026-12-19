import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as nodeTimeout} from 'node:timers';
import {decodeQuestions,type AskResult} from '../src/ask-user';
import {QuestionCard,renderQuestionSummary} from '../src/question-card';

type Listener=(event:FakeEvent)=>void;
type FakeEvent={
 type:string;
 key:string;
 target:FakeElement;
 isComposing:boolean;
 ctrlKey:boolean;
 metaKey:boolean;
 altKey:boolean;
 defaultPrevented:boolean;
 propagationStopped:boolean;
 preventDefault():void;
 stopPropagation():void;
};

class FakeClassList{
 private set=new Set<string>();
 constructor(initial=''){for(const c of initial.split(/\s+/).filter(Boolean))this.set.add(c);}
 add(...names:string[]){for(const n of names)for(const p of n.split(/\s+/).filter(Boolean))this.set.add(p);}
 remove(...names:string[]){for(const n of names)this.set.delete(n);}
 toggle(name:string,force?:boolean){
  const next=force===undefined?!this.set.has(name):force;
  if(next)this.set.add(name);else this.set.delete(name);
  return next;
 }
 contains(name:string){return this.set.has(name);}
 toString(){return [...this.set].join(' ');}
}

class FakeDocument{
 body:FakeElement;
 documentElement:FakeElement;
 activeElement:FakeElement|null=null;
 reducedMotion=false;
 defaultView:{matchMedia:(query:string)=>{matches:boolean}};
 constructor(){
  this.documentElement=new FakeElement('html',this);
  this.body=new FakeElement('body',this);
  this.documentElement.append(this.body);
  this.activeElement=this.body;
  this.defaultView={matchMedia:query=>({matches:query.includes('prefers-reduced-motion')&&this.reducedMotion})};
 }
}

class FakeElement{
 readonly tagName:string;
 readonly ownerDocument:FakeDocument;
 parentElement:FakeElement|null=null;
 children:FakeElement[]=[];
 classList:FakeClassList;
 private ownText='';
 value='';
 disabled=false;
 private attrs=new Map<string,string>();
 private listeners=new Map<string,Listener[]>();
 constructor(tag:string,doc:FakeDocument){
  this.tagName=tag.toUpperCase();
  this.ownerDocument=doc;
  this.classList=new FakeClassList();
 }
 get textContent():string{
  return this.children.length?this.children.map(child=>child.textContent).join(''):this.ownText;
 }
 set textContent(value:string){
  this.children=[];
  this.ownText=value;
 }
 get firstChild(){return this.children[0]??null;}
 get isConnected(){return true;}
 append(child:FakeElement){
  child.remove();
  child.parentElement=this;
  this.children.push(child);
 }
 remove(){
  if(this.parentElement){
   this.parentElement.children=this.parentElement.children.filter(item=>item!==this);
   this.parentElement=null;
  }
 }
 removeChild(child:FakeElement){
  if(child.parentElement===this)child.remove();
 }
 contains(node:FakeElement|null):boolean{
  let cur=node;
  while(cur){if(cur===this)return true;cur=cur.parentElement;}
  return false;
 }
 setAttribute(name:string,value:string){
  this.attrs.set(name,value);
  if(name==='class')this.classList=new FakeClassList(value);
  if(name==='disabled')this.disabled=true;
 }
 getAttribute(name:string){
  if(name==='class')return this.classList.toString()||null;
  return this.attrs.get(name)??null;
 }
 removeAttribute(name:string){
  this.attrs.delete(name);
  if(name==='disabled')this.disabled=false;
 }
 createEl(tag:string,opts?:string|{cls?:string;text?:string;attr?:Record<string,string>}){
  const el=new FakeElement(tag,this.ownerDocument);
  if(typeof opts==='string')el.classList.add(opts);
  else if(opts){
   if(opts.cls)el.classList.add(opts.cls);
   if(opts.text!==undefined)el.textContent=opts.text;
   if(opts.attr)for(const [k,v] of Object.entries(opts.attr))el.setAttribute(k,v);
  }
  this.append(el);
  return el;
 }
 createDiv(opts?:string|{cls?:string;text?:string;attr?:Record<string,string>}){return this.createEl('div',opts);}
 createSpan(opts?:string|{cls?:string;text?:string;attr?:Record<string,string>}){return this.createEl('span',opts);}
 focus(){this.ownerDocument.activeElement=this;}
 addEventListener(type:string,listener:Listener){
  const list=this.listeners.get(type)??[];
  list.push(listener);
  this.listeners.set(type,list);
 }
 removeEventListener(type:string,listener:Listener){
  const list=this.listeners.get(type);
  if(!list)return;
  this.listeners.set(type,list.filter(item=>item!==listener));
 }
 listenerCount(type:string){return (this.listeners.get(type)??[]).length;}
 dispatch(type:string,init:Partial<FakeEvent>={}){
  const event:FakeEvent={
   type,
   key:init.key??'',
   target:this,
   isComposing:init.isComposing??false,
   ctrlKey:init.ctrlKey??false,
   metaKey:init.metaKey??false,
   altKey:init.altKey??false,
   defaultPrevented:false,
   propagationStopped:false,
   preventDefault(){this.defaultPrevented=true;},
   stopPropagation(){this.propagationStopped=true;},
  };
  let current:FakeElement|null=this;
  while(current){
   for(const listener of [...(current.listeners.get(type)??[])])listener(event);
   if(event.propagationStopped)break;
   current=current.parentElement;
  }
  return event;
 }
 click(){
  if(this.disabled)return;
  this.dispatch('click');
 }
 queryAll(predicate:(el:FakeElement)=>boolean):FakeElement[]{
  const out:FakeElement[]=[];
  const walk=(el:FakeElement)=>{for(const child of el.children){if(predicate(child))out.push(child);walk(child);}};
  walk(this);
  return out;
 }
 find(predicate:(el:FakeElement)=>boolean){return this.queryAll(predicate)[0]??null;}
 findByClass(cls:string){return this.queryAll(el=>el.classList.contains(cls));}
}

const makeHost=()=>{
 const doc=new FakeDocument();
 const viewRoot=doc.body.createDiv('owla-root');
 const parent=viewRoot.createDiv('owla-tool-cards');
 return {doc,viewRoot,parent};
};

const sleep=(ms:number)=>new Promise(resolve=>nodeTimeout(resolve,ms));

test('question card renders accessible radiogroup, auto-advances on reduced motion, supports review jump-back and confirm',()=>{
 const {doc,viewRoot,parent}=makeHost();
 doc.body.classList.add('owla-reduce-motion');
 const results:AskResult[]=[];
 let restored=0;
 const questions=decodeQuestions({
  questions:[
   {id:'q_fmt',header:'Format',question:'Choose output format',options:[{label:'Markdown',description:'Plain'},{label:'PDF'}]},
   {id:'q_scope',question:'Which sections?',multiSelect:true,options:[{label:'Intro'},{label:'Summary'}]},
  ],
 });
 new QuestionCard(parent as unknown as HTMLElement,{
  questions,
  viewRoot:viewRoot as unknown as HTMLElement,
  onResolve:r=>results.push(r),
  onRestoreFocus:()=>{restored++;},
 });
 const card=parent.children[0];
 assert.equal(card.findByClass('owla-question-chip')[0].textContent,'Format');
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'1 of 2');
 const skip=card.findByClass('owla-question-skip')[0];
 assert.equal(skip.getAttribute('aria-label'),'Skip questions');
 const group=card.find(el=>el.getAttribute('role')==='radiogroup');
 assert.ok(group);
 const heading=card.findByClass('owla-question-text')[0];
 assert.equal(group.getAttribute('aria-labelledby'),heading.getAttribute('id'));
 const options=card.findByClass('owla-question-option');
 assert.equal(options.length,2);
 assert.equal(options[0].getAttribute('role'),'radio');
 assert.equal(options[0].getAttribute('tabindex'),'0');
 assert.equal(options[1].getAttribute('tabindex'),'-1');
 assert.equal(doc.activeElement,options[0]);
 assert.equal(card.findByClass('owla-question-back')[0].disabled,true);
 assert.equal(card.findByClass('owla-question-next')[0].disabled,true);
 assert.equal(card.find(el=>el.getAttribute('aria-live')==='polite')?.textContent,'Question 1 of 2: Choose output format');

 // Reduced motion advances immediately on single-select click.
 options[0].click();
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'2 of 2');
 assert.equal(card.find(el=>el.getAttribute('aria-live')==='polite')?.textContent,'Question 2 of 2: Which sections?');
 const multiGroup=card.find(el=>el.getAttribute('role')==='group');
 assert.ok(multiGroup);
 const multiOpts=card.findByClass('owla-question-option');
 assert.equal(multiOpts[0].getAttribute('role'),'checkbox');
 multiOpts[0].click();
 // A number shortcut moves the focus with the choice, so Space acts on that option.
 for(let i=0;i<2;i++){
  card.dispatch('keydown',{key:'2'});
  assert.equal(multiOpts[1].getAttribute('tabindex'),'0');
  assert.equal(multiOpts[1].ownerDocument.activeElement,multiOpts[1]);
 }
 // Multi-select never auto-advances.
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'2 of 2');
 const other=card.findByClass('owla-question-other-input')[0];
 other.value='Appendix';
 other.dispatch('input');
 assert.equal(multiOpts[0].getAttribute('aria-checked'),'true');
 card.findByClass('owla-question-next')[0].click();

 // Review step.
 assert.equal(card.findByClass('owla-question-text')[0].textContent,'Review answers');
 assert.equal(results.length,0,'nothing sent before Confirm');
 const reviewItems=card.findByClass('owla-question-review-item');
 assert.equal(reviewItems.length,2);
 assert.match(reviewItems[0].textContent,/Markdown/);
 assert.match(reviewItems[1].textContent,/Intro.*Appendix/);

 // Jump back to question 1, change answer, automatically return to review (reduced motion).
 reviewItems[0].click();
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'1 of 2');
 assert.equal(card.findByClass('owla-question-option')[0].getAttribute('aria-checked'),'true');
 card.findByClass('owla-question-option')[1].click();
 assert.equal(card.findByClass('owla-question-text')[0].textContent,'Review answers');
 assert.match(card.findByClass('owla-question-review-item')[0].textContent,/PDF/);

 // Confirm resolves and collapses to summary.
 card.findByClass('owla-question-confirm')[0].click();
 assert.deepEqual(results,[{answers:[
  {id:'q_fmt',question:'Choose output format',selected:['PDF']},
  {id:'q_scope',question:'Which sections?',selected:['Intro'],other:'Appendix'},
 ]}]);
 assert.equal(card.getAttribute('data-state'),'answered');
 assert.equal(card.findByClass('owla-state-pill')[0].textContent,'Answered');
 assert.equal(restored,1);
 assert.equal(card.listenerCount('keydown'),0);
});

test('single-select auto-advance timer is cancelled by arrow navigation and dispose; number keys select; back keeps answer',async()=>{
 const {parent}=makeHost();
 const results:AskResult[]=[];
 const questions=decodeQuestions({
  questions:[
   {question:'First?',options:[{label:'One'},{label:'Two'}]},
   {question:'Second?',options:[{label:'A'},{label:'B'}]},
  ],
 });
 const cardObj=new QuestionCard(parent as unknown as HTMLElement,{
  questions,
  autoAdvanceMs:40,
  onResolve:r=>results.push(r),
 });
 const card=parent.children[0];
 // Number key selects option 1 and schedules auto-advance.
 card.dispatch('keydown',{key:'1'});
 assert.equal(card.findByClass('owla-question-option')[0].getAttribute('aria-checked'),'true');
 // Arrow key moves roving tabindex and cancels auto-advance timer.
 card.dispatch('keydown',{key:'ArrowDown'});
 const opts=card.findByClass('owla-question-option');
 assert.equal(opts[0].getAttribute('tabindex'),'-1');
 assert.equal(opts[1].getAttribute('tabindex'),'0');
 await sleep(70);
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'1 of 2','arrow movement must cancel auto-advance');

 // Enter on the selected option advances with it.
 opts[0].dispatch('keydown',{key:'Enter'});
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'2 of 2');

 // Enter on focused Back button must not advance.
 const back=card.findByClass('owla-question-back')[0];
 const backEnter=back.dispatch('keydown',{key:'Enter'});
 assert.equal(backEnter.defaultPrevented,false);
 back.click();
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'1 of 2');
 assert.equal(card.findByClass('owla-question-option')[0].getAttribute('aria-checked'),'true');

 // Selecting again auto-advances again.
 card.findByClass('owla-question-option')[0].click();
 await sleep(70);
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'2 of 2');

 // Cancelling during a pending auto-advance timer prevents late step change.
 card.dispatch('keydown',{key:'2'});
 cardObj.cancel(false);
 await sleep(70);
 assert.deepEqual(results,[{cancelled:true}]);
 assert.equal(card.getAttribute('data-state'),'unanswered');
 assert.equal(card.findByClass('owla-state-pill')[0].textContent,'Not answered');
});

test('other input ignores number keys, arrows and composing events; Enter advances; single question shows review; Esc skips',()=>{
 const {doc,parent}=makeHost();
 doc.defaultView={matchMedia:query=>({matches:query.includes('prefers-reduced-motion')})};
 const results:AskResult[]=[];
 new QuestionCard(parent as unknown as HTMLElement,{
  questions:decodeQuestions({questions:[{question:'Single?',options:[{label:'Yes'},{label:'No'}]}]}),
  onResolve:r=>results.push(r),
 });
 const card=parent.children[0];
 const other=card.findByClass('owla-question-other-input')[0];
 // IME composing events are ignored.
 const comp=other.dispatch('keydown',{key:'Enter',isComposing:true});
 assert.equal(comp.defaultPrevented,false);
 assert.equal(card.findByClass('owla-question-progress')[0].textContent,'1 of 1');
 // Number and arrow keys inside input are not intercepted.
 assert.equal(other.dispatch('keydown',{key:'1'}).defaultPrevented,false);
 assert.equal(other.dispatch('keydown',{key:'ArrowDown'}).defaultPrevented,false);
 assert.equal(card.findByClass('owla-question-option')[0].getAttribute('aria-checked'),'false');
 // Typing free text and pressing Enter advances to review even for 1 question.
 other.value='Maybe later';
 other.dispatch('input');
 const enter=other.dispatch('keydown',{key:'Enter'});
 assert.equal(enter.defaultPrevented,true);
 assert.equal(card.findByClass('owla-question-text')[0].textContent,'Review answers');
 // Escape dismisses/skips.
 card.dispatch('keydown',{key:'Escape'});
 assert.deepEqual(results,[{skipped:true}]);
 assert.equal(card.getAttribute('data-state'),'skipped');
 assert.equal(card.findByClass('owla-state-pill')[0].textContent,'Skipped');
});

test('card does not steal focus from a note editor and review Cancel skips',()=>{
 const {doc,viewRoot,parent}=makeHost();
 const noteEditor=doc.body.createDiv('cm-editor');
 noteEditor.focus();
 const results:AskResult[]=[];
 let restored=0;
 new QuestionCard(parent as unknown as HTMLElement,{
  questions:decodeQuestions({questions:[{question:'Pick?',options:[{label:'A'},{label:'B'}]}]}),
  viewRoot:viewRoot as unknown as HTMLElement,
  onResolve:r=>results.push(r),
  onRestoreFocus:()=>{restored++;},
 });
 assert.equal(doc.activeElement,noteEditor,'must not steal focus from note editor');
 const card=parent.children[0];
 card.findByClass('owla-question-option')[0].click();
 // Advance manually because reduced motion is off.
 card.findByClass('owla-question-next')[0].click();
 assert.equal(card.findByClass('owla-question-text')[0].textContent,'Review answers');
 card.findByClass('owla-question-cancel')[0].click();
 assert.deepEqual(results,[{skipped:true}]);
 assert.equal(restored,0,'must not pull focus from note editor on skip either');
});

test('renderQuestionSummary displays answered, skipped and unanswered states',()=>{
 const {parent}=makeHost();
 const answered=renderQuestionSummary(parent as unknown as HTMLElement,{
  status:'answered',
  questions:[{question:'Goal?',header:'Scope',selected:['Summarize'],other:'Keep quotes'}],
 });
 assert.equal(answered.getAttribute('data-state'),'answered');
 assert.match(answered.textContent,/Answered/);
 assert.match(answered.textContent,/Scope/);
 assert.match(answered.textContent,/Summarize · Other: Keep quotes/);
 const skipped=renderQuestionSummary(parent as unknown as HTMLElement,{
  status:'skipped',
  questions:[{question:'Goal?',selected:[]}],
 });
 assert.equal(skipped.getAttribute('data-state'),'skipped');
 assert.match(skipped.textContent,/Skipped/);
 const unanswered=renderQuestionSummary(parent as unknown as HTMLElement,{
  status:'unanswered',
  questions:[{question:'Goal?',selected:[]}],
 });
 assert.equal(unanswered.getAttribute('data-state'),'unanswered');
 assert.match(unanswered.textContent,/Not answered/);
});

test('the free-text answer is the last row on single- and multi-select questions and typing selects it',()=>{
 for(const multiSelect of [false,true]){
  const {parent}=makeHost();
  const results:AskResult[]=[];
  new QuestionCard(parent as unknown as HTMLElement,{
   questions:decodeQuestions({questions:[{question:'Which?',multiSelect,options:[{label:'A'},{label:'B'}]}]}),
   onResolve:r=>results.push(r),
  });
  const card=parent.children[0],group=card.findByClass('owla-question-options')[0],row=group.children.at(-1)!;
  assert.ok(row.classList.contains('owla-question-other-row'));
  assert.equal(group.children.length,3);
  const other=card.findByClass('owla-question-other-input')[0];
  assert.equal(other.getAttribute('placeholder'),'Something else…');
  card.findByClass('owla-question-option')[0].dispatch('keydown',{key:' '});
  other.value='My own';other.dispatch('input');
  assert.ok(row.classList.contains('is-selected'));
  assert.equal(card.findByClass('owla-question-option')[0].getAttribute('aria-checked'),String(multiSelect));
  other.dispatch('keydown',{key:'Enter'});
  card.findByClass('owla-question-confirm')[0].click();
  assert.deepEqual(results,[{answers:[{id:'q1',question:'Which?',selected:multiSelect?['A']:[],other:'My own'}]}]);
 }
});

test('arrows reach the free-text row and back, and Enter takes the highlighted option',()=>{
 const {doc,parent}=makeHost();
 new QuestionCard(parent as unknown as HTMLElement,{questions:decodeQuestions({questions:[{question:'Which?',options:[{label:'A'},{label:'B'}]}]}),onResolve:()=>{}});
 const card=parent.children[0],[a,b]=card.findByClass('owla-question-option'),other=card.findByClass('owla-question-other-input')[0];
 a.dispatch('keydown',{key:' '});
 a.dispatch('keydown',{key:'ArrowDown'});assert.equal(doc.activeElement,b);
 b.dispatch('keydown',{key:'ArrowDown'});assert.equal(doc.activeElement,other);
 other.dispatch('keydown',{key:'ArrowUp'});assert.equal(doc.activeElement,b);
 // A was chosen earlier; Enter on B must send B.
 b.dispatch('keydown',{key:'Enter'});
 assert.equal(card.findByClass('owla-question-review-a')[0].textContent,'B');
});

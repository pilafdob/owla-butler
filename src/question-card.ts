import {setTimeout as nodeTimeout,clearTimeout as clearNodeTimeout} from 'node:timers';
import {
 MAX_ASK_OTHER,
 buildAnswers,
 canAdvance,
 createQuestionCardState,
 currentQuestion,
 formatAnswerSummary,
 isReviewStep,
 jumpToStep,
 nextStep,
 prevStep,
 questionDisplayText,
 selectOption,
 setOtherText,
 toAskRecord,
 type AskQuestion,
 type AskRecord,
 type AskResult,
 type QuestionCardState,
} from './ask-user';

export const AUTO_ADVANCE_MS=180;

let nextCardId=1;

export type QuestionCardOptions={
 questions:readonly AskQuestion[];
 onResolve:(result:AskResult)=>void;
 onLayout?:()=>void;
 viewRoot?:HTMLElement|null;
 onRestoreFocus?:()=>void;
 autoAdvanceMs?:number;
};

const STATUS_LABEL:Record<AskRecord['status'],string>={
 answered:'Answered',
 skipped:'Skipped',
 unanswered:'Not answered',
};

function populateSummary(root:HTMLElement,record:AskRecord):void{
 root.classList.add('owla-question-card','is-summary');
 root.setAttribute('data-state',record.status);
 root.setAttribute('role','region');
 root.removeAttribute('tabindex');
 const headingId='owla-question-summary-'+(nextCardId++);
 root.setAttribute('aria-labelledby',headingId);
 const header=root.createDiv('owla-question-summary-header');
 header.createSpan({cls:'owla-question-summary-title',text:record.status==='answered'?'Answers':'Questions',attr:{id:headingId}});
 header.createSpan({cls:'owla-state-pill',text:STATUS_LABEL[record.status]});
 const list=root.createDiv('owla-question-summary-list');
 for(const item of record.questions){
  const row=list.createDiv('owla-question-summary-item');
  const qLine=row.createDiv('owla-question-summary-q');
  if(item.header)qLine.createSpan({cls:'owla-question-chip',text:questionDisplayText(item.header)});
  qLine.createSpan({text:questionDisplayText(item.question)});
  if(record.status==='answered'){
   const answer=formatAnswerSummary(item.selected.map(questionDisplayText),item.other);
   if(answer)row.createDiv({cls:'owla-question-summary-a',text:answer});
  }
 }
}

/** Renders a compact read-only summary of answered, skipped or unanswered questions. */
export function renderQuestionSummary(parent:HTMLElement,record:AskRecord):HTMLElement{
 const root=parent.createDiv('owla-question-card is-summary');
 populateSummary(root,record);
 return root;
}

/** Interactive multi-step question card that lives inside the active assistant message. */
export class QuestionCard{
 readonly root:HTMLElement;
 private readonly body:HTMLElement;
 private readonly live:HTMLElement;
 private readonly headingId:string;
 private readonly autoAdvanceMs:number;
 private readonly viewRoot:HTMLElement|null;
 private state:QuestionCardState;
 private activeOptionIndex=0;
 private optionButtons:HTMLButtonElement[]=[];
 private otherInput:HTMLInputElement|null=null;
 private otherRow:HTMLElement|null=null;
 private nextButton:HTMLButtonElement|null=null;
 private confirmButton:HTMLButtonElement|null=null;
 private advanceTimer:ReturnType<typeof nodeTimeout>|null=null;
 private stepCleanup:(()=>void)|null=null;
 private disposed=false;
 private resolved=false;
 private readonly onKeyDownBound:(event:KeyboardEvent)=>void;

 constructor(parent:HTMLElement,private readonly options:QuestionCardOptions){
  const id='owla-qcard-'+(nextCardId++);
  this.headingId=id+'-heading';
  this.autoAdvanceMs=options.autoAdvanceMs??AUTO_ADVANCE_MS;
  this.viewRoot=options.viewRoot??null;
  this.state=createQuestionCardState(options.questions);
  this.root=parent.createDiv({cls:'owla-question-card owla-enter',attr:{role:'region','aria-labelledby':this.headingId,tabindex:'-1'}});
  this.body=this.root.createDiv('owla-question-body');
  this.live=this.root.createDiv({cls:'owla-visually-hidden',attr:{'aria-live':'polite','aria-atomic':'true'}});
  this.onKeyDownBound=event=>this.handleKeyDown(event);
  this.root.addEventListener('keydown',this.onKeyDownBound);
  this.render(false);
  this.announce();
  if(this.canTakeFocus())this.focusInitial();
 }

 private isReducedMotion():boolean{
  const doc=this.root.ownerDocument;
  if(doc?.body?.classList?.contains('owla-reduce-motion'))return true;
  return doc?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
 }

 private canTakeFocus():boolean{
  const doc=this.root.ownerDocument;
  const active=doc?.activeElement;
  if(!active||active===doc.body||active===doc.documentElement)return true;
  if(this.root.contains(active))return true;
  return !!this.viewRoot&&this.viewRoot.contains(active);
 }

 private hasFocusInside():boolean{
  const active=this.root.ownerDocument?.activeElement;
  return !!active&&this.root.contains(active);
 }

 private focusInitial():void{
  if(this.optionButtons.length){
   const target=this.optionButtons[this.activeOptionIndex]??this.optionButtons[0];
   target.focus();
  }else if(this.confirmButton){
   this.confirmButton.focus();
  }else{
   this.root.focus();
  }
 }

 private clearAdvanceTimer():void{
  if(this.advanceTimer!==null){
   clearNodeTimeout(this.advanceTimer);
   this.advanceTimer=null;
  }
 }

 private runStepCleanup():void{
  if(this.stepCleanup){
   this.stepCleanup();
   this.stepCleanup=null;
  }
 }

 private announce():void{
  const total=this.state.questions.length;
  if(isReviewStep(this.state)){
   this.live.textContent='Review answers. '+total+' '+(total===1?'question':'questions')+' ready to confirm.';
   return;
  }
  const q=currentQuestion(this.state);
  if(q)this.live.textContent='Question '+(this.state.step+1)+' of '+total+': '+questionDisplayText(q.question);
 }

 private updateRovingTabindex():void{
  this.optionButtons.forEach((button,index)=>{
   button.setAttribute('tabindex',index===this.activeOptionIndex?'0':'-1');
  });
 }

 private syncSelectionUi():void{
  const q=currentQuestion(this.state);
  if(!q)return;
  const draft=this.state.drafts[this.state.step];
  this.optionButtons.forEach((button,index)=>{
   const checked=draft.selected.includes(q.options[index].label);
   button.setAttribute('aria-checked',String(checked));
   button.classList.toggle('is-selected',checked);
  });
  if(this.otherInput&&this.otherInput.value!==draft.other){
   this.otherInput.value=draft.other;
  }
  this.otherRow?.classList.toggle('is-selected',!!draft.other.trim());
  if(this.nextButton)this.nextButton.disabled=!canAdvance(this.state);
 }

 private render(restoreStepFocus:boolean):void{
  this.runStepCleanup();
  while(this.body.firstChild)this.body.removeChild(this.body.firstChild);
  this.optionButtons=[];
  this.otherInput=null;
  this.otherRow=null;
  this.nextButton=null;
  this.confirmButton=null;
  if(isReviewStep(this.state))this.renderReview();
  else this.renderQuestion();
  this.options.onLayout?.();
  if(restoreStepFocus)this.focusInitial();
 }

 private renderQuestion():void{
  const q=currentQuestion(this.state);
  if(!q)return;
  const total=this.state.questions.length;
  const draft=this.state.drafts[this.state.step];
  const selectedIndex=q.options.findIndex(opt=>draft.selected.includes(opt.label));
  this.activeOptionIndex=selectedIndex>=0?selectedIndex:0;

  const header=this.body.createDiv('owla-question-header');
  const meta=header.createDiv('owla-question-meta');
  if(q.header)meta.createSpan({cls:'owla-question-chip',text:questionDisplayText(q.header)});
  meta.createSpan({cls:'owla-question-progress',text:(this.state.step+1)+' of '+total});
  const skipBtn=header.createEl('button',{cls:'owla-question-skip',text:'Skip',attr:{type:'button','aria-label':'Skip questions'}});
  const onSkip=()=>this.skip();
  skipBtn.addEventListener('click',onSkip);

  this.body.createDiv({cls:'owla-question-text',text:questionDisplayText(q.question),attr:{id:this.headingId}});

  const group=this.body.createDiv({cls:'owla-question-options',attr:{role:q.multiSelect?'group':'radiogroup','aria-labelledby':this.headingId}});
  const cleanups:(()=>void)[]=[()=>skipBtn.removeEventListener('click',onSkip)];

  q.options.forEach((opt,index)=>{
   const checked=draft.selected.includes(opt.label);
   const btn=group.createEl('button',{
    cls:'owla-question-option'+(checked?' is-selected':''),
    attr:{
     type:'button',
     role:q.multiSelect?'checkbox':'radio',
     'aria-checked':String(checked),
     tabindex:index===this.activeOptionIndex?'0':'-1',
    },
   });
   btn.createSpan({cls:'owla-question-indicator'+(q.multiSelect?' is-multi':''),attr:{'aria-hidden':'true'}});
   const copy=btn.createSpan('owla-question-option-copy');
   copy.createSpan({cls:'owla-question-option-label',text:questionDisplayText(opt.label)});
   if(opt.description)copy.createSpan({cls:'owla-question-option-desc',text:questionDisplayText(opt.description)});
   btn.createSpan({cls:'owla-question-key',text:String(index+1),attr:{'aria-hidden':'true'}});
   const onClick=()=>this.chooseOption(index,true);
   btn.addEventListener('click',onClick);
   cleanups.push(()=>btn.removeEventListener('click',onClick));
   this.optionButtons.push(btn);
  });

  // The user's own answer is always the last row, on single- and multi-select questions alike.
  const otherRow=this.otherRow=group.createDiv('owla-question-other-row'+(draft.other.trim()?' is-selected':''));
  otherRow.createSpan({cls:'owla-question-indicator'+(q.multiSelect?' is-multi':''),attr:{'aria-hidden':'true'}});
  const otherInput=otherRow.createEl('input',{
   cls:'owla-question-other-input',
   attr:{
    type:'text',
    placeholder:'Something else…',
    'aria-label':'Something else',
    maxlength:String(MAX_ASK_OTHER),
   },
  });
  otherInput.value=draft.other;
  this.otherInput=otherInput;
  const onOtherInput=()=>{
   if(this.disposed)return;
   this.clearAdvanceTimer();
   if(otherInput.value.length>MAX_ASK_OTHER)otherInput.value=otherInput.value.slice(0,MAX_ASK_OTHER);
   this.state=setOtherText(this.state,otherInput.value);
   this.syncSelectionUi();
  };
  otherInput.addEventListener('input',onOtherInput);
  cleanups.push(()=>otherInput.removeEventListener('input',onOtherInput));

  const footer=this.body.createDiv('owla-question-footer');
  const backBtn=footer.createEl('button',{cls:'owla-question-back',text:'Back',attr:{type:'button'}});
  backBtn.disabled=this.state.step===0;
  const onBack=()=>this.goBack();
  backBtn.addEventListener('click',onBack);
  cleanups.push(()=>backBtn.removeEventListener('click',onBack));

  const nextBtn=footer.createEl('button',{cls:'mod-cta owla-question-next',text:'Next',attr:{type:'button'}});
  nextBtn.disabled=!canAdvance(this.state);
  const onNext=()=>this.advance();
  nextBtn.addEventListener('click',onNext);
  cleanups.push(()=>nextBtn.removeEventListener('click',onNext));
  this.nextButton=nextBtn;

  this.stepCleanup=()=>{for(const fn of cleanups)fn();};
 }

 private renderReview():void{
  const header=this.body.createDiv('owla-question-header');
  const meta=header.createDiv('owla-question-meta');
  meta.createSpan({cls:'owla-question-progress',text:'Review'});
  const skipBtn=header.createEl('button',{cls:'owla-question-skip',text:'Skip',attr:{type:'button','aria-label':'Skip questions'}});
  const onSkip=()=>this.skip();
  skipBtn.addEventListener('click',onSkip);

  this.body.createDiv({cls:'owla-question-text',text:'Review answers',attr:{id:this.headingId}});

  const list=this.body.createDiv('owla-question-review-list');
  const cleanups:(()=>void)[]=[()=>skipBtn.removeEventListener('click',onSkip)];

  this.state.questions.forEach((q,index)=>{
   const draft=this.state.drafts[index];
   const btn=list.createEl('button',{cls:'owla-question-review-item',attr:{type:'button'}});
   const qLine=btn.createDiv('owla-question-review-q');
   if(q.header)qLine.createSpan({cls:'owla-question-chip',text:questionDisplayText(q.header)});
   qLine.createSpan({text:questionDisplayText(q.question)});
   btn.createDiv({cls:'owla-question-review-a',text:formatAnswerSummary(draft.selected.map(questionDisplayText),draft.other)||'No answer'});
   const onJump=()=>this.jump(index);
   btn.addEventListener('click',onJump);
   cleanups.push(()=>btn.removeEventListener('click',onJump));
  });

  const footer=this.body.createDiv('owla-question-footer');
  const cancelBtn=footer.createEl('button',{cls:'owla-question-cancel',text:'Cancel',attr:{type:'button'}});
  const onCancel=()=>this.skip();
  cancelBtn.addEventListener('click',onCancel);
  cleanups.push(()=>cancelBtn.removeEventListener('click',onCancel));

  const confirmBtn=footer.createEl('button',{cls:'mod-cta owla-question-confirm',text:'Confirm and send',attr:{type:'button'}});
  confirmBtn.disabled=!canAdvance(this.state);
  const onConfirm=()=>this.confirm();
  confirmBtn.addEventListener('click',onConfirm);
  cleanups.push(()=>confirmBtn.removeEventListener('click',onConfirm));
  this.confirmButton=confirmBtn;

  this.stepCleanup=()=>{for(const fn of cleanups)fn();};
 }

 private chooseOption(index:number,allowAutoAdvance:boolean):void{
  if(this.disposed||isReviewStep(this.state))return;
  const q=currentQuestion(this.state);
  if(!q||index<0||index>=q.options.length)return;
  this.clearAdvanceTimer();
  this.activeOptionIndex=index;
  this.state=selectOption(this.state,index);
  this.updateRovingTabindex();
  this.syncSelectionUi();
  if(allowAutoAdvance&&!q.multiSelect){
   if(this.isReducedMotion()){
    this.advance();
   }else{
    this.advanceTimer=nodeTimeout(()=>{
     this.advanceTimer=null;
     this.advance();
    },this.autoAdvanceMs);
   }
  }
 }

 private advance():void{
  if(this.disposed||isReviewStep(this.state)||!canAdvance(this.state))return;
  this.clearAdvanceTimer();
  const focusInside=this.hasFocusInside()||this.canTakeFocus();
  const next=nextStep(this.state);
  if(next===this.state)return;
  this.state=next;
  this.render(focusInside);
  this.announce();
 }

 private goBack():void{
  if(this.disposed||this.state.step<=0)return;
  this.clearAdvanceTimer();
  const focusInside=this.hasFocusInside();
  this.state=prevStep(this.state);
  this.render(focusInside);
  this.announce();
 }

 private jump(index:number):void{
  if(this.disposed)return;
  this.clearAdvanceTimer();
  const focusInside=this.hasFocusInside();
  this.state=jumpToStep(this.state,index);
  this.render(focusInside);
  this.announce();
 }

 private confirm():void{
  if(this.disposed||this.resolved||!canAdvance(this.state))return;
  this.finish({answers:buildAnswers(this.state)},true);
 }

 private skip():void{
  if(this.disposed||this.resolved)return;
  this.finish({skipped:true},true);
 }

 /** Cancels the card externally (Stop, new chat, view close, plugin unload). */
 cancel(restoreFocus=false):void{
  if(this.resolved)return;
  this.finish({cancelled:true},restoreFocus);
 }

 private finish(result:AskResult,restoreFocus:boolean):void{
  if(this.resolved)return;
  this.resolved=true;
  const shouldRestore=restoreFocus&&this.canTakeFocus();
  this.dispose();
  const rec=toAskRecord(this.state.questions,result);
  while(this.root.firstChild)this.root.removeChild(this.root.firstChild);
  populateSummary(this.root,rec);
  this.options.onLayout?.();
  if(shouldRestore)this.options.onRestoreFocus?.();
  this.options.onResolve(result);
 }

 private handleKeyDown(event:KeyboardEvent):void{
  if(this.disposed||event.isComposing)return;
  if(event.key==='Escape'){
   event.preventDefault();
   event.stopPropagation();
   this.skip();
   return;
  }
  const target=event.target as Node|null;
  if(this.otherInput&&target===this.otherInput){
   // Leave number and arrow keys alone while typing free text; only Enter advances.
   if(event.key==='Enter'){
    event.preventDefault();
    event.stopPropagation();
    if(canAdvance(this.state))this.advance();
   }else if(event.key==='ArrowUp'){
    // Up has no meaning in a one-line field; it leads back to the options, as Down led here.
    event.preventDefault();
    event.stopPropagation();
    this.focusOption(this.optionButtons.length-1);
   }
   return;
  }
  const isOptionButton=!!target&&this.optionButtons.some(btn=>btn===target);
  const isOtherButton=!!target&&!isOptionButton&&(target as Element).tagName==='BUTTON';
  // Let focused action buttons (Back, Next, Skip, Cancel, Confirm, Review jump) handle Enter/Space natively.
  if(isOtherButton&&(event.key==='Enter'||event.key===' '))return;
  if(isReviewStep(this.state)){
   if(event.key==='Enter'&&target===this.root){
    event.preventDefault();
    event.stopPropagation();
    this.confirm();
   }
   return;
  }
  const q=currentQuestion(this.state);
  if(!q)return;
  if(!event.ctrlKey&&!event.metaKey&&!event.altKey&&/^[1-4]$/.test(event.key)){
   const index=Number(event.key)-1;
   if(index>=0&&index<q.options.length){
    event.preventDefault();
    event.stopPropagation();
    this.focusOption(index);
    this.chooseOption(index,true);
   }
   return;
  }
  if(event.key==='ArrowDown'||event.key==='ArrowRight'){
   event.preventDefault();
   event.stopPropagation();
   this.clearAdvanceTimer();
   if(this.activeOptionIndex+1<q.options.length)this.focusOption(this.activeOptionIndex+1);
   else this.otherInput?.focus();
   return;
  }
  if(event.key==='ArrowUp'||event.key==='ArrowLeft'){
   event.preventDefault();
   event.stopPropagation();
   this.clearAdvanceTimer();
   if(this.activeOptionIndex>0)this.focusOption(this.activeOptionIndex-1);
   else this.otherInput?.focus();
   return;
  }
  if(event.key===' '&&isOptionButton){
   const index=this.optionButtons.indexOf(target as HTMLButtonElement);
   if(index>=0){
    event.preventDefault();
    event.stopPropagation();
    this.chooseOption(index,false);
   }
   return;
  }
  if(event.key==='Enter'){
   event.preventDefault();
   event.stopPropagation();
   // Enter takes the highlighted option: without this it would send an earlier choice, or do nothing.
   const index=isOptionButton?this.optionButtons.indexOf(target as HTMLButtonElement):-1;
   if(index>=0&&(q.multiSelect?!canAdvance(this.state):!this.state.drafts[this.state.step].selected.includes(q.options[index].label)))this.chooseOption(index,false);
   if(canAdvance(this.state))this.advance();
  }
 }

 private focusOption(index:number):void{
  this.activeOptionIndex=index;
  this.updateRovingTabindex();
  this.optionButtons[index]?.focus();
 }

 dispose():void{
  if(this.disposed)return;
  this.disposed=true;
  this.clearAdvanceTimer();
  this.runStepCleanup();
  this.root.removeEventListener('keydown',this.onKeyDownBound);
 }
}

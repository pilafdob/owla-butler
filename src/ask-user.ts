import {list,record} from './validation';

export const MAX_ASK_QUESTIONS=6;
export const MIN_ASK_OPTIONS=2;
export const MAX_ASK_OPTIONS=4;
export const MAX_ASK_HEADER=24;
export const MAX_ASK_LABEL=60;
export const MAX_ASK_DESCRIPTION=200;
export const MAX_ASK_QUESTION=500;
export const MAX_ASK_OTHER=1000;
export const MAX_ASK_REPLAY=2000;

export type AskOption={label:string;description?:string};
export type AskQuestion={id:string;question:string;header?:string;multiSelect:boolean;options:AskOption[]};
export type AskAnswer={id:string;question:string;selected:string[];other?:string};
export type AskResult={answers:AskAnswer[]}|{skipped:true}|{cancelled:true};
export type AskRecordStatus='answered'|'skipped'|'unanswered';
export type AskRecordQuestion={question:string;header?:string;selected:string[];other?:string};
export type AskRecord={status:AskRecordStatus;questions:AskRecordQuestion[]};

export type QuestionAnswerDraft={readonly selected:readonly string[];readonly other:string};
export type QuestionCardState={
 readonly questions:readonly AskQuestion[];
 readonly step:number;
 readonly drafts:readonly QuestionAnswerDraft[];
 readonly returnToReview:boolean;
};

/** Validates and normalizes the input to ask_user_questions. */
export function decodeQuestions(value:unknown):AskQuestion[]{
 const rawList=record(value).questions;
 if(!Array.isArray(rawList)||rawList.length<1||rawList.length>MAX_ASK_QUESTIONS){
  throw Error('Provide 1-6 questions each with 2-4 options.');
 }
 const rawIds:string[]=[];
 const parsed:Omit<AskQuestion,'id'>[]=[];
 for(let i=0;i<rawList.length;i++){
  const item=record(rawList[i]);
  const question=typeof item.question==='string'?item.question.trim().slice(0,MAX_ASK_QUESTION):'';
  if(!question)throw Error('Question '+(i+1)+' must include question text.');
  const header=typeof item.header==='string'?item.header.trim().slice(0,MAX_ASK_HEADER):'';
  const multiSelect=item.multiSelect===true;
  if(!Array.isArray(item.options))throw Error('Question '+(i+1)+' needs 2-4 options with non-empty labels.');
  const options:AskOption[]=[];
  const seenLabels=new Set<string>();
  for(const rawOption of item.options){
   const opt=record(rawOption);
   const label=typeof opt.label==='string'?opt.label.trim().slice(0,MAX_ASK_LABEL):'';
   if(!label)continue;
   // Check duplicates after trimming and capping so truncated labels cannot collide.
   // Case counts: /upkeep asks which spelling to keep, such as #todo or #Todo.
   if(seenLabels.has(label))throw Error('Question '+(i+1)+' has duplicate option label "'+label+'".');
   seenLabels.add(label);
   const description=typeof opt.description==='string'?opt.description.trim().slice(0,MAX_ASK_DESCRIPTION):'';
   options.push(description?{label,description}:{label});
  }
  if(options.length<MIN_ASK_OPTIONS||options.length>MAX_ASK_OPTIONS){
   throw Error('Question '+(i+1)+' needs 2-4 options with non-empty labels.');
  }
  rawIds.push(typeof item.id==='string'?item.id.trim():'');
  parsed.push({question,...(header?{header}:{}),multiSelect,options});
 }
 // Reserve unique caller-supplied IDs first so generated q1, q2... never collide with later IDs.
 const usedIds=new Set<string>();
 const assigned=new Array<string>(parsed.length);
 for(let i=0;i<rawIds.length;i++){
  const candidate=rawIds[i];
  if(candidate&&!usedIds.has(candidate)){
   usedIds.add(candidate);
   assigned[i]=candidate;
  }
 }
 let nextId=1;
 for(let i=0;i<assigned.length;i++){
  if(assigned[i])continue;
  while(usedIds.has('q'+nextId))nextId++;
  const generated='q'+nextId;
  usedIds.add(generated);
  assigned[i]=generated;
 }
 return parsed.map((q,i)=>({id:assigned[i],...q}));
}

/** Defensively decodes a persisted AskRecord, whitelisting fields and enforcing caps. */
export function decodeAskRecord(value:unknown):AskRecord|null{
 const source=record(value);
 const status=source.status;
 if(status!=='answered'&&status!=='skipped'&&status!=='unanswered')return null;
 const questions:AskRecordQuestion[]=[];
 for(const raw of list(source.questions).slice(0,MAX_ASK_QUESTIONS)){
  const item=record(raw);
  const question=typeof item.question==='string'?item.question.trim().slice(0,MAX_ASK_QUESTION):'';
  if(!question)continue;
  const header=typeof item.header==='string'?item.header.trim().slice(0,MAX_ASK_HEADER):'';
  const selected=list(item.selected).flatMap(entry=>{
   if(typeof entry!=='string')return [];
   const label=entry.trim().slice(0,MAX_ASK_LABEL);
   return label?[label]:[];
  }).slice(0,MAX_ASK_OPTIONS);
  const other=typeof item.other==='string'?item.other.trim().slice(0,MAX_ASK_OTHER):'';
  const entry:AskRecordQuestion={question,selected};
  if(header)entry.header=header;
  if(other)entry.other=other;
  questions.push(entry);
 }
 return questions.length?{status,questions}:null;
}

/** Converts a settled tool result into a compact record for chat persistence. */
export function toAskRecord(questions:readonly AskQuestion[],result:AskResult):AskRecord{
 if('answers' in result){
  const byId=new Map(result.answers.map(answer=>[answer.id,answer]));
  return {
   status:'answered',
   questions:questions.map((q,index)=>{
    const answer=byId.get(q.id)??result.answers[index];
    const selected=(answer?.selected??[]).map(s=>s.trim().slice(0,MAX_ASK_LABEL)).filter(Boolean).slice(0,MAX_ASK_OPTIONS);
    const other=(answer?.other??'').trim().slice(0,MAX_ASK_OTHER);
    const entry:AskRecordQuestion={question:q.question,selected};
    if(q.header)entry.header=q.header;
    if(other)entry.other=other;
    return entry;
   }),
  };
 }
 return {
  status:'skipped' in result?'skipped':'unanswered',
  questions:questions.map(q=>{
   const entry:AskRecordQuestion={question:q.question,selected:[]};
   if(q.header)entry.header=q.header;
   return entry;
  }),
 };
}

/** Formats a single question's selected options and free-text answer for display or replay. */
export function formatAnswerSummary(selected:readonly string[],other?:string):string{
 const parts:string[]=[];
 if(selected.length)parts.push(selected.join(', '));
 const trimmed=other?.trim()??'';
 if(trimmed)parts.push('Other: '+trimmed);
 return parts.join(' · ');
}

/** Questions are shown as plain text: a model's wikilink brackets and code ticks would only be noise. */
export function questionDisplayText(text:string):string{
 return text.replace(/!?\[\[([^[\]\n]+)\]\]/g,(_,link:string)=>/\|([^|]*\S[^|]*)$/.exec(link)?.[1].trim()??link)
  .replace(/`([^`\n]+)`/g,'$1');
}

/** Formats saved question records as a compact bounded block for model replay. */
export function formatAskReplay(records:readonly AskRecord[],maxChars=MAX_ASK_REPLAY):string{
 if(!records.length||maxChars<=0)return '';
 const lines:string[]=['USER ANSWERS:'];
 for(const rec of records){
  for(const q of rec.questions){
   const label=q.header?q.header+': '+q.question:q.question;
   const value=rec.status==='skipped'?'Skipped':rec.status==='unanswered'?'Not answered':formatAnswerSummary(q.selected,q.other)||'No answer';
   lines.push('- '+label+' -> '+value);
  }
 }
 const text=lines.join('\n');
 return text.length<=maxChars?text:text.slice(0,Math.max(0,maxChars-1))+'…';
}

export function createQuestionCardState(questions:readonly AskQuestion[]):QuestionCardState{
 if(!questions.length)throw Error('Provide at least one question.');
 return {
  questions,
  step:0,
  drafts:questions.map(()=>({selected:[],other:''})),
  returnToReview:false,
 };
}

export function isReviewStep(state:QuestionCardState):boolean{
 return state.step===state.questions.length;
}

export function currentQuestion(state:QuestionCardState):AskQuestion|null{
 return isReviewStep(state)?null:(state.questions[state.step]??null);
}

export function isDraftAnswered(draft:QuestionAnswerDraft):boolean{
 return draft.selected.length>0||draft.other.trim().length>0;
}

export function canAdvance(state:QuestionCardState):boolean{
 if(isReviewStep(state))return state.drafts.every(isDraftAnswered);
 const draft=state.drafts[state.step];
 return draft?isDraftAnswered(draft):false;
}

export function selectOption(state:QuestionCardState,index:number):QuestionCardState{
 const q=currentQuestion(state);
 if(!q||index<0||index>=q.options.length)return state;
 const label=q.options[index].label;
 const draft=state.drafts[state.step];
 let nextDraft:QuestionAnswerDraft;
 if(q.multiSelect){
  const set=new Set(draft.selected);
  if(set.has(label))set.delete(label);else set.add(label);
  nextDraft={selected:q.options.filter(opt=>set.has(opt.label)).map(opt=>opt.label),other:draft.other};
 }else{
  nextDraft={selected:[label],other:''};
 }
 const drafts=state.drafts.map((item,i)=>i===state.step?nextDraft:item);
 return {...state,drafts};
}

export function setOtherText(state:QuestionCardState,text:string):QuestionCardState{
 const q=currentQuestion(state);
 if(!q)return state;
 const nextOther=text.slice(0,MAX_ASK_OTHER);
 const draft=state.drafts[state.step];
 const nextDraft:QuestionAnswerDraft=q.multiSelect
  ?{selected:draft.selected,other:nextOther}
  :{selected:nextOther.length>0?[]:draft.selected,other:nextOther};
 const drafts=state.drafts.map((item,i)=>i===state.step?nextDraft:item);
 return {...state,drafts};
}

export function nextStep(state:QuestionCardState):QuestionCardState{
 if(isReviewStep(state)||!canAdvance(state))return state;
 if(state.returnToReview)return {...state,step:state.questions.length,returnToReview:false};
 return {...state,step:state.step+1};
}

export function prevStep(state:QuestionCardState):QuestionCardState{
 if(state.step<=0)return state;
 return {...state,step:state.step-1,returnToReview:false};
}

export function jumpToStep(state:QuestionCardState,index:number):QuestionCardState{
 const clamped=Math.max(0,Math.min(state.questions.length,Math.trunc(index)));
 if(clamped===state.questions.length)return {...state,step:clamped,returnToReview:false};
 return {...state,step:clamped,returnToReview:isReviewStep(state)};
}

export function buildAnswers(state:QuestionCardState):AskAnswer[]{
 return state.questions.map((q,index)=>{
  const draft=state.drafts[index];
  const other=draft.other.trim();
  const answer:AskAnswer={id:q.id,question:q.question,selected:[...draft.selected]};
  if(other)answer.other=other;
  return answer;
 });
}

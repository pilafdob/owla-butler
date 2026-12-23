import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 MAX_ASK_DESCRIPTION,
 MAX_ASK_HEADER,
 MAX_ASK_LABEL,
 MAX_ASK_OTHER,
 MAX_ASK_QUESTION,
 buildAnswers,
 canAdvance,
 createQuestionCardState,
 currentQuestion,
 decodeAskRecord,
 decodeQuestions,
 formatAnswerSummary,
 formatAskReplay,
 isReviewStep,
 jumpToStep,
 nextStep,
 prevStep,
 questionDisplayText,
 selectOption,
 setOtherText,
 toAskRecord,
} from '../src/ask-user';

const q=(overrides:Record<string,unknown>={})=>({
 question:'Which format do you prefer?',
 header:'Format',
 options:[{label:'Markdown',description:'Plain text note'},{label:'Canvas'}],
 ...overrides,
});

test('decodeQuestions trims, caps fields, drops empty options and preserves valid ids',()=>{
 const longHeader='  '+'H'.repeat(40)+'  ';
 const longLabel='  '+'L'.repeat(80)+'  ';
 const longDesc='  '+'D'.repeat(250)+'  ';
 const longQuestion='  '+'Q'.repeat(600)+'  ';
 const result=decodeQuestions({
  questions:[{
   id:'  fmt  ',
   question:longQuestion,
   header:longHeader,
   multiSelect:true,
   options:[
    {label:'   ',description:'dropped'},
    {label:123,description:'dropped'},
    {label:longLabel,description:longDesc},
    {label:'  Second  ',description:'   '},
   ],
  }],
 });
 assert.equal(result.length,1);
 assert.equal(result[0].id,'fmt');
 assert.equal(result[0].question.length,MAX_ASK_QUESTION);
 assert.equal(result[0].header?.length,MAX_ASK_HEADER);
 assert.equal(result[0].multiSelect,true);
 assert.equal(result[0].options.length,2);
 assert.equal(result[0].options[0].label.length,MAX_ASK_LABEL);
 assert.equal(result[0].options[0].description?.length,MAX_ASK_DESCRIPTION);
 assert.deepEqual(result[0].options[1],{label:'Second'});
});

test('decodeQuestions assigns collision-free q1, q2... ids when missing, blank or duplicated',()=>{
 const result=decodeQuestions({
  questions:[
   q(),
   q({id:'q1'}),
   q({id:'   '}),
   q({id:'custom'}),
   q({id:'custom'}),
  ],
 });
 assert.deepEqual(result.map(item=>item.id),['q2','q1','q3','custom','q4']);
});

test('decodeQuestions accepts labels that differ only by case, as tag upkeep asks which spelling to keep',()=>{
 const [question]=decodeQuestions({questions:[q({options:[{label:'#todo'},{label:'#Todo'}]})]});
 assert.deepEqual(question.options.map(item=>item.label),['#todo','#Todo']);
});

test('decodeQuestions enforces question count, option count, non-empty text and unique labels after trim/cap',()=>{
 assert.throws(()=>decodeQuestions(null),/1-6 questions each with 2-4 options/);
 assert.throws(()=>decodeQuestions({questions:[]}),/1-6 questions each with 2-4 options/);
 assert.throws(()=>decodeQuestions({questions:Array.from({length:7},()=>q())}),/1-6 questions each with 2-4 options/);
 assert.throws(()=>decodeQuestions({questions:[q({question:'   '})]}),/question text/i);
 assert.throws(()=>decodeQuestions({questions:[q({options:[{label:'Only'},{label:'  '}]})]}),/2-4 options/);
 assert.throws(()=>decodeQuestions({questions:[q({options:[{label:'A'},{label:'B'},{label:'C'},{label:'D'},{label:'E'}]})]}),/2-4 options/);
 assert.throws(()=>decodeQuestions({questions:[q({options:[{label:' Yes '},{label:'Yes'}]})]}),/duplicate option label/i);
 const prefix='A'.repeat(MAX_ASK_LABEL);
 assert.throws(()=>decodeQuestions({questions:[q({options:[{label:prefix+'1'},{label:prefix+'2'}]})]}),/duplicate option label/i);
 const six=decodeQuestions({questions:Array.from({length:6},(_,i)=>q({question:'Question '+(i+1)}))});
 assert.equal(six.length,6);
});

test('decodeAskRecord whitelists fields and enforces caps',()=>{
 assert.equal(decodeAskRecord({status:'bogus',questions:[{question:'Hi',selected:[]}]}),null);
 assert.equal(decodeAskRecord({status:'answered',questions:[]}),null);
 assert.equal(decodeAskRecord({status:'answered',questions:[{question:'   ',selected:['A']}]}),null);
 const decoded=decodeAskRecord({
  status:'answered',
  extra:'drop',
  questions:[{
   question:'  '+'Q'.repeat(600),
   header:'  '+'H'.repeat(40),
   selected:['  A  ','  ','B','C','D','E'],
   other:'  '+'O'.repeat(1200),
   secret:'drop',
  }],
 });
 assert.ok(decoded);
 assert.equal(decoded.status,'answered');
 assert.equal('extra' in decoded,false);
 assert.equal(decoded.questions.length,1);
 const item=decoded.questions[0];
 assert.equal('secret' in item,false);
 assert.equal(item.question.length,MAX_ASK_QUESTION);
 assert.equal(item.header?.length,MAX_ASK_HEADER);
 assert.deepEqual(item.selected,['A','B','C','D']);
 assert.equal(item.other?.length,MAX_ASK_OTHER);
});

test('toAskRecord and formatAskReplay handle answered, skipped and unanswered records with cap',()=>{
 const questions=decodeQuestions({questions:[q({id:'f',header:'Format',question:'Output format?'}),q({id:'t',question:'Include tags?'})]});
 const answered=toAskRecord(questions,{answers:[{id:'f',question:'Output format?',selected:['Markdown']},{id:'t',question:'Include tags?',selected:['Canvas'],other:'Only top-level'}]});
 assert.equal(answered.status,'answered');
 const replay=formatAskReplay([answered]);
 assert.match(replay,/^USER ANSWERS:/);
 assert.match(replay,/Format: Output format\? -> Markdown/);
 assert.match(replay,/Include tags\? -> Canvas · Other: Only top-level/);
 assert.equal(formatAnswerSummary(['A'],'Custom'),'A · Other: Custom');
 assert.equal(formatAnswerSummary([],'Custom'),'Other: Custom');
 assert.equal(toAskRecord(questions,{skipped:true}).status,'skipped');
 assert.match(formatAskReplay([toAskRecord(questions,{skipped:true})]),/Skipped/);
 assert.equal(toAskRecord(questions,{cancelled:true}).status,'unanswered');
 assert.match(formatAskReplay([toAskRecord(questions,{cancelled:true})]),/Not answered/);
 const capped=formatAskReplay([answered],30);
 assert.equal(capped.length,30);
 assert.ok(capped.endsWith('…'));
});

test('card state model handles single-select, multi-select, other cap, review step and jump-return',()=>{
 const questions=decodeQuestions({
  questions:[
   q({id:'single',question:'Pick one',multiSelect:false,options:[{label:'Alpha'},{label:'Beta'}]}),
   q({id:'multi',question:'Pick many',multiSelect:true,options:[{label:'One'},{label:'Two'},{label:'Three'}]}),
  ],
 });
 let state=createQuestionCardState(questions);
 assert.equal(state.step,0);
 assert.equal(canAdvance(state),false);
 assert.equal(nextStep(state),state);

 // Single-select: choosing option clears other; typing other clears option.
 state=setOtherText(state,'Custom value');
 assert.equal(canAdvance(state),true);
 state=selectOption(state,0);
 assert.deepEqual(state.drafts[0],{selected:['Alpha'],other:''});
 state=setOtherText(state,'   ');
 assert.deepEqual(state.drafts[0].selected,[]);
 assert.equal(canAdvance(state),false);
 state=setOtherText(state,'x'.repeat(1200));
 assert.equal(state.drafts[0].other.length,MAX_ASK_OTHER);
 assert.equal(canAdvance(state),true);

 // Advance to multi-select question.
 state=nextStep(state);
 assert.equal(state.step,1);
 assert.equal(currentQuestion(state)?.id,'multi');
 state=selectOption(state,2);
 state=selectOption(state,0);
 state=setOtherText(state,'Extra');
 assert.deepEqual(state.drafts[1],{selected:['One','Three'],other:'Extra'});
 state=selectOption(state,0);
 assert.deepEqual(state.drafts[1],{selected:['Three'],other:'Extra'});

 // Advance to review step.
 state=nextStep(state);
 assert.equal(isReviewStep(state),true);
 assert.equal(currentQuestion(state),null);

 // Jumping from review returns straight back to review on nextStep.
 state=jumpToStep(state,0);
 assert.equal(state.step,0);
 assert.equal(state.returnToReview,true);
 state=selectOption(state,1);
 assert.deepEqual(state.drafts[0],{selected:['Beta'],other:''});
 state=nextStep(state);
 assert.equal(isReviewStep(state),true);
 assert.equal(state.returnToReview,false);

 // Going Back clears returnToReview and keeps previous answers intact.
 state=jumpToStep(state,1);
 state=prevStep(state);
 assert.equal(state.step,0);
 assert.equal(state.returnToReview,false);
 assert.deepEqual(state.drafts[0],{selected:['Beta'],other:''});
 assert.deepEqual(state.drafts[1],{selected:['Three'],other:'Extra'});

 // Single-question cards still include the review step.
 const single=createQuestionCardState(decodeQuestions({questions:[q()]}));
 const answeredSingle=nextStep(selectOption(single,0));
 assert.equal(isReviewStep(answeredSingle),true);
 assert.deepEqual(buildAnswers(answeredSingle),[{id:'q1',question:'Which format do you prefer?',selected:['Markdown']}]);
});

test('question text is shown without wikilink brackets and code ticks',()=>{
 assert.equal(questionDisplayText('What about [[Archive/Quick thought.md]] and `serves`?'),'What about Archive/Quick thought.md and serves?');
 assert.equal(questionDisplayText('Link [[Biology/Mitosis|Mitosis]] or ![[oven.png]]'),'Link Mitosis or oven.png');
 assert.equal(questionDisplayText('Table alias [[A\\|B]], empty alias [[A|]], open [[bracket'),'Table alias B, empty alias A|, open [[bracket');
});

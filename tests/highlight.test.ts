import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calibrateTask,distilledTaskClass,heuristicTaskClass} from '../src/auto-route';
import {predictDistilledTask} from '../src/distilled-router';
import {highlightTask} from '../src/highlight';
import {guideRequested,readReference,taskReference} from '../src/knowledge';

const context={activeNote:true,attachments:[],recentMessages:0,previousImages:0,previousPdfs:0,selections:0,webSearch:false};
test('the first formatting page contains the complete in-place highlighting rule',()=>{
 const first=readReference('owla-formatting').slice(0,1400);
 for(const phrase of ['Highlighting existing text','existing text in place','==…==','never whole sentences','5–15%','names a colour','inside the cell','existing formatting intact'])assert.ok(first.includes(phrase),phrase);
 for(const request of ['highlight the most important words in the graph theory note','emphasise the layout terms','emphasize key words beside images','Wörter hervorheben','Strukturen sollen hervorgehoben werden','markiere die wichtigsten Wörter']){
  assert.equal(guideRequested(request),false);
  assert.equal(taskReference(request)?.name,'owla-formatting');
 }
});

test('both local classifiers and calibration distinguish note edits from questions',()=>{
 const tasks=(prompt:string)=>[heuristicTaskClass(prompt,context),distilledTaskClass(prompt,context).task,predictDistilledTask(prompt,context),calibrateTask({kind:'lookup',difficulty:1,tools:false,effort:'low'},prompt,context)];
 for(const prompt of ['highlight the most important words','markiere die wichtigsten Wörter','ändere das im Text','no, highlight with ==== in the text','Bitte wichtige Regeln hervorheben','Hebe die Regeln hervor','emphasize important terms','mark key structures']){
  for(const task of tasks(prompt)){
   assert.equal(task?.kind,'edit',prompt);
   assert.ok(task?.writes&&task.tools&&task.difficulty>=2&&task.effort==='medium',prompt);
  }
 }
 for(const prompt of ['what does highlight mean?','Wie markiere ich Text?']){
  for(const task of tasks(prompt)){
   assert.equal(task?.kind,'lookup');
   assert.equal(task?.writes,false);
  }
 }
 // New writing that mentions emphasis is not an in-place edit of the note.
 for(const prompt of ['Compare A and B and highlight the differences','Write an essay with emphasis on causes'])assert.notEqual(heuristicTaskClass(prompt,context,true)?.effort==='medium'&&heuristicTaskClass(prompt,context,true)?.kind,'edit',prompt);
 for(const prompt of ['highlight certain important things in the text itself','highlight most important words and structures'])assert.equal(heuristicTaskClass(prompt,context)?.kind,'edit',prompt);
 assert.equal(heuristicTaskClass('Fix a typo',context,true)?.effort,'low');
});

test('requests about existing marks and new writing keep their ordinary classification',()=>{
 for(const prompt of [
  'Find every note with a yellow highlight','Welche Begriffe sind im Text markiert?','Gib mir die markierten Stellen aus der Notiz',
  'Compare the attached papers and highlight the most important differences','What important terms did I highlight in the attached note?',
  'Summarise the note and highlight the key terms','Zeig mir die hervorgehobenen Begriffe im Text',
 ])assert.equal(highlightTask(prompt,context),null,prompt);
 for(const prompt of [
  'Can you highlight the key terms in this note?','Kannst du die wichtigsten Begriffe markieren?','I want you to highlight the important words',
  'Bitte markiere die Definitionen','Read the note and highlight the rules',
 ])assert.equal(highlightTask(prompt,context)?.kind,'edit',prompt);
});

test('asking for marked passages is no edit for either complete classifier',()=>{
 for(const prompt of ['Gib mir die markierten Stellen aus der Notiz','Zeig mir die hervorgehobenen Begriffe']){
  assert.notEqual(heuristicTaskClass(prompt,context,true)?.writes,true,prompt);
  assert.notEqual(distilledTaskClass(prompt,context).task.writes,true,prompt);
 }
});

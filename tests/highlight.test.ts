import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calibrateTask,distilledTaskClass,heuristicTaskClass} from '../src/auto-route';
import {predictDistilledTask} from '../src/distilled-router';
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

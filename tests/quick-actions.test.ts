import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checklist,quickEdit,quickMenu,quickPrompt,linkCandidates,addLinks,isGerman,changedNote,type QuickMenu} from '../src/quick-actions';
import {quickActions,type QuickAction} from '../src/smart-assist';

const yaml={parse:JSON.parse,stringify:JSON.stringify};
function source(before:string,selection='',cursor=0){
 const from=before.lastIndexOf(selection);
 return {path:'A.md',before,selection,from,end:from+selection.length,cursor};
}
function edit(action:QuickAction,before:string,value:string,selection='',cursor=0){
 return quickEdit(action,source(before,selection,cursor),value,yaml).after;
}
test('replacement uses the captured occurrence and preserves outer whitespace',()=>{
 for(const action of ['rewrite','formal','casual','translate','fix','bullets'] as const){
  const value=action==='bullets'?'- new':'new';
  assert.equal(edit(action,'same same\nnext',value,'same\n'),'same '+value+'\nnext');
 }
 assert.throws(()=>quickEdit('rewrite',{...source('same same','same'),from:2},'new',yaml),{message:changedNote});
 assert.equal(edit('fix','---\nx: y\n---\nTypo\n\n# Next','Fixed'),'---\nx: y\n---\nFixed\n\n# Next');
});
test('list to table requires a list and a table and replaces only the list',()=>{
 const list='1. X\n2. Y',table='| Item |\n| --- |\n| X |\n| Y |';
 assert.equal(edit('table','a\n'+list+'\nb',table,list),'a\n'+table+'\nb');
 assert.throws(()=>edit('table','text',table,'text'));
 assert.throws(()=>edit('table',list,'answer',list));
});
test('tasks and dates insert after nested sections and before siblings',()=>{
 const before='# A\n## B\nBody\n### Child\nMore\n\n## C';
 const tasks='- [ ] File\n- [ ] Send';
 assert.equal(edit('todos',before,'Tasks\n'+tasks,'',10),before.replace('More','More\n\n'+tasks));
 assert.equal(edit('dates',before,'Due Friday','',10),before.replace('More','More\n\n- [ ] Due Friday'));
 assert.throws(()=>edit('todos',before,'NONE'),/No to-dos found/);
});
test('heading keeps depth, replaces only the heading or starts after properties',()=>{
 assert.equal(edit('heading','# A\n### Old\nBody','New','',12),'# A\n### New\nBody');
 assert.equal(edit('heading','---\na: b\n---\nBody','New'),'---\na: b\n---\n## New\nBody');
});
test('TL;DR follows properties and title or starts the body',()=>{
 for(const prefix of ['','---\nx: y\n---\n','# Title\n','---\nx: y\n---\n\n# Title\n']){
  assert.equal(edit('tldr',prefix+'Body','Summary'),prefix+'**TL;DR:** Summary\nBody');
 }
 assert.equal(edit('tldr','# Title','Summary'),'# Title\n**TL;DR:** Summary\n');
});
test('description creates or updates properties without touching other keys or body',()=>{
 assert.equal(edit('description','Body','A: b'),'---\n{"description":"A: b"}\n---\nBody');
 assert.equal(edit('description','---\n{"tags":["a"],"description":"old"}\n---\nBody','new'),'---\n{"tags":["a"],"description":"new"}\n---\nBody');
});
test('linking only adds brackets around exact eligible phrases, at most five',()=>{
 const text='[[Alpha]] Alphabets `Alpha` [Alpha](file)\n~~~\nAlpha\n~~~\nAlpha Beta C D E F Missing Excluded';
 const names=linkCandidates(text,['Alpha','Beta','C','D','E','F','Other']);
 assert.deepEqual(names,['Alpha','Beta','C','D','E','F']);
 const after=addLinks(text,'Missing\nExcluded\nOther\nAlpha\nAlpha\nBeta\nC\nD\nE\nF',names);
 assert.equal(after,text.replace('Alpha Beta C D E F','[[Alpha]] [[Beta]] [[C]] [[D]] [[E]] F'));
 assert.equal(quickEdit('links',source('# A\nAlpha\n# B\nAlpha','',13),'Alpha',yaml,names).after,'# A\nAlpha\n# B\n[[Alpha]]');
});
test('German detector selects English, default is German',()=>{
 for(const text of ['Das ist ein Test.','Guten Morgen!','Wie geht es dir?','Schöne Grüße']){
  assert.ok(isGerman(text));
  assert.match(quickPrompt('translate',source(text,text),[]).instructions,/into English/);
 }
 for(const text of ['This is a test','The weather in München','Bonjour','Good morning']){
  assert.ok(!isGerman(text));
  assert.match(quickPrompt('translate',source(text,text),[]).instructions,/into German/);
 }
});
test('menu hides inapplicable entries, keeps section correction and nests Tone',()=>{
 const actions=(menu:QuickMenu):QuickAction[]=>menu.flatMap(item=>'items' in item?actions(item.items):[item.action]);
 const empty=quickMenu('',false);
 assert.ok(actions(empty).includes('fix'));
 assert.ok(!actions(empty).includes('tags'));
 assert.ok(!actions(empty).includes('explain'));
 assert.ok(!empty.some(item=>item.title==='Edit selection'));
 assert.ok(!actions(quickMenu('some text',true)).includes('table'));
 assert.ok(!actions(quickMenu('- item\nprose',true)).includes('table'));
 assert.ok(!actions(quickMenu('cell',true,false)).includes('rewrite'));
 const full=quickMenu('- a\n- b',true);
 assert.deepEqual(actions(full).sort(),Object.keys(quickActions).sort());
 const group=full.find(item=>item.title==='Edit selection');
 assert.ok(group&&'items' in group&&group.items.some(item=>item.title==='Tone'&&'items' in item&&actions(item.items).join()==='formal,casual'));
 for(const [,prompt] of Object.values(quickActions))assert.ok(prompt.length<=160);
});
test('explanation adapts to a term, formula, code or prose',()=>{
 const prompt=(text:string)=>quickPrompt('explain',source(text,text),[]).instructions;
 assert.match(prompt('entropy'),/definition/);
 for(const text of ['E = mc²','const count = 1;'])assert.match(prompt(text),/step by step/);
 assert.match(prompt('The question remains open.'),/plain language/);
});
test('spelling correction retains Markdown and rejects stripped structure',()=>{
 const text='## Heading\n- **Ths** [[Note]]';
 assert.equal(edit('fix',text,text.replace('Ths','This')),text.replace('Ths','This'));
 assert.throws(()=>edit('fix',text,'Heading\nThis Note'),/changed Markdown/);
});

test('to-do extraction reads the checklist shapes small models write',()=>{
 // Seen live from Siri AI: the task inside the brackets instead of after them.
 assert.equal(checklist('- [ Book the skip. ]\n- [Email the photos]\n- [ ] Call Anna\n1. Plain numbered\n- [[Note]] read it'),
  '- [ ] Book the skip.\n- [ ] Email the photos\n- [ ] Call Anna\n- [ ] Plain numbered\n- [ ] [[Note]] read it');
 assert.equal(checklist('- [x] done\n- [ ]\n- NONE\nNONE\nprose line'),'');
});
test('spelling fix keeps each line ending instead of adding hard line breaks',()=>{
 // Seen live from Siri AI: two trailing spaces added to every line of the section.
 assert.equal(edit('fix','# A\nTeh cat\nis here\n','# A  \nThe cat  \nis here',undefined,5),'# A\nThe cat\nis here\n');
 assert.equal(edit('fix','# A\nline one  \nline too\n','# A\nline one\nline two',undefined,5),'# A\nline one  \nline two\n');
});

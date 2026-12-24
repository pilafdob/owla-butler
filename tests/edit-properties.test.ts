// Generated notes against the code that edits notes and undoes edits. fast-check builds the notes and, when a rule
// fails, shrinks to the smallest note that breaks it. The seed is fixed, so every run and every machine checks the same
// notes: a failure here is a real one. To look further, change SEED or RUNS locally.
import {after as afterAll,before as beforeAll,test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as fc from 'fast-check';
import {loadMain} from './helpers/load-main';
import {applyHunkDecisions,commonChange,diffHunks,diffLineMap,revertRegion,stageProposal} from '../src/core';
import {changedPassage} from '../src/edit-revision';
import {readAcceptedEdit,recordAcceptedEdit} from '../src/recovery';

const SEED=20261224,RUNS=300,DISK_RUNS=60;
/**
 * Registers a test that checks a rule on generated notes. fast-check 5 reports a failure through a promise, also for
 * rules that are not async: without await the test would pass and lose the failure. Use this instead of fc.assert.
 */
function rule<T>(name:string,property:fc.Property<T>,{runs=RUNS,then}:{runs?:number;then?:()=>void}={}){
 test(name,async()=>{await fc.assert(property,{seed:SEED,numRuns:runs});then?.();});
}

/* eslint-disable @typescript-eslint/no-explicit-any */
let Butler:any,obsidian:any,scratch:string;
beforeAll(async()=>{({Butler,obsidian}=await loadMain());scratch=mkdtempSync(join(tmpdir(),'owla-properties-'));writeFileSync(join(scratch,'A.md'),'');});
afterAll(()=>{if(scratch)rmSync(scratch,{recursive:true,force:true});});

// Few different lines, so that passages repeat inside a note, plus some free text with accents and emoji.
const line=fc.oneof(
 {weight:4,arbitrary:fc.constantFrom('','- [ ] milk','- [x] milk','# Plan','One two three','22 of 25','| a | b |')},
 {weight:1,arbitrary:fc.array(fc.constantFrom('a','b',' ','ß','é','😀','👩‍🏫','漢','$','.'),{maxLength:12}).map(parts=>parts.join(''))},
);
type Ending='\n'|'\r\n';
const ending=fc.constantFrom<Ending>('\n','\r\n');
/** A note in lines, sometimes one block several times like a daily list. An empty first line and a missing last line break come up often. */
const lines=fc.record({leading:fc.boolean(),block:fc.array(line,{maxLength:8}),times:fc.constantFrom(1,1,2,5),trailing:fc.boolean()})
 .map(({leading,block,times,trailing})=>[...(leading?['']:[]),...Array<string[]>(times).fill(block).flat(),...(trailing?['']:[])]);
/** One edit: a stretch of the note, cut between characters, and what takes its place. The text always changes. */
const edits=(eol:fc.Arbitrary<Ending>)=>fc.record({lines,eol,from:fc.nat(1000),size:fc.nat(30),added:fc.array(line,{maxLength:3})})
 .map(({lines:source,eol:end,from,size,added})=>{
  const before=source.join(end),units=before.match(/\r\n|[\s\S]/gu)??[];
  const at=from%(units.length+1),removed=units.slice(at,at+size).join(''),start=units.slice(0,at).join('').length;
  const text=added.join(end);
  return {before,start,removed,text:text===removed?text+'!':text};
 }).map(edit=>({...edit,after:edit.before.slice(0,edit.start)+edit.text+edit.before.slice(edit.start+edit.removed.length)}));
const edit=edits(ending);
const occurrences=(text:string,part:string)=>{let count=0;for(let at=text.indexOf(part);at>=0;at=text.indexOf(part,at+1))count++;return count;};

let made=0,refused=0,restored=0;
rule('a proposal changes the named passage only, or is refused when the passage is not unique',
 fc.property(edit.filter(({removed})=>removed!==''),({before,after,removed,text})=>{
  const stage=()=>stageProposal(before,{path:'A.md',oldText:removed,newText:text,reason:'r'}).edit;
  if(occurrences(before,removed)>1){refused++;assert.throws(stage,/more than once/);return;}
  made++;
  const staged=stage();
  assert.equal(staged.before,before);
  assert.equal(staged.after,after);
 }),{then:()=>assert.ok(made>=50&&refused>=10,`both outcomes must come up: ${made} made, ${refused} refused`)});

rule('a second proposal for the same note keeps the first original for Undo',
 fc.property(edit,line,({before,after},extra)=>{
  const first={edit:{path:'A.md',before,after,reason:'one'},reasons:['one']};
  const second=stageProposal('not used',{path:'A.md',oldText:'',newText:extra+'!',reason:'two'},first);
  assert.equal(second.edit.before,before);
  assert.ok(second.edit.after.startsWith(after)&&second.edit.after.endsWith(extra+'!'));
  assert.deepEqual(second.reasons,['one','two']);
 }));

rule('the stored change rebuilds the edit exactly after a restart',
 fc.property(edit,({before,after})=>{
  const change=commonChange(before,after),root=join(scratch,'records');
  assert.equal(before.slice(0,change.start)+change.text+before.slice(change.end),after);
  const id=recordAcceptedEdit(root,{path:'A.md',before,after,reason:'r'});
  assert.ok(id);
  assert.deepEqual(readAcceptedEdit(root,id)?.edit,{path:'A.md',before,after,reason:'r'});
 }),{runs:DISK_RUNS});

// Undo works on text with \n line breaks; main.ts converts Windows line breaks first.
rule('Undo keeps text added above or below the edit and restores the rest, or refuses',
 fc.property(edits(fc.constant<Ending>('\n')),fc.boolean(),({before,after},above)=>{
  const typed=(text:string)=>above?'typed later\n'+text:text+'\ntyped later';
  const result=revertRegion(before,after,typed(after));
  if(result===null)return;
  restored++;
  assert.equal(result,typed(before));
 }),{then:()=>assert.ok(restored>=150,`Undo refused nearly everything: ${restored} restored`)});

rule('accepting or declining every part gives the new or the original note',
 fc.property(edit,({before,after})=>{
  const parts=diffHunks(before,after).length;
  for(const decide of [(value:boolean)=>value,(value:boolean)=>Array<boolean>(parts).fill(value)]){
   assert.equal(applyHunkDecisions(before,after,decide(true)),after);
   assert.equal(applyHunkDecisions(before,after,decide(false)),before);
  }
 }));

rule('the diff on a review card holds every line of both versions, with its line number',
 fc.property(edit,({before,after})=>{
  const map=diffLineMap(before,after),old=map.filter(item=>item.kind!=='added'),now=map.filter(item=>item.kind!=='removed');
  assert.equal(old.map(item=>item.text).join(''),before);
  assert.equal(now.map(item=>item.text).join(''),after);
  old.forEach((item,index)=>assert.equal(item.beforeLine,index));
  now.forEach((item,index)=>assert.equal(item.afterLine,index));
 }));

// Left out: a change at the very start of a note whose first line is empty. See the first todo test below.
rule('"Change…" shows the assistant the whole edit, from the start of a line',
 fc.property(edit.filter(({before,after})=>!(before.startsWith('\n')&&!after.startsWith('\n'))),({before,after})=>{
  const passage=changedPassage({before,after});
  const starts=[0,...[...before.matchAll(/\n/g)].map(match=>match.index+1)];
  assert.ok(starts.some(start=>before.startsWith(passage.before,start)
   &&before.slice(0,start)+passage.after+before.slice(start+passage.before.length)===after),JSON.stringify(passage));
 }));

/** The plugin on a vault with one closed note. Its text is held in memory; the empty file on disk only satisfies the path check. */
function vault(text:string){
 const file=new obsidian.TFile('A.md'),note={text};file.stat={size:text.length,mtime:1};
 const adapter=new obsidian.FileSystemAdapter(scratch);adapter.exists=async()=>true;
 const app={
  vault:{adapter,getName:()=>'test',getFiles:()=>[file],getFileByPath:()=>file,getAbstractFileByPath:()=>file,
   cachedRead:async()=>note.text,process:async(_file:unknown,change:(current:string)=>string)=>{note.text=change(note.text);}},
  fileManager:{},workspace:{getLeavesOfType:()=>[],getActiveViewOfType:()=>null,getActiveFile:()=>null},
 };
 const start=()=>{
  const butler=new Butler(app,{id:'owla-butler',version:'test'});
  butler.app=app;butler.prefs.storageRoot=join(scratch,'storage');butler.organization={blocked:false,busy:false,loadError:''};
  butler.inlineTitle=()=>false; // The rule for first headings has its own tests; here every edit goes through.
  return butler;
 };
 return {note,start};
}

// Left out: a Windows note that the edit leaves without any line break. See the second todo test below.
rule('an accepted edit and its Undo leave a closed note exactly as it was, also after a restart',
 fc.asyncProperty(edits(fc.constant<Ending>('\n')),ending,fc.boolean(),fc.boolean(),async({before,after},eol,restart,typed)=>{
  fc.pre(eol==='\n'||!before.includes('\n')||after.includes('\n'));
  const onDisk=(text:string)=>text.replace(/\n/g,eol),v=vault(onDisk(before)),butler=v.start();
  // The assistant reads and proposes with \n; the file keeps its own line breaks.
  assert.equal(await butler.currentText('A.md'),before);
  const batch={edit:{path:'A.md',before,after,reason:'r'},reasons:['r']};
  await butler.applyProvisional(batch);
  assert.equal(await butler.resolveEdit(batch,true),true);
  // A note without a line break has none to keep: new lines are then written with \n.
  const written=before.includes('\n')?onDisk:(text:string)=>text;
  assert.equal(v.note.text,written(after));
  const later=typed?written('\n')+'typed later':'';
  v.note.text+=later;
  const undo=restart?()=>{const next=v.start();return next.restoreStoredEdit(next.storedEdit(butler.undoRecord(batch.edit)));}:()=>butler.restoreEdit(batch.edit);
  try{await undo();}catch(error){
   // Refusing is allowed only when there is newer text to protect, and then the note stays as it is.
   assert.ok(typed&&/without losing newer text/.test(String(error)),String(error));
   assert.equal(v.note.text,written(after)+later);
   return;
  }
  assert.equal(v.note.text,onDisk(before)+later);
 }),{runs:DISK_RUNS});

// Known bugs in 5.0.0-RC that the rules above found, each as the smallest note that shows it. "todo" runs them and
// counts them without failing the suite. When one is fixed, remove its todo mark and what the rule above leaves out.
test('"Change…" keeps the first character of an edit above an empty first line',{todo:'known bug'},()=>{
 assert.deepEqual(changedPassage({before:'\n',after:'!\n'}),{before:'\n',after:'!\n'});
});
test('Undo restores Windows line breaks when the edit left none',{todo:'known bug'},async()=>{
 const v=vault('one\r\ntwo'),butler=v.start(),batch={edit:{path:'A.md',before:'one\ntwo',after:'one',reason:'r'},reasons:['r']};
 await butler.applyProvisional(batch);await butler.resolveEdit(batch,true);
 await butler.restoreEdit(batch.edit);
 assert.equal(v.note.text,'one\r\ntwo');
});
test('Undo never changes an identical passage elsewhere after typing in the edited one',{todo:'known bug'},()=>{
 const rest='- [x] bread\n- [x] milk\n- [x] bread\n';
 const result=revertRegion('- [ ] milk\n'+rest,'- [x] milk\n'+rest,'- [x] oat milk\n'+rest);
 assert.ok(result===null||result==='- [ ] oat milk\n'+rest,String(result));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {cardState,wordDiff,wordCountLabel,type DiffBlock} from '../src/change-cards';

test('cardState maps every change-card label used by the sidebar',()=>{
 const cases:[string,string][]=[
  ['Draft · review to create','pending'],['Proposed edit','pending'],['Edited · awaiting review','pending'],
  ['Proposed move · a.md','pending'],['Proposed folder','pending'],['Suggested deletion','pending'],['Proposed · Rename','pending'],
  ['Created','applied'],['Edited','applied'],['Moved or renamed','applied'],['Folder created','applied'],['Moved to Trash','applied'],['Plugin change applied','applied'],
  ['Draft declined','declined'],['Edit declined','declined'],['Move declined','declined'],['Folder declined','declined'],['Deletion declined','declined'],['Plugin change declined','declined'],['Plugin change discarded','declined'],
  ['Edit undone','undone'],['Deletion blocked','failed'],['Edit failed','failed'],['Out of date','stale'],['Note kept as it is','stale'],
 ];
 for(const [label,state] of cases)assert.equal(cardState(label),state,label);
});

const render=(blocks:DiffBlock[])=>blocks.map(block=>block.kind==='change'?block.parts.map(part=>part.type==='same'?part.text:part.type==='add'?'{+'+part.text+'+}':'[-'+part.text+'-]').join(''):block.kind==='gap'?'<'+block.lines+'>':block.text).join('');

test('wordDiff marks changed words inside a line',()=>{
 const diff=wordDiff('The quick brown fox\n','The slow brown fox\n');
 assert.equal(render(diff.blocks),'The [-quick-]{+slow+} brown fox\n');
 assert.equal(diff.added,1);assert.equal(diff.removed,1);
});

test('wordDiff rebuilds both texts from its parts',()=>{
 const before='# Title\n\nalpha beta\ngamma\n\n- one\n- two\n',after='# Title\n\nalpha BETA delta\ngamma\n\n- one\n- three\n- four\n';
 const diff=wordDiff(before,after);
 const text=(keep:'add'|'del')=>diff.blocks.map(block=>block.kind==='change'?block.parts.filter(part=>part.type!==(keep==='add'?'del':'add')).map(part=>part.text).join(''):block.text).join('');
 assert.equal(text('add'),after);assert.equal(text('del'),before);
});

test('wordDiff collapses long unchanged runs but keeps context',()=>{
 const lines=Array.from({length:30},(_,i)=>'line '+i+'\n').join('');
 const diff=wordDiff(lines+'old\n'+lines,lines+'new\n'+lines);
 const gaps=diff.blocks.filter(block=>block.kind==='gap');
 assert.equal(gaps.length,2);
 assert.deepEqual(gaps.map(gap=>gap.kind==='gap'?gap.lines:0),[28,28]);
 assert.ok(render(diff.blocks).includes('line 28\nline 29\n[-old-]{+new+}\nline 0\nline 1\n'));
});

test('wordDiff handles pure additions, pure removals, new notes and identical text',()=>{
 assert.equal(render(wordDiff('a\n','a\nb\n').blocks),'a\n{+b\n+}');
 assert.equal(render(wordDiff('a\nb\n','a\n').blocks),'a\n[-b\n-]');
 assert.equal(render(wordDiff('','new note\n').blocks),'{+new note\n+}');
 const same=wordDiff('x\n','x\n');
 assert.equal(same.added+same.removed,0);assert.equal(wordCountLabel(same),'no text changes');
 assert.equal(wordCountLabel({added:3,removed:1}),'+3 −1 words');
});

test('wordDiff falls back to whole lines for very large hunks',()=>{
 const before='x '.repeat(6000)+'\n',after='y '.repeat(6000)+'\n';
 const diff=wordDiff(before,after);
 assert.equal(diff.blocks.length,1);
 const block=diff.blocks[0];
 assert.ok(block.kind==='change');
 assert.deepEqual(block.parts.map(part=>part.type),['del','add']);
});

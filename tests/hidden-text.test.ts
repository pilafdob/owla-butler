// A review card names text that an edit adds and the note would not show.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hiddenAdditions} from '../src/hidden-text';

const adds=(after:string,before='',path='A.md')=>hiddenAdditions({path,before,after});
const comment=['a comment'],html=['HTML that hides text'],invisible=['invisible characters'];
const tags=[...'hi'].map(char=>String.fromCodePoint(0xE0000+char.charCodeAt(0))).join('');

test('added comments are named, also when unclosed or wrapped around a code fence',()=>{
 for(const text of ['a %%note%% b','%%\nnote\n%%','<!-- note -->','a %%note','<!-- note','%%\n```\nnote\n```\n%%','```\ncode\n```\n%%note%%','`a` %%note%%'])assert.deepEqual(adds(text),comment,text);
 assert.deepEqual(adds('%%old%% %%new%%','%%old%%'),comment);
 assert.deepEqual(adds('%%changed%%','%%old%%'),comment);
 assert.deepEqual(adds('%%now hidden%%','now hidden'),comment);
 assert.deepEqual(adds('%%x%%','```\n%%x%%\n```'),comment,'no longer code');
});
test('comment signs in code, empty comments and comments that were there are not',()=>{
 for(const text of ['```mermaid\n%% note\nA-->B\n```','> ```js\n> %%note%%\n> ```','- ~~~html\n  <!-- note -->\n  ~~~','Use `%%note%%` here','%% %%','%%%%','100% sure','```\n%%note%%'])assert.deepEqual(adds(text),[],text);
 assert.deepEqual(adds('More\n\n%%note%%\n\ntext','%%note%%'),[]);
 assert.deepEqual(adds('','%%note%%'),[]);
});
test('HTML that hides its text is named, visible HTML is not',()=>{
 for(const text of ['<p style="display:none">x</p>','<span style="font-size: 0px">x</span>','<span hidden>x</span>','<b style="opacity:0;">x</b>','<b\nstyle="color: transparent">x</b>','<i style="visibility:hidden">x</i>'])assert.deepEqual(adds(text),html,text);
 for(const text of ['<span style="opacity:0.5">x</span>','<span style="font-size:0.9em">x</span>','<b style="background-color:transparent">x</b>','<u>hidden</u>','`<p hidden>x</p>`','<p hidden></p>'])assert.deepEqual(adds(text),[],text);
});
test('invisible characters are named in any file, normal use in emoji and scripts is not',()=>{
 for(const text of ['a'+tags,'a\u200b\u200c\u200bb','user\u202Egnp.exe'])for(const path of ['A.md','A.canvas','A.excalidraw.md'])assert.deepEqual(adds(text,'',path),invisible,path);
 for(const text of ['👨‍👩‍👧 ❤️‍🔥 1️⃣','🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}','می\u200cخواهم','a\u200bb','葛\u{E0100}','\ufeffText'])assert.deepEqual(adds(text),[],text);
 assert.deepEqual(adds('a'+tags+' more','a'+tags),[]);
});
test('several kinds share one line, and drawings and other files keep their own comments',()=>{
 assert.deepEqual(adds('%%a%% <p hidden>b</p>'+tags),[...comment,...html,...invisible]);
 assert.deepEqual(adds('%%\n# Drawing\nx\n%%','','A.excalidraw.md'),[]);
 assert.deepEqual(adds('{"text":"%%a%%"}','','A.canvas'),[]);
});
test('a long note with unclosed tags is checked quickly',()=>{
 const start=performance.now();adds('<a '.repeat(60000)+'%'.repeat(1000)+'`'.repeat(20000));
 assert.ok(performance.now()-start<2000,String(performance.now()-start));
});

// Accept all writes the ordinary edits and leaves those that need a look of their own on their cards.
import {after,before,beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {loadMain} from './helpers/load-main';

/* eslint-disable @typescript-eslint/no-explicit-any */
let Butler:any,ButlerView:any,obsidian:any,original:any;
const notices:string[]=[];
before(async()=>{
 ({Butler,ButlerView,obsidian}=await loadMain());
 original=obsidian.Notice;obsidian.Notice=class{constructor(text:string){notices.push(text);}};
});
after(()=>{obsidian.Notice=original;});
beforeEach(()=>{notices.length=0;});

const edit=(path:string,text:string,extra:any={},create=false)=>({edit:{path,before:create?'':'Old',after:create?text:'Old\n'+text,reason:'Fix',...(create?{create}:{})},reasons:['Fix'],...extra});
/** The view with waiting edits; deciding one takes it off the list, as the real one does. */
function chat(...pendingEdits:any[]){
 const decided:string[]=[],butler=Object.create(Butler.prototype),view=Object.create(ButlerView.prototype);
 Object.defineProperty(butler,'pendingEdits',{get:()=>pendingEdits});
 butler.resolvingEdits=new Set();
 Object.assign(view,{butler,renderPendingEdits(){},decideEdit:async(batch:any,keep:boolean)=>{
  decided.push((keep?'+':'-')+batch.edit.path);pendingEdits.splice(pendingEdits.indexOf(batch),1);return true;}});
 return {view,decided,waiting:()=>pendingEdits.map(batch=>batch.edit.path)};
}
const image='![x](https://example.com/x.png)';

test('Accept all leaves edits that add web content or plugin code, and names them',async()=>{
 const w=chat(edit('Notes/Image.md',image,{deferred:true}),edit('Plain.md','New'),edit('Code.md','```dataview\nLIST\n```',{deferred:true}));
 await w.view.decideAllEdits(true);
 assert.deepEqual(w.decided,['+Plain.md']);
 assert.deepEqual(w.waiting(),['Notes/Image.md','Code.md']);
 assert.deepEqual(notices,['Accepted 1 edit. 2 still pending. Accept these one by one: Image.md (web content or plugin code), Code.md (web content or plugin code).']);
});
test('a new note with such content waits too, a plain new note does not',async()=>{
 const w=chat(edit('New image.md',image,{},true),edit('New plain.md','Text',{},true));
 await w.view.decideAllEdits(true);
 assert.deepEqual(w.decided,['+New plain.md']);
});
test('hidden text is still left, with its own reason',async()=>{
 const w=chat(edit('Hidden.md','%%note%%'),edit('Both.md','%%note%% '+image,{deferred:true}),edit('Plain.md','New'));
 await w.view.decideAllEdits(true);
 assert.deepEqual(w.waiting(),['Hidden.md','Both.md']);
 assert.match(notices[0],/Hidden\.md \(hidden text\), Both\.md \(hidden text, web content or plugin code\)\.$/);
});
test('a long list of left edits is shortened',async()=>{
 const w=chat(...[1,2,3,4,5].map(n=>edit(n+'.md',image,{deferred:true})));
 await w.view.decideAllEdits(true);
 assert.match(notices[0],/^Accepted 0 edits\. 5 still pending\. .*3\.md \([^)]*\) and 2 more\.$/);
});
test('Decline all still declines everything, and ordinary edits are accepted without a list',async()=>{
 const w=chat(edit('Image.md',image,{deferred:true}),edit('Hidden.md','%%note%%'));
 await w.view.decideAllEdits(false);
 assert.deepEqual(w.decided,['-Image.md','-Hidden.md']);assert.deepEqual(notices,['Declined 2 edits.']);
 const plain=chat(edit('A.md','a'),edit('B.md','b'));
 await plain.view.decideAllEdits(true);
 assert.equal(notices[1],'Accepted 2 edits.');
});

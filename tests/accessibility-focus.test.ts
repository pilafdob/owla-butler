// The keyboard focus among waiting changes, and what screen readers are told.
import {before,test} from 'node:test';
import assert from 'node:assert/strict';
import {Announcer} from '../src/announcer';
import {loadMain} from './helpers/load-main';

/* eslint-disable @typescript-eslint/no-explicit-any */
let ButlerView:any;
before(async()=>{({ButlerView}=await loadMain());});

/** A chat with waiting cards, where the focus can be on a card, a button, the message box or the note. */
function world(paths:string[]){
 const doc:any={body:{},documentElement:{}};
 doc.activeElement=doc.body;
 const node=(extra:any={})=>{const at:any={isConnected:true,focus(){doc.activeElement=at;},...extra};return at;};
 const batches=paths.map(path=>({edit:{path}}));
 const cards=new Map<any,any>();
 const build=()=>{
  cards.clear();
  for(const batch of view.butler.pendingEdits){
   const buttons=['Accept','Decline'].map(textContent=>node({textContent,disabled:false}));
   const card=node({buttons,contains:(at:any)=>at===card||buttons.includes(at),querySelectorAll:()=>buttons});
   cards.set(batch,card);
  }
 };
 const composer=node(),note=node(),view=Object.create(ButlerView.prototype);
 Object.assign(view,{closing:false,decidingAll:false,composer,contentEl:{ownerDocument:doc},pendingCards:cards,removalDrafts:new Map(),pluginDrafts:new Map(),
  butler:{pendingEdits:batches,resolvingEdits:new Set(),organization:{}},
  pendingArea:{isConnected:true,querySelectorAll:()=>[...cards.values()]}});
 build();
 const press=(index:number,label:string)=>{const button=[...cards.values()][index].buttons.find((at:any)=>at.textContent===label);button.focus();view.rememberReviewFocus(button);};
 /** The decided card goes and everything is rebuilt: the browser leaves the focus on the page. */
 const decide=(index:number)=>{
  view.butler.pendingEdits=view.butler.pendingEdits.filter((_:any,at:number)=>at!==index);
  build();view.pendingArea.isConnected=cards.size>0;doc.activeElement=doc.body;view.restoreReviewFocus();
 };
 return {view,doc,composer,note,press,decide,build,card:(index:number)=>[...cards.values()][index]};
}

test('after a decision the focus goes to the next change as a whole, then to the message box',()=>{
 const w=world(['A.md','B.md','C.md']);
 w.press(1,'Accept');w.decide(1);
 assert.equal(w.doc.activeElement,w.card(1),'the change that took its place, not its Accept button');
 w.press(1,'Decline');w.decide(1);
 assert.equal(w.doc.activeElement,w.card(0),'after the last one, the first that is left');
 w.press(0,'Accept');w.decide(0);
 assert.equal(w.doc.activeElement,w.composer);
 w.doc.activeElement=w.doc.body;w.view.restoreReviewFocus();
 assert.equal(w.doc.activeElement,w.doc.body,'nothing to restore later');
});
test('a rebuild keeps the focus on the same button of the same change',()=>{
 const w=world(['A.md','B.md']);
 w.press(1,'Decline');w.decide(0);
 assert.equal(w.doc.activeElement,w.card(0).buttons[1]);
});
test('the focus is never taken from another place, and waits until all decisions are done',()=>{
 const w=world(['A.md','B.md']);
 w.press(0,'Accept');w.note.focus();w.build();w.view.restoreReviewFocus();
 assert.equal(w.doc.activeElement,w.note);
 w.press(0,'Accept');w.view.decidingAll=true;w.decide(0);
 assert.equal(w.doc.activeElement,w.doc.body);
 w.view.decidingAll=false;w.view.restoreReviewFocus();
 assert.equal(w.doc.activeElement,w.card(0));
});
test('waiting changes are announced once, by name, and not while a reply is running',()=>{
 const w=world(['Notes/A.md','B.md']),said:string[]=[];
 w.view.announcedReviews=0;w.view.announcer={say:(text:string)=>said.push(text)};
 w.view.controller={};w.view.announceReviews();
 assert.deepEqual(said,[]);
 w.view.controller=null;w.view.announceReviews();w.view.announceReviews();
 w.view.butler.pendingEdits=w.view.butler.pendingEdits.slice(1);w.view.announceReviews();
 assert.deepEqual(said,['2 changes are waiting for your review: A.md, B.md.']);
});
test('messages of one step are joined, a repeated message is a change again and the line is cleared',()=>{
 const timers:({fn:()=>void;ms:number}|null)[]=[],texts:string[]=[];
 const win={setTimeout:(fn:()=>void,ms:number)=>timers.push({fn,ms}),clearTimeout:(id?:number)=>{if(id)timers[id-1]=null;}};
 const run=()=>{for(const [at,timer] of timers.entries())if(timer){timers[at]=null;timer.fn();return timer.ms;}};
 const announcer=new Announcer({ownerDocument:{defaultView:win},createDiv:()=>({setText:(text:string)=>texts.push(text)})} as never);
 announcer.say('Reply finished.');announcer.say(' 1 change is waiting. ');announcer.say('');
 run();
 assert.deepEqual(texts,['','','Reply finished. 1 change is waiting.']);
 announcer.say('Reply finished. 1 change is waiting.');run();
 assert.deepEqual(texts.slice(3),['','Reply finished. 1 change is waiting.']);
 assert.equal(run(),5000);
 assert.equal(texts.at(-1),'');
});

// What the message box and "Accept all" offer while changes wait for a decision.
import {before,test} from 'node:test';
import assert from 'node:assert/strict';
import {loadMain} from './helpers/load-main';

/* eslint-disable @typescript-eslint/no-explicit-any */
let ButlerView:any;
before(async()=>{({ButlerView}=await loadMain());});

/** An element that keeps its children, enough to build the waiting cards. */
function node(tag='div',o:any={}):any{
 const at:any={tag,text:o.text??'',cls:o.cls??'',children:[] as any[],dataset:{},disabled:false,isConnected:true,style:{},classList:{add(){},remove(){},toggle(){}}};
 const add=(name:string,opts:any)=>{const child=node(name,typeof opts==='string'?{cls:opts}:opts);at.children.push(child);return child;};
 Object.assign(at,{createDiv:(opts:any)=>add('div',opts),createSpan:(opts:any)=>add('span',opts),createEl:(name:string,opts:any)=>add(name,opts),
  empty(){at.children=[];},append(){},remove(){},addClass(){},removeClass(){},toggleClass(){},setAttribute(){},removeAttribute(){},setText(text:string){at.text=text;},addEventListener(){},focus(){},contains:()=>false,querySelector:()=>null,querySelectorAll:()=>[]});
 return at;
}
const buttons=(at:any,text:string):any[]=>[...(at.tag==='button'&&at.text===text?[at]:[]),...at.children.flatMap((child:any)=>buttons(child,text))];
const settle=()=>new Promise(resolve=>setTimeout(resolve,10));

function review(pendingEdits:any[]){
 const doc:any={body:{}};doc.activeElement=doc.body;
 const view=Object.create(ButlerView.prototype);
 const butler:any={get reviewBlocked(){return pendingEdits.length>0;},pendingEdits,resolvingEdits:new Set(),stagedImages:new Map(),organization:{},prefs:{},addsActiveContent:()=>false};
 Object.assign(view,{butler,closing:false,converting:0,controller:null,decidingAll:false,feed:node(),pendingArea:node(),composer:{...node(),readOnly:false},sendBtn:node('button'),contentEl:{ownerDocument:doc},
  app:{workspace:{getLeavesOfType:()=>[]}},annotationDrafts:new Map(),removalDrafts:new Map(),pluginDrafts:new Map(),cardProblems:new Map(),pendingCards:new Map(),bulkButtons:[],enteredCards:new Set(),
  lastPendingKey:'',pendingEditKey:()=>'',reviewSignature:()=>pendingEdits.map(batch=>batch.edit.path).join('|')});
 for(const name of ['updatePlaceholder','renderQueued','refreshMessageActions','clearWarmup','announceReviews','markEnteringCards','revisionControls','summarizeEdit','checkPendingFreshness','trackFreshness','closeSlash','closeMention'])view[name]=()=>{};
 return {view,area:()=>view.pendingArea};
}
const edit=(path:string,after:string)=>({edit:{path,before:'Old',after,reason:'r'},reasons:['r']});

test('Accept all stays off when only edits are left that need their own Accept',async()=>{
 const waiting=[edit('Plain.md','New'),edit('A.md','Old %%a%%'),edit('B.md','Old %%b%%')],w=review(waiting);
 w.view.decideEdit=async(batch:any)=>{waiting.splice(waiting.indexOf(batch),1);w.view.renderPendingEdits();return true;};
 w.view.renderPendingEdits();await settle();
 assert.equal(buttons(w.area(),'Accept all')[0].disabled,false);
 buttons(w.area(),'Accept')[0].onclick();await settle();
 assert.equal(waiting.length,2);
 assert.equal(buttons(w.area(),'Accept all')[0].disabled,true);
 assert.equal(buttons(w.area(),'Decline all')[0].disabled,false);
});
test('Accept all comes back after a card that failed',async()=>{
 const waiting=[edit('A.md','New'),edit('B.md','New')],w=review(waiting);
 w.view.decideEdit=async()=>false;
 w.view.renderPendingEdits();await settle();
 buttons(w.area(),'Accept')[0].onclick();await settle();
 assert.equal(buttons(w.area(),'Accept all')[0].disabled,false);
});
test('an open command or @ list closes when the message box is locked, so Enter cannot run it',()=>{
 const waiting:any[]=[],w=review(waiting),closed:string[]=[];
 w.view.closeSlash=()=>closed.push('/');w.view.closeMention=()=>closed.push('@');
 w.view.renderPendingEdits();
 assert.deepEqual(closed,[],'an unlocked box keeps its list');
 waiting.push(edit('A.md','New'));w.view.renderPendingEdits();
 assert.deepEqual(closed,['/','@']);
});

import {insertion,stripFence} from './core';

export function miniPosition(x:number,y:number,width:number,height:number,vw:number,vh:number,slot=0){
 const fit=(at:number,size:number,limit:number)=>{
  const max=limit-size-8,base=Math.min(Math.max(8,at),max);
  return Math.max(0,Math.min(max,Math.max(8,base+(base+44>max?-1:1)*slot*22)));
 };
 return {left:fit(x,width,vw),top:fit(y,height,vh)};
}

export function miniStack<T extends {path:string;slot:number}>(open:T[],path:string){
 const oldest=open.length>=3?open[0]:undefined;
 const used=open.filter(item=>item!==oldest&&item.path===path).map(item=>item.slot);
 return {oldest,slot:[0,1,2].find(i=>!used.includes(i))??0};
}

export type MiniState='working'|'result'|'pending'|'accepted'|'declined'|'closed';
export function miniTransition(state:MiniState,event:'result'|'stage'|'accept'|'decline'|'close'|'discard'):{
 state:MiniState;effect?:'abort'|'confirm'|'decline'
}{
 if(state==='closed')return {state};
 if(event==='close'||event==='discard'){
  if(state==='pending')return event==='close'?{state,effect:'confirm'}:{state:'closed',effect:'decline'};
  return state==='working'?{state:'closed',effect:'abort'}:{state:'closed'};
 }
 if(state==='working'&&event==='result')return {state:'result'};
 if((state==='result'||state==='declined')&&event==='stage')return {state:'pending'};
 if(state==='pending'&&(event==='accept'||event==='decline'))return {state:event==='accept'?'accepted':'declined'};
 return {state};
}

export function insertBelow(path:string,before:string,end:number,value:string,selection=''){
 if(end<0||end>before.length)throw Error('The selection is no longer valid.');
 const lineEnd=before.indexOf('\n',selection.endsWith('\n')?end-1:end);
 const at=lineEnd<0?before.length:lineEnd;
 const edit=insertion(path,before,'',at);
 const content=stripFence(value);
 return {...edit,reason:'Insert below selection',after:before.slice(0,at)+'\n\n'+content+before.slice(at)};
}

/** A Markdown list as a pipe table, without a model: "Key: value" items get two columns, others one. */
export function listToTable(text:string):string{
 const items:string[]=[];
 for(const line of text.split(/\r?\n/)){
  if(!line.trim())continue;
  const item=line.match(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*\S)\s*$/)?.[1];
  if(item===undefined)return '';
  items.push(item.replace(/\|/g,'\\|'));
 }
 if(!items.length)return '';
 const pairs=items.map(item=>item.match(/^([^:]{1,60}):\s+(.+)$/));
 if(pairs.every(Boolean))return ['| Item | Details |','| --- | --- |',...pairs.map(pair=>'| '+pair![1].trim()+' | '+pair![2].trim()+' |')].join('\n');
 return ['| Item |','| --- |',...items.map(item=>'| '+item+' |')].join('\n');
}
const DATE_CUE=/\d|\b(?:today|tonight|tomorrow|yesterday|week|month|year|deadline|due|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|heute|morgen|übermorgen|gestern|woche|monat|jahr|frist|bis|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|januar|februar|märz|mai|juni|juli|oktober|dezember)\b/i;
/** Keeps only model lines that actually mention a date, time or deadline. */
export function dateLines(value:string):string[]{
 return value.split(/\r?\n/).map(line=>line.trim().match(/^[-*] +(.+)$/)?.[1]?.trim().replace(/^<([^<>\n]+)>(?=:)/,'$1')??'').filter(line=>line&&DATE_CUE.test(line));
}

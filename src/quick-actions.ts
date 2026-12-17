import type {Proposal} from './core';
import {frontmatterBlock,tableAt,updateProperties,type Yaml} from './note-tools';
import {quickActions,sectionRange,suggestionEdit,type QuickAction} from './smart-assist';
import {insertBelow} from './mini';

export type QuickMenu=({action:QuickAction;title?:string}|{title:string;items:QuickMenu})[];
export function isList(text:string){
 const lines=text.trim().split(/\r?\n/);
 return lines.every(line=>!line.trim()||/^\s*(?:[-+*]|\d+[.)])\s+\S/.test(line))&&!!lines[0];
}
export function quickMenu(selection:string,tags:boolean,editable=true){
 const menu:QuickMenu=[],selected=!!selection.trim();
 if(selected)menu.push({action:'explain'});
 menu.push({title:'Summarize',items:[{action:'section',title:'This section'},{action:'whole',title:'Whole note'},
  {action:'tldr',title:'TL;DR line'},{action:'quiz',title:'Quiz me'}]});
 if(selected&&editable){
  const items:QuickMenu=[{action:'rewrite',title:'Rewrite clearly'},{action:'fix',title:'Fix spelling & grammar'},
   {title:'Tone',items:[{action:'formal',title:'More formal'},{action:'casual',title:'More casual'}]},
   {action:'translate',title:'Translate'},{action:'bullets',title:'Bullet list'}];
  if(isList(selection))items.push({action:'table',title:'List to table'});
  menu.push({title:'Edit selection',items});
 }else if(!selected)menu.push({action:'fix',title:'Fix spelling & grammar in section'});
 const items:QuickMenu=[{action:'title',title:'Suggest title'},{action:'heading',title:'Suggest heading'}];
 if(tags)items.push({action:'tags'});
 items.push({action:'links',title:'Suggest links'},{action:'description',title:'Frontmatter description'},
  {action:'todos',title:'Extract to-dos'},{action:'dates',title:'Dates & deadlines'});
 menu.push({title:'Organize',items});
 return menu;
}

export function isGerman(text:string){
 const words=text.toLowerCase().match(/\p{L}+/gu)??[];
 const german=/^(der|die|das|den|dem|des|ein|eine|einen|einer|einem|und|oder|aber|ist|sind|war|sein|haben|hat|ich|du|er|sie|es|wir|ihr|uns|mir|sich|nicht|auch|zu|mit|von|im|auf|aus|zum|zur|wie|was|wo|wer|wenn|dass|dies|diese|hier|heute|morgen|hallo|welt|guten|tag|danke|bitte|geht|kann|wird|sehr|gut|kein|noch|jetzt|zeit|deutsch|bin|bist|schon|seine|meine|liebe|freunde|abend|schön|dich|mich|euch|nach|bis|brauchen|treffen|besprechung|projekt|soll|muss|wurde|werden)$/;
 let score=0;
 for(const word of words){
  if(german.test(word)||/[äöüß]/.test(word))score++;
  else if(/^(the|is|this|that|a|an|you|we|to|of|and|it|with|for|from|i|are|my|how|can|will|please)$/.test(word))score--;
 }
 return score>0;
}

export const replaces=(action:QuickAction)=>['fix','rewrite','translate','formal','casual','bullets','table'].includes(action);
export const changedNote='The note changed; run the action again.';
export type QuickInput={path:string;before:string;selection:string;cursor:number;from:number|null;end:number|null;table?:boolean};
export function quickPrompt(action:QuickAction,source:QuickInput,names:string[]){
 const {before,selection,cursor}=source;
 const {start,end}=sectionRange(before,cursor);
 const section=before.slice(start,end);
 let instructions:string=quickActions[action][1];
 if(action==='translate')instructions='Translate into '+(isGerman(selection)?'English':'German')+'. '+instructions;
 if(action==='explain'){
  const sample=selection.trim();
  if(/[`{}=∑∫√±×÷^$]|\\(?:frac|sum|int)|=>|\b(?:function|return|const|def|class|import)\s|\d\s*[-+*/]\s*\d/.test(sample))
   instructions='Explain this code or formula step by step in simple language. Describe the result.';
  else if(/^[\p{L}\p{N}_-]+(?: +[\p{L}\p{N}_-]+){0,2}$/u.test(sample))
   instructions='Give a short, plain-language definition of this term.';
 }
 const text=action==='links'?'Candidates:\n'+names.join('\n')+'\n\nSection:\n'+section
  :action==='explain'||replaces(action)&&selection.trim()?selection
  :['whole','tldr','description','tags','title'].includes(action)?before:section;
 return {text,instructions};
}

// Only wrap whole, literal phrases in prose. Exclude code, links, embeds, URLs and HTML.
function linkPosition(section:string,name:string){
 if(!name.trim()||/[\r\n[\]#|^\\/]/.test(name))return -1;
 const protectedText=/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[ \t]*$|(?![\s\S]))|^(?: {4}|\t).*|(`+)[^\n]*?\2|!?\[\[.*?\]\]|!?\[[^\]\n]*\](?:\([^\n]*?\))?|https?:\/\/\S+|<[^>]*>/gm;
 const phrase=new RegExp('(?<![\\p{L}\\p{N}_#!])'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}_])','u');
 let at=0;
 for(const match of section.matchAll(protectedText)){
  const found=section.slice(at,match.index).search(phrase);
  if(found>=0)return at+found;
  at=match.index+match[0].length;
 }
 const found=section.slice(at).search(phrase);
 return found<0?-1:at+found;
}
export function linkCandidates(section:string,names:Iterable<string>){
 const candidates=new Set<string>();
 for(const name of names){
  if(section.includes(name)&&linkPosition(section,name)>=0)candidates.add(name);
  if(candidates.size===40)break;
 }
 return [...candidates];
}
export function addLinks(section:string,result:string,names:string[]){
 const used=new Set<string>();
 for(const line of result.split(/\r?\n/)){
  const name=line.trim().replace(/^[-*] +/,'').replace(/^\[\[(.*)\]\]$/,'$1');
  if(!names.includes(name)||used.has(name)||name==='NONE')continue;
  const at=linkPosition(section,name);
  if(at<0)continue;
  section=section.slice(0,at)+'[['+name+']]'+section.slice(at+name.length);
  used.add(name);
  if(used.size===5)break;
 }
 return section;
}
export function quizPairs(value:string){
 const pairs=[...value.matchAll(/^Q:\s*(.+)\r?\nA:\s*(.+)$/gim)].slice(0,3);
 return pairs.length===3?pairs.map(([,question,answer])=>({question,answer})):[];
}
export function checklist(value:string){
 return value.split(/\r?\n/).flatMap(line=>{
  const item=line.trim().match(/^(?:[-*+]|\d+[.)]) +(.+)$/)?.[1]?.trim();
  if(!item||/^\[[xX]\]/.test(item))return [];
  // Small models also write "- [Task]" or "- [ Task ]" instead of "- [ ] Task".
  const task=(item.match(/^\[ ?\] +(.+)$/)?.[1]??item.match(/^\[\s*([^\][]+?)\s*\]$/)?.[1]??item).trim();
  return /\p{L}/u.test(task)&&!/^\[\s*\]$|^none\.?$/i.test(task)?['- [ ] '+task]:[];
 }).join('\n');
}

// Keep structural markers, link destinations and code intact during a spelling pass.
function markdownShape(text:string){
 return JSON.stringify(text.split(/\r?\n/).map(line=>line.match(/^\s*(?:#{1,6}|>|[-+*]|\d+[.)])\s+|\[\[[^\]]+\]\]|\]\([^)]*\)|`[^`]*`|\[[ xX]\]|[*_`~|]/g)));
}
export function quickEdit(action:QuickAction,source:QuickInput,value:string,yaml:Yaml,names:string[]=[]):Proposal{
 const {path,before,cursor,from,end,selection}=source;
 if(action==='title'||action==='tags')return suggestionEdit(action,path,before,value);
 const reason=quickActions[action][0],nl=before.includes('\r\n')?'\r\n':'\n';
 const section=sectionRange(before,cursor),body=before.slice(section.start,section.end);
 const splice=(start:number,to:number,text:string)=>before.slice(0,start)+text+before.slice(to);
 const line=value.split(/\r?\n/)[0].trim();
 let after:string;
 if(replaces(action)){
  const selected=!!selection.trim(),start=selected?from:section.start,to=selected?end:section.end;
  if(start===null||to===null||start<0||to>before.length||start>=to||(!selected&&action!=='fix')||
   (selected&&before.slice(start,to)!==selection))throw Error(changedNote);
  const old=before.slice(start,to);
  const wrapped=value.trim().match(/^```(?:markdown|md)?\r?\n([\s\S]*?)\r?\n```$/i);
  let text=(wrapped&&!old.trim().startsWith('```')?wrapped[1]:value).trim().replace(/\r?\n/g,nl);
  if(action==='fix'){
   // Keep each line's own line ending: a model that adds two trailing spaces adds hard line breaks.
   const was=old.trim().split(/\r?\n/),now=text.split(nl);
   if(was.length===now.length)text=now.map((line,i)=>line.replace(/[ \t]+$/,'')+was[i].match(/[ \t]*$/)![0]).join(nl);
  }
  if(!text)throw Error('No replacement returned.');
  if(action==='fix'&&markdownShape(old.trim())!==markdownShape(text))throw Error('The correction changed Markdown. Try a smaller selection.');
  if(action==='table'&&(!isList(old)||tableAt(text,0)?.text!==text||text.split('\n').length<3))throw Error('Expected a Markdown table.');
  if(action==='bullets'&&!/^[-*+]\s+/.test(text))throw Error('Expected a bullet list.');
  after=splice(start,to,old.match(/^\s*/)![0]+text+old.match(/\s*$/)![0]);
 }else if(action==='description'){
  after=updateProperties(before,{description:line},[],yaml).text;
 }else if(action==='tldr'){
  const front=frontmatterBlock(before),title=before.slice(front.length).match(/^\s*#[ \t][^\r\n]*(?:\r?\n|$)/)?.[0]??'';
  const at=front.length+title.length;
  after=splice(at,at,(at&&!before.slice(0,at).endsWith('\n')?nl:'')+'**TL;DR:** '+line.replace(/^(?:\*\*)?TL;DR:(?:\*\*)?\s*/i,'')+nl);
 }else if(action==='heading'){
  const title='#'.repeat(section.level||2)+' '+line;
  after=section.level?splice(section.start,section.start+body.split(/\r?\n/)[0].length,title)
   :splice(section.start,section.start,(section.start&&!before.slice(0,section.start).endsWith('\n')?nl:'')+title+nl);
 }else if(action==='links'){
  after=splice(section.start,section.end,addLinks(body,value,names));
  if(before===after)throw Error('No matching links found.');
 }else if(action==='todos'||action==='dates'){
  const tasks=action==='dates'?'- [ ] '+line:checklist(value);
  if(!tasks)throw Error('No to-dos found');
  const at=section.start+body.replace(/[\r\n]+$/,'').length;
  after=splice(at,at,nl+nl+tasks.replace(/\n/g,nl));
 }else if(action==='section'||action==='whole'||action==='explain'){
  after=insertBelow(path,before,end??-1,value,source.table?'':selection).after;
 }else throw Error('Read-only action.');
 if(after===before)throw Error('No changes needed.');
 return {path,before,after,reason};
}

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

/**
 * Common short words per language. A word may stand in several lists ("du" is
 * German and French, "was" German and English), so languages are compared with
 * each other instead of counting such a word as proof of German.
 */
const words=(text:string)=>new Set(text.split(' '));
const GERMAN=words('der die das den dem des ein eine einen einer einem eines und oder aber ist sind war waren sein haben hat hatte habe ich du er sie es wir ihr uns mir sich nicht auch zu mit von vom im in an am auf aus für bei beim um über unter als so man nur noch dann doch nein ja zum zur wie was wo wer warum wenn weil dass dies diese dieser dieses hier heute morgen gestern hallo welt guten tag danke bitte geht kann können wird sehr gut kein keine jetzt zeit deutsch bin bist seid schon seine meine dein mein liebe freunde abend schön dich mich euch nach vor bis alle brauchen treffen besprechung projekt soll sollte muss müssen wurde werden durch gegen ohne zwischen montag dienstag mittwoch donnerstag freitag samstag sonntag');
const OTHERS=[
 'the is this that these those a an he she you we they i to of and or but it with for from in on at by as are was were be been not no so do does did have has had my your his her our their how what when where who why can could will would should please if about all there here am me him us',
 'le la les un une des du de et ou mais est sont était il elle on nous vous je tu ils elles es ne pas que qui dans en au aux sur pour par avec sans ce cette ces se son sa ses mon ma mes plus très avons avez ont a à où si comme tout',
 'el la los las un una unos unas de del y o pero es son era está están yo tú él ella nosotros no que en al por para con sin se su sus mi tu más muy como si lo le les ha han hay este esta esto cuando donde todo',
 'il lo la gli le i un una uno di del della dei delle e o ma è sono era io tu lui lei noi non che in al alla da dal nel nella per con senza si su suo sua mio mia più molto come se ho ha hanno questo questa abbiamo',
 'o a os as um uma de do da dos das e ou mas é são era eu tu ele ela nós não que em no na nos nas ao por para com sem se seu sua meu minha mais muito como há este esta isso temos',
 'de het een en of maar is zijn was waren ik je jij hij zij ze we wij u niet ook met van voor in op aan te er die dat dit deze der den des naar bij uit om als zo wat wie hoe waar geen nog wel heeft hebben kan moet wordt mijn over door',
 'og er det den de en et at der som til på af av ikke jeg du vi han hun har med for men om var kan skal vil i fra så meg mig sig seg eller hvad hva når',
 'och är det den de en ett att som till på av inte jag du vi han hon har med för men om var kan ska vill i från så mig sig eller vad när vår är',
 'on ja ei se että tämä hän minä sinä me te he mutta myös kun niin jos olen ovat oli ole mitä joka ta ma see et ka kas aga',
 've bir bu şu o da de için ile var yok ne mi mı çok daha ama gibi ben sen biz siz değil olarak kadar en günü',
 'a az és egy nem hogy is van volt de ha csak már meg ez mint még vagy én te ő mi ti ki mi vannak',
 'i u je se na da za od su ne to iz po ali kao smo sam si bi koji koja što nije ima imamo s o do mi ti on ona mir v že nie się jest w z jak tak pro ale aby pre',
 'et in est non ad cum ut sed qui quae quod sunt ex ab per esse si nec erat atque aut ego tu es me te se hic haec hoc',
].map(words);
/** A word that only one language has says more than a shared one. */
const weight=(word:string)=>[GERMAN,...OTHERS].filter(list=>list.has(word)).length===1?2:1;
/** Whether German fits a selection at least as well as every other language; Translate then goes into English. */
export function isGerman(text:string){
 let german=0,foreign=0;
 const others=OTHERS.map(()=>0);
 for(const word of text.normalize('NFC').toLowerCase().match(/\p{L}+/gu)??[]){
  const points=weight(word);
  if(GERMAN.has(word))german+=points;
  else if(/[äöüß]/.test(word))german++;
  // Letters German does not use, such as é, ñ, å, č or another script.
  if(/[^a-zäöüß]/.test(word))foreign++;
  else for(let i=0;i<OTHERS.length;i++)if(OTHERS[i].has(word))others[i]+=points;
 }
 return german>0&&german>=foreign+Math.max(...others);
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
/** Up to three pieces of a long section, from its start, middle and end, with the number of questions to ask about each. */
export function quizPieces(pieces:string[]):{text:string;count:number}[]{
 // A few words left over at the end are too little to ask about.
 const usable=pieces.filter(piece=>piece.trim().length>=200),from=usable.length?usable:pieces.slice(0,1);
 if(from.length<3)return from.map((text,i)=>({text,count:from.length===1?3:2-i}));
 return [from[0],from[Math.floor((from.length-1)/2)],from[from.length-1]].map(text=>({text,count:1}));
}
export const quizPrompt=(count:number)=>count===3?quickActions.quiz[1]
 :'Write exactly '+(count===1?'one short question and answer pair':'two short question and answer pairs')+' about this text. Alternate Q: and A: lines. No other text.';
export function quizPairs(value:string,count=3){
 const pairs=[...value.matchAll(/^Q:\s*(.+)\r?\nA:\s*(.+)$/gim)].slice(0,count);
 return pairs.length===count?pairs.map(([,question,answer])=>({question,answer})):[];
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

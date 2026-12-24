import type {SavedMessage} from './chats';
export type ChatRoleMessage={role:'user'|'assistant'};

/** The saved-chat fields the history UI needs; a saved chat satisfies this structurally. */
export interface ChatSummary{
 id:string;
 title:string;
 created:string;
 updated:string;
 lastMessageAt?:string;
 truncated?:boolean;
 messages:readonly SavedMessage[];
}

const DAY_MS=86_400_000;

function startOfDay(value:number):number{
 const date=new Date(value);
 date.setHours(0,0,0,0);
 return date.getTime();
}

/** A short, local label for when a saved chat was created: Today, Yesterday, or a date. */
/** The date under a chat in history, matching groupChatsByDate: Today shows the time, the previous 7 days show "Yesterday" or the weekday with the time, older chats the date. */
export function chatRowDate(created:string,now=Date.now()):string{
 const stamp=new Date(created).getTime();
 if(!Number.isFinite(stamp))return '';
 const days=Math.round((startOfDay(now)-startOfDay(stamp))/DAY_MS);
 const time=new Date(stamp).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
 if(days<=0)return time;
 if(days===1)return 'Yesterday, '+time;
 if(days<=7)return new Date(stamp).toLocaleDateString([],{weekday:'short'})+', '+time;
 return new Date(stamp).toLocaleDateString();
}
export function relativeChatDate(created:string,now=Date.now()):string{
 const stamp=new Date(created).getTime();
 if(!Number.isFinite(stamp))return '';
 const days=Math.round((startOfDay(now)-startOfDay(stamp))/DAY_MS);
 if(days<=0)return 'Today';
 if(days===1)return 'Yesterday';
 return new Date(stamp).toLocaleDateString();
}

/** Groups saved chats newest first into Today, the previous 7 days and Older. Empty groups are omitted. */
export function groupChatsByDate(chats:readonly ChatSummary[],now=Date.now()):readonly {label:string;chats:ChatSummary[]}[]{
 const groups:{label:string;chats:ChatSummary[]}[]=[
  {label:'Today',chats:[]},
  {label:'Previous 7 days',chats:[]},
  {label:'Older',chats:[]},
 ];
 const today=startOfDay(now);
 for(const chat of chats){
  const stamp=new Date(chat.updated).getTime();
  const days=Number.isFinite(stamp)?Math.round((today-startOfDay(stamp))/DAY_MS):Infinity;
  const group=days<=0?groups[0]:days<=7?groups[1]:groups[2];
  group.chats.push(chat);
 }
 return groups.filter(group=>group.chats.length>0);
}

/** Case-insensitive search across the title and every message's text. Empty query returns the list unchanged. */
export function filterSavedChats<T extends ChatSummary>(chats:readonly T[],query:string):T[]{
 const needle=query.trim().toLowerCase();
 if(!needle)return [...chats];
 return chats.filter(chat=>chat.title.toLowerCase().includes(needle)||chat.messages.some(message=>message.content.toLowerCase().includes(needle)||message.display?.toLowerCase().includes(needle)));
}

type TitleMessage={role:string;content:string;display?:string};
export function firstChatRequest(messages:readonly TitleMessage[]){
 const user=messages.find(m=>m.role==='user');
 return user?.display?.trim()||user?.content.trim()||'';
}
function plainTitle(value:string){
 return value.slice(0,2000).replace(/<\/?[a-z][^<>]*>/gi,' ').replace(/!?\[\[([^\]]+)\]\]/g,(_,link:string)=>link.split('|').at(-1)??link)
  .replace(/!?\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/[*`~[\]]/g,'').replace(/_+/g,' ')
  .replace(/^\s*[#>/-]+\s*/gm,'').replace(/#+/g,'').replace(/\s+/g,' ').replace(/^[\s"'“‘]+|[\s"'”’]+$/g,'')
  .replace(/^(?:title|user|assistant|request|reply)\s*:\s*/i,'').replace(/^[“"'‘]+/,'');
}
function topic(value:string){
 return plainTitle(value).replace(/^(?:(?:hi|hello|hey|sure|of course|i am owla butler|i['’]m owla butler|please|(?:can|could|would) you)\b[\s,.!?:–—-]*)+/i,'')
  .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
}
const DANGLING_TITLE_WORD=/^(?:a|an|the|and|or|but|of|to|in|on|at|for|with|by|from|into|about|as|my|your|this|that|der|die|das|den|dem|des|ein|eine|einen|einem|einer|und|oder|aber|mit|von|zu|zum|zur|im|am|an|auf|für|aus|bei|mein|meine|dein|deine)$/i;
/** `keepsCase` says which words are written as they stand; the others are lower-cased, because title models like Title Case. */
function sentenceTitle(text:string,keepsCase:(word:string)=>boolean){
 const words=text.split(' ').filter(word=>/[\p{L}\p{N}]/u.test(word)).slice(0,6);
 while(words.length>1&&words.join(' ').length>48)words.pop();
 // A cut title must not end on a dangling article, conjunction or preposition ("…budget and the").
 while(words.length>3&&DANGLING_TITLE_WORD.test(words.at(-1)!.replace(/[^\p{L}]+$/u,'')))words.pop();
 if(words.length<3)return '';
 const title=words.map((word,i)=>{
  if(/^owla$/i.test(word))return 'OWLA';
  if(i&&/^owla$/i.test(words[i-1])&&/^butler$/i.test(word))return 'Butler';
  if(/^[A-Z]{2,4}$/.test(word)&&/[a-z]/.test(text))return word;
  return /[a-z][A-Z]/.test(word)||keepsCase(word)?word:word.toLowerCase();
 }).join(' ').replace(/[^\p{L}\p{N}]+$/u,'');
 const result=title.charAt(0).toUpperCase()+title.slice(1);
 return result.length<=48?result:'';
}
/** The first sentence when it alone makes a title ("Who are you? Answer briefly." → "Who are you"). */
function firstSentence(value:string){
 const first=value.split(/(?<=[.?!])\s+/)[0]??value;
 return first.split(' ').filter(Boolean).length>=3?first:value;
}
export function autoChatTitle(messages:readonly TitleMessage[]):string{
 const text=topic(firstSentence(plainTitle(firstChatRequest(messages))));
 if(!text)return 'New chat discussion';
 if(/^summarize$/i.test(text))return 'Summarize this note';
 const count=text.split(' ').length;
 // The user's own spelling: names and German nouns keep their capital, a message typed in capitals does not.
 // Behind "About", the first word's capital is only the start of the message.
 const own=/\p{Ll}/u.test(text),start=count<=2?text.split(' ')[0]:'';
 return sentenceTitle((count===1?'Discussion about ':count===2?'About ':'')+text,word=>own&&word!==start)||'New chat discussion';
}
const TITLE_STOPWORDS=new Set(['the','and','for','with','from','into','about','that','this','what','which','how','why','when','where','who','your','you','are','was','were','can','could','would','should','will','please','make','give','tell','show','need','want','some','any','all','new','der','die','das','und','oder','mit','von','für','wie','ist','sind','bitte','eine','einen','einer']);
// Words a title may add without the chat using them: they frame the topic and name nothing in it.
const TITLE_FRAMING=new Set(['overview','summary','question','questions','help','discussion','guide','idea','ideas','tip','tips','review','chat','request','topic','info','information','detail','details','explanation','analysis','basics','breakdown','comparison','options','steps','note','notes','übersicht','zusammenfassung','frage','fragen','hilfe','idee','ideen','tipps','erklärung','analyse','vergleich','notiz','notizen']);
const TITLE_SUFFIXES=['ations','ation','ings','ing','ies','ied','ers','er','es','ed','ly','s','e','y'];
/** A light stem, so "costs", "pricing" and "planning" match "cost", "price" and "plan" but "costume" does not match "cost". */
function titleStem(word:string){
 if(isNumber(word))return word;
 const suffix=TITLE_SUFFIXES.find(end=>word.endsWith(end)&&word.length-end.length>=3);
 const stem=suffix?word.slice(0,-suffix.length):word;
 return /([^aeiou])\1$/.test(stem)&&stem.length>3?stem.slice(0,-1):stem;
}
const foldTitle=(text:string)=>text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'');
const titleWords=(text:string)=>foldTitle(plainTitle(text)).match(/[\p{L}\p{N}]+/gu)??[];
const TITLE_IGNORED=new Set([...TITLE_STOPWORDS,...TITLE_FRAMING].map(foldTitle));
const isNumber=(word:string)=>/^\p{N}+$/u.test(word);
/**
 * Whether a suggested title names what the chat is about. The title model can invent a topic ("Monthly
 * subscription price" for "What does the plan cost in total?"), and one shared word is not enough ("Monthly plan
 * subscription price"). So every number in the title must occur in the chat, and most of its content words (stop words and
 * framing words like "overview" aside) must match a word of the request or the reply.
 */
export function titleMatchesChat(title:string,user:string,reply:string){
 const source=[...titleWords(user),...titleWords(reply)];
 const numbers=new Set(source.filter(isNumber)),known=new Set(source.map(titleStem));
 const words=titleWords(title);
 if(words.some(word=>isNumber(word)&&!numbers.has(word)))return false;
 const content=words.filter(word=>!isNumber(word)&&word.length>=3&&!TITLE_IGNORED.has(word));
 if(!content.length)return false;
 const grounded=content.filter(word=>known.has(titleStem(word))).length;
 return grounded*2>content.length;
}
export function suggestedChatTitle(value:string,user:string,reply:string){
 const line=value.trim().split('\n')[0],text=topic(line);
 // A model that answered the request instead of titling it speaks in the first person.
 if(/^(?:i|i['’]m|i am|as an ai|my name|we)\b/i.test(text))return '';
 if(!text||/^owla(?: butler)?$/i.test(text)||(/\bowla butler\b/i.test(plainTitle(line))&&!/\bowla butler\b/i.test(plainTitle(user))))return '';
 // A capital the chat itself uses inside a sentence is a name or a German noun, not Title Case.
 const names=new Set(Array.from((plainTitle(user)+'\n'+plainTitle(reply)).matchAll(/(?<=[\p{L}\p{N},;)] )\p{Lu}\p{Ll}[\p{L}\p{N}-]*/gu),match=>match[0]));
 const title=sentenceTitle(text,word=>names.has(word.replace(/[^\p{L}\p{N}]+$/u,'')));
 if(!title)return '';
 if(!titleMatchesChat(title,user,reply))return '';
 const key=title.toLowerCase();
 return plainTitle(reply).toLowerCase().includes(key)&&!plainTitle(user).toLowerCase().includes(key)?'':title;
}

const MAX_MENTION_QUERY=60;

/** The @-mention being typed at the caret, allowing single spaces up to 60 characters until a newline or double space. */
export function mentionQueryAt(text:string,caret:number):{start:number;end:number;query:string}|null{
 if(caret<0||caret>text.length)return null;
 let end=caret;
 while(end<text.length&&!/\s/.test(text[end]))end++;
 let start=-1;
 for(let i=caret-1;i>=0;i--){
  const ch=text[i];
  if(/\s/.test(ch)&&ch!==' ')break;
  if(ch===' '&&text[i+1]===' ')break;
  if(ch==='@'){start=i;break;}
  if(end-i>MAX_MENTION_QUERY)break;
 }
 if(start===-1)return null;
 if(start>0&&/[\p{L}\p{N}_]/u.test(text[start-1]))return null;
 const query=text.slice(start+1,end);
 if(query.length>MAX_MENTION_QUERY||query.startsWith(' ')||query.includes('  ')||/[^\S ]/.test(query))return null;
 return {start,end,query};
}

/** Subsequence distance between a query and a target; -1 when the query is not a subsequence. */
function subsequence(query:string,target:string):number{
 let at=0,gaps=0,last=-1;
 for(const char of query){
  const found=target.indexOf(char,at);
  if(found===-1)return -1;
  if(last!==-1&&found!==last+1)gaps++;
  last=found;at=found+1;
 }
 return gaps;
}

/** Higher is better. Path segments count separately so matching a file name beats scanning a long path. */
export function mentionScore(query:string,target:string):number{
 const q=query.toLowerCase();
 if(!q)return 1;
 const base=target.slice(target.lastIndexOf('/')+1).toLowerCase();
 let best=0;
 for(const candidate of [target.toLowerCase(),base]){
  if(candidate===q)best=Math.max(best,1000);
  else if(candidate.startsWith(q))best=Math.max(best,900-q.length);
  else if(candidate.includes(q))best=Math.max(best,800);
  else {
   const gaps=subsequence(q,candidate);
   if(gaps!==-1)best=Math.max(best,600-gaps*10);
  }
 }
 return best;
}

export interface MentionMatch{path:string;isFolder:boolean;score:number}

/**
 * Vault notes and folders matching the text after @. Notes come first, then
 * folders, up to limit rows; the remaining slots are filled from folders when
 * fewer notes match. `allowed` is asked in list order and only until the list
 * is full, because it touches the disk.
 */
export function mentionMatches(notes:readonly string[],folders:readonly string[],query:string,limit=20,allowed:(match:MentionMatch)=>boolean=()=>true):MentionMatch[]{
 const found:MentionMatch[]=[];
 for(const [paths,isFolder] of [[notes,false],[folders,true]] as const){
  if(found.length>=limit)break;
  const ranked=paths
   .map(path=>({path,isFolder,score:mentionScore(query,path)}))
   .filter(match=>match.score>0)
   .sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path));
  for(const match of ranked){
   if(found.length>=limit)break;
   if(allowed(match))found.push(match);
  }
 }
 return found;
}

export interface ToolCallGroup{name:string;count:number}

/** Groups tool calls by name in first-use order so repeated calls can be summarised. */
export function groupToolCalls(entries:readonly {name:string}[]):ToolCallGroup[]{
 const groups:ToolCallGroup[]=[];
 const positions=new Map<string,number>();
 for(const entry of entries){
  const name=cleanToolName(entry.name),existing=positions.get(name);
  if(existing===undefined){
   positions.set(name,groups.length);
   groups.push({name,count:1});
  }else groups[existing].count++;
 }
 return groups;
}

/** Normalize provider prefixes before grouping and labeling tools. */
export function cleanToolName(name:string):string{
 return name.trim().replace(/^mcp__[a-z0-9-]+__/i,'').replace(/^owla[_-]/i,'');
}

const TOOL_LABELS:Record<string,string>={search_vault:'Searched the vault',read_note:'Read a note',list_vault_paths:'Listed vault paths',search_images:'Searched for images',read_pdf:'Read a PDF',read_attachment:'Read an attachment'};

/** A readable label for a tool call group: no mcp__owla__ prefix, a count when it repeats. */
export function toolSummaryLabel(name:string,count:number):string{
 const clean=cleanToolName(name),label=TOOL_LABELS[clean]??(()=>{const plain=clean.replace(/_+/g,' ');return plain.charAt(0).toUpperCase()+plain.slice(1);})();
 return label+(count>1?' ×'+count:'');
}

/** True for the generic "Using other…" / "Using mcp__owla__…" lines that say nothing the tool label does not. */
export function isNoiseActivity(message:string):boolean{
 return /^Using\b.*…?$/.test(message.trim());
}

/** Whole seconds spent before the first text, or until the reply ended when it never streamed text. */
export function thoughtSeconds(startMs:number,firstTextAtMs:number|undefined,endMs=Date.now()):number{
 const end=firstTextAtMs??endMs;
 if(!Number.isFinite(startMs)||!Number.isFinite(end))return 0;
 return Math.max(0,Math.floor((end-startMs)/1000));
}

/** A stable, second-level label for the working state of a streamed reply. */
export function formatElapsedLabel(elapsedMs:number,hasText:boolean,silentMs=0):string{
 const seconds=Number.isFinite(elapsedMs)?Math.max(0,Math.floor(elapsedMs/1000)):0;
 return (hasText?'Writing':'Thinking')+' · '+seconds+' s'+(silentMs>=SILENCE_NOTICE_MS?' · nothing new for '+Math.floor(silentMs/60_000)+' min':'');
}

/**
 * How long a reply may show nothing new before its status line says so. Models
 * can think for a minute or two without any output, so this is well above that.
 */
export const SILENCE_NOTICE_MS=3*60_000;
/** Time since a reply last showed text, activity or a tool call. A running tool, such as an open question card, is not silence. */
export class ReplySilence{
 private last:number;private tools=0;
 constructor(private readonly now:()=>number=Date.now){this.last=now();}
 sign(){this.last=this.now();}
 toolStarted(){this.tools++;}
 toolEnded(){this.tools--;this.sign();}
 ms(){return this.tools>0?0:this.now()-this.last;}
}

/** Whether the feed is close enough to its latest message to follow a stream. */
export function isNearBottom(scrollTop:number,scrollHeight:number,clientHeight:number,threshold=120):boolean{
 return scrollHeight-clientHeight-scrollTop<=Math.max(0,threshold);
}

/**
 * Scroll position after a layout change in a reply. A reader who follows the latest message stays pinned to the
 * bottom; anyone else keeps the anchor (the reply text) where it was on screen, so text above or below it that
 * appears or collapses does not move what they are reading. Tops are viewport offsets measured before and after.
 */
export function anchoredScrollTop(follow:boolean,scrollTop:number,scrollHeight:number,clientHeight:number,anchorTopBefore:number,anchorTopAfter:number):number{
 const max=Math.max(0,scrollHeight-clientHeight);
 if(follow)return max;
 const shift=Number.isFinite(anchorTopBefore)&&Number.isFinite(anchorTopAfter)?anchorTopAfter-anchorTopBefore:0;
 return Math.min(max,Math.max(0,scrollTop+shift));
}

/**
 * Shortens a vault path to fit within maxLength while always keeping the file (or final folder) name intact.
 * Leading folder segments collapse to "…/" first; if even the parent folder plus name does not fit, returns "…/" + name.
 */
export function shortenPath(path:string,maxLength=32):string{
 const normalized=path.replace(/\\/g,'/').replace(/^\/+|\/+$/g,'');
 if(!normalized)return '';
 const parts=normalized.split('/').filter(Boolean);
 if(parts.length<=1)return parts[0]??'';
 const joined=parts.join('/');
 if(joined.length<=maxLength)return joined;
 const name=parts[parts.length-1];
 let shown=name;
 for(let index=parts.length-2;index>=1;index--){
  const candidate=parts[index]+'/'+shown;
  if(('…/'+candidate).length>maxLength)break;
  shown=candidate;
 }
 return '…/'+shown;
}

/**
 * Splits a vault path into its visible file/folder name and a shortened parent folder (empty at the vault root).
 * Keeps the deepest folder segments that fit in maxFolderLength, always keeping at least the immediate parent
 * so the UI can ellipsize it cleanly while leaving the file name untouched.
 */
export function splitDisplayPath(path:string,maxFolderLength=24):{name:string;folder:string}{
 const normalized=path.replace(/\\/g,'/').replace(/^\/+|\/+$/g,'');
 if(!normalized)return {name:'',folder:''};
 const parts=normalized.split('/').filter(Boolean);
 const name=parts.pop()??'';
 if(!parts.length)return {name,folder:''};
 const full=parts.join('/');
 if(full.length<=maxFolderLength)return {name,folder:full};
 let shown=parts[parts.length-1];
 for(let index=parts.length-2;index>=1;index--){
  const candidate=parts[index]+'/'+shown;
  if(('…/'+candidate).length>maxFolderLength)break;
  shown=candidate;
 }
 return {name,folder:parts.length===1?shown:'…/'+shown};
}

/** Drop the edited user message and every later turn, leaving earlier history intact. */
export function truncateHistoryForEdit<T>(history:readonly T[],userIndex:number):T[]{
 if(!Number.isInteger(userIndex)||userIndex<0||userIndex>=history.length)return [...history];
 return history.slice(0,userIndex);
}

/** Drop the previous user message, its assistant reply and every later turn. */
export function truncateHistoryForRetry<T extends ChatRoleMessage>(history:readonly T[],assistantIndex:number):T[]{
 if(!Number.isInteger(assistantIndex)||assistantIndex<0||assistantIndex>=history.length||history[assistantIndex].role!=='assistant')return [...history];
 for(let index=assistantIndex-1;index>=0;index--)if(history[index].role==='user')return history.slice(0,index);
 return [...history];
}
// Keep the oldest burst's deadline even as more deltas arrive.
export function streamWordCount(words:number,elapsed:number,remaining:number){
 if(remaining<=0)return words;
 return Math.min(words,Math.floor(elapsed*Math.max(1/32,words/(remaining+elapsed))));
}

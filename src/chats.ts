import {record,list} from './validation';
import {mkdirSync,writeFileSync,readdirSync,readFileSync,renameSync,unlinkSync,statSync} from 'node:fs';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import type {WordDiff} from './change-cards';
import {filterSavedChats} from './chat-ui';
import {retryLocked} from './fs-retry';
export const MAX_CHAT_TITLE_LENGTH=80;
export const MAX_CHAT_MESSAGES=200;
const MAX_MESSAGE_CHARS=50_000,MAX_CHAT_BYTES=2_000_000;
const chatCache=new Map<string,{mtimeMs:number;size:number;chat:SavedChat}>();
export type AttachmentRef={kind:'note'|'folder'|'image'|'pdf'|'selection';path?:string;name:string;page?:number};
type Hunk={removed:string;added:string};
export type EditRecord={path:string;status:'accepted'|'declined'|'pending'|'undone'|'created'|'deleted';summary?:string;diff?:Hunk[]};
type StoredMessage={role:string;content:string;display?:string;sourcePath?:string;attachments?:AttachmentRef[];edits?:EditRecord[]};
export type SavedMessage=StoredMessage&{role:'user'|'assistant'};
export type SavedChat={version:2;id:string;title:string;created:string;updated:string;messages:SavedMessage[];autoSaved?:boolean;truncated?:boolean};

export function archiveDiff(diff:WordDiff|null):Hunk[]{
 const hunks:Hunk[]=[];
 for(const block of diff?.blocks??[]){
  if(block.kind!=='change')continue;
  let current:Hunk|undefined;
  for(const part of block.parts){
   if(part.type==='same'){current=undefined;continue;}
   if(!current){
    if(hunks.length===20)return hunks;
    current={removed:'',added:''};hunks.push(current);
   }
   const side=part.type==='add'?'added':'removed';
   current[side]=(current[side]+part.text).slice(0,400);
  }
 }
 return hunks;
}
// Whitelist fields on both save and load. Never spread a live attachment or proposal into the archive.
function attachment(value:unknown):AttachmentRef[]{
 const {kind,path,name,page}=record(value);
 if(typeof name!=='string'||(kind!=='note'&&kind!=='folder'&&kind!=='image'&&kind!=='pdf'&&kind!=='selection'))return [];
 const ref:AttachmentRef={kind,name:name.slice(0,255)};
 if(typeof path==='string'&&path&&path.length<=4096)ref.path=path;
 if(typeof page==='number'&&Number.isSafeInteger(page)&&page>0)ref.page=page;
 return [ref];
}
function editRecord(value:unknown):EditRecord[]{
 const {path,status,summary,diff}=record(value);
 if(typeof path!=='string'||!path||path.length>4096||(status!=='accepted'&&status!=='declined'&&status!=='pending'&&status!=='undone'&&status!=='created'&&status!=='deleted'))return [];
 const edit:EditRecord={path,status};
 if(typeof summary==='string')edit.summary=summary.slice(0,400);
 const hunks=list(diff).slice(0,20).flatMap(item=>{
  const {removed,added}=record(item);
  return typeof removed==='string'&&typeof added==='string'?[{removed:removed.slice(0,400),added:added.slice(0,400)}]:[];
 });
 if(hunks.length)edit.diff=hunks;
 return [edit];
}
/** One message of a saved chat, rejecting anything the format cannot represent. */
function parseMessage(value:unknown):SavedMessage|null{
 const {role,content,display,sourcePath,attachments,edits}=record(value);
 if((role!=='user'&&role!=='assistant')||typeof content!=='string'||content.length>MAX_MESSAGE_CHARS)return null;
 const message:SavedMessage={role,content};
 if(role==='user'&&typeof display==='string'&&display.length<=MAX_MESSAGE_CHARS)message.display=display;
 if(role==='assistant'&&typeof sourcePath==='string'&&sourcePath.length<=1024)message.sourcePath=sourcePath;
 const refs=role==='user'?list(attachments).flatMap(attachment):[];
 const cards=role==='assistant'?list(edits).flatMap(editRecord):[];
 if(refs.length)message.attachments=refs;
 if(cards.length)message.edits=cards;
 return message;
}
function cleanTitle(title:string){return title.trim().replace(/\p{Cc}/gu,' ').slice(0,MAX_CHAT_TITLE_LENGTH);}
/** Reads and validates one chat file; a damaged file is not a chat. */
function parseChat(file:string,data:unknown):SavedChat|null{
 const source=record(data);
 if(source.version!==undefined&&source.version!==1&&source.version!==2)return null;
 const {id,title,created,messages}=source;
 if(typeof id!=='string'||id+'.json'!==file||typeof title!=='string'||typeof created!=='string'||!Array.isArray(messages))return null;
 const raw=list(messages);
 if(raw.length>MAX_CHAT_MESSAGES)return null;
 const parsed:SavedMessage[]=[];
 for(const value of raw){
  const message=parseMessage(value);
  if(!message)return null;
  parsed.push(message);
 }
  return {version:2,id,title,created,updated:typeof source.updated==='string'?source.updated:created,messages:parsed,...(source.truncated===true?{truncated:true}:{}),...(source.autoSaved===true?{autoSaved:true}:{})};
}
function normalizeMessages(messages:readonly StoredMessage[]):Pick<SavedChat,'messages'|'truncated'>{
 const plain=messages.filter(m=>m.role==='user'||m.role==='assistant');
 let truncated=plain.length>MAX_CHAT_MESSAGES;
 const kept=plain.slice(-MAX_CHAT_MESSAGES).map(m=>{
  if(m.content.length>MAX_MESSAGE_CHARS||(m.role==='user'&&m.display&&m.display.length>MAX_MESSAGE_CHARS))truncated=true;
  return parseMessage({...m,content:m.content.slice(0,MAX_MESSAGE_CHARS),display:m.display?.slice(0,MAX_MESSAGE_CHARS)})!;
 });
 return {messages:kept,...(truncated?{truncated:true}:{})};
}
/** Count UTF-8 bytes including JSON escaping so a save can always be reopened. */
function serializeChat(chat:SavedChat){
 const json=JSON.stringify(chat);
 if(Buffer.byteLength(json)<=MAX_CHAT_BYTES)return json;
 chat.truncated=true;
 let remaining=Buffer.byteLength(JSON.stringify(chat));
 for(const message of chat.messages)for(const edit of message.edits??[]){
  while(edit.diff?.length){
   remaining-=Buffer.byteLength(JSON.stringify(edit.diff.shift()))+(edit.diff.length?1:0);
   if(!edit.diff.length){delete edit.diff;remaining-=Buffer.byteLength(',"diff":[]');}
   if(remaining<=MAX_CHAT_BYTES)return JSON.stringify(chat);
  }
 }
 let bytes=Buffer.byteLength(JSON.stringify({...chat,messages:[]}));
 let start=chat.messages.length;
 while(start>0){
  bytes+=Buffer.byteLength(JSON.stringify(chat.messages[start-1]))+(start<chat.messages.length?1:0);
  if(bytes>MAX_CHAT_BYTES)break;
  start--;
 }
 if(start===chat.messages.length)throw Error('This chat is too large to save.');
 chat.messages=chat.messages.slice(start);
 return JSON.stringify(chat);
}
function cacheChat(path:string,{mtimeMs,size}:{mtimeMs:number;size:number},chat:SavedChat){
 chatCache.set(path,{mtimeMs,size,chat});
 // Bound retained data even across externally deleted files and different roots.
 if(chatCache.size>100)chatCache.delete(chatCache.keys().next().value as string);
}
export class ChatStore{
 constructor(private root:string,private readonly maxReads=100,private readonly readText=(path:string)=>readFileSync(path,'utf8')){}
 private folder(){return join(this.root,'saved-chats');}
 private load(path:string,file:string,stat:{mtimeMs:number;size:number}):SavedChat|null{
  const cached=chatCache.get(path);
  if(cached&&cached.mtimeMs===stat.mtimeMs&&cached.size===stat.size)return cached.chat;
  chatCache.delete(path);
  const chat=parseChat(file,JSON.parse(this.readText(path)));
  if(chat)cacheChat(path,stat,chat);
  return chat;
 }
 /** Reads one chat by id, or null when it is missing, damaged or too large. */
 private read(id:string):SavedChat|null{
  if(!/^[a-f0-9-]{36}$/.test(id))return null;
  try{
   const file=id+'.json',path=join(this.folder(),file),stat=statSync(path);
   return stat.size>MAX_CHAT_BYTES?null:this.load(path,file,stat);
  }catch{return null;}
 }
 private write(chat:SavedChat){
  mkdirSync(this.folder(),{recursive:true,mode:0o700});
  const target=join(this.folder(),chat.id+'.json'),temp=target+'.tmp';
  try{
   writeFileSync(temp,serializeChat(chat),{mode:0o600,flag:'wx'});
   const stat=statSync(temp);
   retryLocked(()=>renameSync(temp,target));
   const parsed=parseChat(chat.id+'.json',chat);
   if(parsed)cacheChat(target,stat,parsed);
  }
  finally{try{retryLocked(()=>unlinkSync(temp));}catch{/* Already renamed or no temporary file was created. */}}
 }
 list():SavedChat[]{
  let files:string[];try{files=readdirSync(this.folder());}catch(e){if(record(e).code==='ENOENT')return [];throw e;}
  const chats:SavedChat[]=[];let reads=0;
  for(const file of files.filter(f=>/^[a-f0-9-]{36}\.json$/.test(f))){try{
   const path=join(this.folder(),file),stat=statSync(path);if(stat.size>MAX_CHAT_BYTES)continue;
   // A damaged folder can hold far more candidates than the 20 chats OWLA
   // keeps; bound how many files one list call reads into memory. Oversized
   // files are skipped by stat first, so they never spend this budget.
   if(reads>=this.maxReads)break;reads++;
   const chat=this.load(path,file,stat);
   if(chat)chats.push(chat);
  }catch{/* Ignore malformed or unavailable saved chats without blocking the rest. */}}
   return chats.sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,20).map(chat=>({...chat,messages:chat.messages.map(m=>parseMessage(m)!)}));
  }
  private buildChat(title:string,messages:readonly StoredMessage[],autoSaved:boolean):SavedChat{
   const created=new Date().toISOString();
   const chat:SavedChat={version:2,id:randomUUID(),title:cleanTitle(title)||'Untitled chat',created,updated:created,...normalizeMessages(messages)};
   if(autoSaved)chat.autoSaved=true;
  return chat;
 }
 save(title:string,messages:StoredMessage[]):SavedChat{
  const chat=this.buildChat(title,messages,false);
  if(this.list().length>=20)throw Error('You have 20 saved chats. Delete an unwanted saved chat before saving another.');
  if(!chat.messages.length)throw Error('Send a message before saving this chat.');
  this.write(chat);
  return chat;
 }
 /**
  * Saves the conversation the user is chatting in, creating the chat on the
  * first turn and updating it afterwards. An auto-saved chat keeps the title
  * it was created with unless its first exchange is replaced. When the
  * 20-chat cap is reached, the oldest auto-saved chat is dropped, never a
  * renamed or manually saved one (those carry no autoSaved flag).
  */
 saveAuto(title:string,messages:StoredMessage[],currentId:string|null=null,editedFirst=false):{chat:SavedChat;isNew:boolean}{
  const existing=currentId?this.read(currentId):null;
  if(existing){
    const chat:SavedChat={...existing,updated:new Date().toISOString(),...normalizeMessages(messages),title:editedFirst&&existing.autoSaved?(cleanTitle(title)||'Untitled chat'):existing.title};
   if(!chat.truncated)delete chat.truncated;
   this.write(chat);
   return {chat,isNew:false};
  }
  const chat=this.buildChat(title,messages,true);
  if(!chat.messages.length)throw Error('Send a message before saving this chat.');
  const stored=this.list();
  if(stored.length>=20){
   const oldest=stored.slice().reverse().find(candidate=>candidate.autoSaved===true&&candidate.id!==currentId);
   if(!oldest)throw Error('You have 20 saved chats. Delete an unwanted saved chat before saving another.');
   this.remove(oldest.id);
  }
  this.write(chat);
  return {chat,isNew:true};
 }
 /** Renames a saved chat in place, keeping its id, creation time and messages. */
 rename(id:string,title:string,automatic=false):SavedChat{
  if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid saved chat.');
  const existing=this.read(id);
  if(!existing)throw Error('Saved chat not found.');
  if(automatic&&!existing.autoSaved)return existing;
  const clean=cleanTitle(title);
  if(!clean)throw Error('Enter a chat name.');
  // An automatic title (Smart Assist) keeps the chat evictable; a user rename protects it.
  const chat:SavedChat={...existing,updated:new Date().toISOString(),messages:existing.messages.map(m=>parseMessage(m)!),title:clean,autoSaved:automatic&&existing.autoSaved===true};
  this.write(chat);
  return chat;
 }
 /** Case-insensitive search across titles and message text; the list stays newest first. */
 search(query:string):SavedChat[]{
  return filterSavedChats(this.list(),query);
 }
 remove(id:string){if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid saved chat.');const path=join(this.folder(),id+'.json');retryLocked(()=>unlinkSync(path));chatCache.delete(path);}
}
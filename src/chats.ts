import {record,list} from './validation';
import {mkdirSync,writeFileSync,readdirSync,readFileSync,renameSync,rmSync,unlinkSync,statSync,lstatSync} from 'node:fs';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import type {WordDiff} from './change-cards';
import {filterSavedChats,type ChatSummary} from './chat-ui';
import {CHAT_RETENTION_DAYS} from './core';
import {retryLocked} from './fs-retry';
import {isAcceptedEditId} from './recovery';
import {decodeAskRecord,type AskRecord} from './ask-user';
export type {AskRecord};
export const MAX_CHAT_TITLE_LENGTH=80;
export const MAX_CHAT_MESSAGES=200;
/** How many chats history keeps. Every chat is one file, so the limit bounds the folder and the list, not a single read. */
export const MAX_SAVED_CHATS=500;
const MAX_MESSAGE_CHARS=50_000,MAX_CHAT_BYTES=2_000_000,MAX_CACHED_BYTES=24_000_000;
type FileStamp={mtimeMs:number;size:number};
type ChatEntry=Omit<SavedChat,'messages'>;
/** Titles and dates of every chat file seen, so listing hundreds of chats only checks whether each file changed. */
const chatIndex=new Map<string,FileStamp&{entry:ChatEntry}>();
/** Whole chats, up to a fixed amount of text; the rest is read again when it is opened or searched. */
const chatCache=new Map<string,FileStamp&{chat:SavedChat}>();
let cachedBytes=0;
export type AttachmentRef={kind:'note'|'folder'|'image'|'pdf'|'selection';path?:string;name:string;page?:number};
type Hunk={removed:string;added:string};
export type EditRecord={path:string;status:'accepted'|'declined'|'pending'|'undone'|'created'|'deleted'|'stale';summary?:string;diff?:Hunk[];/** The recovery record that can still undo this accepted edit. */undo?:string};
type StoredMessage={role:string;content:string;display?:string;sourcePath?:string;attachments?:AttachmentRef[];edits?:EditRecord[];questions?:AskRecord[]};
export type SavedMessage=StoredMessage&{role:'user'|'assistant'};
export type SavedChat={version:2;lastMessageAt:string;id:string;title:string;created:string;updated:string;messages:SavedMessage[];autoSaved?:boolean;truncated?:boolean};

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
 const {path,status,summary,diff,undo}=record(value);
 if(typeof path!=='string'||!path||path.length>4096||(status!=='accepted'&&status!=='declined'&&status!=='pending'&&status!=='undone'&&status!=='created'&&status!=='deleted'&&status!=='stale'))return [];
 const edit:EditRecord={path,status};
 if(typeof summary==='string')edit.summary=summary.slice(0,400);
 const hunks=list(diff).slice(0,20).flatMap(item=>{
  const {removed,added}=record(item);
  return typeof removed==='string'&&typeof added==='string'?[{removed:removed.slice(0,400),added:added.slice(0,400)}]:[];
 });
 if(hunks.length)edit.diff=hunks;
 if(status==='accepted'&&isAcceptedEditId(undo))edit.undo=undo;
 return [edit];
}
function askRecord(value:unknown):AskRecord[]{
 const decoded=decodeAskRecord(value);
 return decoded?[decoded]:[];
}
/** One message of a saved chat, rejecting anything the format cannot represent. */
function parseMessage(value:unknown):SavedMessage|null{
 const {role,content,display,sourcePath,attachments,edits,questions}=record(value);
 if((role!=='user'&&role!=='assistant')||typeof content!=='string'||content.length>MAX_MESSAGE_CHARS)return null;
 const message:SavedMessage={role,content};
 if(role==='user'&&typeof display==='string'&&display.length<=MAX_MESSAGE_CHARS)message.display=display;
 if(role==='assistant'&&typeof sourcePath==='string'&&sourcePath.length<=1024)message.sourcePath=sourcePath;
 const refs=role==='user'?list(attachments).flatMap(attachment):[];
 const cards=role==='assistant'?list(edits).flatMap(editRecord):[];
 const asked=role==='assistant'?list(questions).flatMap(askRecord):[];
 if(refs.length)message.attachments=refs;
 if(cards.length)message.edits=cards;
 if(asked.length)message.questions=asked;
 return message;
}
function cleanTitle(title:string){return title.trim().replace(/\p{Cc}/gu,' ').slice(0,MAX_CHAT_TITLE_LENGTH);}
function messageTime(source:Record<string,unknown>,mtimeMs:number){
 for(const value of [source.lastMessageAt,source.updated,source.created]){
  if(typeof value==='string'&&Number.isFinite(Date.parse(value)))return new Date(value).toISOString();
 }
 return Number.isFinite(new Date(mtimeMs).getTime())?new Date(mtimeMs).toISOString():undefined;
}
/** Reads and validates one chat file; a damaged file is not a chat. */
function parseChat(file:string,data:unknown,lastMessageAt:string):SavedChat|null{
 const source=record(data);
 if(source.version!==undefined&&source.version!==1&&source.version!==2)return null;
 const {id,title,created,messages}=source;
 if(typeof id!=='string'||id+'.json'!==file||typeof title!=='string'||!Array.isArray(messages))return null;
 const raw=list(messages);
 if(raw.length>MAX_CHAT_MESSAGES)return null;
 const parsed:SavedMessage[]=[];
 for(const value of raw){
  const message=parseMessage(value);
  if(!message)return null;
  parsed.push(message);
 }
  return {version:2,id,title,lastMessageAt,created:typeof created==='string'?created:lastMessageAt,updated:typeof source.updated==='string'?source.updated:typeof created==='string'?created:lastMessageAt,messages:parsed,...(source.truncated===true?{truncated:true}:{}),...(source.autoSaved===true?{autoSaved:true}:{})};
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
function forgetText(path:string){
 const cached=chatCache.get(path);
 if(cached){cachedBytes-=cached.size;chatCache.delete(path);}
}
function forgetChat(path:string){forgetText(path);chatIndex.delete(path);}
/** `replace` makes room for a chat just written. A chat that was only read never pushes others out, or going through a long history would keep nothing. */
function cacheChat(path:string,{mtimeMs,size}:FileStamp,chat:SavedChat,replace=false){
 forgetText(path);
 const entry:ChatEntry={version:chat.version,id:chat.id,title:chat.title,lastMessageAt:chat.lastMessageAt,created:chat.created,updated:chat.updated,truncated:chat.truncated,autoSaved:chat.autoSaved};
 chatIndex.set(path,{mtimeMs,size,entry});
 while(replace&&chatCache.size&&cachedBytes+size>MAX_CACHED_BYTES)forgetText(chatCache.keys().next().value as string);
 if(cachedBytes+size>MAX_CACHED_BYTES)return;
 chatCache.set(path,{mtimeMs,size,chat});cachedBytes+=size;
}
const isChatFile=(file:string)=>/^[a-f0-9-]{36}\.json$/.test(file);
/** Every place is taken by chats the user saved or renamed. */
export class ChatHistoryFullError extends Error{
 constructor(limit:number){super('This chat is not being saved. You have '+limit+' saved chats, and OWLA never drops the ones you saved or renamed. Delete one in Chat history to make room.');}
}
export class ChatStore{
 constructor(private root:string,private readonly maxReads=MAX_SAVED_CHATS*2,private readonly readText=(path:string)=>readFileSync(path,'utf8'),private readonly limit=MAX_SAVED_CHATS){}
 private folder(){return join(this.root,'saved-chats');}
 private load(path:string,file:string,stat:{mtimeMs:number;size:number}):SavedChat|null{
  const cached=chatCache.get(path);
  if(cached&&cached.mtimeMs===stat.mtimeMs&&cached.size===stat.size)return cached.chat;
  forgetChat(path);
  const data=record(JSON.parse(this.readText(path))),time=messageTime(data,stat.mtimeMs);
  const chat=parseChat(file,data,time??new Date().toISOString());
  if(chat&&!time){this.write(chat);return chat;}
  if(chat)cacheChat(path,stat,chat);
  return chat;
 }
 /** Title and dates of one chat file, read only when the file is new or changed. */
 private entry(path:string,file:string,stat:{mtimeMs:number;size:number}):ChatEntry|null{
  const known=chatIndex.get(path);
  if(known&&known.mtimeMs===stat.mtimeMs&&known.size===stat.size)return known.entry;
  return this.load(path,file,stat);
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
  let created=false;
  try{
   // A crash during an earlier save can leave its temporary file; it must not block every later save.
   retryLocked(()=>rmSync(temp,{force:true}));
   writeFileSync(temp,serializeChat(chat),{mode:0o600,flag:'wx'});created=true;
   const stat=statSync(temp);
   retryLocked(()=>renameSync(temp,target));created=false;
   const parsed=parseChat(chat.id+'.json',chat,chat.lastMessageAt);
   if(parsed)cacheChat(target,stat,parsed,true);
  }
  finally{if(created)try{retryLocked(()=>unlinkSync(temp));}catch{/* Already renamed or no temporary file was created. */}}
 }
 /** Scan independently of the history panel's display limit. Never follow links or trust a filename alone. */
 cleanup(days:number,openId:string|null,now=Date.now()){
  if(!days||!CHAT_RETENTION_DAYS.includes(days))return;
  const folder=this.folder(),cutoff=now-days*86_400_000;
  let files:string[];
  try{if(!lstatSync(folder).isDirectory())return;files=readdirSync(folder);}catch{return;}
  for(const file of files){
   // What an interrupted save left behind holds chat text too, and may have no chat file next to it.
   if(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.json\.tmp$/.test(file)){
    const path=join(folder,file);
    try{if(lstatSync(path).mtimeMs<cutoff)rmSync(path,{force:true});}catch{/* Tried again at the next cleanup. */}
    continue;
   }
   if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.json$/.test(file)||file===openId+'.json')continue;
   try{
    const path=join(folder,file),stat=lstatSync(path);
    if(!stat.isFile()||stat.size>MAX_CHAT_BYTES)continue;
    const known=chatIndex.get(path);
    if(known&&Date.parse(known.entry.lastMessageAt)<cutoff)forgetChat(path);
    const chat=this.entry(path,file,stat);
    if(chat&&Date.parse(chat.lastMessageAt)<cutoff)this.remove(chat.id);
   }catch{/* Leave unreadable or damaged chats alone. */}
  }
 }
 /** Saved chats, newest first. Each chat's messages are read from its file when they are used, not here. */
 list():SavedChat[]{
  const chats:ChatEntry[]=[];let reads=0;
  for(const file of this.files()){try{
   const path=join(this.folder(),file),stat=statSync(path);if(stat.size>MAX_CHAT_BYTES)continue;
   // A damaged folder can hold far more candidates than OWLA keeps; bound how
   // many files one list call reads into memory. Oversized files are skipped
   // by stat first, so they never spend this budget.
   if(reads>=this.maxReads)break;reads++;
   const entry=this.entry(path,file,stat);
   if(entry)chats.push(entry);
  }catch{/* Ignore malformed or unavailable saved chats without blocking the rest. */}}
  return chats.sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,this.limit).map(({version,id,title,lastMessageAt,created,updated,truncated,autoSaved})=>{
   let messages:SavedMessage[]|undefined;
   const copy=()=>messages??=this.copyMessages(id);
   return {version,id,title,lastMessageAt,created,updated,get messages(){return copy();},...(truncated?{truncated}:{}),...(autoSaved?{autoSaved}:{})};
  });
 }
 private copyMessages(id:string){
  const chat=this.read(id);
  if(!chat)throw Error('This saved chat could not be read.');
  return chat.messages.map(m=>parseMessage(m)!);
 }
 private files():string[]{
  try{return readdirSync(this.folder()).filter(isChatFile);}catch(e){if(record(e).code==='ENOENT')return [];throw e;}
 }
 /** Whether every place is taken. Counting files first avoids listing them after each new chat. */
 private isFull(){return this.files().length>=this.limit&&this.list().length>=this.limit;}
  private buildChat(title:string,messages:readonly StoredMessage[],autoSaved:boolean,lastMessageAt?:string):SavedChat{
   const created=new Date().toISOString();
   const chat:SavedChat={version:2,id:randomUUID(),title:cleanTitle(title)||'Untitled chat',created,updated:created,lastMessageAt:lastMessageAt??created,...normalizeMessages(messages)};
   if(autoSaved)chat.autoSaved=true;
  return chat;
 }
 save(title:string,messages:StoredMessage[],lastMessageAt?:string):SavedChat{
  const chat=this.buildChat(title,messages,false,lastMessageAt);
  if(this.isFull())throw Error('You have '+this.limit+' saved chats. Delete an unwanted saved chat before saving another.');
  if(!chat.messages.length)throw Error('Send a message before saving this chat.');
  this.write(chat);
  return chat;
 }
 /**
  * Saves the conversation the user is chatting in, creating the chat on the
  * first turn and updating it afterwards. An auto-saved chat keeps the title
  * it was created with unless its first exchange is replaced. When the
  * cap (MAX_SAVED_CHATS) is reached, the oldest auto-saved chat is dropped, never a
  * renamed or manually saved one (those carry no autoSaved flag).
  */
 saveAuto(title:string,messages:StoredMessage[],currentId:string|null=null,editedFirst=false,lastMessageAt?:string):{chat:SavedChat;isNew:boolean}{
  const existing=currentId?this.read(currentId):null;
  if(existing){
   const normalized=normalizeMessages(messages),updated=new Date().toISOString();
   const changed=normalized.messages.length!==existing.messages.length||normalized.messages.some((m,i)=>m.role!==existing.messages[i].role||m.content!==existing.messages[i].content);
   const chat:SavedChat={...existing,updated,lastMessageAt:lastMessageAt??(changed?updated:existing.lastMessageAt),...normalized,title:editedFirst&&existing.autoSaved?(cleanTitle(title)||'Untitled chat'):existing.title};
   if(!chat.truncated)delete chat.truncated;
   this.write(chat);
   return {chat,isNew:false};
  }
  const chat=this.buildChat(title,messages,true,lastMessageAt);
  if(!chat.messages.length)throw Error('Send a message before saving this chat.');
  const oldest=this.isFull()?this.list().reverse().find(candidate=>candidate.autoSaved===true&&candidate.id!==currentId):null;
  if(oldest===undefined)throw new ChatHistoryFullError(this.limit);
  // Saved first: if that fails, no older chat was given up for it.
  this.write(chat);
  if(oldest)try{this.remove(oldest.id);}catch{/* One chat over the limit is better than losing the new one. */}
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
  return this.list().filter(chat=>this.matches(chat,query));
 }
 /** Whether a listed chat's title or messages contain the query. Reads the chat only when its title does not. */
 matches(chat:ChatSummary,query:string){
  // Not a spread of the listed chat: that would read its messages.
  if(filterSavedChats([{id:chat.id,title:chat.title,created:chat.created,updated:chat.updated,messages:[]}],query).length)return true;
  const stored=this.read(chat.id);
  return !!stored&&filterSavedChats([stored],query).length>0;
 }
 remove(id:string){if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid saved chat.');const path=join(this.folder(),id+'.json');retryLocked(()=>rmSync(path+'.tmp',{force:true}));retryLocked(()=>unlinkSync(path));forgetChat(path);}
}
import {record,list} from './validation';
import {mkdirSync,writeFileSync,readdirSync,readFileSync,renameSync,unlinkSync,statSync} from 'node:fs';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import {retryLocked} from './fs-retry';
export const MAX_CHAT_TITLE_LENGTH=80;
type SavedMessage={role:'user'|'assistant';content:string;display?:string;sourcePath?:string};
export type SavedChat={id:string;title:string;created:string;updated:string;messages:SavedMessage[];autoSaved?:boolean};
type StoredMessage={role:string;content:string;display?:string;sourcePath?:string};
/** One message of a saved chat, rejecting anything the format cannot represent. */
function parseMessage(value:unknown):SavedMessage|null{
 const {role,content,display,sourcePath}=record(value);
 if((role!=='user'&&role!=='assistant')||typeof content!=='string'||content.length>6000)return null;
 const message:SavedMessage={role,content};
 if(role==='user'&&typeof display==='string'&&display.length<=6000)message.display=display;
 if(role==='assistant'&&typeof sourcePath==='string'&&sourcePath.length<=1024)message.sourcePath=sourcePath;
 return message;
}
function cleanTitle(title:string){return title.trim().replace(/\p{Cc}/gu,' ').slice(0,MAX_CHAT_TITLE_LENGTH);}
/** Reads and validates one chat file; a damaged file is not a chat. */
function parseChat(file:string,data:unknown):SavedChat|null{
 const source=record(data);
 const {id,title,created,messages}=source;
 if(typeof id!=='string'||id+'.json'!==file||typeof title!=='string'||typeof created!=='string'||!Array.isArray(messages))return null;
 const raw=list(messages);
 if(raw.length>6)return null;
 const parsed:SavedMessage[]=[];
 for(const value of raw){
  const message=parseMessage(value);
  if(!message)return null;
  parsed.push(message);
 }
 return {id,title,created,updated:typeof source.updated==='string'?source.updated:created,messages:parsed,...(source.autoSaved===true?{autoSaved:true}:{})};
}
function normalizeMessages(messages:readonly StoredMessage[]):SavedMessage[]{
 return messages.filter(m=>m.role==='user'||m.role==='assistant').slice(-6).map(m=>({role:m.role,content:m.content.slice(0,6000),...(m.role==='user'&&m.display?{display:m.display.slice(0,6000)}:{}),...(m.role==='assistant'&&m.sourcePath&&m.sourcePath.length<=1024?{sourcePath:m.sourcePath}:{})})) as SavedMessage[];
}
/** Saved chat files above this size are skipped when reading. */
const MAX_CHAT_BYTES=100000;
export class ChatStore{
 constructor(private root:string,private readonly maxReads=100){}
 private folder(){return join(this.root,'saved-chats');}
 /** Reads one chat by id, or null when it is missing, damaged or too large. */
 private read(id:string):SavedChat|null{
  if(!/^[a-f0-9-]{36}$/.test(id))return null;
  try{
   const path=join(this.folder(),id+'.json');
   if(statSync(path).size>MAX_CHAT_BYTES)return null;
   return parseChat(id+'.json',JSON.parse(readFileSync(path,'utf8')));
  }catch{return null;}
 }
 private write(chat:SavedChat){
  mkdirSync(this.folder(),{recursive:true,mode:0o700});
  const target=join(this.folder(),chat.id+'.json'),temp=target+'.tmp';
  // Reads skip files over MAX_CHAT_BYTES; drop the oldest messages so a chat of long or non-Latin text stays readable.
  let json=JSON.stringify(chat);
  for(let skip=1;Buffer.byteLength(json)>MAX_CHAT_BYTES&&skip<chat.messages.length;skip++)json=JSON.stringify({...chat,messages:chat.messages.slice(skip)});
  if(Buffer.byteLength(json)>MAX_CHAT_BYTES)throw Error('This chat is too large to save.');
  try{writeFileSync(temp,json,{mode:0o600,flag:'wx'});retryLocked(()=>renameSync(temp,target));}
  finally{try{retryLocked(()=>unlinkSync(temp));}catch{/* Already renamed or no temporary file was created. */}}
 }
 list():SavedChat[]{
  let files:string[];try{files=readdirSync(this.folder());}catch(e){if(record(e).code==='ENOENT')return [];throw e;}
  const chats:SavedChat[]=[];let reads=0;
  for(const file of files.filter(f=>/^[a-f0-9-]{36}\.json$/.test(f))){try{
   const path=join(this.folder(),file);if(statSync(path).size>MAX_CHAT_BYTES)continue;
   // A damaged folder can hold far more candidates than the 20 chats OWLA
   // keeps; bound how many files one list call reads into memory. Oversized
   // files are skipped by stat first, so they never spend this budget.
   if(reads>=this.maxReads)break;reads++;
   const chat=parseChat(file,JSON.parse(readFileSync(path,'utf8')));
   if(chat)chats.push(chat);
  }catch{/* Ignore malformed or unavailable saved chats without blocking the rest. */}}
  return chats.sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,20);
 }
 private buildChat(title:string,messages:readonly StoredMessage[],autoSaved:boolean):SavedChat{
  const created=new Date().toISOString();
  const chat:SavedChat={id:randomUUID(),title:cleanTitle(title)||'Untitled chat',created,updated:created,messages:normalizeMessages(messages)};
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
   const chat:SavedChat={...existing,updated:new Date().toISOString(),messages:normalizeMessages(messages),title:editedFirst&&existing.autoSaved?(cleanTitle(title)||'Untitled chat'):existing.title};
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
  const chat:SavedChat={...existing,title:clean,autoSaved:automatic&&existing.autoSaved===true};
  this.write(chat);
  return chat;
 }
 /** Case-insensitive search across titles and message text; the list stays newest first. */
 search(query:string):SavedChat[]{
  const needle=query.trim().toLowerCase();
  if(!needle)return this.list();
  return this.list().filter(chat=>chat.title.toLowerCase().includes(needle)||chat.messages.some(message=>message.content.toLowerCase().includes(needle)));
 }
 remove(id:string){if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid saved chat.');retryLocked(()=>unlinkSync(join(this.folder(),id+'.json')));}
}
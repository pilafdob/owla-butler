// Generated chats and generated sequences of saves, renames and deletions: nothing the user kept may be lost.
import {after,test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,mkdtempSync,readdirSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as fc from 'fast-check';
import {DISK_RUNS,rule} from './helpers/properties';
import {ChatHistoryFullError,ChatStore,MAX_CHAT_MESSAGES,type SavedChat} from '../src/chats';

const scratch=mkdtempSync(join(tmpdir(),'owla-chat-properties-'));
after(()=>rmSync(scratch,{recursive:true,force:true}));
const folder=()=>mkdtempSync(join(scratch,'store-'));
/** What a new start of Obsidian reads: a copy in another folder, because chats read before are kept in memory by path. */
const afterRestart=(root:string)=>{const copy=folder();cpSync(root,copy,{recursive:true,preserveTimestamps:true});return new ChatStore(copy);};
const plain=(chat:SavedChat)=>({id:chat.id,title:chat.title,autoSaved:chat.autoSaved===true,truncated:chat.truncated===true,messages:JSON.parse(JSON.stringify(chat.messages)) as unknown});

const text=fc.oneof(fc.string({maxLength:40}),fc.string({unit:'binary',maxLength:20}),fc.constantFrom('','Zeile\r\nzwei','</script>','\u2028','👩‍🏫 Übung'));
const filled=text.map(value=>value+'x');
const optional=<T>(value:fc.Arbitrary<T>)=>fc.option(value,{nil:undefined});
const clean=<T extends object>(value:T)=>JSON.parse(JSON.stringify(value)) as T;
const user=fc.record({role:fc.constant('user'),content:text,display:optional(text),
 attachments:optional(fc.array(fc.record({kind:fc.constantFrom('note','folder','image','pdf','selection'),name:text,path:optional(filled),page:optional(fc.integer({min:1,max:999}))}),{minLength:1,maxLength:3}))});
const undoId='1766600000000-0a1b2c3d-0a1b-4c3d-8e5f-0a1b2c3d4e5f-acc';
const card=fc.oneof(
 fc.record({path:filled,status:fc.constantFrom('declined','pending','undone','created','deleted'),summary:optional(text),diff:optional(fc.array(fc.record({removed:text,added:text}),{minLength:1,maxLength:3}))}),
 fc.record({path:filled,status:fc.constant('accepted'),undo:optional(fc.constant(undoId))}));
const word=fc.constantFrom('Which one?','A','b c','Größe','😀');
const question=fc.record({status:fc.constantFrom('answered','skipped','unanswered'),questions:fc.array(fc.record({question:word,header:optional(word),selected:fc.array(word,{maxLength:4}),other:optional(word)}),{minLength:1,maxLength:3})});
const assistant=fc.record({role:fc.constant('assistant'),content:text,sourcePath:optional(text),edits:optional(fc.array(card,{minLength:1,maxLength:3})),questions:optional(fc.array(question,{minLength:1,maxLength:2}))});
const message=fc.oneof(user,assistant).map(clean) as fc.Arbitrary<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const messages=fc.array(message,{minLength:1,maxLength:8});

rule('a saved chat comes back whole after a restart: text, attachments, cards and answers',
 fc.property(messages,text,(history,title)=>{
  const root=folder(),saved=new ChatStore(root).save(title,history),[read,...others]=afterRestart(root).list();
  assert.equal(others.length,0);
  assert.deepEqual(read.messages.map(clean),history);
  assert.deepEqual(plain(read),plain(saved));
 }),{runs:DISK_RUNS});

let cut=0;
rule('a chat too large to keep whole is still readable, keeps its newest messages and says so',
 fc.property(fc.array(fc.record({unit:fc.constantFrom('a','ß','漢','😀','"','\u0001'),length:fc.constantFrom(10,20_000,50_000,60_000),card:fc.boolean()}),{minLength:1,maxLength:24}),fc.constantFrom(1,1,MAX_CHAT_MESSAGES),(sizes,times)=>{
  const history=Array.from({length:times},()=>sizes).flat().slice(0,times===1?undefined:MAX_CHAT_MESSAGES+5).map(({unit,length,card:hasCard},index)=>({
   role:'assistant',content:index+' '+unit.repeat(Math.ceil((times===1?length:Math.min(length,300))/unit.length)),
   ...(hasCard?{edits:[{path:'A.md',status:'declined' as const,diff:Array.from({length:20},()=>({removed:unit.repeat(200),added:'n'}))}]}:{}),
  }));
  const root=folder();new ChatStore(root).save('Long',history);
  const file=readdirSync(join(root,'saved-chats'))[0];
  assert.ok(statSync(join(root,'saved-chats',file)).size<=2_000_000);
  const [read]=afterRestart(root).list(),kept=read.messages;
  const newest=history.slice(-kept.length);
  assert.ok(kept.length>0);
  assert.deepEqual(kept.map(item=>item.content),newest.map(item=>item.content.slice(0,50_000)));
  const whole=kept.length===history.length&&history.every((item,index)=>item.content===kept[index].content&&JSON.stringify(item.edits)===JSON.stringify(kept[index].edits));
  if(!whole)cut++;
  assert.equal(read.truncated===true,!whole);
 }),{runs:40,then:()=>assert.ok(cut>=5&&cut<=35,`both sizes must come up: ${cut} cut`)});

type Step={do:'new'|'continue'|'keep'|'rename'|'retitle'|'remove'|'restart';pick:number;text:string};
const step=fc.record({do:fc.constantFrom<Step['do'][]>('new','new','new','continue','keep','rename','rename','retitle','remove','restart'),pick:fc.nat(9),text:word});
let evicted=0,refused=0;
rule('any order of saves, renames and deletions loses only the oldest automatic chat, and only when history is full',
 fc.property(fc.array(step,{minLength:5,maxLength:30}),steps=>{
  const limit=3;let root=folder(),store=new ChatStore(root,limit*2,undefined,limit);
  // What history must hold, oldest first by last save.
  let expected:{id:string;title:string;auto:boolean;contents:string[]}[]=[];
  const touch=(id:string)=>{const at=expected.findIndex(chat=>chat.id===id),[chat]=expected.splice(at,1);expected.push(chat);return chat;};
  const say=(content:string)=>({role:'user',content});
  for(const [index,{do:what,pick,text:name}] of steps.entries()){
   const target=expected.length?expected[pick%expected.length]:undefined,content=index+name;
   // Saves within one millisecond have no order; real ones are further apart.
   const until=Date.now();while(Date.now()===until){/* Next millisecond. */}
   if(what==='new'){
    const full=expected.length>=limit,victim=full?expected.find(chat=>chat.auto):undefined;
    if(full&&!victim){refused++;assert.throws(()=>store.saveAuto(name,[say(content)]),ChatHistoryFullError);}
    else{
     const {chat,isNew}=store.saveAuto(name,[say(content)]);assert.equal(isNew,true);
     if(victim){evicted++;expected=expected.filter(item=>item!==victim);}
     expected.push({id:chat.id,title:name,auto:true,contents:[content]});
    }
   }else if(what==='keep'){
    if(expected.length>=limit)assert.throws(()=>store.save(name,[say(content)]),/Delete an unwanted saved chat/);
    else expected.push({id:store.save(name,[say(content)]).id,title:name,auto:false,contents:[content]});
   }else if(what==='restart'){const copy=folder();cpSync(root,copy,{recursive:true,preserveTimestamps:true});root=copy;store=new ChatStore(root,limit*2,undefined,limit);}
   else if(target){
    if(what==='continue'){const chat=touch(target.id);chat.contents.push(content);assert.equal(store.saveAuto('other',chat.contents.map(say),chat.id).isNew,false);}
    else if(what==='remove'){store.remove(target.id);expected=expected.filter(chat=>chat!==target);}
    else if(what==='rename'){const chat=touch(target.id);store.rename(chat.id,name);chat.title=name;chat.auto=false;}
    else if(target.auto){const chat=touch(target.id);store.rename(chat.id,name,true);chat.title=name;}
    else assert.equal(store.rename(target.id,name,true).title,target.title);
   }
   assert.deepEqual(store.list().map(chat=>({id:chat.id,title:chat.title,auto:chat.autoSaved===true,contents:chat.messages.map(item=>item.content)})),[...expected].reverse());
  }
 }),{runs:DISK_RUNS,then:()=>assert.ok(evicted>=20&&refused>=5,`a full history must come up: ${evicted} made room, ${refused} refused`)});

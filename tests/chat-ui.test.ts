import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatElapsedLabel,isNearBottom,truncateHistoryForEdit,truncateHistoryForRetry,relativeChatDate,chatRowDate,groupChatsByDate,filterSavedChats,autoChatTitle,mentionQueryAt,mentionMatches,groupToolCalls,toolSummaryLabel,thoughtSeconds,type ChatSummary} from '../src/chat-ui';

test('elapsed labels switch from Thinking to Writing without rounding up',()=>{
 assert.equal(formatElapsedLabel(11_999,false),'Thinking · 11 s');
 assert.equal(formatElapsedLabel(12_000,false),'Thinking · 12 s');
 assert.equal(formatElapsedLabel(14_320,true),'Writing · 14 s');
});

test('elapsed labels clamp invalid and negative durations',()=>{
 assert.equal(formatElapsedLabel(-100,false),'Thinking · 0 s');
 assert.equal(formatElapsedLabel(Number.NaN,true),'Writing · 0 s');
 assert.equal(formatElapsedLabel(Number.POSITIVE_INFINITY,false),'Thinking · 0 s');
});

test('near-bottom uses the distance after the viewport and defaults to 120 px',()=>{
 assert.equal(isNearBottom(480,1_000,400),true,'exactly 120 px away still follows');
 assert.equal(isNearBottom(479,1_000,400),false,'121 px away does not follow');
 assert.equal(isNearBottom(700,1_000,400),true,'overscroll remains near');
 assert.equal(isNearBottom(0,100,200),true,'a feed without overflow is near');
});

test('near-bottom accepts a custom threshold and never a negative one',()=>{
 assert.equal(isNearBottom(440,1_000,400,160),true);
 assert.equal(isNearBottom(439,1_000,400,160),false);
 assert.equal(isNearBottom(600,1_000,400,-20),true);
 assert.equal(isNearBottom(599,1_000,400,-20),false);
});

test('edit truncation drops the selected user turn and everything after it',()=>{
 const history=[{role:'user' as const,content:'one'},{role:'assistant' as const,content:'first'},{role:'user' as const,content:'two'},{role:'assistant' as const,content:'second'}];
 assert.deepEqual(truncateHistoryForEdit(history,2),history.slice(0,2));
 assert.deepEqual(history.map(message=>message.content),['one','first','two','second'],'the input is not mutated');
});

test('retry truncation drops the resend source, selected reply and later turns',()=>{
 const history=[{role:'user' as const,content:'one'},{role:'assistant' as const,content:'first'},{role:'user' as const,content:'two'},{role:'assistant' as const,content:'second'},{role:'user' as const,content:'three'}];
 const retained=truncateHistoryForRetry(history,3);
 assert.deepEqual(retained,history.slice(0,2));
 assert.equal(history[retained.length].content,'two','the retained length locates the user message to resend');
});

test('history truncation returns a copy for stale or invalid targets',()=>{
 const history=[{role:'user' as const,content:'one'},{role:'assistant' as const,content:'first'}];
 for(const result of [truncateHistoryForEdit(history,-1),truncateHistoryForEdit(history,2),truncateHistoryForRetry(history,0),truncateHistoryForRetry(history,-1)]){
  assert.deepEqual(result,history);
  assert.notEqual(result,history);
 }
 assert.deepEqual(truncateHistoryForRetry([{role:'assistant' as const,content:'orphan'}],0),[{role:'assistant',content:'orphan'}]);
});

const NOW=new Date(2026,11,14,12,30).getTime();
const stamp=(daysAgo:number,hour=10)=>new Date(2026,11,14-daysAgo,hour,0,0).toISOString();
const chat=(id:string,title:string,created:string,message='body'):ChatSummary=>({id,title,created,messages:[{role:'user',content:message}]});

test('relative dates label today, yesterday and older chats',()=>{
 assert.equal(relativeChatDate(stamp(0,9),NOW),'Today');
 assert.equal(relativeChatDate(stamp(1,9),NOW),'Yesterday');
 const older=relativeChatDate(stamp(8,9),NOW);
 assert.notEqual(older,'Today');
 assert.notEqual(older,'Yesterday');
 assert.ok(older.length>0);
 assert.equal(relativeChatDate('not-a-date',NOW),'');
 assert.equal(relativeChatDate(stamp(-1),NOW),'Today','a future timestamp is not an older group');
});

test('chats group into Today, the previous 7 days and Older, newest first inside each group',()=>{
 const chats=[
  chat('today','Today',stamp(0)),
  chat('yesterday','Yesterday',stamp(1)),
  chat('six','Six days',stamp(6)),
  chat('seven','Seven days',stamp(7)),
  chat('eight','Eight days',stamp(8)),
 ];
 const groups=groupChatsByDate(chats,NOW);
 assert.deepEqual(groups.map(group=>group.label),['Today','Previous 7 days','Older']);
 assert.deepEqual(groups[0].chats.map(item=>item.id),['today']);
 assert.deepEqual(groups[1].chats.map(item=>item.id),['yesterday','six','seven'],'day 7 is still the previous week');
 assert.deepEqual(groups[2].chats.map(item=>item.id),['eight']);
 assert.deepEqual(groupChatsByDate([],NOW),[]);
});

test('an invalid creation date falls into Older rather than Today',()=>{
 const groups=groupChatsByDate([chat('bad','Bad','not-a-date'),chat('today','Today',stamp(0))],NOW);
 assert.deepEqual(groups.map(group=>group.label),['Today','Older']);
 assert.equal(groups[1].chats[0].id,'bad');
});

test('saved chat search covers titles and message text without changing the input',()=>{
 const chats=[chat('1','Alpha plan',stamp(0),'launch the rocket'),chat('2','Beta notes',stamp(1),'buy milk'),chat('3','Gamma',stamp(2),'nothing')];
 assert.deepEqual(filterSavedChats(chats,'ROCKET').map(item=>item.id),['1']);
 assert.deepEqual(filterSavedChats(chats,'milk').map(item=>item.id),['2']);
 assert.deepEqual(filterSavedChats(chats,'  gamma ').map(item=>item.id),['3']);
 assert.equal(filterSavedChats(chats,'missing').length,0);
 const all=filterSavedChats(chats,'   ');
 assert.equal(all.length,3);
 assert.notEqual(all,chats,'an empty query returns a copy');
 assert.deepEqual(chats.map(item=>item.id),['1','2','3'],'the input list is not filtered in place');
});

test('automatic titles come from the first user message, one line and at most 60 characters',()=>{
 assert.equal(autoChatTitle([{role:'assistant',content:'ignore'},{role:'user',content:'  Hello\n world  '}]),'Hello world');
 assert.equal(autoChatTitle([{role:'user',content:'x'.repeat(100)}]),'x'.repeat(60));
 assert.equal(autoChatTitle([{role:'assistant',content:'nothing'}]),'Untitled chat');
 assert.equal(autoChatTitle([{role:'user',content:'   '}]),'Untitled chat');
});

test('mention tokens start at an @ after a word boundary and stop at whitespace',()=>{
 assert.deepEqual(mentionQueryAt('@wor',4),{start:0,end:4,query:'wor'});
 assert.deepEqual(mentionQueryAt('hello @wor',10),{start:6,end:10,query:'wor'});
 assert.deepEqual(mentionQueryAt('@world',3),{start:0,end:6,query:'world'},'the whole word is replaced, not just the prefix');
 assert.equal(mentionQueryAt('foo@bar',7),null,'an email is not a mention');
 assert.equal(mentionQueryAt('see @wor ld',9),null,'the caret must be in the @ word');
 assert.equal(mentionQueryAt('plain',5),null);
 assert.equal(mentionQueryAt('',0),null);
});

test('mention suggestions put notes first, then folders, and respect the row limit',()=>{
 const notes=['Project/Note.md','Project/Deep/Draft.md','Other.md'];
 const folders=['Project','Assets'];
 const matches=mentionMatches(notes,folders,'project',20);
 assert.deepEqual(matches.slice(0,2).map(match=>match.path),['Project/Deep/Draft.md','Project/Note.md'],'notes come before the matching folder');
 assert.ok(matches.some(match=>match.path==='Project'&&match.isFolder));
 assert.equal(matches[0].isFolder,false);
 assert.equal(mentionMatches(notes,folders,'draft')[0].path,'Project/Deep/Draft.md');
 assert.equal(mentionMatches(notes,folders,'DRAFT')[0].path,'Project/Deep/Draft.md','matching is case-insensitive');
 assert.deepEqual(mentionMatches(notes,folders,'missing'),[]);
 const manyNotes=Array.from({length:25},(_,index)=>'Note '+String(index).padStart(2,'0')+'.md');
 const manyFolders=Array.from({length:30},(_,index)=>'Folder '+String(index).padStart(2,'0'));
 const capped=mentionMatches(manyNotes,manyFolders,'',20);
 assert.equal(capped.length,20);
 assert.ok(capped.every(match=>!match.isFolder),'20 notes fill the list before any folder');
 const mixed=mentionMatches(manyNotes.slice(0,3),manyFolders,'',20);
 assert.equal(mixed.length,20);
 assert.deepEqual(mixed.slice(0,3).map(match=>match.isFolder),[false,false,false]);
 assert.ok(mixed.slice(3).some(match=>match.isFolder),'folders fill the remaining slots');
 assert.equal(mentionMatches(manyNotes,manyFolders,'',0).length,0);
});

test('tool activity groups repeated calls and labels one call versus several',()=>{
 assert.deepEqual(groupToolCalls([{name:'read_note'},{name:'search_vault'},{name:'read_note'}]),[
  {name:'read_note',count:2},
  {name:'search_vault',count:1},
 ]);
 assert.deepEqual(groupToolCalls([]),[]);
 assert.equal(toolSummaryLabel('read_note',1),'Used read_note');
 assert.equal(toolSummaryLabel('read_note',3),'Read note ×3');
 assert.equal(toolSummaryLabel('search_vault',2),'Search vault ×2');
 assert.equal(toolSummaryLabel('read_note',2,true),'Used 2 tools');
});

test('thinking time ends at the first streamed text and is never negative',()=>{
 assert.equal(thoughtSeconds(1_000,3_500),2);
 assert.equal(thoughtSeconds(1_000,undefined,6_500),5);
 assert.equal(thoughtSeconds(5_000,1_000),0);
 assert.equal(thoughtSeconds(Number.NaN,1_000),0);
 assert.equal(thoughtSeconds(1_000,Number.POSITIVE_INFINITY),0);
});

test('autoChatTitle prefers what the user typed over the expanded slash prompt',()=>{
 assert.equal(autoChatTitle([{role:'user',content:'Long prepared request text',display:'/summarize'}]),'/summarize');
});

test('chatRowDate matches the history groups: time today, Yesterday or weekday this week, date otherwise',()=>{
 const now=new Date(2026,11,15,12).getTime();
 assert.match(chatRowDate(new Date(2026,11,15,9,5).toISOString(),now),/^0?9.05/);
 assert.match(chatRowDate(new Date(2026,11,14,9,5).toISOString(),now),/^Yesterday, 0?9.05/);
 assert.match(chatRowDate(new Date(2026,11,11,9,5).toISOString(),now),new RegExp('^'+new Date(2026,11,11).toLocaleDateString([],{weekday:'short'})+', '));
 assert.equal(chatRowDate(new Date(2026,11,1).toISOString(),now),new Date(2026,11,1).toLocaleDateString());
 assert.equal(chatRowDate('nope',now),'');
});

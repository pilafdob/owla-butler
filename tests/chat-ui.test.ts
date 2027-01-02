import {test} from 'node:test';
import assert from 'node:assert/strict';
import {streamWordCount,anchoredScrollTop,formatElapsedLabel,ReplySilence,SILENCE_NOTICE_MS,isNearBottom,shortenPath,splitDisplayPath,truncateHistoryForEdit,truncateHistoryForRetry,relativeChatDate,chatRowDate,groupChatsByDate,filterSavedChats,autoChatTitle,suggestedChatTitle,titleMatchesChat,mentionQueryAt,mentionMatches,groupToolCalls,toolSummaryLabel,cleanToolName,isNoiseActivity,thoughtSeconds,type ChatSummary} from '../src/chat-ui';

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

test('the status line says when a reply has shown nothing new for a while',()=>{
 assert.equal(formatElapsedLabel(179_000,false,SILENCE_NOTICE_MS-1),'Thinking · 179 s');
 assert.equal(formatElapsedLabel(200_000,false,SILENCE_NOTICE_MS),'Thinking · 200 s · nothing new for 3 min');
 assert.equal(formatElapsedLabel(400_000,true,299_000),'Writing · 400 s · nothing new for 4 min');
 let now=0;const silence=new ReplySilence(()=>now);
 now=200_000;assert.equal(silence.ms(),200_000);
 silence.sign();assert.equal(silence.ms(),0);
 // An open question card or a slow tool is OWLA's or the user's turn, not a silent provider.
 silence.toolStarted();silence.toolStarted();now=900_000;assert.equal(silence.ms(),0);
 silence.toolEnded();assert.equal(silence.ms(),0);
 silence.toolEnded();now=960_000;assert.equal(silence.ms(),60_000);
});

test('stream hand-off keeps followers pinned to the bottom',()=>{
 assert.equal(anchoredScrollTop(true,600,1_000,400,50,20),600);
 assert.equal(anchoredScrollTop(true,500,1_200,400,50,50),800,'new footer below the text is followed');
 assert.equal(anchoredScrollTop(true,0,300,400,0,0),0,'short feed stays at the top');
});

test('stream hand-off keeps the reply text in place for readers who scrolled up',()=>{
 assert.equal(anchoredScrollTop(false,300,2_000,400,120,96),276,'status line removed above the text');
 assert.equal(anchoredScrollTop(false,300,2_000,400,120,150),330,'content inserted above the text');
 assert.equal(anchoredScrollTop(false,300,2_000,400,120,120),300,'no shift leaves the position alone');
 assert.equal(anchoredScrollTop(false,10,2_000,400,120,60),0,'never below zero');
 assert.equal(anchoredScrollTop(false,1_590,2_000,400,0,40),1_600,'never past the bottom');
 assert.equal(anchoredScrollTop(false,300,2_000,400,Number.NaN,40),300,'unmeasurable anchors do not move the feed');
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
const chat=(id:string,title:string,created:string,message='body'):ChatSummary=>({id,title,created,updated:created,messages:[{role:'user',content:message}]});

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
 assert.equal(groupChatsByDate([{...chat('resumed','Old',stamp(30)),updated:stamp(0)}],NOW)[0].label,'Today');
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
 assert.equal(filterSavedChats([{...chats[0],messages:[{...chats[0].messages[0],display:'/rewrite'}]}],'/REWRITE').length,1);
 const all=filterSavedChats(chats,'   ');
 assert.equal(all.length,3);
 assert.notEqual(all,chats,'an empty query returns a copy');
 assert.deepEqual(chats.map(item=>item.id),['1','2','3'],'the input list is not filtered in place');
});

test('automatic titles come from the first user message, one line and at most 48 characters',()=>{
 assert.equal(autoChatTitle([{role:'assistant',content:'ignore'},{role:'user',content:'  Hello\n world  '}]),'Discussion about world');
 assert.equal(autoChatTitle([{role:'user',content:'x'.repeat(100)}]),'New chat discussion');
 assert.equal(autoChatTitle([{role:'assistant',content:'nothing'}]),'New chat discussion');
 assert.equal(autoChatTitle([{role:'user',content:'   '}]),'New chat discussion');
});

test('mention tokens start at an @ and allow single spaces until newline, double space or 60 chars',()=>{
 assert.deepEqual(mentionQueryAt('@',1),{start:0,end:1,query:''});
 assert.deepEqual(mentionQueryAt('@wor',4),{start:0,end:4,query:'wor'});
 assert.deepEqual(mentionQueryAt('hello @wor',10),{start:6,end:10,query:'wor'});
 assert.deepEqual(mentionQueryAt('@world',3),{start:0,end:6,query:'world'},'the whole word is replaced, not just the prefix');
 assert.deepEqual(mentionQueryAt('@Ferry no',9),{start:0,end:9,query:'Ferry no'},'single spaces stay inside the mention query');
 assert.deepEqual(mentionQueryAt('compare @Ferry notes and more',20),{start:8,end:20,query:'Ferry notes'},'multi-word query stops at caret before later words');
 assert.deepEqual(mentionQueryAt('see @Ferry ',11),{start:4,end:11,query:'Ferry '},'a single trailing space stays open while typing the next word');
 assert.equal(mentionQueryAt('foo@bar',7),null,'an email is not a mention');
 assert.equal(mentionQueryAt('a@b.com',7),null,'an email address does not trigger');
 assert.equal(mentionQueryAt('mail a@b.com today',18),null,'an email earlier on the line does not trigger');
 assert.deepEqual(mentionQueryAt('mail a@b.com about @Ferry no',28),{start:19,end:28,query:'Ferry no'},'a mention after an email still triggers');
 assert.equal(mentionQueryAt('@Ferry  no',10),null,'two consecutive spaces end the mention query');
 assert.equal(mentionQueryAt('@Ferry  ',8),null,'two trailing spaces end the mention query');
 assert.equal(mentionQueryAt('@Ferry\nno',9),null,'a newline ends the mention query');
 assert.deepEqual(mentionQueryAt('line1\n@Ferry no',15),{start:6,end:15,query:'Ferry no'},'an @ after a newline starts a fresh mention');
 assert.equal(mentionQueryAt('@ ',2),null,'a space right after @ does not trigger');
 assert.deepEqual(mentionQueryAt('@'+'a'.repeat(60),61),{start:0,end:61,query:'a'.repeat(60)},'queries up to 60 characters are allowed');
 assert.equal(mentionQueryAt('@'+'a'.repeat(61),62),null,'queries longer than 60 characters end');
 assert.equal(mentionQueryAt('plain',5),null);
 assert.equal(mentionQueryAt('',0),null);
 const notes=['Ferry notes.md','Other.md'];
 const token=mentionQueryAt('check @Ferry no please',15)!;
 assert.deepEqual(token,{start:6,end:15,query:'Ferry no'});
 assert.equal(mentionMatches(notes,[],token.query)[0].path,'Ferry notes.md');
 assert.equal('check @Ferry no please'.slice(0,token.start)+'check @Ferry no please'.slice(token.end),'check  please','picking replaces the whole multi-word query');
 assert.deepEqual(mentionMatches(notes,[],'Ferry unrelated words'),[],'zero matches leave the popup closed');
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
 assert.equal(toolSummaryLabel('read_note',1),'Read a note');
 assert.equal(toolSummaryLabel('read_note',3),'Read a note ×3');
 assert.equal(toolSummaryLabel('search_vault',2),'Searched the vault ×2');
 assert.equal(toolSummaryLabel('propose_edit',1),'Propose edit');
 assert.equal(cleanToolName(' mcp__owla__search_vault '),'search_vault');
 assert.equal(toolSummaryLabel('mcp__owla__search_vault',3),'Searched the vault ×3');
 assert.deepEqual(groupToolCalls([{name:'mcp__owla__search_vault'},{name:'search_vault'},{name:'owla_search_vault'}]),[{name:'search_vault',count:3}]);
 assert.equal(isNoiseActivity('Using mcp__owla__search_vault…'),true);
 assert.equal(isNoiseActivity('Using other…'),true);
 assert.equal(isNoiseActivity('Automatic selection used heuristic fallback'),false);
});

test('thinking time ends at the first streamed text and is never negative',()=>{
 assert.equal(thoughtSeconds(1_000,3_500),2);
 assert.equal(thoughtSeconds(1_000,undefined,6_500),5);
 assert.equal(thoughtSeconds(5_000,1_000),0);
 assert.equal(thoughtSeconds(Number.NaN,1_000),0);
 assert.equal(thoughtSeconds(1_000,Number.POSITIVE_INFINITY),0);
});

test('autoChatTitle prefers what the user typed over the expanded slash prompt',()=>{
 assert.equal(autoChatTitle([{role:'user',content:'Long prepared request text',display:'/summarize'}]),'Summarize this note');
});

test('chatRowDate matches the history groups: time today, Yesterday or weekday this week, date otherwise',()=>{
 const now=new Date(2026,11,15,12).getTime();
 assert.match(chatRowDate(new Date(2026,11,15,9,5).toISOString(),now),/^0?9.05/);
 assert.match(chatRowDate(new Date(2026,11,14,9,5).toISOString(),now),/^Yesterday, 0?9.05/);
 assert.match(chatRowDate(new Date(2026,11,11,9,5).toISOString(),now),new RegExp('^'+new Date(2026,11,11).toLocaleDateString([],{weekday:'short'})+', '));
 assert.equal(chatRowDate(new Date(2026,11,1).toISOString(),now),new Date(2026,11,1).toLocaleDateString());
 assert.equal(chatRowDate('nope',now),'');
});

test('shortenPath keeps the file name and truncates leading folders first',()=>{
 assert.equal(shortenPath('Kräfte.md'),'Kräfte.md');
 assert.equal(shortenPath('Physik/Kräfte.md'),'Physik/Kräfte.md');
 assert.equal(shortenPath('School/2026/Semester 2/Physik/Kräfte.md',24),'…/Physik/Kräfte.md');
 assert.equal(shortenPath('School/2026/Semester 2/Physik/Kräfte.md',16),'…/Kräfte.md','drops parent before cutting the file name');
 assert.equal(shortenPath('VeryLongSingleFolderNameHere/Kräfte.md',20),'…/Kräfte.md');
 assert.equal(shortenPath('A/B/ExtremelyLongFileNameThatExceedsBudget.md',20),'…/ExtremelyLongFileNameThatExceedsBudget.md');
 assert.equal(shortenPath('School\\2026\\Semester 2\\Physik\\Kräfte.md',24),'…/Physik/Kräfte.md');
 assert.equal(shortenPath('School/Physik/'),'School/Physik');
 assert.equal(shortenPath(''),'');
});

test('splitDisplayPath separates file name from shortened parent folder',()=>{
 assert.deepEqual(splitDisplayPath('Kräfte.md'),{name:'Kräfte.md',folder:''});
 assert.deepEqual(splitDisplayPath('Physik/Kräfte.md'),{name:'Kräfte.md',folder:'Physik'});
 assert.deepEqual(splitDisplayPath('School/2026/Semester 2/Physik/Kräfte.md',16),{name:'Kräfte.md',folder:'…/Physik'});
 assert.deepEqual(splitDisplayPath('School/2026/Semester 2/Physik/Kräfte.md',24),{name:'Kräfte.md',folder:'…/2026/Semester 2/Physik'});
 assert.deepEqual(splitDisplayPath('VeryLongSingleFolderNameExceedingLimit/Kräfte.md',16),{name:'Kräfte.md',folder:'VeryLongSingleFolderNameExceedingLimit'});
 assert.deepEqual(splitDisplayPath('A/VeryLongImmediateParent/Kräfte.md',16),{name:'Kräfte.md',folder:'…/VeryLongImmediateParent'});
 assert.deepEqual(splitDisplayPath('School/2026/Physik/'),{name:'Physik',folder:'School/2026'});
 assert.deepEqual(splitDisplayPath('School\\2026\\Physik\\Kräfte.md'),{name:'Kräfte.md',folder:'School/2026/Physik'});
 assert.deepEqual(splitDisplayPath(''),{name:'',folder:''});
});

test('stream paces small replies and drains bursts by the deadline',()=>{
 assert.equal(streamWordCount(5,16,934),0);
 assert.equal(streamWordCount(5,32,918),1);
 assert.equal(streamWordCount(600,16,934),10);
 for(const deadline of [950,100]){
  let left=600,last=0;
  for(let now=16;now<deadline+16;now+=16){
   const count=streamWordCount(left,now-last,deadline-now);
   if(count)last=now;
   left-=count;
  }
  assert.equal(left,0);
 }
});

test('automatic titles clean the first request and ignore assistant introductions',()=>{
 const bad='**OWLA Butler**: I am **OWLA Butler**…';
 const title=(content:string)=>autoChatTitle([{role:'user',content},{role:'assistant',content:bad}]);
 assert.equal(title('Hi! Could you please explain **solar** _panel_ costs?'),'Explain solar panel costs');
 assert.equal(title('# Compare [[Notes|drafts]] with [published posts](https://example.org).'),'Compare drafts with published posts');
 assert.equal(title('Sure! I am OWLA Butler. Review `weekly` sales!'),'Review weekly sales');
 assert.equal(title('Plan the garden for next summer and fall'),'Plan the garden for next summer');
 assert.equal(title('What is the budget and the colour palette in this note?'),'What is the budget');
 assert.equal(title('Schreib eine kurze Mail an den und die'),'Schreib eine kurze Mail');
 // Names and German nouns keep the capital the user gave them; shouting and HTML do not reach the title.
 assert.equal(title('email Anna about the trip to Paris'),'Email Anna about the trip');
 assert.equal(title('Wie viel kostet die Pumpe & <b>Rohr</b> im Haus?'),'Wie viel kostet die Pumpe Rohr');
 assert.equal(title('PLEASE FIX THIS TABLE NOW'),'Fix this table now');
 assert.equal(suggestedChatTitle('Trip To Paris With Anna','Plan a trip to Paris with Anna','Your trip to Paris is planned.'),'Trip to Paris with Anna');
 assert.equal(suggestedChatTitle('Kosten der Pumpe im Haus','Was kostet die Pumpe im Haus?','Die Kosten der Pumpe sind 335.'),'Kosten der Pumpe im Haus');
 assert.equal(suggestedChatTitle(bad,'Who are you?',bad),'');
 assert.equal(suggestedChatTitle('“**Review Garden Plans**.”','Can you review my garden plans?',bad),'Review garden plans');
 assert.equal(suggestedChatTitle('OWLA Butler setup','Install the plugin',bad),'');
 assert.equal(suggestedChatTitle('OWLA Butler setup','Install OWLA Butler',bad),'OWLA Butler setup');
 // Seen live with Siri AI: an invented topic that shares no word with the chat is dropped.
 assert.equal(suggestedChatTitle('Monthly subscription price','What does the plan cost in total?','The plan’s listed costs total 335 (currency not specified).'),'');
 assert.equal(suggestedChatTitle('Garden plan total cost','What does the plan cost in total?','The plan’s listed costs total 335.'),'Garden plan total cost');
 assert.equal(suggestedChatTitle('Budget table with totals','Turn the budget into a table','Changed the budget list to a table.'),'Budget table with totals');
 assert.equal(suggestedChatTitle('Here is your summary','Review my draft','Sure! Here is your summary.'),'');
 for(const input of ['Hi','OK','Project plan','A long discussion about internationalization practices']){
  const result=title(input);
  assert.ok(result.length<=48&&result.split(' ').length>=3&&result.split(' ').length<=6);
 }
});

test('a suggested title must name the chat, not one shared word of it',()=>{
 const user='What does the plan cost in total?',reply='The plan’s listed costs total 335 (currency not specified).';
 // One shared word used to be enough: an invented topic around "plan" was kept.
 assert.equal(suggestedChatTitle('Monthly plan subscription price',user,reply),'');
 assert.equal(titleMatchesChat('Monthly plan subscription price',user,reply),false);
 // Inflections and framing words do not count against a title.
 assert.equal(suggestedChatTitle('Plan cost overview',user,reply),'Plan cost overview');
 assert.equal(titleMatchesChat('Planning the costs',user,reply),true);
 assert.equal(titleMatchesChat('Pricing for the garden','How should I price my garden produce?','Price by weight.'),true);
 // A shared prefix is not a shared word.
 assert.equal(titleMatchesChat('Costume cost ideas','What does the costume cost?','About 40.'),true);
 assert.equal(titleMatchesChat('Costume cost ideas','What does it cost?','About 40.'),false);
 // A number the chat never mentions is invented.
 assert.equal(suggestedChatTitle('Plan cost for 2025',user,reply),'');
 assert.equal(suggestedChatTitle('Plan cost total 335',user,reply),'Plan cost total 335');
 // A title of stop and framing words alone names nothing.
 assert.equal(titleMatchesChat('Help with a question',user,reply),false);
 // German titles and umlauts are matched too.
 assert.equal(titleMatchesChat('Kosten der Gartenplanung','Was kosten die Gärten?','Die Kosten für die Gärten sind 335.'),false);
 assert.equal(titleMatchesChat('Kosten der Gärten','Was kosten die Gärten?','Die Kosten sind 335.'),true);
 // A model that echoes the prompt's labels is cleaned up.
 assert.equal(suggestedChatTitle('Request: plan cost total',user,reply),'Plan cost total');
});

test('a question title keeps its first sentence and first-person model answers are rejected',()=>{
 assert.equal(autoChatTitle([{role:'user',content:'Who are you? Answer in about 60 words.'}]),'Who are you');
 assert.equal(suggestedChatTitle('I am an AI trained by','Who are you?','I am OWLA Butler, an assistant.'),'');
 assert.equal(suggestedChatTitle("I'm here to help with notes",'Help me','Sure'),'');
});

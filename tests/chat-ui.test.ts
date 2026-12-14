import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatElapsedLabel,isNearBottom,truncateHistoryForEdit,truncateHistoryForRetry} from '../src/chat-ui';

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

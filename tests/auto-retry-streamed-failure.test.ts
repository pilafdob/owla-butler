// Automatic selection retries a failed turn on another model only when the
// failed attempt produced nothing usable. Hermes streams a refused key or a 429
// as reply text before failing, so that text alone must not block the retry
// (found live 2026-12-19: an expired OpenCode Go key in Hermes ended the send
// instead of moving on, and the same model was picked again on the next one).
import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isStreamedFailure,StreamedFailure} from '../src/provider';

test('isStreamedFailure recognises only a StreamedFailure',()=>{
 assert.equal(isStreamedFailure(new StreamedFailure('HTTP 401: This API key has expired.')),true);
 assert.equal(isStreamedFailure(new Error('HTTP 401')),false);
 assert.equal(isStreamedFailure(null),false);
 assert.equal(isStreamedFailure('streamedFailure'),false);
});

test('a streamed provider error is retried and cooled down like a failure without text',()=>{
 const source=readFileSync(new URL('../src/main.ts',import.meta.url),'utf8');
 assert.match(source,/const nothingUsable=!text\.trim\(\)\|\|isStreamedFailure\(error\);/);
 assert.match(source,/if\(isAutoTurn&&!signal\.aborted&&!toolsUsed&&nothingUsable\)this\.butler\.routeCooldowns\.recordFailure/);
 assert.match(source,/const retryable=isAuto&&!signal\.aborted&&autoAttempts<MAX_AUTO_RETRIES&&!toolsUsed&&nothingUsable;/);
});

test('"Reply started after" counts from sending, including model selection and retries',()=>{
 const source=readFileSync(new URL('../src/main.ts',import.meta.url),'utf8');
 // The per-attempt clock must not overwrite the send time.
 assert.doesNotMatch(source,/turnStartedAt=turnStartMs/);
 assert.doesNotMatch(source,/thoughtSeconds\(turnStartMs/);
 assert.equal(source.match(/thoughtSeconds\(turnStartedAt,firstTextAt/g)?.length,2);
});

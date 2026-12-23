import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RouteCooldowns,ROUTE_COOLDOWN_SECONDS,providerOutageKind} from '../src/route-cooldowns';
import {classifyOpencodeFailure} from '../src/opencode-availability';

test('signed-out and missing CLIs are told apart from one model failing',()=>{
 for(const message of ['Reconnect OpenCode Console to continue.','401 Unauthorized','You are not logged in. Run `claude login`.','Your session has expired, sign in again','Authentication failed'])
  assert.equal(providerOutageKind(message),'signed-out',message);
 for(const message of ['Codex could not be started: spawn codex ENOENT','agy: command not found','Hermes Agent is not installed'])
  assert.equal(providerOutageKind(message),'missing',message);
 for(const message of ['Hermes could not select the chosen model. Run hermes model in a terminal to check its account, then reconnect and retry.','Stopped.','The model returned an empty reply.'])
  assert.equal(providerOutageKind(message),null,message);
});

test('a signed-out provider is skipped across turns until it answers, is reconnected or the wait passes',()=>{
 const cooldowns=new RouteCooldowns(),now=1_000_000;
 assert.equal(cooldowns.recordFailure('hermes','m1','401 Unauthorized',now),'signed-out');
 assert.equal(cooldowns.providerOutage('hermes',now+60)?.reason,'signed-out');
 assert.equal(cooldowns.providerOutage('hermes',now+ROUTE_COOLDOWN_SECONDS),null);
 cooldowns.recordFailure('hermes','m1','401 Unauthorized',now);
 cooldowns.clearProvider('hermes');
 assert.equal(cooldowns.providerOutage('hermes',now),null);
 cooldowns.recordFailure('gemini','m1','Not logged in',now);
 cooldowns.recordSuccess('gemini','m2');
 assert.equal(cooldowns.providerOutage('gemini',now),null);
});

test('OpenCode sign-in refusals block one account, not every OpenCode model',()=>{
 const cooldowns=new RouteCooldowns(),now=1_000_000;
 assert.equal(cooldowns.recordFailure('opencode','opencode/muse-ember-1.1-free','Reconnect OpenCode Console to continue.',now),null);
 assert.equal(cooldowns.providerOutage('opencode',now),null);
 assert.equal(classifyOpencodeFailure('Reconnect OpenCode Console to continue.').scope,'account');
 assert.equal(cooldowns.recordFailure('opencode','x','spawn opencode ENOENT',now),'missing');
});

test('a model that failed before answering is left out of the next offers, unless it is the only one',()=>{
 const cooldowns=new RouteCooldowns(),now=1_000_000,key=(m:string)=>m;
 cooldowns.recordFailure('hermes','opencode-go:iceman','Hermes could not select the chosen model. Run hermes model in a terminal to check its account, then reconnect and retry.',now);
 assert.equal(cooldowns.providerOutage('hermes',now),null);
 assert.deepEqual(cooldowns.usable('hermes',['opencode-go:iceman','kimi'],key,now),['kimi']);
 assert.deepEqual(cooldowns.usable('hermes',['opencode-go:iceman'],key,now),['opencode-go:iceman']);
 assert.deepEqual(cooldowns.usable('hermes',['opencode-go:iceman','kimi'],key,now+ROUTE_COOLDOWN_SECONDS),['opencode-go:iceman','kimi']);
 cooldowns.recordFailure('hermes','kimi','timeout',now);
 cooldowns.recordSuccess('hermes','kimi');
 assert.equal(cooldowns.modelCooling('hermes','kimi',now),false);
});

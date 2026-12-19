import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import {HermesBridge} from '../src/hermes';
import {OpencodeBridge} from '../src/opencode';
import {PROVIDER_WARM_MS} from '../src/warm';

for(const Bridge of [CodexBridge,GeminiBridge,HermesBridge,OpencodeBridge]){
 test(Bridge.name+' rests only after the last release and cancels pending rest on disconnect',async()=>{
  assert.equal(PROVIDER_WARM_MS,90_000);
  const bridge=new Bridge(15);
  const attach=()=>Object.assign(bridge,{child:{stdin:{end:()=>{}},kill:()=>{},exitCode:0,signalCode:null}});
  attach();
  const first=bridge.hold(),second=bridge.hold();
  await first();
  await delay(30);
  assert.ok(bridge.running);
  await second();
  assert.ok(bridge.running);
  const next=bridge.hold();
  await delay(30);
  assert.ok(bridge.running);
  await next();
  await delay(30);
  assert.equal(bridge.running,false);
  assert.match(bridge.status,/resting/);
  attach();
  await bridge.hold()();
  bridge.disconnect();
  assert.equal(bridge.running,false);
  attach();
  await delay(30);
  assert.ok(bridge.running,'the old timer cannot stop a later process');
  bridge.disconnect();
 });
}

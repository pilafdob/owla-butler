// Failures that used to shut out a provider or a model for longer than the failure lasted.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {claudeExhaustion,claudeModelFull,exhaustionLabel} from '../src/exhaustion';
import {claudeModelUsage,decodeClaudeUsage,usageWindows} from '../src/usage';
import {remainingUsage} from '../src/auto-route';
import {SessionModelAvailability} from '../src/opencode-availability';
import {providerOutageKind} from '../src/route-cooldowns';
import {CodexBridge} from '../src/codex';

/* eslint-disable @typescript-eslint/no-explicit-any */
const NOW=1_800_000_000,later=new Date((NOW+86_400)*1000).toISOString();
const usage=(windows:Record<string,number>)=>decodeClaudeUsage({rate_limits:Object.fromEntries(Object.entries({five_hour:10,seven_day:20,...windows}).map(([name,utilization])=>[name,{utilization,resets_at:later}]))});

test('limits of other Claude apps and extra usage do not exhaust Claude Code',()=>{
 for(const name of ['extra_usage','seven_day_oauth_apps','seven_day_cowork','seven_day_omelette']){
  const full=usage({[name]:100});
  assert.equal(claudeExhaustion(full,undefined,NOW).exhausted,false,name);
  assert.equal(usageWindows(full).length,2,name);
 }
 for(const name of ['five_hour','seven_day'])assert.equal(claudeExhaustion(usage({[name]:100}),undefined,NOW).exhausted,true,name);
});

test('a full weekly Opus window blocks Opus only',()=>{
 const full=usage({seven_day_opus:100});
 assert.equal(claudeExhaustion(full,undefined,NOW).exhausted,false);
 assert.equal(claudeModelFull(full,'claude-opus-5-6',NOW),true);
 assert.equal(claudeModelFull(full,'opus',NOW+90_000),false,'its reset has passed');
 assert.equal(claudeModelFull(full,'sonnet',NOW),false);
 assert.equal(remainingUsage(claudeModelUsage(full,'sonnet'),NOW)?.remaining,80);
 assert.equal(remainingUsage(claudeModelUsage(full,'opus'),NOW)?.remaining,0);
});

test('a Claude limit error without a reset time is retried, and not shown as a reset',()=>{
 const state=claudeExhaustion(null,'429 Too Many Requests',NOW);
 assert.equal(state.resetsAt,NOW+900);
 assert.match(exhaustionLabel(state),/tries it again after/);
 assert.doesNotMatch(exhaustionLabel(state),/resets/);
});

test('only a refusal that names a model or a plan is remembered across restarts',()=>{
 const gate=new SessionModelAvailability();
 for(const message of ['Codex was not found. Install and sign in to Codex, or choose its executable in settings.','Claude Code was not found. Install Claude Code or choose its executable in settings.','HTTP 403 Forbidden','404 page not found','The selected Codex model is unavailable. Choose a model and retry.'])
  assert.equal(gate.recordFailure('codex','m',message).refused,false,message);
 assert.equal(gate.size,0);
 for(const message of ['Model not found: m','permission denied for model m','This is not included in your plan. 403'])assert.equal(gate.recordFailure('codex','m',message).refused,true,message);
 assert.equal(providerOutageKind('Claude Code was not found. Install Claude Code or choose its executable in settings.'),'missing');
});

test('a Codex that stopped answering is replaced on the next try',async()=>{
 const bridge=new CodexBridge() as any;
 const child={exitCode:0,signalCode:null,pid:undefined,stdin:{end(){},write(){}},once(){},kill(){}};
 Object.assign(bridge,{child,initialized:true,accountType:'chatgpt',connect:async()=>{},request:async(method:string)=>{throw Error('Codex timed out during '+method+'. Reconnect and retry.');}});
 await assert.rejects(bridge.run({executable:'',cwd:'',model:'m',effort:'',instructions:'',text:'',images:[],tools:[],web:false,signal:new AbortController().signal,onText(){},onActivity(){},tool:async()=>''}),/timed out during account\/read/);
 assert.equal(bridge.running,false);
});

test('a signed-out Codex starts again only after its sign-in file changed',async()=>{
 const home=mkdtempSync(join(tmpdir(),'owla-codex-signin-')),before=process.env.CODEX_HOME;
 process.env.CODEX_HOME=home;
 try{
  const bridge=new CodexBridge() as any;let starts=0;
  const child={exitCode:0,signalCode:null,pid:undefined,stdin:{end(){},write(){}},once(){},kill(){}};
  Object.assign(bridge,{child,initialized:true,accountType:'',connectionKey:JSON.stringify(['','x',false]),start:async()=>{starts++;}});
  await bridge.connect('','x',false);
  assert.equal(starts,0);
  writeFileSync(join(home,'auth.json'),'{}');
  await bridge.connect('','x',false);
  assert.equal(starts,1);
 }finally{if(before===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=before;rmSync(home,{recursive:true,force:true});}
});

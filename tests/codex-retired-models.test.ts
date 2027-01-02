import {test} from 'node:test';
import assert from 'node:assert/strict';
import {codexReplacement,currentModels,modelProfile} from '../src/model-profiles';
import {fallbackRoute,routingModels} from '../src/routing';
import {autoEntries,autoFallbackRoute,type ProviderOffer} from '../src/auto-route';
import {CodexBridge,type CodexModel} from '../src/codex';

const efforts=(...values:string[])=>values.map(reasoningEffort=>({reasoningEffort,description:''}));
const entry=(model:string,displayName:string,isDefault=false,supported=['low','medium','high','xhigh','max']):CodexModel=>(
 {id:model,model,displayName,isDefault,defaultReasoningEffort:'medium',supportedReasoningEfforts:efforts(...supported),inputModalities:['text','image'],context:400_000});

// The Codex catalogue as of December 2026 (learn.chatgpt.com/docs/models):
// GPT-6.3 Astra is the bundled default; GPT-5.6 Sol and Terra are retired.
const catalog:CodexModel[]=[
 entry('gpt-6.3-astra','GPT-6.3 Astra',true),
 entry('gpt-6.2-astra','GPT-6.2 Astra'),
 entry('gpt-6.2-sol','GPT-6.2 Sol'),
 entry('gpt-6.1-sol','GPT-6.1 Sol'),
 entry('gpt-6.1-terra','GPT-6.1 Terra',false,['low','medium','high']),
 entry('gpt-6-luna','GPT-6 Luna'),
];

test('a retired Codex model maps to the newest listed version of its family',()=>{
 assert.equal(codexReplacement(catalog,'gpt-5.6-sol')?.model,'gpt-6.2-sol');
 assert.equal(codexReplacement(catalog,'gpt-5.6-terra')?.model,'gpt-6.1-terra');
 assert.equal(codexReplacement(catalog,'gpt-6-astra')?.model,'gpt-6.3-astra');
});

test('no replacement for a listed model, an unknown family, or a newer saved version',()=>{
 assert.equal(codexReplacement(catalog,'gpt-6.2-sol'),undefined);
 assert.equal(codexReplacement(catalog,'gpt-5.5'),undefined);
 assert.equal(codexReplacement(catalog,'gpt-5.3-codex'),undefined);
 assert.equal(codexReplacement(catalog,'gpt-7-sol'),undefined);
 assert.equal(codexReplacement(catalog,''),undefined);
});

test('manual mode resolves a retired saved model to its replacement, not the default',()=>{
 const bridge=new CodexBridge() as any;
 bridge.models=catalog;
 assert.equal(bridge.resolveModel('gpt-5.6-sol').model,'gpt-6.2-sol');
 assert.equal(bridge.resolveModel('gpt-5.6-terra').model,'gpt-6.1-terra');
 assert.equal(bridge.resolveModel('gpt-6.2-astra').model,'gpt-6.2-astra');
 assert.equal(bridge.resolveModel('gpt-5.5'),undefined);
 assert.equal(bridge.resolveModel('').model,'gpt-6.3-astra');
});

test('automatic fallback keeps a retired choice in its family and its effort when offered',()=>{
 const models=routingModels(catalog,false);
 assert.deepEqual(fallbackRoute(models,{model:'gpt-5.6-sol',effort:'high'}),{model:'gpt-6.2-sol',effort:'high'});
 // Terra 6.1 offers no xhigh, so the replacement's default effort is used.
 assert.deepEqual(fallbackRoute(models,{model:'gpt-5.6-terra',effort:'xhigh'}),{model:'gpt-6.1-terra',effort:'medium'});
 // A model with no family still falls back to the catalogue default.
 assert.deepEqual(fallbackRoute(models,{model:'gpt-5.5',effort:'low'}),{model:'gpt-6.3-astra',effort:'medium'});
 // Other providers keep exact matching.
 assert.deepEqual(fallbackRoute(models,{model:'gpt-5.6-sol',effort:'high'},'opencode'),{model:'gpt-6.3-astra',effort:'medium'});
});

test('cross-provider fallback maps a retired preferred Codex model to its replacement',()=>{
 const offers:ProviderOffer[]=[{provider:'codex',models:catalog,usage:null,plan:'plus',preferred:{model:'gpt-5.6-sol',effort:'low'}}];
 assert.deepEqual(autoFallbackRoute(offers,autoEntries(offers,false),['codex']),{provider:'codex',model:'gpt-6.2-sol',effort:'low',reason:'local selection unavailable'});
});

test('GPT-6.3 Astra is weighed as Astra and replaces 6.2 Astra in automatic selection',()=>{
 assert.deepEqual(modelProfile('codex',catalog[0]),modelProfile('codex',catalog[1]));
 assert.equal(modelProfile('codex',catalog[0]).capability,5);
 const offered=currentModels('codex',catalog).map(model=>model.model);
 assert.deepEqual(offered,['gpt-6.3-astra','gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']);
});

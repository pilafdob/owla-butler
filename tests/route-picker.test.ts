// The one-message override picker: one searchable choice per model and effort.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {overridePillLabels,routeChoices} from '../src/route-picker';
import type {ProviderModel} from '../src/provider';

const model=(id:string,displayName:string,efforts:string[],defaultReasoningEffort=efforts[0],extra:Partial<ProviderModel>={}):ProviderModel=>
 ({id,model:id,displayName,isDefault:false,defaultReasoningEffort,supportedReasoningEfforts:efforts.map(reasoningEffort=>({reasoningEffort,description:''})),...extra});

const items=[
 {provider:'codex' as const,model:model('gpt-6-luna','GPT-6 Luna',['low','medium','high'],'medium')},
 {provider:'claude' as const,model:model('sonnet','Sonnet',['default'])},
 {provider:'opencode' as const,model:model('anthropic/claude-haiku','Claude Haiku',['low'],'low',{providerID:'anthropic'})},
];

test('every model and effort is one choice whose label names provider, model, id and effort',()=>{
 const choices=routeChoices(items);
 assert.equal(choices[0].kind,'automatic','without a current choice Automatic comes first');
 assert.deepEqual(choices.slice(1).map(choice=>choice.label),[
  'Codex · GPT-6 Luna · gpt-6-luna · medium (default)',
  'Codex · GPT-6 Luna · gpt-6-luna · low',
  'Codex · GPT-6 Luna · gpt-6-luna · high',
  'Claude Code · Sonnet · sonnet · default (default)',
  'OpenCode · Claude Haiku (anthropic) · anthropic/claude-haiku · low (default)',
 ]);
 const luna=choices[2];
 assert.ok(luna.kind==='route');
 assert.deepEqual(luna.route,{provider:'codex',model:'gpt-6-luna',effort:'low'});
});

test('Claude Fable carries a short cost note in the override list; the same family elsewhere does not',()=>{
 const labels=(provider:'claude'|'opencode',id:string)=>routeChoices([{provider,model:model(id,'Fable 5.2',['high'])}]).slice(1).map(choice=>choice.label);
 assert.deepEqual(labels('claude','fable'),['Claude Code · Fable 5.2 · fable · high (default) · may use paid credits']);
 assert.deepEqual(labels('claude','sonnet').some(label=>/credits/.test(label)),false);
 assert.deepEqual(labels('opencode','anthropic/claude-fable-5-2').some(label=>/credits/.test(label)),false);
});

test('the current override or last automatic route is listed first, then Automatic',()=>{
 const choices=routeChoices(items,{provider:'codex',model:'gpt-6-luna',effort:'high'});
 assert.equal(choices[0].label,'Codex · GPT-6 Luna · gpt-6-luna · high');
 assert.equal(choices[1].kind,'automatic');
 assert.equal(choices.length,1+5,'nothing is duplicated or lost');
 // An effort the model does not offer is not invented; Automatic leads instead.
 assert.equal(routeChoices(items,{provider:'codex',model:'gpt-6-luna',effort:'xhigh'})[0].kind,'automatic');
 assert.equal(routeChoices(items,{provider:'claude',model:'gpt-6-luna',effort:'low'})[0].kind,'automatic','the provider must match too');
});

test('override pill shows display name and non-default effort, omits default effort, and hides internal system/default labels',()=>{
 const luna=items[0].model;
 const sonnet=items[1].model;
 const onDevice=model('system','Apple on-device model',['default'],'default');
 assert.deepEqual(overridePillLabels({provider:'codex',model:'gpt-6-luna',effort:'high'},luna),{
  text:'GPT-6 Luna · high',
  tooltip:'Next message uses GPT-6 Luna at high effort',
  ariaLabel:'Next message uses GPT-6 Luna at high effort',
 });
 assert.deepEqual(overridePillLabels({provider:'codex',model:'gpt-6-luna',effort:'medium'},luna),{
  text:'GPT-6 Luna',
  tooltip:'Next message uses GPT-6 Luna',
  ariaLabel:'Next message uses GPT-6 Luna',
 },'provider default effort is omitted');
 assert.deepEqual(overridePillLabels({provider:'claude',model:'sonnet',effort:'default'},sonnet),{
  text:'Sonnet',
  tooltip:'Next message uses Sonnet',
  ariaLabel:'Next message uses Sonnet',
 });
 assert.deepEqual(overridePillLabels({provider:'siri',model:'system',effort:'default'},onDevice),{
  text:'Apple on-device model',
  tooltip:'Next message uses Apple on-device model',
  ariaLabel:'Next message uses Apple on-device model',
 },'on-device model uses display name without system or default');
 assert.equal(overridePillLabels({model:'system',effort:'default'}).text,'Apple on-device model','an unresolved Siri id still names the model, never Automatic selection');
 for(const empty of [undefined,{model:'',effort:'default'},{model:'default',effort:'default'}]){
  assert.deepEqual(overridePillLabels(empty),{
   text:'Automatic selection',
   tooltip:'Automatic selection',
   ariaLabel:'Automatic model and reasoning effort',
  });
 }
});

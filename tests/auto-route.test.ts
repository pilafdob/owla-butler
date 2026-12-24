import {test} from 'node:test';import assert from 'node:assert/strict';
import {autoEntries,autoFallbackRoute,canonicalModelKey,calibrateTask,classifyInstructions,decodeTaskClass,nearestEffort,offeredEntries,pickRoute,remainingUsage,scoreEntries,type ProviderOffer,type TaskClass} from '../src/auto-route';
import {currentModels,modelProfile} from '../src/model-profiles';
import {migrateSettings} from '../src/core';
import type {ProviderModel} from '../src/provider';

const efforts=(list:string)=>list.split('/').map(reasoningEffort=>({reasoningEffort,description:''}));
const model=(id:string,displayName:string,list='low/medium/high/xhigh/max',extra:Partial<ProviderModel>={}):ProviderModel=>({id,model:id,displayName,isDefault:false,defaultReasoningEffort:'medium',supportedReasoningEfforts:efforts(list),inputModalities:['text','image'],...extra});
const free=(id:string,name:string,image=true)=>model(id,name,'low/high/max',{cost:{input:0,output:0},context:200000,inputModalities:image?['text','image']:['text']});
const now=1_000_000;
const usage=(remaining:number)=>({rateLimitsByLimitId:{main:{limitId:'main',primary:{usedPercent:100-remaining,windowDurationMins:300,resetsAt:now+3600}}}});

// Trimmed from the live catalogues seen on the test Mac.
const offers=(codexLeft=60,claudeLeft=90):ProviderOffer[]=>[
 {provider:'codex',plan:'plus',usage:usage(codexLeft),models:[model('gpt-6.1-sol','GPT-6.1-Sol'),model('gpt-6-astra','GPT-6-Astra'),model('gpt-6.1-terra','GPT-6.1 Terra'),model('gpt-6-luna','GPT-6-Luna'),model('gpt-6-sol','GPT-6-Sol','low/medium',{description:'Previous generation workhorse model.'})]},
 {provider:'opencode',plan:'',usage:null,models:[free('opencode/big-pickle','Big Pickle',false),free('opencode/deepseek-v4.1-flash-free','DeepSeek V4.1 Flash Free'),free('opencode/nemotron-3.5-super-vl-free','Nemotron 3.5 Super VL Free')]},
 {provider:'claude',plan:'Claude Pro',usage:usage(claudeLeft),models:[model('opus','Opus 5.5'),model('sonnet','Sonnet 5.5'),model('fable','Fable 5.2'),model('haiku','Haiku 5.5'),model('claude-opus-4-6','Opus 4.6')]},
];
const task=(difficulty:number,kind:TaskClass['kind'],tools=false,effort='medium'):TaskClass=>({difficulty,kind,tools,effort});
const route=(t:TaskClass,list=offers())=>pickRoute(autoEntries(list,false),list,t,'codex',now);

test('older generations are not offered to automatic selection',()=>{
 const [codex,,claude]=offers();
 assert.deepEqual(currentModels('codex',codex.models).map(m=>m.id),['gpt-6.1-sol','gpt-6-astra','gpt-6.1-terra','gpt-6-luna']);
 assert.deepEqual(currentModels('claude',claude.models).map(m=>m.id),['opus','sonnet','haiku'],'Fable can bill paid credits, so Automatic never offers it');
 // Free first, then the most capable: the capable family ranks ahead of light variants.
 assert.equal(currentModels('opencode',offers()[1].models)[0].id,'opencode/nemotron-3.5-super-vl-free');
 assert.equal(autoEntries(offers(),true).some(entry=>entry.key==='opencode/big-pickle'),false);
});

test('the manual override lists every model automatic selection curates away',()=>{
 const list=offers();
 // Automatic selection offers current generations and Claude aliases only.
 assert.equal(autoEntries(list,false).some(entry=>entry.key==='gpt-6-sol'),false);
 assert.equal(autoEntries(list,false).some(entry=>entry.key==='claude-opus-4-6'),false);
 // The hand-picked override shows the previous generation and the pinned version.
 assert.equal(offeredEntries(list,false).some(entry=>entry.key==='gpt-6-sol'),true);
 assert.equal(offeredEntries(list,false).some(entry=>entry.key==='claude-opus-4-6'),true);
 assert.equal(offeredEntries(list,false).some(entry=>entry.key==='fable'),true,'Fable stays a choice by hand');
 // No shortlist limit either: every OpenCode model is listed.
 const wide:ProviderOffer={provider:'opencode',plan:'',usage:null,
  models:Array.from({length:8},(_,index)=>free('opencode/model-'+index,'Model '+index))};
 assert.equal(autoEntries([wide],false).length,6);
 assert.equal(offeredEntries([wide],false).length,8);
 // Genuine compatibility still applies: text-only models drop off when images need reading.
 assert.equal(offeredEntries(list,true).some(entry=>entry.key==='opencode/big-pickle'),false);
});

test('the manual override keeps console models visible even when Go meters are exhausted',()=>{
 const offer:ProviderOffer={provider:'opencode',plan:'',usage:null,
  models:[model('opencode/claude-sonnet-5-5','Claude Sonnet 5.5','low/medium/high',{cost:{input:3,output:15}})]};
 // Go paid models are already absent from the offer (their pool was blocked), but
 // the console model the offer still carries is listed unchanged.
 assert.equal(offeredEntries([offer],false).some(entry=>entry.key==='opencode/claude-sonnet-5-5'),true);
});

test('profiles rate unknown free models from their own signals and paid tiers by family',()=>{
 // A plain unknown name with no capability signals stays unproven.
 assert.deepEqual(modelProfile('opencode',free('opencode/iceman-free','Iceman Free')).capability,2);
 assert.equal(modelProfile('opencode',free('x/nemotron-3.5-super-vl-free','Nemotron 3.5 Super VL Free')).capability,3);
 assert.equal(modelProfile('opencode',free('x','DeepSeek Flash')).cost,0);
 // A family OpenCode just added is inferred, not unproven: capable naming
 // or a large context window raises the capability.
 assert.equal(modelProfile('opencode',free('x/atlantis-r2-pro-free','Atlantis R2 Pro Free',false)).capability,3);
 assert.deepEqual(modelProfile('opencode',free('x/atlantis-r2-pro-free','Atlantis R2 Pro Free',false)).strong,['reasoning']);
 assert.equal(modelProfile('opencode',model('x/wide-context-free','Wide Context Free','low/medium',{cost:{input:0,output:0},context:500000})).capability,3);
 // Light variants stay light whatever the signals say.
 assert.equal(modelProfile('opencode',free('x/atlantis-flash-free','Atlantis Flash Free')).capability,2);
 assert.equal(modelProfile('claude',model('haiku','Haiku 5.5')).capability,2);
 assert.equal(modelProfile('codex',model('gpt-6-astra','GPT-6-Astra')).cost,5);
});

test('a newly added OpenCode family is offered to automatic selection ahead of light models',()=>{
 const models=[
  free('opencode/big-pickle','Big Pickle',false),
  free('opencode/atlas-nano-free','Atlas Nano Free'),
  free('opencode/brand-new-family-pro-free','Brand New Family Pro Free'),
  free('opencode/deepseek-v4.1-flash-free','DeepSeek V4.1 Flash Free'),
 ];
 // Free first, then capability: the unknown capable family outranks the
 // light variants instead of being crowded out by the shortlist limit.
 assert.equal(currentModels('opencode',models,2)[0].id,'opencode/brand-new-family-pro-free');
 assert.equal(currentModels('opencode',models,2).some(model=>model.id==='opencode/atlas-nano-free'),false);
});

test('simple questions use a free model; tool work avoids unproven models',()=>{
 assert.equal(route(task(1,'lookup',false,'low')).provider,'opencode');
 // Reading a note for a quick answer is fine on a free model; editing is not.
 assert.equal(route(task(1,'lookup',true,'low')).provider,'opencode');
 const edit=route(task(1,'edit',true,'low'));
 assert.notEqual(edit.provider,'opencode');
 assert.match(edit.model,/luna|haiku/);
});

test('harder work needs a capable model and avoids weak spots',()=>{
 assert.ok(['sonnet','gpt-6.1-sol'].includes(route(task(4,'synthesis',true)).model));
 assert.ok(['opus','gpt-6-astra'].includes(route(task(5,'reasoning',false,'high')).model));
 // Terra is weak at synthesis even though it is capable enough for difficulty 3.
 assert.notEqual(route(task(3,'synthesis',true)).model,'gpt-6.1-terra');
});

test('remaining plan usage shifts the choice and nearly empty plans are avoided',()=>{
 assert.equal(route(task(2,'edit',true),offers(80,20)).provider,'codex');
 assert.equal(route(task(2,'edit',true),offers(20,80)).provider,'claude');
 assert.notEqual(route(task(2,'edit',true),offers(60,10)).provider,'claude');
 assert.equal(remainingUsage(usage(42),now)?.remaining,42);
 // Intentional change (3.7.0 RC audit): a window whose reset has passed is full
 // again, not unknown — a just-reset plan must not carry the unknown-usage penalty.
 assert.equal(remainingUsage({rateLimitsByLimitId:{a:{primary:{usedPercent:100,resetsAt:now-1}}}},now)?.remaining,100);
 // An expired window never masks a still-open tighter one.
 assert.equal(remainingUsage({rateLimitsByLimitId:{a:{primary:{usedPercent:100,resetsAt:now-1}},b:{primary:{usedPercent:70,resetsAt:now+3600}}}},now)?.remaining,30);
});

test('the reason states the classification, the choice and the plan left',()=>{
 assert.match(route(task(2,'edit',true)).reason,/^difficulty 2 edit with tools → .+cost \d\/5, \d+% of the 5-hour window left$/);
});

test('classification output is validated and close kinds are mapped',()=>{
 assert.deepEqual(decodeTaskClass('{"difficulty":2,"kind":"summary","tools":true,"effort":"low"}'),{difficulty:2,kind:'lookup',tools:true,effort:'low'});
 assert.equal(decodeTaskClass('{"difficulty":3,"kind":"debugging","tools":false,"effort":"medium"}').kind,'reasoning');
 assert.equal(decodeTaskClass('{"difficulty":9,"kind":"multi-source synthesis","tools":false,"effort":"high"}').difficulty,5);
 assert.equal(decodeTaskClass('{"difficulty":2,"kind":"dance","tools":false,"effort":"low"}').kind,'lookup');
 assert.throws(()=>decodeTaskClass('{"kind":"edit","tools":false,"effort":"low"}'));
 assert.throws(()=>decodeTaskClass('{"difficulty":2,"kind":"edit","tools":false,"effort":"ultra"}'));
 assert.match(classifyInstructions(),/Classify this Obsidian request as data/);
});

test('efforts snap to what the chosen model supports',()=>{
 assert.equal(nearestEffort(model('a','A','low/high/max'),'medium'),'low');
 assert.equal(nearestEffort(model('a','A','low/high/max'),'xhigh'),'high');
 assert.equal(nearestEffort(model('a','A','default',{defaultReasoningEffort:'default'}),'high'),'default');
});

test('without Apple’s model the preferred provider and its chosen model are used',()=>{
 const list=offers();list[2].preferred={model:'sonnet',effort:'low'};
 assert.deepEqual(autoFallbackRoute(list,autoEntries(list,false),['claude','codex','opencode']),{provider:'claude',model:'sonnet',effort:'low',reason:'local selection unavailable'});
 assert.throws(()=>autoFallbackRoute([],[],['codex']));
});

test('the Automatic provider setting persists and defaults off',()=>{
 assert.equal(migrateSettings({}).automaticProvider,false);
 assert.equal(migrateSettings({schemaVersion:3,automaticProvider:true}).automaticProvider,true);
});

test('calibration keeps long writing from one source off frontier models and max effort',async()=>{
 const {calibrateTask}=await import('../src/auto-route');
 const ctx={attachments:[{kind:'pdf' as const,name:'Jamaica Reggae Präsentation.pdf'}],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:true};
 const prompt='write a script to talk for 7+ minutes, for this presentation. add to current note.';
 // What Apple's model actually returned for this request before calibration.
 const task=calibrateTask({difficulty:5,kind:'writing',tools:false,effort:'max'},prompt,ctx);
 assert.deepEqual(task,{difficulty:4,kind:'writing',tools:true,effort:'high',writes:true});
 // With Claude 62% used, the talk script goes to Sonnet, not Opus.
 const list=offers(0,38).filter(offer=>offer.provider==='claude');
 assert.equal(pickRoute(autoEntries(list,false),list,task,'codex',now).model,'sonnet');
 // Effort follows the calibrated difficulty; only rigorous reasoning or research may use max.
 assert.equal(calibrateTask({difficulty:2,kind:'lookup',tools:false,effort:'max'},'describe this pdf').effort,'low');
 assert.equal(calibrateTask({difficulty:3,kind:'writing',tools:false,effort:'xhigh'},'x').effort,'medium');
 assert.equal(calibrateTask({difficulty:5,kind:'reasoning',tools:false,effort:'max'},'prove it').effort,'max');
 assert.equal(calibrateTask({difficulty:5,kind:'lookup',tools:false,effort:'high'},'x').difficulty,2);
 // Edit wording or a document attachment means tools are needed.
 assert.equal(calibrateTask({difficulty:1,kind:'edit',tools:false,effort:'low'},'Fix the typo in this note.').tools,true);
 assert.equal(calibrateTask({difficulty:1,kind:'lookup',tools:false,effort:'low'},'What is 2+2?').tools,false);
});

test('a drained plan makes its expensive tiers much dearer',()=>{
 const half=route(task(3,'writing',false),offers(0,50).filter(offer=>offer.provider==='claude'));
 assert.equal(half.model,'sonnet');
 assert.equal(decodeTaskClass('{"difficulty":2,"kind":"reading","tools":true,"effort":"low"}').kind,'lookup');
 // An unknown kind falls back by difficulty rather than failing the selection.
 assert.equal(decodeTaskClass('{"difficulty":4,"kind":"zzz","tools":true,"effort":"low"}').kind,'synthesis');
});

test('continuity favours the previous model only on the provider that served it',()=>{
 // The same model id on two providers: only the previous provider's entry gets the model bonus.
 const list:ProviderOffer[]=[
  {provider:'codex',plan:'plus',usage:null,models:[model('shared-id','Shared')]},
  {provider:'opencode',plan:'',usage:null,models:[model('shared-id','Shared')]},
 ];
 const entries=offeredEntries(list,false),t=task(1,'lookup');
 const scores=(ctx?:Parameters<typeof scoreEntries>[5])=>new Map(scoreEntries(entries,list,t,'claude',now,ctx).map(item=>[item.entry.provider,item.score]));
 const base=scores();
 const ctx={attachments:[],activeNote:false,selections:0,recentMessages:2,previousImages:0,previousPdfs:0,webSearch:false,previousProvider:'opencode',previousModel:'shared-id'};
 const next=scores(ctx);
 assert.equal(Number((base.get('opencode')!-next.get('opencode')!).toFixed(2)),0.35);
 assert.equal(base.get('codex'),next.get('codex'));
 // B10: continuity bonus is not applied when task kind changes or sameTaskAsPrevious is false.
 const changedKindCtx={...ctx,previousKind:'coding'};
 assert.equal(scores(changedKindCtx).get('opencode'),base.get('opencode'));
 const explicitFalseCtx={...ctx,sameTaskAsPrevious:false};
 assert.equal(scores(explicitFalseCtx).get('opencode'),base.get('opencode'));
});

test('instructions include few-shot Examples and outline preference, and thorough mode adds rationale',async()=>{
 const {autoSchemaFields}=await import('../src/auto-route');
 const instructions=classifyInstructions();
 assert.match(instructions,/Examples:/);
 assert.match(instructions,/Prefer activeNoteOutline over activeNotePreview/);
 assert.deepEqual(Object.keys(autoSchemaFields(false)),['difficulty','kind','tools','effort']);
 assert.deepEqual(Object.keys(autoSchemaFields(true)),['rationale','difficulty','kind','tools','effort']);
 assert.deepEqual(
  decodeTaskClass('{"rationale":"Simple factual lookup.","difficulty":1,"kind":"lookup","tools":false,"effort":"low"}',true),
  {difficulty:1,kind:'lookup',tools:false,effort:'low'}
 );
 assert.throws(()=>decodeTaskClass('{"difficulty":1,"kind":"lookup","tools":false,"effort":"low"}',true),/incomplete thorough/);
});

test('nearestEffort prefers defaultReasoningEffort when within one step of an unsupported effort',()=>{
 const m=model('x','X','low/high',{defaultReasoningEffort:'high'});
 // 'medium' is 1 step from 'low' and 1 step from 'high'; defaultReasoningEffort ('high') wins.
 assert.equal(nearestEffort(m,'medium'),'high');
});

test('optimization modes (cost, balance, intelligence) shift candidate scoring and selection',()=>{
 const list=offers(70,70);
 const entries=autoEntries(list,false);
 // A difficulty-3 coding task where free OpenCode (capability 3) competes with Sonnet/Sol (capability 4).
 const t=task(3,'coding',false,'medium');
 const costChoice=pickRoute(entries,list,t,'codex',now,undefined,'cost');
 const intelChoice=pickRoute(entries,list,t,'codex',now,undefined,'intelligence');
 assert.equal(costChoice.provider,'opencode');
 // Intelligence mode raises the capability floor to 4, selecting a higher-capability paid model.
 assert.notEqual(intelChoice.provider,'opencode');
 assert.ok(['sonnet','gpt-6.1-sol','opus','gpt-6-astra'].includes(intelChoice.model));
});

test('heuristicTaskClass classifies README example prompts without calling FM',async()=>{
 const {heuristicTaskClass}=await import('../src/auto-route');
 const compare=heuristicTaskClass('Compare my biology notes with Exam Plan; cite the exact paths and separate evidence from your suggested schedule.');
 assert.equal(compare?.kind,'synthesis');
 assert.equal(compare?.tools,true);

 const missing=heuristicTaskClass('What information is missing from this note? Don’t invent it.',{
  attachments:[],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false
 });
 assert.equal(missing?.kind,'lookup');
 assert.equal(missing?.tools,true);

 const improve=heuristicTaskClass('Improve this paragraph without changing its citation keys, links or meaning.');
 assert.equal(improve?.kind,'edit');
 assert.equal(improve?.tools,true);

 const transcribe=heuristicTaskClass('Transcribe this faithfully and prepare an insertion below Worked example.',{
  attachments:[{kind:'image',name:'eq.png'}],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false
 });
 assert.equal(transcribe?.kind,'transcription');
 assert.equal(transcribe?.tools,true);

 const summarizePdf=heuristicTaskClass('Summarise this page with its filename and page reference.',{
  attachments:[{kind:'pdf',name:'Study.pdf',page:3}],activeNote:false,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false
 });
 assert.equal(summarizePdf?.kind,'lookup');
 assert.equal(summarizePdf?.tools,true);

 const docs=heuristicTaskClass('Check the official documentation for current Obsidian callout syntax and link the source.');
 assert.equal(docs?.kind,'research');
});

test('heuristic fallback varies selection by task when Foundation Models CLI is unavailable',async()=>{
 const {routeAcrossProviders,clearRoutingCache}=await import('../src/auto-route');
 const {setFoundationModelsCLIOverrideForTests}=await import('../src/routing');
 setFoundationModelsCLIOverrideForTests(false);
 clearRoutingCache();
 try{
  const list=offers(80,80);
  const entries=autoEntries(list,false);
  const controller=new AbortController();
  const simple=await routeAcrossProviders('What is 2+2?',list,entries,'codex',controller.signal);
  const editNote=await routeAcrossProviders('Fix the typo in this note.',list,entries,'codex',controller.signal);
  const proof=await routeAcrossProviders('Provide a rigorous proof by mathematical induction that this invariant holds.',list,entries,'codex',controller.signal);
  assert.equal(simple.provider,'opencode');
  assert.notEqual(editNote.provider,'opencode');
  assert.notEqual(simple.model,editNote.model);
  assert.ok(['opus','gpt-6-astra','sonnet','gpt-6.1-sol'].includes(proof.model));
 }finally{
  setFoundationModelsCLIOverrideForTests(null);
  clearRoutingCache();
 }
});

test('routing decision cache returns cached route without calling FM a second time and invalidates on >5% usage shift',async()=>{
 const {routeAcrossProviders,clearRoutingCache}=await import('../src/auto-route');
 const {setFoundationModelsCLIOverrideForTests,setAskFoundationModelsForTests}=await import('../src/routing');
 setFoundationModelsCLIOverrideForTests(true);
 clearRoutingCache();
 let fmCalls=0;
 setAskFoundationModelsForTests(async()=>{
  fmCalls++;
  return '{"rationale":"Needs careful multi-step analysis.","difficulty":4,"kind":"synthesis","tools":true,"effort":"high"}';
 });
 try{
  const list=offers(80,80);
  const entries=autoEntries(list,false);
  const signal=new AbortController().signal;
  const ctx={attachments:[],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:true,thorough:true};
  const first=await routeAcrossProviders('Nuanced ambiguous synthesis request.',list,entries,'codex',signal,ctx,{nowMs:100_000});
  const second=await routeAcrossProviders('Nuanced ambiguous synthesis request.',list,entries,'codex',signal,ctx,{nowMs:120_000});
  assert.equal(fmCalls,1);
  assert.equal(second.model,first.model);

  // A usage change of >5% invalidates the cache and triggers a fresh FM call.
  const shifted=offers(80,60);
  await routeAcrossProviders('Nuanced ambiguous synthesis request.',shifted,entries,'codex',signal,ctx,{nowMs:130_000});
  assert.equal(fmCalls,2);
 }finally{
  setAskFoundationModelsForTests(null);
  setFoundationModelsCLIOverrideForTests(null);
  clearRoutingCache();
 }
});

test('quality escalation triggers on thin or uncertain replies only when no tools were used and mode is not cost',async()=>{
 const {shouldEscalateQuality,pickEscalationRoute}=await import('../src/auto-route');
 assert.equal(shouldEscalateQuality({text:'Short reply.',toolsUsed:false,mode:'balance'}),true);
 assert.equal(shouldEscalateQuality({text:'I am not sure about the exact formula in your vault, even though this sentence is over one hundred and twenty characters long in total.',toolsUsed:false,mode:'balance'}),true);
 assert.equal(shouldEscalateQuality({text:'Short reply after editing.',toolsUsed:true,mode:'balance'}),false);
 assert.equal(shouldEscalateQuality({text:'Short reply.',toolsUsed:false,mode:'cost'}),false);
 assert.equal(shouldEscalateQuality({text:'Short reply.',toolsUsed:false,mode:'balance',escalations:1}),false);
 assert.equal(shouldEscalateQuality({text:'A comprehensive, detailed explanation that answers the question thoroughly without uncertainty markers and exceeds the minimum length threshold easily.',toolsUsed:false,mode:'balance'}),false);

 const list=offers(80,80);
 const entries=autoEntries(list,false);
 const escalated=pickEscalationRoute({
  entries,
  offers:list,
  task:task(2,'edit',true,'low'),
  exclude:[{provider:'claude',model:'haiku'},{provider:'codex',model:'gpt-6-luna'}],
  home:'codex',
  now,
 });
 assert.ok(escalated);
 assert.ok(!['haiku','gpt-6-luna'].includes(escalated.model));
});

test('personalization history round-trips on disk and applies bounded bonus/penalty and latency penalty',async()=>{
 const {mkdtempSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {
  loadRoutingHistory,
  saveRoutingHistory,
  clearRoutingHistory,
  recordRoutingOutcome,
  personalizationScore,
  latencyPenalty,
 }=await import('../src/routing-history');

 const dir=mkdtempSync(join(tmpdir(),'owla-hist-test-'));
 try{
  let hist=loadRoutingHistory(dir);
  assert.deepEqual(hist,{});
  // Fewer than 3 samples: no personalization adjustment.
  hist=recordRoutingOutcome(hist,{provider:'claude',model:'sonnet',kind:'writing',success:true,latencyMs:1200});
  hist=recordRoutingOutcome(hist,{provider:'claude',model:'sonnet',kind:'writing',success:true,latencyMs:1400});
  assert.equal(personalizationScore(hist,'claude','sonnet','writing'),0);

  // 3rd sample activates the bonus (-0.4 for 100% win rate).
  hist=recordRoutingOutcome(hist,{provider:'claude',model:'sonnet',kind:'writing',success:true,latencyMs:1300});
  assert.equal(personalizationScore(hist,'claude','sonnet','writing'),-0.4);

  // A slow model with failures gets a positive penalty (+0.4) and latency penalty.
  for(let i=0;i<3;i++){
   hist=recordRoutingOutcome(hist,{provider:'codex',model:'gpt-6.1-sol',kind:'writing',success:false,latencyMs:6000});
  }
  assert.equal(personalizationScore(hist,'codex','gpt-6.1-sol','writing'),0.4);
  assert.equal(latencyPenalty(hist,'codex','gpt-6.1-sol'),0.3);
  assert.equal(latencyPenalty(hist,'claude','sonnet'),0);

  saveRoutingHistory(dir,hist);
  const reloaded=loadRoutingHistory(dir);
  assert.equal(personalizationScore(reloaded,'claude','sonnet','writing'),-0.4);
  assert.equal(latencyPenalty(reloaded,'codex','gpt-6.1-sol'),0.3);

  // Verify scoreEntries reflects history and latency.
  const list=offers(80,80);
  const entries=autoEntries(list,false);
  const t=task(3,'writing',false,'medium');
  const withoutHist=new Map(scoreEntries(entries,list,t,'codex',now).map(i=>[i.entry.key,i.score]));
  const withHist=new Map(scoreEntries(entries,list,t,'codex',now,undefined,'balance',reloaded).map(i=>[i.entry.key,i.score]));
  assert.ok(withHist.get('sonnet')!<withoutHist.get('sonnet')!);
  assert.ok(withHist.get('gpt-6.1-sol')!>withoutHist.get('gpt-6.1-sol')!);

  clearRoutingHistory(dir);
  assert.deepEqual(loadRoutingHistory(dir),{});
 }finally{
  rmSync(dir,{recursive:true,force:true});
 }
});

test('calibration loads defaults when file is missing and applies overrides when present',async()=>{
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {KIND_CEILING,reloadRoutingCalibration,resetRoutingCalibration,calibrateTask}=await import('../src/auto-route');

 const missing=reloadRoutingCalibration('/nonexistent/path/routing-calibration.json');
 assert.equal(missing.kindCeiling.lookup,2);
 assert.equal(KIND_CEILING.lookup,2);

 const dir=mkdtempSync(join(tmpdir(),'owla-cal-test-'));
 try{
  const customFile=join(dir,'custom-calibration.json');
  writeFileSync(customFile,JSON.stringify({
   kindCeiling:{lookup:3},
   editVerbs:['tweak'],
   editTargets:['canvas'],
  }));
  reloadRoutingCalibration(customFile);
  assert.equal(KIND_CEILING.lookup,3);
  assert.equal(calibrateTask({difficulty:4,kind:'lookup',tools:false,effort:'medium'},'tweak this canvas').difficulty,3);
  assert.equal(calibrateTask({difficulty:4,kind:'lookup',tools:false,effort:'medium'},'tweak this canvas').tools,true);
 }finally{
  resetRoutingCalibration();
  rmSync(dir,{recursive:true,force:true});
 }
 assert.equal(KIND_CEILING.lookup,2);
});

test('explainability stores bounded decisions in memory and renders collapsible routing details when enabled',async()=>{
 const {clearRoutingDecisions,getRoutingDecisions,renderRoutingDetails}=await import('../src/auto-route');
 clearRoutingDecisions();
 const list=offers(80,80);
 const entries=autoEntries(list,false);
 for(let i=0;i<55;i++){
  pickRoute(entries,list,task(2,'edit',true,'low'),'codex',now);
 }
 const decisions=getRoutingDecisions();
 assert.equal(decisions.length,50);

 const created:{tag:string;text?:string;cls?:string}[]=[];
 const makeContainer=()=>{
  const node={
   createEl:(tag:string,opts?:{text?:string;cls?:string})=>{
    created.push({tag,...opts});
    return makeContainer();
   },
   createDiv:(opts?:string|{text?:string;cls?:string})=>{
    created.push({tag:'div',...(typeof opts==='string'?{cls:opts}:opts)});
    return makeContainer();
   },
  };
  return node;
 };
 assert.equal(renderRoutingDetails(makeContainer() as never,decisions.at(-1)!,false),null);
 assert.equal(created.length,0);
 assert.ok(renderRoutingDetails(makeContainer() as never,decisions.at(-1)!,true));
 assert.ok(created.some(item=>item.tag==='details'&&item.cls==='owla-routing-details'));
 assert.ok(created.some(item=>item.tag==='summary'&&item.text==='Routing details'));
});

test('SessionModelAvailability gates refused models across Codex, Claude and OpenCode for the session',async()=>{
 const {SessionModelAvailability}=await import('../src/opencode-availability');
 const gate=new SessionModelAvailability();
 assert.equal(gate.available('claude','opus'),true);
 const res=gate.recordFailure('claude','opus','Model opus is not included in your subscription plan.');
 assert.equal(res.refused,true);
 assert.equal(gate.available('claude','opus'),false);
 assert.equal(gate.available('claude','sonnet'),true);

 gate.recordFailure('codex','gpt-6-astra','Model hosted outside your workspace privacy regions.');
 assert.equal(gate.available('codex','gpt-6-astra'),false);
 assert.equal(gate.isRegionRestricted('codex','gpt-6-astra'),true);
 gate.clear();
 assert.equal(gate.available('claude','opus'),true);
});

test('calibration corrects what Apple’s model returned in live runs',async()=>{
 const {calibrateTask,decodeTaskClass}=await import('../src/auto-route');
 const ctx=(attachments:{kind:'image'|'pdf'|'note';name:string}[]=[])=>({attachments,activeNote:false,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:true});
 const live=(json:string,prompt:string,c=ctx())=>calibrateTask(decodeTaskClass(json),prompt,c);
 // fm said tools:true for 29 of 30 prompts; a proof, a chart reading or a web check needs no vault tools.
 assert.equal(live('{"difficulty":5,"kind":"research","tools":true,"effort":"max"}','Provide a rigorous proof by mathematical induction that the red-black tree height invariant holds after deletion.').tools,false);
 assert.equal(live('{"difficulty":2,"kind":"vision","tools":true,"effort":"medium"}','Explain what this chart shows about seasonal temperature anomalies.',ctx([{kind:'image',name:'chart.png'}])).tools,false);
 assert.equal(live('{"difficulty":1,"kind":"coding","tools":true,"effort":"low"}','Write a Dataview query to list all notes tagged #project sorted by due date.').kind,'coding');
 // Requests that point into the vault keep the tools.
 assert.equal(live('{"difficulty":2,"kind":"lookup","tools":true,"effort":"low"}','What information is missing from this note?').tools,true);
 assert.equal(live('{"difficulty":3,"kind":"synthesis","tools":true,"effort":"medium"}','Compare my biology notes with the exam plan.').tools,true);
 // Kinds fm confuses.
 const proof=live('{"difficulty":5,"kind":"research","tools":true,"effort":"max"}','Find a counterexample or prove that every connected graph with even degree has an Eulerian circuit.');
 assert.equal(proof.kind,'reasoning');
 assert.equal(proof.difficulty,5);
 const web=live('{"difficulty":1,"kind":"lookup","tools":true,"effort":"low"}','Search the web to verify the latest Obsidian desktop release version.');
 assert.equal(web.kind,'research');
 assert.equal(web.difficulty,2);
 const scan=live('{"difficulty":3,"kind":"writing","tools":true,"effort":"medium"}','Transcribe these handwritten lecture equations into LaTeX.',ctx([{kind:'image',name:'scan1.png'}]));
 assert.equal(scan.kind,'transcription');
 assert.equal(scan.difficulty,2);
 assert.equal(scan.effort,'low');
});

test('heuristic sends image questions to vision and talk scripts to writing',async()=>{
 const {heuristicTaskClass}=await import('../src/auto-route');
 const withImage={attachments:[{kind:'image' as const,name:'chart.png'}],activeNote:false,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false};
 assert.equal(heuristicTaskClass('Explain what this chart shows about seasonal temperature anomalies.',withImage)?.kind,'vision');
 assert.equal(heuristicTaskClass('Describe what this architecture diagram image shows.',withImage)?.kind,'vision');
 // Without an image, "explain" stays a lookup.
 assert.equal(heuristicTaskClass('Explain what entropy is.')?.kind,'lookup');
 const pdf={attachments:[{kind:'pdf' as const,name:'Jamaica.pdf'}],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false};
 const script=heuristicTaskClass('write a script to talk for 7+ minutes, for this presentation. add to current note.',pdf);
 assert.equal(script?.kind,'writing');
 assert.equal(script?.tools,true);
 // A real script is still coding.
 assert.equal(heuristicTaskClass('Write a script that renames every file in a folder.')?.kind,'coding');
});

test('heuristic treats canvas, Excalidraw and Bases editing as structural edit work',async()=>{
  const {heuristicTaskClass}=await import('../src/auto-route');
  assert.equal(heuristicTaskClass('edit the canvas on the home page')?.kind,'edit');
  assert.equal(heuristicTaskClass('propose_excalidraw add an arrow to the drawing')?.kind,'edit');
  assert.equal(heuristicTaskClass('update the base formula and views')?.kind,'edit');
  assert.equal(heuristicTaskClass('create a new canvas with a group node')?.kind,'edit');
  // Reading plain text is not caught by this rule.
  assert.equal(heuristicTaskClass('explain the base concept')?.kind,'lookup');
});

test('a short answer to a simple question is not escalated',async()=>{
 const {shouldEscalateQuality}=await import('../src/auto-route');
 assert.equal(shouldEscalateQuality({text:'4',toolsUsed:false,difficulty:1}),false);
 assert.equal(shouldEscalateQuality({text:'Paris.',toolsUsed:false,difficulty:2}),false);
 assert.equal(shouldEscalateQuality({text:'Here is a plan.',toolsUsed:false,difficulty:3}),true);
 assert.equal(shouldEscalateQuality({text:'',toolsUsed:false,difficulty:1}),true);
 assert.equal(shouldEscalateQuality({text:'I cannot determine that.',toolsUsed:false,difficulty:1}),true);
 // A hedge inside a long answer does not rerun the whole turn.
 assert.equal(shouldEscalateQuality({text:'I am not sure which edition you use, so '+'here is the full derivation step by step. '.repeat(12),toolsUsed:false,difficulty:3}),false);
});

test('a free model rounds an unsupported effort up, a paid model down',()=>{
 const paid=model('a','A','low/high/max');
 // As OpenCode lists Nemotron Free: a default of medium it does not support.
 const free=model('f','F','low/high/max',{cost:{input:0,output:0}});
 assert.equal(nearestEffort(paid,'medium'),'low');
 assert.equal(nearestEffort(free,'medium'),'high');
 // routingModels rewrites the unsupported default to the first option, low; the tie still rounds up.
 assert.equal(nearestEffort({...free,defaultReasoningEffort:'low'},'medium'),'high');
 assert.equal(nearestEffort({...free,defaultReasoningEffort:'low'},'low'),'low');
});

test('multi-source wording without a listed verb is not mistaken for a quick lookup',async()=>{
 const {heuristicTaskClass}=await import('../src/auto-route');
 // Short prompts used to fall through to a difficulty-1 lookup, with and without Apple's model.
 assert.equal(heuristicTaskClass('Weave these readings into one argument about heat islands.'),null);
 assert.equal(heuristicTaskClass('Weave these readings into one argument about heat islands.',undefined,true)?.kind,'synthesis');
 assert.equal(heuristicTaskClass('Go through this week and connect ideas to last semester.',undefined,true)?.kind,'synthesis');
 assert.equal(heuristicTaskClass('What is 2+2?')?.kind,'lookup');
});

test('note-changing work avoids models with unproven OWLA tools unless the paid plan is scarce or the mode is Cost',async()=>{
 const {calibrateTask}=await import('../src/auto-route');
 const ctx={attachments:[{kind:'pdf' as const,name:'Jamaica.pdf'}],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:true};
 // What live fm returns for the talk-script request: difficulty 3 writing.
 const write=calibrateTask({difficulty:3,kind:'writing',tools:true,effort:'medium'},'write a script to talk for 7+ minutes, for this presentation. add to current note.',ctx);
 assert.equal(write.writes,true);
 const read=calibrateTask({difficulty:3,kind:'writing',tools:true,effort:'medium'},'write a script to talk for 7+ minutes from this presentation.',ctx);
 assert.equal(read.writes,false);
 // Reading the note is not writing it.
 assert.equal(calibrateTask({difficulty:2,kind:'lookup',tools:true,effort:'low'},'What information is missing from this note?').writes,false);
 assert.equal(calibrateTask({difficulty:3,kind:'synthesis',tools:true,effort:'medium'},'Compare these lecture PDFs and combine their key theorems into a revision note.').writes,true);
 const list=offers(70,80);
 const entries=autoEntries(list,false);
 assert.notEqual(pickRoute(entries,list,write,'codex',now,undefined,'balance').provider,'opencode');
 assert.equal(pickRoute(entries,list,write,'codex',now,undefined,'cost').provider,'opencode');
 // An answer in chat may still use the free model.
 assert.equal(pickRoute(entries,list,read,'codex',now,undefined,'balance').provider,'opencode');
 // Nearly drained paid plans hand note edits back to the free model.
 const scarce=offers(20,20);
 assert.equal(pickRoute(autoEntries(scarce,false),scarce,write,'codex',now,undefined,'balance').provider,'opencode');
});

test('privacy mode still gives Apple’s model the request, and distinct requests are not served one cached route',async()=>{
 const {routeAcrossProviders,clearRoutingCache,setDistilledRouterDisabledForTests}=await import('../src/auto-route');
 setDistilledRouterDisabledForTests(true);
 const {setAskFoundationModelsForTests,setFoundationModelsCLIOverrideForTests,buildRoutingContext}=await import('../src/routing');
 const seen:string[]=[];
 setFoundationModelsCLIOverrideForTests(true);
 setAskFoundationModelsForTests(async(instructions,prompt)=>{
  seen.push(prompt);
  assert.doesNotMatch(instructions,/Secret Folder|Patient/);
  return '{"difficulty":3,"kind":"synthesis","tools":true,"effort":"medium"}';
 });
 clearRoutingCache();
 try{
  const list=offers(80,80);
  const entries=autoEntries(list,false);
  const ctx=(prompt:string)=>buildRoutingContext({prompt,attachments:[{kind:'folder',name:'Secret Folder'}],activeNoteText:'# Patient\nbody',selections:[],recentMessages:[],previousImages:0,previousPdfs:0,webSearch:false,privacyMode:true});
  const first='Go through these and tell me how they hang together for the exam.';
  const second='Go through these and tell me which ones I can archive now.';
  await routeAcrossProviders(first,list,entries,'codex',new AbortController().signal,ctx(first));
  await routeAcrossProviders(second,list,entries,'codex',new AbortController().signal,ctx(second));
  assert.deepEqual(seen,[first,second]);
 }finally{
  setDistilledRouterDisabledForTests(false);
  setAskFoundationModelsForTests(null);
  setFoundationModelsCLIOverrideForTests(null);
  clearRoutingCache();
 }
});

test('the distilled router settles confident requests without Apple’s model and does not trust its tool guess',async()=>{
 const {routeAcrossProviders,clearRoutingCache,distilledTaskClass,DISTILLED_MIN_CONFIDENCE}=await import('../src/auto-route');
 const {setAskFoundationModelsForTests,setFoundationModelsCLIOverrideForTests}=await import('../src/routing');
 let asked=0;
 setFoundationModelsCLIOverrideForTests(true);
 setAskFoundationModelsForTests(async()=>{asked++;return '{"difficulty":3,"kind":"synthesis","tools":true,"effort":"medium"}';});
 clearRoutingCache();
 try{
  const ctx={attachments:[],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false};
  // A German edit command the regex fast path used to call a lookup.
  const edit=distilledTaskClass('mach aus der Liste eine Tabelle',ctx as any);
  assert.ok(edit.confidence>=DISTILLED_MIN_CONFIDENCE);
  assert.equal(edit.task.kind,'edit');
  assert.equal(edit.task.tools,true);
  // A standalone question keeps tools off even though the router guesses yes.
  const question=distilledTaskClass('What is the capital of Austria?',{...ctx,activeNote:false} as any);
  assert.equal(question.task.tools,false);
  const list=offers(80,80);
  const route=await routeAcrossProviders('mach aus der Liste eine Tabelle',list,autoEntries(list,false),'codex',new AbortController().signal,ctx as any);
  assert.equal(route.task.kind,'edit');
  assert.equal(asked,0);
 }finally{
  setAskFoundationModelsForTests(null);
  setFoundationModelsCLIOverrideForTests(null);
  clearRoutingCache();
 }
});

test('single-provider selection settles clear requests locally and leaves the rest to Apple’s model',async()=>{
 const {quickPerProviderRoute}=await import('../src/auto-route');
 const claude=offers(80,80).find(offer=>offer.provider==='claude')!.models;
 const quick=quickPerProviderRoute('Fix the typo in this note.',claude,'claude');
 assert.ok(quick);
 assert.equal(quick.task.kind,'edit');
 assert.equal(quickPerProviderRoute('Go through these and tell me how they hang together for the exam, then plan my week around it.',claude,'claude',{attachments:[{kind:'folder',name:'W7'}],activeNote:false,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false}),null);
 // Thorough selection always asks Apple's model.
 assert.equal(quickPerProviderRoute('Fix the typo in this note.',claude,'claude',{attachments:[],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false,thorough:true}),null);
});

test('the on-device warm-up runs at most once per warm window',async()=>{
 const {prewarmFoundationModels,foundationModelsLastUse,resetFoundationModelsWarmthForTests,setAskFoundationModelsForTests,setFoundationModelsCLIOverrideForTests,FOUNDATION_MODELS_WARM_MS}=await import('../src/routing');
 setFoundationModelsCLIOverrideForTests(true);
 setAskFoundationModelsForTests(async()=>'{}');
 resetFoundationModelsWarmthForTests();
 try{
  await prewarmFoundationModels(1_000_000);
  assert.equal(foundationModelsLastUse(),1_000_000);
  await prewarmFoundationModels(1_000_000+FOUNDATION_MODELS_WARM_MS-1);
  assert.equal(foundationModelsLastUse(),1_000_000);
  await prewarmFoundationModels(1_000_000+FOUNDATION_MODELS_WARM_MS);
  assert.equal(foundationModelsLastUse(),1_000_000+FOUNDATION_MODELS_WARM_MS);
  setFoundationModelsCLIOverrideForTests(false);
  await prewarmFoundationModels(9_000_000);
  assert.equal(foundationModelsLastUse(),1_000_000+FOUNDATION_MODELS_WARM_MS);
 }finally{
  setAskFoundationModelsForTests(null);
  setFoundationModelsCLIOverrideForTests(null);
  resetFoundationModelsWarmthForTests();
 }
});

test('calibrateTask handles a context with no attachments array', () => {
 const task = decodeTaskClass('{"difficulty":2,"kind":"lookup","tools":false,"effort":"low"}');
 const result = calibrateTask(task, 'what is 2+2?', {activeNote: false, selections: 0, recentMessages: 0, previousImages: 0, previousPdfs: 0, webSearch: true} as never);
 assert.equal(result.tools, false);
});

test('autoEntries keeps context-window filtering when called as a fallback', () => {
 const wide = model('wide-model', 'Wide', 'low/high', {context: 1000000});
 const narrow = model('narrow-model', 'Narrow', 'low/high', {context: 1000});
 const offer: ProviderOffer = {provider: 'codex', plan: 'plus', usage: null, models: [wide, narrow]};
 assert.equal(autoEntries([offer], false, 500000).some(entry => entry.key === 'narrow-model'), false);
 assert.equal(autoEntries([offer], false, 500000).some(entry => entry.key === 'wide-model'), true);
});

test('a German edit of a large active note is not routed to a free or tool-unproven model',()=>{
 const list=offers(),entries=autoEntries(list,false);
 const ctx=(chars:number)=>({attachments:[],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:false,activeNoteChars:chars});
 const prompt='nein, füge und kombinire zu der ersten Liste die du gemacht hast.';
 const edit=calibrateTask(task(3,'synthesis'),prompt,ctx(61_376) as any);
 assert.equal(edit.writes,true);
 const large=scoreEntries(entries,list,edit,'codex',now,ctx(61_376) as any)[0];
 assert.notEqual(large.entry.provider,'opencode');
 assert.ok(large.profile.cost>0);
 // The size of the note itself weighs against free models for edits.
 const freeScore=(chars:number)=>scoreEntries(entries,list,edit,'codex',now,ctx(chars) as any).find(item=>item.profile.cost===0)!.score;
 assert.ok(freeScore(61_376)>=freeScore(3_000)+3);
});

test('the OpenCode shortlist takes turns across sources and fills slots a small source leaves free',()=>{
 const m=(id:string,providerID:string,free:boolean)=>({id,model:id,displayName:id,providerID,isDefault:false,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'medium',description:''}],cost:free?{input:0,output:0}:{input:1,output:2}});
 const models=[m('small/a-free','small',true),...Array.from({length:10},(_,i)=>m('big/model-'+i,'big',i<3))];
 const picked=currentModels('opencode',models as never,6);
 assert.equal(picked.length,6,'no slot is wasted');
 assert.ok(picked.some(model=>model.id==='small/a-free'),'every source is represented');
 assert.equal(picked.filter(model=>model.id.startsWith('big/')).length,5);
 const single=currentModels('opencode',models.filter(model=>model.providerID==='big') as never,6);
 assert.equal(single.length,6);
});

test('an active drawing makes a visual request vision/edit work, not a cheap text lookup',async()=>{
 const {heuristicTaskClass}=await import('../src/auto-route');
 // The real failure: "add a graph, describing this calculation" with an active
 // Excalidraw drawing but no drawing keyword in the prompt.
 const addGraph=heuristicTaskClass('add a graph, describing this calculation',{attachments:[],needsImage:true} as never);
 assert.ok(addGraph);assert.equal(addGraph!.kind,'edit');assert.ok(addGraph!.difficulty>=2);
 const interpret=heuristicTaskClass('what does this show?',{attachments:[],needsImage:true} as never);
 assert.ok(interpret);assert.equal(interpret!.kind,'vision');
 // Without an active drawing the same prompt is not forced into visual work.
 const noDrawing=heuristicTaskClass('add a graph, describing this calculation',{attachments:[]} as never,true);
 assert.ok(noDrawing);assert.notEqual(noDrawing!.kind,'vision');
 // An unrelated question while a drawing happens to be open stays a lookup.
 const unrelated=heuristicTaskClass('What is the capital of France?',{attachments:[],needsImage:true} as never,true);
 assert.ok(unrelated);assert.equal(unrelated!.kind,'lookup');
});

test('Gemini through Antigravity: family profiles, no Orchestrator, Claude models keep Claude ratings',()=>{
 const gemini:ProviderOffer={provider:'gemini',plan:'',usage:usage(80),models:[
  model('gemini-4-hydrogen','Gemini 4 Hydrogen','default/low/medium/high/xhigh'),
  model('gemini-4-neon','Gemini 4 Neon','default/low/medium/high/xhigh'),
  model('gemini-4-carbon','Gemini 4 Carbon','default/low/medium/high'),
  model('orchestrator-carbon','Orchestrator (Carbon)','default'),
  model('claude-opus-5-5','Claude Opus 5.5 (thinking)','default/low/medium/high'),
 ]};
 const profile=(id:string)=>modelProfile('gemini',gemini.models.find(m=>m.id===id)!);
 assert.ok(profile('gemini-4-hydrogen').cost<profile('gemini-4-neon').cost);
 assert.ok(profile('gemini-4-neon').cost<profile('gemini-4-carbon').cost);
 assert.equal(profile('gemini-4-carbon').capability,5);
 assert.deepEqual(profile('claude-opus-5-5'),modelProfile('claude',model('opus','Opus 5.5')));
 assert.equal(currentModels('gemini',gemini.models).some(m=>/orchestrator/i.test(m.id)),false);
 const only=[gemini];
 const pick=(t:TaskClass)=>pickRoute(autoEntries(only,false),only,t,'gemini',now);
 assert.equal(pick(task(1,'lookup')).model,'gemini-4-hydrogen');
 assert.ok(['gemini-4-carbon','claude-opus-5-5'].includes(pick(task(5,'reasoning',false,'high')).model));
 assert.equal(nearestEffort(gemini.models[0],'high'),'high');
 // A Gemini model never borrows Codex's family ratings (the old fallback).
 assert.notDeepEqual(modelProfile('gemini',model('gemini-x-sol','Solstice')),modelProfile('codex',model('gpt-6.1-sol','GPT-6.1-Sol')));
});

test('Automatic never falls back to Claude Fable, even when nothing else is left',()=>{
 const fable=model('fable','Fable 5.2'),pinned=model('claude-fable-5-2','Fable 5.2'),opus=model('claude-opus-5-6','Opus 5.6');
 assert.deepEqual(currentModels('claude',[fable,pinned]),[]);
 // Without aliases the pinned versions are used, still without Fable.
 assert.deepEqual(currentModels('claude',[fable,pinned,opus]).map(m=>m.id),['claude-opus-5-6']);
 // Other providers bill Fable through their own plan or prices, which their ratings already weigh.
 assert.equal(currentModels('gemini',[model('claude-fable-5-2','Claude Fable 5.2')]).length,1);
});

test('Gemini Helium: rated with the everyday models, chosen for coding and organisation, not for hard reasoning',()=>{
 const levels='low/medium/high/xhigh';
 const hydrogen=model('gemini-4-hydrogen','Gemini 4 Hydrogen',levels),helium=model('gemini-helium','Gemini Helium',levels),neon=model('gemini-4-neon','Gemini 4 Neon',levels);
 const pick=(models:ProviderModel[],t:TaskClass)=>{const only:ProviderOffer[]=[{provider:'gemini',plan:'',usage:usage(80),models}];return pickRoute(autoEntries(only,false),only,t,'gemini',now).model;};
 // The free plan lists only the two everyday models.
 assert.equal(pick([hydrogen,helium],task(3,'coding')),'gemini-helium');
 assert.equal(pick([hydrogen,helium],task(3,'organisation',true)),'gemini-helium');
 assert.equal(pick([hydrogen,helium],task(2,'writing')),'gemini-4-hydrogen');
 assert.equal(pick([helium,hydrogen],task(2,'vision')),'gemini-4-hydrogen');
 assert.equal(pick([hydrogen,helium,neon],task(4,'reasoning')),'gemini-4-neon');
});

test('automatic selection keeps only the newest generation of each Codex family',()=>{
 const models=[model('gpt-6-luna','GPT-6-Luna'),model('gpt-5.6-luna','GPT-5.6-Luna'),model('gpt-6.1-sol','GPT-6.1-Sol'),model('gpt-5.6-sol','GPT-5.6-Sol'),model('gpt-6-astra','GPT-6-Astra'),model('codex-auto','Codex Auto')];
 assert.deepEqual(currentModels('codex',models).map(m=>m.id),['gpt-6-luna','gpt-6.1-sol','gpt-6-astra','codex-auto']);
});

test('Automatic picks max effort only for the hardest tasks (difficulty 5 reasoning or research)',async()=>{
 const {pickEscalationRoute}=await import('../src/auto-route');
 // Apple's model sometimes answers max; below the top tier, or for other kinds, it is capped.
 assert.equal(calibrateTask({difficulty:5,kind:'reasoning',tools:false,effort:'max'},'prove that there are infinitely many primes').effort,'max');
 assert.equal(calibrateTask({difficulty:5,kind:'research',tools:false,effort:'max'},'research the evidence on this question in depth').effort,'max');
 for(const difficulty of [1,2,3,4])assert.notEqual(calibrateTask({difficulty,kind:'reasoning',tools:false,effort:'max'},'prove that there are infinitely many primes').effort,'max',`difficulty ${difficulty}`);
 assert.notEqual(calibrateTask({difficulty:5,kind:'coding',tools:false,effort:'max'},'debug this race condition').effort,'max');
 assert.notEqual(calibrateTask({difficulty:5,kind:'writing',tools:false,effort:'max'},'write an essay').effort,'max');
 // Claude Code's Opus at max only when the task itself asked for max.
 const list=offers(80,80).filter(offer=>offer.provider==='claude');
 const entries=autoEntries(list,false);
 assert.equal(pickRoute(entries,list,task(5,'reasoning',false,'max'),'codex',now).effort,'max');
 for(const effort of ['low','medium','high','xhigh'])assert.notEqual(pickRoute(entries,list,task(5,'reasoning',false,effort),'codex',now).effort,'max',effort);
 for(const difficulty of [1,2,3,4])assert.notEqual(pickRoute(entries,list,task(difficulty,'reasoning',false,'high'),'codex',now).effort,'max');
 // A quality escalation raises the difficulty but never the effort to max.
 const escalated=pickEscalationRoute({entries,offers:list,task:task(4,'reasoning',false,'high'),exclude:[],home:'codex',now});
 assert.ok(escalated);
 assert.notEqual(escalated.effort,'max');
});

test('an unsupported effort never rounds up to max',()=>{
 const free=model('f','F','low/high/max',{cost:{input:0,output:0}});
 assert.equal(nearestEffort(free,'xhigh'),'high');
 assert.equal(nearestEffort(model('a','A','medium/max',{defaultReasoningEffort:'max'}),'high'),'medium');
 assert.equal(nearestEffort(model('a','A','medium/max',{defaultReasoningEffort:'max'}),'max'),'max');
 // A model that offers only max still runs at max.
 assert.equal(nearestEffort(model('a','A','max',{defaultReasoningEffort:'max'}),'high'),'max');
});

test('rule 11 leaves short English and German imperative edit commands to the on-device model when a target note is open',async()=>{
 const {heuristicTaskClass}=await import('../src/auto-route');
 const openNote={attachments:[],activeNote:true,selections:0,recentMessages:0,previousImages:0,previousPdfs:0,webSearch:true};
 const noNote={...openNote,activeNote:false};
 const editCommands=[
  'lösch den letzten Absatz',
  'Löschen bitte den letzten Absatz',
  'mach aus der Liste eine Tabelle',
  'delete the duplicate paragraph at the bottom',
  'remove the second bullet',
  'rewrite the intro concisely',
  'turn the list into a table',
  'make these bullets into a checklist',
  'format the references cleanly',
  'fix the broken date',
  'correct the dates above',
  'bold the key definitions',
  'put a summary at the top',
  'add a short takeaway',
  'insert a callout box',
  'replace foo with bar',
  'shorten the first section',
  'translate the opening paragraph',
  'entfern die doppelte Zeile',
  'entfernen der leeren Zeilen',
  'schreib den Abschnitt um',
  'füg eine Überschrift ein',
  'füge ein Beispiel hinzu',
  'formatier das als Tabelle',
  'korrigier die Rechtschreibung',
  'setz die Begriffe fett',
  'ersetz A durch B',
  'kürz die Einleitung',
  'übersetz das ins Englische',
  'Übersetzen ins Deutsche',
 ];
 for(const prompt of editCommands){
  assert.equal(heuristicTaskClass(prompt,openNote,false),null,`expected fast-path null for "${prompt}" with an active note`);
 }
 // Also triggers when context has target-note signals other than activeNote (e.g. activeNoteOutline).
 assert.equal(heuristicTaskClass('lösch den letzten Absatz',{...noNote,activeNoteOutline:'# Heading'},false),null);
 // Ordinary short questions still fast-path to lookup even with an open note.
 assert.equal(heuristicTaskClass('What is 2+2?',openNote,false)?.kind,'lookup');
 assert.equal(heuristicTaskClass('Wer hat Faust geschrieben?',openNote,false)?.kind,'lookup');
 // Without an open/target note, rule 11 still runs as before.
 assert.equal(heuristicTaskClass('lösch den letzten Absatz',noNote,false)?.kind,'lookup');
 // allowFallback=true still returns a TaskClass rather than null.
 assert.ok(heuristicTaskClass('lösch den letzten Absatz',openNote,true));
});

test('a nearly used plan does not send a simple question to its dearest model',()=>{
 const [codex]=offers(5);
 const simple=route(task(1,'lookup',false,'low'),[codex]);
 assert.equal(simple?.model,route(task(1,'lookup',false,'low'),[offers(60)[0]])?.model);
 assert.notEqual(simple?.model,'gpt-6-astra');
});

test('a colon inside a model name is a variant, not a source',()=>{
 const list=['openrouter/qwen/qwen3-coder:free','openrouter/deepseek/deepseek-v4:free','openrouter/z-ai/glm-5:free'].map(id=>({...free(id,id),providerID:'openrouter'}));
 assert.equal(currentModels('opencode',list).length,3);
 const keys=['openrouter/qwen/qwen3-coder:free','openrouter/deepseek/deepseek-v4:free','ollama/llama4:8b','ollama/gemma4:8b'];
 assert.equal(new Set(keys.map(canonicalModelKey)).size,4);
 assert.equal(canonicalModelKey('openrouter/qwen/qwen3-coder:free'),canonicalModelKey('nous:qwen/qwen3-coder'));
});

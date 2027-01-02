/**
 * What each model family is good and bad at, for automatic selection.
 *
 * The live catalogues decide which models and efforts exist. These profiles
 * describe families, so a newer version of a family keeps a sensible profile.
 * `cost` is the relative drain on the user's plan (0 = free, 5 = heaviest);
 * `capability` is the hardest difficulty (1–5) the family handles well.
 * Free OpenCode models carry no curated quality data: a known open-model
 * family is rated by what it is known for, and an unknown name falls back
 * to a profile inferred from what its own catalogue entry reports.
 */

import type {ProviderModel,ProviderId} from './provider';
import {isOpencodeFreeModel} from './opencode-availability';

/** The kinds of work automatic selection distinguishes. */
export const TASK_KINDS=['lookup','edit','writing','transcription','vision','synthesis','organisation','reasoning','research','coding'] as const;
export type TaskKind=typeof TASK_KINDS[number];

export type ModelProfile={cost:number;capability:number;strong:TaskKind[];weak:TaskKind[]};

type Rule={match:RegExp;profile:ModelProfile};

// A provider's model families, rated by tier. When a provider adds a new
// family, add one line with its tier; a newer version of a known family
// matches the same line and keeps its profile.
const CODEX:Rule[]=[
 {match:/luna/i,profile:{cost:1,capability:2,strong:['lookup','edit','transcription'],weak:['reasoning','synthesis','research']}},
 {match:/terra/i,profile:{cost:2,capability:3,strong:['vision','writing','edit','transcription'],weak:['synthesis','reasoning']}},
 {match:/sol/i,profile:{cost:3,capability:4,strong:['synthesis','organisation','coding','research','edit'],weak:[]}},
 {match:/astra/i,profile:{cost:5,capability:5,strong:['reasoning','research','coding'],weak:[]}},
];

// One line per Claude family tier; aliases such as "haiku" or "opus" always match the newest version.
const CLAUDE:Rule[]=[
 {match:/haiku/i,profile:{cost:1,capability:2,strong:['lookup','edit','transcription'],weak:['reasoning','synthesis','research']}},
 {match:/sonnet/i,profile:{cost:2,capability:4,strong:['writing','edit','synthesis','organisation','coding'],weak:[]}},
 {match:/opus/i,profile:{cost:4,capability:5,strong:['reasoning','writing','synthesis','research'],weak:[]}},
 {match:/fable/i,profile:{cost:5,capability:5,strong:['reasoning','research'],weak:[]}},
];

// Gemini through Google's Antigravity CLI. Tiers follow Antigravity's model
// docs and launch posts (antigravity.google/docs/models, Dec 2026): Flash,
// Hydrogen and Helium are the fast everyday models on every plan, Neon the balanced
// default for paid plans, Argon a frontier model for knowledge work, and
// Carbon the deepest and most quota-hungry. All Gemini models share one weekly
// and five-hour quota; Claude models offered through Antigravity draw on a
// separate group and keep Claude's own family ratings.
const GEMINI:Rule[]=[
 {match:/flash/i,profile:{cost:1,capability:2,strong:['lookup','edit','transcription','vision'],weak:['reasoning','synthesis','research']}},
 // Google positions Hydrogen for rapid everyday execution and Neon or Carbon for
 // deep reasoning, so Hydrogen is not sent proofs and research on price alone.
 {match:/hydrogen/i,profile:{cost:1,capability:3,strong:['lookup','edit','writing','transcription','vision'],weak:['reasoning','research']}},
 // Helium (18 Dec 2026) is described as fast and high-efficiency, for focused execution,
 // coding and subagent steps. OWLA rates it level with Hydrogen: Helium leads on coding
 // and vault organisation, Hydrogen on writing, images and transcription.
 {match:/helium/i,profile:{cost:1,capability:3,strong:['lookup','edit','coding','organisation'],weak:['reasoning','research']}},
 {match:/neon/i,profile:{cost:3,capability:4,strong:['coding','reasoning','synthesis','organisation','edit'],weak:[]}},
 {match:/argon/i,profile:{cost:3,capability:4,strong:['research','writing','synthesis','coding'],weak:[]}},
 {match:/carbon/i,profile:{cost:5,capability:5,strong:['reasoning','research','coding'],weak:[]}},
 {match:/\bpro\b/i,profile:{cost:2,capability:3,strong:['synthesis','writing'],weak:[]}},
];

/**
 * Claude Fable can bill paid usage credits: always on Pro and standard team
 * seats, on Max once its share of the weekly limit is used, and `claude -p`
 * does not ask first (code.claude.com/docs/en/model-config, Dec 2026). It is
 * labelled in the model pickers and is never an automatic choice.
 */
export function mayUsePaidCredits(provider:ProviderId,key:string):boolean{
 return provider==='claude'&&/fable/i.test(key);
}
export const PAID_CREDITS_NOTE='may use paid credits';

/** Antigravity's Orchestrator pairs two models per turn and its effort cannot be set: never an automatic choice. */
export function isGeminiOrchestrator(model:ProviderModel):boolean{
 return /orchestrator/i.test(model.id+' '+model.displayName);
}

// Known open-model families behind OpenCode's free tier.
//
// ADDING A NEW MODEL FAMILY: OpenCode adds models often, and every other
// provider can gain families too. To teach automatic mode about one, add a
// single line here — a name pattern matched against the model id and
// display name, and the kinds of work the family is known for. Nothing
// else needs to change: the live catalogue still decides which models,
// prices, modalities, context windows and efforts exist, and a family
// this list does not know yet falls back to the inferred profile below,
// so new arrivals keep routing sensibly until someone curates them.
export const OPEN_FAMILIES:[RegExp,TaskKind[]][]=[
 [/deepseek/i,['reasoning','coding']],
 [/glm/i,['coding','organisation']],
 [/minimax/i,['synthesis','coding']],
 [/nemotron/i,['reasoning']],
 [/mimo/i,['vision','transcription']],
 [/qwen/i,['reasoning','coding']],
 [/kimi/i,['coding','synthesis']],
 [/gemini/i,['vision','synthesis']],
 [/llama/i,['lookup','writing']],
 [/mistral|devstral/i,['coding','writing']],
 [/gpt-oss/i,['reasoning']],
 [/grok/i,['reasoning']],
];

// Priced at zero, or named free such as OpenCode Go's limited-time free models.
const isFree=isOpencodeFreeModel;

export const isFreeModel=isFree;

// Signals an unknown family gives about itself, taken from what the live
// catalogue already reports. Each raises the inferred capability to 3.
const CAPABLE_NAME=/(^|[^a-z])(pro|max|ultra|plus|thinking|reasoner|deep|-r)([^a-z]|$)/i;
function inferredCapability(model:ProviderModel,light:boolean):number{
 if(light)return 2;
 if(CAPABLE_NAME.test(model.id+' '+model.displayName))return 3;
 if((model.context??0)>=400_000)return 3;
 return 2;
}

// Relative drain on the user's OpenCode billing, from the catalogue's price.
function priceTier(model:ProviderModel):number{
 if(isFree(model))return 0;
 const output=model.cost?.output??0;
 return output>30?4:output>12?3:output>4?2:1;
}

function opencodeProfile(model:ProviderModel,upkeep:boolean):ModelProfile{
 const text=model.id+' '+model.displayName;
 const light=/flash|lightning|small|mini|nano|lite/i.test(text);
 // OpenCode carries models from every provider connected in the terminal app,
 // including OpenAI and Anthropic ones. A family OWLA knows natively keeps
 // that family's rating wherever it rides, so "claude-opus through OpenCode"
 // weighs like Claude itself and "gpt-6-luna through OpenCode" like Luna.
 const nativeOpenai=/\bgpt\b|openai/i.test(text)?CODEX.find(rule=>rule.match.test(text))?.profile:undefined;
 const nativeClaude=/claude/i.test(text)?CLAUDE.find(rule=>rule.match.test(text))?.profile:undefined;
 const native=nativeClaude??nativeOpenai;
 // Only the explicit upkeep presets opt into these families. General Auto keeps its conservative proxy ratings.
 if(native){
  const strong=new Set<TaskKind>(native.strong);
  if(model.inputModalities?.includes('image'))strong.add('vision');
  if((model.context??0)>=1_000_000)strong.add('synthesis');
  if(light)strong.add('lookup');
  return {cost:priceTier(model),capability:native.capability,strong:[...strong],weak:upkeep&&!light&&native.capability>=4?[...native.weak]:[...native.weak,'edit','organisation']};
 }
 const family=OPEN_FAMILIES.find(([pattern])=>pattern.test(text))?.[1];
 const strong=new Set<TaskKind>(family??[]);
 if(model.inputModalities?.includes('image'))strong.add('vision');
 if((model.context??0)>=1_000_000)strong.add('synthesis');
 if(light)strong.add('lookup');
 // A family this list does not know yet is rated by its own signals
 // instead of unproven, so models OpenCode adds keep routing sensibly.
 if(!family&&!light&&inferredCapability(model,light)===3)strong.add('reasoning');
 return {
  cost:priceTier(model),
  capability:family&&!light?3:inferredCapability(model,light),
  strong:[...strong],
  // Keep light variants and unproven families out of tool-driven upkeep.
  weak:upkeep&&!light&&/kimi/i.test(text)?[]:[...(light?['reasoning','synthesis','research'] as TaskKind[]:[]),'edit','organisation'],
 };
}

export function modelProfile(provider:ProviderId,model:ProviderModel,upkeep=false):ModelProfile{
 if(provider==='opencode'||provider==='hermes')return opencodeProfile(model,upkeep);
 const text=model.id+' '+model.displayName;
 const rules=provider==='claude'||(provider==='gemini'&&/claude/i.test(text))?CLAUDE:provider==='gemini'?GEMINI:CODEX;
 return rules.find(rule=>rule.match.test(text))?.profile
  ??{cost:3,capability:3,strong:[],weak:[]};
}

/**
 * The model that replaces a saved Codex model the live catalogue no longer
 * lists: the newest listed version of the same family, if it is newer than
 * the saved one. OpenAI retires older versions (gpt-5.6-sol, gpt-5.6-terra)
 * and points their threads at the current version of that family, so a saved
 * choice keeps its tier instead of falling back to the catalogue default,
 * which is the most costly model. Undefined when the saved model is still
 * listed, belongs to no known family, or nothing newer of its family exists.
 */
export function codexReplacement(models:ProviderModel[],saved:string):ProviderModel|undefined{
 if(!saved||models.some(model=>(model.model||model.id)===saved))return undefined;
 const version=(text:string)=>{const match=/gpt-(\d+(?:\.\d+)?)/i.exec(text);return match?Number(match[1]):NaN;};
 const family=CODEX.findIndex(rule=>rule.match.test(saved));
 const savedVersion=version(saved);
 if(family<0||!Number.isFinite(savedVersion))return undefined;
 let best:ProviderModel|undefined;
 let bestVersion=savedVersion;
 for(const model of models){
  const key=model.model||model.id;
  const v=version(key);
  if(CODEX.findIndex(rule=>rule.match.test(key+' '+model.displayName))!==family||!(v>bestVersion))continue;
  best=model;bestVersion=v;
 }
 return best;
}

/**
 * The models worth offering in automatic selection: older generations are
 * dropped when a current one exists.
 */
export function currentModels(provider:ProviderId,models:ProviderModel[],limit=provider==='opencode'||provider==='hermes'?6:8,estimatedTokens?:number):ProviderModel[]{
 const eligible=estimatedTokens!==undefined&&estimatedTokens>0
  ?models.filter(model=>(model.context??200_000)>=estimatedTokens*1.15)
  :models;
 let result=eligible;
 if(provider==='codex'){
  const current=eligible.filter(model=>!/previous generation|older/i.test(model.description??''));
  if(current.length)result=current;
  // Codex can list two generations of one family without marking the older
  // (gpt-5.6-luna next to gpt-6-luna, seen live on macOS); keep the newest.
  const version=(model:ProviderModel)=>{const match=/gpt-(\d+(?:\.\d+)?)/i.exec(model.model||model.id);return match?Number(match[1]):NaN;};
  const family=(model:ProviderModel)=>CODEX.findIndex(rule=>rule.match.test((model.model||model.id)+' '+model.displayName));
  const newest=new Map<number,number>();
  for(const model of result){const f=family(model),v=version(model);if(f>=0&&Number.isFinite(v))newest.set(f,Math.max(newest.get(f)??v,v));}
  result=result.filter(model=>{const f=family(model),v=version(model);return f<0||!Number.isFinite(v)||v>=(newest.get(f)??v);});
 }else if(provider==='claude'){
  // Aliases such as "opus" always point at the newest model of the family.
  const included=eligible.filter(model=>!mayUsePaidCredits(provider,model.id));
  const aliases=included.filter(model=>!model.id.startsWith('claude-'));
  result=aliases.length?aliases:included;
 }else if(provider==='gemini'){
  result=eligible.filter(model=>!isGeminiOrchestrator(model));
 }else{
  const dedupe=(list:ProviderModel[]):ProviderModel[]=>{
   const seen=new Map<string,ProviderModel>();
   for(const model of list){
    // Hermes ids carry a `provider:` prefix (`nous:anthropic/claude-sonnet-5`);
    // strip it so both namespaced and bare forms of one model dedupe together.
    // A colon after a slash belongs to the name (`openrouter/qwen/qwen3-coder:free`).
    const prefix=/^[^/:]+:/.exec(model.id)?.[0]??'';
    const raw=model.id.slice(prefix.length);
    const key=raw.split('/').slice(1).join('/')||raw;
    const current=seen.get(key);
    if(!current){seen.set(key,model);continue;}
    const priceA=(model.cost?.input??0)+(model.cost?.output??0);
    const priceB=(current.cost?.input??0)+(current.cost?.output??0);
    const replace=priceA<priceB
     ||(priceA===priceB&&model.supportedReasoningEfforts.length>current.supportedReasoningEfforts.length)
     ||(priceA===priceB&&model.supportedReasoningEfforts.length===current.supportedReasoningEfforts.length&&model.id.startsWith('opencode-go/')&&!current.id.startsWith('opencode-go/'));
    if(replace)seen.set(key,model);
   }
   return [...seen.values()];
  };
  const unique=dedupe(eligible);
  // Pick from every connected OpenCode source so one source (openrouter's
  // hundreds of models) cannot swamp the shortlist; each source keeps its
  // free-then-capable ordering and free models stay half of each source's slice.
  const bySource=new Map<string,ProviderModel[]>();
  for(const model of unique){
   const source=model.providerID??(provider==='hermes'?'hermes':'opencode');
   const list=bySource.get(source)??[];
   list.push(model);
   bySource.set(source,list);
  }
  const sources=[...bySource.keys()];
  const perSource=Math.max(1,Math.floor(limit/sources.length));
  // Each source's own order: its free models up to half its share, then paid, then the
  // rest of its free models. Sources take turns, so a source with few models leaves its
  // unused slots to the others instead of shrinking the shortlist.
  const queues=sources.map(source=>{
   const list=bySource.get(source)??[];
   const free=list.filter(isFree).sort((a,b)=>modelProfile(provider,b).capability-modelProfile(provider,a).capability);
   const paid=list.filter(m=>!isFree(m)).sort((a,b)=>modelProfile(provider,b).capability-modelProfile(provider,a).capability||((a.cost?.input??0)+(a.cost?.output??0))-((b.cost?.input??0)+(b.cost?.output??0)));
   const freeCap=paid.length?Math.ceil(perSource/2):perSource;
   return [...free.slice(0,freeCap),...paid,...free.slice(freeCap)];
  });
  const picked:ProviderModel[]=[];
  for(let round=0;picked.length<limit&&queues.some(queue=>round<queue.length);round++){
   for(const queue of queues)if(round<queue.length&&picked.length<limit)picked.push(queue[round]);
  }
  result=picked;
 }
 return result.slice(0,limit);
}

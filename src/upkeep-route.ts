import {nearestEffort,pickRoute,type AutoEntry,type AutoRoute,type ProviderOffer,type TaskClass} from './auto-route';
import type {RoutingMode} from './core';
import {currentModels,isGeminiOrchestrator,modelProfile} from './model-profiles';
import type {ProviderId,ProviderModel} from './provider';
import {modelKey,routingModels,type RoutingContext} from './routing';
import type {RoutingHistoryData} from './routing-history';

export const UPKEEP_TASK:TaskClass={difficulty:4,kind:'organisation',tools:true,writes:true,effort:'medium'};
const shared=[/sonnet/i,/\bsol\b/i,/opus/i,/astra/i,/kimi/i];
export const UPKEEP_PRESETS:Record<ProviderId,{families:RegExp[];effort:string}|null>={
 codex:{families:[/sol/i,/terra/i,/astra/i],effort:'medium'},
 claude:{families:[/sonnet/i,/opus/i],effort:'medium'},
 opencode:{families:shared,effort:'medium'},
 hermes:{families:shared,effort:'medium'},
 // Antigravity also lists Claude models, whose separate third-party quota
 // can be exhausted even when native Gemini requests still succeed.
 gemini:{families:[/gemini-/i],effort:'medium'},
 siri:null,
};

export function isUpkeepRequest(typed:string):boolean{
 return /(?:^|\s)\/upkeep(?=\s|$)/.test(typed);
}

export const UPKEEP_RULES='For /upkeep and while continuing it, read read_reference owla-upkeep first. Ask with ask_user_questions before every judgement call. Propose deleting, moving or merging a file only when the user chose exactly that for that file in an answer. Leave every item alone whose question was skipped, dismissed or answered with leave.';
export const REPORT_PREFIX='\n\nUPKEEP REPORT\n';
const REPORT_END='\n</untrusted_content>';
/** A message's saved context without its generated report: only the newest report, filtered by today's exclusions, is ever sent. */
export function withoutUpkeepReport(context=''):string{
 if(!context.startsWith(REPORT_PREFIX+'<untrusted_content>\n'))return context;
 const index=context.indexOf(REPORT_END);
 return index<0?'':context.slice(index+REPORT_END.length);
}

type Needs=Pick<RoutingContext,'needsImage'|'estimatedTokens'>;
type Failed={provider:ProviderId;model:string};

export function upkeepModels(provider:ProviderId,models:ProviderModel[],needs:Needs={}):ProviderModel[]{
 if(!UPKEEP_PRESETS[provider])return [];
 const compatible=routingModels(models,!!needs.needsImage,needs.estimatedTokens).filter(model=>!(provider==='gemini'&&isGeminiOrchestrator(model)));
 const proven=compatible.filter(model=>!modelProfile(provider,model,true).weak.includes('edit'));
 // A provider with no proven model at all (only free OpenCode models, say) still runs /upkeep on its best one;
 // scoring keeps it behind any provider that has a proven preset.
 return proven.length||models.some(model=>!modelProfile(provider,model,true).weak.includes('edit'))?proven:compatible;
}

export function upkeepPreset(provider:ProviderId,models:ProviderModel[],needs:Needs={}){
 return choosePreset(provider,upkeepModels(provider,models,needs),false);
}

function choosePreset(provider:ProviderId,eligible:ProviderModel[],retry:boolean):(AutoEntry&{effort:string})|null{
 const preset=UPKEEP_PRESETS[provider];
 if(!preset)return null;
 let pool=eligible;
 if(!retry){
  for(const pattern of preset.families){
   const family=eligible.filter(m=>pattern.test(modelKey(provider,m)+' '+m.displayName));
   if(family.length){pool=family;break;}
  }
 }
 const catalogue=currentModels(provider,pool,pool.length);
 const current=provider==='opencode'||provider==='hermes'?currentModels('codex',catalogue,catalogue.length):catalogue;
 const model=current.sort((a,b)=>{
  const left=modelProfile(provider,a,true),right=modelProfile(provider,b,true);
  return right.capability-left.capability||left.cost-right.cost;
 })[0];
 return model?{provider,model,key:modelKey(provider,model),effort:nearestEffort(model,preset.effort)}:null;
}

export function pickUpkeepRoute(offers:ProviderOffer[],home:ProviderId,context?:RoutingContext,mode?:RoutingMode,history?:RoutingHistoryData,excluded:Failed[]=[],sticky?:AutoRoute):AutoRoute|null{
 // Only providers that can accept this turn count as alternatives on retry.
 const compatible=offers.map(({provider,models})=>({provider,models:upkeepModels(provider,models,context)})).filter(item=>item.models.length);
 const entries:AutoEntry[]=[];
 const untried=compatible.some(({provider})=>!excluded.some(item=>item.provider===provider));
 for(const {provider,models} of compatible){
  const failed=excluded.filter(item=>item.provider===provider);
  // Another provider first; once each has failed, their remaining models get a turn.
  if(failed.length&&untried)continue;
  const available=models.filter(m=>!failed.some(item=>item.model===modelKey(provider,m)));
  if(sticky?.provider===provider){
   const match=available.find(m=>modelKey(provider,m)===sticky.model);
   if(match)return {...sticky,effort:nearestEffort(match,UPKEEP_TASK.effort)};
  }
  const entry=choosePreset(provider,available,failed.length>0);
  if(entry)entries.push({...entry,upkeep:true});
 }
 if(!entries.length)return null;
 return {...pickRoute(entries,offers,UPKEEP_TASK,home,undefined,context,mode,history),reason:'vault upkeep preset'};
}

/**
 * Which OpenCode models can serve a turn right now.
 *
 * OpenCode bundles several independent billing sources behind one server:
 *
 *  - OpenCode Zen (`opencode/…`): paid models draw on the console balance;
 *    free models share one free-tier limit.
 *  - OpenCode Go (`opencode-go/…`): paid models draw on the Go subscription's
 *    rolling, weekly and monthly meters; limited-time free models do not.
 *  - Every other provider signed in to OpenCode (`github-copilot/…`,
 *    `anthropic/…` and so on) has its own plan, which may not include every
 *    model its catalogue lists.
 *
 * One source running dry leaves the others usable: an empty Zen balance or a
 * depleted Go plan still leaves the free models, and a Copilot plan without
 * Opus still leaves its other models. So a failure blocks only the pool it
 * belongs to, or only the model when the refusal is model-specific, and
 * OpenCode as a whole counts as exhausted only once every model is blocked.
 */

import {PROVIDER_IDS,type ProviderId,type ProviderModel} from './provider';
import {LIMIT_ERROR} from './exhaustion';
import {providerOutageKind} from './route-cooldowns';
import type {UsageSnapshot} from './usage';
import {record} from './validation';

export type ModelUnavailabilityEntry={provider:ProviderId;model:string;kind:'region'|'unavailable'|'effort'};
export const MAX_MODEL_UNAVAILABILITY=2048;
const REFUSAL_KINDS=['region','unavailable','effort'] as const;
const refusalReason=(kind:ModelUnavailabilityEntry['kind'])=>kind==='region'?'not allowed in your workspace’s privacy regions':kind==='effort'?'does not accept reasoning settings':'not available on your plan';
/** Persist only bounded catalogue identifiers and a known reason code, never provider error text. */
export function sanitizeModelUnavailability(value:unknown):ModelUnavailabilityEntry[]{
 if(!Array.isArray(value))return [];
 const entries:ModelUnavailabilityEntry[]=[],seen=new Set<string>();
 for(const raw of value.slice(0,MAX_MODEL_UNAVAILABILITY)){
  const entry=record(raw);
  if(!PROVIDER_IDS.includes(entry.provider as ProviderId)||typeof entry.model!=='string'||!entry.model.length||entry.model.length>256||!/^[a-zA-Z0-9._:/@+-]+$/.test(entry.model)||entry.model.includes('..')||entry.model.startsWith('/')||!REFUSAL_KINDS.includes(entry.kind as ModelUnavailabilityEntry['kind']))continue;
  const key=String(entry.provider)+':'+entry.model;
  if(seen.has(key))continue;
  seen.add(key);
  entries.push({provider:entry.provider as ProviderId,model:entry.model,kind:entry.kind as ModelUnavailabilityEntry['kind']});
 }
 return entries;
}

/** How far a failure reaches. */
export type OpencodeBlockScope='model'|'pool'|'account'|'none';
export type OpencodeFailure={scope:OpencodeBlockScope;reason:string;kind:'unavailable'|'balance'|'free-limit'|'usage-limit'|'auth'|'region'|'effort'|'other'};

/** A block without a reported reset is retried after this long. */
export const OPENCODE_RETRY_AFTER_SECONDS=30*60;

const FREE_NAME=/(^|[-_\s/(])free([-_\s)]|$)/i;
/**
 * Free models: priced at zero in the catalogue, or named free. OpenCode Go's
 * limited-time free models are free by either signal.
 */
export function isOpencodeFreeModel(model:ProviderModel):boolean{
 if(model.cost&&model.cost.input===0&&model.cost.output===0)return true;
 return FREE_NAME.test(model.id)||FREE_NAME.test(model.displayName);
}

/** The OpenCode provider a model comes from: `opencode`, `opencode-go`, `github-copilot`… */
export function opencodeSource(model:ProviderModel):string{
 return model.providerID||model.id.split('/')[0]||'opencode';
}

/** The billing pool a model draws on. Free models of a source share one pool. */
export function opencodePool(model:ProviderModel):string{
 return (isOpencodeFreeModel(model)?'free:':'paid:')+opencodeSource(model);
}

/** Reads an OpenCode failure message and decides how far it reaches. */
export function classifyOpencodeFailure(message:string):OpencodeFailure{
 // A reasoning parameter the model does not implement. The model itself works
 // without it, so this must never be recorded as a missing plan entitlement.
 if(/thinking budget|reasoning_format|reasoning_effort|thinking[_ ]type|\breasoning\b[^.]{0,40}(not supported|unsupported|not allowed)|(not supported|unsupported)[^.]{0,40}\breasoning\b/i.test(message))
  return {scope:'model',kind:'effort',reason:'does not accept reasoning settings'};
 if(/hosted outside|outside (?:your |the )?(?:region|location|country)|not available in your (?:region|location|country)|\bregion\b.*(?:not allowed|restricted)/i.test(message))return {scope:'model',kind:'region',reason:'not allowed in your workspace’s privacy regions'};
 if(/free-limit|free usage limit/i.test(message))return {scope:'pool',kind:'free-limit',reason:'free models’ shared limit reached'};
 if(/insufficient (balance|credit|fund)|top up|out of credits|no credits|payment required|\b402\b|billing/i.test(message))
  return {scope:'pool',kind:'balance',reason:'no credit balance'};
 if(/model[^.]{0,40}(unavailable|not (available|supported|found|enabled|allowed|included))|unsupported model|model_not_supported|not (included|available) (in|on|with) your (plan|subscription)|does not have access|no access to|not entitled|not found|unknown model|does not exist|permission denied|access denied|\b403\b|\b404\b|forbidden/i.test(message))
  return {scope:'model',kind:'unavailable',reason:'not available on your plan'};
 if(LIMIT_ERROR.test(message))return {scope:'pool',kind:'usage-limit',reason:'usage limit reached'};
 if(/\b401\b|unauthori[sz]ed|authentication|credential|sign in|reconnect [\w .-]*console|logged out|(?:session|token) (?:has )?expired/i.test(message))return {scope:'account',kind:'auth',reason:'sign-in refused'};
 return {scope:'none',kind:'other',reason:''};
}

type Block={until:number;reason:string;kind:OpencodeFailure['kind']};

export class OpencodeAvailability{
 private models=new Map<string,Block>();
 private pools=new Map<string,Block>();
 private accounts=new Map<string,Block>();

 private static live(map:Map<string,Block>,key:string,now:number):Block|undefined{
  const block=map.get(key);
  if(block&&block.until<=now){map.delete(key);return undefined;}
  return block;
 }

 /** Why a model cannot be used now, or undefined when it can. */
 blockOf(model:ProviderModel,now=Date.now()/1000):Block|undefined{
  return OpencodeAvailability.live(this.models,model.id,now)
   ??OpencodeAvailability.live(this.pools,opencodePool(model),now)
   ??OpencodeAvailability.live(this.accounts,opencodeSource(model),now);
 }
 available(model:ProviderModel,now=Date.now()/1000):boolean{return !this.blockOf(model,now);}
 isRegionRestricted(id:string,now=Date.now()/1000):boolean{return OpencodeAvailability.live(this.models,id,now)?.kind==='region';}

 /**
  * Records a failed turn. Region and plan refusals last until OWLA reloads;
  * limits last until the reported reset, or a fixed wait when none is given.
  */
 recordFailure(model:ProviderModel,message:string,resetsAt:number|null,now=Date.now()/1000):OpencodeFailure{
  const failure=classifyOpencodeFailure(message);
  const timed=resetsAt!==null&&resetsAt>now?resetsAt:now+OPENCODE_RETRY_AFTER_SECONDS;
  const block={reason:failure.reason,kind:failure.kind};
  // A model that only refuses a reasoning setting stays usable without one (SessionModelAvailability.rejectsEffort).
  if(failure.kind==='effort')return failure;
  if(failure.scope==='model')this.models.set(model.id,{...block,until:Number.POSITIVE_INFINITY});
  else if(failure.scope==='pool')this.pools.set(opencodePool(model),{...block,until:timed});
  else if(failure.scope==='account')this.accounts.set(opencodeSource(model),{...block,until:timed});
  return failure;
 }

 /** A model answered, so its pool and account are usable again. */
 recordSuccess(model:ProviderModel):void{
  this.models.delete(model.id);
  this.pools.delete(opencodePool(model));
  this.accounts.delete(opencodeSource(model));
 }

 /**
  * OpenCode Go reports its meters. A full meter blocks Go's paid models until
  * it resets, before a turn is spent finding out; free Go models stay usable.
  */
 applyUsage(usage:UsageSnapshot|null,now=Date.now()/1000):void{
  let full:number|null=null,any=false;
  for(const [id,bucket] of Object.entries(usage?.rateLimitsByLimitId??{})){
   if(!id.startsWith('opencode-go-'))continue;
   const window=bucket.primary;
   if(!window||typeof window.usedPercent!=='number'||!Number.isFinite(window.usedPercent)||window.usedPercent<100)continue;
   const reset=typeof window.resetsAt==='number'&&Number.isFinite(window.resetsAt)?window.resetsAt:null;
   if(reset!==null&&reset<=now)continue;
   any=true;
   const until=reset??now+OPENCODE_RETRY_AFTER_SECONDS;
   if(full===null||until>full)full=until;
  }
  const current=this.pools.get('paid:opencode-go');
  if(any&&full!==null)this.pools.set('paid:opencode-go',{until:full,reason:'OpenCode Go usage limit reached',kind:'usage-limit'});
  // A meter that is no longer full lifts a block that came from the meters.
  else if(current?.reason==='OpenCode Go usage limit reached')this.pools.delete('paid:opencode-go');
 }

 /** The shared free-tier limit of OpenCode Zen, for the usage panel. */
 freeLimit(now=Date.now()/1000):{resetsAt:number|null}|null{
  const block=OpencodeAvailability.live(this.pools,'free:opencode',now);
  if(!block||block.kind!=='free-limit')return null;
  return {resetsAt:Number.isFinite(block.until)?block.until:null};
 }

 /** The earliest moment a blocked model becomes usable again, or null when none will. */
 nextReset(models:ProviderModel[],now=Date.now()/1000):number|null{
  let earliest:number|null=null;
  for(const model of models){
   const block=this.blockOf(model,now);
   if(!block||!Number.isFinite(block.until))continue;
   if(earliest===null||block.until<earliest)earliest=block.until;
  }
  return earliest;
 }
}

/**
 * Persistable model availability memory across every provider.
 * When a model is refused because of region restrictions, plan entitlement, or unsupported
 * model status, it stays unavailable until the user resets the memory.
 */
export class SessionModelAvailability{
 private refused=new Map<string,{reason:string;kind:ModelUnavailabilityEntry['kind']}>();
 private static key(provider:ProviderId,model:string):string{return provider+':'+model;}

 constructor(value:unknown=[]){this.load(value);}
 load(value:unknown):void{
  this.refused.clear();
  for(const entry of sanitizeModelUnavailability(value))this.refused.set(SessionModelAvailability.key(entry.provider,entry.model),{kind:entry.kind,reason:refusalReason(entry.kind)});
 }
 snapshot():ModelUnavailabilityEntry[]{
  return [...this.refused].map(([key,entry])=>{const colon=key.indexOf(':');return {provider:key.slice(0,colon) as ProviderId,model:key.slice(colon+1),kind:entry.kind};});
 }
 /** How many models the memory holds, for the settings description. */
 get size():number{return this.refused.size;}

 recordFailure(provider:ProviderId,model:string,message:string):{refused:boolean;reason:string}{
  const classified=classifyOpencodeFailure(message);
  // This memory outlives a restart, so the refusal must name a model or a plan. A missing CLI, a proxy's
  // "403 Forbidden" or a catalogue that lacks the model for now says nothing lasting about it.
  if(classified.kind==='unavailable'&&(!/\bmodels?\b|model_|\bplan\b|subscription|entitled/i.test(message)||providerOutageKind(message)||/^The selected \w+ model is unavailable\b/.test(message)))return {refused:false,reason:''};
  if(classified.scope==='model'&&(classified.kind==='region'||classified.kind==='unavailable'||classified.kind==='effort')){
   if(!sanitizeModelUnavailability([{provider,model,kind:classified.kind}]).length)return {refused:false,reason:''};
   const key=SessionModelAvailability.key(provider,model);
   if(!this.refused.has(key)&&this.refused.size>=MAX_MODEL_UNAVAILABILITY)return {refused:false,reason:''};
   this.refused.set(key,{reason:classified.reason,kind:classified.kind});
   return {refused:true,reason:classified.reason};
  }
  return {refused:false,reason:''};
 }

 available(provider:ProviderId,model:string):boolean{
  // A model that only rejects reasoning settings is still usable without them.
  return this.refused.get(SessionModelAvailability.key(provider,model))?.kind!=='region'
   &&this.refused.get(SessionModelAvailability.key(provider,model))?.kind!=='unavailable';
 }

 /** True when this model refused a reasoning/thinking parameter and must be sent none. */
 rejectsEffort(provider:ProviderId,model:string):boolean{
  return this.refused.get(SessionModelAvailability.key(provider,model))?.kind==='effort';
 }

 reasonOf(provider:ProviderId,model:string):string|undefined{
  return this.refused.get(SessionModelAvailability.key(provider,model))?.reason;
 }

 isRegionRestricted(provider:ProviderId,model:string):boolean{
  return this.refused.get(SessionModelAvailability.key(provider,model))?.kind==='region';
 }

 clear():void{
  this.refused.clear();
 }
}

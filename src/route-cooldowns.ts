/**
 * What Automatic selection should skip for a while after a failure.
 *
 * A provider that is signed out or whose CLI is missing fails every turn the
 * same way, and a model that failed before it answered usually fails again.
 * Without a memory, each new turn tried them again and lost about 20 seconds
 * before the retry reached a working model. A failure is remembered for half
 * an hour, or until the provider answers or the user connects it again.
 */
import type {ProviderId} from './provider';

/** How long a provider or model is skipped after it failed. */
export const ROUTE_COOLDOWN_SECONDS=30*60;

const SIGNED_OUT=/\b401\b|unauthori[sz]ed|not (?:signed|logged) in|signed out|logged out|(?:sign|log) ?in (?:again|required|expired|has expired)|(?:session|token|login|credentials?) (?:has |have )?expired|auth(?:entication)? (?:failed|required|expired|error)|invalid (?:api key|credentials?)|reconnect [\w .-]*console|run [`'"]?[\w-]+ (?:auth )?login/i;
const MISSING=/\bENOENT\b|\bwas not found\. Install\b|command not found|not installed|could not be started|no such file or directory|cannot find (?:the )?(?:executable|binary|cli)/i;

export type ProviderOutage={reason:'signed-out'|'missing';until:number};

/** A failure that every model of the provider shares, or null when it may be one model's problem. */
export function providerOutageKind(message:string):ProviderOutage['reason']|null{
 if(MISSING.test(message))return 'missing';
 if(SIGNED_OUT.test(message))return 'signed-out';
 return null;
}

export class RouteCooldowns{
 private providers=new Map<ProviderId,ProviderOutage>();
 private models=new Map<string,number>();
 private static key(provider:ProviderId,model:string){return provider+'\u0000'+model;}

 /**
  * Records a turn that failed before it produced anything. OpenCode serves several
  * accounts, so its sign-in refusals block only that account's models (see
  * OpencodeAvailability) and only a missing CLI takes all of OpenCode out.
  */
 recordFailure(provider:ProviderId,model:string,message:string,now=Date.now()/1000):ProviderOutage['reason']|null{
  const until=now+ROUTE_COOLDOWN_SECONDS;
  const outage=providerOutageKind(message);
  if(outage&&(provider!=='opencode'||outage==='missing')){this.providers.set(provider,{reason:outage,until});return outage;}
  if(model)this.models.set(RouteCooldowns.key(provider,model),until);
  return null;
 }
 /** A model answered: its provider and the model are usable again. */
 recordSuccess(provider:ProviderId,model:string){
  this.providers.delete(provider);
  this.models.delete(RouteCooldowns.key(provider,model));
 }
 /** The user connected or verified the provider by hand, so every memory of it is dropped. */
 clearProvider(provider:ProviderId){
  this.providers.delete(provider);
  for(const key of [...this.models.keys()])if(key.startsWith(provider+'\u0000'))this.models.delete(key);
 }
 providerOutage(provider:ProviderId,now=Date.now()/1000):ProviderOutage|null{
  const outage=this.providers.get(provider);
  if(outage&&outage.until<=now){this.providers.delete(provider);return null;}
  return outage??null;
 }
 modelCooling(provider:ProviderId,model:string,now=Date.now()/1000):boolean{
  const key=RouteCooldowns.key(provider,model),until=this.models.get(key);
  if(until!==undefined&&until<=now){this.models.delete(key);return false;}
  return until!==undefined;
 }
 /**
  * Leaves out cooling models, unless that would leave none: then the provider's
  * own error for the next attempt is more useful than an empty list.
  */
 usable<T>(provider:ProviderId,models:T[],keyOf:(model:T)=>string,now=Date.now()/1000):T[]{
  const ready=models.filter(model=>!this.modelCooling(provider,keyOf(model),now));
  return ready.length?ready:models;
 }
}

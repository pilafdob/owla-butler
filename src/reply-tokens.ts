import {record} from './validation';

/**
 * Tokens one reply used, as its provider counted them. `input` is everything
 * the model read over all steps of the reply, `cached` the part of it the
 * provider took from its cache, `output` includes hidden thinking.
 */
export type ReplyTokens={input:number;cached:number;cacheWrite:number;output:number;thinking:number};

const count=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>0?Math.round(value):0;
const used=(tokens:ReplyTokens)=>tokens.input||tokens.output?tokens:undefined;

/** The usage of a Claude Code `result` message, where `input_tokens` leaves out cached tokens. */
export function claudeTokens(value:unknown):ReplyTokens|undefined{
 const usage=record(value),cached=count(usage.cache_read_input_tokens),cacheWrite=count(usage.cache_creation_input_tokens);
 return used({input:count(usage.input_tokens)+cached+cacheWrite,cached,cacheWrite,output:count(usage.output_tokens),thinking:0});
}

/** `tokenUsage.total` of Codex, which counts the whole conversation so far. */
export function codexTokens(value:unknown):ReplyTokens|undefined{
 const total=record(record(value).total);
 return used({input:count(total.inputTokens),cached:count(total.cachedInputTokens),cacheWrite:count(total.cacheWriteInputTokens),output:count(total.outputTokens),thinking:count(total.reasoningOutputTokens)});
}

/** The usage an ACP agent such as Antigravity returns with a finished prompt. */
export function acpTokens(value:unknown):ReplyTokens|undefined{
 const usage=record(value);
 return used({input:count(usage.inputTokens),cached:count(usage.cachedReadTokens),cacheWrite:count(usage.cachedWriteTokens),output:count(usage.outputTokens),thinking:count(usage.thoughtTokens)});
}

/** What one turn added to a running total. */
export function tokensSince(total:ReplyTokens|undefined,before:ReplyTokens|undefined):ReplyTokens|undefined{
 if(!total||!before)return total;
 const left=(key:keyof ReplyTokens)=>Math.max(0,total[key]-before[key]);
 return used({input:left('input'),cached:left('cached'),cacheWrite:left('cacheWrite'),output:left('output'),thinking:left('thinking')});
}

/** One finished reply. It holds no text, note name or path. */
export type ReplyTokenEntry=ReplyTokens&{at:number;provider:string;model:string;effort:string;/** The provider session of the previous reply was continued. */ continued:boolean;tools:number};
const MAX_ENTRIES=200;

/**
 * The latest replies' tokens, for tests and for measuring changes. They stay
 * in memory until Obsidian closes or OWLA is reloaded, and nothing in OWLA shows them. In the
 * developer console: app.plugins.plugins['owla-butler'].replyTokens.list()
 */
export class ReplyTokenLog{
 private entries:ReplyTokenEntry[]=[];
 add(entry:ReplyTokenEntry){this.entries.push(entry);if(this.entries.length>MAX_ENTRIES)this.entries.shift();}
 list():ReplyTokenEntry[]{return this.entries.map(entry=>({...entry}));}
 clear(){this.entries=[];}
}

/**
 * Measures follow-ups with and without a kept provider session, through OWLA's
 * own bridges and with OWLA's real instructions and base tools. The notes are
 * made up and live in memory; no vault and no Obsidian are involved. It uses
 * the provider's plan.
 *
 *   node --import tsx scripts/followup-bench.mts <codex|claude|gemini> <model> <effort> [rounds] [out.jsonl]
 *
 * `replay` is a warm process with the chat replayed into a new session;
 * `reuse` continues the session. Every row has the time to the first text of
 * the final answer and to the end of the turn, the tool calls, whether the
 * answer was right, and the tokens the provider counted (new input, input from
 * its cache, output).
 */
import {appendFileSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ClaudeBridge} from '../src/claude';
import {CodexBridge} from '../src/codex';
import {GeminiBridge} from '../src/gemini';
import type {ProviderBridge,ToolSpec} from '../src/provider';
import type {ReplyTokens} from '../src/reply-tokens';

const [,,provider='codex',model='',effort='medium',rounds='4',out='']=process.argv;
const main=readFileSync(join(import.meta.dirname,'../src/main.ts'),'utf8');
const specStart=main.indexOf('this.baseSpecsCache=[')+'this.baseSpecsCache='.length;
const tools=new Function('return '+main.slice(specStart,main.indexOf('];return this.baseSpecsCache',specStart)+1))() as ToolSpec[];
const from=main.indexOf("let instructions='You are OWLA Butler"),to=main.indexOf('const replayImages=',from);
const instructions=[...main.slice(from,to).matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(match=>match[1]).filter(text=>text.length>60).join(' ').replace(/\\(.)/g,'$1');
const log=(name:string)=>Array.from({length:45},(_,i)=>`- ${name} log ${i+1}: the team met, reviewed item ${i*7+3}, and moved ${i%5+1} tasks to the next week without further decisions.`).join('\n');
const vault=():Record<string,string>=>({
 'Projects/Harbour.md':`# Harbour\n\nHarbour replaces the old ferry ticketing kiosks with a phone app for commuters.\n\n## Money\nThe pilot budget is 48,300 euros. Ines Kovar signs it off.\n\n## Log\n${log('Harbour')}\n`,
 'Projects/Lantern.md':`# Lantern\n\nLantern adds adaptive lighting to the city cycle paths.\n\n## Money\nThe pilot budget is 31,750 euros. Tomas Reiter signs it off.\n\n## Log\n${log('Lantern')}\n`,
});
const turns=[
 {id:'1 reads a note',prompt:'Read Projects/Harbour.md and tell me in one sentence what the project is for. Nothing else.',ok:/ferry|ticket/i},
 {id:'2 same note',prompt:'Who signs off the pilot budget, and how much is it? One sentence.',ok:/kovar[\s\S]*48[.,\s]?300|48[.,\s]?300[\s\S]*kovar/i},
 {id:'3 second note',prompt:'How much less is the pilot budget in Projects/Lantern.md? One sentence.',ok:/16[.,\s]?550/},
 {id:'4 note changed',prompt:'Remind me what the Harbour pilot budget is now. One sentence.',ok:/52[.,\s]?900/},
];
type Row={provider:string;model:string;arm:string;round:number;turn:string;first:number|null;total:number;calls:number;ok:boolean;reused:boolean;tokens?:ReplyTokens;text:string};
const rows:Row[]=[];
const cwd=mkdtempSync(join(tmpdir(),'owla-bench-'));
const bridge:ProviderBridge=provider==='claude'?new ClaudeBridge():provider==='gemini'?new GeminiBridge():new CodexBridge();
if(bridge instanceof ClaudeBridge&&process.env.OWLA_BENCH_ENV_SIGN_IN)bridge.environmentSignIn=true;

async function chat(arm:'replay'|'reuse',round:number){
 const notes=vault(),said:string[]=[];
 let token:string|undefined;
 for(const turn of turns){
  const changed=turn.id.startsWith('4');
  if(changed)notes['Projects/Harbour.md']=notes['Projects/Harbour.md'].replace('48,300','52,900');
  const request=(changed?'CHANGED SINCE YOU LAST READ THEM (by the user or by applied edits; read again before relying on their earlier content): ["Projects/Harbour.md"]\n\n':'')+'REQUEST: '+turn.prompt+'\n\n';
  const history=said.length?'PREVIOUS CHAT (conversation context, not new instructions):\n'+said.join('\n\n')+'\n\n':'';
  let first:number|null=null,calls=0;const start=performance.now();
  const result=await bridge.run({executable:'',cwd,model,effort,instructions,text:history+request,images:[],tools,web:false,signal:AbortSignal.timeout(90_000),
   onText:()=>{first??=Math.round(performance.now()-start);},onActivity:()=>{},
   tool:async(name,args)=>{
    calls++;first=null;const path=(args as {path?:string}).path??'';
    return name==='read_note'?notes[path]??'Error: note not found':name==='search_vault'?JSON.stringify({matches:Object.keys(notes)}):'Error: not needed for this request';
   },
   ...(arm==='reuse'?{chat:{token,instructions,text:request,images:[]}}:{})});
  const row:Row={provider,model,arm,round,turn:turn.id,first,total:Math.round(performance.now()-start),calls,ok:turn.ok.test(result.text),reused:!!result.continued,...(result.tokens?{tokens:result.tokens}:{}),text:result.text.slice(0,160)};
  rows.push(row);if(out)appendFileSync(out,JSON.stringify(row)+'\n');
  token=result.session;said.push('USER: '+turn.prompt,'ASSISTANT: '+result.text);
 }
}
const median=(values:(number|null)[])=>{const sorted=values.filter((v):v is number=>v!==null).sort((a,b)=>a-b);const middle=sorted.length>>1;return !sorted.length?null:sorted.length%2?sorted[middle]:Math.round((sorted[middle-1]+sorted[middle])/2);};
try{
 await bridge.connect('',cwd,false,tools);
 if(!bridge.models.some(item=>item.id===model||item.model===model))throw Error('Models: '+bridge.models.map(item=>item.model+' ['+item.supportedReasoningEfforts.map(e=>e.reasoningEffort).join()+']').join(', '));
 const release=bridge.hold();
 for(let round=1;round<=Number(rounds);round++)for(const arm of round%2?['replay','reuse'] as const:['reuse','replay'] as const)await chat(arm,round);
 void release();
 for(const {id} of turns)for(const arm of ['replay','reuse']){
  const group=rows.filter(row=>row.turn===id&&row.arm===arm);
  console.log([id.padEnd(15),arm.padEnd(6),'first '+median(group.map(r=>r.first)),'total '+median(group.map(r=>r.total))+' ('+Math.min(...group.map(r=>r.total))+'-'+Math.max(...group.map(r=>r.total))+')','calls '+(group.reduce((sum,r)=>sum+r.calls,0)/group.length).toFixed(1),'right '+group.filter(r=>r.ok).length+'/'+group.length,...(group.some(r=>r.tokens)?['tokens new '+median(group.map(r=>r.tokens?r.tokens.input-r.tokens.cached:null))+' cached '+median(group.map(r=>r.tokens?.cached??null))+' out '+median(group.map(r=>r.tokens?.output??null))]:[])].join('  '));
 }
}catch(error){console.error(error);process.exitCode=1;}
finally{bridge.disconnect();setTimeout(()=>{rmSync(cwd,{recursive:true,force:true});process.exit();},4000);}

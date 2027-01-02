// A stand-in for `codex` used by tests/codex.test.ts. It never contacts a
// model. Usage: node fake-codex.mjs <scenario-dir> <codex arguments...>
//
// <scenario-dir>/scenario.json:
//   {"defaults": {...features}, "pinned": {...features}, "version": "codex-cli 0.169.0"}
// `defaults` are the features `config/read` reports before any `-c` override,
// `-c features.<key>=<true|false>` arguments are applied in order (the last one
// wins, as in Codex 0.169.0), and `pinned` is applied last, like a managed
// settings layer that outranks `-c`. `catalog` lists model metadata that
// `model/list` writes to CODEX_HOME/models_cache.json, like Codex's remote
// catalog fetch, unless `-c model_catalog_json=...` replaces the catalog.
// Each app-server start appends its argv to <scenario-dir>/spawns.jsonl.
import {appendFileSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [dir,...args]=process.argv.slice(2);
const scenario=()=>JSON.parse(readFileSync(join(dir,'scenario.json'),'utf8'));
if(args[0]==='--version'){
 console.log(scenario().version??'codex-cli 0.169.0');
 process.exit(0);
}
appendFileSync(join(dir,'spawns.jsonl'),JSON.stringify(args)+'\n');

const overrides=[];
for(let i=0;i<args.length;i++)if(args[i]==='-c')overrides.push(args[++i]);
const web=overrides.includes('web_search="indexed"')?'indexed':'disabled';

// `scenario.mcp_servers` / `scenario.plugins` list enabled integrations; an
// `-c mcp_servers={"name"={enabled=false},...}` override turns the named ones off.
function integrations(section){
 const result=structuredClone(scenario()[section]??{});
 for(const entry of overrides)if(entry.startsWith(section+'=')){for(const [,name] of entry.matchAll(/"([^"]+)"=\{enabled=false\}/g))result[name]={...result[name],enabled:false};}
 return result;
}
function config(){
 const {defaults={},pinned={}}=scenario();
 const features={...defaults};
 for(const entry of overrides){
  const match=/^features\.([^=]+)=(true|false)$/.exec(entry);
  if(match)features[match[1]]=match[2]==='true';
 }
 Object.assign(features,pinned);
 return {
  notify:[],hooks:scenario().hooks??null,sandbox_mode:'read-only',approval_policy:'never',web_search:web,
  mcp_servers:integrations('mcp_servers'),plugins:integrations('plugins'),features,
  analytics:{enabled:false},feedback:{enabled:false},
  otel:{exporter:'none',trace_exporter:'none',metrics_exporter:'none'},
 };
}

const listed=()=>({data:[{id:'fake',model:'fake',displayName:'Fake',defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low',description:''}]}],nextCursor:null});
const results={
 'initialize':()=>({}),
 'config/read':()=>({config:config()}),
 'hooks/list':params=>scenario().hookInventory??{data:[{cwd:params.cwds[0],hooks:[],warnings:[],errors:[]}]},
 'account/read':()=>({account:{type:'chatgpt',planType:'plus'}}),
 'model/list':()=>{
  // Like Codex, fetch the remote catalog into CODEX_HOME unless model_catalog_json replaces it.
  const catalog=overrides.find(entry=>entry.startsWith('model_catalog_json='));
  if(scenario().catalog&&!catalog&&process.env.CODEX_HOME)writeFileSync(join(process.env.CODEX_HOME,'models_cache.json'),JSON.stringify({fetched_at:'2026-11-22T00:00:00Z',models:scenario().catalog}));
  return listed();
 },
 'account/rateLimits/read':()=>({rateLimits:null}),
};

let buffer='';
process.stdin.setEncoding('utf8');
process.stdin.on('data',chunk=>{
 buffer+=chunk;
 let index;
 while((index=buffer.indexOf('\n'))>=0){
  const line=buffer.slice(0,index);buffer=buffer.slice(index+1);
  if(!line.trim())continue;
  const message=JSON.parse(line);
  if(message.id===undefined)continue;
  appendFileSync(join(dir,'requests.jsonl'),JSON.stringify(message)+'\n');
  if(message.method==='hooks/list'&&scenario().hookInventoryError){process.stdout.write(JSON.stringify({id:message.id,error:{code:-32601,message:'hooks/list unavailable'}})+'\n');continue;}
  const result=results[message.method];
  process.stdout.write(JSON.stringify(result?{id:message.id,result:result(message.params)}:{id:message.id,error:{code:-32601,message:'not supported by fake codex'}})+'\n');
 }
});
process.stdin.on('end',()=>process.exit(0));

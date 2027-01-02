// Stand-in for `hermes acp`. OWLA's MCP server is not passed over ACP but written
// into the private Hermes home, so that file is read here as Hermes would.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {condition,logger,mayIgnoreExit,mcpClient} from './scenario.mjs';
import {serveAcp} from './acp.mjs';

const args=process.argv.slice(2),log=logger('hermes');
if(args[0]==='--version'){console.log(condition('hermes','version','Hermes Agent 0.23.3'));process.exit(0);}
if(args[0]!=='acp'){log('command',{args});process.exit(0);}
log('start',{args,home:process.env.HERMES_HOME});
mayIgnoreExit('hermes');
serveAcp({
 provider:'hermes',log,
 initialize:{protocolVersion:1,agentCapabilities:{promptCapabilities:{image:true}}},
 async connect(){
  const config=readFileSync(join(process.env.HERMES_HOME,'config.yaml'),'utf8');
  const value=key=>{const match=new RegExp('^\\s+'+key+': (".*")$','m').exec(config);return match?JSON.parse(match[1]):'';};
  if(!value('url'))return null;
  const client=mcpClient(value('url'),{authorization:value('Authorization')},log);
  await client.open();return client;
 },
 session:sessionId=>({sessionId,models:{currentModelId:'openai:sim-large',availableModels:[{modelId:'openai:sim-large',name:'Stand-in large'},{modelId:'openai:sim-small',name:'Stand-in small'}]}}),
 async toolCall({name,callId,update}){update({sessionUpdate:'tool_call',toolCallId:callId,title:'mcp__owla__'+name,kind:'other',status:'pending'});return true;},
 webCall:query=>({kind:'web_search',title:'web_search: '+query}),
 failure:message=>({code:-32603,message}),
});

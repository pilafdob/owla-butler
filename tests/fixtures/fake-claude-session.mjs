// A stand-in for `claude` that stays alive between turns, for
// tests/live-session.test.ts. Each reply lists every user message this process
// has received. "HANG" never answers, "DIE" ends the process after the reply,
// and "CRASH" ends it before one. It never contacts a model.
import {createInterface} from 'node:readline';
const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
const seen=[];
for await(const line of createInterface({input:process.stdin})){
 const message=JSON.parse(line);
 if(message.type==='control_request'&&message.request_id==='owla-init')send({type:'control_response',response:{subtype:'success',request_id:'owla-init',response:{}}});
 else if(message.type==='user'){
  const text=message.message.content[0].text;
  seen.push(text);
  if(text.includes('HANG'))continue;
  if(text.includes('CRASH')&&seen.length>1)process.exit(3);
  send({type:'result',subtype:'success',is_error:false,result:JSON.stringify({pid:process.pid,seen}),usage:{input_tokens:3,cache_creation_input_tokens:40,cache_read_input_tokens:seen.length*100,output_tokens:9}});
  if(text.includes('DIE'))setTimeout(()=>process.exit(0),20);
 }
}

import {randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {release} from 'node:os';
import {join} from 'node:path';
import {defaultStorageDirectory,runCli,sanitizedEnv} from './cli';
import {swiftCompiler} from './ocr';

export const SYSTEM_CONTEXT_FALLBACK=4_096;
const PROBE_VERSION='1';
const SOURCE=`import FoundationModels
if #available(macOS 27.0, *) {
    print(SystemLanguageModel.default.contextSize)
}
`;

export function parseSystemContext(output:string):number{
 const text=output.trim(),size=Number(text);
 return /^\d+$/.test(text)&&size>=SYSTEM_CONTEXT_FALLBACK&&size<=65_536?size:SYSTEM_CONTEXT_FALLBACK;
}

/** fm does not report its context window. Publish only a complete build, as for OCR. */
export async function probeSystemContext(kernel:string,storage=defaultStorageDirectory(),compiler=swiftCompiler,run=runCli):Promise<number>{
 try{
  const swiftc=await compiler();
  if(!swiftc)return SYSTEM_CONTEXT_FALLBACK;
  const dir=join(storage,'siri'),binary=join(dir,'owla-context-'+PROBE_VERSION+'-'+kernel);
  const env=sanitizedEnv();
  if(!existsSync(binary)){
   mkdirSync(dir,{recursive:true,mode:0o700});
   const partial=binary+'.partial-'+randomUUID(),source=partial+'.swift';
   try{
    writeFileSync(source,SOURCE,{mode:0o600});
    await run(swiftc,[source,'-o',partial],{env,timeout:60_000,maxBuffer:256*1024});
    renameSync(partial,binary);
   }finally{
    rmSync(source,{force:true});
    rmSync(partial,{force:true});
   }
  }
  return parseSystemContext(await run(binary,[],{env,timeout:5_000,maxBuffer:1024}));
 }catch{return SYSTEM_CONTEXT_FALLBACK;}
}

// Chat and the short-lived Smart Assist bridges must share both the probe and any downgrade.
type ContextState={size:number;probe?:Promise<void>};
const contexts=new Map<string,ContextState>();
export function systemContext(kernel=release()):ContextState{
 let state=contexts.get(kernel);
 if(!state){state={size:SYSTEM_CONTEXT_FALLBACK};contexts.set(kernel,state);}
 return state;
}
export function startSystemContextProbe(platform=process.platform,kernel=release(),probe=probeSystemContext){
 if(platform!=='darwin')return;
 const state=systemContext(kernel);
 return state.probe??=probe(kernel).then(size=>{state.size=size;}).catch(()=>{/* Keep the conservative window for this session. */});
}

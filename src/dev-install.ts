import {createHash} from 'node:crypto';
import {copyFileSync,lstatSync,mkdtempSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

export const files=['manifest.json','styles.css','main.js'] as const;
type FileName=typeof files[number];
export type Bundle=Record<FileName,Buffer>;
export interface Release {
 tag_name:string;
 prerelease:boolean;
 draft:boolean;
 assets:{name:string;size:number;digest:string}[];
}
const pattern=/^(\d+)\.(\d+)\.(\d+)-dev(?:\.([2-9]|[1-9]\d+))?$/;
export function isDeveloper(value:unknown):value is Release{
 const r=value as Partial<Release>|null;
 return r?.prerelease===true && r.draft===false && typeof r.tag_name==='string'
  && pattern.test(r.tag_name) && Array.isArray(r.assets);
}
const stablePattern=/^(\d+)\.(\d+)\.(\d+)$/;
/** A published public release, such as 5.0.0. */
export function isStable(value:unknown):value is Release{
 const r=value as Partial<Release>|null;
 return r?.prerelease===false && r.draft===false && typeof r.tag_name==='string'
  && stablePattern.test(r.tag_name) && Array.isArray(r.assets);
}
/** Every developer build, plus public releases of the installed version or newer. Never an older public release. */
export function isOffered(value:unknown,installedVersion:string):value is Release{
 return isDeveloper(value)||(isStable(value)&&stablePattern.test(installedVersion)&&compareTags(value.tag_name,installedVersion)>=0);
}
/** A public release is newer than every developer build of the same version. */
export function compareTags(a:string,b:string){
 const parts=(tag:string)=>stablePattern.test(tag)?[...tag.split('.').map(Number),Infinity]:pattern.exec(tag)?.slice(1).map(n=>Number(n??1));
 const left=parts(a),right=parts(b);
 if(!left||!right)throw Error('Invalid release tag.');
 for(let i=0;i<4;i++)if(left[i]!==right[i])return left[i]-right[i];
 return 0;
}
export async function download(r:Release,get:(file:FileName)=>Promise<Buffer>,compatible:(min:string)=>boolean){
 if(!isDeveloper(r)&&!isStable(r))throw Error('Expected a published release.');
 const result={} as Bundle;
 for(const file of files){
  const matches=r.assets.filter(a=>a?.name===file);
  const a=matches[0];
  if(matches.length!==1||!Number.isSafeInteger(a.size)||a.size<=0||a.size>32*1024*1024||!a.digest)
   throw Error('Missing or invalid asset metadata for '+file+'.');
  const bytes=await get(file);
  if(bytes.length!==a.size||'sha256:'+createHash('sha256').update(bytes).digest('hex')!==a.digest)
   throw Error('Verification failed for '+file+'.');
  if(file==='manifest.json'){
   const manifest=JSON.parse(bytes.toString()) as {id?:string;version?:string;minAppVersion?:string};
   if(manifest.id!=='owla-butler'||manifest.version!==r.tag_name.split('-')[0]||
    !manifest.minAppVersion||!compatible(manifest.minAppVersion))throw Error('Incompatible OWLA manifest or Obsidian version.');
  }
  result[file]=bytes;
 }
 return result;
}

// Stage beside the originals, on the same volume. No await between the final
// activity check and replacement. Never copy or replace user data.
export function replaceBundle(dir:string,bundle:Bundle,move=renameSync){
 for(const file of files)if(!lstatSync(join(dir,file)).isFile())throw Error('Expected a regular file for '+file+'.');
 const stage=mkdtempSync(join(dir,'.owla-update-'));
 const changed:FileName[]=[];
 const clean=()=>rmSync(stage,{recursive:true,force:true});
 function restore(){
  for(const file of changed)copyFileSync(join(stage,file+'.bak'),join(dir,file));
  clean();
 }
 try{
  for(const file of files){
   copyFileSync(join(dir,file),join(stage,file+'.bak'));
   writeFileSync(join(stage,file),bundle[file],{flag:'wx'});
  }
  for(const file of files){
   move(join(stage,file),join(dir,file));
   changed.push(file);
  }
 }catch(error){
  try{restore();}catch{throw Error('Automatic recovery failed. Restore the .bak files in '+stage);}
  throw error;
 }
 return {restore,clean,stage};
}

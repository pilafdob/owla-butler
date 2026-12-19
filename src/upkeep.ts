import {setTimeout as nodeTimeout} from 'node:timers';
import {parseCanvas} from './canvas';
import {UPKEEP_SCAN_IDS,allowedPath,foldPath,type ButlerSettings,type UpkeepInboxMode,type UpkeepScanId} from './core';
import {isExcalidrawPath} from './excalidraw';
import {frontmatterBlock} from './note-tools';
import type {PathMove} from './organization';
import {record} from './validation';
import {queryGraph,type GraphSource} from './vault-graph';

export {UPKEEP_SCAN_IDS,type UpkeepScanId};

/** Inbox filing is off: on 60 real notes Siri on-device picked the right folder 8 times and word matching 14 (2026-12-19). Turn on again only with a method that scores well. */
export const INBOX_FILING_ENABLED=false as boolean;
export const UPKEEP_CHECK_DELAY_MS=60_000;
export const UPKEEP_RECHECK_MS=6*3_600_000;
export const INBOX_MIN_AGE_MS=10*60_000;
export const MAX_INBOX_NOTES=20;
export const MAX_BROKEN_NOTES=100;
export const MAX_BROKEN_LINKS=5;
export const MAX_ORPHANS=100;
export const MAX_MOVES=20;
export const MAX_SCAN_ITEMS=100;
export const MAX_SCAN_DETAIL=300;
export const STUB_MIN_CHARS=40;
export const STUB_CANDIDATE_MAX_BYTES=200;
export const MAX_STUB_READS=200;
export const MISSING_PROPS_MIN_FOLDER_NOTES=5;
export const LARGE_NOTE_BYTES=200*1024;
export const LARGE_NOTE_WORDS=15_000;
export const LARGE_NOTE_WORD_CANDIDATE_BYTES=45_000;
export const MAX_LARGE_READS=100;
export const MAX_CANVAS_FILES=100;
export const MAX_CANVAS_FILE_BYTES=1024*1024;
export const MAX_CANVAS_TOTAL_BYTES=10*1024*1024;
export const STALE_TASK_DAYS=180;
export const STALE_TASK_MS=STALE_TASK_DAYS*86_400_000;
export const UPKEEP_REPORT_MAX_CHARS=6000;
export const PROMPT_MAX_BYTES=2400;
export const PROMPT_FOLDERS_MAX_BYTES=1100;
export const UPKEEP_MAX_CHARS=200;
export const UPKEEP_INSTRUCTIONS='Pick the one folder from the list where this note belongs. Reply with the exact folder path only, or NONE.';
export const UPKEEP_MOVE_REASON='Vault upkeep: file inbox notes into existing folders';
const MAX_LINK_LENGTH=500;
const INVALID_MOVE_CHARS=/[*?"<>|]/;

export interface InboxNoteEntry{
 path:string;
 mtime:number;
 tags?:readonly string[];
 excalidraw?:boolean;
}
export interface InboxOptions{
 mode:UpkeepInboxMode;
 folder?:string;
 excluded?:string;
 now:number;
 pendingPaths?:ReadonlySet<string>;
 allowed?:(path:string)=>boolean;
}
export interface CandidateFolderOptions{
 mode?:UpkeepInboxMode;
 inboxFolder?:string;
 excluded?:string;
 templatesFolder?:string;
 allowedNote?:(path:string)=>boolean;
 allowedFolder?:(path:string)=>boolean;
 maxBytes?:number;
}
export interface BrokenNote{path:string;links:string[];}
export interface UpkeepFinding{path:string;detail?:string;}
export interface UpkeepScanResult{items:UpkeepFinding[];total:number;}
export type UpkeepScansMap=Partial<Record<UpkeepScanId,UpkeepScanResult>>;
export interface UpkeepScanMeta{
 id:UpkeepScanId;
 label:{singular:string;plural:string};
 title:string;
 description:string;
}
export const UPKEEP_SCANS:readonly UpkeepScanMeta[]=[
 {id:'duplicateTitles',label:{singular:'duplicate title',plural:'duplicate titles'},title:'Duplicate titles',description:'Notes with the same filename in different folders.'},
 {id:'stubNotes',label:{singular:'stub note',plural:'stub notes'},title:'Stub notes',description:'Notes whose body is under 40 characters, excluding frontmatter.'},
 {id:'missingProperties',label:{singular:'note missing properties',plural:'notes missing properties'},title:'Missing properties',description:'Notes lacking a frontmatter property used by at least 70% of notes in the same folder.'},
 {id:'missingEmbeds',label:{singular:'missing embed',plural:'missing embeds'},title:'Missing embeds',description:'Embeds pointing to a note or attachment that does not exist.'},
 {id:'unusedAttachments',label:{singular:'unused attachment',plural:'unused attachments'},title:'Unused attachments',description:'Non-Markdown files that no note, canvas or property refers to.'},
 {id:'largeNotes',label:{singular:'large note',plural:'large notes'},title:'Large notes',description:'Notes larger than 200 KB or over 15,000 words.'},
 {id:'staleTasks',label:{singular:'note with stale tasks',plural:'notes with stale tasks'},title:'Stale tasks',description:'Notes with unchecked tasks not modified in over 180 days.'},
 {id:'tagHygiene',label:{singular:'tag inconsistency',plural:'tag inconsistencies'},title:'Tag hygiene',description:'Tags that differ only by case, simple plural or hyphen and underscore.'},
 {id:'deadAnchors',label:{singular:'dead anchor',plural:'dead anchors'},title:'Dead anchors',description:'Links to a heading or block that no longer exists in the target note.'},
 {id:'folderIssues',label:{singular:'folder issue',plural:'folder issues'},title:'Folder issues',description:'Folders differing only by case, and empty folders with no files.'},
];
export interface UpkeepFileInfo{
 path:string;
 stat:{size:number;mtime:number};
}
export interface UpkeepHeadingInfo{heading:string;level:number;}
export interface UpkeepLinkInfo{link:string;}
export interface UpkeepTaskInfo{task?:string;}
export interface UpkeepNoteMeta{
 frontmatter?:Record<string,unknown>;
 frontmatterEndOffset?:number;
 tags?:readonly string[];
 headings?:readonly UpkeepHeadingInfo[];
 blocks?:readonly string[];
 listItems?:readonly UpkeepTaskInfo[];
 links?:readonly UpkeepLinkInfo[];
 embeds?:readonly UpkeepLinkInfo[];
 frontmatterLinks?:readonly UpkeepLinkInfo[];
}
export interface UpkeepSource{
 resolvedLinks:Record<string,Record<string,number>>;
 unresolvedLinks:Record<string,Record<string,number>>;
 notes:()=>UpkeepFileInfo[];
 files:()=>UpkeepFileInfo[];
 folders:()=>string[];
 meta:(path:string)=>UpkeepNoteMeta|null;
 resolveLink:(linkpath:string,sourcePath:string)=>string|null;
 allowed:(path:string)=>boolean;
 allowedNote:(path:string)=>boolean;
 readFile:(path:string)=>Promise<string>;
 templatesFolder:()=>string;
 excludedFolders:string;
 configDir?:string;
}
export interface UpkeepResults{
 at:number;
 broken:BrokenNote[];
 orphans:string[];
 moves:PathMove[];
 /** Real counts; the lists above are capped for storage. */
 brokenTotal:number;
 orphanTotal:number;
 scans:UpkeepScansMap;
}
export interface UpkeepHost{
 settings:()=>ButlerSettings;
 graphSource:()=>GraphSource;
 upkeepSource?:()=>UpkeepSource;
 yield?:()=>Promise<void>;
 inboxEntries:()=>InboxNoteEntry[];
 inboxFolder?:()=>string;
 notePaths:()=>string[];
 existingPaths:()=>string[];
 readNote:(path:string)=>Promise<string>;
 templatesFolder:()=>string;
 assist:(request:{instructions:string;text:string;maxChars:number;signal:AbortSignal})=>Promise<string|null>;
 canRunModel:()=>boolean;
 withPathCache?:<T>(fn:()=>T)=>T;
 now?:()=>number;
 onComplete:(results:UpkeepResults)=>Promise<void>|void;
 /** Moves the user already declined (declineKey); they are never suggested again. */
 declined?:()=>ReadonlySet<string>;
}

const trimSlashes=(value:string)=>value.trim().replace(/^\/+|\/+$/g,'');
const parentOf=(path:string)=>{const slash=path.lastIndexOf('/');return slash<0?'':path.slice(0,slash);};
const fileNameOf=(path:string)=>{const slash=path.lastIndexOf('/');return slash<0?path:path.slice(slash+1);};
const noteTitleOf=(path:string)=>fileNameOf(path).replace(/\.md$/i,'');
const isUnder=(path:string,rootFold:string)=>!!rootFold&&(path===rootFold||path.startsWith(rootFold+'/'));
const EXTERNAL_SCHEME=/^[a-z][a-z0-9+.-]*:/i;
const WIKILINK_RE=/!?\[\[([^\]\n]+)\]\]/g;
// eslint-disable-next-line no-control-regex -- control characters in paths/details are replaced with spaces in plain-text reports
const REPORT_CONTROL=/[\u0000-\u001f\u007f]+/g;
const capDetail=(value:string)=>value.length<=MAX_SCAN_DETAIL?value:value.slice(0,MAX_SCAN_DETAIL-1)+'…';
const formatBytes=(bytes:number)=>bytes<1024?`${bytes} B`:bytes<1024*1024?`${Math.ceil(bytes/1024)} KB`:`${(bytes/(1024*1024)).toFixed(1)} MB`;
const scanPathKind=(id:UpkeepScanId):'note'|'file'|'folder'=>id==='folderIssues'?'folder':id==='unusedAttachments'?'file':'note';
const isUpkeepScanId=(value:string):value is UpkeepScanId=>(UPKEEP_SCAN_IDS as readonly string[]).includes(value);
const safeDecode=(value:string)=>{if(!value.includes('%'))return value;try{return decodeURIComponent(value);}catch{return value;}};
const splitLink=(raw:string):{linkpath:string;subpath:string;hasHash:boolean}=>{
 const noAlias=raw.split('|')[0];
 const hash=noAlias.indexOf('#');
 if(hash<0)return {linkpath:noAlias.trim(),subpath:'',hasHash:false};
 return {linkpath:noAlias.slice(0,hash).trim(),subpath:noAlias.slice(hash+1),hasHash:true};
};
const isExcalidrawNote=(path:string,meta:UpkeepNoteMeta|null)=>isExcalidrawPath(path)||!!meta?.frontmatter?.['excalidraw-plugin'];
const defaultYield=()=>new Promise<void>(resolve=>{nodeTimeout(resolve,0);});
function capResult(items:UpkeepFinding[],total=items.length):UpkeepScanResult{
 return {
  items:items.slice(0,MAX_SCAN_ITEMS).map(item=>item.detail!==undefined&&item.detail.length>0?{path:item.path,detail:capDetail(item.detail)}:{path:item.path}),
  total:Math.max(total,Math.min(items.length,MAX_SCAN_ITEMS))
 };
}
function formatOtherPaths(paths:readonly string[],self:string,prefix:string):string{
 const shown:string[]=[];
 let total=0;
 for(const other of paths){
  if(other===self)continue;
  total++;
  if(shown.length<5)shown.push(other);
 }
 const extra=total-shown.length;
 return prefix+shown.join(', ')+(extra>0?` +${extra} more`:'');
}
function countWords(text:string):number{
 let count=0,inWord=false;
 for(let i=0;i<text.length;i++){
  const c=text.charCodeAt(i);
  const ws=c===32||c===9||c===10||c===13||c===12||c===11||c===160||(c>=0x2000&&c<=0x200a)||c===0x2028||c===0x2029||c===0x202f||c===0x205f||c===0x3000;
  if(ws)inWord=false;
  else if(!inWord){inWord=true;count++;}
 }
 return count;
}
function stripBody(raw:string):string{
 const text=raw.replace(/^\uFEFF/,'');
 return text.slice(frontmatterBlock(text).length);
}
function resolveWithFallback(source:UpkeepSource,linkpath:string,sourcePath:string):string|null{
 const direct=source.resolveLink(linkpath,sourcePath);
 if(direct)return direct;
 const decoded=safeDecode(linkpath);
 if(decoded!==linkpath)return source.resolveLink(decoded,sourcePath);
 return null;
}

interface ScanContext{
 allNotes:UpkeepFileInfo[];
 allFiles:UpkeepFileInfo[];
 allFolders:string[];
 allowedNotes:UpkeepFileInfo[];
 allowedNoteSet:Set<string>;
 allowedFiles:UpkeepFileInfo[];
 allowedFolders:string[];
 templatesFold:string;
 configDirFold:string;
 metaCache:Map<string,UpkeepNoteMeta|null>;
 getMeta:(path:string)=>UpkeepNoteMeta|null;
 embedOnly:Map<string,Set<string>>;
}

function allowWithConfig(path:string,excluded:string,configDirFold:string,extension:string|null):boolean{
 if(!allowedPath(path,excluded,extension))return false;
 if(configDirFold&&isUnder(foldPath(path),configDirFold))return false;
 return true;
}

function buildEmbedOnlyMap(allowedNotes:readonly UpkeepFileInfo[],getMeta:(path:string)=>UpkeepNoteMeta|null):Map<string,Set<string>>{
 const map=new Map<string,Set<string>>();
 const addForms=(set:Set<string>,linkpath:string)=>{
  set.add(linkpath);
  set.add(foldPath(linkpath));
  const decoded=safeDecode(linkpath);
  if(decoded!==linkpath){set.add(decoded);set.add(foldPath(decoded));}
 };
 for(const note of allowedNotes){
  const meta=getMeta(note.path);
  if(!meta?.embeds?.length)continue;
  const embedTargets=new Set<string>();
  for(const embed of meta.embeds){
   const {linkpath}=splitLink(embed.link);
   if(!linkpath||EXTERNAL_SCHEME.test(linkpath))continue;
   addForms(embedTargets,linkpath);
  }
  if(!embedTargets.size)continue;
  const linkTargets=new Set<string>();
  for(const ref of meta.links??[]){
   const {linkpath}=splitLink(ref.link);
   if(!linkpath||EXTERNAL_SCHEME.test(linkpath))continue;
   addForms(linkTargets,linkpath);
  }
  for(const ref of meta.frontmatterLinks??[]){
   const {linkpath}=splitLink(ref.link);
   if(!linkpath||EXTERNAL_SCHEME.test(linkpath))continue;
   addForms(linkTargets,linkpath);
  }
  const only=new Set<string>();
  for(const target of embedTargets)if(!linkTargets.has(target))only.add(target);
  if(only.size)map.set(note.path,only);
 }
 return map;
}

function isEmbedOnlyUnresolved(embedOnly:ReadonlyMap<string,ReadonlySet<string>>,from:string,link:string):boolean{
 const set=embedOnly.get(from);
 if(!set)return false;
 const {linkpath}=splitLink(link);
 if(!linkpath)return false;
 if(set.has(linkpath)||set.has(foldPath(linkpath)))return true;
 const decoded=safeDecode(linkpath);
 return decoded!==linkpath&&(set.has(decoded)||set.has(foldPath(decoded)));
}

function buildScanContext(source:UpkeepSource):ScanContext{
 const excluded=source.excludedFolders??'';
 const configDirFold=source.configDir?foldPath(trimSlashes(source.configDir)):'';
 const templatesFold=foldPath(trimSlashes(source.templatesFolder()));
 const allNotes=source.notes();
 const allFiles=source.files();
 const allFolders=source.folders();
 const allowedNotes=allNotes.filter(file=>allowWithConfig(file.path,excluded,configDirFold,'md')&&source.allowedNote(file.path));
 const allowedNoteSet=new Set(allowedNotes.map(file=>file.path));
 const allowedFiles=allFiles.filter(file=>allowWithConfig(file.path,excluded,configDirFold,null)&&source.allowed(file.path));
 const seenFolders=new Set<string>();
 const allowedFolders:string[]=[];
 for(const raw of allFolders){
  const folder=trimSlashes(raw);
  if(!folder||seenFolders.has(folder))continue;
  if(!allowWithConfig(folder,excluded,configDirFold,null)||!source.allowed(folder))continue;
  seenFolders.add(folder);
  allowedFolders.push(folder);
 }
 const metaCache=new Map<string,UpkeepNoteMeta|null>();
 const getMeta=(path:string)=>{
  if(metaCache.has(path))return metaCache.get(path)??null;
  const meta=source.meta(path);
  metaCache.set(path,meta);
  return meta;
 };
 const embedOnly=buildEmbedOnlyMap(allowedNotes,getMeta);
 return {allNotes,allFiles,allFolders,allowedNotes,allowedNoteSet,allowedFiles,allowedFolders,templatesFold,configDirFold,metaCache,getMeta,embedOnly};
}

function scanDuplicateTitles(ctx:ScanContext):UpkeepScanResult{
 const groups=new Map<string,string[]>();
 for(const file of ctx.allowedNotes){
  const title=foldPath(noteTitleOf(file.path));
  const list=groups.get(title);
  if(list)list.push(file.path);
  else groups.set(title,[file.path]);
 }
 const items:UpkeepFinding[]=[];
 for(const [,paths] of [...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
  if(paths.length<2)continue;
  const folders=new Set(paths.map(path=>foldPath(parentOf(path))));
  if(folders.size<2)continue;
  const sorted=[...paths].sort((a,b)=>a.localeCompare(b));
  for(const path of sorted)items.push({path,detail:formatOtherPaths(sorted,path,'Also in: ')});
 }
 return capResult(items);
}

async function scanStubNotes(ctx:ScanContext,source:UpkeepSource,signal:AbortSignal):Promise<UpkeepScanResult>{
 const findings:UpkeepFinding[]=[];
 const candidates:{path:string;approx:number}[]=[];
 for(const file of ctx.allowedNotes){
  if(isUnder(foldPath(file.path),ctx.templatesFold))continue;
  const meta=ctx.getMeta(file.path);
  if(isExcalidrawNote(file.path,meta))continue;
  const size=file.stat.size;
  if(!Number.isFinite(size)||size<0)continue;
  if(size===0){findings.push({path:file.path,detail:'Empty note'});continue;}
  if(size<STUB_MIN_CHARS){findings.push({path:file.path,detail:'Under 40 characters'});continue;}
  if(meta===null){
   if(size<=STUB_CANDIDATE_MAX_BYTES)candidates.push({path:file.path,approx:size});
   continue;
  }
  const fmEnd=typeof meta.frontmatterEndOffset==='number'&&Number.isFinite(meta.frontmatterEndOffset)&&meta.frontmatterEndOffset>0?meta.frontmatterEndOffset:0;
  const approx=Math.max(0,size-fmEnd);
  if(approx===0)findings.push({path:file.path,detail:'Empty note'});
  else if(approx<STUB_MIN_CHARS)findings.push({path:file.path,detail:'Under 40 characters'});
  else if(approx<=STUB_CANDIDATE_MAX_BYTES)candidates.push({path:file.path,approx});
 }
 candidates.sort((a,b)=>a.approx-b.approx||a.path.localeCompare(b.path));
 for(const candidate of candidates.slice(0,MAX_STUB_READS)){
  if(signal.aborted)break;
  let raw:string;
  try{raw=await source.readFile(candidate.path);}catch{continue;}
  if(signal.aborted)break;
  const body=stripBody(raw).trim();
  if(body.length<STUB_MIN_CHARS){
   findings.push({path:candidate.path,detail:body.length===0?'Empty note':`${body.length} character${body.length===1?'':'s'}`});
  }
 }
 findings.sort((a,b)=>a.path.localeCompare(b.path));
 return capResult(findings);
}

function scanMissingProperties(ctx:ScanContext):UpkeepScanResult{
 const byFolder=new Map<string,{notes:{path:string;props:Set<string>}[];counts:Map<string,{display:Map<string,number>;count:number}>}>();
 for(const file of ctx.allowedNotes){
  const folder=parentOf(file.path);
  if(!folder)continue;
  if(isUnder(foldPath(file.path),ctx.templatesFold))continue;
  const meta=ctx.getMeta(file.path);
  if(isExcalidrawNote(file.path,meta))continue;
  const folderFold=foldPath(folder);
  let bucket=byFolder.get(folderFold);
  if(!bucket){bucket={notes:[],counts:new Map()};byFolder.set(folderFold,bucket);}
  const props=new Set<string>();
  const fm=meta?.frontmatter;
  if(fm&&typeof fm==='object'){
   for(const key of Object.keys(fm)){
    if(key.toLowerCase()==='position')continue;
    const folded=foldPath(key);
    if(props.has(folded))continue;
    props.add(folded);
    let stat=bucket.counts.get(folded);
    if(!stat){stat={display:new Map(),count:0};bucket.counts.set(folded,stat);}
    stat.count++;
    stat.display.set(key,(stat.display.get(key)??0)+1);
   }
  }
  bucket.notes.push({path:file.path,props});
 }
 const findings:UpkeepFinding[]=[];
 for(const bucket of byFolder.values()){
  const noteCount=bucket.notes.length;
  if(noteCount<MISSING_PROPS_MIN_FOLDER_NOTES)continue;
  const required:{folded:string;name:string}[]=[];
  for(const [folded,stat] of bucket.counts){
   if(stat.count*10>=noteCount*7){
    let best=folded,bestCount=-1;
    for(const [name,count] of stat.display){
     if(count>bestCount||(count===bestCount&&name.localeCompare(best)<0)){best=name;bestCount=count;}
    }
    required.push({folded,name:best});
   }
  }
  if(!required.length)continue;
  required.sort((a,b)=>a.name.localeCompare(b.name));
  for(const note of bucket.notes){
   const missing=required.filter(prop=>!note.props.has(prop.folded)).map(prop=>prop.name);
   if(missing.length)findings.push({path:note.path,detail:missing.join(', ')});
  }
 }
 findings.sort((a,b)=>a.path.localeCompare(b.path));
 return capResult(findings);
}

function scanMissingEmbeds(ctx:ScanContext,source:UpkeepSource):UpkeepScanResult{
 const findings:UpkeepFinding[]=[];
 for(const file of ctx.allowedNotes){
  const meta=ctx.getMeta(file.path);
  if(!meta?.embeds?.length)continue;
  const seen=new Set<string>();
  for(const embed of meta.embeds){
   const {linkpath}=splitLink(embed.link);
   if(!linkpath||EXTERNAL_SCHEME.test(linkpath))continue;
   if(resolveWithFallback(source,linkpath,file.path))continue;
   const detail=embed.link.split('|')[0].trim()||linkpath;
   if(seen.has(detail))continue;
   seen.add(detail);
   findings.push({path:file.path,detail});
  }
 }
 findings.sort((a,b)=>a.path.localeCompare(b.path)||(a.detail??'').localeCompare(b.detail??''));
 return capResult(findings);
}

function markFrontmatterRefs(
 value:unknown,
 source:UpkeepSource,
 sourcePath:string,
 used:Set<string>,
 candidatePaths:ReadonlySet<string>,
 candidateNames:ReadonlyMap<string,readonly string[]>,
 depth=0
):void{
 if(depth>6||value===null||value===undefined)return;
 if(typeof value==='string'){
  for(const match of value.matchAll(WIKILINK_RE)){
   const {linkpath}=splitLink(match[1]);
   if(!linkpath||EXTERNAL_SCHEME.test(linkpath))continue;
   const resolved=resolveWithFallback(source,linkpath,sourcePath);
   if(resolved){used.add(resolved);used.add(foldPath(resolved));continue;}
   const folded=foldPath(trimSlashes(linkpath));
   if(candidatePaths.has(folded)){used.add(folded);continue;}
   const matches=candidateNames.get(foldPath(fileNameOf(linkpath)));
   if(matches)for(const path of matches){used.add(path);used.add(foldPath(path));}
  }
  const trimmed=value.trim().replace(/^\.\//,'').replace(/^\/+/,'');
  if(!trimmed)return;
  const folded=foldPath(trimmed);
  if(candidatePaths.has(folded)){used.add(folded);return;}
  if(trimmed.includes('.')){
   const matches=candidateNames.get(foldPath(fileNameOf(trimmed)));
   if(matches)for(const path of matches){used.add(path);used.add(foldPath(path));}
  }
  return;
 }
 if(Array.isArray(value)){
  for(const item of value)markFrontmatterRefs(item,source,sourcePath,used,candidatePaths,candidateNames,depth+1);
  return;
 }
 if(typeof value==='object'){
  for(const [key,item] of Object.entries(value as Record<string,unknown>)){
   if(key==='position')continue;
   markFrontmatterRefs(item,source,sourcePath,used,candidatePaths,candidateNames,depth+1);
  }
 }
}

const EXCLUDED_ATTACHMENT_EXT=/\.(md|canvas|base|excalidraw)$/i;
async function scanUnusedAttachments(ctx:ScanContext,source:UpkeepSource,signal:AbortSignal):Promise<UpkeepScanResult>{
 const candidates=ctx.allowedFiles.filter(file=>!EXCLUDED_ATTACHMENT_EXT.test(file.path));
 if(!candidates.length)return {items:[],total:0};
 const canvases=ctx.allowedFiles.filter(file=>file.path.toLowerCase().endsWith('.canvas'));
 // Be conservative: if canvas bounds are exceeded or a canvas cannot be read/parsed, report nothing.
 if(canvases.length>MAX_CANVAS_FILES)return {items:[],total:0};
 // A canvas OWLA may not read (an excluded folder) can still show a file, and a wrong "unused" can end in a deletion.
 if(ctx.allFiles.some(file=>file.path.toLowerCase().endsWith('.canvas')&&!/(?:^|\/)\./.test(file.path)&&!canvases.includes(file)))return {items:[],total:0};
 let canvasBytes=0;
 for(const canvas of canvases){
  const size=Number.isFinite(canvas.stat.size)&&canvas.stat.size>=0?canvas.stat.size:MAX_CANVAS_FILE_BYTES+1;
  if(size>MAX_CANVAS_FILE_BYTES)return {items:[],total:0};
  canvasBytes+=size;
  if(canvasBytes>MAX_CANVAS_TOTAL_BYTES)return {items:[],total:0};
 }
 const used=new Set<string>();
 for(const targets of Object.values(source.resolvedLinks)){
  if(!targets||typeof targets!=='object')continue;
  for(const target of Object.keys(targets)){used.add(target);used.add(foldPath(target));}
 }
 const candidatePaths=new Set<string>();
 const candidateNames=new Map<string,string[]>();
 for(const file of candidates){
  candidatePaths.add(foldPath(file.path));
  const name=foldPath(fileNameOf(file.path));
  const list=candidateNames.get(name);
  if(list)list.push(file.path);
  else candidateNames.set(name,[file.path]);
 }
 for(const note of ctx.allNotes){
  const meta=ctx.getMeta(note.path);
  if(!meta)continue;
  for(const ref of [...(meta.frontmatterLinks??[]),...(meta.embeds??[]),...(meta.links??[])]){
   const {linkpath}=splitLink(ref.link);
   if(!linkpath||EXTERNAL_SCHEME.test(linkpath))continue;
   const resolved=resolveWithFallback(source,linkpath,note.path);
   if(resolved){used.add(resolved);used.add(foldPath(resolved));}
  }
  if(meta.frontmatter)markFrontmatterRefs(meta.frontmatter,source,note.path,used,candidatePaths,candidateNames);
 }
 for(const canvas of canvases){
  if(signal.aborted)return {items:[],total:0};
  let raw:string;
  try{raw=await source.readFile(canvas.path);}catch{return {items:[],total:0};}
  let data;
  try{data=parseCanvas(raw);}catch{return {items:[],total:0};}
  for(const node of data.nodes){
   if(!node||typeof node!=='object')continue;
   if(node.type==='file'&&typeof node.file==='string'&&node.file.trim()){
    const target=trimSlashes(node.file);
    used.add(target);used.add(foldPath(target));
    const resolved=resolveWithFallback(source,target,canvas.path);
    if(resolved){used.add(resolved);used.add(foldPath(resolved));}
   }else if(node.type==='text'&&typeof node.text==='string'){
    for(const match of node.text.matchAll(WIKILINK_RE)){
     const {linkpath}=splitLink(match[1]);
     if(!linkpath||EXTERNAL_SCHEME.test(linkpath))continue;
     const resolved=resolveWithFallback(source,linkpath,canvas.path);
     if(resolved){used.add(resolved);used.add(foldPath(resolved));}
    }
   }
  }
 }
 const findings=candidates
  .filter(file=>!used.has(file.path)&&!used.has(foldPath(file.path)))
  .sort((a,b)=>a.path.localeCompare(b.path))
  .map(file=>({path:file.path,detail:formatBytes(Math.max(0,file.stat.size))}));
 return capResult(findings);
}

async function scanLargeNotes(ctx:ScanContext,source:UpkeepSource,signal:AbortSignal):Promise<UpkeepScanResult>{
 const entries:{path:string;detail:string;size:number}[]=[];
 const candidates:UpkeepFileInfo[]=[];
 for(const file of ctx.allowedNotes){
  if(isExcalidrawNote(file.path,ctx.getMeta(file.path)))continue;
  const size=file.stat.size;
  if(!Number.isFinite(size)||size<0)continue;
  if(size>LARGE_NOTE_BYTES)entries.push({path:file.path,detail:formatBytes(size),size});
  else if(size>=LARGE_NOTE_WORD_CANDIDATE_BYTES)candidates.push(file);
 }
 candidates.sort((a,b)=>b.stat.size-a.stat.size||a.path.localeCompare(b.path));
 for(const candidate of candidates.slice(0,MAX_LARGE_READS)){
  if(signal.aborted)break;
  let raw:string;
  try{raw=await source.readFile(candidate.path);}catch{continue;}
  if(signal.aborted)break;
  const words=countWords(stripBody(raw));
  if(words>LARGE_NOTE_WORDS)entries.push({path:candidate.path,detail:`${words.toLocaleString('en-US')} words`,size:candidate.stat.size});
 }
 entries.sort((a,b)=>b.size-a.size||a.path.localeCompare(b.path));
 return capResult(entries.map(({path,detail})=>({path,detail})));
}

function scanStaleTasks(ctx:ScanContext,now:number):UpkeepScanResult{
 const entries:{path:string;detail:string;open:number}[]=[];
 for(const file of ctx.allowedNotes){
  const mtime=file.stat.mtime;
  if(!Number.isFinite(mtime)||mtime<=0||now-mtime<=STALE_TASK_MS)continue;
  const listItems=ctx.getMeta(file.path)?.listItems;
  if(!listItems?.length)continue;
  let open=0;
  for(const item of listItems)if(item.task===' ')open++;
  if(open>0)entries.push({path:file.path,detail:`${open} open task${open===1?'':'s'}`,open});
 }
 entries.sort((a,b)=>b.open-a.open||a.path.localeCompare(b.path));
 return capResult(entries.map(({path,detail})=>({path,detail})));
}

function canonicalTagKey(tag:string):string{
 const cleaned=foldPath(tag.replace(/^#+/,'').trim());
 if(!cleaned)return '';
 return cleaned.split('/').map(segment=>{
  let seg=segment.replace(/[-_]/g,'-');
  // Simple English plural only (trailing s/es); German -en/-er are intentionally untouched.
  if(seg.length>4&&/(?:s|x|z|ch|sh)es$/.test(seg))seg=seg.slice(0,-2);
  else if(seg.length>3&&seg.endsWith('s')&&!seg.endsWith('ss')&&!seg.endsWith('us')&&!seg.endsWith('is'))seg=seg.slice(0,-1);
  return seg;
 }).join('/');
}

function scanTagHygiene(ctx:ScanContext):UpkeepScanResult{
 const variants=new Map<string,{display:string;key:string;notes:Set<string>}>();
 for(const file of ctx.allowedNotes){
  const tags=ctx.getMeta(file.path)?.tags;
  if(!tags?.length)continue;
  for(const raw of tags){
   if(typeof raw!=='string')continue;
   const trimmed=raw.trim().normalize('NFC');
   const body=trimmed.replace(/^#+/,'');
   if(!body)continue;
   const display='#'+body;
   const key=canonicalTagKey(display);
   if(!key)continue;
   let entry=variants.get(display);
   if(!entry){entry={display,key,notes:new Set()};variants.set(display,entry);}
   entry.notes.add(file.path);
  }
 }
 const groups=new Map<string,{display:string;notes:Set<string>}[]>();
 for(const entry of variants.values()){
  const list=groups.get(entry.key);
  if(list)list.push({display:entry.display,notes:entry.notes});
  else groups.set(entry.key,[{display:entry.display,notes:entry.notes}]);
 }
 const entries:{path:string;detail:string;winnerCount:number}[]=[];
 for(const group of groups.values()){
  if(group.length<2)continue;
  group.sort((a,b)=>b.notes.size-a.notes.size||a.display.localeCompare(b.display));
  const winner=group[0];
  const winnerCount=winner.notes.size;
  const suffix=` → ${winner.display} (${winnerCount} note${winnerCount===1?'':'s'})`;
  for(const variant of group.slice(1)){
   const detail=variant.display+suffix;
   for(const path of variant.notes)entries.push({path,detail,winnerCount});
  }
 }
 entries.sort((a,b)=>b.winnerCount-a.winnerCount||a.detail.localeCompare(b.detail)||a.path.localeCompare(b.path));
 return capResult(entries.map(({path,detail})=>({path,detail})));
}

function normalizeObsidianHeading(raw:string):string{
 return raw
  .normalize('NFC')
  .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g,'$2')
  .replace(/\[\[([^\]]+)\]\]/g,'$1')
  .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
  .replace(/%%[\s\S]*?%%/g,' ')
  .replace(/%%/g,' ')
  .replace(/[:#|^\\[\]\r\n]+/g,' ')
  .replace(/[*`~]+|==/g,' ')
  .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu,' ')
  .replace(/\s+/g,' ')
  .trim()
  .toLowerCase();
}

interface IndexedAnchors{
 headings:{norm:string;end:number}[];
 headingSet:Set<string>;
 blocks:Set<string>;
}
function indexAnchors(meta:UpkeepNoteMeta):IndexedAnchors{
 const rawHeadings=meta.headings??[];
 const headings=rawHeadings.map(h=>({norm:normalizeObsidianHeading(h.heading),level:h.level,end:rawHeadings.length}));
 const stack:number[]=[];
 for(let i=0;i<headings.length;i++){
  while(stack.length&&headings[stack[stack.length-1]].level>=headings[i].level)headings[stack.pop()!].end=i;
  stack.push(i);
 }
 const headingSet=new Set(headings.map(h=>h.norm));
 const blocks=new Set((meta.blocks??[]).map(id=>id.trim().toLowerCase()));
 return {headings:headings.map(({norm,end})=>({norm,end})),headingSet,blocks};
}
function hasHeadingPath(anchors:IndexedAnchors,subpath:string):boolean{
 const parts=subpath.split('#').map(normalizeObsidianHeading).filter(Boolean);
 if(!parts.length)return true;
 if(parts.length===1)return anchors.headingSet.has(parts[0]);
 const {headings}=anchors;
 const failed=new Set<number>();
 const stride=headings.length+1;
 const matchFrom=(partIdx:number,start:number,end:number):boolean=>{
  if(partIdx>=parts.length)return true;
  const key=partIdx*stride+start;
  if(failed.has(key))return false;
  for(let i=start;i<end;i++){
   if(headings[i].norm===parts[partIdx]){
    if(matchFrom(partIdx+1,i+1,Math.min(end,headings[i].end)))return true;
   }
  }
  failed.add(key);
  return false;
 };
 return matchFrom(0,0,headings.length);
}
function hasAnchor(anchors:IndexedAnchors,subpath:string):boolean{
 if(subpath.startsWith('^')){
  const id=subpath.slice(1).trim().toLowerCase();
  return !id||anchors.blocks.has(id);
 }
 if(hasHeadingPath(anchors,subpath))return true;
 const decoded=safeDecode(subpath);
 return decoded!==subpath&&hasHeadingPath(anchors,decoded);
}

function scanDeadAnchors(ctx:ScanContext,source:UpkeepSource):UpkeepScanResult{
 const anchorCache=new Map<string,IndexedAnchors>();
 const getAnchors=(path:string,meta:UpkeepNoteMeta)=>{
  let indexed=anchorCache.get(path);
  if(!indexed){indexed=indexAnchors(meta);anchorCache.set(path,indexed);}
  return indexed;
 };
 const findings:UpkeepFinding[]=[];
 for(const file of ctx.allowedNotes){
  const meta=ctx.getMeta(file.path);
  if(!meta)continue;
  const refs=[...(meta.links??[]),...(meta.embeds??[]),...(meta.frontmatterLinks??[])];
  if(!refs.length)continue;
  const seen=new Set<string>();
  for(const ref of refs){
   const raw=ref.link.split('|')[0].trim();
   if(!raw||EXTERNAL_SCHEME.test(raw))continue;
   const {linkpath,subpath,hasHash}=splitLink(raw);
   if(!hasHash||!subpath.trim())continue;
   const target=linkpath?resolveWithFallback(source,linkpath,file.path):file.path;
   if(!target||!/\.md$/i.test(target)||!ctx.allowedNoteSet.has(target))continue;
   const targetMeta=ctx.getMeta(target);
   if(!targetMeta)continue;
   if(hasAnchor(getAnchors(target,targetMeta),subpath))continue;
   const detail=`[[${raw}]]`;
   if(seen.has(detail))continue;
   seen.add(detail);
   findings.push({path:file.path,detail});
  }
 }
 findings.sort((a,b)=>a.path.localeCompare(b.path)||(a.detail??'').localeCompare(b.detail??''));
 return capResult(findings);
}

function scanFolderIssues(ctx:ScanContext):UpkeepScanResult{
 const nonEmpty=new Set<string>();
 const markParents=(filePath:string)=>{
  let dir=parentOf(filePath);
  while(dir&&!nonEmpty.has(dir)){nonEmpty.add(dir);dir=parentOf(dir);}
 };
 for(const note of ctx.allNotes)markParents(note.path);
 for(const file of ctx.allFiles)markParents(file.path);
 const folderSet=new Set(ctx.allowedFolders);
 const caseGroups=new Map<string,string[]>();
 const findings:UpkeepFinding[]=[];
 for(const folder of ctx.allowedFolders){
  const folded=foldPath(folder);
  const group=caseGroups.get(folded);
  if(group)group.push(folder);
  else caseGroups.set(folded,[folder]);
  if(!nonEmpty.has(folder)){
   const parent=parentOf(folder);
   const parentIsEmptyAllowed=!!parent&&folderSet.has(parent)&&!nonEmpty.has(parent);
   if(!parentIsEmptyAllowed)findings.push({path:folder,detail:'Empty folder'});
  }
 }
 for(const group of caseGroups.values()){
  if(group.length<2)continue;
  const sorted=[...group].sort((a,b)=>a.localeCompare(b));
  for(const folder of sorted)findings.push({path:folder,detail:formatOtherPaths(sorted,folder,'Differs only by case from ')});
 }
 findings.sort((a,b)=>a.path.localeCompare(b.path)||(a.detail??'').localeCompare(b.detail??''));
 return capResult(findings);
}

async function runSingleScan(id:UpkeepScanId,ctx:ScanContext,source:UpkeepSource,now:number,signal:AbortSignal):Promise<UpkeepScanResult>{
 switch(id){
  case 'duplicateTitles':return scanDuplicateTitles(ctx);
  case 'stubNotes':return scanStubNotes(ctx,source,signal);
  case 'missingProperties':return scanMissingProperties(ctx);
  case 'missingEmbeds':return scanMissingEmbeds(ctx,source);
  case 'unusedAttachments':return scanUnusedAttachments(ctx,source,signal);
  case 'largeNotes':return scanLargeNotes(ctx,source,signal);
  case 'staleTasks':return scanStaleTasks(ctx,now);
  case 'tagHygiene':return scanTagHygiene(ctx);
  case 'deadAnchors':return scanDeadAnchors(ctx,source);
  case 'folderIssues':return scanFolderIssues(ctx);
 }
}

/** Plain-text upkeep summary for a model: keeps every nonzero category count, dropping trailing items to fit maxChars. */
export function upkeepReport(results:UpkeepResults,maxChars=UPKEEP_REPORT_MAX_CHARS):string{
 const limit=Math.max(0,Math.floor(maxChars));
 const clean=(value:string)=>value.replace(REPORT_CONTROL,' ').trim();
 const date=Number.isFinite(results.at)&&results.at>0?new Date(results.at).toISOString().slice(0,10):'unknown date';
 const header=`Vault upkeep report (${date})`;
 const categories:{title:string;total:number;items:UpkeepFinding[]}[]=[];
 if(results.brokenTotal>0){
  categories.push({title:'Broken links',total:results.brokenTotal,items:results.broken.map(b=>({path:b.path,detail:b.links.join(', ')}))});
 }
 if(results.orphanTotal>0){
  categories.push({title:'Orphan notes',total:results.orphanTotal,items:results.orphans.map(path=>({path}))});
 }
 for(const scan of UPKEEP_SCANS){
  const entry=results.scans?.[scan.id];
  if(entry&&entry.total>0)categories.push({title:scan.title,total:entry.total,items:entry.items});
 }
 if(!categories.length){
  const text=`${header}\nNo issues found.`;
  return text.length<=limit?text:text.slice(0,limit);
 }
 const counts=categories.map(cat=>Math.min(10,cat.items.length));
 const render=(includeMore:boolean)=>{
  const lines=[header];
  for(let i=0;i<categories.length;i++){
   const cat=categories[i],shown=counts[i];
   lines.push(`${cat.title}: ${cat.total}`);
   for(let j=0;j<shown;j++){
    const item=cat.items[j];
    const path=clean(item.path);
    const detail=item.detail!==undefined?clean(item.detail):'';
    lines.push(detail?`- ${path} — ${detail}`:`- ${path}`);
   }
   const more=cat.total-shown;
   if(includeMore&&more>0)lines.push(`+${more} more`);
  }
  return lines.join('\n');
 };
 let text=render(true);
 while(text.length>limit){
  let dropped=false;
  for(let i=counts.length-1;i>=0;i--){
   if(counts[i]>0){counts[i]--;dropped=true;break;}
  }
  if(!dropped)break;
  text=render(true);
 }
 if(text.length>limit)text=render(false);
 return text.length<=limit?text:text.slice(0,limit);
}

/** Slices text to at most maxBytes UTF-8 bytes without splitting a code point. */
function utf8Slice(text:string,maxBytes:number):string{
 if(maxBytes<=0)return '';
 let bytes=0,end=0;
 for(const char of text){
  const size=Buffer.byteLength(char,'utf8');
  if(bytes+size>maxBytes)break;
  bytes+=size;
  end+=char.length;
 }
 return text.slice(0,end);
}

/** True when upkeep has never run or last completed on an earlier local calendar day. */
export function upkeepDue(last:number,now:number):boolean{
 if(!Number.isFinite(now))return false;
 if(!Number.isFinite(last)||last<=0)return true;
 const previous=new Date(last),current=new Date(now);
 return previous.getFullYear()<current.getFullYear()
  ||(previous.getFullYear()===current.getFullYear()&&previous.getMonth()<current.getMonth())
  ||(previous.getFullYear()===current.getFullYear()&&previous.getMonth()===current.getMonth()&&previous.getDate()<current.getDate());
}

/** Reads the Templates core plugin folder defensively; returns '' when disabled or unavailable. */
export function templatesFolder(app:unknown):string{
 try{
  const plugins=(app as {internalPlugins?:{plugins?:Record<string,{enabled?:boolean;instance?:{options?:{folder?:unknown}}}|undefined>}}|null|undefined)?.internalPlugins?.plugins;
  const templates=plugins?.templates;
  if(templates?.enabled!==true)return '';
  const folder=templates.instance?.options?.folder;
  return typeof folder==='string'?trimSlashes(folder):'';
 }catch{return '';}
}

/** Allowed markdown notes eligible for inbox filing this run, newest first, capped at 20. */
export function inboxNotes(entries:readonly InboxNoteEntry[],options:InboxOptions):InboxNoteEntry[]{
 const excluded=options.excluded??'';
 const folder=trimSlashes(options.folder??'');
 const folderFold=options.mode==='folder'?foldPath(folder):'';
 if(options.mode==='folder'&&(!folder||!allowedPath(folder,excluded,null)))return [];
 const pending=new Set([...(options.pendingPaths??[])].map(foldPath));
 return entries.filter(entry=>{
  if(!allowedPath(entry.path,excluded,'md'))return false;
  if(options.allowed&&!options.allowed(entry.path))return false;
  if(entry.excalidraw||isExcalidrawPath(entry.path))return false;
  if(!Number.isFinite(entry.mtime)||options.now-entry.mtime<INBOX_MIN_AGE_MS)return false;
  if(pending.has(foldPath(entry.path)))return false;
  const parent=parentOf(entry.path);
  if(options.mode==='root')return !parent;
  if(options.mode==='untagged')return !parent&&!(entry.tags??[]).some(tag=>typeof tag==='string'&&tag.trim().length>0);
  return !!parent&&foldPath(parent)===folderFold;
 }).sort((a,b)=>b.mtime-a.mtime||a.path.localeCompare(b.path)).slice(0,MAX_INBOX_NOTES);
}

/** Keeps as many leading folders as fit within maxBytes UTF-8 bytes when newline-joined. */
export function fitFolders(folders:readonly string[],maxBytes=PROMPT_FOLDERS_MAX_BYTES):string[]{
 const kept:string[]=[];
 let bytes=0;
 for(const folder of folders){
  const size=Buffer.byteLength(folder,'utf8')+(kept.length?1:0);
  if(bytes+size>maxBytes)break;
  kept.push(folder);
  bytes+=size;
 }
 return kept;
}

/** Existing folders containing allowed markdown notes, sorted by count desc then path. */
export function candidateFolders(notePaths:readonly string[],options:CandidateFolderOptions={}):string[]{
 const excluded=options.excluded??'';
 const inboxFold=options.mode==='folder'?foldPath(trimSlashes(options.inboxFolder??'')):'';
 const templatesFold=foldPath(trimSlashes(options.templatesFolder??''));
 const seenNotes=new Set<string>();
 const counts=new Map<string,{path:string;count:number}>();
 for(const note of [...notePaths].sort((a,b)=>a.localeCompare(b))){
  const noteFold=foldPath(note);
  if(seenNotes.has(noteFold))continue;
  if(!allowedPath(note,excluded,'md'))continue;
  if(options.allowedNote&&!options.allowedNote(note))continue;
  seenNotes.add(noteFold);
  const folder=parentOf(note);
  if(!folder)continue;
  const folderFold=foldPath(folder);
  if(inboxFold&&folderFold===inboxFold)continue;
  if(isUnder(folderFold,templatesFold))continue;
  if(!allowedPath(folder,excluded,null))continue;
  if(options.allowedFolder&&!options.allowedFolder(folder))continue;
  const existing=counts.get(folderFold);
  if(existing)existing.count++;
  else counts.set(folderFold,{path:folder,count:1});
 }
 const sorted=[...counts.values()].sort((a,b)=>b.count-a.count||a.path.localeCompare(b.path)).map(item=>item.path);
 return options.maxBytes!==undefined?fitFolders(sorted,options.maxBytes):sorted;
}

/** Builds an on-device-safe filing prompt (<= 2,400 UTF-8 bytes) and returns the included folders. */
export function inboxFilingPrompt(title:string,content:string,candidates:readonly string[]):{instructions:string;text:string;folders:string[]}|null{
 const folders=fitFolders(candidates,PROMPT_FOLDERS_MAX_BYTES);
 if(!folders.length)return null;
 const body=content.slice(frontmatterBlock(content).length).trim();
 const head='Folders:\n'+folders.join('\n')+'\n\nNote title: ';
 const titleBudget=Math.min(200,Math.max(0,PROMPT_MAX_BYTES-Buffer.byteLength(head,'utf8')));
 const safeTitle=utf8Slice(title.replace(/\r?\n/g,' ').trim(),titleBudget);
 const prefix=head+safeTitle;
 const bodyPrefix='\n\n';
 const bodyBudget=PROMPT_MAX_BYTES-Buffer.byteLength(prefix,'utf8')-Buffer.byteLength(bodyPrefix,'utf8');
 const excerpt=body&&bodyBudget>0?utf8Slice(body,bodyBudget):'';
 return {instructions:UPKEEP_INSTRUCTIONS,text:excerpt?prefix+bodyPrefix+excerpt:prefix,folders};
}

function stripQuotes(value:string):string{
 let out=value.trim();
 while(out.length>=2){
  const first=out[0],last=out[out.length-1];
  if((first==='"'&&last==='"')||(first==="'"&&last==="'")||(first==='`'&&last==='`')||(first==='“'&&last==='”')||(first==='‘'&&last==='’')){
   out=out.slice(1,-1).trim();
  }else break;
 }
 return out;
}

/** Accepts only an exact case-insensitive match to a candidate folder; returns the real path or null. */
export function parseFolderAnswer(answer:string|null|undefined,candidates:readonly string[]):string|null{
 if(!answer)return null;
 let cleaned=stripQuotes(answer);
 cleaned=cleaned.replace(/^folder\s*:\s*/i,'');
 cleaned=stripQuotes(cleaned).replace(/\/+$/,'').trim();
 if(!cleaned||cleaned.toUpperCase()==='NONE')return null;
 const target=foldPath(cleaned);
 return candidates.find(candidate=>foldPath(candidate)===target)??null;
}

const safeMovePath=(path:string,excluded:string)=>allowedPath(path,excluded,'md')&&!INVALID_MOVE_CHARS.test(path);

/** Plans one move into folder, skipping same-folder moves and case-insensitive collisions. */
export function planInboxMove(from:string,folder:string,occupied:ReadonlySet<string>,excluded=''):PathMove|null{
 const targetFolder=trimSlashes(folder);
 const name=fileNameOf(from);
 if(!targetFolder||!name)return null;
 if(foldPath(parentOf(from))===foldPath(targetFolder))return null;
 const to=targetFolder+'/'+name;
 if(!safeMovePath(from,excluded)||!safeMovePath(to,excluded))return null;
 if(occupied.has(foldPath(to)))return null;
 return {from,to};
}

/** Plans a batch of moves; when two notes map to the same destination, the first wins. */
export function buildInboxMoves(suggestions:readonly {from:string;folder:string}[],existingPaths:readonly string[],excluded=''):PathMove[]{
 const occupied=new Set(existingPaths.map(foldPath));
 const moves:PathMove[]=[];
 for(const {from,folder} of suggestions){
  const move=planInboxMove(from,folder,occupied,excluded);
  if(!move)continue;
  occupied.add(foldPath(move.to));
  moves.push(move);
  if(moves.length>=MAX_MOVES)break;
 }
 return moves;
}

/** Reuses vault-graph unresolved report, grouping up to 100 notes with 5 missing links each. */
export function collectBrokenLinks(source:GraphSource,skipUnresolved?:(from:string,link:string)=>boolean):BrokenNote[]{
 if(skipUnresolved){
  const byNote=new Map<string,string[]>();
  const notes=source.notes().filter(source.allowed).sort();
  for(const note of notes){
   const entries=Object.keys(source.unresolvedLinks[note]??{});
   if(!entries.length)continue;
   const links:string[]=[];
   const seen=new Set<string>();
   for(const raw of entries){
    if(skipUnresolved(note,raw))continue;
    const link=raw.length>MAX_LINK_LENGTH?raw.slice(0,MAX_LINK_LENGTH)+'… [truncated]':raw;
    if(!link.trim()||seen.has(link))continue;
    seen.add(link);links.push(link);
    if(links.length>=MAX_BROKEN_LINKS)break;
   }
   if(!links.length)continue;
   byNote.set(note,links);
   if(byNote.size>=MAX_BROKEN_NOTES)break;
  }
  return [...byNote].map(([path,links])=>({path,links}));
 }
 const byNote=new Map<string,string[]>();
 const seen=new Map<string,Set<string>>();
 let lastPath='';
 let offset:number|undefined=0;
 while(offset!==undefined){
  const page=queryGraph(source,{report:'unresolved',offset});
  if(!('report' in page)||page.report!=='unresolved')break;
  let stop=false;
  for(const row of page.items){
   if(!row||typeof row!=='object'||!('from' in row)||!('link' in row))continue;
   if(typeof row.from!=='string'||typeof row.link!=='string'||!row.link.trim())continue;
   let links=byNote.get(row.from);
   if(!links){
    if(byNote.size>=MAX_BROKEN_NOTES){stop=true;break;}
    links=[];byNote.set(row.from,links);seen.set(row.from,new Set());lastPath=row.from;
   }
   const set=seen.get(row.from)!;
   if(links.length<MAX_BROKEN_LINKS&&!set.has(row.link)){set.add(row.link);links.push(row.link);}
   else if(byNote.size>=MAX_BROKEN_NOTES&&row.from===lastPath&&links.length>=MAX_BROKEN_LINKS){stop=true;break;}
  }
  if(stop)break;
  const next=page.nextOffset;
  if(typeof next!=='number'||next<=offset)break;
  offset=next;
 }
 return [...byNote].map(([path,links])=>({path,links}));
}

/** Notes with neither incoming nor outgoing resolved links to another allowed note, capped at 100. */
export function collectOrphans(source:GraphSource):string[]{
 const orphans:string[]=[];
 let offset:number|undefined=0;
 while(offset!==undefined&&orphans.length<MAX_ORPHANS){
  const page=queryGraph(source,{report:'orphans',offset});
  if(!('report' in page)||page.report!=='orphans')break;
  for(const note of page.items){
   if(typeof note!=='string')continue;
   const outgoing=source.resolvedLinks[note]??{};
   if(Object.keys(outgoing).some(to=>to!==note&&source.allowed(to)))continue;
   orphans.push(note);
   if(orphans.length>=MAX_ORPHANS)break;
  }
  const next=page.nextOffset;
  if(typeof next!=='number'||next<=offset)break;
  offset=next;
 }
 return orphans;
}

/** All unresolved links of allowed notes, not only the stored first 100 notes x 5 links. */
export function countBrokenLinks(source:GraphSource,skipUnresolved?:(from:string,link:string)=>boolean):number{
 if(skipUnresolved){
  let total=0;
  for(const note of source.notes()){
   if(!source.allowed(note))continue;
   for(const link of Object.keys(source.unresolvedLinks[note]??{})){
    if(link.trim()&&!skipUnresolved(note,link))total++;
   }
  }
  return total;
 }
 const page=queryGraph(source,{report:'unresolved',offset:0});
 return 'total' in page&&typeof page.total==='number'?page.total:0;
}

/** All orphan notes, by the same rule as collectOrphans, without its cap. */
export function countOrphans(source:GraphSource):number{
 const linked=new Set<string>();
 for(const [from,targets] of Object.entries(source.resolvedLinks))if(source.allowed(from))for(const to of Object.keys(targets))if(to!==from)linked.add(to);
 return source.notes().filter(note=>source.allowed(note)&&!linked.has(note)&&!Object.keys(source.resolvedLinks[note]??{}).some(to=>to!==note&&source.allowed(to))).length;
}

export const MAX_DECLINED=500;
/** Identifies a declined move case-insensitively, so the same note is not offered for the same folder every day. */
export const declineKey=(move:PathMove)=>foldPath(move.from)+'\u0000'+foldPath(move.to);
/** Adds declined moves, newest last, keeping at most MAX_DECLINED keys. */
export function addDeclined(stored:readonly string[],moves:readonly PathMove[]):string[]{
 const keys=moves.map(declineKey);
 return [...stored.filter(key=>!keys.includes(key)),...keys].slice(-MAX_DECLINED);
}
export function decodeDeclined(value:unknown):string[]{
 if(!Array.isArray(value))return [];
 return [...new Set(value.filter((key):key is string=>typeof key==='string'&&key.includes('\u0000')&&key.length<=2000))].slice(-MAX_DECLINED);
}

/** Defensively decodes stored upkeep results, dropping invalid entries and enforcing caps. */
export function decodeUpkeepResults(value:unknown,excluded=''):UpkeepResults|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const data=record(value);
 if(typeof data.at!=='number'||!Number.isFinite(data.at)||data.at<=0)return null;
 const broken:BrokenNote[]=[];
 const seenBroken=new Set<string>();
 if(Array.isArray(data.broken)){
  for(const item of data.broken){
   if(broken.length>=MAX_BROKEN_NOTES)break;
   if(!item||typeof item!=='object'||Array.isArray(item))continue;
   const entry=record(item);
   if(typeof entry.path!=='string'||!allowedPath(entry.path,excluded,'md')||!Array.isArray(entry.links))continue;
   const pathFold=foldPath(entry.path);
   if(seenBroken.has(pathFold))continue;
   const links:string[]=[];
   const seenLinks=new Set<string>();
   for(const raw of entry.links){
    if(links.length>=MAX_BROKEN_LINKS)break;
    if(typeof raw!=='string')continue;
    const link=raw.trim().slice(0,MAX_LINK_LENGTH);
    if(!link||seenLinks.has(link))continue;
    seenLinks.add(link);links.push(link);
   }
   if(!links.length)continue;
   seenBroken.add(pathFold);
   broken.push({path:entry.path,links});
  }
 }
 const orphans:string[]=[];
 const seenOrphans=new Set<string>();
 if(Array.isArray(data.orphans)){
  for(const raw of data.orphans){
   if(orphans.length>=MAX_ORPHANS)break;
   if(typeof raw!=='string'||!allowedPath(raw,excluded,'md'))continue;
   const pathFold=foldPath(raw);
   if(seenOrphans.has(pathFold))continue;
   seenOrphans.add(pathFold);
   orphans.push(raw);
  }
 }
 const moves:PathMove[]=[];
 const seenFrom=new Set<string>(),seenTo=new Set<string>();
 if(Array.isArray(data.moves)){
  for(const item of data.moves){
   if(moves.length>=MAX_MOVES)break;
   if(!item||typeof item!=='object'||Array.isArray(item))continue;
   const entry=record(item);
   if(typeof entry.from!=='string'||typeof entry.to!=='string')continue;
   if(!safeMovePath(entry.from,excluded)||!safeMovePath(entry.to,excluded))continue;
   const fromFold=foldPath(entry.from),toFold=foldPath(entry.to);
   if(fromFold===toFold||seenFrom.has(fromFold)||seenTo.has(toFold))continue;
   seenFrom.add(fromFold);seenTo.add(toFold);
   moves.push({from:entry.from,to:entry.to});
  }
 }
 const total=(value:unknown,floor:number)=>typeof value==='number'&&Number.isInteger(value)&&value>=floor?value:floor;
 const scans:UpkeepScansMap={};
 if(data.scans&&typeof data.scans==='object'&&!Array.isArray(data.scans)){
  for(const [rawId,rawEntry] of Object.entries(record(data.scans))){
   if(!isUpkeepScanId(rawId))continue;
   if(!rawEntry||typeof rawEntry!=='object'||Array.isArray(rawEntry))continue;
   const entry=record(rawEntry);
   if(!Array.isArray(entry.items))continue;
   const ext=scanPathKind(rawId)==='note'?'md':null;
   const items:UpkeepFinding[]=[];
   const seen=new Set<string>();
   for(const rawItem of entry.items){
    if(items.length>=MAX_SCAN_ITEMS)break;
    if(!rawItem||typeof rawItem!=='object'||Array.isArray(rawItem))continue;
    const item=record(rawItem);
    if(typeof item.path!=='string'||!allowedPath(item.path,excluded,ext))continue;
    const detail=typeof item.detail==='string'&&item.detail.length>0?item.detail.slice(0,MAX_SCAN_DETAIL):undefined;
    const key=foldPath(item.path)+'\u0000'+(detail??'');
    if(seen.has(key))continue;
    seen.add(key);
    items.push(detail!==undefined?{path:item.path,detail}:{path:item.path});
   }
   const count=total(entry.total,items.length);
   if(items.length>0||count>0)scans[rawId]={items,total:count};
  }
 }
 const brokenLinks=broken.reduce((sum,item)=>sum+item.links.length,0);
 return {at:data.at,broken,orphans,moves,brokenTotal:total(data.brokenTotal,brokenLinks),orphanTotal:total(data.orphanTotal,orphans.length),scans};
}

export function hasUpkeepResults(results:UpkeepResults|null|undefined):boolean{
 if(!results)return false;
 if(results.broken.length>0||results.orphans.length>0||results.moves.length>0)return true;
 return Object.values(results.scans??{}).some(entry=>!!entry&&(entry.total>0||entry.items.length>0));
}

export interface FilterUpkeepOptions{
 existsPath?:(path:string,kind:'note'|'file'|'folder')=>boolean;
 enabled?:Partial<Record<UpkeepScanId,boolean>>;
}

/** Drops stale entries when rendering or opening a move review. */
export function filterExistingUpkeepResults(
 results:UpkeepResults,
 exists:(path:string)=>boolean,
 isFree:(path:string)=>boolean,
 excluded='',
 options?:FilterUpkeepOptions
):UpkeepResults{
 const broken=results.broken.filter(entry=>allowedPath(entry.path,excluded,'md')&&exists(entry.path));
 const orphans=results.orphans.filter(path=>allowedPath(path,excluded,'md')&&exists(path));
 const seenTo=new Set<string>();
 const moves=results.moves.filter(move=>{
  if(!safeMovePath(move.from,excluded)||!safeMovePath(move.to,excluded))return false;
  if(!exists(move.from)||!isFree(move.to))return false;
  const toFold=foldPath(move.to);
  if(seenTo.has(toFold))return false;
  seenTo.add(toFold);
  return true;
 });
 const scans:UpkeepScansMap={};
 for(const [rawId,entry] of Object.entries(results.scans??{})){
  if(!isUpkeepScanId(rawId)||!entry)continue;
  if(options?.enabled&&options.enabled[rawId]===false)continue;
  const kind=scanPathKind(rawId);
  const ext=kind==='note'?'md':null;
  const check=options?.existsPath?(path:string)=>options.existsPath!(path,kind):exists;
  const items=entry.items.filter(item=>allowedPath(item.path,excluded,ext)&&check(item.path));
  const dropped=items.length<entry.items.length;
  const nextTotal=dropped?items.length:Math.max(entry.total,items.length);
  if(items.length>0||nextTotal>0)scans[rawId]={items,total:nextTotal};
 }
 // Stale entries leave the totals unknown; never show a total below what is listed.
 const brokenLinks=broken.reduce((sum,item)=>sum+item.links.length,0);
 const dropped=broken.length<results.broken.length||orphans.length<results.orphans.length;
 return {at:results.at,broken,orphans,moves,
  brokenTotal:dropped?brokenLinks:Math.max(results.brokenTotal??0,brokenLinks),
  orphanTotal:dropped?orphans.length:Math.max(results.orphanTotal??0,orphans.length),
  scans};
}

export class UpkeepRunner{
 private inFlight:Promise<UpkeepResults|null>|null=null;
 private controller:AbortController|null=null;
 constructor(private host:UpkeepHost){}
 get running():boolean{return this.inFlight!==null;}
 abort(){this.controller?.abort();}
 run():Promise<UpkeepResults|null>{
  if(this.inFlight)return this.inFlight;
  const controller=new AbortController();
  this.controller=controller;
  const work=(async():Promise<UpkeepResults|null>=>{
   const {signal}=controller;
   const settings=this.host.settings();
   const now=(this.host.now??Date.now)();
   const yieldLoop=this.host.yield??defaultYield;
   if(signal.aborted)return null;
   const upkeepSource=this.host.upkeepSource?.();
   const baseScan=()=>{
    const source=this.host.graphSource();
    const ctx=upkeepSource?buildScanContext(upkeepSource):null;
    const skipUnresolved=ctx?(from:string,link:string)=>isEmbedOnlyUnresolved(ctx.embedOnly,from,link):undefined;
    return {
     broken:collectBrokenLinks(source,skipUnresolved),
     orphans:collectOrphans(source),
     brokenTotal:countBrokenLinks(source,skipUnresolved),
     orphanTotal:countOrphans(source),
     allowed:source.allowed,
     ctx
    };
   };
   const {broken,orphans,brokenTotal,orphanTotal,allowed,ctx}=this.host.withPathCache?this.host.withPathCache(baseScan):baseScan();
   if(signal.aborted)return null;
   const scans:UpkeepScansMap={};
   if(upkeepSource&&ctx){
    for(const scan of UPKEEP_SCANS){
     if(signal.aborted)return null;
     if(settings.upkeepScans?.[scan.id]===false)continue;
     await yieldLoop();
     if(signal.aborted)return null;
     try{
      scans[scan.id]=await runSingleScan(scan.id,ctx,upkeepSource,now,signal);
     }catch{/* One scan throwing must not fail the whole run: skip that category. */}
     if(signal.aborted)return null;
    }
   }
   if(signal.aborted)return null;
   const moves:PathMove[]=[];
   if(settings.smartAssist&&this.host.canRunModel()){
    const rawFolder=settings.upkeepInbox==='folder'?(this.host.inboxFolder?this.host.inboxFolder():settings.upkeepInboxFolder):'';
    const inboxFolder=trimSlashes(rawFolder);
    const notes=inboxNotes(this.host.inboxEntries(),{mode:settings.upkeepInbox,folder:inboxFolder,excluded:settings.excludedFolders,now,allowed});
    const folders=notes.length?candidateFolders(this.host.notePaths(),{
     mode:settings.upkeepInbox,inboxFolder,excluded:settings.excludedFolders,templatesFolder:this.host.templatesFolder(),allowedNote:allowed
    }):[];
    if(notes.length&&folders.length){
     const occupied=new Set(this.host.existingPaths().map(foldPath));
     const declined=this.host.declined?.()??new Set<string>();
     for(const note of notes){
      if(signal.aborted)return null;
      let body:string;
      try{body=await this.host.readNote(note.path);}catch{continue;}
      if(signal.aborted)return null;
      const prompt=inboxFilingPrompt(noteTitleOf(note.path),body,folders);
      if(!prompt)continue;
      let answer:string|null;
      try{answer=await this.host.assist({instructions:prompt.instructions,text:prompt.text,maxChars:UPKEEP_MAX_CHARS,signal});}
      catch{continue;}
      if(signal.aborted)return null;
      const chosen=parseFolderAnswer(answer,prompt.folders);
      if(!chosen)continue;
      const move=planInboxMove(note.path,chosen,occupied,settings.excludedFolders);
      if(!move||declined.has(declineKey(move)))continue;
      occupied.add(foldPath(move.to));
      moves.push(move);
      if(moves.length>=MAX_MOVES)break;
     }
    }
   }
   if(signal.aborted)return null;
   const results:UpkeepResults={at:now,broken,orphans,moves,brokenTotal:Math.max(brokenTotal,broken.reduce((sum,item)=>sum+item.links.length,0)),orphanTotal:Math.max(orphanTotal,orphans.length),scans};
   await this.host.onComplete(results);
   return results;
  })().finally(()=>{
   if(this.controller===controller){this.controller=null;this.inFlight=null;}
  });
  this.inFlight=work;
  return work;
 }
}

import {allowedPath,foldPath,type ButlerSettings,type UpkeepInboxMode} from './core';
import {isExcalidrawPath} from './excalidraw';
import {frontmatterBlock} from './note-tools';
import type {PathMove} from './organization';
import {record} from './validation';
import {queryGraph,type GraphSource} from './vault-graph';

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
export interface UpkeepResults{
 at:number;
 broken:BrokenNote[];
 orphans:string[];
 moves:PathMove[];
 /** Real counts; the lists above are capped for storage. */
 brokenTotal:number;
 orphanTotal:number;
}
export interface UpkeepHost{
 settings:()=>ButlerSettings;
 graphSource:()=>GraphSource;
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
export function collectBrokenLinks(source:GraphSource):BrokenNote[]{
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
export function countBrokenLinks(source:GraphSource):number{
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
 const brokenLinks=broken.reduce((sum,item)=>sum+item.links.length,0);
 return {at:data.at,broken,orphans,moves,brokenTotal:total(data.brokenTotal,brokenLinks),orphanTotal:total(data.orphanTotal,orphans.length)};
}

export function hasUpkeepResults(results:UpkeepResults|null|undefined):boolean{
 return !!results&&(results.broken.length>0||results.orphans.length>0||results.moves.length>0);
}

/** Drops stale entries when rendering or opening a move review. */
export function filterExistingUpkeepResults(
 results:UpkeepResults,
 exists:(path:string)=>boolean,
 isFree:(path:string)=>boolean,
 excluded=''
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
 // Stale entries leave the totals unknown; never show a total below what is listed.
 const brokenLinks=broken.reduce((sum,item)=>sum+item.links.length,0);
 const dropped=broken.length<results.broken.length||orphans.length<results.orphans.length;
 return {at:results.at,broken,orphans,moves,
  brokenTotal:dropped?brokenLinks:Math.max(results.brokenTotal??0,brokenLinks),
  orphanTotal:dropped?orphans.length:Math.max(results.orphanTotal??0,orphans.length)};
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
   if(signal.aborted)return null;
   const scan=()=>{
    const source=this.host.graphSource();
    return {
     broken:collectBrokenLinks(source),
     orphans:collectOrphans(source),
     brokenTotal:countBrokenLinks(source),
     orphanTotal:countOrphans(source),
     allowed:source.allowed
    };
   };
   const {broken,orphans,brokenTotal,orphanTotal,allowed}=this.host.withPathCache?this.host.withPathCache(scan):scan();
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
   const results:UpkeepResults={at:now,broken,orphans,moves,brokenTotal:Math.max(brokenTotal,broken.reduce((sum,item)=>sum+item.links.length,0)),orphanTotal:Math.max(orphanTotal,orphans.length)};
   await this.host.onComplete(results);
   return results;
  })().finally(()=>{
   if(this.controller===controller){this.controller=null;this.inFlight=null;}
  });
  this.inFlight=work;
  return work;
 }
}

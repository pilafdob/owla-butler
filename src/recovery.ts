import {chmodSync,mkdirSync,readFileSync,writeFileSync,readdirSync,statSync,unlinkSync,existsSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {EditBatch,Proposal,allowedEditablePath,commonChange} from './core';
import {list,record} from './validation';
import {retryLocked} from './fs-retry';
const MAX_BACKUP_BYTES=5_000_000,MAX_BACKUPS=20;
const BACKUP_FILE=/^\d+-[a-f\d-]+\.json$/;
/**
 * Accepted edits carry a marker in the name, so finding out whether one can be
 * undone needs no file reads. The marker is made of hex digits on purpose:
 * earlier versions then still count and prune these files.
 */
const ACCEPTED_ID=/^\d+-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}-acc$/;
const backupFolder=(root:string)=>join(root,'edit-backups');
let lastBackup=0;
/** Names sort by time; edits accepted in the same millisecond keep their order. */
function backupId(){lastBackup=Math.max(Date.now(),lastBackup+1);return lastBackup+'-'+randomUUID();}
function backupFiles(dir:string){return readdirSync(dir).filter(f=>BACKUP_FILE.test(f)).sort().reverse();}
function writeBackup(root:string,id:string,data:string,replaces?:string):void{
 const dir=backupFolder(root);mkdirSync(dir,{recursive:true,mode:0o700});
 writeFileSync(join(dir,id+'.json'),data,{mode:0o600,flag:'wx'});
 if(replaces)removeBackup(root,replaces);
 const files=backupFiles(dir);let bytes=0;
 // Retention is best-effort: a locked, vanished or undeletable old backup must
 // not fail the edit itself — the new backup is already on disk.
 for(let i=0;i<files.length;i++){const p=join(dir,files[i]);try{bytes+=statSync(p).size;if(i>0&&(i>=MAX_BACKUPS||bytes>MAX_BACKUP_BYTES))unlinkSync(p);}catch{/* Skip this entry. */}}
}
/** Saves the original text before a note is written. Returns the backup's id. */
export function backupEdit(root:string,edit:Proposal):string{
 const data=JSON.stringify({created:new Date().toISOString(),path:edit.path,before:edit.before},null,2);if(Buffer.byteLength(data)>MAX_BACKUP_BYTES)throw Error('This note is too large for a safe local edit backup. Edit a smaller note.');
 const id=backupId();writeBackup(root,id,data);
 return id;
}
export type AcceptedImage={path:string;hash:string};
export type AcceptedEdit={id:string;accepted:string;edit:Proposal;images:AcceptedImage[]};
/**
 * Records an accepted edit so it can be undone after a restart: the backup plus
 * the replacement that was made, from which the accepted text is rebuilt to
 * check that the note still holds it. It takes the place of the plain backup
 * written for the same edit. Best-effort: the note is already written, so a
 * failure returns null and only costs the undo after a restart.
 */
export function recordAcceptedEdit(root:string,edit:Proposal,images:AcceptedImage[]=[],backup?:string):string|null{
 try{
  const now=new Date().toISOString();
  const data=JSON.stringify({created:now,path:edit.path,before:edit.before,accepted:now,reason:edit.reason.slice(0,400),change:commonChange(edit.before,edit.after),...(images.length?{images}:{})},null,2);
  if(Buffer.byteLength(data)>MAX_BACKUP_BYTES)return null;
  const id=backupId()+'-acc';
  writeBackup(root,id,data,backup);
  return id;
 }catch{return null;}
}
function removeBackup(root:string,id:string):void{
 try{retryLocked(()=>unlinkSync(join(backupFolder(root),id+'.json')));}catch{/* Already pruned, or left for pruning. */}
}
/** Drops the record of an edit that was undone. */
export function removeAcceptedEdit(root:string,id:string):void{if(ACCEPTED_ID.test(id))removeBackup(root,id);}
export function isAcceptedEditId(value:unknown):value is string{return typeof value==='string'&&ACCEPTED_ID.test(value);}
/** Ids of the accepted edits on record, newest first. */
export function acceptedEditIds(root:string):string[]{
 try{return backupFiles(backupFolder(root)).map(file=>file.slice(0,-5)).filter(isAcceptedEditId);}catch{return [];}
}
/** Reads one accepted edit; null when it is gone, damaged or its path is no longer allowed. */
export function readAcceptedEdit(root:string,id:string,excluded=''):AcceptedEdit|null{
 if(!isAcceptedEditId(id))return null;
 try{
  const file=join(backupFolder(root),id+'.json');
  if(statSync(file).size>MAX_BACKUP_BYTES)return null;
  const {path,before,accepted,reason,change,images}=record(JSON.parse(readFileSync(file,'utf8')));
  const {start,end,text}=record(change);
  if(typeof path!=='string'||typeof before!=='string'||typeof accepted!=='string'||!Number.isFinite(Date.parse(accepted))||typeof reason!=='string'||typeof text!=='string')return null;
  if(typeof start!=='number'||typeof end!=='number'||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>before.length)return null;
  if(!allowedEditablePath(path,excluded))return null;
  return {id,accepted,edit:{path,before,after:before.slice(0,start)+text+before.slice(end),reason},
   images:list(images).map(record).flatMap(image=>typeof image.path==='string'&&typeof image.hash==='string'?[{path:image.path,hash:image.hash}]:[])};
 }catch{return null;}
}
/** The note each accepted edit on record belongs to, by id. Damaged records are left out. */
export function acceptedEditPaths(root:string):Map<string,string>{
 const paths=new Map<string,string>();
 for(const id of acceptedEditIds(root)){
  try{
   const file=join(backupFolder(root),id+'.json');
   if(statSync(file).size>MAX_BACKUP_BYTES)continue;
   const {path}=record(JSON.parse(readFileSync(file,'utf8')));
   if(typeof path==='string')paths.set(id,path);
  }catch{/* Vanished or damaged. */}
 }
 return paths;
}
/** Points an accepted edit at the new path of its note. Best-effort: a failure only costs the undo of that edit. */
export function moveAcceptedEdit(root:string,id:string,path:string):void{
 if(!isAcceptedEditId(id))return;
 const file=join(backupFolder(root),id+'.json'),temp=file+'.tmp';
 try{
  writeFileSync(temp,JSON.stringify({...record(JSON.parse(readFileSync(file,'utf8'))),path},null,2),{mode:0o600});
  retryLocked(()=>renameSync(temp,file));
 }catch{try{unlinkSync(temp);}catch{/* Never written. */}}
}
export function rotateLog(path:string):void{
 // Rotation is best-effort: on Windows the previous log may be held open by an
 // indexer/antivirus or carry a read-only attribute, and a failed rotation must
 // never fail the runtime start that writes the log.
 try{
  if(existsSync(path)&&statSync(path).size>1_000_000){
   if(existsSync(path+'.previous'))unlinkSync(path+'.previous');
   renameSync(path,path+'.previous');
  }
 }catch{/* Keep writing the current log; rotation retries at the next start. */}
}


const MAX_PENDING_BYTES = 10_000_000;

/**
 * The raw entries of the pending edit record, unvalidated; [] when it is
 * missing. An oversized or unreadable record throws instead of returning []:
 * the recovery flow would otherwise delete a journal it never read, losing
 * the record of which notes carry unreviewed edits. On Windows a transient
 * EBUSY/EPERM lock (Defender, OneDrive, the indexer) is exactly that case.
 */
export function readPendingRecord(root:string):unknown[] {
 const file = join(root, 'pending-edits.json');
 let size:number;
 try { size = statSync(file).size; }
 catch (e) {
  if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
  throw Error('The pending edit record could not be read: '+(e instanceof Error?e.message:String(e)));
 }
 if (size > MAX_PENDING_BYTES) throw Error('The pending edit record is too large to recover automatically. Move or delete '+file+' manually, then reload OWLA Butler.');
 let text:string;
 try { text = readFileSync(file, 'utf8'); }
 catch (e) { throw Error('The pending edit record could not be read: '+(e instanceof Error?e.message:String(e))); }
 try {
  const data:unknown = JSON.parse(text);
  return Array.isArray(data) ? data : [];
 } catch { return []; }
}

export function removePendingRecord(root:string):void {
 const file = join(root, 'pending-edits.json');
 try {
  if (existsSync(file)) unlinkSync(file);
 } catch (e) {
  throw Error('Could not remove the pending edit record: '+(e instanceof Error?e.message:String(e)));
 }
}

/**
 * Loads the pending edit record. Every path is checked against the vault
 * rules and the current excluded folders, so a record written before a folder
 * was excluded (or edited by hand) cannot direct an edit into that folder.
 * Two entries may name one path: a note can be renamed to the name of a draft
 * that waits, or of a deleted note. Refusing the record would lose both edits.
 */
export function loadPendingEdits(root:string, excluded = ''):EditBatch[] {
 const file = join(root, 'pending-edits.json');
 let size:number;
 try { size = statSync(file).size; }
 catch (e) {
  if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
  throw Error('The pending edit record could not be read: '+(e instanceof Error?e.message:String(e)));
 }
 if (size > MAX_PENDING_BYTES) throw Error('The pending edit record is too large.');
 let data:unknown;
 try { data = JSON.parse(readFileSync(file, 'utf8')); }
 catch (e) { throw Error('The pending edit record could not be read: '+(e instanceof Error?e.message:String(e))); }
 if (!Array.isArray(data)) throw Error('The pending edit record is invalid.');

 const edits:EditBatch[] = [];
 for (const value of data as unknown[]) {
  const entry = record(value);
  const {path,before,after,reason,create} = record(entry.edit);
  const reasons:unknown[] = Array.isArray(entry.reasons) ? entry.reasons : [];
  if (typeof path !== 'string' || typeof before !== 'string' || typeof after !== 'string' ||
      typeof reason !== 'string' || !reasons.length || !reasons.every(item => typeof item === 'string') ||
      (entry.deferred!==undefined&&entry.deferred!==true) || (create!==undefined&&(create!==true||before!==''))) {
   throw Error('The pending edit record is invalid.');
  }
  if (!allowedEditablePath(path, excluded)) throw Error('A pending edit path is no longer allowed: ' + path);
  // Staged images are kept by path only; their downloaded bytes are not saved, so
  // accepting such an edit after a reload reports that the image must be fetched again.
  const images=entry.deferred===true&&Array.isArray(entry.images)?entry.images.map(record).filter(image=>typeof image.path==='string'&&typeof image.source==='string').map(image=>({path:image.path as string,source:image.source as string})):[];
  edits.push({edit:{path,before,after,reason,...(create===true?{create:true as const}:{})},reasons,...(entry.deferred===true?{deferred:true as const}:{}),...(images.length?{images}:{})});
 }
 return edits;
}

export function savePendingEdits(root:string, edits:EditBatch[]):void {
 const data = JSON.stringify(edits);
 if (Buffer.byteLength(data) > MAX_PENDING_BYTES) throw Error('There is too much pending edit text to save safely.');
 const file = join(root,'pending-edits.json');
 const temp = file+'.'+randomUUID()+'.tmp';
 try {
  mkdirSync(root, {recursive:true,mode:0o700});
  writeFileSync(temp,data,{mode:0o600,flag:'wx'});
  try { retryLocked(()=>renameSync(temp,file)); }
  catch (e) {
   // Windows refuses to replace a read-only target (EPERM) — OneDrive and
   // sync tools set that attribute. Clear it and retry once; any other
   // failure (a real lock, a missing directory) keeps the original error.
   const code=(e as NodeJS.ErrnoException).code;
   if(process.platform!=='win32'||(code!=='EPERM'&&code!=='EACCES'))throw e;
   try{chmodSync(file,0o666);renameSync(temp,file);}catch{throw e;}
  }
 } catch (e) {
  throw Error('Could not save the pending edit record: '+(e instanceof Error?e.message:String(e)));
 } finally {
  try { if (existsSync(temp)) unlinkSync(temp); } catch {/* Best-effort cleanup; never mask the original error. */}
 }
}

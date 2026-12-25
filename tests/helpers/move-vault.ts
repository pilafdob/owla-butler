// A vault on disk that renames notes and folders the way Obsidian does: links are rewritten and each moved item is
// reported, a folder first and then what is in it.
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync,rmdirSync,statSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {stubObsidian} from './load-main';

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function moveVault(root:string,notes:Record<string,string>){
 stubObsidian();
 const stub=await import('obsidian' as string),obsidian=(stub as any).default??stub;
 const base=mkdtempSync(join(root,'vault-')),storage=mkdtempSync(join(root,'storage-')),entries=new Map<string,any>();
 const text=(path:string)=>readFileSync(join(base,path),'utf8'),write=(path:string,value:string)=>writeFileSync(join(base,path),value);
 const isFile=(entry:any)=>entry instanceof obsidian.TFile,files=()=>[...entries.values()].filter(isFile);
 const addFolder=(path:string)=>{
  if(!path||entries.has(path))return;
  addFolder(path.split('/').slice(0,-1).join('/'));
  mkdirSync(join(base,path));entries.set(path,new obsidian.TFolder(path));
 };
 const addNote=(path:string,value:string)=>{addFolder(path.split('/').slice(0,-1).join('/'));write(path,value);const file=new obsidian.TFile(path);file.stat={size:1,mtime:1};entries.set(path,file);};
 for(const [path,value] of Object.entries(notes))addNote(path,value);
 const adapter=new obsidian.FileSystemAdapter(base);adapter.exists=async(path:string)=>existsSync(join(base,path));
 const renamed:((path:string,oldPath:string)=>void)[]=[];
 const rename=async(entry:any,to:string,updateLinks=true)=>{
  const from=entry.path,moved=[...entries.keys()].filter(path=>path===from||path.startsWith(from+'/')).map(path=>[path,to+path.slice(from.length)]);
  renameSync(join(base,from),join(base,to));
  for(const [old,path] of moved){const item=entries.get(old);entries.delete(old);item.path=path;entries.set(path,item);}
  // Obsidian writes a link it updates its own way, so moving back does not bring the original wording back.
  if(updateLinks)for(const note of files()){
   let value=text(note.path);
   for(const [old,path] of moved)value=value.replaceAll('[['+old+']]','[['+path+']]').replaceAll('[['+old+'|same]]','[['+path+']]');
   if(value!==text(note.path))write(note.path,value);
  }
  for(const [old,path] of moved)for(const tell of renamed)tell(path,old);
 };
 const app:any={
  vault:{
   adapter,getName:()=>'test',getFiles:files,getMarkdownFiles:files,getAllFolders:()=>[...entries.values()].filter(entry=>!isFile(entry)),
   getAbstractFileByPath:(path:string)=>entries.get(path)??null,
   getFileByPath:(path:string)=>isFile(entries.get(path))?entries.get(path):null,
   getFolderByPath:(path:string)=>entries.has(path)&&!isFile(entries.get(path))?entries.get(path):null,
   read:async(file:any)=>text(file.path),cachedRead:async(file:any)=>text(file.path),createFolder:async(path:string)=>addFolder(path),
   process:async(file:any,change:(current:string)=>string)=>write(file.path,change(text(file.path))),
  },
  fileManager:{renameFile:rename,trashFile:async(entry:any)=>{rmdirSync(join(base,entry.path));entries.delete(entry.path);}},
  workspace:{getLeavesOfType:()=>[],getActiveViewOfType:()=>null,getActiveFile:()=>null},
  metadataCache:{resolvedLinks:{},getFileCache:(file:any)=>({links:[...text(file.path).matchAll(/\[\[([^\]|]+)[^\]]*\]\]/g)].map(match=>({link:match[1]}))})},
 };
 /** Every folder and note on disk with its text: what the user would see in the file manager. */
 const contents=(folder=''):Record<string,string>=>Object.assign({},...readdirSync(join(base,folder)).sort().map(name=>{
  const path=folder?folder+'/'+name:name;
  return statSync(join(base,path)).isDirectory()?{[path+'/']:'',...contents(path)}:{[path]:text(path)};
 }));
 return {app,obsidian,base,storage,entries,text,write,addNote,rename,renamed,contents};
}

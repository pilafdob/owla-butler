// Image search integration: the network guard (src/image-fetch.ts), the pending
// journal for staged images (src/recovery.ts) and the Accept/Decline path that
// writes the downloaded bytes (Butler.resolveEdit in src/main.ts).
import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadMain} from './helpers/load-main';
import {httpsGet,imageRequestUrl,imageSearchFetch,IMAGE_ACCEPT} from '../src/image-fetch';
import {stageProposal} from '../src/core';
import {loadPendingEdits,savePendingEdits} from '../src/recovery';

/* eslint-disable @typescript-eslint/no-explicit-any */
let Butler:any;
before(async()=>{({Butler}=await loadMain());});

/** A fake https.request: answers with the given status, headers and body chunks. */
function fakeRequester(status:number,headers:Record<string,string>,chunks:Buffer[],seen:{urls:string[];destroyed:number}={urls:[],destroyed:0}){
 return ((url:URL,_options:unknown,onResponse:(res:any)=>void)=>{
  seen.urls.push(url.href);
  const req:any=new EventEmitter();
  let destroyed=false;
  req.destroy=()=>{destroyed=true;seen.destroyed++;};
  req.end=()=>{
   queueMicrotask(()=>{
    const res:any=new EventEmitter();
    res.statusCode=status;res.headers=headers;res.resume=()=>{};
    onResponse(res);
    for(const chunk of chunks){if(destroyed)return;res.emit('data',chunk);}
    if(!destroyed)res.emit('end');
   });
  };
  return req;
 }) as any;
}
const opts={maxBytes:100,userAgent:'OWLA-test',accept:'image/png'};

test('image requests only go to Openverse and Wikimedia over plain https',()=>{
 assert.equal(imageRequestUrl('https://api.openverse.org/v1/images/x/thumb/').hostname,'api.openverse.org');
 assert.equal(imageRequestUrl('https://upload.wikimedia.org/a.jpg').hostname,'upload.wikimedia.org');
 for(const bad of ['http://upload.wikimedia.org/a.jpg','https://evil.example/a.jpg','https://upload.wikimedia.org.evil.example/a.jpg','https://user:pw@upload.wikimedia.org/a.jpg','https://upload.wikimedia.org:8443/a.jpg','file:///etc/passwd','not a url']){
  assert.throws(()=>imageRequestUrl(bad),/Openverse and Wikimedia|invalid address/,bad);
 }
});

test('httpsGet returns the body of a 200 response',async()=>{
 const result=await httpsGet('https://upload.wikimedia.org/a.png',opts,fakeRequester(200,{'content-type':'image/png'},[Buffer.from('abc'),Buffer.from('def')]));
 assert.equal(Buffer.from(result.bytes).toString(),'abcdef');
 assert.equal(result.contentType,'image/png');
});

test('httpsGet refuses redirects instead of following them to another host',async()=>{
 await assert.rejects(httpsGet('https://upload.wikimedia.org/a.png',opts,fakeRequester(302,{location:'https://evil.example/'},[])),/redirect/);
 await assert.rejects(httpsGet('https://upload.wikimedia.org/a.png',opts,fakeRequester(404,{},[])),/HTTP 404/);
});

test('httpsGet stops at the size cap, from the header or while streaming',async()=>{
 const seen={urls:[] as string[],destroyed:0};
 await assert.rejects(httpsGet('https://upload.wikimedia.org/a.png',opts,fakeRequester(200,{'content-length':'5000'},[],seen)),/limit/);
 await assert.rejects(httpsGet('https://upload.wikimedia.org/a.png',opts,fakeRequester(200,{},[Buffer.alloc(60),Buffer.alloc(60),Buffer.alloc(60)],seen)),/limit/);
 assert.equal(seen.destroyed,2);
});

test('httpsGet honours an abort signal',async()=>{
 const controller=new AbortController();controller.abort();
 await assert.rejects(httpsGet('https://upload.wikimedia.org/a.png',{...opts,signal:controller.signal},fakeRequester(200,{},[Buffer.from('x')])),/Stopped/);
});

test('the search fetch parses JSON through the same guard',async()=>{
 const fetch=imageSearchFetch('OWLA-test',fakeRequester(200,{'content-type':'application/json'},[Buffer.from('{"results":[]}')]));
 const response=await fetch('https://api.openverse.org/v1/images/?q=owl');
 assert.deepEqual(await response.json(),{results:[]});
 await assert.rejects(fetch('https://example.org/'),/Openverse and Wikimedia/);
});

test('staging more changes keeps an image batch deferred with its images',()=>{
 const first=stageProposal('# A\n',{path:'A.md',oldText:'',newText:'![[img.png]]',reason:'Add image'});
 first.deferred=true;first.images=[{path:'img.png',source:'https://commons.wikimedia.org/wiki/File:X.png'}];
 const second=stageProposal('# A\n',{path:'A.md',oldText:'# A',newText:'# A!',reason:'Retitle'},first);
 assert.equal(second.deferred,true);
 assert.deepEqual(second.images,first.images);
});

test('the pending journal keeps staged image paths only for deferred edits',()=>{
 const root=mkdtempSync(join(tmpdir(),'owla-images-'));
 try{
  const images=[{path:'Attachments/owl.png',source:'https://commons.wikimedia.org/wiki/File:Owl.png'}];
  savePendingEdits(root,[
   {edit:{path:'A.md',before:'a',after:'b',reason:'r'},reasons:['r'],deferred:true,images},
   {edit:{path:'B.md',before:'a',after:'b',reason:'r'},reasons:['r'],images},
  ]);
  const [a,b]=loadPendingEdits(root);
  assert.deepEqual(a.images,images);
  assert.equal(b.images,undefined);
 }finally{rmSync(root,{recursive:true,force:true});}
});

/** A Butler on an in-memory vault with no folders, so destinations resolve at the vault root. */
function makeButler(applyFails=false){
 const files=new Map<string,Uint8Array>(),folders=new Set<string>();
 const app:any={
  vault:{
   adapter:{exists:async(p:string)=>files.has(p),readBinary:async(p:string)=>files.get(p)!.slice().buffer,remove:async(p:string)=>{files.delete(p);}},
   getName:()=>'V',getMarkdownFiles:()=>[],getAbstractFileByPath:()=>null,getFolderByPath:()=>null,getAllFolders:()=>[],
   createBinary:async(p:string,data:ArrayBuffer)=>{if(files.has(p))throw Error('exists');files.set(p,new Uint8Array(data));},
   createFolder:async(p:string)=>{folders.add(p);},
  },
  workspace:{getLeavesOfType:()=>[]},metadataCache:{resolvedLinks:{},unresolvedLinks:{}},
  fileManager:{getAvailablePathForAttachment:async(name:string)=>'Attachments/'+name},
 };
 const butler=new Butler(app,{id:'owla-butler',version:'t'});
 butler.app=app;
 const root=mkdtempSync(join(tmpdir(),'owla-image-accept-'));
 const applied:string[]=[];
 butler.vaultStorage=()=>root;
 butler.currentText=async()=>'before';
 butler.apply=async(edit:{path:string})=>{if(applyFails)throw Error('Note write failed');applied.push(edit.path);};
 return {butler,files,folders,applied,cleanup:()=>rmSync(root,{recursive:true,force:true})};
}
const imageBatch=(path='Attachments/owl.png')=>({edit:{path:'A.md',before:'before',after:'before\n![['+path+']]',reason:'Add image'},reasons:['Add image'],deferred:true as const,images:[{path,source:'https://commons.wikimedia.org/wiki/File:Owl.png'}]});
const PNG=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);

test('accepting an image edit writes the image, then the note, and forgets the bytes',async()=>{
 const {butler,files,folders,applied,cleanup}=makeButler();
 try{
  const batch=imageBatch();butler.pending=[batch];butler.stagedImages.set('Attachments/owl.png',PNG);
  assert.equal(await butler.resolveEdit(batch,true),true);
  assert.deepEqual([...files.get('Attachments/owl.png')!],[...PNG]);
  assert.ok(folders.has('Attachments'));
  assert.deepEqual(applied,['A.md']);
  assert.equal(butler.stagedImages.size,0);
  assert.deepEqual(butler.pending,[]);
 }finally{cleanup();}
});

test('a failed note write removes the image it just saved and keeps the edit pending',async()=>{
 const {butler,files,cleanup}=makeButler(true);
 try{
  const batch=imageBatch();butler.pending=[batch];butler.stagedImages.set('Attachments/owl.png',PNG);
  await assert.rejects(butler.resolveEdit(batch,true),/Note write failed/);
  assert.equal(files.size,0);
  assert.deepEqual(butler.pending,[batch]);
 }finally{cleanup();}
});

test('after a restart the bytes are gone, so Accept asks for the image again and writes nothing',async()=>{
 const {butler,files,applied,cleanup}=makeButler();
 try{
  const batch=imageBatch();butler.pending=[batch];
  await assert.rejects(butler.resolveEdit(batch,true),/gone after a restart/);
  assert.equal(files.size,0);
  assert.deepEqual(applied,[]);
 }finally{cleanup();}
});

test('an existing different file at the image path is never overwritten',async()=>{
 const {butler,files,applied,cleanup}=makeButler();
 try{
  files.set('Attachments/owl.png',new Uint8Array([1,2,3]));
  const batch=imageBatch();butler.pending=[batch];butler.stagedImages.set('Attachments/owl.png',PNG);
  await assert.rejects(butler.resolveEdit(batch,true),/different file/);
  assert.deepEqual([...files.get('Attachments/owl.png')!],[1,2,3]);
  assert.deepEqual(applied,[]);
 }finally{cleanup();}
});

test('declining drops the downloaded bytes without touching the vault',async()=>{
 const {butler,files,applied,cleanup}=makeButler();
 try{
  const batch=imageBatch();butler.pending=[batch];butler.stagedImages.set('Attachments/owl.png',PNG);
  assert.equal(await butler.resolveEdit(batch,false),true);
  assert.equal(files.size,0);
  assert.deepEqual(applied,[]);
  assert.equal(butler.stagedImages.size,0);
 }finally{cleanup();}
});

test('image destinations respect excluded and hidden folders and avoid staged names',async()=>{
 const {butler,cleanup}=makeButler();
 try{
  assert.equal(await butler.imageDestination('Snowy Owl','png','A.md'),'Attachments/snowy-owl.png');
  butler.stagedImages.set('Attachments/snowy-owl.png',PNG);
  assert.equal(await butler.imageDestination('Snowy Owl','png','A.md'),'Attachments/snowy-owl-2.png');
  butler.prefs.imageFolder='Private';butler.prefs.excludedFolders='Private';
  await assert.rejects(butler.imageDestination('Owl','png','A.md'),/allowed vault folder/);
  butler.prefs.imageFolder='.obsidian';butler.prefs.excludedFolders='';
  await assert.rejects(butler.imageDestination('Owl','png','A.md'),/allowed vault folder/);
  assert.throws(()=>butler.assertImageDestination('../outside/owl.png','png'),/allowed vault folder/);
 }finally{cleanup();}
});

test('image downloads accept any type at low priority (Openverse 406s on image-only Accept)',()=>{
 assert.match(IMAGE_ACCEPT,/^image\/webp,image\/png,image\/jpeg,image\/gif,\*\/\*;q=0\.8$/);
 assert.equal(imageRequestUrl('https://thumb.wikimedia.org/a.jpg').hostname,'thumb.wikimedia.org');
});

test('Undo trashes an accepted image only while it is the unchanged file OWLA wrote',async()=>{
 const {TFile}=require('obsidian');
 for(const change of [false,true]){
  const {butler,files,cleanup}=makeButler();
  try{
   const batch=imageBatch();butler.pending=[batch];butler.stagedImages.set('Attachments/owl.png',PNG);
   assert.equal(await butler.resolveEdit(batch,true),true);
   if(change)files.set('Attachments/owl.png',new Uint8Array([...PNG,9]));
   const file=Object.assign(Object.create(TFile.prototype),{path:'Attachments/owl.png'});
   const trashed:string[]=[];
   butler.app.vault.getAbstractFileByPath=(p:string)=>p==='Attachments/owl.png'?file:null;
   butler.app.vault.readBinary=async()=>files.get('Attachments/owl.png')!.slice().buffer;
   butler.app.fileManager.trashFile=async(f:{path:string})=>{trashed.push(f.path);};
   butler.allowedVaultFile=()=>true;
   await butler.trashImages(batch);
   assert.deepEqual(trashed,change?[]:['Attachments/owl.png']);
  }finally{cleanup();}
 }
});

test('Undo still owns an image that the system trash refused, so a retry can remove it',async()=>{
 const {TFile}=require('obsidian');
 const {butler,files,cleanup}=makeButler();
 try{
  const batch=imageBatch();butler.pending=[batch];butler.stagedImages.set('Attachments/owl.png',PNG);
  assert.equal(await butler.resolveEdit(batch,true),true);
  butler.app.vault.getAbstractFileByPath=()=>Object.assign(Object.create(TFile.prototype),{path:'Attachments/owl.png'});
  butler.app.vault.readBinary=async()=>files.get('Attachments/owl.png')!.slice().buffer;
  butler.allowedVaultFile=()=>true;
  // Obsidian 1.15.1 and later resolve to false when the system trash refuses a file.
  const results=[false,true];let calls=0;
  butler.app.fileManager.trashFile=async()=>results[calls++];
  await butler.trashImages(batch);
  assert.ok(butler.writtenImages.has('Attachments/owl.png'));
  await butler.trashImages(batch);
  assert.equal(calls,2);
  assert.ok(!butler.writtenImages.has('Attachments/owl.png'));
 }finally{cleanup();}
});

test('Undo never trashes an identical file that was already in the vault',async()=>{
 const {TFile}=require('obsidian');
 const {butler,files,cleanup}=makeButler();
 try{
  files.set('Attachments/owl.png',PNG.slice());
  const batch=imageBatch();butler.pending=[batch];butler.stagedImages.set('Attachments/owl.png',PNG);
  assert.equal(await butler.resolveEdit(batch,true),true);
  const trashed:string[]=[];
  butler.app.vault.getAbstractFileByPath=()=>Object.assign(Object.create(TFile.prototype),{path:'Attachments/owl.png'});
  butler.app.vault.readBinary=async()=>files.get('Attachments/owl.png')!.slice().buffer;
  butler.app.fileManager.trashFile=async(f:{path:string})=>{trashed.push(f.path);};
  butler.allowedVaultFile=()=>true;
  await butler.trashImages(batch);
  assert.deepEqual(trashed,[]);
 }finally{cleanup();}
});

test('a second staged image never reuses a path the attachment folder resolves to',async()=>{
 const {butler,cleanup}=makeButler();
 try{
  butler.app.fileManager.getAvailablePathForAttachment=async(name:string)=>name==='owl-2.png'?'Attachments/owl.png':'Attachments/'+name;
  butler.stagedImages.set('Attachments/owl.png',PNG);
  assert.equal(await butler.imageDestination('Owl','png','A.md'),'Attachments/owl-3.png');
 }finally{cleanup();}
});

test('a failed pending save keeps the staged bytes of a deferred edit for a retry',async()=>{
 const {butler,cleanup}=makeButler();
 try{
  const batch=imageBatch();butler.pending=[batch];butler.stagedImages.set('Attachments/owl.png',PNG);
  // A regular file as the parent folder makes the save fail on every platform (Windows maps /dev/null to a creatable D:\\dev\\null).
  const blocker=join(mkdtempSync(join(tmpdir(),'owla-blocked-')),'file');writeFileSync(blocker,'');
  butler.vaultStorage=()=>join(blocker,'storage');
  await assert.rejects(butler.resolveEdit(batch,false));
  assert.equal(butler.stagedImages.has('Attachments/owl.png'),true);
  assert.deepEqual(butler.pending,[batch]);
 }finally{cleanup();}
});

import {unzip} from 'fflate';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,rm,readdir,copyFile,access,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';

const execute = promisify(execFile);
export interface ConvertedAttachment {text:string;image?:Uint8Array;imageType?:string;notice?:string;}
const textLimit = 64000;
function bounded(text:string):string {
 return text.length>textLimit ? text.slice(0,textLimit)+'\n[Document shortened to 64,000 characters.]' : text;
}
export async function archiveParts(data:Uint8Array):Promise<Record<string,Uint8Array>> {
 let total = 0;
 return new Promise((resolve,reject) => unzip(data,{filter:entry => {
  const wanted = /^(word\/(document|footnotes|endnotes)|ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)|xl\/(sharedStrings|worksheets\/sheet\d+)|content|index)\.xml$/.test(entry.name)
   || /(?:^|\/)(?:preview|thumbnail)\.(?:jpg|jpeg|png|pdf)$/i.test(entry.name);
  if (!wanted) return false;
  total += entry.originalSize;
  if (total>32*1024*1024) return false;
  return true;
 }},(error,parts) => {
  if (error) reject(error);
  else if (total>32*1024*1024) reject(Error('Document contents exceed the conversion budget. Export a smaller section as PDF.'));
  else resolve(parts);
 }));
}
/** Empty columns written out before a cell; a stray cell further right names its own column instead. */
const MAX_COLUMN_GAP = 50;
/** Zero-based column of a cell reference such as C2, or -1 without one. */
function columnIndex(reference:string):number {
 const letters = /^[A-Z]+/.exec(reference)?.[0]??'';
 return Array.from(letters).reduce((sum,letter)=>sum*26+letter.charCodeAt(0)-64,0)-1;
}
export function officeText(parts:Record<string,Uint8Array>,parse:(xml:string)=>Document):string {
 const names = Object.keys(parts).filter(name=>name.endsWith('.xml')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const shared:string[] = [];
 const sharedXml = parts['xl/sharedStrings.xml'];
 if (sharedXml) {
  const document = parse(new TextDecoder().decode(sharedXml));
  for (const item of Array.from(document.getElementsByTagName('si'))) shared.push(item.textContent??'');
 }
 return bounded(names.filter(name=>name!=='xl/sharedStrings.xml').map(name=>{
  const doc = parse(new TextDecoder().decode(parts[name]));
  if (doc.querySelector('parsererror')) throw Error('The document contains invalid XML.');
  const paragraphs = Array.from(doc.getElementsByTagName('*')).filter(el=>['p','row'].includes(el.localName));
  const lines = paragraphs.map(p=>{
   if (p.localName==='row') {
    const cells:string[] = [];
    for (const cell of Array.from(p.children)) {
     const raw = cell.getElementsByTagName('v')[0]?.textContent??cell.textContent??'';
     const value = cell.getAttribute('t')==='s' ? shared[Number(raw)]??raw : raw;
     // Excel leaves empty cells out of the file; the reference says which column this one is in.
     const reference = cell.getAttribute('r')??'';
     const gap = columnIndex(reference)-cells.length;
     if (gap>MAX_COLUMN_GAP) {cells.push(reference+': '+value);continue;}
     for (let i=0;i<gap;i++) cells.push('');
     cells.push(value);
    }
    return cells.join('\t');
   }
   if(name==='content.xml')return p.textContent??'';
   return Array.from(p.getElementsByTagName('*')).map(el=>el.localName==='t' ? el.textContent??'' : ['br','tab'].includes(el.localName)?' ':'').join('');
  });
  return '['+name+']\n'+(lines.length?lines.join('\n'):doc.documentElement.textContent??'');
 }).join('\n\n'));
}
async function iworkOffice(file:File,sourcePath:string,signal?:AbortSignal):Promise<Uint8Array> {
 const extension=extname(file.name).toLowerCase();
 const appName=extension==='.pages'?'Pages':extension==='.key'?'Keynote':'Numbers';
 let application='';
 for(const candidate of ['/Applications/'+appName+'.app','/Applications/'+appName+' Creator Studio.app']){
  try {await access(candidate);application=candidate;break;} catch {continue;}
 }
 if(!application)throw Error('Install '+appName+' to extract the full document.');
 const directory=await mkdtemp(join(tmpdir(),'owla-iwork-'));
 try {
  const input=join(directory,'attachment'+extension);
  // A temporary copy of a note attachment is readable by the user only.
  if(sourcePath){await copyFile(sourcePath,input);await chmod(input,0o600);}else await writeFile(input,new Uint8Array(await file.arrayBuffer()),{mode:0o600});
  const output=join(directory,extension==='.pages'?'export.docx':extension==='.key'?'export.pptx':'export.xlsx');
  const format=extension==='.pages'?'Microsoft Word':extension==='.key'?'Microsoft PowerPoint':'Microsoft Excel';
  const script='function run(args){const app=Application(args[0]);const doc=app.open(Path(args[1]));try{app.export(doc,{to:Path(args[2]),as:args[3]});}finally{app.close(doc,{saving:"no"});}}';
  await execute('/usr/bin/osascript',['-l','JavaScript','-e',script,application,input,output,format],{signal,timeout:60000,maxBuffer:1024*1024});
  return await readFile(output);
 } finally {await rm(directory,{recursive:true,force:true});}
}
async function resizeImage(file:File,signal?:AbortSignal):Promise<ConvertedAttachment>{
 signal?.throwIfAborted();
 const bitmap=await createImageBitmap(file);
 try{
  const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
  const canvas=createEl('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');
  if(!context)throw Error('The image could not be prepared in this window.');
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const type=file.type==='image/png'?'image/png':'image/jpeg';
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
   result=>result?resolve(result):reject(Error('The image could not be encoded.')),type,0.88
  ));
  signal?.throwIfAborted();
  return {text:'Image converted locally to '+(type==='image/png'?'PNG.':'JPEG.'),image:new Uint8Array(await blob.arrayBuffer()),imageType:type};
 }finally{bitmap.close();}
}
/**
 * The encoding of a text attachment, or null when the sample looks binary.
 * File.text() only decodes UTF-8; Windows Notepad's "Unicode" files are UTF-16
 * with a BOM and older ANSI files are windows-1252, so both are read explicitly
 * here. The windows-1252 fallback is limited to prose extensions and refuses
 * samples with control bytes, so binary data stays refused.
 */
// eslint-disable-next-line no-control-regex -- control bytes mark a binary sample that must not be decoded as text
const BINARY_SAMPLE=/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u0081\u008D\u008F\u0090\u009D]/;
const ANSI_TEXT=/^\.(txt|md|csv|tsv|log|tex|bib)$/;
export function attachmentTextEncoding(sample:Uint8Array,extension:string,type:string,partial=false):string|null{
 if(type.startsWith('image/')||/^\.(doc|ppt|xls|rtf|pages|key|numbers|heic|heif|tiff?|bmp|gif|avif|png|jpe?g|webp)$/.test(extension))return null;
 if(sample[0]===0xFF&&sample[1]===0xFE)return 'utf-16le';
 if(sample[0]===0xFE&&sample[1]===0xFF)return 'utf-16be';
 if(sample.includes(0))return null;
 // A bounded sample may end inside a multibyte character; stream semantics
 // buffer that incomplete tail instead of flagging it U+FFFD, so valid UTF-8
 // prose is not misread as ANSI. A genuinely malformed byte still replaces.
 // The final file (partial=false) keeps strict semantics: a trailing incomplete
 // sequence there is malformed and stays refused.
 const utf8=new TextDecoder('utf-8',{fatal:false}).decode(sample,{stream:partial});
 if(!utf8.includes('\uFFFD'))return 'utf-8';
 if(ANSI_TEXT.test(extension)&&!BINARY_SAMPLE.test(new TextDecoder('windows-1252').decode(sample)))return 'windows-1252';
 return null;
}
/** Programs, archives, disk images and data files: Quick Look has no preview of their contents. */
const NO_PREVIEW=/^\.(exe|msi|msix|dll|sys|com|scr|o|a|so|dylib|bin|dat|class|jar|war|apk|ipa|deb|rpm|appimage|pyc|wasm|node|dmg|pkg|iso|img|vhdx?|vmdk|qcow2|zip|7z|rar|tar|gz|tgz|bz2|xz|zst|lz4|cab|db|sqlite3?|mdb|accdb|pak|ds_store)$/;
/** Document, picture and media formats that Quick Look can take a while to draw. */
const SLOW_PREVIEW=/^\.(docx?|pptx?|xlsx?|od[tpsg]|pages|key|numbers|rtfd?|epub|psd|psb|ai|eps|ps|svg|heic|heif|tiff?|bmp|gif|avif|png|jpe?g|webp|raw|dng|cr[23]|nef|arw|mov|mp4|m4v|avi|mkv|usdz|obj|stl|dae|sketch|afdesign|afphoto|afpub)$/;
/** How long Quick Look may take; 0 means that it is not asked. It can hang on a file type it does not know. */
export function previewTimeout(extension:string):number{
 return NO_PREVIEW.test(extension)?0:SLOW_PREVIEW.test(extension)?15000:4000;
}
const NO_CONTENT:ConvertedAttachment={text:'No readable preview or text is available for this file.',notice:'Content unavailable'};
export async function convertFile(file:File,sourcePath:string,parse:(xml:string)=>Document,signal?:AbortSignal):Promise<ConvertedAttachment> {
 signal?.throwIfAborted();
 if(file.size>512*1024*1024)return {text:'This file exceeds the 512 MB conversion budget. Export a smaller section for analysis.',notice:'Content unavailable'};
 const extension = extname(file.name).toLowerCase();
 if(process.platform==='darwin' && /^\.(pages|key|numbers)$/.test(extension)){
  try {const parts=await archiveParts(await iworkOffice(file,sourcePath,signal));const text=officeText(parts,parse);if(text.trim())return {text};}catch { /* Try an embedded or Quick Look preview when native export is unavailable. */ }
 }
 if (/^\.(docx|pptx|xlsx|odt|odp|ods|pages|key|numbers)$/.test(extension)) {
  try {
   const parts = await archiveParts(new Uint8Array(await file.arrayBuffer()));
   if (!/^\.(pages|key|numbers)$/.test(extension)) {
    const text = officeText(parts,parse);
    if (text.trim()) return {text};
   }
   const preview = Object.keys(parts).find(name=>/\.(jpg|jpeg|png)$/i.test(name));
   if (preview) return {text:'Embedded document preview only. Full document text is unavailable.',image:parts[preview],notice:'Preview only'};
  } catch (error) {
   if (!/^\.(pages|key|numbers)$/.test(extension)) throw error;
  }
 }
 if(process.platform!=='darwin'&&(file.type.startsWith('image/')||/^\.(bmp|gif|png|jpe?g|webp)$/.test(extension))){
  return resizeImage(file,signal);
 }
 // Inspect a bounded sample before decoding text. Binary input goes to native conversion.
 const sample = new Uint8Array(await file.slice(0,8192).arrayBuffer());
 const encoding = attachmentTextEncoding(sample,extension,file.type,file.size>sample.length);
 if (encoding) {
  // CRLF is normalised so Windows line endings do not inflate the character budget.
  const text = new TextDecoder(encoding).decode(new Uint8Array(await file.slice(0,256000).arrayBuffer())).replace(/\r\n/g,'\n');
  return {text:bounded(text)+(file.size>256000?'\n[Only the first 256 KB were read.]':'')};
 }
 if (process.platform!=='darwin') return {text:'This binary file could not be converted on this platform.',notice:'Content unavailable'};
 const previewLimit=file.type.startsWith('image/')?15000:previewTimeout(extension);
 if(!previewLimit)return {...NO_CONTENT};
 const directory = await mkdtemp(join(tmpdir(),'owla-convert-'));
 try {
  const input = join(directory,'attachment'+extension);
  if (sourcePath){await copyFile(sourcePath,input);await chmod(input,0o600);}
  else await writeFile(input,new Uint8Array(await file.arrayBuffer()),{mode:0o600});
  if (/^\.(doc|rtf|rtfd|html?)$/.test(extension)) {
   const result = await execute('/usr/bin/textutil',['-convert','txt','-stdout',input],{signal,timeout:60000,maxBuffer:4*1024*1024});
   return {text:bounded(result.stdout)};
  }
  if (file.type.startsWith('image/') || /^\.(heic|heif|tiff?|bmp|gif|avif|png|jpe?g|webp)$/.test(extension)) {
   const output = join(directory,'image.png');
   try {
    await execute('/usr/bin/sips',['-s','format','png','-Z','2048',input,'--out',output],{signal,timeout:60000,maxBuffer:1024*1024});
    return {text:'Image converted locally to PNG.',image:await readFile(output)};
   } catch {signal?.throwIfAborted();}

  }
  await execute('/usr/bin/qlmanage',['-t','-s','2048','-o',directory,input],{signal,timeout:previewLimit,killSignal:'SIGKILL',maxBuffer:1024*1024});
  const preview = (await readdir(directory)).find(name=>name.endsWith('.png'));
  if (preview) return {text:'Quick Look preview only. Other pages and underlying data have not been read.',image:await readFile(join(directory,preview)),notice:'Preview only'};
  return {...NO_CONTENT};
 } catch {
  return {text:'This file was attached, but local conversion could not read its contents. Export it as PDF, text or an image for analysis.',notice:'Content unavailable'};
 } finally {
  await rm(directory,{recursive:true,force:true});
 }
}

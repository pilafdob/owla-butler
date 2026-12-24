// Pure core for image search: license policy, Openverse/Wikimedia response
// mapping, download validation, safe file names and attribution. No Obsidian
// imports and no network here: callers inject fetch, and the view stages files.

export type LicenseId='cc0'|'pdm'|'by'|'by-sa'|'by-nc'|'by-nd'|'by-nc-sa'|'by-nc-nd'|'other';
export type ImageSource='openverse'|'wikimedia';
export type ImageFormat='png'|'jpeg'|'webp'|'gif';

export interface ImageResult{
 id:string;
 source:ImageSource;
 title:string;
 creator:string;
 license:LicenseId;
 licenseUrl:string;
 landingUrl:string;
 width?:number;
 height?:number;
}

export interface ParsedImageSearch{
 results:ImageResult[];
 downloads:Map<string,string>;
}

export type ImageFetch=(url:string,init?:RequestInit)=>Promise<Response>;

export interface ImageSearchOptions{
 includeRestricted?:boolean;
 fetch?:ImageFetch;
 signal?:AbortSignal;
}

export const MAX_IMAGE_RESULTS=12;
const WIKIMEDIA_IMAGE_HOSTS=new Set(['upload.wikimedia.org','thumb.wikimedia.org']);
export const MAX_IMAGE_BYTES=10*1024*1024;

const LICENSE_LABELS:Record<LicenseId,string>={
 cc0:'CC0',
 pdm:'Public domain',
 by:'CC BY',
 'by-sa':'CC BY-SA',
 'by-nc':'CC BY-NC',
 'by-nd':'CC BY-ND',
 'by-nc-sa':'CC BY-NC-SA',
 'by-nc-nd':'CC BY-NC-ND',
 other:'License',
};

/** Map a Creative Commons license path segment (zero, mark, by-sa, ...) to its id. */
function mapLicensePath(path:string):LicenseId|null{
 switch(path){
  case 'zero':return 'cc0';
  case 'mark':return 'pdm';
  case 'by':return 'by';
  case 'by-sa':return 'by-sa';
  case 'by-nc':return 'by-nc';
  case 'by-nd':return 'by-nd';
  case 'by-nc-sa':return 'by-nc-sa';
  case 'by-nc-nd':return 'by-nc-nd';
  default:return null;
 }
}

/** Normalize a license name, code or Creative Commons deed URL to a LicenseId. */
export function normalizeLicense(raw:unknown):LicenseId{
 if(typeof raw!=='string')return 'other';
 const value=raw.trim().toLowerCase();
 if(!value)return 'other';
 if(value.includes('sampling+'))return 'other';
 const urlMatch=value.match(/^https?:\/\/(?:www\.)?creativecommons\.org\/(?:licenses|publicdomain)\/([^/]+)(?:\/\d+(?:\.\d+)?)?\/?(?:[?#].*)?$/);
 if(urlMatch){
  const mapped=mapLicensePath(urlMatch[1]);
  if(mapped)return mapped;
 }
 if(value.includes('public domain mark')||/(^|[\s/])pdm([\s/]|$)/.test(value))return 'pdm';
 if(/^cc0(\s|$)/.test(value)||/(^|[\s/])cc0([\s/]|$)/.test(value))return 'cc0';
 // Most specific combinations first: "by-nc-nd" also contains "by-nd".
 if(value.includes('by-nc-nd'))return 'by-nc-nd';
 if(value.includes('by-nc-sa'))return 'by-nc-sa';
 if(value.includes('by-nd'))return 'by-nd';
 if(value.includes('by-nc'))return 'by-nc';
 if(value.includes('by-sa'))return 'by-sa';
 // Plain attribution only when the text names the license itself: "by", "CC BY 4.0",
 // "cc-by-4.0" or "Attribution 4.0". A loose "by " match would accept "All rights reserved by X".
 if(/^(cc[\s-]?)?by(\s|$|-\d)/.test(value)||/(^|\s)cc[\s-]by(\s|$|-\d)/.test(value)||/^attribution(\s|$)/.test(value))return 'by';
 if(value.includes('public domain'))return 'pdm';
 return 'other';
}

/** Default license policy: public domain/CC0, CC BY and CC BY-SA only. */
export function allowedLicense(id:string,includeRestricted=false):boolean{
 const license=normalizeLicense(id);
 if(license==='other')return false;
 if(license==='cc0'||license==='pdm'||license==='by'||license==='by-sa')return true;
 return includeRestricted&&(license==='by-nc'||license==='by-nd'||license==='by-nc-sa'||license==='by-nc-nd');
}

/** Openverse image search URL. "commercial,modification" excludes NC/ND; "all" is the only server-side value that can return them, and the client filters the rest. */
export function buildOpenverseUrl(query:string,page=1,includeRestricted=false):string{
 const url=new URL('https://api.openverse.org/v1/images/');
 url.searchParams.set('q',query);
 url.searchParams.set('page_size','20');
 url.searchParams.set('license_type',includeRestricted?'all':'commercial,modification');
 url.searchParams.set('mature','false');
 url.searchParams.set('page',String(page));
 return url.toString();
}

/** Wikimedia Commons file-search API URL, scoped to namespace 6 (File) and bitmap files. */
export function buildWikimediaUrl(query:string):string{
 const url=new URL('https://commons.wikimedia.org/w/api.php');
 url.searchParams.set('action','query');
 url.searchParams.set('generator','search');
 url.searchParams.set('gsrnamespace','6');
 url.searchParams.set('gsrsearch',`${query} filetype:bitmap`);
 url.searchParams.set('gsrlimit','20');
 url.searchParams.set('prop','imageinfo');
 url.searchParams.set('iiprop','url|size|mime|extmetadata');
 url.searchParams.set('iiurlwidth','1600');
 url.searchParams.set('format','json');
 url.searchParams.set('origin','*');
 return url.toString();
}

function isRecord(value:unknown):value is Record<string,unknown>{
 return typeof value==='object'&&value!==null&&!Array.isArray(value);
}

function text(value:unknown):string{
 return typeof value==='string'?value:'';
}

function capped(value:string,max:number):string{
 return value.length>max?value.slice(0,max):value;
}

/** A string that is an absolute https URL; returns the original trimmed text. */
function httpsUrl(value:unknown):string|null{
 if(typeof value!=='string')return null;
 const trimmed=value.trim();
 if(!trimmed)return null;
 try{
  return new URL(trimmed).protocol==='https:'?trimmed:null;
 }catch{
  return null;
 }
}

/** An absolute https URL on Wikimedia's upload or thumbnail host (Commons now serves thumbnails from thumb.wikimedia.org). */
function uploadHttpsUrl(value:unknown):string|null{
 const url=httpsUrl(value);
 if(!url)return null;
 try{
  return WIKIMEDIA_IMAGE_HOSTS.has(new URL(url).hostname)?url:null;
 }catch{
  return null;
 }
}

function dimension(value:unknown):number|undefined{
 if(typeof value==='number'&&Number.isFinite(value))return value;
 if(typeof value==='string'&&value.trim()!==''){
  const parsed=Number(value);
  if(Number.isFinite(parsed))return parsed;
 }
 return undefined;
}

/** Strip HTML tags and decode entities without a DOM, then collapse whitespace. */
function htmlToText(value:string):string{
 return value
  .replace(/<[^>]*>/g,' ')
  .replace(/&nbsp;/g,' ')
  .replace(/&lt;/g,'<')
  .replace(/&gt;/g,'>')
  .replace(/&quot;/g,'"')
  .replace(/&#39;/g,"'")
  .replace(/&#x27;/g,"'")
  .replace(/&apos;/g,"'")
  .replace(/&amp;/g,'&')
  .replace(/\s+/g,' ')
  .trim();
}

/** Wikimedia extmetadata values are strings or {value: ...} objects. */
function metadataText(ext:Record<string,unknown>,key:string):string{
 const raw=ext[key];
 if(typeof raw==='string')return raw;
 if(isRecord(raw)){
  if(typeof raw.value==='string')return raw.value;
  if(raw.value!==undefined&&raw.value!==null)return String(raw.value);
 }
 return '';
}

function licenseVersion(value:string):string|undefined{
 // "CC0 1.0" contains a zero that is part of the license name, not a version.
 return value.replace(/cc0/gi,' ').match(/(\d+(?:\.\d+)?)/)?.[1];
}

function defaultLicenseUrl(license:LicenseId,version:string|undefined):string{
 const v=version&&/^\d+(?:\.\d+)?$/.test(version)?version:undefined;
 switch(license){
  case 'cc0':return `https://creativecommons.org/publicdomain/zero/${v??'1.0'}/`;
  case 'pdm':return `https://creativecommons.org/publicdomain/mark/${v??'1.0'}/`;
  case 'by':return `https://creativecommons.org/licenses/by/${v??'4.0'}/`;
  case 'by-sa':return `https://creativecommons.org/licenses/by-sa/${v??'4.0'}/`;
  case 'by-nc':return `https://creativecommons.org/licenses/by-nc/${v??'4.0'}/`;
  case 'by-nd':return `https://creativecommons.org/licenses/by-nd/${v??'4.0'}/`;
  case 'by-nc-sa':return `https://creativecommons.org/licenses/by-nc-sa/${v??'4.0'}/`;
  case 'by-nc-nd':return `https://creativecommons.org/licenses/by-nc-nd/${v??'4.0'}/`;
  default:return '';
 }
}

/** Version from a CC deed URL, but only when the path matches the result's license. */
function licenseVersionFromUrl(licenseUrl:string,license:LicenseId):string{
 try{
  const parts=new URL(licenseUrl).pathname.toLowerCase().split('/').filter(Boolean);
  const index=parts.findIndex(part=>part==='licenses'||part==='publicdomain');
  if(index<0)return '';
  const mapped=mapLicensePath(parts[index+1]??'');
  const version=parts[index+2]??'';
  return mapped===license&&/^\d+(?:\.\d+)?$/.test(version)?version:'';
 }catch{
  return '';
 }
}

function licenseLabel(license:LicenseId,licenseUrl:string):string{
 const version=licenseVersionFromUrl(licenseUrl,license);
 const label=LICENSE_LABELS[license];
 return version?`${label} ${version}`:label;
}

function imageResult(params:{
 id:string;
 source:ImageSource;
 title:string;
 creator:string;
 license:LicenseId;
 licenseUrl:string;
 landingUrl:string;
 width?:number;
 height?:number;
}):ImageResult{
 const {id,source,title,creator,license,licenseUrl,landingUrl,width,height}=params;
 const result:ImageResult={id,source,title,creator,license,licenseUrl,landingUrl};
 if(width!==undefined)result.width=width;
 if(height!==undefined)result.height=height;
 return result;
}

/** The Openverse-hosted copy of an image (full size, compressed), never the third-party origin. */
export function openverseDownloadUrl(id:string):string{
 return `https://api.openverse.org/v1/images/${encodeURIComponent(id)}/thumb/?full_size=true&compressed=true`;
}

/** Parse an Openverse /v1/images response, keeping download URLs out of ImageResult. */
export function parseOpenverse(json:unknown):ParsedImageSearch{
 const downloads=new Map<string,string>();
 const results:ImageResult[]=[];
 const items=Array.isArray(json)?json:isRecord(json)&&Array.isArray(json.results)?json.results:[];
 for(const item of items){
  if(!isRecord(item))continue;
  const rawId=item.id;
  if(typeof rawId!=='string'&&typeof rawId!=='number')continue;
  const rawText=String(rawId);
  // Openverse ids are UUIDs; anything else could reshape the URL built from it.
  if(!/^[A-Za-z0-9-]{1,64}$/.test(rawText))continue;
  const id=`ov:${rawText}`;
  // Require a real https source image, but download through Openverse's own image proxy so
  // the only hosts OWLA contacts are Openverse and Wikimedia (as the privacy notice says).
  if(!httpsUrl(item.url))continue;
  const download=openverseDownloadUrl(rawText);
  const rawLanding=item.foreign_landing_url;
  let landing=httpsUrl(rawLanding);
  if(!landing){
   const present=typeof rawLanding==='string'?rawLanding.trim()!=='':rawLanding!==undefined&&rawLanding!==null;
   if(present)continue;
   landing=`https://openverse.org/image/${rawText}`;
  }
  const license=normalizeLicense(item.license);
  const licenseUrl=httpsUrl(item.license_url)||defaultLicenseUrl(license,licenseVersion(text(item.license_version)));
  const title=capped(text(item.title).trim(),200);
  const creator=capped(text(item.creator).trim(),120);
  results.push(imageResult({
   id,
   source:'openverse',
   title,
   creator,
   license,
   licenseUrl,
   landingUrl:landing,
   width:dimension(item.width),
   height:dimension(item.height),
  }));
  downloads.set(id,download);
 }
 return {results,downloads};
}

interface WikimediaPage{
 key:string;
 value:Record<string,unknown>;
}

function extractPages(json:unknown):WikimediaPage[]{
 if(!isRecord(json))return [];
 const query=isRecord(json.query)?json.query:undefined;
 const pages=query?.pages;
 if(!pages)return [];
 const output:WikimediaPage[]=[];
 if(Array.isArray(pages)){
  pages.forEach((page,index)=>{
   if(isRecord(page))output.push({key:String(page.pageid??index),value:page});
  });
  return output;
 }
 if(isRecord(pages)){
  for(const [key,value] of Object.entries(pages)){
   if(isRecord(value))output.push({key,value});
  }
 }
 return output;
}

/** Parse a Commons generator=search response, preferring the 1600px thumb for downloads. */
export function parseWikimedia(json:unknown):ParsedImageSearch{
 const downloads=new Map<string,string>();
 const results:ImageResult[]=[];
 // The pages arrive keyed by page number; `index` holds the search rank.
 const rank=(page:WikimediaPage)=>dimension(page.value.index)??Infinity;
 const pages=extractPages(json).sort((a,b)=>rank(a)===rank(b)?0:rank(a)-rank(b));
 for(const page of pages){
  const imageinfo=page.value.imageinfo;
  if(!Array.isArray(imageinfo)||imageinfo.length===0||!isRecord(imageinfo[0]))continue;
  const image=imageinfo[0];
  const download=uploadHttpsUrl(image.thumburl)??uploadHttpsUrl(image.url);
  if(!download)continue;
  const pageTitle=text(page.value.title).trim();
  if(!pageTitle)continue;
  const pageId=page.value.pageid!==undefined?String(page.value.pageid):page.key;
  if(!pageId)continue;
  const id=`wm:${pageId}`;
  const ext=isRecord(image.extmetadata)?image.extmetadata:{};
  const title=capped(htmlToText(metadataText(ext,'ObjectName'))||pageTitle,200);
  const creator=capped(htmlToText(metadataText(ext,'Artist')),120);
  const shortLicense=metadataText(ext,'LicenseShortName');
  const licenseField=metadataText(ext,'License');
  const licenseRaw=shortLicense||licenseField;
  let license=normalizeLicense(licenseRaw);
  if(license==='other'&&shortLicense&&normalizeLicense(licenseField)!=='other')license=normalizeLicense(licenseField);
  const licenseUrl=httpsUrl(metadataText(ext,'LicenseUrl'))||defaultLicenseUrl(license,licenseVersion(licenseRaw));
  results.push(imageResult({
   id,
   source:'wikimedia',
   title,
   creator,
   license,
   licenseUrl,
   landingUrl:`https://commons.wikimedia.org/wiki/${encodeURIComponent(pageTitle.replace(/ /g,'_')).replace(/%3A/gi,':')}`,
   width:dimension(image.width),
   height:dimension(image.height),
  }));
  downloads.set(id,download);
 }
 return {results,downloads};
}

/** Identify an image by magic bytes only; SVG, HTML and anything else return null. */
export function sniffImageType(bytes:Uint8Array):ImageFormat|null{
 if(!(bytes instanceof Uint8Array))return null;
 if(bytes.length>=8&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a)return 'png';
 if(bytes.length>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'jpeg';
 if(bytes.length>=6&&bytes[0]===0x47&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x38&&(bytes[4]===0x37||bytes[4]===0x39)&&bytes[5]===0x61)return 'gif';
 if(bytes.length>=12&&bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46&&bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50)return 'webp';
 return null;
}

export interface ValidatedImage{
 ext:string;
 bytes:Uint8Array;
}

/** Validate a downloaded image by magic bytes; Content-Type is advisory only. */
export function validateDownload(bytes:Uint8Array,contentType:string,maxBytes=MAX_IMAGE_BYTES):ValidatedImage{
 void contentType;
 if(!(bytes instanceof Uint8Array)||bytes.length===0)throw new Error('Image download is empty');
 if(bytes.length>maxBytes)throw new Error(`Image download is ${bytes.length} bytes, which exceeds the ${maxBytes} byte limit`);
 const format=sniffImageType(bytes);
 if(!format)throw new Error('Download is not a valid image (expected PNG, JPEG, WebP or GIF)');
 return {ext:format==='jpeg'?'jpg':format,bytes};
}

/** Lowercase slug of a title (max 60 chars, fallback "image") with "-2", "-3" collisions. */
export function safeImageFileName(title:string,ext:string,existing:(name:string)=>boolean):string{
 const slug=text(title).toLowerCase()
  .replace(/[^a-z0-9]+/g,'-')
  .replace(/^-+|-+$/g,'')
  .slice(0,60)
  .replace(/-+$/g,'')||'image';
 // Windows refuses these device names with any extension (con.png, lpt1.jpg).
 const base=/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(slug)?`${slug}-image`:slug;
 const safeExt=/^[a-z0-9]+$/i.test(ext)?ext:'img';
 let candidate=`${base}.${safeExt}`;
 let suffix=2;
 while(existing(candidate)){
  candidate=`${base}-${suffix}.${safeExt}`;
  suffix+=1;
 }
 return candidate;
}

/** Escape every Markdown/HTML-significant ASCII punctuation mark and fold line breaks.
 * Titles and creators come from third parties: unescaped "<img src=...>" would become a
 * remote embed in Obsidian's reading view, and "[[...]]" or "![...](...)" would become links. */
function escapeMarkdownText(value:string):string{
 return value.replace(/\s+/g,' ').trim().replace(/[\\`*_{}[\]()<>#+\-.!|~=&:$%^"']/g,char=>`\\${char}`);
}

/** A URL that is safe inside a Markdown link destination: https only, no spaces, parentheses or angle brackets. */
function markdownUrl(value:string):string{
 try{
  const url=new URL(value);
  if(url.protocol!=='https:')return '';
  return url.href.replace(/[()<> ]/g,char=>`%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0')}`);
 }catch{
  return '';
 }
}

/** One Markdown attribution line; wiki embeds ignore alt text, which is accepted for future use. */
export function attributionLine(result:ImageResult):string{
 const title=escapeMarkdownText(result.title)||'Untitled';
 const creator=escapeMarkdownText(result.creator);
 const license=licenseLabel(result.license,result.licenseUrl);
 const source=result.source==='wikimedia'?'Wikimedia Commons':'Openverse';
 const by=creator?` by ${creator}`:'';
 const landing=markdownUrl(result.landingUrl);
 const licenseUrl=markdownUrl(result.licenseUrl);
 const titlePart=landing?`[${title}](${landing})`:title;
 const licensePart=licenseUrl?`[${license}](${licenseUrl})`:license;
 return `Image: ${titlePart}${by}, ${licensePart}, via ${source}`;
}

/** A wiki embed; alt is unused because wiki embeds have no alt syntax. */
export function embedMarkdown(path:string,alt?:string):string{
 void alt;
 return `![[${path}]]`;
}

function isAbortError(error:unknown):boolean{
 return typeof error==='object'&&error!==null&&'name' in error&&error.name==='AbortError';
}

/** Searches Openverse and Wikimedia Commons together and maps ids to download URLs. */
export class ImageSearchSession{
 private readonly downloads=new Map<string,string>();
 private readonly defaultFetch?:ImageFetch;

 constructor(fetch?:ImageFetch){
  this.defaultFetch=fetch;
 }

 async search(query:string,options:ImageSearchOptions={}):Promise<ImageResult[]>{
  const includeRestricted=options.includeRestricted??false;
  // No global fetch fallback: the plugin passes imageSearchFetch (host allowlist, no redirects, size cap).
  const fetchImpl:ImageFetch|undefined=options.fetch??this.defaultFetch;
  if(!fetchImpl)throw new Error('No image search fetch implementation is available');
  const signal=options.signal;
  const outcomes=await Promise.allSettled([
   this.requestSource('openverse',buildOpenverseUrl(query,1,includeRestricted),fetchImpl,signal),
   this.requestSource('wikimedia',buildWikimediaUrl(query),fetchImpl,signal),
  ]);
  const openverse=outcomes[0];
  const wikimedia=outcomes[1];
  const openverseResults=openverse.status==='fulfilled'?openverse.value.results:[];
  const wikimediaResults=wikimedia.status==='fulfilled'?wikimedia.value.results:[];
  const downloads=new Map<string,string>();
  for(const outcome of outcomes){
   if(outcome.status!=='fulfilled')continue;
   for(const [id,url] of outcome.value.downloads)downloads.set(id,url);
  }
  const rejected=outcomes.filter(outcome=>outcome.status==='rejected');
  if(rejected.length===2&&(signal?.aborted===true||rejected.some(outcome=>isAbortError(outcome.reason)))){
   throw new Error('Image search aborted');
  }
  const interleaved:ImageResult[]=[];
  const total=Math.max(openverseResults.length,wikimediaResults.length);
  for(let index=0;index<total;index+=1){
   if(index<openverseResults.length)interleaved.push(openverseResults[index]);
   if(index<wikimediaResults.length)interleaved.push(wikimediaResults[index]);
  }
  const seen=new Set<string>();
  const results:ImageResult[]=[];
  for(const item of interleaved){
   if(!allowedLicense(item.license,includeRestricted))continue;
   if(seen.has(item.id))continue;
   const url=downloads.get(item.id);
   if(!url)continue;
   seen.add(item.id);
   this.downloads.set(item.id,url);
   results.push(item);
   if(results.length===MAX_IMAGE_RESULTS)break;
  }
  return results;
 }

 private async requestSource(source:ImageSource,url:string,fetchImpl:ImageFetch,signal?:AbortSignal):Promise<ParsedImageSearch>{
  const response=await fetchImpl(url,signal?{signal}:undefined);
  if(!response)throw new Error('Empty image search response');
  const status=typeof response.status==='number'?response.status:0;
  if(response.ok===false||status>=400)throw new Error(`Image search request failed with HTTP ${status||'unknown'}`);
  if(typeof response.json!=='function')throw new Error('Image search response did not return JSON');
  const payload:unknown=await response.json();
  return source==='openverse'?parseOpenverse(payload):parseWikimedia(payload);
 }

 /** Return the download URL for a searched image id, or throw for an unknown id. */
 downloadUrlFor(id:string):string{
  const url=this.downloads.get(id);
  if(url===undefined)throw new Error('Unknown image id');
  return url;
 }
}
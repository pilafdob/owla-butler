// Network access for image search. Every request goes through httpsGet, which
// only talks to the hosts named in IMAGE_HOSTS, follows no redirects, sends no
// cookies, and stops reading as soon as a response is larger than its limit.
import {request as httpsRequest} from 'node:https';
import type {IncomingMessage} from 'node:http';
import {setTimeout as nodeTimeout,clearTimeout as clearNodeTimeout} from 'node:timers';
import type {ImageFetch} from './image-search';

/** The only hosts image search contacts: Openverse's API (search and image proxy) and Wikimedia Commons. */
export const IMAGE_HOSTS=new Set(['api.openverse.org','commons.wikimedia.org','upload.wikimedia.org','thumb.wikimedia.org']);
export const MAX_SEARCH_JSON_BYTES=2*1024*1024;
/** Accept header for image downloads. Openverse refuses (406) some thumbnails unless any type is allowed; the bytes are checked afterwards. */
export const IMAGE_ACCEPT='image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8';
const TIMEOUT_MS=20000;

export interface HttpsResult{status:number;contentType:string;bytes:Uint8Array;}
export interface HttpsOptions{maxBytes:number;signal?:AbortSignal;userAgent:string;accept:string;timeoutMs?:number;}
type Requester=typeof httpsRequest;

/** Validates a URL for image search: https, default port, no credentials, allow-listed host. */
export function imageRequestUrl(raw:string):URL{
 let url:URL;
 try{url=new URL(raw);}catch{throw Error('Image search refused an invalid address.');}
 if(url.protocol!=='https:'||url.username||url.password||(url.port&&url.port!=='443')||!IMAGE_HOSTS.has(url.hostname))throw Error('Image search only contacts Openverse and Wikimedia Commons.');
 return url;
}

/** One GET request with a hard size cap. Redirects are refused, so the host check cannot be bypassed. */
export function httpsGet(raw:string,options:HttpsOptions,requester:Requester=httpsRequest):Promise<HttpsResult>{
 const url=imageRequestUrl(raw);
 return new Promise<HttpsResult>((resolve,reject)=>{
  if(options.signal?.aborted){reject(Error('Stopped.'));return;}
  let settled=false;
  const finish=(error:Error|null,result?:HttpsResult)=>{
   if(settled)return;settled=true;
   clearNodeTimeout(timer);options.signal?.removeEventListener('abort',onAbort);
   if(error)reject(error);else resolve(result as HttpsResult);
  };
  const req=requester(url,{method:'GET',headers:{'User-Agent':options.userAgent,Accept:options.accept,'Accept-Encoding':'identity'}},(res:IncomingMessage)=>{
   const status=res.statusCode??0;
   if(status!==200){res.resume();req.destroy();finish(Error(status>=300&&status<400?'Image search refused a redirect.':'Image search request failed with HTTP '+status+'.'));return;}
   const declared=Number(res.headers['content-length']);
   if(Number.isFinite(declared)&&declared>options.maxBytes){req.destroy();finish(Error('The download is larger than the '+Math.round(options.maxBytes/1048576)+' MB limit.'));return;}
   const chunks:Buffer[]=[];let size=0;
   res.on('data',(chunk:Buffer)=>{
    size+=chunk.length;
    if(size>options.maxBytes){req.destroy();finish(Error('The download is larger than the '+Math.round(options.maxBytes/1048576)+' MB limit.'));return;}
    chunks.push(chunk);
   });
   res.on('end',()=>{
    const joined=Buffer.concat(chunks,size);
    finish(null,{status,contentType:String(res.headers['content-type']??''),bytes:new Uint8Array(joined.buffer,joined.byteOffset,joined.byteLength)});
   });
   res.on('error',error=>finish(error));
  });
  const onAbort=()=>{req.destroy();finish(Error('Stopped.'));};
  const timer=nodeTimeout(()=>{req.destroy();finish(Error('Image search timed out.'));},options.timeoutMs??TIMEOUT_MS);
  options.signal?.addEventListener('abort',onAbort,{once:true});
  req.on('error',error=>finish(error));
  req.end();
 });
}

/** An ImageFetch for ImageSearchSession: JSON only, capped, through httpsGet. */
export function imageSearchFetch(userAgent:string,requester?:Requester):ImageFetch{
 return async (url,init)=>{
  const result=await httpsGet(url,{maxBytes:MAX_SEARCH_JSON_BYTES,signal:init?.signal??undefined,userAgent,accept:'application/json'},requester);
  const text=Buffer.from(result.bytes).toString('utf8');
  return {ok:true,status:result.status,json:async()=>JSON.parse(text) as unknown} as unknown as Response;
 };
}

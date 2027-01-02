/**
 * A private MCP endpoint on 127.0.0.1 that serves OWLA's tools to a provider
 * process over Streamable HTTP, guarded by a random bearer token.
 *
 * Only the tools offered for the current turn are listed or callable. Tool
 * results are vault data and are wrapped in the untrusted-content delimiter.
 */

import {randomBytes,timingSafeEqual} from 'node:crypto';
import {createServer,IncomingMessage,Server,ServerResponse} from 'node:http';
import type {ToolOutput,ToolSpec} from './provider';
import {imageBlock} from './claude';
import {list,record,untrustedToolText} from './validation';

/** Largest request body the endpoint reads, in bytes. */
const MAX_BODY=32*1024*1024;

export class LoopbackMcpServer{
 private server:Server|null=null;
 private port=0;
 private token='';
 private names=new Set<string>();
 private descriptions=new Map<string,string>();
 private schemas=new Map<string,unknown>();
 private handler:((name:string,args:unknown,signal?:AbortSignal)=>Promise<ToolOutput>)|null=null;
 /** Bumped by stop() and clearTools(): a tool that finishes after either must not deliver its result. */
 private generation=0;

 /** @param serverName the name reported to the MCP client. */
 constructor(private readonly serverName:string,private readonly disconnectedMessage:string){}

 get running():boolean{return !!this.server;}
 get url():string{return this.port?'http://127.0.0.1:'+this.port+'/mcp':'';}
 get authorization():string{return this.token?'Bearer '+this.token:'';}

 async start():Promise<void>{
  if(this.server)return;
  const token=randomBytes(24).toString('hex');
  const server=createServer((request,response)=>{this.handle(request,response).catch(()=>{if(!response.headersSent)response.writeHead(500);response.end();});});
  server.headersTimeout=10000;server.requestTimeout=60000;server.maxConnections=32;
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve());});
  const address=server.address();
  this.port=typeof address==='object'&&address?address.port:0;
  this.token=token;
  this.server=server;
 }

 stop():void{
  this.generation++;
  this.clearTools();
  // close() alone waits for held SSE connections; closeAllConnections ends them.
  if(this.server){this.server.close();this.server.closeAllConnections();}
  this.server=null;this.port=0;this.token='';
 }

 setTools(tools:ToolSpec[],handler:((name:string,args:unknown,signal?:AbortSignal)=>Promise<ToolOutput>)|null):void{
  this.names=new Set(tools.map(tool=>tool.name));
  this.descriptions=new Map(tools.map(tool=>[tool.name,tool.description]));
  this.schemas=new Map(tools.map(tool=>[tool.name,tool.inputSchema]));
  this.handler=handler;
 }

 clearTools():void{this.generation++;this.names=new Set();this.descriptions=new Map();this.schemas=new Map();this.handler=null;}

 /** The names of the tools offered right now. */
 get toolNames():ReadonlySet<string>{return this.names;}

 private async handle(request:IncomingMessage,response:ServerResponse):Promise<void>{
  if(request.url!=='/mcp'&&!request.url?.startsWith('/mcp?')){response.writeHead(404,{'content-type':'application/json'});response.end(JSON.stringify({error:'Not found.'}));return;}
  // Constant-time compare: the token guards every OWLA tool on this port.
  const presented=Buffer.from(request.headers.authorization??'');
  const expected=Buffer.from(this.authorization);
  if(!this.token||presented.length!==expected.length||!timingSafeEqual(presented,expected)){response.writeHead(401,{'content-type':'application/json'});response.end(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32000,message:'Unauthorized'}}));return;}
  // The Streamable HTTP client may hold a GET event stream open; stop() ends it.
  if(request.method==='GET'){response.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'});response.write(':\n\n');return;}
  if(request.method==='DELETE'){response.writeHead(200);response.end();return;}
  if(request.method!=='POST'){response.writeHead(405);response.end();return;}
  const parts:string[]=[];let size=0;
  request.setEncoding('utf8');
  for await(const chunk of request as AsyncIterable<string>){size+=Buffer.byteLength(chunk,'utf8');if(size>MAX_BODY){response.writeHead(413);response.end();return;}parts.push(chunk);}
  const invalid=(code:number,message:string)=>{response.writeHead(400,{'content-type':'application/json'});response.end(JSON.stringify({jsonrpc:'2.0',id:null,error:{code,message}}));};
  let body:unknown;try{body=JSON.parse(parts.join(''));}catch{invalid(-32700,'Parse error.');return;}
  // One JSON-RPC message per request, or a batch as an array. An object is
  // never an empty batch: `initialize` and `tools/list` must get a reply.
  const messages=Array.isArray(body)?list(body):[body];
  if(!messages.length){invalid(-32600,'Empty batch.');return;}
  if(messages.some(message=>Array.isArray(message)||typeof message!=='object'||message===null)){invalid(-32600,'Invalid request.');return;}
  const replies:Record<string,unknown>[]=[];
  // A dropped request or an MCP cancellation ends a call that waits for the user.
  const calls=new Set<AbortController>();
  response.once('close',()=>{if(!response.writableEnded)for(const call of calls)call.abort();});
  for(const message of messages){
   if(response.destroyed)return;
   const reply=await this.dispatch(message,calls);
   if(reply!==null)replies.push(reply);
  }
  if(!replies.length){response.writeHead(202);response.end();return;}
  response.writeHead(200,{'content-type':'application/json'});response.end(JSON.stringify(replies.length===1?replies[0]:replies));
 }

 private readonly openCalls=new Map<unknown,AbortController>();

 private async dispatch(message:unknown,calls:Set<AbortController>):Promise<Record<string,unknown>|null>{
  const request=record(message),id=request.id,params=record(request.params);
  const method=typeof request.method==='string'?request.method:'';
  if(method==='initialize')return {jsonrpc:'2.0',id,result:{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:this.serverName,version:'1'}}};
  if(method==='notifications/cancelled')this.openCalls.get(params.requestId)?.abort();
  if(method.startsWith('notifications/'))return null;
  if(method==='ping')return {jsonrpc:'2.0',id,result:{}};
  if(method==='tools/list')return {jsonrpc:'2.0',id,result:{tools:[...this.names].map(name=>({name,description:this.descriptions.get(name)??'',inputSchema:this.schemas.get(name)??{type:'object',properties:{}}}))}};
  if(method==='tools/call'){
   const name=typeof params.name==='string'?params.name:'';
   const handler=this.handler;
   if(!handler||!this.names.has(name))return {jsonrpc:'2.0',id,error:{code:-32602,message:'Tool not offered.'}};
   const generation=this.generation;
   const call=new AbortController();
   calls.add(call);
   if(id!==undefined)this.openCalls.set(id,call);
   try{
    const output=await handler(name,record(params.arguments),call.signal);
    if(generation!==this.generation)return {jsonrpc:'2.0',id,error:{code:-32000,message:this.disconnectedMessage}};
    const text=typeof output==='string'?output:output.text;
    const content:Record<string,unknown>[]=[{type:'text',text:untrustedToolText(text)}];
    const image=typeof output!=='string'?imageBlock(output.imageUrl):null;
    if(image)content.push({type:'image',data:image.data,mimeType:image.mediaType});
    return {jsonrpc:'2.0',id,result:{content,isError:false}};
   }catch(error){
    return {jsonrpc:'2.0',id,result:{content:[{type:'text',text:error instanceof Error?error.message:String(error)}],isError:true}};
   }finally{
    if(this.openCalls.get(id)===call)this.openCalls.delete(id);
   }
  }
  return id!==undefined?{jsonrpc:'2.0',id,error:{code:-32601,message:'Method not found.'}}:null;
 }
}

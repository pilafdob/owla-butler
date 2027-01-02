/**
 * Obsidian Canvas (JSON Canvas 1.0) files: parse, validate, summarise for a
 * model and apply reviewed structural operations. Pure functions; the vault
 * and Obsidian's renderer are handled by the caller.
 * Spec: https://jsoncanvas.org/spec/1.0/
 */
import {isDeepStrictEqual} from 'node:util';
import {record} from './validation';

export type CanvasSide='top'|'right'|'bottom'|'left';
export type CanvasNode={id:string;type:'text'|'file'|'link'|'group';x:number;y:number;width:number;height:number;color?:string;text?:string;file?:string;subpath?:string;url?:string;label?:string;background?:string;backgroundStyle?:string;[key:string]:unknown};
export type CanvasEdge={id:string;fromNode:string;toNode:string;fromSide?:CanvasSide;toSide?:CanvasSide;fromEnd?:'none'|'arrow';toEnd?:'none'|'arrow';color?:string;label?:string;[key:string]:unknown};
export type CanvasData={nodes:CanvasNode[];edges:CanvasEdge[];[key:string]:unknown};

const NODE_TYPES=new Set(['text','file','link','group']);
const SIDES=new Set(['top','right','bottom','left']);
const ENDS=new Set(['none','arrow']);
const COLOR=/^(?:[1-6]|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})$/;
/** Bounds the model-supplied operations payload so a huge argument cannot leak into memory or the next turn. */
export const CANVAS_OPERATIONS_LIMIT=100_000;

/** Parses canvas text. An empty file is an empty canvas, as Obsidian treats it. */
export function parseCanvas(text:string):CanvasData{
 if(!text.trim())return {nodes:[],edges:[]};
 let value:unknown;
 try{value=JSON.parse(text);}catch(error){throw Error('This canvas is not valid JSON: '+(error instanceof Error?error.message:String(error)));}
 const data=record(value);
 if(value===null||typeof value!=='object'||Array.isArray(value))throw Error('A canvas must be a JSON object.');
 const nodes=data.nodes===undefined?[]:data.nodes,edges=data.edges===undefined?[]:data.edges;
 if(!Array.isArray(nodes)||!Array.isArray(edges))throw Error('Canvas nodes and edges must be arrays.');
 return {...data,nodes:nodes as CanvasNode[],edges:edges as CanvasEdge[]};
}

/**
 * Whether two canvas texts hold the same canvas. Obsidian and other programs write the same content with different
 * spacing, and an open canvas fills in the sides of an edge that names none, without saving them.
 */
export function sameCanvas(first:string,second:string):boolean{
 if(first===second)return true;
 try{
  const a=parseCanvas(first),b=parseCanvas(second),others=new Map(b.edges.map(edge=>[edge.id,edge]));
  for(const edge of a.edges){
   const other=others.get(edge.id);
   if(other)for(const side of ['fromSide','toSide'] as const)if(edge[side]===undefined||other[side]===undefined){delete edge[side];delete other[side];}
  }
  return isDeepStrictEqual(a,b);
 }catch{return false;}
}

/** Every rule a canvas must meet; returns problems, empty when valid. */
export function canvasProblems(data:CanvasData):string[]{
 const problems:string[]=[],ids=new Set<string>();
 for(const [index,node] of data.nodes.entries()){
  const at='node '+(typeof node?.id==='string'?node.id:'#'+index);
  if(!node||typeof node!=='object'){problems.push(at+' is not an object');continue;}
  if(typeof node.id!=='string'||!node.id)problems.push(at+' needs a string id');
  else if(ids.has(node.id))problems.push(at+' repeats an id');
  else ids.add(node.id);
  if(!NODE_TYPES.has(node.type))problems.push(at+' has unknown type '+JSON.stringify(node.type));
  for(const key of ['x','y','width','height'] as const)if(typeof node[key]!=='number'||!Number.isFinite(node[key]))problems.push(at+' needs a number '+key);
  if(typeof node.width==='number'&&node.width<=0||typeof node.height==='number'&&node.height<=0)problems.push(at+' needs a positive size');
  if(node.color!==undefined&&(typeof node.color!=='string'||!COLOR.test(node.color)))problems.push(at+' color must be "1"–"6" or a hex colour');
  if(node.type==='text'&&typeof node.text!=='string')problems.push(at+' (text) needs text');
  if(node.type==='file'&&(typeof node.file!=='string'||!node.file))problems.push(at+' (file) needs a file path');
  if(node.type==='link'&&(typeof node.url!=='string'||!/^https?:\/\//i.test(node.url)))problems.push(at+' (link) needs an http(s) url');
  if(node.type==='group'&&node.label!==undefined&&typeof node.label!=='string')problems.push(at+' (group) label must be text');
 }
 const edgeIds=new Set<string>();
 for(const [index,edge] of data.edges.entries()){
  const at='edge '+(typeof edge?.id==='string'?edge.id:'#'+index);
  if(!edge||typeof edge!=='object'){problems.push(at+' is not an object');continue;}
  if(typeof edge.id!=='string'||!edge.id)problems.push(at+' needs a string id');
  else if(edgeIds.has(edge.id)||ids.has(edge.id))problems.push(at+' repeats an id');
  else edgeIds.add(edge.id);
  if(!ids.has(edge.fromNode))problems.push(at+' starts at missing node '+JSON.stringify(edge.fromNode));
  if(!ids.has(edge.toNode))problems.push(at+' ends at missing node '+JSON.stringify(edge.toNode));
  for(const key of ['fromSide','toSide'] as const)if(edge[key]!==undefined&&!SIDES.has(edge[key]))problems.push(at+' '+key+' must be top, right, bottom or left');
  for(const key of ['fromEnd','toEnd'] as const)if(edge[key]!==undefined&&!ENDS.has(edge[key]))problems.push(at+' '+key+' must be none or arrow');
  if(edge.color!==undefined&&(typeof edge.color!=='string'||!COLOR.test(edge.color)))problems.push(at+' color must be "1"–"6" or a hex colour');
  if(edge.label!==undefined&&typeof edge.label!=='string')problems.push(at+' label must be text');
 }
 return problems;
}

const inside=(node:CanvasNode,group:CanvasNode)=>node!==group&&node.x>=group.x&&node.y>=group.y&&node.x+node.width<=group.x+group.width&&node.y+node.height<=group.y+group.height;

/** A model-readable description: every node with its group, every edge with its ends. */
export function summarizeCanvas(data:CanvasData):string{
 // A damaged canvas can hold non-object entries; describe them instead of crashing
 // with an opaque TypeError, so read_canvas still returns something actionable.
 const isNode=(value:unknown):value is CanvasNode=>!!value&&typeof value==='object';
 const groups=data.nodes.filter(node=>isNode(node)&&node.type==='group');
 const byId=new Map(data.nodes.filter(isNode).map(node=>[node.id,node]));
 const name=(node:CanvasNode|undefined)=>!node?'?':node.type==='text'?JSON.stringify((node.text??'').split('\n')[0].slice(0,60)):node.type==='file'?node.file+(node.subpath??''):node.type==='link'?node.url:'group '+JSON.stringify(node.label??'');
 const lines=['Canvas: '+data.nodes.length+' nodes ('+groups.length+' groups), '+data.edges.length+' edges. Coordinates are canvas pixels; x grows right, y grows down.'];
 for(const [index,node] of data.nodes.entries()){
  if(!isNode(node)){lines.push('- invalid node #'+index+' (not an object)');continue;}
  const parents=groups.filter(group=>inside(node,group)).sort((a,b)=>a.width*a.height-b.width*b.height);
  const head='- ['+node.id+'] '+node.type+' at ('+node.x+','+node.y+') '+node.width+'×'+node.height+(node.color?' color '+node.color:'')+(parents.length?' in group '+parents[0].id:'');
  const body=node.type==='text'?'\n  text: '+JSON.stringify(node.text??''):node.type==='file'?'\n  file: '+node.file+(node.subpath??''):node.type==='link'?'\n  url: '+node.url:'\n  label: '+JSON.stringify(node.label??'');
  lines.push(head+body);
 }
 for(const [index,edge] of data.edges.entries()){
  if(!edge||typeof edge!=='object'){lines.push('- invalid edge #'+index+' (not an object)');continue;}
  lines.push('- edge ['+edge.id+'] '+edge.fromNode+(edge.fromSide?'.'+edge.fromSide:'')+' → '+edge.toNode+(edge.toSide?'.'+edge.toSide:'')+' ('+name(byId.get(edge.fromNode))+' → '+name(byId.get(edge.toNode))+')'+(edge.label?' label '+JSON.stringify(edge.label):'')+(edge.toEnd==='none'?' no arrow':'')+(edge.color?' color '+edge.color:''));
 }
 return lines.join('\n');
}

export type CanvasOperation=
 |{op:'add_node';node:Partial<CanvasNode>}
 |{op:'update_node';id:string;changes:Partial<CanvasNode>}
 |{op:'remove_node';id:string}
 |{op:'add_edge';edge:Partial<CanvasEdge>}
 |{op:'update_edge';id:string;changes:Partial<CanvasEdge>}
 |{op:'remove_edge';id:string};

/** A 16-hex-digit id like the ones Obsidian writes, unique within the canvas. */
export function canvasId(taken:Set<string>,random:()=>number=Math.random):string{
 for(let attempt=0;attempt<32;attempt++){const id=Array.from({length:16},()=>Math.floor(random()*16).toString(16)).join('');if(!taken.has(id)){taken.add(id);return id;}}
 // A poor random source cannot loop forever: count up from a fixed prefix instead.
 for(let n=taken.size;;n++){const id=('owla'+n.toString(16)).padEnd(16,'0').slice(0,16);if(!taken.has(id)){taken.add(id);return id;}}
}

/**
 * Applies operations in order and validates the result. Removing a node also
 * removes its edges. Nothing is written; the caller stages the new text.
 */
export function applyCanvasOperations(data:CanvasData,operations:unknown,random:()=>number=Math.random):CanvasData{
 if(!Array.isArray(operations)||!operations.length||operations.length>200)throw Error('Provide between 1 and 200 canvas operations.');
 if(JSON.stringify(operations).length>CANVAS_OPERATIONS_LIMIT)throw Error('The canvas operations are too large. Split them into smaller proposals.');
 const next:CanvasData=structuredClone(data);
 const taken=new Set([...next.nodes.map(node=>node.id),...next.edges.map(edge=>edge.id)]);
 const protectedKeys=new Set(['id']);
 /** null removes a field. Only the fields named here: one that already holds null, written by another plugin, stays. */
 const update=(item:CanvasNode|CanvasEdge,changes:Record<string,unknown>)=>{for(const [key,value] of Object.entries(changes))if(value===null)delete item[key];else item[key]=value;};
 for(const [index,raw] of (operations as unknown[]).entries()){
  const operation=record(raw),at='operation '+(index+1);
  const changes=(value:unknown)=>{const object=record(value);for(const key of Object.keys(object))if(protectedKeys.has(key))throw Error(at+': the id cannot be changed.');return object;};
  if(operation.op==='add_node'){
   const node={...record(operation.node)} as CanvasNode;
   // The id may be given on the operation or on the node, so later operations can refer to it.
   if((typeof node.id!=='string'||!node.id)&&typeof operation.id==='string'&&operation.id)node.id=operation.id;
   if(typeof node.id!=='string'||!node.id)node.id=canvasId(taken,random);
   else if(taken.has(node.id))throw Error(at+': id '+node.id+' already exists.');
   else taken.add(node.id);
   if(node.type==='group'){next.nodes.unshift(node);}else next.nodes.push(node);
  }else if(operation.op==='update_node'){
   const node=next.nodes.find(item=>item.id===operation.id);
   if(!node)throw Error(at+': no node '+JSON.stringify(operation.id)+'.');
   update(node,changes(operation.changes));
  }else if(operation.op==='remove_node'){
   if(!next.nodes.some(item=>item.id===operation.id))throw Error(at+': no node '+JSON.stringify(operation.id)+'.');
   next.nodes=next.nodes.filter(item=>item.id!==operation.id);
   next.edges=next.edges.filter(edge=>edge.fromNode!==operation.id&&edge.toNode!==operation.id);
  }else if(operation.op==='add_edge'){
   const edge={...record(operation.edge)} as CanvasEdge;
   if((typeof edge.id!=='string'||!edge.id)&&typeof operation.id==='string'&&operation.id)edge.id=operation.id;
   if(typeof edge.id!=='string'||!edge.id)edge.id=canvasId(taken,random);
   else if(taken.has(edge.id))throw Error(at+': id '+edge.id+' already exists.');
   else taken.add(edge.id);
   next.edges.push(edge);
  }else if(operation.op==='update_edge'){
   const edge=next.edges.find(item=>item.id===operation.id);
   if(!edge)throw Error(at+': no edge '+JSON.stringify(operation.id)+'.');
   update(edge,changes(operation.changes));
  }else if(operation.op==='remove_edge'){
   if(!next.edges.some(item=>item.id===operation.id))throw Error(at+': no edge '+JSON.stringify(operation.id)+'.');
   next.edges=next.edges.filter(item=>item.id!==operation.id);
  }else throw Error(at+': unknown op '+JSON.stringify(operation.op)+'. Use add_node, update_node, remove_node, add_edge, update_edge or remove_edge.');
 }
 const problems=canvasProblems(next);
 if(problems.length)throw Error('The canvas would be invalid: '+problems.slice(0,8).join('; ')+(problems.length>8?'; …':'')+'.');
 return next;
}

/** Serialises the way Obsidian writes canvas: tab-indented top-level keys with no
 * space after the colon, each node or edge a compact single-line object, and no
 * trailing newline. An untouched file round-trips byte-identically, so a proposal
 * diffs only the changed cards instead of reformatting the whole file. A source
 * that ends with a newline keeps it; a CRLF source (Windows editors, git
 * autocrlf) keeps CRLF endings instead of being reformatted to LF. */
export function serializeCanvas(data:CanvasData,original=''):string{
 // Raw \r\n in a valid canvas can only be line endings: JSON.stringify escapes
 // control characters inside strings. LF sources are unaffected.
 const eol=original.includes('\r\n')?'\r\n':'\n';
 const compact=(value:unknown)=>JSON.stringify(value);
 const array=(items:unknown[])=>items.length?'['+eol+items.map(item=>'\t\t'+compact(item)).join(','+eol)+eol+'\t]':'[]';
 const entries=Object.entries(data).map(([key,value])=>'\t'+JSON.stringify(key)+':'+(Array.isArray(value)?array(value):compact(value)));
 const text='{'+eol+entries.join(','+eol)+eol+'}';
 return original.endsWith('\n')?text+eol:text;
}

/** Card text that Obsidian or a plugin would turn into something else than words: images, embeds, HTML, code blocks, inline queries and templates. */
const ACTIVE_CARD_TEXT=/!\[|<[a-z/!?%]|```|~~~|`[^`\w\s]*[=$]/i;
const asCode=(text:string)=>{const fence='~'.repeat(Math.max(3,...[...text.matchAll(/~+/g)].map(run=>run[0].length))+1);return fence+'text\n'+text+'\n'+fence;};
/**
 * The canvas to draw for a picture. Cards that point to an excluded note are
 * left blank. Cards that are not in the saved canvas have not been accepted
 * yet, so web pages, images and plugin code in them are shown as text.
 */
export function canvasForPicture(data:CanvasData,saved:CanvasData,allowed:(path:string)=>boolean):CanvasData{
 const accepted=new Set(saved.nodes.map(node=>JSON.stringify(node)));
 const shown=(node:CanvasNode):CanvasNode=>{
  const {id,x,y,width,height,color}=node;
  const plain=(text:string):CanvasNode=>({id,type:'text',x,y,width,height,...(color===undefined?{}:{color}),text});
  if(node.type==='file'&&typeof node.file==='string'&&!allowed(node.file))return plain('Not shown: excluded in OWLA settings.');
  if(node.type==='group'&&typeof node.background==='string'&&!allowed(node.background))return {...node,background:undefined};
  if(accepted.has(JSON.stringify(node)))return node;
  if(node.type==='link')return plain(asCode(node.url??''));
  return node.type==='text'&&ACTIVE_CARD_TEXT.test(node.text??'')?plain(asCode(node.text??'')):node;
 };
 return {...data,nodes:data.nodes.map(shown)};
}
/** Whether an embed's link can name one of these excluded files, whatever note it is resolved from. */
export function namesExcluded(link:string,excluded:readonly string[]):boolean{
 let target=link;
 try{target=decodeURI(link);}catch{/* Not an encoded link. */}
 const wanted=target.split(/[#|]/)[0].trim().replace(/^(?:\.{0,2}\/)+/,'').normalize('NFC').toLowerCase();
 if(!wanted)return false;
 return excluded.some(path=>{const file=path.normalize('NFC').toLowerCase();return [file,file.replace(/\.md$/,'')].some(name=>name===wanted||name.endsWith('/'+wanted));});
}

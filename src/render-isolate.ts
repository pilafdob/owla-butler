/**
 * Keeps the text of an untrusted reply away from other plugins while it is
 * rendered. Obsidian hands every rendered text to the Markdown processors of
 * all enabled plugins, and some of those run code or load web content that
 * the text asks for. A reply can be steered by a manipulated note, so its code,
 * math, words and addresses are taken out before the processors run and put
 * back afterwards. The elements stay, so Obsidian still finishes callouts,
 * tables, footnotes and lists.
 *
 * Only the DOM surface below is used, so tests can run it on a small stand-in.
 */
export interface HoldNode {readonly nodeType:number;readonly parentNode:unknown;}
export interface HoldText extends HoldNode {data:string;}
export interface HoldElement extends HoldNode {
 readonly tagName:string;
 readonly parentElement:HoldElement|null;
 readonly childNodes:ArrayLike<HoldNode>;
 readonly classList:{contains(name:string):boolean};
 readonly attributes:ArrayLike<{name:string;value:string}>;
 textContent:string|null;
 setAttribute(name:string,value:string):void;
 removeAttribute(name:string):void;
 contains(node:unknown):boolean;
 replaceWith(node:unknown):void;
}
/** `blocks` and `math` are the elements Obsidian could not finish, because it never saw their text. */
export type Held={blocks:HoldElement[];math:HoldElement[];intact:boolean};

/** Blocks Obsidian draws itself. The rest of a diagram or base starts with a word, a comment or a divider. */
const drawnByObsidian=(el:HoldElement)=>(el.classList.contains('language-mermaid')||el.classList.contains('language-base'))
 &&/^\s*(?:[a-z]|%%|---|#)/i.test(el.textContent??'')&&!(el.textContent??'').includes('<%');
const isText=(node:HoldNode):node is HoldText=>node.nodeType===3;
const isElement=(node:HoldNode):node is HoldElement=>node.nodeType===1;

/** Takes the content out of `root`. The returned function puts it back once. */
export function holdReply(root:HoldElement,placeholder:(block:boolean)=>HoldElement):()=>Held{
 const swapped:{el:HoldElement;stand:HoldElement;kind:'block'|'inline'|'math'}[]=[];
 const texts:{node:HoldText;data:string}[]=[];
 const attributes:{el:HoldElement;name:string;value:string}[]=[];
 const swap=(el:HoldElement,kind:'block'|'inline'|'math')=>{
  const stand=placeholder(kind==='block');
  swapped.push({el,stand,kind});el.replaceWith(stand);
 };
 const walk=(el:HoldElement)=>{
  for(const {name,value} of Array.from(el.attributes))if(value.includes('<%')||value.includes('://')){attributes.push({el,name,value});el.removeAttribute(name);}
  for(const node of Array.from(el.childNodes)){
   if(isText(node)){
    if(!node.data.trim())continue;
    texts.push({node,data:node.data});
    // One letter keeps the writing direction Obsidian works out for a table.
    node.data=/\p{L}/u.exec(node.data)?.[0]??'\u200b';
   }else if(isElement(node)){
    const tag=node.tagName.toLowerCase();
    if(tag==='code'){if(!drawnByObsidian(node))swap(node,'inline');}
    else if(tag==='pre'){
     const code=Array.from(node.childNodes).filter(isElement).find(child=>child.tagName.toLowerCase()==='code');
     if(!code||!drawnByObsidian(code))swap(node,'block');
    }else if(node.classList.contains('math'))swap(node,'math');
    else walk(node);
   }
  }
 };
 walk(root);
 return ()=>{
  // A processor that rebuilt part of the reply dropped the elements that held its text.
  const intact=texts.every(({node})=>root.contains(node))&&swapped.every(({stand})=>root.contains(stand));
  for(const {node,data} of texts)node.data=data;
  for(const {el,name,value} of attributes)el.setAttribute(name,value);
  for(const {el,stand} of swapped)stand.replaceWith(el);
  const of=(kind:string)=>swapped.filter(item=>item.kind===kind).map(item=>item.el);
  return {blocks:of('block'),math:of('math'),intact};
 };
}

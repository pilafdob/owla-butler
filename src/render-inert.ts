import type {App,Component,Plugin} from 'obsidian';
import {MarkdownRenderer,finishRenderMath,loadMathJax,loadPrism,parseYaml,renderMath,setIcon} from 'obsidian';
import {holdReply,type Held} from './render-isolate';
import {baseCanFetch,diagramCanFetch,displayMarkdown,sanitizeRenderedReply} from './render-sanitize';

/** A reply being rendered: how to put its content back, and a finished copy in case a processor took the reply apart. */
type Rendering={release?:()=>Held;copy?:HTMLElement};
/** Replies being rendered right now, by the element they are rendered into. */
const rendering=new WeakMap<HTMLElement,Rendering>();

/**
 * Cleans a reply before Obsidian and other plugins process it. Whatever they
 * draw (a base, a diagram, an embedded note) goes straight into the live page
 * or loads on its own, so cleaning the result afterwards is too late.
 */
function prepareReply(target:HTMLElement):void{
 // displayMarkdown turns embeds into links; raw HTML can still name one.
 for(const embed of Array.from(target.querySelectorAll('.internal-embed'))){
  const name=embed.getAttribute('alt')||embed.textContent||embed.getAttribute('src')||'';
  embed.replaceWith(createSpan({text:name}));
 }
 sanitizeRenderedReply(target);
 // Obsidian takes any code element with the language class, inside a pre or not.
 for(const code of Array.from(target.querySelectorAll('code.language-mermaid, code.language-base'))){
  const source=code.textContent??'';
  if(!(code.classList.contains('language-base')?baseCanFetch(source,parseYaml):diagramCanFetch(source)))continue;
  // A fresh element: Obsidian only draws the one it rendered.
  code.replaceWith(createEl('code',{text:source}));
 }
}

/** Runs before every other Markdown processor and acts on OWLA's own replies only. */
export function registerReplyGuard(plugin:Plugin):void{
 plugin.registerMarkdownPostProcessor(el=>{
  const state=rendering.get(el);
  if(!state)return;
  prepareReply(el);
  state.copy=el.cloneNode(true) as HTMLElement;
  // From here on, other plugins find the structure of the reply but none of its content.
  state.release=holdReply(el,block=>block?createDiv():createSpan());
 },Number.NEGATIVE_INFINITY);
}

/** Adds what Obsidian adds to a code block: highlighting and the copy button. */
async function finishBlocks(blocks:HTMLElement[]):Promise<void>{
 for(const pre of blocks){
  const text=(pre.querySelector('code')??pre).textContent.replace(/\n$/,'');
  const button=pre.createEl('button',{cls:'copy-code-button'});
  const icon=(name:string,color:string,display:string)=>{setIcon(button,name);button.setCssStyles({color,display});};
  setIcon(button,'lucide-copy');
  button.onclick=event=>{
   event.preventDefault();
   const view=button.ownerDocument.defaultView;
   if(!view)return;
   void view.navigator.clipboard.writeText(text).then(()=>{
    icon('lucide-check','var(--text-success)','inline-flex');
    view.setTimeout(()=>icon('lucide-copy','',''),1000);
   },()=>{/* Nothing was copied, so the icon stays. */});
  };
 }
 const codes=blocks.flatMap(pre=>Array.from(pre.querySelectorAll<HTMLElement>('code[class*="language-"]')));
 if(!codes.length)return;
 const prism=await loadPrism() as {highlightElement(el:HTMLElement):void};
 for(const code of codes){prism.highlightElement(code);code.parentElement?.removeAttribute('tabindex');code.addClass('is-loaded');}
}
async function finishMath(elements:HTMLElement[]):Promise<void>{
 if(!elements.length)return;
 await loadMathJax();
 for(const el of elements){
  const source=el.textContent;
  el.empty();
  try{el.appendChild(renderMath(source,el.hasClass('math-block')));}catch{el.appendText(source);}
  el.addClass('is-loaded');
 }
 await finishRenderMath();
}

/**
 * Renders untrusted Markdown into `target` and sanitizes it. `target` must
 * belong to a document without a window (`implementation.createHTMLDocument`):
 * nothing loads or runs there, while in the live page an image starts loading
 * as soon as it is created. Move the result into the page afterwards. Obsidian
 * draws a diagram when its code block becomes visible, so diagrams are still
 * undrawn here. Needs registerReplyGuard, which also keeps the text away from
 * other plugins: whatever they run or load for it would be the reply's doing.
 */
export async function renderInert(app:App,text:string,target:HTMLElement,sourcePath:string,component:Component):Promise<void>{
 const state:Rendering={};
 rendering.set(target,state);
 try{
  const done=MarkdownRenderer.render(app,displayMarkdown(text),target,sourcePath,component);
  // Obsidian waits for each image to load or fail. Neither can happen here, so
  // report the failure for any image a processor added.
  for(const image of Array.from(target.querySelectorAll('img')))image.dispatchEvent(new Event('error'));
  await done;
 }finally{rendering.delete(target);}
 const held=state.release?.();
 if(held){
  let {blocks,math}=held as unknown as {blocks:HTMLElement[];math:HTMLElement[]};
  if(!held.intact){
   target.replaceChildren(...Array.from(state.copy!.childNodes));
   blocks=Array.from(target.querySelectorAll('pre'));math=Array.from(target.querySelectorAll('.math'));
  }
  await finishBlocks(blocks);
  await finishMath(math);
 }
 sanitizeRenderedReply(target);
}

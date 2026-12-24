import type {App,Component,Plugin} from 'obsidian';
import {MarkdownRenderer,parseYaml} from 'obsidian';
import {baseCanFetch,diagramCanFetch,displayMarkdown,sanitizeRenderedReply} from './render-sanitize';

/** Replies being rendered right now, by the element they are rendered into. */
const rendering=new WeakSet<HTMLElement>();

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
 plugin.registerMarkdownPostProcessor(el=>{if(rendering.has(el))prepareReply(el);},Number.NEGATIVE_INFINITY);
}

/**
 * Renders untrusted Markdown into `target` and sanitizes it. `target` must
 * belong to a document without a window (`implementation.createHTMLDocument`):
 * nothing loads or runs there, while in the live page an image starts loading
 * as soon as it is created. Move the result into the page afterwards. Obsidian
 * draws a diagram when its code block becomes visible, so diagrams are still
 * undrawn here. Needs registerReplyGuard.
 */
export async function renderInert(app:App,text:string,target:HTMLElement,sourcePath:string,component:Component):Promise<void>{
 rendering.add(target);
 try{
  const done=MarkdownRenderer.render(app,displayMarkdown(text),target,sourcePath,component);
  // Obsidian waits for each image to load or fail. Neither can happen here, so
  // report the failure for any image a processor added.
  for(const image of Array.from(target.querySelectorAll('img')))image.dispatchEvent(new Event('error'));
  await done;
 }finally{rendering.delete(target);}
 sanitizeRenderedReply(target);
}

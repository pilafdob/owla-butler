import {App,Component,MarkdownRenderer} from 'obsidian';
import {diagramCanFetch,displayMarkdown,sanitizeRenderedReply} from './render-sanitize';

/**
 * Renders untrusted Markdown into `target` and sanitizes it. `target` must
 * belong to a document without a window (`implementation.createHTMLDocument`):
 * nothing loads or runs there, while in the live page an image starts loading
 * as soon as it is created. Move the result into the page afterwards. Obsidian
 * draws a diagram when its code block becomes visible, so diagrams are still
 * undrawn here.
 */
export async function renderInert(app:App,text:string,target:HTMLElement,sourcePath:string,component:Component):Promise<void>{
 const rendering=MarkdownRenderer.render(app,displayMarkdown(text),target,sourcePath,component);
 // Obsidian waits for each image to load or fail. Neither can happen here, so
 // report the failure for the images that are removed below.
 for(const image of Array.from(target.querySelectorAll('img')))image.dispatchEvent(new Event('error'));
 await rendering;
 for(const code of Array.from(target.querySelectorAll('pre > code.language-mermaid'))){
  const source=code.textContent??'';
  if(!diagramCanFetch(source))continue;
  // A fresh block: Obsidian only draws the one it rendered. Before 1.15 that
  // block sits in a frame with a button that draws the diagram.
  const plain=createEl('pre');
  plain.createEl('code',{text:source});
  (code.closest('.mermaid-wrapper')??code.parentElement)?.replaceWith(plain);
 }
 sanitizeRenderedReply(target);
}

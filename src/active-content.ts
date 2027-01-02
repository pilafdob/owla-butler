/**
 * Finds what an edit adds that Obsidian or a plugin would load or run as soon
 * as it is in an open note: images and HTML from the web, plugin code blocks,
 * queries and templates. Such an edit is written only when it is accepted.
 * Doubtful cases count, because holding an edit back loses nothing.
 */
import {canvasForPicture,parseCanvas} from './canvas';
import type {Proposal} from './core';
import {baseCanFetch,diagramCanFetch} from './render-sanitize';

export type ActiveContentHost={
 parseYaml:(text:string)=>unknown;
 /** Languages of code blocks that Obsidian or a plugin draws itself; null when this Obsidian does not tell. */
 blockLanguages:readonly string[]|null;
};

/** An image whose address is not clearly a file in the vault. `![[…]]` always is one. */
const IMAGE=/!\[(?!\[)(?![^\]\n]*\]\((?!\s*<?(?:[a-z][\w+.-]*:|\/\/|\\\\))[^)\n\\&]*\))[^)\n]*\)?/gi;
/** HTML with an attribute, or a tag that is active without one. Web and mail addresses in angle brackets are links. */
const HTML=/<(?!https?:|mailto:|br\s*\/?>)(?:[a-z][\w:-]*[\s/][^>]*=[^>]*|(?:style|script|svg|math|iframe)\b[^>]*)/gi;
/** Maths that sets CSS. */
const MATH_STYLE=/\\style\s*\{[^}\n]*(?:url|image|\\)[^}\n]*\}?/gi;
/** `![a][b]` or `![b]` takes its address from a line elsewhere, `[b]: https://…`. Changing that line changes the image. */
const REFERENCE_IMAGE=/!\[(?!\[)[^\]\n]*\](?!\()/;
const DEFINITION=/^[ \t>]*\[(?!\^)[^\]\n]+\]:\s*<?(?:[a-z][\w+.-]*:|\/\/|[^\s]*[\\&])[^\n]*/gim;
const TEMPLATE=/<%[\s\S]*?(?:%>|$)/g;
/** Inline queries of Dataview, which it calculates in place. */
const INLINE_QUERY=/`\s*\$?=[^`\n]*`/g;
/** Used when Obsidian does not list the code block languages. */
const KNOWN_PLUGIN_BLOCK=/^(?:dataview|dataviewjs|tasks|js-engine|meta-bind.*|templater|tracker|button|run-.*|chart|leaflet)$/;

/** Code blocks at any depth of quotes and lists, with their language and text. */
function* codeBlocks(text:string):Generator<{language:string;source:string}>{
 let open:{mark:string;language:string;lines:string[]}|null=null;
 for(const raw of text.split(/\r?\n/)){
  const line=raw.replace(/^(?:[\s>]|[-*+]\s|\d+[.)]\s)*/,'');
  const fence=/^(`{3,}|~{3,})\s*([^\s`]*)/.exec(line);
  if(open){
   if(fence&&fence[1][0]===open.mark[0]&&fence[1].length>=open.mark.length&&!line.slice(fence[1].length).trim()){yield {language:open.language,source:open.lines.join('\n')};open=null;}
   else open.lines.push(raw);
  }else if(fence)open={mark:fence[1],language:fence[2].toLowerCase(),lines:[]};
 }
 if(open)yield {language:open.language,source:open.lines.join('\n')};
}
function activeParts(text:string,host:ActiveContentHost):string[]{
 const parts=[IMAGE,HTML,TEMPLATE,MATH_STYLE,...(REFERENCE_IMAGE.test(text)?[DEFINITION]:[])].flatMap(pattern=>[...text.matchAll(pattern)].map(match=>match[0]));
 const drawn=(language:string)=>host.blockLanguages?host.blockLanguages.some(item=>item.toLowerCase()===language):KNOWN_PLUGIN_BLOCK.test(language);
 if(drawn('dataview'))parts.push(...[...text.matchAll(INLINE_QUERY)].map(match=>match[0]));
 for(const {language,source} of codeBlocks(text)){
  const active=language==='mermaid'?diagramCanFetch(source):language==='base'?baseCanFetch(source,text=>host.parseYaml(text)):language!=='query'&&drawn(language);
  if(active)parts.push(language+'\n'+source);
 }
 return parts;
}

/** Whether an edit adds or changes active content. Content the file already has does not count. */
export function addsActiveContent({path,before,after}:Pick<Proposal,'path'|'before'|'after'>,host:ActiveContentHost):boolean{
 const name=path.toLowerCase();
 if(name.endsWith('.base'))return baseCanFetch(after,text=>host.parseYaml(text));
 if(name.endsWith('.canvas')){
  try{const next=parseCanvas(after);return JSON.stringify(canvasForPicture(next,parseCanvas(before),()=>true))!==JSON.stringify(next);}catch{return true;}
 }
 const had=new Map<string,number>();
 for(const part of activeParts(before,host))had.set(part,(had.get(part)??0)+1);
 return activeParts(after,host).some(part=>{const count=had.get(part)??0;had.set(part,count-1);return count<1;});
}

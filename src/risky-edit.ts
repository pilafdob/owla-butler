import {lostHeadings} from './note-tools';
import {isExcalidrawNote,isExcalidrawPath} from './excalidraw';

const FRONTMATTER=/^---\r?\n([\s\S]*?)\r?\n?---(?:\r?\n|$)/;
const WIKILINK=/!?\[\[[^\]\n]*\]\]/g;
const MARKDOWN_LINK=/!?\[[^\]\n]*\]\([^)\n]*\)/g;

function nonWhitespaceCount(text:string){
 let count=0;
 for(const char of text)if(!/\s/u.test(char))count++;
 return count;
}

function frontmatterKeys(body:string){
 return new Set([...body.matchAll(/^([^#\s][^:]*?)\s*:/gm)].map(([,key])=>
  key.trim().replace(/^(['"])(.*)\1$/,'$2')));
}

/** Links gone for good: one pointed somewhere else (a repaired link or heading) still links. */
function removedLinks(before:string,after:string){
 const lost=(from:string,to:string)=>removedOccurrences(from,to,WIKILINK)+removedOccurrences(from,to,MARKDOWN_LINK);
 return Math.max(0,lost(before,after)-lost(after,before));
}

function removedOccurrences(before:string,after:string,pattern:RegExp){
 const remaining=new Map<string,number>();
 for(const match of after.matchAll(pattern))remaining.set(match[0],(remaining.get(match[0])??0)+1);
 let removed=0;
 for(const match of before.matchAll(pattern)){
  const count=remaining.get(match[0])??0;
  if(count)remaining.set(match[0],count-1);
  else removed++;
 }
 return removed;
}

function lineRetention(before:string,after:string){
 const lines=after.split(/\r\n|\n|\r/),remaining=new Map<string,number>();
 for(const line of lines)remaining.set(line,(remaining.get(line)??0)+1);
 let kept=0;
 for(const line of before.split(/\r\n|\n|\r/)){
  const count=remaining.get(line)??0;
  if(count){kept++;remaining.set(line,count-1);}
 }
 return {total:before.split(/\r\n|\n|\r/).length,kept};
}

/** Deterministic warnings for edits that remove substantial existing note content. */
export function riskyEditReasons(before:string,after:string,path:string):string[]{
 if(!before||!path.toLowerCase().endsWith('.md')||isExcalidrawPath(path)||isExcalidrawNote(before)||isExcalidrawNote(after))return [];
 const reasons:string[]=[];
 if(after.trim()==='')reasons.push('Empties the note');

 const total=nonWhitespaceCount(before),remaining=nonWhitespaceCount(after),removed=total-remaining;
 if(total&&removed>=400&&removed*100>total*40){
  reasons.push('Removes about '+Math.round(removed/total*100)+'% of the note');
 }

 const beforeFrontmatter=before.match(FRONTMATTER),afterFrontmatter=after.match(FRONTMATTER);
 if(beforeFrontmatter){
  if(!afterFrontmatter)reasons.push('Removes frontmatter');
  else if(!afterFrontmatter[1].trim())reasons.push('Empties frontmatter');
  else{
   const afterKeys=frontmatterKeys(afterFrontmatter[1]);
   const deleted=[...frontmatterKeys(beforeFrontmatter[1])].filter(key=>!afterKeys.has(key));
   if(deleted.length)reasons.push('Removes frontmatter properties: '+deleted.join(', '));
  }
 }

 // A heading replaced by another (a rename) is not a lost section; broken heading links are checked separately.
 const headings=Math.max(0,lostHeadings(before,after).length-lostHeadings(after,before).length);
 if(headings)reasons.push('Removes '+headings+' heading'+(headings===1?'':'s'));

 const links=removedLinks(before,after);
 if(links)reasons.push('Removes '+links+' link'+(links===1?'':'s'));

 const lines=lineRetention(before,after);
 if(lines.total>=10&&lines.kept/lines.total<0.1)reasons.push('Rewrites the whole note');

 return reasons.slice(0,4);
}

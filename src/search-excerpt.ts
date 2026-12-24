import {noteHeadings} from './note-tools';
import {queryWords,wordMatch} from './search';

/** Characters of each top match a vault search returns. */
export const SEARCH_EXCERPT_CHARS=750;
/** `offset` and `heading` are absent when the excerpt is the start of the note. */
export type SearchExcerpt={content:string;offset?:number;heading?:string};

/** Where a stretch of text longer than `max` can be cut: after a line, else after a word, never inside a character. */
function cut(text:string,start:number,max:number):number{
 const limit=start+max,line=text.lastIndexOf('\n',limit-1)+1;
 if(line>start+max/3)return line;
 const space=text.lastIndexOf(' ',limit-1)+1;
 if(space>start+max/3)return space;
 return /[\uDC00-\uDFFF]/.test(text[limit]??'')?limit-1:limit;
}

/**
 * The part of a note that fits the search best. The start of the note is kept
 * when it holds the match as well as any other part does, or when only the
 * name of the note matched.
 */
export function searchExcerpt(text:string,query:string,max=SEARCH_EXCERPT_CHARS):SearchExcerpt{
 if(text.length<=max)return {content:text};
 const headings=noteHeadings(text),pieces:{start:number;end:number;heading:string}[]=[];
 const sections=[{start:0,heading:''},...headings.map(item=>({start:item.start,heading:item.title}))];
 sections.forEach((section,index)=>{
  const end=sections[index+1]?.start??text.length;
  for(let start=section.start;start<end;){
   const stop=end-start<=max?end:cut(text,start,max);
   pieces.push({start,end:stop,heading:section.heading});start=stop;
  }
 });
 const words=[...new Set(queryWords(query))],phrase=query.toLowerCase().trim();
 const match=(from:number,to:number,titles:string)=>{
  const body=text.slice(from,to).toLowerCase(),heading=titles.toLowerCase();
  return {hits:words.map(word=>Math.max(wordMatch(body,word),wordMatch(heading,word)*1.5)),phrase:words.length>1&&body.includes(phrase)};
 };
 const matches=pieces.map(piece=>match(piece.start,piece.end,piece.heading));
 // A word found all over the note says little about which part is meant.
 const weights=words.map((_,i)=>{const found=matches.filter(row=>row.hits[i]>0).length;return found?Math.log(1+pieces.length/found):0;});
 const score=(row:{hits:number[];phrase:boolean})=>row.hits.reduce((sum,hit,i)=>sum+hit*weights[i],0)+(row.phrase?2:0);
 const scores=matches.map(score),best=scores.indexOf(Math.max(...scores));
 const opening=score(match(0,max,headings.filter(item=>item.start<max).map(item=>item.title).join('\n')));
 const {start,heading}=pieces[best];
 const shorten=(from:number)=>text.length-from<=max?text.slice(from):text.slice(from,cut(text,from,max-1)).trimEnd()+'…';
 if(opening>=scores[best])return {content:shorten(0)};
 return {content:shorten(start),offset:start,...(heading?{heading}:{})};
}

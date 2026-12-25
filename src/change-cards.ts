// Presentation helpers for change cards: the state a card label stands for,
// and a compact inline word diff for the review card body. Nothing here reads
// or writes the vault; edits are still validated, staged and applied in main.ts.

import {diffLines,diffWordsWithSpace} from 'diff';

export type CardState='pending'|'applied'|'declined'|'failed'|'stale'|'undone';

export const CARD_STATE_LABEL:Record<CardState,string>={pending:'Pending',applied:'Applied',declined:'Declined',failed:'Failed',stale:'Out of date',undone:'Undone'};

/** The state a change-card status label describes. Pending wording wins over the verb it contains ("Edited · awaiting review"). */
export function cardState(label:string):CardState{
 if(/awaiting|proposed|suggested|review to create/i.test(label))return 'pending';
 if(/undone/i.test(label))return 'undone';
 if(/declined|discarded/i.test(label))return 'declined';
 if(/out of date|changed since|kept as it is/i.test(label))return 'stale';
 if(/blocked|failed|could not/i.test(label))return 'failed';
 return 'applied';
}

export type DiffPart={type:'same'|'add'|'del';text:string};
export type DiffBlock=
 |{kind:'same';text:string}
 |{kind:'gap';lines:number;text:string}
 |{kind:'change';parts:DiffPart[]};
export type WordDiff={blocks:DiffBlock[];added:number;removed:number;truncated:boolean};

/** Unchanged lines kept on each side of a change before the rest collapses. */
const CONTEXT_LINES=2;
/** Above this many characters a changed hunk is shown line by line instead of word by word. */
const WORD_DIFF_LIMIT=20_000;
/** At most this many blocks are built; a longer diff is marked truncated (the full diff view still shows everything). */
const MAX_BLOCKS=400;

const words=(text:string)=>text.match(/[^\s]+/g)?.length??0;

function splitLines(text:string){
 return text.match(/[^\n]*\n|[^\n]+$/g)??[];
}

/** Collapse an unchanged run, keeping a little context next to changes. */
function pushSame(blocks:DiffBlock[],text:string,before:boolean,after:boolean){
 const lines=splitLines(text);
 const head=before?CONTEXT_LINES:0,tail=after?CONTEXT_LINES:0;
 if(lines.length<=head+tail+1){blocks.push({kind:'same',text});return;}
 if(head)blocks.push({kind:'same',text:lines.slice(0,head).join('')});
 const hidden=lines.slice(head,lines.length-tail);
 blocks.push({kind:'gap',lines:hidden.length,text:hidden.join('')});
 if(tail)blocks.push({kind:'same',text:lines.slice(lines.length-tail).join('')});
}

/**
 * An inline diff of two texts: unchanged runs (collapsed to gaps away from
 * changes), and changed hunks as word-level parts. Removed and added counts
 * are in words. Very large hunks fall back to whole-line parts.
 */
export function wordDiff(before:string,after:string):WordDiff{
 const hunks=diffLines(before,after);
 const blocks:DiffBlock[]=[];let added=0,removed=0,truncated=false;
 for(let index=0;index<hunks.length;index++){
  if(blocks.length>=MAX_BLOCKS){truncated=true;break;}
  const hunk=hunks[index];
  if(!hunk.added&&!hunk.removed){
   const prevChanged=index>0,nextChanged=index<hunks.length-1;
   pushSame(blocks,hunk.value,prevChanged,nextChanged);
   continue;
  }
  let oldText='',newText='';
  if(hunk.removed){oldText=hunk.value;if(hunks[index+1]?.added){newText=hunks[index+1].value;index++;}}
  else newText=hunk.value;
  if(oldText&&newText&&oldText.length+newText.length<=WORD_DIFF_LIMIT){
   const parts:DiffPart[]=diffWordsWithSpace(oldText,newText).map(part=>({type:part.added?'add':part.removed?'del':'same',text:part.value}));
   // Count the words that really changed, not every word on a changed line.
   for(const part of parts){if(part.type==='add')added+=words(part.text);else if(part.type==='del')removed+=words(part.text);}
   blocks.push({kind:'change',parts});
  }else{
   removed+=words(oldText);added+=words(newText);
   const parts:DiffPart[]=[];
   if(oldText)parts.push({type:'del',text:oldText});
   if(newText)parts.push({type:'add',text:newText});
   blocks.push({kind:'change',parts});
  }
 }
 return {blocks,added,removed,truncated};
}

/** "+3 −1 words", or "no text changes". */
export function wordCountLabel(diff:Pick<WordDiff,'added'|'removed'>):string{
 if(!diff.added&&!diff.removed)return 'no text changes';
 return '+'+diff.added+' −'+diff.removed+' words';
}

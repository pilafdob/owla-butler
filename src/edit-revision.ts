// What the assistant is told when the user asks for a change to an edit that waits for review.

import type {Proposal} from './core';
import {untrustedToolText} from './validation';

/** Longest original or proposed passage sent along, the size one edit may have. */
const MAX_PASSAGE=24_000;
const shorten=(text:string)=>text.length>MAX_PASSAGE?text.slice(0,MAX_PASSAGE)+'\n[… cut here]':text;

/** The part of the note an edit changes, in whole lines, before and after. */
export function changedPassage({before,after}:Pick<Proposal,'before'|'after'>):{before:string;after:string}{
 const shorter=Math.min(before.length,after.length);
 let start=0;
 while(start<shorter&&before[start]===after[start])start++;
 // lastIndexOf reads a negative position as 0, which would skip a leading line break.
 start=start?before.lastIndexOf('\n',start-1)+1:0;
 let end=0;
 while(end<shorter-start&&before[before.length-1-end]===after[after.length-1-end])end++;
 // Back to the end of a line, so both passages stop at the same line break.
 const line=before.indexOf('\n',before.length-end);
 end=line<0?0:before.length-line;
 return {before:before.slice(start,before.length-end),after:after.slice(start,after.length-end)};
}

/** The waiting edit as context for the turn that replaces it. */
export function revisionContext(edit:Proposal):string{
 const passage=edit.create?{before:'',after:edit.after}:changedPassage(edit);
 const cut=passage.before.length>MAX_PASSAGE||passage.after.length>MAX_PASSAGE;
 return '\nPROPOSAL TO CHANGE: '+JSON.stringify(edit.path)+(edit.create
   ?'\nYou proposed this new note earlier. It has not been created. The request says what the user wants changed about it.'
   :'\nYou proposed this edit earlier. The note has its original text again. The request says what the user wants changed about the edit.')
  +' Stage one complete new version with '+(edit.create
   ?'propose_note for the same path, unless the user asks for another one.'
   :'the same kind of proposal (usually propose_edit): read the note first and match its original text, not the proposed one.')
  +' Keep every part of the proposal the user did not ask to change. If the user only asks a question about it, answer without proposing anything; the earlier version then stays as it was.'
  +(cut?' The passages below are cut because of their length; read the note for the rest.':'')
  +'\n'+untrustedToolText((edit.create?'':'ORIGINAL TEXT:\n'+shorten(passage.before)+'\n\n')+'PROPOSED TEXT:\n'+shorten(passage.after));
}

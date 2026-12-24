/**
 * Finds text an edit adds that the note would not show: comments, HTML that
 * hides its content, and invisible characters. Fixed rules, no model. The card
 * names what it found, because the note itself never would.
 */
import type {Proposal} from './core';
import {isExcalidrawNote,isExcalidrawPath} from './excalidraw';

/** Whatever starts first wins, so a comment sign inside code is code, and a fence inside a comment is hidden. */
const CODE_OR_COMMENT=/(?:^|\n)(?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*(`{3,}|~{3,})[^\n]*(?:\n[\s\S]*?(?:\n[ \t>]*\1[`~]*[ \t]*(?=\n|$)|$)|$)|(?<!`)(`+)(?!`)[^\n]*?(?<!`)\2(?!`)|(%%[\s\S]*?(?:%%|$)|<!--[\s\S]*?(?:-->|$))/g;
/** An opening tag that hides its content, with the text up to the next tag. */
const HIDING_TAG=/<[a-z][\w-]*(?=[\s/])[^>]{0,2000}?(?:\shidden(?=[\s=>/])|display\s*:\s*none|visibility\s*:\s*hidden|(?:opacity|font-size)\s*:\s*0(?!\.?\d*[1-9])|(?<![-\w])color\s*:\s*transparent)[^>]*>[^<]*/gi;
/** Unicode tag characters outside a flag emoji, characters that reverse the reading order, and runs of zero-width characters. One or two are normal in emoji and in several scripts. */
const FLAG=/\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}/gu;
const INVISIBLE=/[\u{E0000}-\u{E007F}]|[\u202D\u202E]|(?:[\u200B-\u200F\u2060-\u2064\uFEFF\uFE00-\uFE0F]|[\u{E0100}-\u{E01EF}]){3,}/gu;

function addsAny(before:string[],after:string[]):boolean{
 const had=new Map<string,number>();
 for(const part of before)had.set(part,(had.get(part)??0)+1);
 return after.some(part=>{const count=had.get(part)??0;had.set(part,count-1);return count<1;});
}
const comments=(text:string)=>[...text.matchAll(CODE_OR_COMMENT)].flatMap(match=>match[3]&&/[\p{L}\p{N}]/u.test(match[3])?[match[3].replace(/\s+/g,' ')]:[]);
const hiding=(text:string)=>[...text.replace(CODE_OR_COMMENT,' ').matchAll(HIDING_TAG)].map(match=>match[0]).filter(part=>/[^\s]/.test(part.slice(part.indexOf('>')+1)));
const invisible=(text:string)=>[...text.replace(FLAG,'').matchAll(INVISIBLE)].map(match=>match[0]);

/** What hidden text an edit adds, in words for its card. Text that was there before does not count. */
export function hiddenAdditions({path,before,after}:Pick<Proposal,'path'|'before'|'after'>):string[]{
 const found:string[]=[];
 // Drawings keep their data in a comment.
 if(path.toLowerCase().endsWith('.md')&&!isExcalidrawPath(path)&&!isExcalidrawNote(before)&&!isExcalidrawNote(after)){
  if(addsAny(comments(before),comments(after)))found.push('a comment');
  if(addsAny(hiding(before),hiding(after)))found.push('HTML that hides text');
 }
 if(addsAny(invisible(before),invisible(after)))found.push('invisible characters');
 return found;
}

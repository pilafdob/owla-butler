const SEARCH_STOP=new Set(['the','a','an','and','about','for','notes','note','in','of','to','find','related','der','die','das','und','über','notizen']);
const escapeRegExp=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
/**
 * Word-boundary term matcher. `includes('graph')` also fires on "paragraph" and
 * `includes('integral')` on unrelated substrings, which pulled off-topic notes
 * (music, English) into vault search. A term only counts at a letter/digit
 * boundary, so "graph" no longer matches "paragraph". Compiled once per query
 * term and cached, because searchScore runs over every vault file.
 */
const termRegexCache=new Map<string,RegExp>();
function termRegex(term:string):RegExp{
 let re=termRegexCache.get(term);
 if(!re){re=new RegExp('(?<![\\p{L}\\p{N}])'+escapeRegExp(term)+'(?![\\p{L}\\p{N}])','giu');if(termRegexCache.size>=512)termRegexCache.clear();termRegexCache.set(term,re);}
 re.lastIndex=0;return re;
}
function termHits(haystack:string,term:string):number{
 if(!term)return 0;const re=termRegex(term);let n=0;while(re.exec(haystack))n++;return n;
}
const WORD_CHAR=/[\p{L}\p{N}]/u;
/**
 * Compound-word fallback for languages like German ("Diagramm" in "Flussdiagramm"):
 * counts occurrences of a 6+ char term inside a strictly longer word (>3 extra chars),
 * so short prefixes like "mal-" in "malfunction" do not match "function".
 */
export function compoundSubwordHits(haystack:string,term:string):number{
 if(term.length<6||!haystack||!haystack.includes(term))return 0;
 let hits=0,idx=0;
 while((idx=haystack.indexOf(term,idx))!==-1){
  let start=idx,end=idx+term.length;
  while(start>0&&WORD_CHAR.test(haystack[start-1]))start--;
  while(end<haystack.length&&WORD_CHAR.test(haystack[end]))end++;
  if(end-start>term.length+3)hits++;
  idx=end;
 }
 return hits;
}
const UMLAUT:Record<string,string>={a:'ä',o:'ö',u:'ü'};
const PLAIN:Record<string,string>={ä:'a',ö:'o',ü:'u'};
const ENDING='(?:e|en|er|ern|es|em|n|nen|s|ens|ed|ing|[\'’]s)?';
const endingCache=new Map<string,RegExp|null>();
/** The part of a word that stays the same when its ending changes; at least four letters. */
function stemOf(term:string):string{
 for(const ending of ['innen','ern','en','er','es','em','ed','e','n','s'])if(term.endsWith(ending)&&term.length-ending.length>=4&&!(ending==='s'&&term.endsWith('ss'))&&!(ending==='n'&&term.endsWith('in')))return ending==='innen'?term.slice(0,-3):term.slice(0,-ending.length);
 return term;
}
/** Changes the last vowel (or the a of "au") the way German umlaut plurals do: Haus, Häuser. */
function swapVowel(word:string,map:Record<string,string>):string|null{
 const at=/(?:[aä]u|[aeiouyäöü])[^aeiouyäöü]*$/.exec(word)?.index??-1;
 return at>=0&&map[word[at]]?word.slice(0,at)+map[word[at]]+word.slice(at+1):null;
}
/**
 * Matches the other common English and German endings of a term (invoice and
 * invoices, Rechnung and Rechnungen, Haus and Häuser). Rules only, no word list,
 * so irregular forms (ran, went) stay unmatched. Null for terms too short to vary.
 */
function endingRegex(term:string):RegExp|null{
 const cached=endingCache.get(term);if(cached!==undefined)return cached;
 const forms:string[]=[];
 if(/^\p{L}{3}$/u.test(term))forms.push(term+(/[sxz]$/.test(term)?'es':'s'));
 else if(/^\p{L}{4,}$/u.test(term)&&term!=='news'){
  if(term.length===4&&term.endsWith('s')&&!term.endsWith('ss'))forms.push(term.slice(0,-1));
  const y=/^(.{3,})(?:y|ies|ied)$/.exec(term),ing=/^(.{3,})ing$/.exec(term);
  if(y)forms.push(y[1]+'(?:y|ies|ied)');
  else if(ing){
   // Not the bare stem: "evening" is not a form of "even". A doubled consonant proves the verb.
   const stem=ing[1],doubled=/([bdgmnprt])\1$/.test(stem);
   forms.push(term+'s');
   if(doubled)forms.push(stem.slice(0,-1)+'s?',stem+'ed');else if(stem.length>=4)forms.push(stem+'(?:e|es|ed)');
  }else{
   const stem=stemOf(term);forms.push(stem+ENDING);
   if(/[^aeiouyäöü][aeiou][bdgmnprt]$/.test(term))forms.push(term+term.slice(-1)+'(?:ed|ing)');
   // Umlaut plurals, in both directions. In Apfel, Garten or Bruder the vowel before the last e changes.
   const swap=(word:string,map:Record<string,string>)=>{const [,head,tail='']=/^(.+?)(e[lnr])?$/.exec(word)!;const changed=swapVowel(head,map);return changed&&changed+tail;};
   if(/[äöü]/.test(term)){const singular=swap(stem,PLAIN);if(singular)forms.push(singular+'(?:e?s)?');}
   else{const plural=swap(term,UMLAUT);if(plural)forms.push(plural+'(?:e|er|en|ern|n)?');}
  }
 }
 const re=forms.length?new RegExp('(?<![\\p{L}\\p{N}])(?:'+forms.join('|')+')(?![\\p{L}\\p{N}])','giu'):null;
 if(endingCache.size>=512)endingCache.clear();endingCache.set(term,re);return re;
}
/** Occurrences of a term with another ending. Callers check for the exact word first. */
export function endingHits(haystack:string,term:string):number{
 const re=endingRegex(term);return re?haystack.match(re)?.length??0:0;
}
/** The words of a query that count, at most eight. */
export function queryWords(query:string):string[]{
 const raw=query.toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0,8);
 const specific=raw.filter(w=>!SEARCH_STOP.has(w));return specific.length?specific:raw;
}
/** How well lower-case text contains a query word: 1 the word itself, less for another ending or a compound part, 0 not at all. */
export function wordMatch(text:string,word:string):number{
 return termHits(text,word)?1:endingHits(text,word)?.7:compoundSubwordHits(text,word)?.4:0;
}
export function searchScore(path:string,text:string,query:string):number{
 const q=query.toLowerCase().trim(),p=path.toLowerCase(),body=text.toLowerCase();
 const words=queryWords(q);
 if(!words.length)return 0;
 // Whole-phrase matches (path or body) are the strongest signal.
 const phrasePath=termHits(p,q),phraseBody=termHits(body,q);
 let score=phrasePath>0?100:0;if(phraseBody>0)score+=15;
 let distinct=0,pathHits=0;
 for(const word of words){
  const ph=termHits(p,word),bh=termHits(body,word);
  if(ph>0){score+=12+Math.min(ph,3)*2;pathHits++;distinct++;}
  else if(bh>0){score+=3+Math.min(bh,4);distinct++;}
  else {
   // Another ending always scores below the same word in the same place, and a compound part below both.
   const pe=endingHits(p,word),be=pe?0:endingHits(body,word);
   if(pe>0){score+=8;pathHits++;distinct++;continue;}
   if(be>0){score+=2.5+Math.min(be,2)*.5;distinct++;continue;}
   const pc=compoundSubwordHits(p,word),bc=compoundSubwordHits(body,word);
   if(pc>0){score+=2.5;distinct++;}
   else if(bc>0){score+=1+Math.min(bc,2)*.5;distinct++;}
  }
 }
 if(score<=0)return 0;
 // Relevance floor: a long query satisfied by a single generic body word is
 // noise (e.g. "function graph derivative integral parabel" matching only
 // "function" in a music-theory note). Require a path/phrase hit, two distinct
 // terms, or a short query where one term is a reasonable match.
 if(words.length>=3&&distinct<2&&pathHits===0&&phrasePath===0&&phraseBody===0)return 0;
 return score+distinct*10;
}

export function lookupText(request:string):string{
 return request.split(/[.!?;\n]+/).filter(clause=>!/\b(?:do not|don't|never|without)\s+(?:\w+\s+){0,3}(?:read|search|find|look|compare)\b/i.test(clause)&&!/\b(?:nicht|keine)\s+(?:\w+\s+){0,3}(?:lesen|suchen|vergleichen)\b/i.test(clause)).join(' ');
}
export function needsLookup(request:string):boolean{return /\b(find|search|look up|read|compare|related|suche|finde|vergleiche|lies)\b/i.test(lookupText(request))||lookupText(request).includes('[[');}

export function standaloneQuestion(prompt:string):boolean{return /^(why|what|how|explain|solve|simplify|calculate)\b/i.test(prompt)&&! /\b(?:my|this|these|open|current|supplied|attached|selected|the)\s+(?:\w+\s+){0,2}(?:note|notes|text|passage|selection|context|author|teacher)\b|\baccording\b/i.test(prompt);}

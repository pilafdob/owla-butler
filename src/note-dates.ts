/**
 * Notes by date, from what Obsidian already holds: file times, file names and
 * properties. A day is a local "YYYY-MM-DD" text, so ranges compare as text and
 * daylight saving cannot move a note into another day.
 */

/** modified and created are the file's own times; note is a date the user wrote. The kinds never stand in for each other. */
export type DateKind='modified'|'created'|'note';
export type DateRange={by:DateKind;from?:string;to?:string};
export type DatedFile={path:string;stat:{mtime:number;ctime:number}};
export type DatedNote={path:string;date:string};

export const NOTE_DATE_PAGE=50;

/** The day as text, or null when the calendar has no such day (2026-02-30). */
function day(year:string|number,month:string|number,date:string|number):string|null{
 const y=Number(year),m=Number(month),d=Number(date),value=new Date(y,m-1,d);
 if(y<1000||value.getFullYear()!==y||value.getMonth()!==m-1||value.getDate()!==d)return null;
 return y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
}
/** The local day of a file time, or null for a missing or zero time. */
export function localDay(ms:number):string|null{
 if(!Number.isFinite(ms)||ms<=0)return null;
 const value=new Date(ms);return day(value.getFullYear(),value.getMonth()+1,value.getDate());
}
/** Today with its weekday, which "last Friday" needs. */
export function todayLine(now=new Date()):string{
 return (localDay(now.getTime())??'')+' ('+now.toLocaleDateString('en-US',{weekday:'long'})+')';
}
/** A date in a note's name: 2026-12-25 (also with . or _), 20261225 or 25.12.2026. */
export function nameDay(path:string):string|null{
 const name=path.slice(path.lastIndexOf('/')+1).replace(/\.md$/i,'');
 for(const match of name.matchAll(/(?<!\d)(?:(\d{4})([-._])(\d{1,2})\2(\d{1,2})|((?:19|20)\d{2})(\d{2})(\d{2})|(\d{1,2})\.(\d{1,2})\.(\d{4}))(?!\d)/g)){
  const [,y,,m,d,y2,m2,d2,d3,m3,y3]=match,found=y?day(y,m,d):y2?day(y2,m2,d2):day(y3,m3,d3);
  if(found)return found;
 }
 return null;
}
/** The date a note states itself: in its name, else in its date or created property. */
export function noteDay(path:string,properties:Record<string,unknown>|null):string|null{
 const named=nameDay(path);if(named||!properties)return named;
 for(const key of ['date','created']){
  const value=Object.entries(properties).find(([name])=>name.toLowerCase()===key)?.[1];
  const match=typeof value==='string'?/^\s*(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(value):null;
  const found=match&&day(match[1],match[2],match[3]);if(found)return found;
 }
 return null;
}

/** The date arguments of search_vault, or null when none is given. Some models fill unused arguments with empty text. */
export function decodeDateRange(args:Record<string,unknown>):DateRange|null{
 const limit=(key:'from'|'to')=>{
  const value=args[key];if(value===undefined||value===null||value==='')return undefined;
  const match=typeof value==='string'?/^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim()):null,found=match&&day(match[1],match[2],match[3]);
  if(!found)throw Error('Give '+key+' as an existing day in the form YYYY-MM-DD.');
  return found;
 };
 const from=limit('from'),to=limit('to'),by=args.dateBy===''||args.dateBy===null?undefined:args.dateBy;
 if(by!==undefined&&by!=='modified'&&by!=='created'&&by!=='note')throw Error('dateBy must be modified, created or note.');
 if(!from&&!to&&!by)return null;
 if(from&&to&&from>to)throw Error('from must not be after to.');
 return {by:by??'modified',...(from?{from}:{}),...(to?{to}:{})};
}

export const inRange=(date:string,{from,to}:DateRange)=>(!from||date>=from)&&(!to||date<=to);

export function fileDay(file:DatedFile,by:DateKind,properties:(path:string)=>Record<string,unknown>|null):string|null{
 return by==='note'?noteDay(file.path,properties(file.path)):localDay(by==='created'?file.stat.ctime:file.stat.mtime);
}

/** Tells the model what the dates mean, because a synced or restored vault can carry the wrong file times. */
export function dateNote(by:DateKind):string{
 return by==='note'
  ?'Dates come from the note name, else from its date or created property. Notes with neither are left out. Tell the user so.'
  :'Dates are when the file was '+(by==='created'?'created':'last saved')+'. Syncing, restoring or copying a vault can reset them. Tell the user which date you used, and say so if many notes share one day.';
}

/** One page of the allowed notes in a range, newest first. pageChars also ends a page early, for a model that gets only the start of a long result. The totals stand before the notes for the same reason. */
export function listByDate(files:readonly DatedFile[],range:DateRange,offset:number,properties:(path:string)=>Record<string,unknown>|null,pageChars=Infinity){
 const time=(file:DatedFile)=>range.by==='note'?0:range.by==='created'?file.stat.ctime:file.stat.mtime;
 let undated=0;const rows:(DatedNote&{time:number})[]=[];
 for(const file of files){
  const date=fileDay(file,range.by,properties);
  if(!date)undated++;else if(inRange(date,range))rows.push({path:file.path,date,time:time(file)});
 }
 rows.sort((a,b)=>a.date===b.date?b.time-a.time||(a.path<b.path?-1:1):a.date<b.date?1:-1);
 const notes:DatedNote[]=[];let chars=0;
 for(const {path,date} of rows.slice(offset,offset+NOTE_DATE_PAGE)){
  chars+=JSON.stringify({path,date}).length+1;
  if(notes.length&&chars>pageChars)break;
  notes.push({path,date});
 }
 const next=offset+notes.length;
 return {...range,total:rows.length,...(next<rows.length?{nextOffset:next}:{}),...(undated?{withoutDate:undated}:{}),note:dateNote(range.by),notes};
}

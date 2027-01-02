// Notes by date: which day a note has, and what search_vault answers for a range.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadMain} from './helpers/load-main';
import {NOTE_DATE_PAGE,decodeDateRange,listByDate,localDay,nameDay,noteDay,todayLine} from '../src/note-dates';
import {ON_DEVICE_TOOL_RESULT} from '../src/siri';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('a date in a note name counts in the usual spellings, and only if the day exists',()=>{
 for(const [name,expected] of [
  ['Daily/2026-12-25.md','2026-12-25'],['2026.3.7 Trip.md','2026-03-07'],['2026_03_07.md','2026-03-07'],['20261225 Call.md','2026-12-25'],
  ['Schularbeit 5.11.2026.md','2026-11-05'],['2026-02-30 then 2026-03-01.md','2026-03-01'],['2024-02-29.md','2024-02-29'],
  ['2026-02-29.md',null],['2026-12.md',null],['Invoice 1202612251.md',null],['Version 1.2.3.md',null],['Order 48151623.md',null],['2026-12-25/Plan.md',null],
 ] as const)assert.equal(nameDay(name),expected,name);
});
test('the name comes before the date property, and date before created',()=>{
 const props={Created:'2026-01-01',date:'2026-02-02T09:00'};
 assert.equal(noteDay('2026-03-03.md',props),'2026-03-03');
 assert.equal(noteDay('Plan.md',props),'2026-02-02');
 assert.equal(noteDay('Plan.md',{Created:'2026-01-01'}),'2026-01-01');
 assert.equal(noteDay('Plan.md',{date:'soon',created:'2026-01-01'}),'2026-01-01');
 for(const date of [null,20260101,['2026-01-01'],'2026-13-01'])assert.equal(noteDay('Plan.md',{date}),null);
 assert.equal(noteDay('Plan.md',null),null);
});
test('file times use the local day, to its last millisecond',()=>{
 assert.equal(localDay(new Date(2026,11,25,0,0,0,0).getTime()),'2026-12-25');
 assert.equal(localDay(new Date(2026,11,25,23,59,59,999).getTime()),'2026-12-25');
 for(const ms of [0,-1,NaN])assert.equal(localDay(ms),null);
 assert.equal(todayLine(new Date(2026,11,25,8)),'2026-12-25 (Friday)');
});
test('unused arguments sent as empty text or null mean no range; wrong ones are refused',()=>{
 for(const args of [{},{from:'',to:'',dateBy:''},{from:null,to:null,dateBy:null}])assert.equal(decodeDateRange(args),null);
 assert.deepEqual(decodeDateRange({from:'2026-12-01'}),{by:'modified',from:'2026-12-01'});
 for(const args of [{from:'2026-02-30'},{to:'last week'},{from:5},{dateBy:'opened'},{from:'2026-12-02',to:'2026-12-01'}])assert.throws(()=>decodeDateRange(args as any),/YYYY-MM-DD|dateBy|after/);
});
test('a long list comes in pages that together hold every note once',()=>{
 const files=Array.from({length:120},(_,i)=>({path:'N'+i+'.md',stat:{ctime:1,mtime:new Date(2026,0,1+i%7,12,i).getTime()}})),seen:string[]=[];
 for(let offset:number|undefined=0;offset!==undefined;){const page=listByDate(files,{by:'modified'},offset,()=>null);assert.equal(page.total,120);assert.ok(page.notes.length<=NOTE_DATE_PAGE);seen.push(...page.notes.map(item=>item.path));offset=page.nextOffset;}
 assert.equal(new Set(seen).size,120);assert.equal(seen.length,120);
});

test('a page for the on-device model fits its result limit and skips no note',()=>{
 const files=Array.from({length:60},(_,i)=>({path:'Projects/A rather long note name, number '+i+'.md',stat:{ctime:1,mtime:new Date(2026,0,1+i%7,12,i).getTime()}})),seen:string[]=[];
 for(let offset:number|undefined=0;offset!==undefined;){const page=listByDate(files,{by:'modified',from:'2026-01-01',to:'2026-12-31'},offset,()=>null,ON_DEVICE_TOOL_RESULT-600);assert.ok(JSON.stringify(page).length<=ON_DEVICE_TOOL_RESULT);assert.ok(page.notes.length);seen.push(...page.notes.map(item=>item.path));offset=page.nextOffset;}
 assert.equal(new Set(seen).size,60);assert.equal(seen.length,60);
 assert.equal(listByDate(files,{by:'modified'},0,()=>null,1).notes.length,1,'a path longer than the page still comes');
});

// A vault with known answers. Today is Friday, 25 December 2026. The Archive notes were restored from a backup on 20 December, which reset their file dates.
const at=(month:number,date:number,hour=12,year=2026)=>new Date(year,month-1,date,hour).getTime();
const restored=at(12,20);
const vault:Record<string,{created:number;modified:number;props?:Record<string,unknown>;text?:string}>={
 'Projects/Garden.md':{created:at(3,2),modified:at(12,24,23),text:'Garden budget and pump'},
 'Projects/Boat.md':{created:at(4,10),modified:at(7,15),text:'Boat budget'},
 'Projects/Solar.md':{created:at(12,21,0),modified:at(12,21,0),text:'Solar panel budget'},
 'Projects/Roof.md':{created:at(1,5,12,2025),modified:at(8,31,23),text:'Roof repair'},
 'Daily/2026-12-18.md':{created:at(12,18),modified:at(12,18),text:'Met Anna about the pump'},
 'Daily/2026-12-22.md':{created:at(12,22),modified:at(12,23),text:'Pump arrived'},
 'Meetings/Anna.md':{created:at(11,3),modified:at(11,3),props:{date:'2026-11-03'},text:'Anna wants a new pump'},
 'Archive/2025-06-01 Holiday.md':{created:restored,modified:restored,text:'Holiday budget'},
 'Archive/Old plan.md':{created:restored,modified:restored,props:{created:'2025-02-10'},text:'Old plan'},
 'Secret/2026-12-24.md':{created:at(12,24),modified:at(12,24),text:'Secret budget'},
};
let view:any,butler:any,scratch:string;
const log={createDiv:()=>({})};
before(async()=>{
 const {Butler,ButlerView,obsidian}=await loadMain();
 scratch=mkdtempSync(join(tmpdir(),'owla-dates-'));const root=join(scratch,'Vault');
 const files=Object.entries(vault).map(([path,item])=>{
  mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),item.text??'');
  const file=new obsidian.TFile(path);file.stat={size:20,ctime:item.created,mtime:item.modified};return file;
 });
 const byPath=new Map<string,any>(files.map(file=>[file.path,file]));
 const app={
  vault:{adapter:new obsidian.FileSystemAdapter(root),getName:()=>'Vault',getMarkdownFiles:()=>files.slice(),getFileByPath:(path:string)=>byPath.get(path)??null,getAbstractFileByPath:(path:string)=>byPath.get(path)??null,
   getFolderByPath:(path:string)=>files.some(file=>file.path.startsWith(path+'/'))?{path}:null,cachedRead:async(file:any)=>vault[file.path].text??''},
  workspace:{getLeavesOfType:()=>[],getActiveViewOfType:()=>null,getActiveFile:()=>null},
  metadataCache:{resolvedLinks:{},unresolvedLinks:{},getFileCache:(file:any)=>({frontmatter:vault[file.path].props})},
 };
 (globalThis as any).window??=new EventTarget();
 butler=new Butler(app,{id:'owla-butler',version:'t'});butler.app=app;butler.prefs.storageRoot=join(scratch,'storage');butler.prefs.excludedFolders='Secret';
 view=new ButlerView({app},butler);view.offeredToolNames=new Set(['search_vault']);
});
after(()=>{if(scratch)rmSync(scratch,{recursive:true,force:true});});
const ask=async(args:Record<string,unknown>)=>JSON.parse(await view.tool('search_vault',args,log,new Map()));

const G='Projects/Garden.md',B='Projects/Boat.md',S='Projects/Solar.md',R='Projects/Roof.md',D18='Daily/2026-12-18.md',D22='Daily/2026-12-22.md',A='Meetings/Anna.md',H='Archive/2025-06-01 Holiday.md',O='Archive/Old plan.md';
const questions:[string,Record<string,unknown>,string[]][]=[
 ['What did I work on this week?',{from:'2026-12-21',to:'2026-12-25'},[G,D22,S]],
 ['What did I change yesterday?',{from:'2026-12-24',to:'2026-12-24'},[G]],
 ['What did I change today?',{from:'2026-12-25'},[]],
 ['Which notes did I touch last?',{dateBy:'modified'},[G,D22,S,H,O,D18,A,R,B]],
 ['Which project notes have I not touched since summer?',{folder:'Projects',to:'2026-08-31'},[R,B]],
 ['Which project notes changed since September?',{folder:'Projects',from:'2026-09-01'},[G,S]],
 ['What did I change in July?',{from:'2026-07-01',to:'2026-07-31'},[B]],
 ['What did I change on 31 August?',{from:'2026-08-31',to:'2026-08-31'},[R]],
 ['Which notes did I start this month?',{from:'2026-12-01',dateBy:'created'},[D22,S,H,O,D18]],
 ['Which project notes did I start in spring?',{folder:'Projects',from:'2026-03-01',to:'2026-05-31',dateBy:'created'},[B,G]],
 ['Which notes did I start last year?',{from:'2025-01-01',to:'2025-12-31',dateBy:'created'},[R]],
 ['Show my daily notes from last week',{from:'2026-12-14',to:'2026-12-20',dateBy:'note'},[D18]],
 ['Which dated notes are from December?',{from:'2026-12-01',to:'2026-12-31',dateBy:'note'},[D22,D18]],
 ['Which meetings were in November?',{from:'2026-11-01',to:'2026-11-30',dateBy:'note'},[A]],
 ['Which restored notes are from 2025?',{from:'2025-01-01',to:'2025-12-31',dateBy:'note'},[H,O]],
 ['What is in the archive by its own dates?',{folder:'Archive',dateBy:'note'},[H,O]],
];
for(const [question,args,expected] of questions)test('list: '+question,async()=>{
 const found=await ask(args);
 assert.deepEqual(found.notes.map((item:any)=>item.path),expected);
 assert.equal(found.total,expected.length);
});
const searches:[string,Record<string,unknown>,string[]][]=[
 ['What did I write about the budget this week?',{query:'budget',from:'2026-12-21'},[G,S]],
 ['Which budget notes are older than autumn?',{query:'budget',to:'2026-08-31'},[B]],
 ['When did I note something about the pump in December?',{query:'pump',from:'2026-12-01',dateBy:'note'},[D18,D22]],
 ['What did Anna say in November?',{query:'Anna',from:'2026-11-01',to:'2026-11-30',dateBy:'note'},[A]],
];
for(const [question,args,expected] of searches)test('search: '+question,async()=>{
 const found=await ask(args);
 assert.deepEqual([...found.matches].sort(),[...expected].sort());
 assert.deepEqual(Object.keys(found.dates.matches).sort(),[...expected].sort());
});

test('the answer names its kind of date, and an excluded note is neither listed nor counted',async()=>{
 const all=await ask({dateBy:'note'});
 assert.equal(all.withoutDate,4,'the project notes');
 assert.match(all.note,/note name/);
 assert.match((await ask({from:'2026-12-20',to:'2026-12-20'})).note,/restoring[\s\S]*reset/);
 assert.ok(!JSON.stringify([all,await ask({from:'2026-12-24'}),await ask({query:'budget',from:'2026-12-24'})]).includes('Secret'));
 await assert.rejects(ask({folder:'Secret',dateBy:'modified'}),/allowed vault folder/);
});
test('a search without dates is unchanged, and no arguments are refused',async()=>{
 const plain=await ask({query:'budget'});
 assert.equal(plain.dates,undefined);assert.deepEqual(await ask({query:'budget',from:'',to:'',dateBy:'',offset:0}),plain);
 await assert.rejects(ask({}),/search query/);await assert.rejects(ask({query:' '}),/search query/);
 await assert.rejects(ask({dateBy:'note',offset:-1}),/offset/);
});
test('a search with only a kind of date keeps notes without one',async()=>{
 const found=await ask({query:'budget',dateBy:'note'});
 assert.deepEqual([...found.matches].sort(),[H,B,G,S].sort());
 assert.equal(found.dates.matches[G],null);assert.equal(found.dates.matches[H],'2025-06-01');
 assert.match((await ask({query:'budget',dateBy:'note',from:'2025-01-01'})).dates.note,/left out/);
});
test('Stop ends a list of notes by date',async()=>{
 const controller=view.controller=new AbortController();controller.abort();
 await assert.rejects(ask({dateBy:'modified'}),/Stopped/);view.controller=null;
});

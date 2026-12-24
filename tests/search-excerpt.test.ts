// A vault search shows the part of a note that matched, not its first lines.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SEARCH_EXCERPT_CHARS,searchExcerpt} from '../src/search-excerpt';
import {loadMain} from './helpers/load-main';

/* eslint-disable @typescript-eslint/no-explicit-any */
const filler=(name:string,lines=14)=>Array.from({length:lines},(_,i)=>`${name} line ${i+1} talks about ordinary matters of the week.`).join('\n');
const long=`---\ntags: [trip]\n---\n# Norway trip\n\n${filler('Intro')}\n\n## Packing\n\n${filler('Packing')}\n\n## Ferry times\n\nThe ferry to Moskenes leaves at 05:45 from Bodø.\n\n${filler('Ferry')}\n\n## Costs\n\n${filler('Costs')}\n`;

test('the excerpt is the section that matches, with the place to read on from',()=>{
 const part=searchExcerpt(long,'Moskenes ferry');
 assert.match(part.content,/05:45/);
 assert.equal(part.heading,'Ferry times');
 assert.equal(part.offset,long.indexOf('## Ferry times'));
 assert.ok(long.startsWith(part.content.slice(0,-1),part.offset),'exact note text');
 assert.ok(part.content.length<=SEARCH_EXCERPT_CHARS);
});
test('another word ending finds its section too',()=>assert.equal(searchExcerpt(long,'cost').heading,'Costs'));
test('the start of the note is kept when it matches as well, or when only the name matched',()=>{
 for(const query of ['Norway trip','Lofoten','week'])assert.deepEqual(Object.keys(searchExcerpt(long,query)),['content'],query);
 assert.ok(searchExcerpt(long,'Lofoten').content.startsWith('---\ntags'));
 assert.deepEqual(searchExcerpt('short note about ferries','ferries'),{content:'short note about ferries'});
});
test('a long paragraph without headings is cut between words, and never inside a character',()=>{
 const text='word '.repeat(600)+'the needle sits here '+'word '.repeat(600),part=searchExcerpt(text,'needle');
 assert.match(part.content,/needle/);assert.equal(part.heading,undefined);
 const emoji='😀'.repeat(900)+' needle '+'😀'.repeat(900),cut=searchExcerpt(emoji,'needle');
 assert.match(cut.content,/needle/);for(const query of ['needle','other'])assert.doesNotThrow(()=>encodeURIComponent(searchExcerpt(emoji,query).content));
});
test('a heading inside code is not a section',()=>{
 const text=filler('Top',20)+'\n\n```sh\n# install needle\nneedle --run\n```\n\n'+filler('End',20);
 assert.match(searchExcerpt(text,'needle').content,/needle/);
 assert.equal(searchExcerpt(text,'needle').heading,undefined);
});
test('search_vault returns the matching part, and a staged note its preview',async()=>{
 const {ButlerView,obsidian}=await loadMain();
 const view=Object.create(ButlerView.prototype) as any,log=new Proxy(function(){} as any,{get:(_t,key)=>key===Symbol.toPrimitive?()=>'':log,apply:()=>log}) as any;
 const file=Object.assign(Object.create(obsidian.TFile.prototype),{path:'Trips/Norway.md',extension:'md',stat:{size:long.length}});
 const read:string[]=[];
 Object.assign(view,{
  offeredToolNames:new Set(['search_vault','read_note']),controller:null,attachmentEpoch:0,closing:false,snapshots:new Map(),replyRenames:[],
  addVaultSource:(label:string)=>{read.push(label);},
  app:{vault:{getMarkdownFiles:()=>[file],cachedRead:async()=>long,getFileByPath:()=>file},workspace:{getLeavesOfType:()=>[]},metadataCache:{getFileCache:()=>null}},
  butler:{prefs:{excludedFolders:''},allowedNote:()=>true,resolvedVaultFolder:()=>null,resolvedVaultFile:()=>file,currentText:async()=>long,activeProvider:'codex'},
 });
 const found=JSON.parse(await view.tool('search_vault',{query:'Moskenes ferry'},log,new Map()));
 assert.deepEqual(found.matches,['Trips/Norway.md']);
 assert.equal(found.sources[0].heading,'Ferry times');
 assert.match(found.sources[0].content,/05:45/);
 const next=String(await view.tool('read_note',{path:'Trips/Norway.md',offset:found.sources[0].offset},log,new Map()));
 assert.match(next,/## Ferry times[\s\S]*05:45/,'read_note continues at the offset');
 const staged=new Map([['Trips/Norway.md',{edit:{path:'Trips/Norway.md',before:long,after:long.replace('05:45','07:10')},reasons:[]}]]);
 assert.match(JSON.parse(await view.tool('search_vault',{query:'Moskenes ferry'},log,staged)).sources[0].content,/^Staged preview[\s\S]*07:10/);
});

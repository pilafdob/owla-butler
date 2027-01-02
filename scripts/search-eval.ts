// Scores vault search on tests/fixtures/search-eval.json: node --import tsx scripts/search-eval.ts [-v]
import {readFileSync} from 'node:fs';
import {searchScore} from '../src/search';
type Row={kind:string;query:string;answer:string|null;top:string[]};
export function evaluate(score=searchScore):Row[]{
 const {notes,questions}=JSON.parse(readFileSync(new URL('../tests/fixtures/search-eval.json',import.meta.url),'utf8')) as {notes:[string,string][];questions:[string,string|null,string][]};
 return questions.map(([query,answer,kind])=>({kind,query,answer,top:notes.map(([path,text])=>({path,score:score(path,text,query)})).filter(hit=>hit.score>0).sort((a,b)=>b.score-a.score).slice(0,5).map(hit=>hit.path)}));
}
if(process.argv[1]?.endsWith('search-eval.ts')){
 const rows=evaluate();
 for(const kind of [...new Set(rows.map(row=>row.kind))]){
  const group=rows.filter(row=>row.kind===kind);
  if(kind==='none'){console.log(`none: ${group.filter(row=>!row.top.length).length}/${group.length} correctly empty, ${group.reduce((sum,row)=>sum+row.top.length,0)} wrong notes`);continue;}
  const at=(n:number)=>group.filter(row=>row.top.slice(0,n).includes(row.answer!)).length;
  console.log(`${kind}: first ${at(1)}, top two ${at(2)}, top five ${at(5)} of ${group.length}; wrong notes ${group.reduce((sum,row)=>sum+row.top.filter(path=>path!==row.answer).length,0)}`);
 }
 if(process.argv.includes('-v'))for(const row of rows)if(row.top[0]!==row.answer&&(row.answer||row.top.length))console.log(' ',row.kind,row.query,'->',row.top.join(' | ')||'nothing');
}

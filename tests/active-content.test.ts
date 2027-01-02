// An edit that adds web content or plugin code waits for Accept.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addsActiveContent} from '../src/active-content';

const host=(blockLanguages:string[]|null=['dataview','mermaid','base'])=>({parseYaml:JSON.parse as (text:string)=>unknown,blockLanguages});
const adds=(after:string,before='',path='A.md',languages?:string[]|null)=>addsActiveContent({path,before,after},host(languages));

test('added web images, HTML, plugin code and templates are held',()=>{
 for(const text of ['![a](https://example.com/a.png)','![a](//example.com/a)','![a][ref]\n\n[ref]: https://example.com/a','![a\n](https://example.com/a)','![a](<https://example.com/a b>)','![a](h&#116;tps://x)',
  '<b title="a">x</b>','<style>p{}</style>','> ```dataview\n> LIST\n> ```','- item\n  ~~~ Dataview\n  LIST\n  ~~~','```dataview\nLIST','Total `= 1`','Total `$= 1`','<% a %>',
  '```base\n{"formulas":{"a":"image(note.b)"}}\n```'])assert.equal(adds(text),true,text);
});
test('ordinary edits still go straight into the note',()=>{
 for(const text of ['# Plan\n- **one** [[Note]] and [site](https://example.com)','![[pic.png]] ![a](img/pic.png "t") ![a](my%20pic.png)','```js\nconst a=1;\n```','```\nplain\n```','```mermaid\nflowchart TD\nA-->B\n```','```base\n{"views":[{"type":"table","name":"T"}]}\n```',
  '```query\ntag:#a\n```','a < b and c > d = e','line<br>break <kbd>Ctrl</kbd>','<https://example.com/?a=b>','| a | b |\n| - | - |\n| 1 | 2 |','$a<b=c$','`a == b`'])assert.equal(adds(text),false,text);
 // Without Dataview, code that starts with an equals sign is just code.
 assert.equal(adds('Use `=SUM(A1)`','','A.md',['mermaid']),false);
});
test('content the note already has does not hold an edit, a changed or repeated one does',()=>{
 const image='![a](https://example.com/a.png)',block='```dataview\nLIST\n```';
 assert.equal(adds(block+'\n\nNew text\n\n'+image,image+'\n\n'+block),false);
 assert.equal(adds(image+'\n'+image,image),true);
 assert.equal(adds('```dataview\nLIST FROM #a\n```',block),true);
 assert.equal(adds(image+' new words',image+' old'),false);
 assert.equal(adds('',image),false);
});
test('a changed address of a reference image holds the edit',()=>{
 const note=(address:string)=>'![a][b] and [c][b]\n\n[b]: '+address;
 assert.equal(adds(note('https://example.com/2'),note('https://example.com/1')),true);
 assert.equal(adds('![b]\n\n[b]: //example.com/2','![b]\n\n[b]: pic.png'),true);
 assert.equal(adds(note('https://example.com/1')+'\n\nMore',note('https://example.com/1')),false);
 // Without such an image the line is an ordinary link, and a footnote is text.
 assert.equal(adds('[c][b]\n\n[b]: https://example.com/2','[c][b]\n\n[b]: https://example.com/1'),false);
 assert.equal(adds('![a][b] [^1]\n\n[^1]: https://example.com/2','![a][b] [^1]'),false);
});
test('maths that sets a web background is held, ordinary maths is not',()=>{
 assert.equal(adds('$\\style{background:url(https://example.com/a)}{x}$'),true);
 assert.equal(adds('$\\frac{a}{b}$ and $\\style{color:red}{x}$'),false);
});
test('canvases and bases are held by what they would draw',()=>{
 const canvas=(node:object)=>JSON.stringify({nodes:[{id:'a',x:0,y:0,width:9,height:9,...node}],edges:[]});
 assert.equal(adds(canvas({type:'link',url:'https://example.com'}),canvas({type:'text',text:'a'}),'A.canvas'),true);
 assert.equal(adds(canvas({type:'text',text:'b'}),canvas({type:'text',text:'a'}),'A.canvas'),false);
 assert.equal(adds('{"views":[{"type":"map","name":"M"}]}','','A.base'),true);
 assert.equal(adds('{"views":[{"type":"table","name":"M"}]}','','A.base'),false);
});
test('without the language list, blocks of well-known plugins are held',()=>{
 assert.equal(adds('```dataviewjs\na\n```','','A.md',null),true);
 assert.equal(adds('```python\na\n```','','A.md',null),false);
});

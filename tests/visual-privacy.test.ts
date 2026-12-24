// Pictures of canvases and checks of bases: nothing loads before it is accepted,
// and excluded notes do not reach the assistant.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canvasForPicture,namesExcluded,type CanvasNode} from '../src/canvas';
import {readsOtherNotes,undrawnBase} from '../src/bases';

const box={x:0,y:0,width:100,height:50};
const allowed=(path:string)=>!path.startsWith('Private/');
const picture=(nodes:CanvasNode[],saved:CanvasNode[]=[])=>canvasForPicture({nodes,edges:[]},{nodes:saved,edges:[]},allowed).nodes;

test('cards of excluded files are blank in a canvas picture, saved or not',()=>{
 const card:CanvasNode={id:'a',type:'file',file:'Private/S.md',...box},open:CanvasNode={id:'b',type:'file',file:'Notes/A.md',...box};
 for(const saved of [[],[card,open]]){
  const [hidden,shown]=picture([card,open],saved);
  assert.equal(hidden.type,'text');assert.doesNotMatch(JSON.stringify(hidden),/Private/);
  assert.deepEqual(shown,open);
 }
 assert.equal(picture([{id:'g',type:'group',background:'Private/x.png',...box}])[0].background,undefined);
});

test('proposed cards that would load or run something are drawn as text; saved cards stay as they are',()=>{
 const active:CanvasNode[]=[
  {id:'1',type:'link',url:'https://example.com/',...box},
  {id:'2',type:'text',text:'![x](https://example.com/x.png)',...box},
  {id:'3',type:'text',text:'<b title="x">x</b>',...box},
  {id:'4',type:'text',text:'```js\ncode\n```',...box},
  {id:'5',type:'text',text:'Total `$= 1`',...box},
  {id:'6',type:'text',text:'~~~~\n![x](y)',...box},
 ];
 for(const node of picture(active)){
  assert.equal(node.type,'text');
  const [first,...rest]=node.text!.split('\n'),fence=/^~+/.exec(first)![0];
  assert.equal(rest.at(-1),fence);
  assert.ok(!rest.slice(0,-1).some(line=>line.startsWith(fence)));
 }
 assert.deepEqual(picture(active,active),active);
 const plain:CanvasNode={id:'7',type:'text',text:'# Plan\n- **one** [[Note]] `code` 3 < 4',...box};
 assert.deepEqual(picture([plain]),[plain]);
});

test('an embed is recognised as excluded by path, name or relative link',()=>{
 const excluded=['Private/My note.md','Private/pic.png'];
 for(const link of ['Private/My note.md','my note','My%20note.md#Part','../Private/My note|x','pic.png'])assert.equal(namesExcluded(link,excluded),true,link);
 for(const link of ['','note','Other','My note 2'])assert.equal(namesExcluded(link,excluded),false,link);
});

test('a base that is only calculated keeps its formulas and filters and draws file names',()=>{
 const base={formulas:{a:'image(note.x)'},filters:'x',views:[{type:'cards',name:'C',image:'formula.a',filters:'y',order:['formula.a']}]};
 assert.deepEqual(JSON.parse(undrawnBase(JSON.stringify(base),JSON.parse as (text:string)=>unknown)),{...base,views:[{type:'table',name:'C',filters:'y',order:['file.name']}]});
 for(const text of ['file("A").name','note.link.asFile()','file.backlinks'])assert.equal(readsOtherNotes(text),true,text);
 for(const text of ['file.name','note.profile','file.hasTag("a")'])assert.equal(readsOtherNotes(text),false,text);
});

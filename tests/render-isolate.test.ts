// While a reply is rendered, other plugins see its structure but not its
// content; afterwards the reply is complete again.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {holdReply,type HoldElement} from '../src/render-isolate';

class Text{readonly nodeType=3;parentNode:El|null=null;constructor(public data:string){}}
class El{
 readonly nodeType=1;parentNode:El|null=null;childNodes:(El|Text)[]=[];private attrs:Map<string,string>;
 constructor(readonly tagName:string,attrs:Record<string,string>={},children:(El|string)[]=[]){
  this.attrs=new Map(Object.entries(attrs));
  for(const child of children){const node=typeof child==='string'?new Text(child):child;node.parentNode=this;this.childNodes.push(node);}
 }
 get parentElement(){return this.parentNode;}
 get attributes(){return [...this.attrs].map(([name,value])=>({name,value}));}
 get classList(){return {contains:(name:string)=>(this.attrs.get('class')??'').split(' ').includes(name)};}
 setAttribute(name:string,value:string){this.attrs.set(name,value);}
 removeAttribute(name:string){this.attrs.delete(name);}
 get textContent():string{return this.childNodes.map(node=>node instanceof Text?node.data:node.textContent).join('');}
 contains(node:unknown):boolean{return node===this||this.childNodes.some(child=>child===node||(child instanceof El&&child.contains(node)));}
 replaceWith(node:El){const list=this.parentNode!.childNodes;list[list.indexOf(this)]=node;node.parentNode=this.parentNode;this.parentNode=null;}
 get html():string{return '<'+this.tagName+this.attributes.map(a=>' '+a.name+'='+a.value).sort().join('')+'>'+this.childNodes.map(node=>node instanceof Text?node.data:node.html).join('')+'</>';}
}
const h=(tag:string,attrs:Record<string,string>={},...children:(El|string)[])=>new El(tag,attrs,children);
const hold=(root:El)=>holdReply(root as unknown as HoldElement,block=>h(block?'div':'span') as unknown as HoldElement);
const reply=()=>h('body',{},
 h('p',{},'Words ',h('strong',{},'bold'),' ',h('code',{},'inline'),h('span',{class:'math'},'a+b'),h('a',{class:'external-link',href:'https://example.com/',title:'t'},'site')),
 h('pre',{},h('code',{class:'language-other'},'block text')),
 h('table',{},h('td',{},'\u0648\u0627\u062d\u062f')),
 h('pre',{},h('code',{class:'language-mermaid'},'flowchart TD\nA-->B')),
 h('pre',{},h('code',{class:'language-mermaid'},'= not a diagram')));

test('only the structure is left while other plugins look at a reply, and all of it comes back',()=>{
 const root=reply(),before=root.html;
 const release=hold(root);
 const seen=root.html;
 for(const text of ['Words','bold','inline','a+b','example.com','site','block text','language-other','not a diagram'])assert.ok(!seen.includes(text),text);
 // The writing direction of a table and Obsidian's own diagrams are still there.
 assert.ok(seen.includes('<td>\u0648</>'));assert.ok(seen.includes('flowchart TD'));assert.ok(seen.includes('title=t'));
 const held=release();
 assert.equal(root.html,before);
 assert.equal(held.intact,true);
 assert.deepEqual(held.blocks.map(el=>el.textContent),['block text','= not a diagram']);
 assert.deepEqual(held.math.map(el=>el.textContent),['a+b']);
});

test('a reply that a plugin took apart is reported, so the copy is used',()=>{
 const root=reply(),release=hold(root);
 (root.childNodes[0] as El).childNodes=[];
 assert.equal(release().intact,false);
});

// Bugs found by reviewing the drawing, attachment, PDF, image search and slash command code.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newExcalidrawFile,parseExcalidraw,serializeExcalidraw,type ExcalidrawElement} from '../src/excalidraw';
import {officeText} from '../src/attachments';
import {parseWikimedia} from '../src/image-search';
import {pdfLink} from '../src/pdf-tools';
import {BUILTIN_SLASH_COMMANDS,expandSlashPrompts} from '../src/slash-commands';

test('the first text in a drawing keeps the comment marker that hides the drawing data',()=>{
 const empty=newExcalidrawFile(),{scene}=parseExcalidraw(empty);
 assert.equal(serializeExcalidraw(empty,scene),empty);
 const text:ExcalidrawElement={id:'abcd1234',type:'text',x:0,y:0,width:10,height:10,text:'Hello'};
 const filled=serializeExcalidraw(empty,{...scene,elements:[text]});
 assert.match(filled,/## Text Elements\nHello \^abcd1234\n\n%%\n## Drawing\n/);
 assert.equal(filled.split('%%').length,empty.split('%%').length);
 // Removing the text again must not eat the marker either.
 const cleared=serializeExcalidraw(filled,scene);
 assert.equal(cleared.split('%%').length,empty.split('%%').length);
 assert.equal(serializeExcalidraw(serializeExcalidraw(cleared,{...scene,elements:[text]}),{...scene,elements:[text]}).split('%%').length,empty.split('%%').length);
});

/** The few DOM members officeText reads, for attribute-and-text XML without entities. */
class El{
 children:El[]=[];own='';
 constructor(readonly localName:string,private attrs:Record<string,string>){}
 get textContent():string{return this.own+this.children.map(child=>child.textContent).join('');}
 getAttribute(name:string){return this.attrs[name]??null;}
 getElementsByTagName(name:string):El[]{return this.children.flatMap(child=>[...(name==='*'||child.localName===name?[child]:[]),...child.getElementsByTagName(name)]);}
 querySelector(){return null;}
 get documentElement(){return this.children[0];}
}
function parseXml(xml:string):Document{
 const root=new El('#document',{}),stack=[root];
 for(const [,close,name,attrs,self,text] of xml.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>|([^<]+)/g)){
  if(text!==undefined){stack[stack.length-1].own+=text;continue;}
  if(close){stack.pop();continue;}
  const el=new El(name,Object.fromEntries([...attrs.matchAll(/(\w+)="([^"]*)"/g)].map(m=>[m[1],m[2]])));
  stack[stack.length-1].children.push(el);if(!self)stack.push(el);
 }
 return root as unknown as Document;
}

test('an empty spreadsheet cell keeps the later cells in their own column',()=>{
 const sheet=(rows:string)=>officeText({'xl/worksheets/sheet1.xml':new TextEncoder().encode('<worksheet><sheetData>'+rows+'</sheetData></worksheet>')},parseXml);
 // Excel leaves empty cells out of the file: B2 is missing here.
 const text=sheet('<row r="1"><c r="A1"><v>1</v></c><c r="B1"><v>2</v></c><c r="C1"><v>3</v></c></row><row r="2"><c r="A2"><v>4</v></c><c r="C2"><v>6</v></c></row><row r="3"><c r="B3"><v>8</v></c></row>');
 assert.equal(text,'[xl/worksheets/sheet1.xml]\n1\t2\t3\n4\t\t6\n\t8');
 // A stray cell far to the right names its column instead of adding thousands of tabs.
 assert.match(sheet('<row r="1"><c r="A1"><v>1</v></c><c r="XFD1"><v>9</v></c></row>'),/\n1\tXFD1: 9$/);
 // Files without cell references are read in order.
 assert.match(sheet('<row><c><v>1</v></c><c><v>2</v></c></row>'),/\n1\t2$/);
});

test('Wikimedia results keep the search order, not the page number order',()=>{
 const page=(pageid:number,index:number)=>({pageid,index,title:'File:'+pageid+'.jpg',imageinfo:[{url:'https://upload.wikimedia.org/'+pageid+'.jpg',extmetadata:{LicenseShortName:{value:'CC0'}}}]});
 const pages={'10':page(10,3),'20':page(20,1),'30':page(30,2)};
 assert.deepEqual(parseWikimedia({query:{pages}}).results.map(result=>result.id),['wm:20','wm:30','wm:10']);
});

test('a PDF link copied from a selection in Obsidian opens its page',()=>{
 assert.deepEqual(pdfLink('[[Folder/Book.pdf#page=12&selection=4,0,5,17|Book, p. 12]]'),{path:'Folder/Book.pdf',page:12});
 assert.deepEqual(pdfLink('[[Book.pdf#page=3&rect=1,2,3,4&color=yellow]]'),{path:'Book.pdf',page:3});
 assert.throws(()=>pdfLink('Book.pdf#page=3x'));
});

test('two slash commands next to each other are both expanded',()=>{
 const [first,second]=BUILTIN_SLASH_COMMANDS.filter(command=>command.prompt&&!/\s$/.test(command.prompt));
 assert.equal(expandSlashPrompts('/'+first.id+' /'+second.id+' please',BUILTIN_SLASH_COMMANDS),first.prompt+' '+second.prompt+' please');
});

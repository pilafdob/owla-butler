import {StateEffect,StateField,EditorState} from '@codemirror/state';
import {Decoration,DecorationSet,EditorView,WidgetType,ViewPlugin} from '@codemirror/view';
import {editorInfoField} from 'obsidian';
import {diffLines} from 'diff';
import type {EditBatch} from './core';

class RemovedText extends WidgetType {
 constructor(private text:string){super();}
 eq(other:RemovedText){return this.text===other.text;}
 toDOM(){const el=createDiv();el.className='owla-editor-removed';el.textContent=this.text;el.setAttribute('aria-label','Removed text');return el;}
 ignoreEvent(){return true;}
}
/**
 * Decorations for a note that shows the proposed text. The editor document
 * always uses `\n` (CodeMirror normalises line endings on load), so a Windows
 * CRLF note is compared and diffed with its endings normalised: otherwise the
 * document never equals the proposal (no highlights at all) and every range
 * would sit as many characters off as there are `\r`s before it. LF notes are
 * unchanged by the normalisation.
 */
export function diffDecorations(docText:string,before:string,after:string):DecorationSet{
 if(before.length+after.length>200000)return Decoration.none;
 const b=before.replace(/\r\n?|\n/g,'\n'),a=after.replace(/\r\n?|\n/g,'\n');
 if(docText!==a)return Decoration.none;
 const ranges=[];
 let offset=0;
 for(const part of diffLines(b,a)){
  if(part.removed){ranges.push(Decoration.widget({widget:new RemovedText(part.value),block:true,side:-1}).range(offset));}
  else {
   if(part.added && part.value.length) {
    // One line decoration per added line, so the block is full width and even
    // like the removed block, instead of ragged highlights hugging the text.
    const end=offset+part.value.length-(part.value.endsWith('\n')?1:0);
    const starts=[offset];
    for(let index=a.indexOf('\n',offset);index>=0&&index<end;index=a.indexOf('\n',index+1))starts.push(index+1);
    starts.forEach((start,index)=>{
     const edge=(index===0?' owla-editor-added-first':'')+(index===starts.length-1?' owla-editor-added-last':'');
     ranges.push(Decoration.line({class:'owla-editor-added'+edge,attributes:{'aria-label':'Added text'}}).range(start));
    });
   }
   offset+=part.value.length;
  }
 }
 return Decoration.set(ranges,true);
}
export function editorDiff(getState:()=>{enabled:boolean;pending:readonly EditBatch[]}) {
 const refresh=StateEffect.define<null>();
 const decorations=(state:EditorState):DecorationSet=>{
  const {enabled,pending}=getState();
  if(!enabled)return Decoration.none;
  const path=state.field(editorInfoField,false)?.file?.path;
  const batch=pending.find(item=>item.edit.path===path);
  if(!batch)return Decoration.none;
  return diffDecorations(state.doc.toString(),batch.edit.before,batch.edit.after);
 };
 const field=StateField.define<DecorationSet>({
  create:decorations,
  update(value,transaction){return transaction.docChanged || transaction.effects.some(effect=>effect.is(refresh))?decorations(transaction.state):value;},
  provide:field=>EditorView.decorations.from(field)
 });
 const updates=ViewPlugin.fromClass(class {
  private listener=()=>this.view.dispatch({effects:refresh.of(null)});
  constructor(private view:EditorView){window.addEventListener('owla-diff-refresh',this.listener);this.markBlocks();}
  update(){this.markBlocks();}
  /** Live Preview draws callouts, tables and embeds as block widgets, which line
   *  decorations do not reach. Mark the widgets that start on an added line. */
  private markBlocks(){
   this.view.requestMeasure({key:this,read:view=>{
    const added=new Set<number>();
    // A measure queued before the plugin was unloaded runs after its field is gone.
    const cursor=(view.state.field(field,false)??Decoration.none).iter();
    for(;cursor.value;cursor.next()){const spec=cursor.value.spec as {class?:unknown};if(typeof spec.class==="string"&&spec.class.startsWith("owla-editor-added"))added.add(cursor.from);}
    return [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-embed-block')].map(el=>{
     let on=false;
     try{const pos=view.posAtDOM(el);on=added.has(view.state.doc.lineAt(pos).from);}catch{/* Detached widget. */}
     return {el,on};
    });
   },write:blocks=>{for(const {el,on} of blocks)el.toggleClass('owla-editor-added-block',on);}});
  }
  destroy(){window.removeEventListener('owla-diff-refresh',this.listener);}
 });
 return [field,updates];
}
export function refreshEditorDiff(){window.dispatchEvent(new Event('owla-diff-refresh'));}

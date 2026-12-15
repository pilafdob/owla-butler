import {EditorState,StateEffect,StateField} from '@codemirror/state';
import {Decoration,DecorationSet,EditorView,ViewPlugin,ViewUpdate,WidgetType} from '@codemirror/view';
import {editorInfoField} from 'obsidian';
import {diffLines} from 'diff';
import type {EditBatch} from './core';

const limit=200_000;
const refreshEvent='owla-live-preview';
type Preview=Pick<EditBatch['edit'],'path'|'before'|'after'>;
type PreviewRange={from:number;kind:'added'|'removed';text:string;delay:number|null};

/** All offsets are in the unmodified CodeMirror document. A null delay means
 * the line already appeared in the previous preview and must stay settled. */
export function previewRanges(docText:string,before:string,after:string,previous:readonly PreviewRange[]=[]):PreviewRange[]{
 if(before.length+after.length>limit)return [];
 const original=before.replace(/\r\n?/g,'\n');
 if(docText!==original)return [];
 const ranges:PreviewRange[]=[];
 const removed=new Set(previous.filter(line=>line.kind==='removed').map(line=>line.from));
 let offset=0,delay=0,old=0;
 // An adjacent edit can merge two changes into one. Match added lines within
 // the replaced source span, consuming duplicates once, even if its end moved.
 let start=0;
 for(const part of diffLines(original,after.replace(/\r\n?/g,'\n'))){
  if(!part.added&&!part.removed){offset+=part.value.length;start=offset;continue;}
  const seen=new Map<string,number>();
  if(part.added){
   while(old<previous.length&&previous[old].from<=offset){
    const line=previous[old++];
    if(line.kind==='added'&&line.from>=start)seen.set(line.text,(seen.get(line.text)??0)+1);
   }
  }
  for(const text of part.value.split(/(?<=\n)/)){
   const count=seen.get(text)??0;
   const known=part.removed?removed.has(offset):count>0;
   if(count)seen.set(text,count-1);
   ranges.push({from:offset,kind:part.removed?'removed':'added',text,delay:known?null:delay});
   if(!known)delay+=60;
   if(part.removed)offset+=text.length;
  }
  if(part.added)start=offset;
 }
 return ranges;
}

/** One store per chat view. No previews or editor references are persisted. */
export class LivePreviews {
 private readonly notes=new Map<string,Preview>();
 constructor(private allowed:(path:string)=>boolean){}
 get(path:string){return this.notes.get(path);}
 publish({edit,deferred}:EditBatch){
  const {path,before,after}=edit;
  if(edit.create||deferred||before.length+after.length>limit||!this.allowed(path)){
   this.drop(path);
   return;
  }
  this.notes.set(path,{path,before,after});
  this.refresh();
 }
 drop(path:string){
  if(this.notes.delete(path))this.refresh();
 }
 clear(){
  if(!this.notes.size)return;
  this.notes.clear();
  this.refresh();
 }
 private refresh(){window.dispatchEvent(new Event(refreshEvent));}
}

class AddedLine extends WidgetType {
 constructor(private text:string,private delay:number|null){super();}
 eq(other:AddedLine){return this.text===other.text&&this.delay===other.delay;}
 toDOM(view:EditorView){
  const el=view.dom.ownerDocument.createElement('div');
  el.className='owla-live-added';
  el.setAttribute('aria-label','Proposed addition');
  el.textContent=this.text.replace(/\n$/,'');
  if(this.delay!==null){
   el.addClass('owla-live-new');
   el.setCssProps({'--owla-live-delay':this.delay+'ms'});
  }
  return el;
 }
}

function decorate(ranges:PreviewRange[],doc:string){
 return Decoration.set(ranges.map(({from,kind,text,delay})=>{
  if(kind==='removed')return Decoration.line({
   class:'owla-live-removed'+(delay===null?'':' owla-live-new'),
   attributes:delay===null?{}:{style:'--owla-live-delay:'+delay+'ms'}
  }).range(from);
  // A replacement ending on an unterminated last line belongs below it.
  const side=from===doc.length&&from>0&&!doc.endsWith('\n')?1:-1;
  return Decoration.widget({widget:new AddedLine(text,delay),block:true,side}).range(from);
 }),true);
}

type Display={preview?:Preview;ranges:PreviewRange[];decorations:DecorationSet};
const empty:Display={ranges:[],decorations:Decoration.none};

export function livePreview(getStore:()=>LivePreviews|undefined){
 const refresh=StateEffect.define<null>();
 const pathOf=(state:EditorState)=>state.field(editorInfoField,false)?.file?.path;
 const display=(state:EditorState,last:Display=empty):Display=>{
  const path=pathOf(state);
  const preview=path?getStore()?.get(path):undefined;
  if(!preview)return empty;
  if(last.preview===preview)return last;
  const doc=state.doc.toString();
  const previous=last.preview?.path===preview.path&&last.preview.before===preview.before?last.ranges:[];
  const ranges=previewRanges(doc,preview.before,preview.after,previous);
  return {preview,ranges,decorations:decorate(ranges,doc)};
 };
 const field=StateField.define<Display>({
  create:state=>display(state),
  update(last,tr){
   if(tr.docChanged&&last.preview&&last.preview.path===pathOf(tr.state))return empty;
   if(tr.docChanged||tr.effects.some(effect=>effect.is(refresh))||last.preview&&last.preview.path!==pathOf(tr.state))return display(tr.state,last);
   return last;
  },
  provide:field=>EditorView.decorations.from(field,value=>value.decorations)
 });
 const updates=ViewPlugin.fromClass(class {
  private listener=()=>this.view.dispatch({effects:refresh.of(null)});
  constructor(private view:EditorView){
   window.addEventListener(refreshEvent,this.listener);
   this.check(view.state.field(field));
  }
  update(update:ViewUpdate){
   const last=update.startState.field(field),next=update.state.field(field);
   if(update.docChanged&&last.preview&&pathOf(update.state)===last.preview.path)this.discard(last.preview);
   else if(next!==last)this.check(next);
  }
  private check({preview,ranges}:Display){
   if(preview&&!ranges.length)this.discard(preview);
  }
  private discard(preview:Preview){
   // Refresh sibling editors only after CodeMirror finishes this update.
   queueMicrotask(()=>{
    const store=getStore();
    if(store?.get(preview.path)===preview)store.drop(preview.path);
   });
  }
  destroy(){window.removeEventListener(refreshEvent,this.listener);}
 });
 return [field,updates];
}

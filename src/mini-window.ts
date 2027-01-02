import {randomUUID} from 'node:crypto';
import {Component,MarkdownView,setIcon,type WorkspaceLeaf} from 'obsidian';
import {Announcer,focusLost} from './announcer';
import {formatElapsedLabel} from './chat-ui';
import {miniPosition,miniTransition,type MiniState} from './mini';

export class MiniWindow extends Component{
 readonly root:HTMLElement;
 readonly body:HTMLElement;
 readonly controller=new AbortController();
 private state:MiniState='working';
 private clearConfirm?:()=>void;
 private deciding=false;
 private readonly announcer:Announcer;
 /** Whether the keyboard focus is in this window, also after its control was disabled or removed. */
 private held=false;
 private closing=false;
 get busy(){return this.deciding;}
 get working(){return this.state==='working';}
 begin(){
  if(this.deciding||this.state==='closed')return false;
  this.clearConfirm?.();
  this.deciding=true;
  return true;
 }
 end(success:boolean){
  this.deciding=false;
  if(this.controller.signal.aborted||(this.closing&&success))this.close(true);
  this.closing=false;
  this.keepFocus();
 }
 focus(){this.doc.defaultView?.focus();this.root.focus();}
 /** Tells a screen reader what the window shows now. */
 say(text:string){if(this.state!=='closed')this.announcer.say(text);}
 private keepFocus(){if(this.held&&this.state!=='closed'&&focusLost(this.doc))this.root.focus();}
 private readonly status:HTMLElement;
 private readonly started=Date.now();
 private readonly stopTimer:()=>void;
 private decline?:()=>void;
 constructor(readonly doc:Document,readonly path:string,readonly slot:number,title:string,x:number,y:number,
  readonly current:()=>boolean,private release:()=>void,readonly leaf?:WorkspaceLeaf){
  super();
  const win=doc.defaultView!;
  const titleId='owla-mini-title-'+randomUUID();
  const root=this.root=doc.body.createDiv({cls:'owla-mini',attr:{role:'dialog','aria-labelledby':titleId,tabindex:'-1'}});
  this.announcer=new Announcer(root);
  root.addEventListener('focusin',()=>{this.held=true;});
  // Without a new target the focus was lost to a change in the window, not moved by the user.
  root.addEventListener('focusout',event=>{if(event.relatedTarget&&!root.contains(event.relatedTarget as Node))this.held=false;});
  const header=root.createDiv('owla-mini-header');
  setIcon(header.createSpan('owla-mini-icon'),'owla-bird');
  const names=header.createDiv('owla-mini-names');
  names.createDiv({text:title,attr:{id:titleId}});
  names.createDiv({text:path.split('/').pop()?.replace(/\.md$/i,''),cls:'owla-mini-note'});
  const status=this.status=header.createDiv('owla-stream-status');
  status.createSpan('owla-stream-dot');
  const label=status.createSpan({cls:'owla-stream-label',text:formatElapsedLabel(0,false)});
  const timer=win.setInterval(()=>label.setText(formatElapsedLabel(Date.now()-this.started,false)),1000);
  this.stopTimer=()=>win.clearInterval(timer);
  const close=header.createEl('button',{cls:'clickable-icon',attr:{'aria-label':'Close'}});
  setIcon(close,'x');
  close.onclick=()=>this.close();
  root.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.close();}};
  this.body=root.createDiv('owla-mini-body');
  let left=x,top=y+8,offset=slot;
  const fit=()=>{
   const p=miniPosition(left,top,root.offsetWidth,root.offsetHeight,win.innerWidth,win.innerHeight,offset);
   root.setCssProps({'--owla-mini-left':p.left+'px','--owla-mini-top':p.top+'px'});
  };
  fit();
  const observer=new win.ResizeObserver(fit);
  observer.observe(root);
  win.addEventListener('resize',fit);
  const unload=()=>this.close(true);
  win.addEventListener('pagehide',unload);
  this.register(()=>{observer.disconnect();win.removeEventListener('resize',fit);win.removeEventListener('pagehide',unload);});
  header.onpointerdown=e=>{
   if(e.button!==0||close.contains(e.target as Node))return;
   e.preventDefault();
   const rect=root.getBoundingClientRect(),dx=e.clientX-rect.left,dy=e.clientY-rect.top;
   header.setPointerCapture(e.pointerId);
   header.onpointermove=move=>{offset=0;left=move.clientX-dx;top=move.clientY-dy;fit();};
   header.onlostpointercapture=()=>{header.onpointermove=null;};
  };
  this.load();
 }
 finish(){
  this.state=miniTransition(this.state,'result').state;
  this.stopTimer();
  this.status.remove();
 }
 pending(decline:()=>void){
  this.state=miniTransition(this.state,'stage').state;
  this.decline=decline;
  this.keepFocus();
 }
 decided(keep:boolean){
  this.state=miniTransition(this.state,keep?'accept':'decline').state;
  this.clearConfirm?.();
  this.decline=undefined;
 }
 close(force=false,after?:()=>void,request=this.doc){
  if(this.state==='closed')return;
  this.clearConfirm?.();
  if(this.deciding){
   if(force)this.controller.abort();
   else if(!after)this.closing=true;
   return;
  }
  const next=miniTransition(this.state,force?'discard':'close');
  if(next.effect==='confirm'){
   const remote=request!==this.doc;
   if(!remote)this.doc.body.append(this.root);
   const questionId='owla-mini-question-'+randomUUID();
   const row=(remote?request.body:this.root).createDiv({cls:remote?'owla-mini-confirm owla-mini-remote':'owla-mini-confirm',attr:{role:'group','aria-labelledby':questionId}});
   const question=after?'Discard the change to '+this.path+'?':'Discard this change?';
   row.createSpan({text:question,attr:{id:questionId}});
   const discard=row.createEl('button',{text:'Discard'}),cancel=row.createEl('button',{text:'Cancel'});
   const clear=()=>{
    discard.onclick=cancel.onclick=null;
    request.defaultView?.removeEventListener('pagehide',clear);
    row.remove();
    this.clearConfirm=undefined;
    if(!remote)this.keepFocus();
   };
   this.clearConfirm=clear;
   if(remote)request.defaultView?.addEventListener('pagehide',clear);
   discard.onclick=()=>this.close(true,after);
   cancel.onclick=clear;
   // The safe answer gets the focus; a screen reader reads the question with it.
   cancel.focus();
   return;
  }
  this.state=next.state;
  this.stopTimer();
  this.controller.abort();
  if(next.effect==='decline')this.decline?.();
  this.unload();
  this.announcer.dispose();
  const back=this.held&&(focusLost(this.doc)||this.root.contains(this.doc.activeElement));
  this.root.remove();
  // The note gets the focus back, unless the user already went elsewhere.
  const view=this.leaf?.view;
  if(back&&view instanceof MarkdownView&&view.containerEl.isShown())view.editor.focus();
  this.release();
  after?.();
 }
}

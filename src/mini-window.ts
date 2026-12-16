import {Component,setIcon} from 'obsidian';
import {formatElapsedLabel} from './chat-ui';
import {miniPosition,miniTransition,type MiniState} from './mini';

export class MiniWindow extends Component{
 readonly root:HTMLElement;
 readonly body:HTMLElement;
 readonly controller=new AbortController();
 private state:MiniState='working';
 private confirm?:HTMLElement;
 private readonly status:HTMLElement;
 private readonly started=Date.now();
 private readonly stopTimer:()=>void;
 private decline?:()=>void;
 constructor(readonly doc:Document,readonly path:string,readonly slot:number,title:string,x:number,y:number,
  readonly current:()=>boolean,private release:()=>void){
  super();
  const win=doc.defaultView!;
  const root=this.root=doc.body.createDiv({cls:'owla-mini',attr:{role:'dialog','aria-label':title,tabindex:'-1'}});
  const header=root.createDiv('owla-mini-header');
  setIcon(header.createSpan('owla-mini-icon'),'owla-bird');
  const names=header.createDiv('owla-mini-names');
  names.createDiv({text:title});
  names.createDiv({text:path.split('/').pop()?.replace(/\.md$/i,''),cls:'owla-mini-note',attr:{title:path}});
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
 finish(model:string){
  this.state=miniTransition(this.state,'result').state;
  this.stopTimer();
  this.status.remove();
  const text=model+' · '+((Date.now()-this.started)/1000).toFixed(1)+' s';
  this.root.createDiv({cls:'owla-mini-footer',text,attr:{title:text}});
 }
 pending(decline:()=>void){
  this.state=miniTransition(this.state,'stage').state;
  this.decline=decline;
 }
 decided(keep:boolean){
  this.state=miniTransition(this.state,keep?'accept':'decline').state;
  this.confirm?.remove();
  this.decline=undefined;
 }
 close(force=false,after?:()=>void){
  if(this.state==='closed')return;
  const next=miniTransition(this.state,force?'discard':'close');
  if(next.effect==='confirm'){
   this.confirm?.remove();
   this.doc.body.append(this.root);
   const row=this.confirm=this.root.createDiv('owla-mini-confirm');
   row.createSpan({text:'Discard this change?'});
   row.createEl('button',{text:'Discard'}).onclick=()=>this.close(true,after);
   row.createEl('button',{text:'Cancel'}).onclick=()=>row.remove();
   return;
  }
  this.state=next.state;
  this.stopTimer();
  this.controller.abort();
  if(next.effect==='decline')this.decline?.();
  this.unload();
  this.root.remove();
  this.release();
  after?.();
 }
}

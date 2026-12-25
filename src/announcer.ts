/** How long a message stays readable. Screen readers have taken it by then, and browsing the pane finds no second copy of a reply. */
const CLEAR_MS=5000;
/** Messages from one step, such as a finished reply and the edits it brought, are read as one. */
const JOIN_MS=120;

/** Speaks short messages to screen readers through one hidden status line. The visible chat itself is not announced:
  * a live region around streamed text makes a screen reader start again from the first word with every change. */
export class Announcer{
 private readonly el:HTMLElement;
 private waiting:string[]=[];
 private timer?:number;
 private readonly win:Window;
 constructor(parent:HTMLElement){
  this.el=parent.createDiv({cls:'owla-visually-hidden',attr:{role:'status'}});
  this.win=parent.ownerDocument.defaultView??window;
 }
 say(text:string){
  text=text.trim();
  if(!text||this.waiting.at(-1)===text)return;
  this.waiting.push(text);
  this.win.clearTimeout(this.timer);
  // Written a moment later, so that the line exists before it changes and a repeated message is a change again.
  this.el.setText('');
  this.timer=this.win.setTimeout(()=>{
   this.el.setText(this.waiting.join(' '));
   this.waiting=[];
   this.timer=this.win.setTimeout(()=>this.el.setText(''),CLEAR_MS);
  },JOIN_MS);
 }
 dispose(){this.win.clearTimeout(this.timer);}
}

/** True when nothing holds the keyboard focus: the browser drops it when the focused control is disabled or removed. */
export function focusLost(doc:Document):boolean{
 const active=doc.activeElement as (HTMLElement&{disabled?:boolean})|null;
 return !active||active===doc.body||active===doc.documentElement||!active.isConnected||!!active.disabled;
}

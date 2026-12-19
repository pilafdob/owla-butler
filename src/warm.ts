import {setTimeout,clearTimeout} from 'node:timers';

export const PROVIDER_WARM_MS=90_000;

/** Keep a recently used CLI available without keeping Node alive. */
export class WarmTimer{
 private timer?:NodeJS.Timeout;
 schedule(rest:()=>Promise<void>,ms:number){
  this.cancel();
  this.timer=setTimeout(()=>{
   this.timer=undefined;
   void rest().catch(()=>{/* A background shutdown cannot fail the finished turn. */});
  },ms);
  this.timer.unref();
 }
 cancel(){clearTimeout(this.timer);this.timer=undefined;}
}

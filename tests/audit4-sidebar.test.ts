import {before,test} from 'node:test';
import assert from 'node:assert/strict';
import {stubObsidian} from './helpers/load-main';

let ButlerView:any;
before(async()=>{
 stubObsidian();
 ({ButlerView}=await import('../src/main'));
});

test('send closes open History before capturing the new turn',async()=>{
 const events:string[]=[],captured=Error('captured');
 const view=new ButlerView({app:{}},{slashCommands:{all:()=>[]},prefs:{},isProviderConnected:()=>true,capture:()=>{events.push('capture');throw captured;}});
 view.historyPanel={isOpen:()=>true,close:()=>events.push('close')};
 view.composer={value:''};
 await view.send();
 assert.deepEqual(events,[]);
 await assert.rejects(view.send('Hello'),captured);
 assert.deepEqual(events,['close','capture']);
});

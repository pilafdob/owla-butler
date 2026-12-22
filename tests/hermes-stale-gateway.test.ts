import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {stopStalePrivateGateway} from '../src/hermes';

test('a stale private gateway is stopped only when it runs from OWLA’s own Hermes home',async()=>{
 const home=mkdtempSync(join(tmpdir(),'owla-hermes-gw-'));
 const missing=join(home,'no-such-hermes');
 try{
  assert.equal(await stopStalePrivateGateway(missing,home,{}),false,'no state file: nothing to stop');
  writeFileSync(join(home,'gateway_state.json'),JSON.stringify({gateway_state:'stopped',hermes_home:home}));
  assert.equal(await stopStalePrivateGateway(missing,home,{}),false,'a stopped gateway is left alone');
  writeFileSync(join(home,'gateway_state.json'),JSON.stringify({gateway_state:'running',hermes_home:join(tmpdir(),'someone-else')}));
  assert.equal(await stopStalePrivateGateway(missing,home,{}),false,'a gateway from another home is never touched');
  writeFileSync(join(home,'gateway_state.json'),'{not json');
  assert.equal(await stopStalePrivateGateway(missing,home,{}),false,'a corrupt state file is ignored');
 }finally{rmSync(home,{recursive:true,force:true});}
});

test('a stale private gateway is recognised when the storage path goes through a link',{skip:process.platform==='win32'},async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'owla-hermes-gw-link-')));
 const home=join(root,'home'),link=join(root,'link'),other=join(root,'other'),hermes=join(root,'hermes'),calls=join(root,'calls');
 try{
  mkdirSync(home);mkdirSync(other);symlinkSync(home,link);
  writeFileSync(hermes,'#!/bin/sh\necho "$@" >> '+JSON.stringify(calls)+'\n',{mode:0o755});
  writeFileSync(join(home,'gateway_state.json'),JSON.stringify({gateway_state:'running',hermes_home:home}));
  assert.equal(await stopStalePrivateGateway(hermes,link,{...process.env}),true);
  assert.equal(readFileSync(calls,'utf8'),'gateway stop\n');
  writeFileSync(join(home,'gateway_state.json'),JSON.stringify({gateway_state:'running',hermes_home:other}));
  assert.equal(await stopStalePrivateGateway(hermes,link,{...process.env}),false,'another home is still never touched');
  assert.equal(readFileSync(calls,'utf8'),'gateway stop\n');
 }finally{rmSync(root,{recursive:true,force:true});}
});

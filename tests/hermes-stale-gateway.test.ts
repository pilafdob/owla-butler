import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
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

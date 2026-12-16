import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readSettings,writeSettings} from '../src/core';
import {shouldShowWelcome} from '../src/welcome';

test('fresh installs always get a welcome, legacy settings respect the update preference',()=>{
 for(const enabled of [false,true]){
  assert.equal(shouldShowWelcome('','5.0.0',true,enabled),true);
  assert.equal(shouldShowWelcome('','5.0.0',false,enabled),enabled);
  assert.equal(shouldShowWelcome('4.9.9','5.0.0',false,enabled),enabled);
 }
});
test('only forward major or minor updates count, comparing numerically',()=>{
 for(const [from,to] of [['4.99.9','5.0.0-rc.1'],['5.9.9','5.10.0'],['9.1.2','10.0.0']])
  assert.ok(shouldShowWelcome(from,to,false,true));
 for(const version of ['5.0.0-rc.1','5.0.0-rc.2','5.0.0','5.0.1+build.2','4.10.0'])
  assert.equal(shouldShowWelcome('5.0.0-rc.1',version,false,true),false);
});
test('malformed versions never trigger an update popup',()=>{
 for(const bad of ['garbage','5','5.0','05.0.0','5.0.0-rc..1','5.0.0-01','5.0.0+','5.0.0junk']){
  assert.equal(shouldShowWelcome(bad,'6.0.0',false,true),false);
  assert.equal(shouldShowWelcome('4.0.0',bad,false,true),false);
 }
});
test('welcome settings migrate and are shared across platforms',()=>{
 const prefs=readSettings({schemaVersion:3},'mac');
 assert.equal(prefs.welcomeSeenVersion,'');
 assert.equal(prefs.showWelcomeOnUpdate,true);
 const stored=writeSettings({...prefs,welcomeSeenVersion:'5.0.0',showWelcomeOnUpdate:false},{},'mac');
 const windows=readSettings(stored,'windows');
 assert.equal(windows.welcomeSeenVersion,'5.0.0');
 assert.equal(windows.showWelcomeOnUpdate,false);
});

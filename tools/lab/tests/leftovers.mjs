// OWLA starts programs. None of them may outlive OWLA, however it ends.
import assert from 'node:assert/strict';
import {providerProcesses, until} from '../instance.mjs';
import {describe, quit, test} from '../run.mjs';

const running = lab => providerProcesses(lab.name);
const gone = async lab => { await until(() => !running(lab).length, 5000); assert.equal(describe(running(lab)), ''); };
const answering = async lab => { await lab.send('Wait ' + lab.scenario('hang', [{say: 'Thinking.'}, {hang: true}])); await lab.until('the text appears', async () => /Thinking/.test(await lab.pane.innerText())); };

test('turning OWLA off ends its provider', async lab => {
  assert.ok(running(lab).length, 'a stand-in is running');
  await lab.eval(`await app.plugins.disablePlugin('owla-butler'); return true;`);
  await gone(lab);
});
test('turning OWLA off during a reply ends its provider', async lab => {
  await answering(lab);
  await lab.eval(`await app.plugins.disablePlugin('owla-butler'); return true;`);
  await gone(lab);
});
test('reloading OWLA five times leaves no old provider behind', async lab => {
  for (let i = 0; i < 5; i++) { await lab.reload(); await lab.connectProvider(); }
  const now = running(lab).map(entry => entry.pid);
  await lab.reload();
  await until(() => !running(lab).some(entry => now.includes(entry.pid)), 5000);
  assert.equal(describe(running(lab).filter(entry => now.includes(entry.pid))), '');
});
for (const provider of ['codex', 'claude', 'gemini', 'opencode', 'hermes']) {
  test(`quitting Obsidian during a reply ends the provider: ${provider}`, {provider}, async lab => {
    await answering(lab);
    assert.equal(describe(await quit(lab)), '');
  });
  test(`a force quit of Obsidian ends the provider: ${provider}`, {provider}, async lab => {
    await answering(lab);
    assert.equal(describe(await quit(lab, {force: true, grace: 7000})), ''); // OpenCode's server looks every 5 s whether Obsidian is still there.
  });
}
test('Obsidian quits without waiting for OWLA', async lab => {
  const start = Date.now();
  await quit(lab);
  assert.ok(Date.now() - start < 1500, `quitting took ${Date.now() - start} ms`);
});
test('the leftover check notices a provider that refuses to end', {leftovers: false}, async lab => {
  lab.conditions({codex: {ignoreExit: true}});
  await lab.reload();
  await lab.connectProvider();
  assert.notEqual(describe(await quit(lab, {force: true, grace: 1500})), '');
});

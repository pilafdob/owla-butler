import assert from 'node:assert/strict';
import {mkdirSync, readdirSync, symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {PANE} from '../driver.mjs';
import {layout} from '../report.mjs';
import {own} from '../instance.mjs';
import {test} from '../run.mjs';

const edit = (path, oldText, newText) => [{call: 'read_note', args: {path}}, {call: 'propose_edit', args: {path, oldText, newText, reason: 'Lab test'}}, {say: 'The change is ready.'}];
const undo = async lab => {
  await lab.page.locator(PANE + ' [aria-label^="Undo the accepted"]').last().click();
  const confirm = lab.page.locator('.modal button', {hasText: 'Undo'}).last();
  await lab.wait(300);
  if (await confirm.isVisible()) await confirm.click();
};

test('a question gets an answer', async lab => {
  await lab.open('Alpha.md');
  await lab.ask('What is this?', [{say: 'It is about **a plant** and [[Beta]].'}]);
  assert.match(await lab.pane.innerText(), /It is about a plant and Beta/);
});

for (const [path, from, to] of [['Alpha.md', 'The budget is 400 euros.', 'The budget is 450 euros.'], ['Crlf.md', 'teh', 'the'], ['Blank first line.md', 'Text after', 'Words after']]) {
  test(`accept and undo an edit: ${path}`, async lab => {
    const before = lab.file(path);
    await lab.open(path);
    await lab.ask('Change it', edit(path, from, to));
    assert.equal(await lab.pending(), 1);
    await lab.button(/^Accept/).click();
    await lab.onDisk(path, text => text.includes(to));
    assert.equal(lab.file(path).replaceAll('\r', ''), before.replace(from, to).replaceAll('\r', ''));
    await undo(lab);
    await lab.onDisk(path, text => text.includes(from));
    assert.equal(lab.file(path).replaceAll('\r', ''), before.replaceAll('\r', ''));
  });
}

test('declining an edit leaves the file as it was', async lab => {
  const before = lab.file('Alpha.md');
  await lab.open('Alpha.md');
  await lab.ask('Change it', edit('Alpha.md', 'The budget is 400 euros.', 'The budget is 1 euro.'));
  await lab.button(/^Decline/).click();
  await lab.until('nothing is pending', async () => !await lab.pending());
  await lab.wait(2500);
  assert.equal(lab.file('Alpha.md'), before);
});

test('Stop ends a reply that hangs, and the next message is answered', async lab => {
  await lab.send('Wait ' + lab.scenario('hang', [{say: 'Thinking about it.'}, {hang: true}]));
  await lab.until('the text appears', async () => /Thinking about it/.test(await lab.pane.innerText()));
  await lab.pane.locator('button[aria-label*="Stop"]:visible').first().click();
  await lab.idle(5000);
  await lab.composer.fill('');
  await lab.ask('And now?', [{say: 'Now I answer.'}]);
  assert.match(await lab.pane.innerText(), /Now I answer/);
});

test('a provider crash is explained, and the next message is answered', async lab => {
  await lab.ask('Crash', [{say: 'Starting.'}, {crash: 'stand-in ran out of memory'}]);
  assert.match(await lab.pane.innerText() + (await lab.notices()).join(' '), /memory|stopped|ended|closed|exit/i);
  await lab.composer.fill('');
  await lab.ask('Again?', [{say: 'Back again.'}]);
  assert.match(await lab.pane.innerText(), /Back again/);
});

test('an excluded note is not handed to the provider', {prefs: {excludedFolders: 'Private'}}, async lab => {
  await lab.ask('Read it', [{call: 'read_note', args: {path: 'Private/Secret.md'}}, {say: 'Done.'}]);
  const sent = JSON.stringify(lab.sent());
  assert.ok(sent.includes('Private/Secret.md'), 'the stand-in did ask for the note');
  assert.ok(!sent.includes('hidden content'), 'the text of the excluded note reached the provider');
});

test('the chat fits at every width in light and dark', async lab => {
  await lab.open('Alpha.md');
  await lab.ask('Change it', [{say: 'A table first.\n\n| Item | Value |\n| --- | --- |\n| One | 1 |\n\n'}, ...edit('Alpha.md', 'The budget is 400 euros.', 'The budget is 450 euros.')]);
  const result = await layout(lab, 'pending edit');
  assert.deepEqual(result.problems, []);
});

test('OWLA finds every provider in ~/.local/bin by itself', {provider: ''}, async lab => {
  const folder = join(lab.at.home, '.local/bin');
  mkdirSync(folder, {recursive: true});
  for (const command of readdirSync(lab.at.bin)) symlinkSync(join(lab.at.bin, command), join(folder, command));
  own(lab.at.home);
  for (const provider of ['codex', 'claude', 'gemini', 'opencode', 'hermes']) {
    await lab.prefs({provider, [provider + 'Executable']: ''});
    await lab.connectProvider(provider);
    assert.ok(lab.sent().some(entry => entry.provider === provider), provider + ' did not reach its stand-in');
  }
});

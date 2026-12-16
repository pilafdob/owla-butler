import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('send/stop button is styled as a 30x30 circle with a filled square stop icon',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.match(css,/\.owla-root\s+\.owla-toolbar\s+button\.owla-send\.mod-cta[\s\S]*?width:\s*30px[\s\S]*?height:\s*30px[\s\S]*?border-radius:\s*50%/);
 assert.match(css,/\.owla-root\s+\.owla-toolbar\s+button\.owla-send\.is-stop\s+svg\s*\{[^}]*fill:\s*currentColor/);
 assert.equal(/\.owla-send[^}]*min-width:\s*30px/.test(css),false,'no min-width rule stretches the circular button');
 assert.equal(/\.owla-toolbar[^}]*\.owla-send[^}]*--button-radius/.test(css),false,'no grouped toolbar rule overrides border-radius with --button-radius');
});

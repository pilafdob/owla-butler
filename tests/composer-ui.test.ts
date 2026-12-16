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

test('bouncing OWLA speaker letters are removed while is-working and stream label sweep remain',()=>{
 const css=readFileSync('styles.css','utf8');
 const main=readFileSync('src/main.ts','utf8');
 assert.equal(/owla-speaker|owla-speaking-letter|owla-letter-bounce/.test(css),false);
 assert.equal(/owla-speaker|owla-speaking-letter/.test(main),false);
 assert.match(main,/heading\.addClass\('is-working'\)/);
 assert.match(css,/owla-label-sweep/);
});

test('narrow model button keeps the real model name truncated with an ellipsis',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.equal(/\.owla-model::after\s*\{\s*content:\s*["']Model["']/.test(css),false,'must not replace model name with literal "Model"');
 assert.equal(/\.owla-model\s+span\s*\{\s*display:\s*none/.test(css),false,'must not hide the model name span at narrow widths');
 assert.match(css,/\.owla-toolbar\s+button\.owla-model\s*\{[^}]*min-width:\s*0[^}]*overflow:\s*hidden[^}]*text-overflow:\s*ellipsis/);
});

test('chat selectors only inspect direct children and expanded sidebars use visibility state',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.doesNotMatch(css,/:has\(\.(?:workspace-leaf|owla-user|owla-activities)/);
 assert.equal(css.split(':has(> .owla-user)').length-1,4);
 assert.ok(css.includes(':has(> .owla-activities:not(:empty))'));
 for(const side of ['left','right'])assert.ok(css.includes('.workspace-split.mod-'+side+'-split:not(.is-sidedock-collapsed).owla-chat-visible'));
});

test('reduce motion resets the stream label gradient to plain muted text',()=>{
 const css=readFileSync('styles.css','utf8');
 assert.match(css,/body\.owla-reduce-motion\s+\.owla-stream-label\s*\{[^}]*background:\s*none[^}]*background-clip:\s*border-box[^}]*color:\s*var\(--text-muted\)/);
});

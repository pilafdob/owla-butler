import {test} from 'node:test';import assert from 'node:assert/strict';
import {suggestionEdit,missingTags,noteSuggestionPrompts} from '../src/smart-assist';
import {riskyEditReasons} from '../src/risky-edit';

test('tag suggestions skip tags the note has and go into the frontmatter list',()=>{
 const flow='---\ntags: [shore]\n---\nBody #field\n';
 assert.equal(missingTags(flow,'#shore #terns #Field #census'),'#terns #census');
 assert.equal(suggestionEdit('tags','A.md',flow,'#terns #census').after,'---\ntags: [shore, terns, census]\n---\nBody #field\n');
 const block='---\ntags:\n  - shore\ntitle: x\n---\nBody\n';
 assert.equal(missingTags(block,'#shore #terns'),'#terns');
 assert.equal(suggestionEdit('tags','A.md',block,'#terns').after,'---\ntags:\n  - shore\n  - terns\ntitle: x\n---\nBody\n');
 assert.equal(suggestionEdit('tags','A.md','Body\n','#terns').after,'Body\n\n#terns');
});

test('note suggestions are plain text',()=>{
 assert.deepEqual(noteSuggestionPrompts('- Summarize **this** note\n2. Link [[Tide plan|the tide]] notes'),['Summarize this note','Link the tide notes']);
});

test('renaming a heading is not reported as removing one',()=>{
 assert.deepEqual(riskyEditReasons('# Old title\n\nBody\n','# New title\n\nBody\n','A.md'),[]);
 assert.deepEqual(riskyEditReasons('# A\n\n## B\n\nBody\n','# A\n\nBody\n','A.md'),['Removes 1 heading']);
});

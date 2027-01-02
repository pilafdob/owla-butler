import {test} from 'node:test';
import assert from 'node:assert/strict';
import {riskyEditReasons} from '../src/risky-edit';

const note=(text:string)=>riskyEditReasons(text,'','note.md');

test('new notes and non-Markdown paths are never flagged',()=>{
 assert.deepEqual(riskyEditReasons('','new','note.md'),[]);
 assert.deepEqual(riskyEditReasons('x'.repeat(1000),'','note.txt'),[]);
 assert.deepEqual(riskyEditReasons('x'.repeat(1000),'','folder/NOTE.MD'),['Empties the note','Removes about 100% of the note']);
});

test('the removal warning requires both more than 40 percent and at least 400 characters',()=>{
 assert.deepEqual(riskyEditReasons('x'.repeat(1000),'x'.repeat(600),'note.md'),[]);
 assert.deepEqual(riskyEditReasons('x'.repeat(1000),'x'.repeat(601),'note.md'),[]);
 assert.deepEqual(riskyEditReasons('x'.repeat(1000),'x'.repeat(610),'note.md'),[]);
 assert.match(riskyEditReasons('x'.repeat(1000),'x'.repeat(590),'note.md')[0],/^Removes about 41%/);
 assert.deepEqual(riskyEditReasons('x'.repeat(900),'x'.repeat(501),'note.md'),[]);
 assert.match(riskyEditReasons('x'.repeat(900),'x'.repeat(500),'note.md')[0],/^Removes about 44%/);
});

test('whitespace does not count toward the removed-character threshold',()=>{
 assert.match(riskyEditReasons('x'.repeat(1000)+' '.repeat(500),'x'.repeat(590)+' '.repeat(500),'note.md')[0],/^Removes about 41%/);
 assert.deepEqual(riskyEditReasons('x'.repeat(1000)+' '.repeat(1000),'x'.repeat(600)+' '.repeat(1000),'note.md'),[]);
});

test('removing or emptying frontmatter is warned about',()=>{
 const before='---\naliases: []\ntags: [a]\n---\nBody';
 assert.deepEqual(note(before),['Empties the note','Removes frontmatter']);
 assert.deepEqual(riskyEditReasons(before,'Body','note.md'),['Removes frontmatter']);
 assert.deepEqual(riskyEditReasons(before,'---\n---\nBody','note.md'),['Empties frontmatter']);
});

test('deleted frontmatter keys are listed while edits and additions are safe',()=>{
 const before='---\ntitle: Note\naliases: [old]\n---\nBody';
 assert.deepEqual(riskyEditReasons(before,'---\ntitle: Changed\n---\nBody','note.md'),['Removes frontmatter properties: aliases']);
 assert.deepEqual(riskyEditReasons(before,'---\ntitle: Changed\naliases: [new]\n---\nBody','note.md'),[]);
 assert.deepEqual(riskyEditReasons(before,'---\ntitle: Note\naliases: [old]\ntags: [new]\n---\nBody','note.md'),[]);
});

test('headings removed are counted, but moved headings and code examples are retained',()=>{
 assert.deepEqual(riskyEditReasons('# One\n## Two\n# Three','## Two\n# Three','note.md'),['Removes 1 heading']);
 assert.deepEqual(riskyEditReasons('# One\n## Two\n# Three','# Three\n# One\n## Two','note.md'),[]);
 assert.deepEqual(riskyEditReasons('```\n# Example\n```\nText','Text','note.md'),[]);
 assert.deepEqual(riskyEditReasons('# One\n# Two\n# Three','Text','note.md'),['Removes 3 headings']);
});

test('wikilinks, embeds and Markdown links are counted by occurrence',()=>{
 const before='[[A]] ![[B]] [label](https://a) ![image](image.png)';
 assert.deepEqual(riskyEditReasons(before,'[[A]] ![[B]] [label](https://a) ![image](image.png)','note.md'),[]);
 assert.deepEqual(riskyEditReasons(before,'[[A]] [label](https://a)','note.md'),['Removes 2 links']);
 assert.deepEqual(riskyEditReasons('[[A]] and [[A]]','[[A]]','note.md'),['Removes 1 link']);
});

test('links moved within a note are not treated as removed',()=>{
 assert.deepEqual(riskyEditReasons('Before [[A]]\nAfter\n','After\nBefore [[A]]','note.md'),[]);
});

test('whole-note rewrite uses strict line-retention and minimum line thresholds',()=>{
 const before=Array.from({length:10},(_,i)=>'line '+i).join('\n');
 assert.deepEqual(riskyEditReasons(before,'line 0\nreplacement\nother','note.md'),[]);
 const longer=Array.from({length:11},(_,i)=>'line '+i).join('\n');
 assert.ok(riskyEditReasons(longer,'line 0\nreplacement','note.md').includes('Rewrites the whole note'));
 assert.ok(!riskyEditReasons('a\nb\nc\nreplacement','replacement','note.md').includes('Rewrites the whole note'));
});

test('CRLF notes and Unicode content are counted consistently',()=>{
 assert.deepEqual(riskyEditReasons('---\r\nkey: value\r\n---\r\n# Title\r\nBody','---\r\n---\r\n# Title\r\nBody','note.md'),['Empties frontmatter']);
 assert.match(riskyEditReasons('🌲'.repeat(1000),'🌲'.repeat(590),'note.md')[0],/^Removes about 41%/);
});

test('the warning list is capped at four with the empty-note warning retained',()=>{
 const before='---\na: 1\nb: 2\n---\n# One\n# Two\n[[A]]\n'+'x'.repeat(1000);
 const reasons=riskyEditReasons(before,'','note.md');
 assert.equal(reasons.length,4);
 assert.equal(reasons[0],'Empties the note');
});

test('large inputs are processed without quadratic line or link comparisons',()=>{
 const before=Array.from({length:15000},(_,i)=>'Line '+i+' with [[Note '+i+']]').join('\n');
 const started=Date.now();
 const reasons=riskyEditReasons(before,'replacement','note.md');
 assert.ok(Date.now()-started<1500);
 assert.ok(reasons.includes('Rewrites the whole note'));
});

test('frontmatter formatting changes and property value edits stay unflagged',()=>{
 assert.deepEqual(riskyEditReasons('---\ntitle: Note\n---\nBody','---\r\ntitle: Another title\r\n---\r\nBody','note.md'),[]);
});

test('duplicate headings are counted as removed only when their occurrences disappear',()=>{
 assert.deepEqual(riskyEditReasons('# Repeat\n# Repeat\n# Other','# Repeat\n# Other','note.md'),['Removes 1 heading']);
});

test('Markdown link text and destinations are treated as separate link occurrences',()=>{
 assert.deepEqual(riskyEditReasons('[one](a)\n[two](b)','[two](b)','note.md'),['Removes 1 link']);
});

test('emptying an existing note is flagged independently of other risks',()=>{
 assert.ok(riskyEditReasons('Some existing note text',' \n\t','note.md').includes('Empties the note'));
});

test('a note with exactly ten percent of its lines retained is not a whole-note rewrite',()=>{
 const before=Array.from({length:10},(_,i)=>'line '+i).join('\n');
 assert.ok(!riskyEditReasons(before,'line 0\nnew\nnewer','note.md').includes('Rewrites the whole note'));
});

test('only Markdown paths are eligible, regardless of extension casing',()=>{
 assert.deepEqual(riskyEditReasons('text','', 'note.markdown'),[]);
 assert.deepEqual(riskyEditReasons('text','', 'note.Md'),['Empties the note']);
});

test('multiple removed frontmatter keys are listed in source order',()=>{
 assert.deepEqual(riskyEditReasons('---\na: 1\nb: 2\nc: 3\n---\nBody','---\nc: 3\n---\nBody','note.md'),['Removes frontmatter properties: a, b']);
});

test('adding links does not count as removing existing links',()=>{
 assert.deepEqual(riskyEditReasons('[[A]]','[[A]] and [[B]]','note.md'),[]);
});

test('carriage-return line endings still retain matching lines',()=>{
 assert.deepEqual(riskyEditReasons('line one\rline two\rline three','line three\rline one\rline two','note.md'),[]);
});

test('Excalidraw drawings do not produce note edit warnings',()=>{
 const drawing='---\nexcalidraw-plugin: parsed\n---\n# Drawing\n[[link]]';
 assert.deepEqual(riskyEditReasons('# Before\n[[link]]','','sketch.excalidraw.md'),[]);
 assert.deepEqual(riskyEditReasons(drawing,'','sketch.md'),[]);
 assert.deepEqual(riskyEditReasons('# Before\n[[link]]',drawing,'sketch.md'),[]);
 assert.ok(riskyEditReasons('# Before\n[[link]]','','sketch.md').length);
});

test('a link pointed at another target is a repair, not a removed link',()=>{
 assert.deepEqual(riskyEditReasons('See [[Chloroplats]].','See [[Biology/Chloroplast|Chloroplast]].','note.md'),[]);
 assert.deepEqual(riskyEditReasons('[[Cell#Protiens]] [a](b.md)','[[Cell#Proteins]] [[b]]','note.md'),[]);
 assert.deepEqual(riskyEditReasons('[[A]] [[B]] [[C]]','[[D]]','note.md'),['Removes 2 links']);
});

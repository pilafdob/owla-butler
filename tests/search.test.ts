import {test} from 'node:test';import assert from 'node:assert/strict';import {compoundSubwordHits,endingHits,searchScore} from '../src/search';import {evaluate} from '../scripts/search-eval';
test('exact note name outranks incidental generic mentions',()=>assert.ok(searchScore('OWLA Butler Test/Related Note.md','Use the same operation.','Related Note')>searchScore('Guide.md','Many related notes.','Related Note')));
test('unrelated notes score zero and topical content remains searchable',()=>{assert.equal(searchScore('Travel.md','Train times','equation balancing'),0);assert.ok(searchScore('Math.md','Balance an equation','equation balancing')>0);});
test('terms match on word boundaries, not substrings',()=>{assert.equal(searchScore('English/Future.md','Write a paragraph about your hopes.','graph'),0);assert.ok(searchScore('Math/Graphs.md','Plot the graph of f(x).','graph')>0);assert.equal(searchScore('Notes.md','The paragraph ends here.','function graph derivative integral parabel'),0);});
test('a long query matched by one generic word is noise, not a result',()=>{const music='Niklas/Musik/Music Theory Systems.md';const body='Harmonic function describes the role of a chord in tonal music.';assert.equal(searchScore(music,body,'function graph derivative integral parabel'),0);const math='Niklas/6. Mathe/Functions.md';const mathBody='The graph of a function shows its derivative and integral.';assert.ok(searchScore(math,mathBody,'function graph derivative integral parabel')>0);});
test('notes covering more query terms rank above single-term mentions',()=>{const broad='The function is defined.';const focused='The graph of the function and its derivative.';assert.ok(searchScore('A.md',focused,'function graph derivative')>searchScore('B.md',broad,'function graph derivative'));});
test('negative lookup instructions do not trigger vault access',async()=>{const {needsLookup,lookupText}=await import('../src/search');assert.equal(needsLookup('Solve 2x + 3 = 11. Do not edit or search notes.'),false);assert.equal(needsLookup('Do not read Secret Note.'),false);assert.equal(needsLookup('Find Related Note. Do not edit notes.'),true);assert.ok(lookupText('Find Related Note. Do not search private notes.').includes('Related Note'));});

test('standalone school questions avoid unrelated active notes without losing explicit note references',async()=>{const {standaloneQuestion}=await import('../src/search');assert.equal(standaloneQuestion('Why does Earth have seasons? Explain for a school note.'),true);assert.equal(standaloneQuestion('Simplify 3/4 + 2/3. Do not search or edit notes.'),true);assert.equal(standaloneQuestion('What does my current note say about seasons?'),false);assert.equal(standaloneQuestion('According to the supplied note, what is the teacher email?'),false);});

test('German compound fallback finds subwords in longer compounds without matching short prefixes like malfunction',()=>{
 assert.equal(compoundSubwordHits('flussdiagramm grundlagen','diagramm'),1);
 assert.equal(compoundSubwordHits('a hardware malfunction occurred','function'),0,'3-char prefix malfunction must not match function');
 assert.equal(compoundSubwordHits('write a paragraph','graph'),0,'terms shorter than 6 chars never use compound fallback');
 assert.equal(searchScore('Log.md','A hardware malfunction occurred.','function'),0);
 const flow=searchScore('Schule/Informatik/Flussdiagramme.md','# Flussdiagramm Grundlagen\nStart, Ende, Verzweigung.','Diagramm');
 const tree=searchScore('Schule/Mathe/Wahrscheinlichkeit.md','# Wahrscheinlichkeitsrechnung\nBaumdiagramme für Zufallsexperimente.','Diagramm');
 const exact=searchScore('Schule/Informatik/Diagramm.md','# Diagramm\nÜbersicht.','Diagramm');
 assert.ok(flow>0,'Diagramm matches Flussdiagramme');
 assert.ok(tree>0,'Diagramm matches Baumdiagramme');
 assert.ok(exact>flow&&flow>tree,'exact path outranks compound path, which outranks compound body');
 assert.ok(searchScore('Schule/Physik/Kräfte.md','Kräfteparallelogramm zur Zerlegung.','Kräfte')>0);
});

test('a term finds its other English and German endings',()=>{
 for(const [term,text] of [['invoice','invoices'],['invoices','invoice'],['story','stories'],['battery','batteries'],['planning','planned'],['scheduling','schedule'],['box','boxes'],['class','classes'],['rechnung','rechnungen'],['prüfungen','prüfung'],['haus','häuser'],['häuser','haus'],['buch','bücher'],['apfel','äpfel'],['garten','gärten'],['klasse','klassen'],['lehrerin','lehrerinnen'],['lehrerinnen','lehrerin']])assert.ok(endingHits(text,term)>0,term+' should find '+text);
});
test('ending matches do not join unrelated words',()=>{
 for(const [term,text] of [['schule','schüler'],['schüler','schule'],['evening','even'],['news','new'],['organ','organisation'],['universe','university'],['leben','leber'],['haus','hausaufgabe'],['general','generation'],['note','not'],['rat','rate'],['graph','paragraph']])assert.equal(endingHits(text,term),0,term+' must not find '+text);
});
test('the exact word outranks another ending, which outranks a compound part',()=>{
 for(const place of [(word:string)=>searchScore(word+'.md','','Rechnung'),(word:string)=>searchScore('A.md',word,'Rechnung')]){
  assert.ok(place('Rechnung')>place('Rechnungen'));assert.ok(place('Rechnungen')>place('Stromrechnungen'));assert.ok(place('Stromrechnungen')>0);
 }
});
test('the scored search questions keep their level',()=>{
 const rows=evaluate(),share=(kind:string)=>rows.filter(row=>row.kind===kind&&(row.answer?row.top.includes(row.answer):!row.top.length)).length;
 assert.equal(share('exact'),15);assert.ok(share('ending')>=30);assert.equal(share('compound'),4);assert.ok(share('none')>=9);
});

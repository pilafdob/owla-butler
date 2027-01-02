// A stable release needs a live test on every supported platform (scripts/live-tests.mjs).
import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
// @ts-expect-error -- plain ESM script without type declarations
import {CHECKS,PLATFORMS,liveTestProblems,template} from '../scripts/live-tests.mjs';

const hashes={'main.js':'a','manifest.json':'b','styles.css':'c'};
const testing='# T\n\n## 5.0.0 — live check\n';
type Run={date:string;system:string;obsidian:string;tester:string;providers:string[];evidence:string;checks:Record<string,string>};
type LiveRecord={version:string;files:Record<string,string>;platforms:Record<string,Run>};
function complete():LiveRecord{
 const record=structuredClone(template('5.0.0',hashes)) as LiveRecord;
 for(const run of Object.values(record.platforms))Object.assign(run,{date:'2026-12-31',system:'x',obsidian:'1.16.2',tester:'y',providers:['Codex'],evidence:'5.0.0 — live check',checks:Object.fromEntries(Object.keys(CHECKS as object).map(key=>[key,'pass']))});
 return record;
}
const problems=(record:unknown,platforms?:string[])=>liveTestProblems({record,version:'5.0.0',hashes,testing,platforms}) as string[];

test('live tests: a complete record for every platform lets the release go on',()=>{
 assert.deepEqual(problems(complete()),[]);
});
test('live tests: no record, an empty template or a missing platform stops the release',()=>{
 assert.match(problems(null)[0],/no readable live-tests\/5\.0\.0\.json/);
 assert.ok(problems(template('5.0.0',hashes)).length>=Object.keys(CHECKS as object).length*2);
 for(const platform of PLATFORMS as string[]){const record=complete();delete record.platforms[platform];assert.deepEqual(problems(record),[platform+': no live test'])}
 assert.deepEqual(problems(complete(),[...PLATFORMS as string[],'another']),['another: no live test']);
});
test('live tests: another build, another version or one check that did not pass stops the release',()=>{
 const other=complete();other.files['main.js']='z';assert.deepEqual(problems(other),['main.js is not the file that was tested']);
 const old=complete();old.version='4.0.0';assert.match(problems(old)[0],/version 4\.0\.0/);
 for(const value of ['fail','not run','']){const record=complete();record.platforms.windows.checks.edits=value;assert.equal(problems(record).length,1,value)}
 const unnamed=complete();unnamed.platforms.macos.providers=[];unnamed.platforms.macos.evidence='Nowhere';assert.equal(problems(unnamed).length,2);
});
test('live tests: the platforms are the ones README.md calls supported',()=>{
 const badge=/badge\/platform-([^"]+)-[a-z]+"/.exec(readFileSync('README.md','utf8'));
 assert.ok(badge,'README.md has no platform badge');
 assert.deepEqual(decodeURIComponent(badge[1]).split('|').map(name=>name.trim().toLowerCase()).sort(),[...PLATFORMS as string[]].sort());
});

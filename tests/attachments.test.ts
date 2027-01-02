import {test} from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {archiveParts,convertFile,previewTimeout} from '../src/attachments';

test('office archive reader keeps relevant parts and ignores executable and traversal entries',async()=>{
 const data=zipSync({'word/document.xml':strToU8('<document/>'),'ppt/slides/slide10.xml':strToU8('<slide/>'),'../private.txt':strToU8('secret'),'word/vbaProject.bin':strToU8('macro')});
 assert.deepEqual(Object.keys(await archiveParts(data)).sort(),['ppt/slides/slide10.xml','word/document.xml']);
});
test('large text attachments carry explicit shortening information',async()=>{
 const file=new File(['Study note.\n'.repeat(30000)],'notes.txt',{type:'text/plain'});
 const result=await convertFile(file,'',()=>{throw Error('Not XML');});
 assert.match(result.text,/Study note/);
 assert.match(result.text,/shortened/);
 assert.match(result.text,/first 256 KB/);
});

test('Quick Look is not asked about programs and archives, and gets less time for unknown types',()=>{
 for(const extension of ['.exe','.zip','.dmg','.bin','.sqlite'])assert.equal(previewTimeout(extension),0,extension);
 for(const extension of ['.pages','.ppt','.xls','.psd','.mov','.heic'])assert.equal(previewTimeout(extension),15000,extension);
 for(const extension of ['','.xyz'])assert.equal(previewTimeout(extension),4000,extension);
});
test('a pasted program is attached without its contents at once',async()=>{
 const result=await convertFile(new File([new Uint8Array([0x4d,0x5a,0,1,2])],'x.EXE'),'',()=>{throw Error('Not XML');});
 assert.equal(result.notice,'Content unavailable');
});

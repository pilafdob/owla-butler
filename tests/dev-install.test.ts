import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compareTags,download,files,isDeveloper,isOffered,replaceBundle,type Bundle} from '../src/dev-install';

const bundle:Bundle={
 'manifest.json':Buffer.from(JSON.stringify({version:'5.0.0',id:'owla-butler',minAppVersion:'1.14.5'})),
 'main.js':Buffer.from('script'),'styles.css':Buffer.from('styles')
};
function release(data=bundle){
 return {tag_name:'5.0.0-dev.2',draft:false,prerelease:true,assets:files.map(name=>({
  name,size:data[name].length,digest:'sha256:'+createHash('sha256').update(data[name]).digest('hex')
 }))};
}
test('only published developer tags, sorted by base version and numeric build',()=>{
 const r=release();
 assert.ok(isDeveloper(r));
 for(const bad of [{draft:true},{prerelease:false},{tag_name:'5.0.0'},{tag_name:'5.0.0-dev.1'},{tag_name:'5.0.0-dev/other'}])
  assert.equal(isDeveloper({...r,...bad}),false);
 const tags=['4.10.0-dev','5.0.0-dev','5.0.0-dev.2','5.0.0-dev.10'];
 assert.deepEqual([...tags].reverse().sort(compareTags),tags);
});
test('a developer build is offered the public release of its version or newer, never an older one',()=>{
 const stable=(tag_name:string,extra={})=>({...release(),tag_name,prerelease:false,...extra});
 for(const tag of ['5.0.0','5.0.1','5.10.0'])assert.ok(isOffered(stable(tag),'5.0.0'),tag);
 for(const tag of ['4.0.0','4.9.9','5.0.0-dev.6','v5.0.0'])assert.equal(isOffered(stable(tag),'5.0.0'),false,tag);
 assert.equal(isOffered(stable('5.0.0',{draft:true}),'5.0.0'),false);
 assert.equal(isOffered(stable('5.0.0',{prerelease:true}),'5.0.0'),false);
 assert.ok(isOffered(release(),'5.0.0'),'developer builds stay in the list');
 const tags=['4.0.0-dev','5.0.0-dev.2','5.0.0-dev.10','5.0.0','5.0.1-dev','5.0.1'];
 assert.deepEqual([...tags].reverse().sort(compareTags),tags);
});
test('the public release passes the same file checks',async()=>{
 assert.deepEqual(await download({...release(),tag_name:'5.0.0',prerelease:false},async name=>bundle[name],()=>true),bundle);
});
test('all files must match metadata and a compatible OWLA manifest',async()=>{
 const r=release();
 const get=async (name:keyof Bundle)=>bundle[name];
 assert.deepEqual(await download(r,get,()=>true),bundle);
 await assert.rejects(download(r,get,()=>false),/Incompatible/);
 await assert.rejects(download({...r,assets:r.assets.slice(1)},get,()=>true),/metadata/);
 await assert.rejects(download({...r,tag_name:'4.0.0-dev'},get,()=>true),/Incompatible/);
 await assert.rejects(download(r,async name=>name==='main.js'?Buffer.from('broken'):bundle[name],()=>true),/Verification/);
 const other={...bundle,'manifest.json':Buffer.from(bundle['manifest.json'].toString().replace('owla-butler','other'))};
 await assert.rejects(download(release(other),async name=>other[name],()=>true),/Incompatible/);
});
test('failed replacement and failed reload restore the complete previous build without touching settings',t=>{
 const dir=mkdtempSync(join(tmpdir(),'owla-install-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const names=[...files,'data.json'];
 for(const file of names)writeFileSync(join(dir,file),'old '+file);
 function original(){
  assert.deepEqual(readdirSync(dir).sort(),[...names].sort());
  for(const file of names)assert.equal(readFileSync(join(dir,file),'utf8'),'old '+file);
 }
 assert.throws(()=>replaceBundle(dir,bundle,(from,to)=>{
  if(String(to).endsWith('main.js'))throw Error('disk full');
  renameSync(from,to);
 }),/disk full/);
 original();
 const backup=replaceBundle(dir,bundle);
 for(const file of files)assert.deepEqual(readFileSync(join(dir,file)),bundle[file]);
 backup.restore();
 original();
 replaceBundle(dir,bundle).clean();
 assert.equal(readFileSync(join(dir,'data.json'),'utf8'),'old data.json');
 assert.deepEqual(readdirSync(dir).sort(),names.sort());
});

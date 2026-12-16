import test from 'node:test';
import assert from 'node:assert/strict';
import {
 ImageSearchSession,
 allowedLicense,
 attributionLine,
 buildOpenverseUrl,
 buildWikimediaUrl,
 embedMarkdown,
 normalizeLicense,
 parseOpenverse,
 parseWikimedia,
 safeImageFileName,
 sniffImageType,
 validateDownload,
 type ImageFetch,
 type ImageResult,
} from '../src/image-search';

function jsonResponse(payload:unknown,status=200):Response{
 return {
  ok:status>=200&&status<300,
  status,
  json:async()=>payload,
 } as unknown as Response;
}

interface RecordedCall{
 url:string;
 init?:RequestInit;
}

function fakeFetch(handler:(url:string,init?:RequestInit)=>Response|Promise<Response>){
 const calls:RecordedCall[]=[];
 const fetch:ImageFetch=async(url,init)=>{
  calls.push({url,init});
  return handler(url,init);
 };
 return {fetch,calls};
}

function openverseItem(id:string,license='by',overrides:Record<string,unknown>={}):Record<string,unknown>{
 const licenseUrl=license==='cc0'
  ?'https://creativecommons.org/publicdomain/zero/1.0/'
  :license==='pdm'
   ?'https://creativecommons.org/publicdomain/mark/1.0/'
   :`https://creativecommons.org/licenses/${license}/4.0/`;
 return {
  id,
  title:`Open ${id}`,
  creator:`Creator ${id}`,
  license,
  license_url:licenseUrl,
  foreign_landing_url:`https://example.org/${id}`,
  url:`https://cdn.example.org/${id}.jpg`,
  width:100,
  height:50,
  ...overrides,
 };
}

function wikimediaItem(id:number,license='CC BY 4.0',title?:string):Record<string,unknown>{
 return {
  pageid:id,
  title:title??`File:${id}.jpg`,
  imageinfo:[{
   url:`https://upload.wikimedia.org/wikipedia/commons/${id}/${id}.jpg`,
   width:100,
   height:50,
   extmetadata:{
    LicenseShortName:{value:license},
    Artist:{value:`Artist ${id}`},
   },
  }],
 };
}

function sessionPayload(
 openverse:unknown,
 wikimedia:unknown,
 options:{failOpenverse?:boolean;failWikimedia?:boolean;breakWikimedia?:boolean}={},
):{fetch:ImageFetch;calls:RecordedCall[]}{
 return fakeFetch((url)=>{
  if(url.startsWith('https://api.openverse.org/')){
   if(options.failOpenverse)return jsonResponse({error:'boom'},500);
   return jsonResponse(openverse);
  }
  if(url.startsWith('https://commons.wikimedia.org/')){
   if(options.failWikimedia)return jsonResponse({error:'boom'},500);
   if(options.breakWikimedia){
    return {ok:true,status:200,json:async()=>{throw new Error('invalid json');}} as unknown as Response;
   }
   return jsonResponse(wikimedia);
  }
  return jsonResponse({results:[]},404);
 });
}

test('normalizeLicense maps names, codes and Creative Commons deed URLs',()=>{
 const cases:Array<[unknown,string]>=[
  ['cc0','cc0'],
  ['CC0 1.0','cc0'],
  ['pdm','pdm'],
  ['Public Domain Mark','pdm'],
  ['Public domain','pdm'],
  ['by','by'],
  ['CC BY 4.0','by'],
  ['by-sa','by-sa'],
  ['CC BY-SA 4.0','by-sa'],
  ['by-nc','by-nc'],
  ['CC BY-NC 3.0','by-nc'],
  ['by-nd','by-nd'],
  ['by-nc-sa','by-nc-sa'],
  ['CC BY-NC-SA 4.0','by-nc-sa'],
  ['by-nc-nd','by-nc-nd'],
  ['CC BY-NC-ND 4.0','by-nc-nd'],
  ['Attribution 4.0 International','by'],
  ['sampling+','other'],
  ['nc-sampling+','other'],
  ['GFDL','other'],
  ['','other'],
  [null,'other'],
  [42,'other'],
  ['https://creativecommons.org/licenses/by-sa/4.0/','by-sa'],
  ['https://creativecommons.org/publicdomain/zero/1.0/','cc0'],
  ['https://creativecommons.org/publicdomain/mark/1.0/','pdm'],
 ];
 for(const [input,expected] of cases)assert.equal(normalizeLicense(input),expected,String(input));
});

test('allowedLicense defaults to CC0, PDM, BY and BY-SA only',()=>{
 for(const license of ['cc0','pdm','by','by-sa'])assert.equal(allowedLicense(license),true,license);
 for(const license of ['by-nc','by-nd','by-nc-sa','by-nc-nd'])assert.equal(allowedLicense(license),false,license);
 assert.equal(allowedLicense('other'),false);
 assert.equal(allowedLicense('sampling+'),false);
 assert.equal(allowedLicense('not-a-license'),false);
 assert.equal(allowedLicense('CC BY-NC-SA 4.0'),false);
 assert.equal(allowedLicense('CC BY-NC-SA 4.0',true),true);
 for(const license of ['by-nc','by-nd','by-nc-sa','by-nc-nd']){
  assert.equal(allowedLicense(license,true),true,license);
  assert.equal(allowedLicense('other',true),false);
  assert.equal(allowedLicense('sampling+',true),false);
 }
});

test('buildOpenverseUrl sets the documented query parameters',()=>{
 const url=new URL(buildOpenverseUrl('cats',3));
 assert.equal(url.origin,'https://api.openverse.org');
 assert.equal(url.pathname,'/v1/images/');
 assert.equal(url.searchParams.get('q'),'cats');
 assert.equal(url.searchParams.get('page_size'),'20');
 assert.equal(url.searchParams.get('license_type'),'commercial,modification');
 assert.equal(url.searchParams.get('mature'),'false');
 assert.equal(url.searchParams.get('page'),'3');
});

test('buildOpenverseUrl asks for all licenses when restricted are allowed',()=>{
 const url=new URL(buildOpenverseUrl('cats',1,true));
 assert.equal(url.searchParams.get('license_type'),'all');
 assert.equal(url.searchParams.get('page'),'1');
});

test('buildWikimediaUrl sets the documented Commons query parameters',()=>{
 const url=new URL(buildWikimediaUrl('cats'));
 assert.equal(url.origin,'https://commons.wikimedia.org');
 assert.equal(url.pathname,'/w/api.php');
 assert.equal(url.searchParams.get('action'),'query');
 assert.equal(url.searchParams.get('generator'),'search');
 assert.equal(url.searchParams.get('gsrnamespace'),'6');
 assert.equal(url.searchParams.get('gsrsearch'),'cats filetype:bitmap');
 assert.equal(url.searchParams.get('gsrlimit'),'20');
 assert.equal(url.searchParams.get('prop'),'imageinfo');
 assert.equal(url.searchParams.get('iiprop'),'url|size|mime|extmetadata');
 assert.equal(url.searchParams.get('iiurlwidth'),'1600');
 assert.equal(url.searchParams.get('format'),'json');
 assert.equal(url.searchParams.get('origin'),'*');
});

test('parseOpenverse maps results and keeps download URLs in a separate map',()=>{
 const parsed=parseOpenverse({
  results:[
   {
    id:'a1',
    title:'Sunset',
    creator:'Ann',
    license:'by-sa',
    license_version:'4.0',
    license_url:'https://creativecommons.org/licenses/by-sa/4.0/',
    foreign_landing_url:'https://example.org/a',
    url:'https://cdn.example.org/a.jpg',
    width:100,
    height:50,
   },
   {
    id:'b2',
    title:'Public domain',
    creator:'Bob',
    license:'cc0',
    license_url:'https://creativecommons.org/publicdomain/zero/1.0/',
    foreign_landing_url:'https://example.org/b',
    url:'https://cdn.example.org/b.png',
    width:10,
    height:20,
   },
  ],
 });
 assert.equal(parsed.results.length,2);
 assert.equal(parsed.results[0].id,'ov:a1');
 assert.equal(parsed.results[0].source,'openverse');
 assert.equal(parsed.results[0].title,'Sunset');
 assert.equal(parsed.results[0].creator,'Ann');
 assert.equal(parsed.results[0].license,'by-sa');
 assert.equal(parsed.results[0].licenseUrl,'https://creativecommons.org/licenses/by-sa/4.0/');
 assert.equal(parsed.results[0].landingUrl,'https://example.org/a');
 assert.equal(parsed.results[0].width,100);
 assert.equal(parsed.results[0].height,50);
 assert.equal(parsed.downloads.get('ov:a1'),'https://api.openverse.org/v1/images/a1/thumb/?full_size=true&compressed=true');
 assert.equal(parsed.downloads.get('ov:b2'),'https://api.openverse.org/v1/images/b2/thumb/?full_size=true&compressed=true');
 for(const result of parsed.results){
  assert.ok(!('url' in result));
  assert.ok(!('downloadUrl' in result));
  assert.ok(!JSON.stringify(result).includes('cdn.example.org'));
 }
});

test('parseOpenverse builds a license URL from the code and version when none is given',()=>{
 const parsed=parseOpenverse({
  results:[{
   id:'x',
   title:'Versioned',
   license:'by-sa',
   license_version:'3.0',
   foreign_landing_url:'https://example.org/x',
   url:'https://cdn.example.org/x.jpg',
  }],
 });
 assert.equal(parsed.results[0].licenseUrl,'https://creativecommons.org/licenses/by-sa/3.0/');
});

test('parseOpenverse ignores malformed items and rejects non-https URLs',()=>{
 const parsed=parseOpenverse({
  results:[
   null,
   42,
   'nope',
   {},
   { id:'ok', title:'Missing download', foreign_landing_url:'https://example.org/ok' },
   {
    id:'http-download',
    title:'Http download',
    url:'http://cdn.example.org/x.jpg',
    foreign_landing_url:'https://example.org/http',
   },
   {
    id:'http-landing',
    title:'Http landing',
    url:'https://cdn.example.org/x.jpg',
    foreign_landing_url:'http://example.org/x',
   },
   {
    id:'relative',
    title:'Relative',
    url:'cdn.example.org/x.jpg',
    foreign_landing_url:'https://example.org/r',
   },
   {
    id:'good',
    title:'Good',
    creator:'Person',
    license:'by',
    license_url:'https://creativecommons.org/licenses/by/4.0/',
    foreign_landing_url:'https://example.org/good',
    url:'https://cdn.example.org/good.jpg',
   },
  ],
 });
 assert.equal(parsed.results.length,1);
 assert.equal(parsed.results[0].id,'ov:good');
 assert.equal(parsed.downloads.size,1);
});

test('parseOpenverse falls back to an Openverse page when the landing is omitted',()=>{
 const parsed=parseOpenverse({
  results:[{
   id:'no-landing',
   title:'No landing',
   license:'by',
   url:'https://cdn.example.org/no-landing.jpg',
  }],
 });
 assert.equal(parsed.results.length,1);
 assert.equal(parsed.results[0].landingUrl,'https://openverse.org/image/no-landing');
 assert.equal(parsed.downloads.get('ov:no-landing'),'https://api.openverse.org/v1/images/no-landing/thumb/?full_size=true&compressed=true');
});

test('parseOpenverse ignores an item whose landing is http',()=>{
 const parsed=parseOpenverse({
  results:[{
   id:'http-landing',
   title:'Http landing',
   url:'https://cdn.example.org/x.jpg',
   foreign_landing_url:'http://example.org/x',
  }],
 });
 assert.equal(parsed.results.length,0);
});

test('parseOpenverse caps title and creator and tolerates missing optional fields',()=>{
 const parsed=parseOpenverse({
  results:[{
   id:'long',
   title:'T'.repeat(500),
   creator:'C'.repeat(500),
   license:'not-a-license',
   foreign_landing_url:'https://example.org/long',
   url:'https://cdn.example.org/long.jpg',
  }],
 });
 const [result]=parsed.results;
 assert.equal(result.title.length,200);
 assert.equal(result.creator.length,120);
 assert.equal(result.license,'other');
 assert.equal(result.licenseUrl,'');
 assert.ok(!('width' in result));
 assert.ok(!('height' in result));
});

test('parseOpenverse treats non-string titles and creators as empty',()=>{
 const parsed=parseOpenverse({
  results:[{
   id:'types',
   title:42,
   creator:null,
   license:'by',
   foreign_landing_url:'https://example.org/types',
   url:'https://cdn.example.org/types.jpg',
  }],
 });
 assert.equal(parsed.results[0].title,'');
 assert.equal(parsed.results[0].creator,'');
});

test('parseWikimedia maps metadata, prefers the thumb and keeps the original out of results',()=>{
 const parsed=parseWikimedia({
  query:{
   pages:{
    '123':{
     pageid:123,
     title:'File:Cat photo.jpg',
     imageinfo:[{
      url:'https://upload.wikimedia.org/wikipedia/commons/6/6a/Original.jpg',
      thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6a/Cat%20photo.jpg/1600px-Cat%20photo.jpg',
      width:4000,
      height:3000,
      mime:'image/jpeg',
      extmetadata:{
       LicenseShortName:{value:'CC BY-SA 4.0'},
       Artist:{value:'<a href="/wiki/Ann">Ann</a> &amp; <b>Bob</b>'},
       ObjectName:{value:'A cat photo'},
       LicenseUrl:{value:'https://creativecommons.org/licenses/by-sa/4.0/'},
      },
     }],
    },
   },
  },
 });
 assert.equal(parsed.results.length,1);
 const result=parsed.results[0];
 assert.equal(result.id,'wm:123');
 assert.equal(result.source,'wikimedia');
 assert.equal(result.title,'A cat photo');
 assert.equal(result.creator,'Ann & Bob');
 assert.equal(result.license,'by-sa');
 assert.equal(result.licenseUrl,'https://creativecommons.org/licenses/by-sa/4.0/');
 assert.equal(result.landingUrl,'https://commons.wikimedia.org/wiki/File:Cat_photo.jpg');
 assert.equal(result.width,4000);
 assert.equal(result.height,3000);
 assert.equal(
  parsed.downloads.get('wm:123'),
  'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6a/Cat%20photo.jpg/1600px-Cat%20photo.jpg',
 );
 assert.ok(!JSON.stringify(result).includes('Original.jpg'));
});

test('parseWikimedia falls back to the file title, License field and plain Artist values',()=>{
 const parsed=parseWikimedia({
  query:{
   pages:{
    '7':{
     pageid:7,
     title:'File:NoObjectName.jpg',
     imageinfo:[{
      url:'https://upload.wikimedia.org/wikipedia/commons/7/NoObjectName.jpg',
      extmetadata:{
       Artist:'Someone &amp; Everyone',
       License:'CC0 1.0',
      },
     }],
    },
    '8':{
     pageid:8,
     title:'File:ShortNameOther.jpg',
     imageinfo:[{
      url:'https://upload.wikimedia.org/wikipedia/commons/8/ShortNameOther.jpg',
      extmetadata:{
       LicenseShortName:{value:'Some unknown license'},
       License:{value:'CC BY 4.0'},
      },
     }],
    },
   },
  },
 });
 assert.equal(parsed.results[0].title,'File:NoObjectName.jpg');
 assert.equal(parsed.results[0].creator,'Someone & Everyone');
 assert.equal(parsed.results[0].license,'cc0');
 assert.equal(parsed.results[0].licenseUrl,'https://creativecommons.org/publicdomain/zero/1.0/');
 assert.equal(parsed.results[1].license,'by');
});

test('parseWikimedia strips HTML, entities and extra whitespace from the creator',()=>{
 const parsed=parseWikimedia({
  query:{
   pages:{
    '9':{
     pageid:9,
     title:'File:Formatted.jpg',
     imageinfo:[{
      url:'https://upload.wikimedia.org/wikipedia/commons/9/Formatted.jpg',
      extmetadata:{
       Artist:{value:'<a href="/wiki/John">John</a>&nbsp;&nbsp;<span>Smith</span></div>'},
       LicenseShortName:{value:'CC BY-SA 3.0'},
      },
     }],
    },
   },
  },
 });
 assert.equal(parsed.results[0].creator,'John Smith');
 assert.equal(parsed.results[0].license,'by-sa');
 assert.equal(parsed.results[0].licenseUrl,'https://creativecommons.org/licenses/by-sa/3.0/');
});

test('parseWikimedia only accepts https upload.wikimedia.org downloads and prefers the thumb',()=>{
 const parsed=parseWikimedia({
  query:{
   pages:{
    '11':{
     pageid:11,
     title:'File:EvilThumb.jpg',
     imageinfo:[{
      thumburl:'https://evil.example/thumb.jpg',
      url:'https://upload.wikimedia.org/wikipedia/commons/1/11/Original.jpg',
     }],
    },
    '12':{
     pageid:12,
     title:'File:EvilOriginal.jpg',
     imageinfo:[{
      thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Thumb.jpg/1600px-Thumb.jpg',
      url:'https://evil.example/original.jpg',
     }],
    },
    '13':{
     pageid:13,
     title:'File:HttpThumb.jpg',
     imageinfo:[{
      thumburl:'http://upload.wikimedia.org/wikipedia/commons/thumb/1/13/T.jpg/1600px-T.jpg',
      url:'https://upload.wikimedia.org/wikipedia/commons/1/13/Original.jpg',
     }],
    },
    '14':{
     pageid:14,
     title:'File:Bad.jpg',
     imageinfo:[{
      thumburl:'https://evil.example/t.jpg',
      url:'http://upload.wikimedia.org/wikipedia/commons/1/14/O.jpg',
     }],
    },
    '15':{
     pageid:15,
     title:'File:OnlyThumb.jpg',
     imageinfo:[{
      thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/T.jpg/1600px-T.jpg',
     }],
    },
    '16':{
     pageid:16,
     title:'File:Ftp.jpg',
     imageinfo:[{
      url:'ftp://upload.wikimedia.org/wikipedia/commons/1/16/O.jpg',
     }],
    },
   },
  },
 });
 assert.deepEqual(parsed.results.map(result=>result.id),['wm:11','wm:12','wm:13','wm:15']);
 assert.equal(parsed.downloads.get('wm:11'),'https://upload.wikimedia.org/wikipedia/commons/1/11/Original.jpg');
 assert.equal(parsed.downloads.get('wm:12'),'https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Thumb.jpg/1600px-Thumb.jpg');
 assert.equal(parsed.downloads.get('wm:13'),'https://upload.wikimedia.org/wikipedia/commons/1/13/Original.jpg');
 assert.equal(parsed.downloads.get('wm:15'),'https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/T.jpg/1600px-T.jpg');
});

test('parseWikimedia tolerates malformed responses and array-shaped pages',()=>{
 assert.equal(parseWikimedia(null).results.length,0);
 assert.equal(parseWikimedia({error:{code:'missing-function'}}).results.length,0);
 assert.equal(parseWikimedia({query:{pages:{}}}).results.length,0);
 assert.equal(parseWikimedia({query:{pages:{'1':{title:'File:X.jpg',imageinfo:[]}}}}).results.length,0);
 assert.equal(parseWikimedia({query:{pages:{'2':{title:'File:Y.jpg',imageinfo:[{url:'https://upload.wikimedia.org/y.jpg'}]}}}}).results.length,1);
 const array=parseWikimedia({
  query:{
   pages:[{
    pageid:3,
    title:'File:Array.jpg',
    imageinfo:[{url:'https://upload.wikimedia.org/a.jpg'}],
   }],
  },
 });
 assert.equal(array.results.length,1);
 assert.equal(array.results[0].id,'wm:3');
});

const PNG=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0]);
const JPEG=new Uint8Array([0xff,0xd8,0xff,0xe0,0,0,0,0]);
const GIF87=new Uint8Array([0x47,0x49,0x46,0x38,0x37,0x61,0,0,0]);
const GIF89=new Uint8Array([0x47,0x49,0x46,0x38,0x39,0x61,0,0,0]);
const WEBP=new Uint8Array([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50,0,0,0,0]);

function bytes(...values:number[]):Uint8Array{
 return new Uint8Array(values);
}

test('sniffImageType recognizes PNG, JPEG, GIF and WebP by magic bytes',()=>{
 assert.equal(sniffImageType(PNG),'png');
 assert.equal(sniffImageType(JPEG),'jpeg');
 assert.equal(sniffImageType(GIF87),'gif');
 assert.equal(sniffImageType(GIF89),'gif');
 assert.equal(sniffImageType(WEBP),'webp');
});

test('sniffImageType rejects truncated, SVG, HTML and unknown bytes',()=>{
 assert.equal(sniffImageType(new Uint8Array(0)),null);
 assert.equal(sniffImageType(PNG.slice(0,7)),null);
 assert.equal(sniffImageType(JPEG.slice(0,2)),null);
 assert.equal(sniffImageType(GIF87.slice(0,5)),null);
 assert.equal(sniffImageType(WEBP.slice(0,11)),null);
 assert.equal(
  sniffImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')),
  null,
 );
 assert.equal(
  sniffImageType(new TextEncoder().encode('<html><body>not an image</body></html>')),
  null,
 );
 assert.equal(sniffImageType(bytes(0x25,0x50,0x44,0x46)),null);
 assert.equal(sniffImageType(new Uint8Array(12).fill(0)),null);
 assert.equal(
  sniffImageType(new Uint8Array([0x52,0x49,0x46,0x46,0,0,0,0,0x58,0x45,0x42,0x50])),
  null,
 );
});

test('validateDownload accepts images and treats Content-Type as advisory only',()=>{
 const valid=validateDownload(PNG,'text/plain');
 assert.equal(valid.ext,'png');
 assert.equal(valid.bytes,PNG);
 assert.equal(validateDownload(JPEG,'image/png').ext,'jpg');
 assert.equal(validateDownload(GIF89,'image/png').ext,'gif');
 assert.equal(validateDownload(WEBP,'image/png').ext,'webp');
});

test('validateDownload rejects empty, oversized and non-image bytes',()=>{
 assert.throws(()=>validateDownload(new Uint8Array(0),'image/png'),/empty/i);
 assert.throws(()=>validateDownload(PNG,'image/png',PNG.length-1),/exceeds|limit/i);
 assert.equal(validateDownload(PNG,'image/png',PNG.length).ext,'png');
 assert.throws(
  ()=>validateDownload(new TextEncoder().encode('<html><body>x</body></html>'),'image/png'),
  /not a valid image/i,
 );
});

test('safeImageFileName makes a lowercase slug and appends collision suffixes',()=>{
 assert.equal(safeImageFileName('My Photo! #1','png',()=>false),'my-photo-1.png');
 assert.equal(safeImageFileName('  Hello--World  ','jpg',()=>false),'hello-world.jpg');
 assert.equal(safeImageFileName('!!!','png',()=>false),'image.png');
 assert.equal(safeImageFileName('a'.repeat(200),'png',()=>false),'a'.repeat(60)+'.png');
 assert.equal(
  safeImageFileName('Photo','png',name=>name==='photo.png'||name==='photo-2.png'),
  'photo-3.png',
 );
 const seen:string[]=[];
 const name=safeImageFileName('Logo','webp',candidate=>{
  seen.push(candidate);
  return candidate==='logo.webp';
 });
 assert.equal(name,'logo-2.webp');
 assert.deepEqual(seen,['logo.webp','logo-2.webp']);
});

test('attributionLine renders title, creator, license and source with Markdown escaping',()=>{
 const result:ImageResult={
  id:'wm:1',
  source:'wikimedia',
  title:'Cats] [and) dogs',
  creator:'Ann & Bob',
  license:'by-sa',
  licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',
  landingUrl:'https://commons.wikimedia.org/wiki/File:Cat.jpg',
  width:10,
  height:20,
 };
 const expected=String.raw`Image: [Cats\] \[and\) dogs](https://commons.wikimedia.org/wiki/File:Cat.jpg) by Ann \& Bob, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), via Wikimedia Commons`;
 assert.equal(attributionLine(result),expected);
});

test('attributionLine uses the Openverse label and escapes creator text',()=>{
 const line=attributionLine({
  id:'ov:1',
  source:'openverse',
  title:'Sketch',
  creator:'X)Y[Z',
  license:'cc0',
  licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',
  landingUrl:'https://example.org/sketch',
 });
 assert.ok(line.includes(String.raw`by X\)Y\[Z`));
 assert.ok(line.includes('[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)'));
 assert.ok(line.endsWith(', via Openverse'));
});

test('attributionLine omits the creator clause when there is no creator',()=>{
 const line=attributionLine({
  id:'ov:2',
  source:'openverse',
  title:'No creator',
  creator:'',
  license:'by',
  licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  landingUrl:'https://example.org/no-creator',
 });
 assert.ok(!line.includes(' by '));
 assert.ok(line.startsWith('Image: [No creator](https://example.org/no-creator), '));
});

test('embedMarkdown produces a wiki embed and ignores alt text',()=>{
 assert.equal(embedMarkdown('Attachments/cat.png'),'![[Attachments/cat.png]]');
 assert.equal(embedMarkdown('cat.png','A cat'),'![[cat.png]]');
});

test('ImageSearchSession merges both sources, filters licenses, dedupes and caps at 12',async()=>{
 const openverse=Array.from({length:10},(_,index)=>openverseItem(`o${index+1}`,index===5?'by-nc':'by'));
 const wikimedia=Array.from({length:10},(_,index)=>wikimediaItem(index+1,index===6?'CC BY-NC 4.0':'CC BY 4.0'));
 const {fetch,calls}=sessionPayload(
  {results:openverse},
  {query:{pages:Object.fromEntries(wikimedia.map(item=>[String(item.pageid),item]))}},
 );
 const session=new ImageSearchSession();
 const results=await session.search('cats',{fetch});
 assert.equal(results.length,12);
 assert.deepEqual(results.slice(0,4).map(result=>result.id),['ov:o1','wm:1','ov:o2','wm:2']);
 assert.ok(!results.some(result=>result.id==='ov:o6'));
 assert.ok(!results.some(result=>result.id==='wm:7'));
 assert.ok(results.every(result=>allowedLicense(result.license)));
 for(const result of results)assert.ok(session.downloadUrlFor(result.id));
 assert.equal(calls.length,2);
 assert.ok(calls[0].url.startsWith('https://api.openverse.org/v1/images/?'));
 assert.ok(calls[1].url.startsWith('https://commons.wikimedia.org/w/api.php?'));
});

test('ImageSearchSession results never contain download URLs',async()=>{
 const {fetch}=sessionPayload(
  {results:[openverseItem('a'),openverseItem('b')]},
  {query:{pages:{'1':wikimediaItem(1),'2':wikimediaItem(2)}}},
 );
 const session=new ImageSearchSession();
 const results=await session.search('x',{fetch});
 assert.equal(results.length,4);
 const serialized=JSON.stringify(results);
 for(const result of results){
  assert.ok(!serialized.includes(session.downloadUrlFor(result.id)));
  assert.ok(!('downloadUrl' in result));
  assert.deepEqual(Object.keys(result).sort(),['creator','height','id','landingUrl','license','licenseUrl','source','title','width']);
 }
});

test('ImageSearchSession filters restricted licenses unless allowed and never allows other',async()=>{
 const openverse={results:[
  openverseItem('cc0','cc0'),
  openverseItem('by','by'),
  openverseItem('bnc','by-nc'),
  openverseItem('other','sampling+'),
  openverseItem('bnd','by-nd'),
  openverseItem('bysa','by-sa'),
 ]};
 const wikimedia={query:{pages:Object.fromEntries([
  wikimediaItem(7,'CC0 1.0'),
  wikimediaItem(8,'CC BY-NC-SA 4.0'),
  wikimediaItem(9,'Public domain mark 1.0'),
  wikimediaItem(10,'CC BY-NC-ND 4.0'),
  wikimediaItem(11,'CC BY 4.0'),
  wikimediaItem(12,'Some weird license'),
 ].map(item=>[String(item.pageid),item]))}};
 const {fetch}=sessionPayload(openverse,wikimedia);
 const session=new ImageSearchSession();
 const defaultResults=await session.search('x',{fetch});
 const defaultIds=new Set(defaultResults.map(result=>result.id));
 for(const id of ['ov:cc0','ov:by','ov:bysa','wm:7','wm:9','wm:11'])assert.ok(defaultIds.has(id),id);
 for(const id of ['ov:bnc','ov:bnd','ov:other','wm:8','wm:10','wm:12'])assert.ok(!defaultIds.has(id),id);
 const restrictedResults=await new ImageSearchSession().search('x',{fetch,includeRestricted:true});
 const restrictedIds=new Set(restrictedResults.map(result=>result.id));
 for(const id of ['ov:bnc','ov:bnd','wm:8','wm:10'])assert.ok(restrictedIds.has(id),id);
 assert.ok(!restrictedIds.has('ov:other'));
 assert.ok(!restrictedIds.has('wm:12'));
});

test('ImageSearchSession asks Openverse for all licenses when restricted are allowed',async()=>{
 const {fetch,calls}=sessionPayload({results:[]},{query:{pages:{}}});
 await new ImageSearchSession().search('x',{fetch,includeRestricted:true});
 const openverseCall=calls.find(call=>call.url.startsWith('https://api.openverse.org/'));
 assert.ok(openverseCall);
 assert.equal(new URL(openverseCall.url).searchParams.get('license_type'),'all');
});

test('ImageSearchSession isolates a failing source',async()=>{
 const {fetch}=sessionPayload(
  {results:[openverseItem('ok')]},
  {query:{pages:{'1':wikimediaItem(1)}}},
  {failWikimedia:true},
 );
 const session=new ImageSearchSession();
 const results=await session.search('x',{fetch});
 assert.equal(results.length,1);
 assert.equal(results[0].id,'ov:ok');
 assert.equal(session.downloadUrlFor('ov:ok'),'https://api.openverse.org/v1/images/ok/thumb/?full_size=true&compressed=true');
});

test('ImageSearchSession isolates a malformed response from one source',async()=>{
 const {fetch}=sessionPayload({results:[openverseItem('ok')]},{query:{pages:{}}}, {breakWikimedia:true});
 const results=await new ImageSearchSession().search('x',{fetch});
 assert.deepEqual(results.map(result=>result.id),['ov:ok']);
});

test('ImageSearchSession returns an empty list when every source fails',async()=>{
 const {fetch}=sessionPayload({results:[]},{query:{pages:{}}},{failOpenverse:true,failWikimedia:true});
 assert.deepEqual(await new ImageSearchSession().search('x',{fetch}),[]);
});

test('ImageSearchSession dedupes repeated ids',async()=>{
 const {fetch}=sessionPayload(
  {results:[openverseItem('dup'),openverseItem('dup'),openverseItem('other')]},
  {query:{pages:{'1':wikimediaItem(1)}}},
 );
 const results=await new ImageSearchSession().search('x',{fetch});
 assert.equal(results.filter(result=>result.id==='ov:dup').length,1);
});

test('ImageSearchSession returns at most 12 results',async()=>{
 const openverse=Array.from({length:8},(_,index)=>openverseItem(`o${index}`));
 const wikimedia=Array.from({length:8},(_,index)=>wikimediaItem(index));
 const {fetch}=sessionPayload(
  {results:openverse},
  {query:{pages:Object.fromEntries(wikimedia.map(item=>[String(item.pageid),item]))}},
 );
 const results=await new ImageSearchSession().search('x',{fetch});
 assert.equal(results.length,12);
 assert.ok(results.every(result=>allowedLicense(result.license)));
});

test('ImageSearchSession forwards the abort signal to both requests',async()=>{
 const controller=new AbortController();
 const {fetch,calls}=sessionPayload({results:[]},{query:{pages:{}}});
 const results=await new ImageSearchSession().search('x',{fetch,signal:controller.signal});
 assert.deepEqual(results,[]);
 assert.equal(calls.length,2);
 assert.ok(calls.every(call=>call.init?.signal===controller.signal));
});

test('ImageSearchSession accepts a default fetch in the constructor',async()=>{
 const {fetch}=sessionPayload({results:[openverseItem('a')]},{query:{pages:{}}});
 const results=await new ImageSearchSession(fetch).search('x');
 assert.equal(results.length,1);
 assert.equal(results[0].id,'ov:a');
});

test('downloadUrlFor throws for an unknown id',()=>{
 assert.throws(()=>new ImageSearchSession().downloadUrlFor('nope'),/Unknown image id/);
});
test('normalizeLicense does not read "by" in ordinary prose as CC BY',()=>{
 assert.equal(normalizeLicense('All rights reserved by Getty'),'other');
 assert.equal(normalizeLicense('Photo by Ann'),'other');
 assert.equal(normalizeLicense('cc-by-4.0'),'by');
 assert.equal(allowedLicense('All rights reserved by Getty'),false);
});

test('parseOpenverse drops ids that could reshape the proxy URL and never downloads from the origin host',()=>{
 const parsed=parseOpenverse({results:[
  openverseItem('../../evil'),
  openverseItem('a?b'),
  openverseItem('0b8f3c2e-1d4a-4c5b-9e6f-7a8b9c0d1e2f'),
 ]});
 assert.deepEqual(parsed.results.map(r=>r.id),['ov:0b8f3c2e-1d4a-4c5b-9e6f-7a8b9c0d1e2f']);
 for(const url of parsed.downloads.values())assert.ok(url.startsWith('https://api.openverse.org/v1/images/'));
});

test('parseWikimedia percent-encodes the landing page title',()=>{
 const parsed=parseWikimedia({query:{pages:{'1':wikimediaItem(1,'CC0','File:A (b)?#c.jpg')}}});
 assert.equal(parsed.results[0].landingUrl,'https://commons.wikimedia.org/wiki/File:A_(b)%3F%23c.jpg');
});

test('safeImageFileName avoids Windows device names and stays a plain file name',()=>{
 for(const title of ['CON','nul','Com1','LPT9']){
  const name=safeImageFileName(title,'png',()=>false);
  assert.match(name,/^[a-z0-9-]+-image\.png$/);
 }
 assert.equal(safeImageFileName('../../.obsidian/plugins/x','png',()=>false),'obsidian-plugins-x.png');
 assert.equal(safeImageFileName('a/b\\c:d','../exe',()=>false),'a-b-c-d.img');
});

test('attributionLine neutralises HTML, embeds, links and line breaks from third-party text',()=>{
 const line=attributionLine({
  id:'wm:1',source:'wikimedia',
  title:'<img src="https://tracker.example/x.png">\n# Heading ![[Secret]]',
  creator:'[evil](https://evil.example) <script>',
  license:'by',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  landingUrl:'https://example.org/a b)(c',
 });
 assert.ok(!line.includes('\n'));
 assert.ok(!/(^|[^\\])</.test(line),'unescaped <');
 assert.ok(!/(^|[^\\])!\[/.test(line),'unescaped embed');
 assert.ok(line.includes('(https://example.org/a%20b%29%28c)'));
 assert.ok(!line.includes('](https://evil.example)'));
});

test('attributionLine drops non-https link targets',()=>{
 const line=attributionLine({
  id:'ov:a',source:'openverse',title:'T',creator:'',license:'cc0',
  licenseUrl:'javascript:alert(1)',landingUrl:'http://example.org/x',
 });
 assert.equal(line,'Image: T, CC0, via Openverse');
});

test('parseWikimedia accepts thumbnails on thumb.wikimedia.org (current Commons API)',()=>{
 const parsed=parseWikimedia({query:{pages:{'21':{title:'File:Chalk.jpg',imageinfo:[{url:'https://upload.wikimedia.org/wikipedia/commons/1/17/Chalk.jpg',thumburl:'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/Chalk.jpg/1600px-Chalk.jpg',extmetadata:{LicenseShortName:{value:'CC BY-SA 3.0'}}}]}}}});
 assert.equal(parsed.downloads.get('wm:21'),'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/Chalk.jpg/1600px-Chalk.jpg');
 assert.equal(parseWikimedia({query:{pages:{'22':{title:'File:X.jpg',imageinfo:[{thumburl:'https://thumb.wikimedia.org.evil.example/x.jpg'}]}}}}).results.length,0);
});

test('safeImageFileName avoids COM0 and LPT0, which Windows paths reject',()=>{
 assert.equal(safeImageFileName('COM0','png',()=>false),'com0-image.png');
 assert.equal(safeImageFileName('lpt0','jpg',()=>false),'lpt0-image.jpg');
});

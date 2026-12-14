const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {ingestFresh,readingOrder}=require('./helpers/app-chapter-identity.cjs');
const api='https://api.mangadex.org',web='https://mangadex.org',mid='a77742b1-befd-49a4-bff5-1ad4e6b0ef7b',cid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const ok=(body,statusCode=200)=>({statusCode,body:JSON.stringify(body)});
const manga=(id=mid)=>({id,attributes:{title:{'ja-ro':'Chainsaw Man'},altTitles:[{en:'CSM'},{zh:'电锯人'},{'zh-hk':'鏈鋸人'}],description:{en:'EN',zh:'简介'},status:'completed',tags:[{attributes:{name:{en:'Action'}}}]},
 relationships:[{type:'cover_art',attributes:{fileName:'c.jpg'}},{type:'author',attributes:{name:'Fujimoto'}},{type:'artist',attributes:{name:'Fujimoto'}}]});
const chapter=(n,lang='zh-hk',vol=null,title=null)=>({id:cid(n),attributes:{volume:vol,chapter:String(n),title,translatedLanguage:lang,publishAt:'2020-01-0'+(n%9+1)+'T00:00:00+00:00'},relationships:[{type:'scanlation_group',attributes:{name:'組'+n}}]});
function load(get,prefs={}){
 const calls=[];class Client{get(url,headers){calls.push({url,headers});return get(url);}}
 class SharedPreferences{get(k){return prefs[k];}}
 const context=vm.createContext({Client,SharedPreferences,MProvider:class{}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../javascript/manga/src/zh/mangadex.js'),'utf8')+';globalThis.ext=new DefaultExtension()',context);
 return {ext:context.ext,calls,q:i=>new URL(calls[i].url)};
}
test('MangaDex has a unique manga source ID',()=>{
 const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,'../'+f),'utf8'));
 const entry=read('index.json').find(x=>x.id===1827634466);assert.equal(entry.name,'MangaDex');assert.equal(entry.isNsfw,false);assert.ok(![...read('anime_index.json'),...read('novel_index.json')].some(x=>x.id===entry.id));
});
test('lists ask for Chinese translations and safe ratings, send the app User-Agent and prefer Traditional titles',async()=>{
 const t=load(async()=>ok({result:'ok',data:[manga()],total:45}));
 const p=await t.ext.getPopular(2);assert.deepEqual(JSON.parse(JSON.stringify(p.list[0])),{name:'鏈鋸人',link:web+'/title/'+mid,imageUrl:'https://uploads.mangadex.org/covers/'+mid+'/c.jpg.256.jpg'});assert.equal(p.hasNextPage,true);
 const u=t.q(0);assert.equal(u.searchParams.get('offset'),'20');assert.equal(u.searchParams.get('order[followedCount]'),'desc');
 assert.deepEqual(u.searchParams.getAll('availableTranslatedLanguage[]'),['zh-hk','zh']);assert.deepEqual(u.searchParams.getAll('contentRating[]'),['safe','suggestive']);
 assert.equal(t.calls[0].headers['User-Agent'],'Mangayomi');
 assert.equal((await t.ext.getLatestUpdates(3)).hasNextPage,false);assert.equal(t.q(1).searchParams.get('order[latestUploadedChapter]'),'desc');
 await t.ext.search('鏈鋸 & 人',1,t.ext.getFilterList());assert.equal(t.q(2).searchParams.get('title'),'鏈鋸 & 人');assert.equal(t.q(2).searchParams.get('order[relevance]'),'desc');
 await t.ext.search('',1,t.ext.getFilterList());assert.equal(t.q(3).searchParams.get('order[followedCount]'),'desc');assert.equal(t.q(3).searchParams.get('title'),null);
 const tc=load(async()=>ok({result:'ok',data:[],total:0}),{languages:'zh'});await tc.ext.getPopular(1);assert.deepEqual(tc.q(0).searchParams.getAll('availableTranslatedLanguage[]'),['zh']);
});
test('detail reads every feed page and keeps reading order through app ingestion',async()=>{
 const feed=Array.from({length:600},(_,i)=>chapter(i+1,i%2?'zh':'zh-hk',i<2?'1':null,i===0?'開始':null));
 const t=load(async url=>{const u=new URL(url);if(u.pathname==='/manga/'+mid)return ok({result:'ok',data:manga()});const off=Number(u.searchParams.get('offset'));return ok({result:'ok',data:feed.slice(off,off+500),total:feed.length});});
 const d=await t.ext.getDetail(web+'/title/'+mid+'/chainsaw-man');
 assert.equal(d.name,'鏈鋸人');assert.equal(d.description,'简介');assert.equal(d.status,1);assert.equal(d.author,'Fujimoto');assert.deepEqual(Array.from(d.genre),['Action']);assert.equal(d.imageUrl,'https://uploads.mangadex.org/covers/'+mid+'/c.jpg');
 assert.equal(d.chapters.length,600);assert.equal(d.chapters.at(-1).name,'0001｜第１卷 第１話 開始');assert.equal(d.chapters.at(-1).scanlator,'組1（繁）');assert.equal(d.chapters.at(-2).scanlator,'組2（簡）');
 assert.equal(d.chapters[0].url,web+'/chapter/'+cid(600));assert.equal(d.chapters.at(-1).dateUpload,String(Date.parse('2020-01-02T00:00:00+00:00')));
 assert.equal(ingestFresh(d.name,Array.from(d.chapters)).length,600);assert.deepEqual(readingOrder(d.name,d.chapters).slice(0,2).map(c=>c.url),[web+'/chapter/'+cid(1),web+'/chapter/'+cid(2)]);
 assert.ok(t.calls.some(c=>new URL(c.url).searchParams.get('offset')==='500'));
});
test('pages come from the at-home server; bad URLs and API failures fail clearly',async()=>{
 const t=load(async()=>ok({result:'ok',baseUrl:'https://x.mangadex.network',chapter:{hash:'abc123',data:['1.png','2.png']}}));
 const pages=await t.ext.getPageList(web+'/chapter/'+cid(1));assert.deepEqual(Array.from(pages,p=>p.url),['https://x.mangadex.network/data/abc123/1.png','https://x.mangadex.network/data/abc123/2.png']);assert.equal(pages[0].headers['User-Agent'],'Mangayomi');
 await assert.rejects(load(async()=>ok({result:'ok',baseUrl:'https://x.mangadex.network',chapter:{hash:'abc',data:[]}})).ext.getPageList(web+'/chapter/'+cid(1)),/MD-PAGES/);
 for(const url of ['https://mangadex.org.evil.test/title/'+mid,'javascript:alert(1)',web+'/title/x'])await assert.rejects(load(async()=>assert.fail()).ext.getDetail(url),/MD-URL/);
 await assert.rejects(load(async()=>({statusCode:403,body:'Bot challenge not passed'})).ext.getPopular(1),/MD-JSON/);
 await assert.rejects(load(async()=>ok({result:'error'},429)).ext.getPopular(1),/MD-RATE/);
});

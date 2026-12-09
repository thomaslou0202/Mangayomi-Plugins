const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {ingestFresh}=require('./helpers/app-chapter-identity.cjs');
const api='https://nhentai.net/api/v2';
const reply=(body,statusCode=200)=>({statusCode,body:typeof body==='string'?body:JSON.stringify(body)});
const item=id=>({id,media_id:String(id+1000),english_title:'E'+id,japanese_title:'J'+id,thumbnail:`galleries/${id+1000}/thumb.webp`});
const gallery=(id=704223,pages=[2,1,3])=>({id,media_id:'4389371',title:{english:'English',japanese:'日本語',pretty:'p'},cover:{path:'galleries/4389371/cover.jpg.webp'},thumbnail:{path:'galleries/4389371/thumb.webp'},
 upload_date:1796797179,num_pages:pages.length,scanlator:'',tags:[{type:'artist',name:'zol'},{type:'tag',name:'femdom'},{type:'language',name:'chinese'},{type:'parody',name:'original'}],
 pages:pages.map(n=>({number:n,path:`galleries/4389371/${n}.jpg`}))});
function load(get,prefs={}){
 const calls=[];class Client{get(url,headers){calls.push({url,headers});return get(url);}}
 class SharedPreferences{get(k){return k in prefs?prefs[k]:null;}}
 const context=vm.createContext({Client,SharedPreferences,MProvider:class{}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../javascript/manga/src/zh/nhentai.js'),'utf8')+';globalThis.ext=new DefaultExtension()',context);
 return {ext:context.ext,calls,query:i=>new URL(calls[i].url).searchParams};
}
test('nhentai has a unique NSFW manga source ID',()=>{
 const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,'../'+f),'utf8'));
 const entry=read('index.json').find(x=>x.id===1827634464);assert.equal(entry.name,'nhentai');assert.equal(entry.isNsfw,true);assert.ok(![...read('anime_index.json'),...read('novel_index.json')].some(x=>x.id===entry.id));
});
test('lists add the chosen language and follow API pagination',async()=>{
 const t=load(async()=>reply({result:[item(1),item(2)],num_pages:3}));
 const p=await t.ext.getPopular(1);assert.deepEqual(JSON.parse(JSON.stringify(p.list[0])),{name:'J1',link:'https://nhentai.net/g/1/',imageUrl:'https://t1.nhentai.net/galleries/1001/thumb.webp'});assert.equal(p.hasNextPage,true);
 assert.equal(t.query(0).get('query'),'language:chinese');assert.equal(t.query(0).get('sort'),'popular-week');assert.equal(t.calls[0].headers.Referer,'https://nhentai.net/');
 assert.equal((await t.ext.getLatestUpdates(3)).hasNextPage,false);assert.equal(t.query(1).get('sort'),'date');assert.equal(t.query(1).get('page'),'3');
 const f=t.ext.getFilterList();f[0].state=4;await t.ext.search('純愛 & x',1,f);assert.equal(t.query(2).get('query'),'純愛 & x language:chinese');assert.equal(t.query(2).get('sort'),'popular-month');
 await t.ext.search('language:english tag:"big breasts"',1,[]);assert.equal(t.query(3).get('query'),'language:english tag:"big breasts"');
 const all=load(async()=>reply({result:[],num_pages:0}),{language:''});await all.ext.getPopular(1);assert.equal(all.query(0).get('query'),'pages:>0');
});
test('a gallery number opens that gallery, and a missing one is searched as a keyword',async()=>{
 const t=load(async url=>url.endsWith('/galleries/704223')?reply(gallery()):url.includes('/galleries/')?reply({error:'Gallery not found'},404):reply({result:[item(5)],num_pages:1}));
 const hit=await t.ext.search('704223',1,[]);assert.equal(hit.list.length,1);assert.equal(hit.list[0].name,'日本語');assert.equal(hit.list[0].link,'https://nhentai.net/g/704223/');
 const miss=await t.ext.search('2024',1,[]);assert.equal(miss.list[0].name,'J5');assert.equal(t.query(2).get('query'),'2024 language:chinese');
});
test('detail maps tags and gives one chapter the app keeps; pages come sorted with the Referer',async()=>{
 const t=load(async()=>reply(gallery()));const d=await t.ext.getDetail('https://nhentai.net/g/704223/');
 assert.equal(d.name,'日本語');assert.equal(d.author,'zol');assert.deepEqual(Array.from(d.genre),['femdom']);assert.equal(d.status,1);assert.match(d.description,/原作：original\n語言：chinese/);
 assert.equal(d.imageUrl,'https://t1.nhentai.net/galleries/4389371/cover.jpg.webp');assert.equal(d.chapters[0].dateUpload,'1796797179000');assert.equal(ingestFresh(d.name,Array.from(d.chapters)).length,1);
 const pages=await t.ext.getPageList(d.chapters[0].url);assert.deepEqual(Array.from(pages,p=>p.url.split('/').pop()),['1.jpg','2.jpg','3.jpg']);assert.equal(pages[0].url,'https://i1.nhentai.net/galleries/4389371/1.jpg');assert.equal(pages[0].headers.Referer,'https://nhentai.net/');
});
test('bad URLs, wrong galleries, odd paths and Cloudflare pages fail clearly',async()=>{
 for(const url of ['https://nhentai.net.evil.test/g/1/','javascript:alert(1)','https://nhentai.net/g/abc/'])await assert.rejects(load(async()=>assert.fail()).ext.getDetail(url),/NH-URL/);
 await assert.rejects(load(async()=>reply(gallery(5))).ext.getDetail('https://nhentai.net/g/704223/'),/NH-DETAIL/);
 const odd=gallery();odd.pages[0].path='https://evil.test/x.jpg';await assert.rejects(load(async()=>reply(odd)).ext.getPageList('704223'),/NH-PAGES/);
 await assert.rejects(load(async()=>reply('<title>Just a moment...</title>',200)).ext.getPopular(1),/NH-JSON/);
 await assert.rejects(load(async()=>reply('',503)).ext.getPopular(1),/NH-HTTP/);
});

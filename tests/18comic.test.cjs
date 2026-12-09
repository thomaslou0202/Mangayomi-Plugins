const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {Document}=require('./helpers/harness.cjs');
const {ingestFresh,readingOrder}=require('./helpers/app-chapter-identity.cjs');
const base='https://18comic.vip',cdn='https://cdn-msp3.18comic.vip';
const reply=(body,statusCode=200)=>({statusCode,body});
const card=(id,lazy=true)=>`<div class="p-b-15 p-l-5"><div class="thumb-overlay"><a href="/album/${id}/slug-${id}"><img src="${lazy?cdn+'/media/albums/blank.jpg':cdn+'/media/albums/'+id+'_3x4.jpg'}" ${lazy?`data-original="${cdn}/media/albums/${id}_3x4.jpg"`:''} title="作品${id}"></a></div><span class="video-title">作品${id}</span></div>`;
const list=(ids,next)=>`<div class="well well-sm">結果</div>${ids.map((id,i)=>card(id,i>0)).join('')}<ul class="pagination"><li><a href="${base}/albums?o=mv&page=${next||1}">${next||1}</a></li></ul>`;
const eps=n=>`<div class="episode"><ul>${Array.from({length:n},(_,i)=>`<a href="/photo/${900+i}" data-index="${i}"><li><h3 class="h2_series"> 第${i+1}話 標題${i+1} </h3></li></a>`).join('')}</ul></div>`;
const album=(id,episodes=0)=>`<h1 class="book-name" id="book-name">秘密教学 / 秘密の授業</h1><div id="album_photo_cover"><img itemprop="image" src="${cdn}/media/albums/${id}.jpg"></div>
 ${'<span itemprop="genre"><a name="vote_" href="#">連載中</a><a name="vote_" href="#">劇情</a></span>'.repeat(2)}
 ${'<span itemprop="author" data-type="author"><a name="vote_" href="#">美娜讚</a><a name="vote_267050" href="#">讀者亂標</a></span>'.repeat(2)}
 <div class="p-t-5 p-b-5">敘述：完整介紹</div>${episodes?eps(episodes).repeat(2):''}`;
const photo=(aid,files,scramble=220980)=>`<script>var scramble_id = ${scramble};\nvar aid = ${aid};</script>${files.map(f=>`<div id="${f}"><img src="${cdn}/media/albums/blank.jpg" data-original="${cdn}/media/photos/${aid}/${f}?pc=1" id="album_photo_${f}"></div>`).join('')}`;
function load(get=async()=>assert.fail('Unexpected request'),prefs={}){
 const calls=[];class Client{get(url,headers){calls.push({url,headers});return get(url);}}
 class SharedPreferences{get(k){return prefs[k];}}
 const context=vm.createContext({Document,Client,SharedPreferences,MProvider:class{}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../javascript/manga/src/zh/18comic.js'),'utf8')+';globalThis.ext=new DefaultExtension();globalThis.md5=jmMd5;globalThis.strips=jmStrips',context);
 return {ext:context.ext,calls,context};
}
test('18comic has a unique NSFW manga source ID',()=>{
 const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,'../'+f),'utf8'));
 const entry=read('index.json').find(x=>x.id===1827634465);assert.equal(entry.name,'禁漫天堂');assert.equal(entry.isNsfw,true);assert.ok(![...read('anime_index.json'),...read('novel_index.json')].some(x=>x.id===entry.id));
});
test('strip counts match the site get_num() and MD5 is correct',()=>{
 const {context}=load();assert.equal(context.md5('abc'),'900150983cd24fb0d6963f7d28e17f72');
 // Values read from the site's own get_num() on 2026-12-09.
 for(const [aid,file,n] of [[1114751,'00001',8],[1114751,'00002',10],[1114751,'00125',4],[300000,'00001',16],[300000,'00007',2],[250000,'00003',10],[421926,'00010',16]])assert.equal(context.strips(aid,file),n,`${aid}/${file}`);
});
test('lists read lazy covers, skip duplicates and follow the pager; search and sort build site URLs',async()=>{
 const t=load(async url=>reply(url.includes('page=2')?list([5,5,6]):list([1,2],2)));
 const p=await t.ext.getPopular(1);assert.equal(p.list.length,2);assert.equal(p.hasNextPage,true);assert.equal(t.calls[0].url,base+'/albums?o=mv&page=1');
 assert.deepEqual(JSON.parse(JSON.stringify(p.list[1])),{name:'作品2',link:base+'/album/2/',imageUrl:cdn+'/media/albums/2_3x4.jpg'});
 const two=await t.ext.getLatestUpdates(2);assert.equal(two.list.length,2);assert.equal(two.hasNextPage,false);assert.equal(t.calls[1].url,base+'/albums?o=mr&page=2');
 const f=t.ext.getFilterList();f[0].state=3;await t.ext.search('純愛 & x',1,f);assert.equal(t.calls[2].url,base+'/search/photos?search_query=%E7%B4%94%E6%84%9B%20%26%20x&o=tf&page=1');
 await t.ext.search('',1,f);assert.equal(t.calls[3].url,base+'/albums?o=tf&page=1');
 const direct=await t.ext.search('jm1114751',1,[]);assert.equal(direct.list[0].link,base+'/album/1114751/');assert.equal(t.calls.length,4);
 const mirror=load(async()=>reply(list([1])),{domain:'18comic.ink'});await mirror.ext.getPopular(1);assert.equal(mirror.calls[0].url,'https://18comic.ink/albums?o=mv&page=1');assert.equal(mirror.calls[0].headers.Referer,'https://18comic.ink/');
 const bad=load(async()=>reply(list([1])),{domain:'evil.test'});await bad.ext.getPopular(1);assert.equal(bad.calls[0].url,base+'/albums?o=mv&page=1');
});
test('a search with no hits is empty, not the recommended albums under the notice',async()=>{
 const none=`<div class="well well-sm">搜尋: 無此作品 查無A漫. 找不到相符的內容</div>${card(7)}${card(8)}`;
 const r=await load(async()=>reply(none)).ext.search('無此作品',1,[]);assert.equal(r.list.length,0);assert.equal(r.hasNextPage,false);
});
test('detail reads the page once though the site repeats every block, and chapters keep reading order',async()=>{
 const d=await load(async()=>reply(album(1114751,3))).ext.getDetail(base+'/album/1114751/slug');
 assert.equal(d.name,'秘密教学 / 秘密の授業');assert.equal(d.author,'美娜讚');assert.deepEqual(Array.from(d.genre),['連載中','劇情']);assert.equal(d.status,0);assert.equal(d.description,'完整介紹');
 assert.equal(d.chapters.length,3);assert.equal(d.chapters[0].name,'0003｜第３話 標題３');assert.equal(d.chapters.at(-1).url,base+'/photo/900');
 assert.equal(ingestFresh(d.name,Array.from(d.chapters)).length,3);assert.deepEqual(readingOrder(d.name,d.chapters).map(c=>c.url.split('/').pop()),['900','901','902']);
 const one=await load(async()=>reply(album(77))).ext.getDetail(base+'/album/77/');assert.deepEqual(JSON.parse(JSON.stringify(one.chapters)),[{name:'單本',url:base+'/photo/77',dateUpload:'',scanlator:''}]);
});
test('pages of scrambled chapters carry the strip count; old chapters and GIFs do not',async()=>{
 const pages=await load(async()=>reply(photo(1114751,['00001.webp','00002.webp','00003.gif']))).ext.getPageList(base+'/photo/1114751');
 assert.deepEqual(Array.from(pages,p=>p.url),[cdn+'/media/photos/1114751/00001.webp?pc=1#mgy-strips=8',cdn+'/media/photos/1114751/00002.webp?pc=1#mgy-strips=10',cdn+'/media/photos/1114751/00003.gif?pc=1']);
 assert.equal(pages[0].headers.Referer,base+'/');
 const old=await load(async()=>reply(photo(146418,['00001.webp']))).ext.getPageList(base+'/photo/146418');assert.equal(old[0].url,cdn+'/media/photos/146418/00001.webp?pc=1');
});
test('bad URLs, Cloudflare pages, odd images and changed markup fail clearly',async()=>{
 for(const url of ['javascript:alert(1)',base+'/photo/1',base+'/album/x/'])await assert.rejects(load().ext.getDetail(url),/JM-URL/);
 await assert.rejects(load(async()=>reply('<title>Just a moment...</title>',403)).ext.getPopular(1),/JM-HTTP/);
 await assert.rejects(load(async()=>reply('<html>changed</html>')).ext.getPopular(1),/JM-LIST/);
 await assert.rejects(load(async()=>reply('<html></html>')).ext.getDetail(base+'/album/1/'),/JM-DETAIL/);
 await assert.rejects(load(async()=>reply(photo(1,['a.webp']).replace(/var aid = 1;/,''))).ext.getPageList(base+'/photo/1'),/JM-PAGES/);
 await assert.rejects(load(async()=>reply(photo(1,['a.webp']).replace(cdn+'/media/photos','https://evil.test/x'))).ext.getPageList(base+'/photo/1'),/JM-PAGES/);
});

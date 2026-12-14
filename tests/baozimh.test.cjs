const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {Document}=require('./helpers/harness.cjs');
const {ingestFresh,readingOrder}=require('./helpers/app-chapter-identity.cjs');
const base='https://www.twmanga.com',cover='https://static-tw.baozimh.com/cover/';
const reply=(body,statusCode=200)=>({statusCode,body:typeof body==='string'?body:JSON.stringify(body)});
const card=id=>`<div class="comics-card"><a href="/comic/${id}" title="作品${id}" class="comics-card__poster"><amp-img src="${cover}${id}.jpg?w=285&amp;h=375&amp;q=100"></amp-img></a><a href="/comic/${id}" class="comics-card__info"><h3 class="comics-card__title">作品${id}</h3></a></div>`;
const item=(id,section,slot,title)=>`<a href="/user/page_direct?comic_id=c1&amp;section_slot=${section}&amp;chapter_slot=${slot}" class="comics-chapters__item"><div><span>${title}</span></div></a>`;
const detail=`<amp-img src="${cover}default_cover.png"></amp-img><amp-img src="${cover}c1.jpg?w=285&amp;h=375&amp;q=100"></amp-img><h1 class="comics-detail__title"> 妖神記 </h1><div class="comics-detail__author"> 踏雪動漫 </div>
 <div class="tag-list"><span class="tag">連載中</span><span class="tag"> 國漫 </span><span class="tag"> 熱血 </span><span class="tag"> </span></div><p class="comics-detail__desc"> 簡介 </p>
 <div class="section-title">最新章節</div>${item('c1',0,2,'第3話 新')}${item('c1',0,1,'第2話')}
 <div class="section-title">章節目錄</div><div id="chapter-items">${item('c1',0,0,'第1話 重生')}${item('c1',0,1,'第2話')}</div><div id="chapters_other_list">${item('c1',0,2,'第3話 新')}${item('c1',1,0,'番外')}</div>`;
const reader=(urls,next)=>`<ul class="comic-contain">${urls.map(u=>`<amp-img class="comic-contain__item" src="https://s1.bzcdn.net/scomic/c1/0/0-ab/${u}.jpg"></amp-img>`).join('')}</ul>${next?`<a href="${next}">下一頁</a>`:'<a href="https://tw.twmanga.com/comic/chapter/c1/0_1.html">下一話</a>'}`;
function load(get=async()=>assert.fail('Unexpected request')){
 const calls=[];class Client{get(url,headers){calls.push({url,headers});return get(url);}}
 const context=vm.createContext({Document,Client,MProvider:class{}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../javascript/manga/src/zh/baozimh.js'),'utf8')+';globalThis.ext=new DefaultExtension()',context);
 return {ext:context.ext,calls};
}
test('包子漫畫 has a unique manga source ID',()=>{
 const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,'../'+f),'utf8'));
 const entry=read('index.json').find(x=>x.id===1827634467);assert.equal(entry.name,'包子漫畫');assert.equal(entry.isNsfw,false);assert.ok(![...read('anime_index.json'),...read('novel_index.json')].some(x=>x.id===entry.id));
});
test('popular and category browsing use the list API; latest and search read site pages',async()=>{
 const items=n=>Array.from({length:n},(_,i)=>({comic_id:'c'+i,name:'名'+i,topic_img:'c'+i+'.jpg'}));
 const t=load(async url=>url.includes('/api/')?reply({next:url.includes('page=9')?'':'/api/next',items:url.includes('page=9')?items(3):items(36)}):reply(`<div class="pure-g">${card('a')}${card('a')}${card('b')}</div>`));
 const p=await t.ext.getPopular(1);assert.equal(p.list.length,36);assert.equal(p.hasNextPage,true);assert.deepEqual(JSON.parse(JSON.stringify(p.list[0])),{name:'名0',link:base+'/comic/c0',imageUrl:cover+'c0.jpg?w=285&h=375&q=100'});
 assert.equal(t.calls[0].url,base+'/api/bzmhq/amp_comic_list?type=all&region=all&state=all&filter=*&page=1&limit=36&language=tw');
 const f=t.ext.getFilterList();f[0].state=f[0].values.findIndex(v=>v.value==='gufeng');f[1].state=2;f[2].state=2;
 const g=await t.ext.search('',9,f);assert.equal(g.hasNextPage,false);assert.equal(t.calls[1].url,base+'/api/bzmhq/amp_comic_list?type=gufeng&region=jp&state=pub&filter=*&page=9&limit=36&language=tw');
 const l=await t.ext.getLatestUpdates(1);assert.equal(l.list.length,2);assert.equal(t.calls[2].url,base+'/list/new');assert.equal((await t.ext.getLatestUpdates(2)).list.length,0);
 const s=await t.ext.search('海賊 & 王',1,f);assert.equal(s.list[1].name,'作品b');assert.equal(t.calls[3].url,base+'/search?q=%E6%B5%B7%E8%B3%8A%20%26%20%E7%8E%8B');
 assert.equal((await load(async()=>reply('<div class="pure-g"></div>')).ext.search('無',1,f)).list.length,0);
});
test('detail merges the repeated chapter blocks into reading order the app keeps',async()=>{
 const t=load(async()=>reply(detail));const d=await t.ext.getDetail(base+'/comic/c1');
 assert.equal(d.name,'妖神記');assert.equal(d.author,'踏雪動漫');assert.deepEqual(Array.from(d.genre),['國漫','熱血']);assert.equal(d.status,0);assert.equal(d.description,'簡介');assert.equal(d.imageUrl,cover+'c1.jpg?w=285&h=375&q=100');
 assert.deepEqual(Array.from(d.chapters,c=>c.name),['0004｜番外','0003｜第３話 新','0002｜第２話','0001｜第１話 重生']);assert.equal(d.chapters.at(-1).url,base+'/comic/chapter/c1/0_0.html');assert.equal(d.chapters[0].url,base+'/comic/chapter/c1/1_0.html');
 assert.equal(ingestFresh(d.name,Array.from(d.chapters)).length,4);assert.deepEqual(readingOrder(d.name,d.chapters).map(c=>c.url.split('/').pop()),['0_0.html','0_1.html','0_2.html','1_0.html']);
 assert.equal((await load(async()=>reply(detail)).ext.getDetail('https://tw.baozimh.com/comic/c1')).name,'妖神記');
});
test('pages follow the in-chapter continuation pages and skip repeats',async()=>{
 const first=base+'/comic/chapter/c1/0_0.html',second='https://tw.twmanga.com/comic/chapter/c1/0_0_2.html';
 const t=load(async url=>reply(url===first?reader([1,1,2],second):reader([2,3])));
 const pages=await t.ext.getPageList(first);assert.deepEqual(Array.from(pages,p=>p.url.split('/').pop()),['1.jpg','2.jpg','3.jpg']);assert.equal(pages[0].headers.Referer,base+'/');assert.deepEqual(t.calls.map(c=>c.url),[first,second]);
});
test('bad URLs, failures and changed markup fail clearly',async()=>{
 for(const url of ['https://www.twmanga.com.evil.test/comic/c1','javascript:alert(1)'])await assert.rejects(load().ext.getDetail(url),/BZ-URL/);
 await assert.rejects(load().ext.getPageList('https://evil.test/comic/chapter/c1/0_0.html'),/BZ-URL/);
 await assert.rejects(load(async()=>reply('<html></html>')).ext.getDetail(base+'/comic/c1'),/BZ-DETAIL/);
 await assert.rejects(load(async()=>reply('<ul class="comic-contain"></ul>')).ext.getPageList(base+'/comic/chapter/c1/0_0.html'),/BZ-PAGES/);
 await assert.rejects(load(async()=>reply('blocked',403)).ext.getPopular(1),/BZ-HTTP/);
 await assert.rejects(load(async()=>reply('<html>x</html>')).ext.getPopular(1),/BZ-LIST/);
});

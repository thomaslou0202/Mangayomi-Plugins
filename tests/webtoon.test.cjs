const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {Document}=require('./helpers/harness.cjs');
const {ingestFresh,readingOrder}=require('./helpers/app-chapter-identity.cjs');
const {readerHeaders,downloadHeaders}=require('./helpers/app-image-headers.cjs');
const base='https://www.webtoons.com',comic=base+'/zh-hant/school/kanlianshidai/list?title_no=546';
const reply=(url,body,statusCode=200)=>({statusCode,body,request:{url}});
const card=(id,name,seg='school')=>`<li><a href="${base}/zh-hant/${seg}/t${id}/list?title_no=${id}" class="link _card_item" data-title-no="${id}"><div class="image_wrap"><img src="https://webtoon-phinf.pstatic.net/${id}.jpg?type=q90"></div><div class="info_text"><strong class="title">${name}</strong></div></a></li>`;
const list=(ids,pagination='')=>`<div class="webtoon_list_wrap"><ul class="webtoon_list">${ids.map(id=>card(id,'作品'+id)).join('')}</ul></div>${pagination}`;
const detail=(id=546,day='<span class="txt_ico_up">更新</span>在週五更新')=>`<meta property="og:title" content="看臉時代"><meta property="og:url" content="${base}/zh-hant/school/kanlianshidai/list?title_no=${id}"><meta property="og:image" content="https://swebtoon-phinf.pstatic.net/546.jpg?type=crop540_540"><div class="detail_header"><h2 class="genre g_school">校園</h2><h1 class="subj">看臉時代</h1><div class="author_area"> 泰俊 <button>作家資訊</button></div></div><p class="day_info">${day}</p><p class="summary">完整介紹</p>`;
const episode=(no,title,id=546,lang='zh-hant',seg='school/kanlianshidai')=>({episodeNo:no,episodeTitle:title,viewerLink:`/${lang}/${seg}/e${no}/viewer?title_no=${id}&episode_no=${no}`,exposureDateMillis:1443622449000+no});
const episodes=(items,nextCursor=0)=>JSON.stringify({result:{episodeList:items,nextCursor}});
const viewer=urls=>`<div id="_imageList">${urls.map(u=>`<img src="https://webtoon-phinf.pstatic.net/blank.png" class="_images" data-url="${u}">`).join('')}</div>`;
function load(get=async()=>{throw Error('Unexpected request');}){
 class Client{get(...args){return get(...args);}}
 const context=vm.createContext({Document,Client,MProvider:class{}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../javascript/manga/src/zh/webtoon.js'),'utf8')+';globalThis.ext=new DefaultExtension()',context);return context.ext;
}
const pick=(ext,index,value)=>{const filters=JSON.parse(JSON.stringify(ext.getFilterList()));filters[index].state=filters[index].values.findIndex(v=>v.value===value);assert.ok(filters[index].state>=0);return filters;};
test('WEBTOON has a unique native manga source ID',()=>{
 const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,'../'+f),'utf8'));
 const entry=read('index.json').find(x=>x.id===1827634463);assert.equal(entry.name,'WEBTOON');assert.equal(entry.itemType,0);assert.match(entry.sourceCodeUrl,/manga\/src\/zh\/webtoon.js$/);assert.ok(![...read('anime_index.json'),...read('novel_index.json')].some(x=>x.id===entry.id));
});
test('whole-page site lists are cut into pages and deduplicated',async()=>{
 const ids=Array.from({length:130},(_,i)=>i+1),calls=[];const ext=load(async url=>{calls.push(url);return reply(url,list([...ids,1]));});
 const one=await ext.getPopular(1),three=await ext.getPopular(3);assert.equal(one.list.length,60);assert.equal(one.hasNextPage,true);assert.equal(three.list.length,10);assert.equal(three.hasNextPage,false);
 assert.equal(one.list[0].link,base+'/zh-hant/school/t1/list?title_no=1');assert.equal(calls[0],base+'/zh-hant/ranking/popular');
 await ext.getLatestUpdates(1);assert.match(calls.at(-1),/\/zh-hant\/originals\/(?:mon|tues|wednes|thurs|fri|satur|sun)day\?sortOrder=UPDATE$/);
});
test('search uses the chosen scope and follows site pagination; empty query browses the chosen list',async()=>{
 const calls=[];const ext=load(async url=>{calls.push(url);return reply(url,url.includes('/search/')?list([1,2],'<a href="/zh-hant/search/canvas?keyword=x&amp;page=3">3</a>'):list([5]));});
 const found=await ext.search('狗 & +',2,pick(ext,0,'canvas'));assert.equal(found.list.length,2);assert.equal(found.hasNextPage,true);
 const url=new URL(calls[0]);assert.equal(url.pathname,'/zh-hant/search/canvas');assert.equal(url.searchParams.get('keyword'),'狗 & +');assert.equal(url.searchParams.get('page'),'2');
 assert.equal((await ext.search('狗',1,ext.getFilterList())).hasNextPage,false);assert.match(calls[1],/\/search\/originals\?/);
 await ext.search('',1,pick(ext,1,'genres/romance_m?sortOrder=MANA'));assert.equal(calls[2],base+'/zh-hant/genres/romance_m?sortOrder=MANA');
 await ext.search('',1,[{state:0,values:[]},{state:0,values:[{value:'https://evil.test/'}]}]);assert.equal(calls[3],base+'/zh-hant/ranking/popular');
});
test('a search with no results is an empty list, not an error',async()=>{
 const r=await load(async url=>reply(url,'<div class="no_data"><p class="description">找不到符合<span>「古風」</span>的搜尋結果。</p></div>')).search('古風',1,[]);
 assert.equal(r.list.length,0);assert.equal(r.hasNextPage,false);
});
test('changed list markup fails instead of returning an empty success',async()=>{
 await assert.rejects(load(async url=>reply(url,'<html>changed</html>')).getPopular(1),/WT-LIST/);
 await assert.rejects(load(async url=>reply(url,'',500)).getPopular(1),/WT-HTTP/);
});
test('all episodes from every API page keep their order through app ingestion',async()=>{
 const calls=[];const ext=load(async url=>{calls.push(url);if(url===comic)return reply(url,detail());
  return reply(url,url.includes('cursor=2')?episodes([episode(3,'[特別篇]'),episode(2,'重複')]):episodes([episode(1,'[第1話]'),episode(2,'Episode 1 season 2'),episode(9,'別的作品',547)],2));});
 const d=await ext.getDetail(comic);assert.equal(d.name,'看臉時代');assert.equal(d.author,'泰俊');assert.deepEqual(Array.from(d.genre),['校園']);assert.equal(d.status,0);assert.equal(d.description,'完整介紹');
 assert.equal(d.chapters.length,3);assert.equal(d.chapters.at(-1).name,'0001｜[第１話]');assert.equal(d.chapters[0].name,'0003｜[特別篇]');assert.equal(d.chapters.at(-1).dateUpload,'1443622449001');
 assert.equal(ingestFresh(d.name,Array.from(d.chapters)).length,3);assert.deepEqual(readingOrder(d.name,d.chapters).map(c=>c.url.split('episode_no=')[1]),['1','2','3']);
 assert.ok(calls.some(u=>u.startsWith('https://m.webtoons.com/api/v1/webtoon/546/episodes?')));
});
test('canvas titles use the canvas API and their /en/ viewer links stay in Traditional Chinese',async()=>{
 const link=base+'/zh-hant/canvas/%E7%86%B1/list?title_no=1114521';const ext=load(async url=>url===link?reply(url,detail(1114521,'<span class="txt_ico_completed"></span>完結')):(assert.match(url,/\/api\/v1\/canvas\/1114521\//),reply(url,episodes([episode(1,'序章',1114521,'en','canvas/x')]))));
 const d=await ext.getDetail(link);assert.equal(d.status,1);assert.equal(d.chapters[0].url,base+'/zh-hant/canvas/x/e1/viewer?title_no=1114521&episode_no=1');
});
test('wrong titles and missing episode lists never become successful details',async()=>{
 await assert.rejects(load(async url=>reply(url,url===comic?detail(547):episodes([episode(1,'a')]))).getDetail(comic),/WT-DETAIL/);
 await assert.rejects(load(async url=>reply(url,url===comic?detail():JSON.stringify({result:null,success:false}))).getDetail(comic),/WT-CHAPTERS/);
 await assert.rejects(load(async url=>reply(url,url===comic?detail():episodes([]))).getDetail(comic),/WT-CHAPTERS/);
 for(const url of ['https://www.webtoons.com.evil.test/zh-hant/a/b/list?title_no=1','https://www.webtoons.com/en/a/b/list?title_no=1','javascript:alert(1)'])await assert.rejects(load().getDetail(url),/WT-URL/);
});
test('viewer images keep only image hosts and carry the webtoons.com Referer',async()=>{
 const chapter=base+'/zh-hant/school/kanlianshidai/e1/viewer?title_no=546&episode_no=1';
 const ext=load(async url=>{assert.equal(url,chapter);return reply(url,viewer(['https://webtoon-phinf.pstatic.net/1.jpg?type=q90','https://evil.test/2.jpg','https://webtoon-phinf.pstatic.net/3.jpg?type=q90']));});
 const pages=Array.from(await ext.getPageList(chapter));assert.deepEqual(pages.map(p=>p.url.split('/').at(-1)),['1.jpg?type=q90','3.jpg?type=q90']);
 for(const p of pages){assert.equal(readerHeaders(p,ext.getHeaders(base)).Referer,base+'/');assert.equal(downloadHeaders(p,ext.getHeaders(base)).Referer,base+'/');}
 await assert.rejects(load(async url=>reply(url,viewer([]))).getPageList(chapter),/WT-IMAGES/);
 await assert.rejects(load().getPageList('https://evil.test/zh-hant/a/viewer?title_no=1&episode_no=1'),/WT-URL/);
});

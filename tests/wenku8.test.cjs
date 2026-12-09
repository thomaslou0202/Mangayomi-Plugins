const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {load, parseHTML} = require('./helpers/harness.cjs');

const chapterUrl = 'https://www.wenku8.net/novel/3/3152/138935.htm';
function source(content, preferences = {}, url = chapterUrl) {
    const {ext} = load('wenku8', {preferences});
    ext.source = {baseUrl: 'https://www.wenku8.net'};
    ext._page = async () => ({url, html: '<div id="content">' + content + '</div>'});
    return ext;
}

test('Wenku8: illustration chapter keeps all images without the old WebView banner', async () => {
    const images = Array.from({length: 17}, (_, i) => '<img src="https://pic.wenku8.com/' + i + '.jpg">').join('<br>');
    const html = await source(images).getHtmlContent('0009｜第一卷 · 插圖', chapterUrl);
    const document = parseHTML(html).document;
    assert.equal(document.querySelectorAll('img').length, 17);
    assert.equal(document.querySelectorAll('a').length, 0);
    assert.doesNotMatch(html, /在 App [內内]查看|共 17 [張张]/);
    assert.equal(document.querySelector('article').children[1].tagName.toLowerCase(), 'img');
});

test('Wenku8: mixed text and illustrations keep body order and safe image URLs', async () => {
    const html = await source('<p>插圖前</p><img src="http://pic.wenku8.com/a.jpg" alt="甲&amp;乙"><p>插圖後</p><img data-src="/pictures/b.jpg">')
        .getHtmlContent('章節', chapterUrl);
    const document = parseHTML(html).document;
    assert.equal(document.querySelectorAll('a').length, 0);
    assert.deepEqual(Array.from(document.querySelectorAll('img'), node => node.getAttribute('src')),
        ['https://pic.wenku8.com/a.jpg', 'https://www.wenku8.net/pictures/b.jpg']);
    assert.equal(document.querySelector('img').getAttribute('alt'), '甲&乙');
    assert.ok(html.indexOf('插圖前') < html.indexOf('<img'));
    assert.ok(html.indexOf('<img') < html.indexOf('插圖後'));
});

test('Wenku8: text-only chapters get no illustration link and blank chapters still fail', async () => {
    const ext = source('<p>正常正文</p><script><img src="https://example.test/ad.jpg"></script><img src="javascript:alert(1)">');
    const html = await ext.getHtmlContent('正常章節', chapterUrl);
    const document = parseHTML(html).document;
    assert.equal(document.querySelectorAll('a, img, script').length, 0);
    assert.match(document.querySelector('article').textContent, /正常正文/);
    await assert.rejects(source('<img src="data:image/png;base64,AAA">').getHtmlContent('空章節', chapterUrl), /章節正文是空的/);
});

test('Wenku8: repeated cleaning retains images and escapes the chapter heading', async () => {
    const url = chapterUrl + '?a=1&b=2';
    const ext = source('<img src="https://pic.wenku8.com/a.jpg">', {}, url);
    const html = await ext.getHtmlContent('插圖 <img src=x onerror=alert(1)>', url);
    assert.equal(parseHTML(html).document.querySelector('h3').textContent, '插圖 <img src=x onerror=alert(1)>');
    const once = await ext.cleanHtmlContent(html);
    const twice = await ext.cleanHtmlContent(once);
    assert.equal(twice, once);
    const document = parseHTML(twice).document;
    assert.equal(document.querySelectorAll('a').length, 0);
    assert.equal(document.querySelectorAll('img').length, 1);
});

test('Wenku8: cleaning retains only site chapter links and drops event handlers', async () => {
    const ext = source('');
    const html = await ext.cleanHtmlContent('<a href="/novel/3/3152/138935.htm" onclick="alert(1)" target="_blank">章節</a>'
        + '<a href="javascript:alert(1)">腳本</a><a href="https://evil.test/novel/3/3152/138935.htm">外站</a>'
        + '<a href="https://www.wenku8.net@evil.test/novel/3/3152/138935.htm">偽裝</a><a href="/login.php">登入</a>');
    const document = parseHTML(html).document;
    assert.equal(document.querySelectorAll('a').length, 1);
    assert.deepEqual(Array.from(document.querySelector('a').attributes, attr => attr.name), ['href']);
    assert.equal(document.querySelector('a').getAttribute('href'), chapterUrl);
    assert.match(html, /腳本.*外站.*偽裝.*登入/);
});

test('Wenku8: neither language setting adds the removed illustration action', async () => {
    for (const traditionalChinese of [true, false]) {
        const html = await source('<img src="https://pic.wenku8.com/a.jpg">', {traditionalChinese})
            .getHtmlContent('插图', chapterUrl);
        assert.equal(parseHTML(html).document.querySelectorAll('img').length, 1);
        assert.equal(parseHTML(html).document.querySelectorAll('a').length, 0);
        assert.doesNotMatch(html, /在 App [內内]查看/);
    }
});

test('Wenku8: image wrappers do not hide illustrations or introduce navigation', async () => {
    const html = await source('<a href="https://pic.wenku8.com/a.jpg"><img src="https://pic.wenku8.com/a.jpg"></a>'
        + '<br><a href="https://pic.wenku8.com/b.jpg"><img src="https://pic.wenku8.com/b.jpg"></a>')
        .getHtmlContent('插圖', chapterUrl);
    const document = parseHTML(html).document;
    assert.equal(document.querySelectorAll('a').length, 0);
    assert.deepEqual(Array.from(document.querySelectorAll('img'), img => img.getAttribute('src')),
        ['https://pic.wenku8.com/a.jpg', 'https://pic.wenku8.com/b.jpg']);
});

const B = 'https://www.wenku8.net';
function pages(responses, preferences = {}) {
    const {ext} = load('wenku8', {preferences});
    ext.source = {baseUrl: B};
    const calls = [];
    ext._browser = async (url, options) => { calls.push([url, options.mode, options.username]); return responses.shift(); };
    return {ext, calls};
}
const grid = '<table class="grid"><tr><td><a href="/book/1.htm"><img src="https://img.wenku8.com/image/0/1/1s.jpg"></a><b><a href="/book/1.htm" title="書一">書一</a></b></td></tr></table><a href="?page=3" class="last">3</a>';

test('Wenku8: lists keep books, covers and the last page', async () => {
    const {ext, calls} = pages([{kind: 'page', url: B + '/t', html: grid}]);
    assert.deepEqual(JSON.parse(JSON.stringify(await ext.getLatestUpdates(2))),
        {list: [{name: '書一', link: B + '/book/1.htm', imageUrl: 'https://img.wenku8.com/image/0/1/1s.jpg'}], hasNextPage: true});
    assert.equal(calls[0][0], '/modules/article/toplist.php?sort=lastupdate&page=2');
    await assert.rejects(pages([{kind: 'page', url: B + '/t', html: '<p>改版</p>'}]).ext.getPopular(1), /未辨識到書籍清單/);
});

test('Wenku8: search simplifies by phrase and sends GBK', async () => {
    const {ext, calls} = pages([{kind: 'page', url: B + '/modules/article/search.php', html: grid}]);
    await ext.search('乾隆 魔法', 1);
    assert.equal(calls[0][0], '/modules/article/search.php?searchtype=articlename&searchkey=%C7%AC%C2%A1+%C4%A7%B7%A8&page=1');
    await assert.rejects(pages([]).ext.search("𠀀", 1), /無法表示/);
});

test('Wenku8: detail reads metadata and an ordered, numbered table of contents', async () => {
    const detail = '<title>書名 - 作者 - 電擊文庫 - 轻小说文库</title><div id="content"><table><tr><td>文章状态：已完结</td></tr></table><span>内容简介：介紹</span><a href="/novel/0/1/index.htm">目錄</a></div>';
    const toc = '<table><tr><td class="vcss">第1卷</td></tr><tr><td class="ccss"><a href="10.htm">序章</a></td><td class="ccss"><a href="11.htm">Episode 2</a></td></tr></table>';
    const {ext, calls} = pages([{kind: 'page', url: B + '/book/1.htm', html: detail}, {kind: 'page', url: B + '/novel/0/1/index.htm', html: toc}]);
    const d = await ext.getDetail(B + '/book/1.htm');
    assert.deepEqual([d.name, d.author, d.status, d.description, Array.from(d.genre)], ['書名', '作者', 1, '介紹', ['電擊文庫']]);
    assert.deepEqual(Array.from(d.chapters, c => c.name), ['0002｜第１卷 · Episode ２', '0001｜第１卷 · 序章']);
    assert.equal(calls[1][0], B + '/novel/0/1/index.htm');
});

test('Wenku8: a login wall logs in once, re-reads and backs off after failure', async () => {
    const creds = {username: 'u', password: 'p'}, wall = {kind: 'page', url: B + '/login.php', html: '<p>登入</p>'}, page = {kind: 'page', url: B + '/x', html: '<div id="content"><a href="/novel/1/2/3.htm">ok</a></div>'};
    const ok = pages([wall, {kind: 'landed'}, page], creds);
    assert.equal((await ok.ext._page('/x')).html, page.html);
    assert.deepEqual(ok.calls.map(c => c[1]), ['read', 'login', 'read']);
    const still = pages([wall, {kind: 'landed'}, wall], creds);
    await assert.rejects(still.ext._page('/x'), /登入後仍無法讀取/);
    still.ext._browser = async () => wall;
    await assert.rejects(still.ext._page('/x'), /剛才登入失敗/);
    await assert.rejects(pages([wall], {username: 'u'}).ext._page('/x'), /需要登入/);
});

function runTask(options, url, html, {submitted = false, convert = true} = {}) {
    const {context} = load('wenku8');
    const script = vm.runInContext('"(function(){const w8Challenge=" + w8Challenge + ";(" + w8Task + ")(" + JSON.stringify(' + JSON.stringify({nonce: 'N', origin: B, ...options}) + ') + ")})()"', context);
    const {document, HTMLFormElement} = parseHTML('<html><body>' + html + '</body></html>');
    const replies = [], storage = submitted ? {w8loginN: '1'} : {};
    let posted = null;
    HTMLFormElement.prototype.submit = function () { posted = Array.from(this.querySelectorAll('input'), input => [input.name, input.value]); };
    const window = {flutter_inappwebview: {callHandler: (_, data) => replies.push(JSON.parse(data))}};
    if (convert) window.Traditionalized = text => text.replace(/简体/g, '簡體');
    vm.runInNewContext(script, {window, document, location: new URL(url), URL, HTMLFormElement, sessionStorage: {getItem: key => storage[key] || null, setItem: (key, value) => { storage[key] = value; }}});
    return {reply: replies[0], posted, storage};
}

test('Wenku8: the WebView script converts the page copy and submits only the site login form', () => {
    const read = runTask({mode: 'read', traditional: true}, B + '/book/1.htm', '<p title="简体">简体</p><script>"简体"</script><input type="password" value="secret">');
    assert.equal(read.reply.kind, 'page');
    assert.match(read.reply.html, /<p title="簡體">簡體<\/p><script>"简体"<\/script>/);
    assert.doesNotMatch(read.reply.html, /secret/);
    assert.equal(runTask({mode: 'read', traditional: true}, B + '/', '', {convert: false}).reply.kind, 'variant');
    assert.equal(runTask({mode: 'read'}, 'https://evil.test/', '').reply.kind, 'outside');
    const form = '<form action="login.php?do=submit" method="post"><input name="username"><input type="password" name="password"><input type="hidden" name="action" value="login"></form>';
    const login = runTask({mode: 'login', username: '甲', password: 'p'}, B + '/login.php', form);
    assert.equal(login.reply, undefined);
    assert.deepEqual(login.posted, [['username', '甲'], ['password', 'p'], ['action', 'login']]);
    assert.equal(runTask({mode: 'login', username: 'u', password: 'p'}, B + '/login.php', '密码错误', {submitted: true}).reply.kind, 'failed');
    assert.equal(runTask({mode: 'login', username: 'u', password: 'p'}, B + '/index.php', '歡迎', {submitted: true}).reply.kind, 'landed');
    for (const html of [form.replace('</form>', '<input name="checkcode"></form>'), form.replace('login.php?do=submit', 'https://evil.test/login.php')])
        assert.equal(runTask({mode: 'login', username: 'u', password: 'p'}, B + '/login.php', html).reply.kind, 'manual');
    assert.equal(runTask({mode: 'login', username: 'u', password: 'p'}, 'https://wenku8.net/login.php', form).reply.kind, 'manual');
});

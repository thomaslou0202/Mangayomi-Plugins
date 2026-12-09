/* Wenku8 native novel source. MIT; OpenCC search data: Apache-2.0. */
const mangayomiSources = [{
    name: "輕小說文庫8（測試版）", id: 1827634451, lang: "zh", baseUrl: "https://www.wenku8.net", apiUrl: "",
    // The site's own favicon answers a Cloudflare 403.
    iconUrl: "https://raw.githubusercontent.com/thomaslou0202/Mangayomi-Plugins/main/icons/wenku8.png", typeSource: "single",
    itemType: 2, isManga: false, sourceCodeLanguage: 1, version: "0.4.0", appMinVerReq: "0.9.9", pkgPath: "novel/src/zh/wenku8.js",
    hasCloudflare: true, isNsfw: false, notes: "熱門、最近更新、繁簡搜尋、分卷目錄、正文與插圖、繁簡切換、需要時自動登入。密碼欄位不遮罩。"
}];
/*__OPENCC_NOTICE__*/
const W8_T2S = /*__T2S_DICT__*/, W8_T2S_MAX = /*__T2S_MAX__*/;
// Every GBK double-byte position: lead 0x81-0xFE, trail 0x40-0xFE except 0x7F.
const W8_GBK = /*__GBK__*/;
const W8 = "https://www.wenku8.net";
const w8Error = message => new Error("文庫8：" + message);
const w8Clean = text => String(text || "").replace(/\s+/g, " ").trim();
const w8Escape = text => String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const w8Text = (scope, selector) => w8Clean((scope.select(selector)[0] || {}).text);
const w8Trusted = url => /^https:\/\/(?:www\.)?wenku8\.net(?::443)?(?:[/?#]|$)/i.test(url) && !/[\s\\]/.test(url);
function w8Url(base, value) {
    const raw = String(value || "").trim().replace(/&amp;/g, "&");
    if (!raw || /[\s\\]/.test(raw)) return "";
    if (/^https?:\/\//i.test(raw)) return raw.replace(/^http:/i, "https:");
    if (raw.startsWith("//")) return "https:" + raw;
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return "";
    return raw[0] === "/" ? base.match(/^https:\/\/[^/]+/)[0] + raw : base.split(/[?#]/)[0].replace(/[^/]*$/, "") + raw;
}
function w8Site(base, value) {
    const url = w8Url(base, value);
    if (!w8Trusted(url)) throw w8Error("已停止前往站外網址。");
    return url;
}
// The site indexes simplified titles and takes GBK: longest OpenCC phrase
// first, so names such as 乾隆 are not converted character by character.
function w8SearchKey(text) {
    const chars = Array.from(text), bytes = {}, hex = b => "%" + b.toString(16).toUpperCase().padStart(2, "0");
    let simple = "", key = "";
    for (let i = 0; i < chars.length;) {
        let size = Math.min(W8_T2S_MAX, chars.length - i);
        while (size > 1 && !Object.prototype.hasOwnProperty.call(W8_T2S, chars.slice(i, i + size).join(""))) size--;
        const part = chars.slice(i, i + size).join("");
        simple += Object.prototype.hasOwnProperty.call(W8_T2S, part) ? W8_T2S[part] : part;
        i += size;
    }
    for (let i = W8_GBK.length - 1; i >= 0; i--) bytes[W8_GBK[i]] = [0x81 + Math.floor(i / 190), 0x40 + i % 190 + (i % 190 >= 63 ? 1 : 0)];
    bytes["\u20ac"] = [0x80];
    for (const c of simple) {
        if (c.charCodeAt(0) < 128) key += /[\w.~-]/.test(c) ? c : c === " " ? "+" : hex(c.charCodeAt(0));
        else if (bytes[c] && c !== "\ufffd") key += bytes[c].map(hex).join("");
        else throw w8Error("搜尋文字含有網站無法表示的字元。");
    }
    return key;
}
const w8Challenge = html => /<title>\s*(?:Just a moment|Attention Required)/i.test(html) || /id=["'](?:challenge-form|challenge-running|cf-challenge-running)["']/i.test(html);
function w8NeedsLogin(html, url) {
    if (/\/login\.php/i.test(url)) return true;
    const document = new Document(html), content = document.select("#content")[0];
    if (document.select('td.ccss a[href], table.grid b a[href*="/book/"]').length) return false;
    if (!content) return document.select('input[type="password"]').length > 0;
    // A short standalone notice is a wall, not fiction that mentions logging in.
    const text = w8Clean(content.text);
    return !content.select('ul#contentdp, a[href*="/novel/"]').length && (content.select('input[type="password"]').length > 0
        || text.length < 120 && /请先登录|請先登[錄入]|需要登录|需要登[錄入]/.test(text));
}

// Runs in the app's WebView on every page load until it replies; it never
// reads cookies. Login submits the site's own form once, marked in sessionStorage.
function w8Task(o) {
    const bridge = window.flutter_inappwebview, send = data => bridge.callHandler("setResponse", JSON.stringify(Object.assign({url: location.href}, data)));
    if (!bridge || window["w8" + o.nonce]) return;
    window["w8" + o.nonce] = true;
    try {
        if (!/^https:\/\/(?:www\.)?wenku8\.net\//.test(location.href)) return send({kind: "outside"});
        const root = document.documentElement;
        if (w8Challenge(root.outerHTML)) return send({kind: "challenge"});
        if (o.mode === "read") {
            const copy = root.cloneNode(true), convert = o.traditional ? window.Traditionalized : window.Simplized;
            if (typeof convert !== "function") return send({kind: "variant"});
            copy.querySelectorAll('input[type="password"]').forEach(input => input.removeAttribute("value"));
            (function visit(node) {
                if (node.nodeType === 3) node.nodeValue = convert(node.nodeValue);
                if (node.nodeType !== 1 || /^(?:SCRIPT|STYLE|NOSCRIPT|TEXTAREA|INPUT)$/.test(node.tagName)) return;
                for (const name of ["title", "alt"]) if (node.hasAttribute(name)) node.setAttribute(name, convert(node.getAttribute(name)));
                Array.from(node.childNodes).forEach(visit);
            })(copy);
            return send({kind: "page", html: copy.outerHTML});
        }
        // The marker is per origin: a redirect to the other alias must not resubmit.
        if (location.origin !== o.origin) return send({kind: "manual"});
        const marker = "w8login" + o.nonce, form = Array.from(document.querySelectorAll("form")).find(f => f.querySelector('input[type="password"]'));
        if (sessionStorage.getItem(marker)) return send({kind: /密[码碼].{0,12}(?:错误|錯誤|不正确|不正確)|[账帳][号號].{0,12}不存在/.test(document.body.textContent) ? "failed" : "landed"});
        if (document.querySelector('a[href*="logout.php"]')) return send({kind: "landed"});
        if (!form || /验证码|驗證碼|captcha|checkcode|verifycode/i.test(form.innerHTML)) return send({kind: "manual"});
        const user = form.querySelector('input[name="username"], input[name="uname"], input[name="user"], input[name="loginname"], input[name="account"]');
        const action = new URL(form.getAttribute("action") || location.href, location.href);
        // Credentials only go to this site's login.php.
        if (!user || action.origin !== location.origin || !/\/login\.php$/.test(action.pathname)) return send({kind: "manual"});
        user.value = o.username;
        form.querySelector('input[type="password"]').value = o.password;
        sessionStorage.setItem(marker, "1");
        HTMLFormElement.prototype.submit.call(form);
    } catch (_) { send({kind: "error"}); }
}
const W8_FAIL = {challenge: "遇到真人驗證，請在 WebView 開啟網站手動完成。", variant: "網站的繁簡轉換沒有載入，請稍後重試。",
    failed: "登入失敗，請檢查帳密。", manual: "無法自動登入，請在 WebView 手動登入。", error: "內建網頁腳本出錯。", outside: "內建網頁離開了文庫8。"};

class DefaultExtension extends MProvider {
    constructor() { super(); this.prefs = new SharedPreferences(); this.queue = Promise.resolve(); }
    get supportsLatest() { return true; }
    getHeaders() { return {Referer: W8 + "/"}; }
    getFilterList() { return []; }
    async getPageList() { return []; }
    getSourcePreferences() {
        return [
            {key: "username", editTextPreference: {title: "文庫8帳號", summary: "需要登入時自動使用。", value: "", dialogTitle: "文庫8帳號", dialogMessage: ""}},
            {key: "password", editTextPreference: {title: "文庫8密碼（不遮罩）", summary: "存在本機設定與備份，不加密；可留空改在 WebView 登入。", value: "", dialogTitle: "文庫8密碼", dialogMessage: ""}},
            {key: "autoLogin", switchPreferenceCompat: {title: "需要時自動登入", summary: "遇驗證碼時停止。", value: true}},
            {key: "traditionalChinese", switchPreferenceCompat: {title: "使用繁體中文", summary: "關閉顯示簡體；切換後重新整理作品並重開章節。", value: true}}
        ];
    }
    // Pages load only through the app's WebView, which owns the session.
    async _browser(url, options) {
        let result;
        try {
            const nonce = Date.now().toString(36) + Math.random().toString(36).slice(2);
            const script = "(function(){const w8Challenge=" + w8Challenge + ";(" + w8Task + ")(" + JSON.stringify(Object.assign({nonce, origin: W8}, options)) + ")})()";
            result = JSON.parse(await evaluateJavascriptViaWebview(w8Site(W8 + "/", url), {}, [script], 30));
        } catch (e) { if (/文庫8/.test(e.message)) throw e; }
        if (!result) throw w8Error("內建網頁讀取失敗或逾時，請重新啟動 App 後再試。");
        if (!w8Trusted(String(result.url)) || W8_FAIL[result.kind]) throw w8Error(W8_FAIL[result.kind] || W8_FAIL.outside);
        if (result.kind !== (options.mode === "read" ? "page" : "landed") || options.mode === "read" && !String(result.html).trim()) throw w8Error("內建網頁沒有回傳有效頁面。");
        return result;
    }
    async _load(url) {
        const read = async () => {
            const page = await this._browser(url, {mode: "read", traditional: (await this.prefs.get("traditionalChinese")) !== false});
            return Object.assign(page, {needsLogin: w8NeedsLogin(page.html, page.url)});
        };
        const first = await read();
        if (!first.needsLogin) return first;
        const username = String(await this.prefs.get("username") || "").trim(), password = String(await this.prefs.get("password") || "");
        if ((await this.prefs.get("autoLogin")) === false || !username || !password) throw w8Error("需要登入：請在來源設定填寫帳密，或在 WebView 手動登入。");
        if (Date.now() - Number(await this.prefs.getString("wenku8.loginFailureAt", "0")) < 60000) throw w8Error("剛才登入失敗，請一分鐘後再試。");
        try {
            await this._browser("/login.php", {mode: "login", username, password});
            // Landing proves nothing: re-read once, never submit twice.
            const again = await read();
            if (again.needsLogin) throw w8Error("登入後仍無法讀取此頁，請在 WebView 確認帳號。");
            await this.prefs.setString("wenku8.loginFailureAt", "0");
            return again;
        } catch (error) {
            await this.prefs.setString("wenku8.loginFailureAt", String(Date.now()));
            throw error;
        }
    }
    // One load at a time, login included.
    _page(url) {
        const pending = this.queue.then(() => this._load(url));
        this.queue = pending.catch(() => {});
        return pending;
    }
    _list(result, page, search) {
        const document = new Document(result.html), list = [], seen = new Set();
        if (/两次搜索|兩次搜[索尋]|搜[索尋][间間]隔|[请請]稍[后後].{0,8}搜[索尋]/.test(w8Text(document, "body"))) throw w8Error("網站限制搜尋頻率，請稍後再搜尋。");
        for (const cell of document.select("table.grid td")) for (const anchor of cell.select('b a[href*="/book/"]')) {
            const link = w8Site(result.url, anchor.attr("href")), id = (/\/book\/(\d+)\.htm(?:[?#]|$)/.exec(link) || [])[1], name = w8Clean(anchor.attr("title") || anchor.text);
            if (!id || !name || seen.has(link)) continue;
            seen.add(link);
            const image = cell.select("img").find(img => new RegExp("/" + id + "[sl]?\\.").test(img.attr("src"))) || cell.select("img")[0];
            list.push({name, link, imageUrl: image ? w8Url(result.url, image.attr("src")) : ""});
        }
        // A search may find nothing; the ranking lists never do.
        if (!list.length && !search) throw w8Error("未辨識到書籍清單，可能需要登入或網站已改版。");
        const last = Math.max(0, ...document.select('a[href*="page="], a.last').map(a =>
            Math.max(Number((/[?&]page=(\d+)/.exec(a.attr("href")) || [])[1] || 0), /\blast\b/.test(a.attr("class")) && parseInt(a.text, 10) || 0)));
        return {list, hasNextPage: list.length > 0 && page < last};
    }
    async _ranking(sort, page) { page = Number(page) || 1; return this._list(await this._page("/modules/article/toplist.php?sort=" + sort + "&page=" + page), page); }
    getPopular(page) { return this._ranking("allvisit", page); }
    getLatestUpdates(page) { return this._ranking("lastupdate", page); }
    async search(query, page) {
        const term = String(query || "").trim();
        page = Number(page) || 1;
        if (!term) return this.getPopular(page);
        // A book number or URL opens that book.
        const direct = /^\d+$/.test(term) ? "/book/" + term + ".htm" : /^https:\/\/(?:www\.)?wenku8\.net\/book\/\d+\.htm$/i.test(term) ? term : "";
        if (direct && page > 1) return {list: [], hasNextPage: false};
        const result = await this._page(direct || "/modules/article/search.php?searchtype=articlename&searchkey=" + w8SearchKey(term) + "&page=" + page);
        // A single hit lands on the book page.
        if (!direct && !/\/book\/\d+\.htm(?:[?#]|$)/.test(result.url)) return this._list(result, page, true);
        const book = this._detail(result.html, result.url);
        return {list: [{name: book.name, link: book.link, imageUrl: book.imageUrl}], hasNextPage: false};
    }
    _detail(html, url) {
        const document = new Document(html), content = document.select("#content")[0] || document;
        const parts = w8Text(document, "title").replace(/\s*-\s*(?:轻小说文库|輕小說文庫).*$/, "").split(/\s+-\s+/);
        const label = re => { const cell = content.select("td").find(td => !td.select("td").length && re.test(td.text)); return cell ? w8Clean(cell.text).replace(new RegExp("^.*?(?:" + re.source + ")[：:\\s]*"), "") : ""; };
        const spans = content.select("span"), intro = spans.findIndex(s => /^(?:内容简介|內容簡介)[：:]/.test(w8Clean(s.text)));
        let description = intro < 0 ? "" : w8Clean(spans[intro].text).replace(/^(?:内容简介|內容簡介)[：:]\s*/, "");
        if (intro >= 0 && !description && spans[intro + 1]) description = spans[intro + 1].innerHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]+>/g, "").trim();
        const tags = w8Clean((spans.find(s => /^作品Tags[：:]/i.test(w8Clean(s.text))) || {}).text).replace(/^作品Tags[：:]\s*/i, "").split(" ").filter(Boolean);
        // The explicit index.htm link, else the first chapter's folder.
        const links = content.select('a[href*="/novel/"]').map(a => a.attr("href")), toc = links.find(h => /\/novel\/\d+\/\d+\/index\.htm(?:[?#]|$)/.test(h)) || links.find(h => /\/novel\/\d+\/\d+\//.test(h));
        const name = (parts[0] || "").replace(/(?:小说在线阅读|小說在線閱讀).*$/, "").trim() || w8Text(content, "h1"), image = content.select("img").find(img => /\/image\/|s\.jpg/i.test(img.attr("src")));
        if (!name || !toc) throw w8Error("無法辨識書籍或目錄，作品可能已移除。");
        return {name, link: url, imageUrl: image ? w8Url(url, image.attr("src")) : "", author: label(/小说作者|小說作者/) || parts[1] || "", description,
            genre: [...new Set([label(/文库分类|文庫分類/) || parts[2]].concat(tags).filter(Boolean))], status: /已完成|已完[结結]|全本|完[结結]/.test(label(/文章状态|文章狀態/)) ? 1 : 0,
            toc: w8Site(url, /\/novel\/\d+\/\d+\//.exec(toc)[0] + "index.htm")};
    }
    async getDetail(url) {
        const book = await this._page(url), detail = this._detail(book.html, book.url), toc = await this._page(detail.toc), chapters = [], seen = new Set();
        let volume = "";
        // One "td" selector keeps volume rows and chapters in page order.
        for (const cell of new Document(toc.html).select("td")) {
            const classes = " " + cell.attr("class") + " ";
            if (classes.includes(" vcss ")) volume = w8Clean(cell.text);
            else if (classes.includes(" ccss ")) for (const a of cell.select("a[href]")) {
                const chapter = w8Url(toc.url, a.attr("href")), title = w8Clean(a.text);
                if (!title || seen.has(chapter) || !w8Trusted(chapter) || !/\/novel\/\d+\/\d+\/\d+\.htm(?:[?#]|$)/.test(chapter)) continue;
                seen.add(chapter);
                chapters.push({url: chapter, title: volume ? volume + " · " + title : title});
            }
        }
        if (!chapters.length) throw w8Error("未取得章節目錄，請確認登入狀態。");
        // A global equal-width position leads each name, so name sorting and the
        // reader's number recognition follow the real order; the title's own
        // digits become full-width so Ch./Ep./season numbers cannot win.
        const width = Math.max(4, String(chapters.length).length);
        detail.chapters = chapters.map((c, i) => ({url: c.url, name: String(i + 1).padStart(width, "0") + "｜" + c.title.replace(/[0-9]/g, d => String.fromCharCode(d.charCodeAt(0) + 0xfee0)), scanlator: "", dateUpload: ""})).reverse();
        delete detail.toc;
        return detail;
    }
    // Keeps text markup, https images and site chapter links; idempotent.
    _clean(html, base) {
        let open = false;
        const out = String(html || "").replace(/<!--[^]*?-->|<(script|style|iframe|object|svg|math)\b[^>]*>[^]*?<\/\1\s*>|<ul\b[^>]*\bid\s*=\s*["']?contentdp["']?[^>]*>[^]*?<\/ul\s*>/gi, "").replace(/<[^>]*>/g, tag => {
            const [, closing, name = ""] = /^<\s*(\/?)\s*([a-z][a-z0-9]*)/i.exec(tag) || [], lower = name.toLowerCase(), el = !closing && new Document(tag).select("img, a")[0];
            if (lower === "img") { const src = el && w8Url(base, el.attr("src") || el.attr("data-src")); return /^https:\/\//.test(src) ? '<img src="' + w8Escape(src) + '" alt="' + w8Escape(el.attr("alt")) + '">' : ""; }
            if (lower !== "a") return /^(?:p|div|br|hr|strong|b|em|i|ruby|rt|rp|h[123]|blockquote)$/.test(lower) ? "<" + closing + lower + ">" : "";
            const end = open ? "</a>" : "", href = el && w8Url(base, el.attr("href"));
            open = w8Trusted(href) && /^https:\/\/[^/]+\/novel\/\d+\/\d+\/\d+\.htm(?:[?#]|$)/.test(href);
            return end + (open ? '<a href="' + w8Escape(href) + '">' : "");
        });
        return out.trim() + (open ? "</a>" : "");
    }
    async getHtmlContent(name, url) {
        const page = await this._page(url), content = new Document(page.html).select("div#content")[0];
        if (!content) throw w8Error("未取得正文，可能需要登入。");
        const html = this._clean(content.innerHtml, page.url);
        if (!w8Clean(html.replace(/<[^>]+>/g, "")) && !/<img /.test(html)) throw w8Error("章節正文是空的。");
        return "<article><h3>" + w8Escape(name) + "</h3>" + html + "</article>";
    }
    async cleanHtmlContent(html) { return this._clean(html, W8 + "/"); }
}

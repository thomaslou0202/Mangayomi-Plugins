/* 18comic (JM) public web source. MIT. */
const mangayomiSources = [{
    name: "禁漫天堂", id: 1827634465, lang: "zh", baseUrl: "https://18comic.vip", apiUrl: "",
    iconUrl: "https://18comic.vip/favicon.ico", typeSource: "single", itemType: 0, isManga: true,
    sourceCodeLanguage: 1, version: "0.1.1", appMinVerReq: "0.9.9", pkgPath: "manga/src/zh/18comic.js",
    hasCloudflare: true, isNsfw: true,
    notes: "禁漫天堂（18comic）網頁版：熱門、最新、搜尋與排序、全部章節。站方切條打亂的圖片需要 App 0.9.95+159 或更新版本才能還原。遇到 Cloudflare 時依 App 提示在 WebView 驗證。"
}];
const JM_DOMAINS = ["18comic.vip", "jmcomic-zzz.one", "18comic.ink", "18comic.org"];
const JM_SORTS = [["mr", "最新"], ["mv", "最多觀看"], ["mp", "最多圖片"], ["tf", "最多愛心"]];
function jmError(code, text) { return new Error("禁漫天堂：" + text + "（JM-" + code + "）。"); }
function jmPage(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 1; }
function jmText(node) { return node ? String(node.text).replace(/\s+/g, " ").trim() : ""; }
function jmWide(text) { return text.replace(/[0-9]/g, d => String.fromCharCode(d.charCodeAt(0) + 0xFEE0)); }
// MD5 of an ASCII string; only album ids and page file names are hashed.
function jmMd5(s) {
    const k = [], r = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    const n = ((s.length + 8) >> 6) + 1, w = new Array(n * 16).fill(0);
    for (let i = 0; i < s.length; i++) w[i >> 2] |= s.charCodeAt(i) << ((i % 4) * 8);
    w[s.length >> 2] |= 0x80 << ((s.length % 4) * 8);
    w[n * 16 - 2] = s.length * 8;
    let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (let j = 0; j < w.length; j += 16) {
        let a = a0, b = b0, c = c0, d = d0;
        for (let i = 0; i < 64; i++) {
            let f, g;
            if (i < 16) { f = (b & c) | (~b & d); g = i; } else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
            else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; } else { f = c ^ (b | ~d); g = (7 * i) % 16; }
            const x = (a + f + k[i] + w[j + g]) | 0, sh = r[(i >> 4) * 4 + (i % 4)];
            a = d; d = c; c = b; b = (b + ((x << sh) | (x >>> (32 - sh)))) | 0;
        }
        a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
    }
    return [a0, b0, c0, d0].map(v => [0, 8, 16, 24].map(s => ((v >>> s) & 255).toString(16).padStart(2, "0")).join("")).join("");
}
// The site's get_num(): how many strips a page of chapter aid was cut into.
function jmStrips(aid, name) {
    const id = Number(aid), c = jmMd5(String(aid) + name).slice(-1).charCodeAt(0);
    return (id >= 421926 ? c % 8 : id >= 268850 ? c % 10 : 4) * 2 + 2;
}

class DefaultExtension extends MProvider {
    constructor() { super(); this.client = new Client(); this.prefs = new SharedPreferences(); }
    get supportsLatest() { return true; }
    _base() { const d = this.prefs.get("domain"); return "https://" + (JM_DOMAINS.includes(d) ? d : JM_DOMAINS[0]); }
    getHeaders(url) { return {Referer: this._base() + "/"}; }
    async _doc(path) {
        const url = this._base() + path;
        let res;
        try { res = await this.client.get(url, this.getHeaders(url)); } catch (_) { throw jmError("HTTP", "網站暫時無法連線，可在來源設定換網域"); }
        if (Number(res.statusCode) === 404) throw jmError("404", "找不到這部作品，可能已被刪除");
        if (Number(res.statusCode) !== 200) throw jmError("HTTP", "伺服器回應 " + res.statusCode + "，請先在 WebView 開啟網站完成驗證");
        return {html: res.body, doc: new Document(res.body)};
    }
    async _list(path, page) {
        const {doc} = await this._doc(path), list = [], seen = new Set();
        // No hits: the page still shows recommended albums under the notice.
        if (/查無/.test(jmText(doc.select(".well-sm")[0]))) return {list, hasNextPage: false};
        for (const card of doc.select("div.p-b-15")) {
            const a = card.select("a[href^='/album/']")[0], img = a && a.select("img")[0], m = a && /^\/album\/(\d+)/.exec(a.attr("href"));
            if (!m || !img || seen.has(m[1])) continue;
            seen.add(m[1]);
            const cover = img.attr("data-original") || img.attr("src");
            list.push({name: img.attr("title") || jmText(card.select(".video-title")[0]), link: this._base() + "/album/" + m[1] + "/", imageUrl: /blank\.jpg/.test(cover) ? "" : cover});
        }
        if (!list.length && !doc.select(".well-sm").length) throw jmError("LIST", "未辨識到作品清單，網站可能已改版");
        return {list, hasNextPage: doc.select(".pagination a").some(a => new RegExp("[?&]page=" + (page + 1) + "(?:&|$)").test(a.attr("href")))};
    }
    getPopular(page) { page = jmPage(page); return this._list("/albums?o=mv&page=" + page, page); }
    getLatestUpdates(page) { page = jmPage(page); return this._list("/albums?o=mr&page=" + page, page); }
    search(query, page, filters) {
        const f = Array.isArray(filters) ? filters[0] : null, opt = f && Array.isArray(f.values) ? f.values[Number(f.state) || 0] : null;
        const o = opt && JM_SORTS.some(s => s[0] === opt.value) ? opt.value : "mr", text = String(query || "").trim();
        page = jmPage(page);
        const id = /^(?:JM)?(\d{3,8})$/i.exec(text);
        if (id && page === 1) return {list: [{name: "JM" + id[1], link: this._base() + "/album/" + id[1] + "/", imageUrl: this._base().replace("://", "://cdn-msp.") + "/media/albums/" + id[1] + "_3x4.jpg"}], hasNextPage: false};
        return this._list(text ? "/search/photos?search_query=" + encodeURIComponent(text) + "&o=" + o + "&page=" + page : "/albums?o=" + o + "&page=" + page, page);
    }
    _id(url, kind) {
        const m = new RegExp("^https://[^/]+/" + kind + "/(\\d+)").exec(String(url || ""));
        if (!m) throw jmError("URL", "不是禁漫天堂的網址");
        return m[1];
    }
    async getDetail(url) {
        const id = this._id(url, "album"), {doc} = await this._doc("/album/" + id + "/");
        const name = jmText(doc.select("h1#book-name")[0]);
        if (!name) throw jmError("DETAIL", "未辨識到作品資料，網站可能已改版");
        // The page repeats every block for mobile and desktop.
        const names = sel => [...new Set(doc.select(sel).map(jmText).filter(Boolean))];
        const genre = names("span[itemprop='genre'] a");
        const desc = doc.select(".p-t-5.p-b-5").map(jmText).find(t => t.startsWith("敘述：")) || "";
        const episodes = doc.select(".episode");
        let chapters = (episodes.length ? episodes[0].select("a[href^='/photo/']") : []).map((a, i) => ({
            name: String(i + 1).padStart(4, "0") + "｜" + jmWide(jmText(a.select("h3")[0]) || "第" + (i + 1) + "話"),
            url: this._base() + "/photo/" + /\/photo\/(\d+)/.exec(a.attr("href"))[1], dateUpload: "", scanlator: ""
        }));
        if (!chapters.length) chapters = [{name: "單本", url: this._base() + "/photo/" + id, dateUpload: "", scanlator: ""}];
        const cover = doc.select("#album_photo_cover img[itemprop='image']")[0];
        return {
            name, imageUrl: cover ? cover.attr("src") : "", author: names("span[itemprop='author'][data-type='author'] a[name='vote_']").join("、"),
            genre, description: desc.replace(/^敘述：/, ""),
            status: genre.includes("完結") ? 1 : genre.includes("連載中") ? 0 : chapters.length === 1 ? 1 : 5,
            chapters: chapters.reverse()
        };
    }
    async getPageList(url) {
        const chapter = this._id(url, "photo"), {html, doc} = await this._doc("/photo/" + chapter);
        const num = name => { const m = new RegExp("var\\s+" + name + "\\s*=\\s*(\\d+)").exec(html); return m ? Number(m[1]) : NaN; };
        const aid = num("aid"), scrambleFrom = num("scramble_id");
        if (!(aid > 0) || !(scrambleFrom > 0)) throw jmError("PAGES", "未辨識到閱讀頁資料，網站可能已改版");
        const pages = doc.select("img[id^='album_photo_']").map(img => {
            const src = img.attr("data-original") || img.attr("src"), file = img.attr("id").replace("album_photo_", "");
            if (!/^https:\/\/[^/\s]+\/media\/photos\/\d+\/[\w.]+(?:\?[^#\s]*)?$/.test(src)) return null;
            // Pages cut into reversed strips are put back by the app (see image_strips.dart).
            const scrambled = aid >= scrambleFrom && !/\.gif$/i.test(file);
            return {url: scrambled ? src + "#mgy-strips=" + jmStrips(aid, file.split(".")[0]) : src, headers: this.getHeaders(src)};
        });
        if (!pages.length || pages.includes(null)) throw jmError("PAGES", "圖片清單格式錯誤，網站可能已改版");
        return pages;
    }
    getFilterList() { return [{type_name: "SelectFilter", name: "排序", state: 0, values: JM_SORTS.map(o => ({type_name: "SelectOption", value: o[0], name: o[1]}))}]; }
    getSourcePreferences() {
        return [{key: "domain", listPreference: {title: "網域", summary: "連不上時換一個鏡像網域。", valueIndex: 0, entries: JM_DOMAINS, entryValues: JM_DOMAINS}}];
    }
}

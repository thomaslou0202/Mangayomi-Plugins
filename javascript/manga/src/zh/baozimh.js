/* Baozimh (Traditional Chinese) public web source. MIT. */
const mangayomiSources = [{
    name: "包子漫畫", id: 1827634467, lang: "zh", baseUrl: "https://www.twmanga.com", apiUrl: "",
    iconUrl: "https://www.twmanga.com/favicon.ico", typeSource: "single", itemType: 0, isManga: true,
    sourceCodeLanguage: 1, version: "0.1.0", appMinVerReq: "0.9.9", pkgPath: "manga/src/zh/baozimh.js",
    hasCloudflare: false, isNsfw: false,
    notes: "包子漫畫繁體站（tw.baozimh.com 的閱讀網域 twmanga.com）：熱門、最新上架、搜尋、類型／地區／狀態分類、全部章節與章內分頁。"
}];
// tw.baozimh.com sits behind a Cloudflare challenge; its own reader domain serves the same pages without one.
const BZ_BASE = "https://www.twmanga.com", BZ_COVER = "https://static-tw.baozimh.com/cover/", BZ_LIMIT = 36;
const BZ_TYPES = [["all", "全部"], ["lianai", "戀愛"], ["chunai", "純愛"], ["gufeng", "古風"], ["yineng", "異能"], ["xuanyi", "懸疑"], ["juqing", "劇情"], ["kehuan", "科幻"], ["qihuan", "奇幻"], ["xuanhuan", "玄幻"], ["chuanyue", "穿越"], ["mouxian", "冒險"], ["tuili", "推理"], ["wuxia", "武俠"], ["gedou", "格鬥"], ["zhanzheng", "戰爭"], ["rexie", "熱血"], ["gaoxiao", "搞笑"], ["danuzhu", "大女主"], ["dushi", "都市"], ["zongcai", "總裁"], ["hougong", "後宮"], ["richang", "日常"], ["hanman", "韓漫"], ["shaonian", "少年"], ["qita", "其它"]];
const BZ_REGIONS = [["all", "全部"], ["cn", "國漫"], ["jp", "日本"], ["kr", "韓國"], ["en", "歐美"]];
const BZ_STATES = [["all", "全部"], ["serial", "連載中"], ["pub", "已完結"]];
function bzError(code, text) { return new Error("包子漫畫：" + text + "（BZ-" + code + "）。"); }
function bzPage(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 1; }
function bzText(node) { return node ? String(node.text).replace(/\s+/g, " ").trim() : ""; }
function bzWide(text) { return text.replace(/[0-9]/g, d => String.fromCharCode(d.charCodeAt(0) + 0xFEE0)); }
function bzOption(filters, index, options) {
    const f = Array.isArray(filters) ? filters[index] : null, opt = f && Array.isArray(f.values) ? f.values[Number(f.state) || 0] : null;
    return opt && options.some(o => o[0] === opt.value) ? opt.value : "all";
}
function bzComicId(url) { const m = /^https:\/\/(?:www|tw)\.twmanga\.com\/comic\/([\w-]+)$/.exec(String(url || "")) || /^https:\/\/tw\.baozimh\.com\/comic\/([\w-]+)$/.exec(String(url || "")); return m ? m[1] : ""; }
// A chapter or one of its continuation pages (…/0_12_2.html) on the reader domain.
function bzChapterUrl(url) { return /^https:\/\/(?:www|tw)\.twmanga\.com\/comic\/chapter\/[\w-]+\/\d+_\d+(?:_\d+)?\.html$/.test(String(url || "")); }

class DefaultExtension extends MProvider {
    constructor() { super(); this.client = new Client(); }
    get supportsLatest() { return true; }
    getHeaders(url) { return {Referer: BZ_BASE + "/"}; }
    async _get(url) {
        let res;
        try { res = await this.client.get(url, this.getHeaders(url)); } catch (_) { throw bzError("HTTP", "網站暫時無法連線"); }
        if (Number(res.statusCode) === 404) throw bzError("404", "找不到這部作品或章節");
        if (Number(res.statusCode) !== 200) throw bzError("HTTP", "伺服器回應 " + res.statusCode);
        return res.body;
    }
    _cards(doc) {
        const list = [], seen = new Set();
        for (const card of doc.select(".comics-card")) {
            const a = card.select("a[href^='/comic/']")[0], m = a && /^\/comic\/([\w-]+)$/.exec(a.attr("href"));
            if (!m || seen.has(m[1])) continue;
            seen.add(m[1]);
            const img = card.select("amp-img")[0];
            list.push({name: a.attr("title") || bzText(card.select(".comics-card__title")[0]), link: BZ_BASE + "/comic/" + m[1], imageUrl: img ? img.attr("src") : ""});
        }
        return list;
    }
    async _browse(type, region, state, page) {
        page = bzPage(page);
        let data;
        try { data = JSON.parse(await this._get(BZ_BASE + "/api/bzmhq/amp_comic_list?type=" + type + "&region=" + region + "&state=" + state + "&filter=*&page=" + page + "&limit=" + BZ_LIMIT + "&language=tw")); } catch (e) { if (/BZ-/.test(e.message)) throw e; data = null; }
        if (!data || !Array.isArray(data.items)) throw bzError("LIST", "分類清單格式錯誤，網站可能已改版");
        return {list: data.items.map(i => ({name: i.name, link: BZ_BASE + "/comic/" + i.comic_id, imageUrl: BZ_COVER + i.topic_img + "?w=285&h=375&q=100"})), hasNextPage: data.items.length >= BZ_LIMIT && !!data.next};
    }
    getPopular(page) { return this._browse("all", "all", "all", page); }
    async getLatestUpdates(page) {
        if (bzPage(page) > 1) return {list: [], hasNextPage: false}; // the site's "最新上架" is one page
        const list = this._cards(new Document(await this._get(BZ_BASE + "/list/new")));
        if (!list.length) throw bzError("LIST", "未辨識到最新上架清單，網站可能已改版");
        return {list, hasNextPage: false};
    }
    async search(query, page, filters) {
        const text = String(query || "").trim();
        if (!text) return this._browse(bzOption(filters, 0, BZ_TYPES), bzOption(filters, 1, BZ_REGIONS), bzOption(filters, 2, BZ_STATES), page);
        if (bzPage(page) > 1) return {list: [], hasNextPage: false}; // search results are one page
        const doc = new Document(await this._get(BZ_BASE + "/search?q=" + encodeURIComponent(text)));
        const list = this._cards(doc);
        if (!list.length && !doc.select(".classify-items, .search-result, .comics-card, .pure-g").length) throw bzError("LIST", "未辨識到搜尋結果，網站可能已改版");
        return {list, hasNextPage: false};
    }
    async getDetail(url) {
        const id = bzComicId(url);
        if (!id) throw bzError("URL", "不是包子漫畫作品網址");
        const doc = new Document(await this._get(BZ_BASE + "/comic/" + id)), name = bzText(doc.select("h1.comics-detail__title")[0]);
        if (!name) throw bzError("DETAIL", "未辨識到作品資料，網站可能已改版");
        const tags = doc.select(".tag-list .tag").map(bzText).filter(Boolean), slots = new Map();
        for (const a of doc.select("a.comics-chapters__item")) {
            const m = /[?&]comic_id=([\w-]+)&(?:amp;)?section_slot=(\d+)&(?:amp;)?chapter_slot=(\d+)/.exec(a.attr("href"));
            if (m) slots.set(m[2] + "_" + m[3], {comic: m[1], section: Number(m[2]), chapter: Number(m[3]), title: bzText(a)});
        }
        // The page lists the newest chapters twice (latest block + full list); order by section, then slot.
        const chapters = [...slots.values()].sort((x, y) => x.section - y.section || x.chapter - y.chapter).map((c, i) => ({
            name: String(i + 1).padStart(4, "0") + "｜" + bzWide(c.title || "第" + (i + 1) + "話"),
            url: BZ_BASE + "/comic/chapter/" + c.comic + "/" + c.section + "_" + c.chapter + ".html", dateUpload: "", scanlator: ""
        }));
        const cover = doc.select("amp-img").map(i => i.attr("src")).find(s => s.indexOf(BZ_COVER) === 0 && !/default_cover/.test(s));
        return {
            name, imageUrl: cover || "", author: bzText(doc.select(".comics-detail__author")[0]), description: bzText(doc.select(".comics-detail__desc")[0]),
            genre: tags.filter(t => t !== "連載中" && t !== "已完結"), status: tags.includes("已完結") ? 1 : tags.includes("連載中") ? 0 : 5,
            chapters: chapters.reverse()
        };
    }
    async getPageList(url) {
        if (!bzChapterUrl(url)) throw bzError("URL", "不是包子漫畫章節網址");
        const pages = [], seen = new Set();
        for (let next = url, hops = 0; next && hops < 50; hops++) {
            const doc = new Document(await this._get(next));
            for (const img of doc.select(".comic-contain amp-img.comic-contain__item")) {
                const src = img.attr("src") || img.attr("data-src");
                if (/^https:\/\/[\w.-]+\/scomic\/[^\s#]+$/.test(src) && !seen.has(src)) { seen.add(src); pages.push({url: src, headers: this.getHeaders(src)}); }
            }
            // Long chapters continue on …_2.html, …_3.html; the last page links to the next chapter instead.
            const more = doc.select("a").map(a => a.attr("href")).find(h => /_\d+_\d+\.html$/.test(h) && bzChapterUrl(h) && h !== next && !seen.has("page:" + h));
            if (more) seen.add("page:" + more);
            next = more || "";
        }
        if (!pages.length) throw bzError("PAGES", "未辨識到圖片，網站可能已改版");
        return pages;
    }
    getFilterList() {
        const select = (name, options) => ({type_name: "SelectFilter", name, state: 0, values: options.map(o => ({type_name: "SelectOption", value: o[0], name: o[1]}))});
        return [select("類型（搜尋欄留空時）", BZ_TYPES), select("地區", BZ_REGIONS), select("狀態", BZ_STATES)];
    }
    getSourcePreferences() { return []; }
}

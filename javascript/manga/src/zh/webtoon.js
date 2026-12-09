/* Original LINE WEBTOON (Traditional Chinese) public web source. MIT. */
const mangayomiSources = [{
    name: "WEBTOON", id: 1827634463, lang: "zh", baseUrl: "https://www.webtoons.com", apiUrl: "",
    iconUrl: "https://webtoons-static.pstatic.net/image/favicon/favicon.ico", typeSource: "single", itemType: 0, isManga: true,
    sourceCodeLanguage: 1, version: "0.1.1", appMinVerReq: "0.9.9", pkgPath: "manga/src/zh/webtoon.js",
    hasCloudflare: false, isNsfw: false,
    notes: "LINE WEBTOON 繁體中文站：人氣排行、今日更新、原創與 CANVAS 搜尋、類型／星期／完結分類瀏覽、全部免費章節。需付費或快速看的章節不提供。"
}];
const WT_BASE = "https://www.webtoons.com", WT_LANG = "zh-hant", WT_PAGE_SIZE = 60;
const WT_DAYS = [["sunday", "星期日"], ["monday", "星期一"], ["tuesday", "星期二"], ["wednesday", "星期三"], ["thursday", "星期四"], ["friday", "星期五"], ["saturday", "星期六"]];
const WT_GENRES = [["romance", "愛情"], ["fantasy", "奇幻冒險"], ["school", "校園"], ["adaptation", "影視化"], ["epub", "翻頁漫畫"], ["western_palace", "歐式宮廷"], ["local", "台灣原創作品"], ["martial_arts", "武俠"], ["bl_gl", "LGBTQ+"], ["romance_m", "大人系"], ["drama", "劇情"], ["action", "動作"], ["thriller", "驚悚"], ["horror", "恐怖"], ["slice_of_life", "生活/日常"], ["comedy", "搞笑"], ["time_slip", "穿越/轉生"], ["city_office", "現代/職場"], ["mystery", "懸疑推理"], ["heartwarming", "療癒/萌系"], ["shonen", "少年"], ["eastern_palace", "古代宮廷"], ["web_novel", "小說"]];
// Browse lists: the site sends each whole list in one page, so they are cut
// into pages here. Day, completed and genre lists all sort by popularity.
const WT_BROWSE = [["ranking/popular", "人氣排行"], ["ranking/trending", "熱門趨勢"], ["ranking/canvas", "CANVAS 排行"],
    ...WT_DAYS.slice(1).concat(WT_DAYS.slice(0, 1)).map(d => ["originals/" + d[0] + "?sortOrder=MANA", "原創・" + d[1]]),
    ["originals/complete?sortOrder=MANA", "原創・完結"], ...WT_GENRES.map(g => ["genres/" + g[0] + "?sortOrder=MANA", "類型・" + g[1]])];
function wtError(code, text) { return new Error("WEBTOON：" + text + "（WT-" + code + "）。"); }
function wtClean(value) { return String(value || "").replace(/\s+/g, " ").trim(); }
function wtFirst(scope, selector) { const nodes = scope.select(selector); return nodes.length ? nodes[0] : null; }
function wtText(scope, selector) { const node = wtFirst(scope, selector); return node ? wtClean(node.text) : ""; }
function wtPage(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 && n < 10000 ? n : 1; }
function wtSafe(value) { return typeof value === "string" && !/[\u0000- \\]/.test(value); }
// /zh-hant/{genre or canvas}/{slug}/list?title_no=N, as the site links it.
function wtComic(value) {
    const raw = String(value || "").trim().replace(/&amp;/gi, "&"), url = raw[0] === "/" ? WT_BASE + raw : raw;
    const m = /^https:\/\/(?:www|m)\.webtoons\.com\/zh-hant\/([a-z0-9_-]+)\/([^/?#]+)\/list\?(?:[^#]*&)?title_no=([1-9]\d*)(?:[&#]|$)/i.exec(url);
    return m && wtSafe(url) ? {link: WT_BASE + "/" + WT_LANG + "/" + m[1].toLowerCase() + "/" + m[2] + "/list?title_no=" + m[3], id: m[3], canvas: m[1].toLowerCase() === "canvas"} : null;
}
// The episode API links canvas viewers under /en/; the slugs are cosmetic
// and the site serves the episode in the title's own language either way.
function wtChapter(value) {
    const raw = String(value || "").trim(), url = raw[0] === "/" ? WT_BASE + raw : raw;
    const m = /^https:\/\/(?:www|m)\.webtoons\.com\/[a-z]{2}(?:-[a-z]+)?\/([^?#]+\/viewer)\?(?:[^#]*&)?title_no=([1-9]\d*)&episode_no=([1-9]\d*)(?:[&#]|$)/i.exec(url);
    return m && wtSafe(url) ? WT_BASE + "/" + WT_LANG + "/" + m[1] + "?title_no=" + m[2] + "&episode_no=" + m[3] : "";
}
function wtImage(value) { const url = String(value || "").trim().replace(/&amp;/gi, "&"); return /^https:\/\/[a-z0-9-]+\.pstatic\.net\/[^\s\\#]+$/i.test(url) ? url : ""; }
function wtFilter(filters, index) {
    const filter = Array.isArray(filters) ? filters[index] : null, values = filter && filter.values;
    const option = Array.isArray(values) ? values[Number(filter.state) || 0] : null;
    return option ? String(option.value) : "";
}
class DefaultExtension extends MProvider {
    constructor() { super(); this.client = new Client(); }
    get supportsLatest() { return true; }
    // Images answer 403 without a webtoons.com Referer.
    getHeaders(url) { return {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36", Referer: WT_BASE + "/"}; }
    getFilterList() {
        return [
            {type_name: "SelectFilter", name: "搜尋範圍", state: 0, values: [["webtoon", "原創"], ["canvas", "CANVAS"]].map(o => ({type_name: "SelectOption", value: o[0], name: o[1]}))},
            {type_name: "SelectFilter", name: "瀏覽（搜尋欄留空時）", state: 0, values: WT_BROWSE.map(o => ({type_name: "SelectOption", value: o[0], name: o[1]}))}
        ];
    }
    getSourcePreferences() { return []; }
    async _get(url) {
        let response;
        try { response = await this.client.get(url, this.getHeaders(url)); } catch (_) { throw wtError("HTTP", "網站暫時無法連線"); }
        if (Number(response.statusCode) === 429) throw wtError("RATE", "網站限制請求頻率，請稍後再試");
        if (Number(response.statusCode) !== 200 || typeof response.body !== "string" || !response.body.trim()) throw wtError("HTTP", "網站暫時無法讀取（HTTP " + response.statusCode + "）");
        return response.body;
    }
    _cards(html) {
        const doc = new Document(html), seen = new Set(), list = [];
        for (const a of doc.select("ul.webtoon_list li a.link")) {
            const comic = wtComic(a.attr("href")), name = wtText(a, ".title"), image = wtFirst(a, "img");
            if (!comic || !name || seen.has(comic.id)) continue;
            seen.add(comic.id); list.push({name, link: comic.link, imageUrl: image ? wtImage(image.attr("src")) : ""});
        }
        if (!list.length && !doc.select(".webtoon_list_wrap, .search_result, .no_result, .no_data, .section_header").length) throw wtError("LIST", "未辨識到作品清單");
        return list;
    }
    async _browse(path, page) {
        const all = this._cards(await this._get(WT_BASE + "/" + WT_LANG + "/" + path)), start = (page - 1) * WT_PAGE_SIZE;
        return {list: all.slice(start, start + WT_PAGE_SIZE), hasNextPage: all.length > start + WT_PAGE_SIZE};
    }
    async getPopular(page) { return this._browse("ranking/popular", wtPage(page)); }
    async getLatestUpdates(page) {
        // Today's update tab, in Taiwan time.
        const day = WT_DAYS[new Date(Date.now() + 8 * 3600000).getUTCDay()][0];
        return this._browse("originals/" + day + "?sortOrder=UPDATE", wtPage(page));
    }
    async search(query, page, filters) {
        query = wtClean(query); page = wtPage(page);
        if (!query) {
            const path = wtFilter(filters, 1);
            return this._browse(WT_BROWSE.some(o => o[0] === path) ? path : WT_BROWSE[0][0], page);
        }
        const scope = wtFilter(filters, 0) === "canvas" ? "canvas" : "originals";
        const html = await this._get(WT_BASE + "/" + WT_LANG + "/search/" + scope + "?keyword=" + encodeURIComponent(query) + "&page=" + page);
        const list = this._cards(html), next = new RegExp("[?&]page=" + (page + 1) + "(?:[&\"']|$)");
        return {list, hasNextPage: list.length > 0 && new Document(html).select("a[href*='/search/" + scope + "?']").some(a => next.test(String(a.attr("href")).replace(/&amp;/g, "&")))};
    }
    async _episodes(comic) {
        const episodes = [], seen = new Set();
        let cursor = 0;
        for (let round = 0; round < 50; round++) {
            const url = "https://m.webtoons.com/api/v1/" + (comic.canvas ? "canvas" : "webtoon") + "/" + comic.id + "/episodes?pageSize=99999" + (cursor ? "&cursor=" + cursor : "");
            let data;
            try { data = JSON.parse(await this._get(url)); } catch (e) { throw /WT-/.test(e.message) ? e : wtError("CHAPTERS", "章節清單格式已變更"); }
            if (!data || data.success === false || !data.result || !Array.isArray(data.result.episodeList)) throw wtError("CHAPTERS", "未取得章節清單");
            for (const e of data.result.episodeList) {
                const url = wtChapter(e.viewerLink), no = Number(e.episodeNo);
                if (!url || !Number.isSafeInteger(no) || seen.has(no) || url.indexOf("title_no=" + comic.id + "&") < 0) continue;
                seen.add(no); episodes.push({no, url, title: wtClean(e.episodeTitle), date: Number(e.exposureDateMillis) || 0});
            }
            const next = Number(data.result.nextCursor);
            if (!next || next === cursor) break;
            cursor = next;
        }
        return episodes.sort((a, b) => a.no - b.no);
    }
    async getDetail(url) {
        const comic = wtComic(url); if (!comic) throw wtError("URL", "作品網址格式錯誤");
        const [html, episodes] = await Promise.all([this._get(comic.link), this._episodes(comic)]);
        const doc = new Document(html), meta = name => { const node = wtFirst(doc, 'meta[property="' + name + '"]'); return node ? wtClean(node.attr("content")) : ""; };
        const name = wtText(doc, ".detail_header .subj, h1.subj, h3.subj") || meta("og:title");
        if (!name || meta("og:url").indexOf("title_no=" + comic.id) < 0) throw wtError("DETAIL", "未取得指定作品資料");
        if (!episodes.length) throw wtError("CHAPTERS", "沒有可免費閱讀的章節");
        // Episode numbers lead each name, so the app's chapter recognition
        // and reader order follow them even for titles without a number; the
        // title's own ASCII digits become full-width so they cannot win.
        const width = Math.max(4, String(episodes[episodes.length - 1].no).length);
        const chapters = episodes.map(e => ({url: e.url, name: String(e.no).padStart(width, "0") + "｜" + (e.title || "第" + e.no + "話").replace(/[0-9]/g, d => String.fromCharCode(d.charCodeAt(0) + 0xfee0)), scanlator: "", dateUpload: e.date ? String(e.date) : ""})).reverse();
        const author = doc.select(".detail_header .author_area a.author, .detail_header .author_area").map(n => wtClean(n.text).replace(/\s*作家資訊\s*$/, "")).filter(Boolean)[0] || "";
        const dayInfo = wtText(doc, ".day_info");
        return {name, link: comic.link, imageUrl: wtImage(meta("og:image")), author, artist: "", description: wtText(doc, "p.summary") || meta("og:description"),
            genre: doc.select(".detail_header .genre").map(n => wtClean(n.text)).filter(Boolean), status: /完結/.test(dayInfo) ? 1 : dayInfo ? 0 : 5, chapters};
    }
    async getPageList(url) {
        const chapter = wtChapter(url); if (!chapter) throw wtError("URL", "章節網址格式錯誤");
        const doc = new Document(await this._get(chapter)), pages = [];
        for (const img of doc.select("#_imageList img._images")) {
            const image = wtImage(img.attr("data-url") || img.attr("src"));
            if (image) pages.push({url: image, headers: this.getHeaders(chapter)});
        }
        if (!pages.length) throw wtError("IMAGES", "未取得圖片，此章節可能需要付費或快速看");
        return pages;
    }
}

/* MangaDex public API v5 source (Chinese chapters). MIT. */
const mangayomiSources = [{
    name: "MangaDex", id: 1827634466, lang: "zh", baseUrl: "https://mangadex.org", apiUrl: "https://api.mangadex.org",
    iconUrl: "https://mangadex.org/favicon.ico", typeSource: "single", itemType: 0, isManga: true,
    sourceCodeLanguage: 1, version: "0.1.0", appMinVerReq: "0.9.9", pkgPath: "manga/src/zh/mangadex.js",
    hasCloudflare: false, isNsfw: false,
    notes: "MangaDex 公開 API：只列有中文翻譯的作品。熱門、最新更新、搜尋與排序、全部中文章節（標示翻譯組）。來源設定可選繁體、簡體或兩者。"
}];
const MD_API = "https://api.mangadex.org", MD_WEB = "https://mangadex.org", MD_COVER = "https://uploads.mangadex.org/covers/", MD_LIMIT = 20;
const MD_LANGS = [["zh-hk,zh", "繁體與簡體"], ["zh-hk", "只要繁體"], ["zh", "只要簡體"]];
const MD_SORTS = [["relevance", "相關度"], ["followedCount", "追蹤數"], ["latestUploadedChapter", "最新更新"], ["createdAt", "新加入"], ["rating", "評分"]];
const MD_STATUS = {ongoing: 0, completed: 1, hiatus: 2, cancelled: 3};
// Content ratings shown everywhere; erotica and pornographic stay out of this non-18+ source.
const MD_RATINGS = "&contentRating[]=safe&contentRating[]=suggestive";
function mdError(code, text) { return new Error("MangaDex：" + text + "（MD-" + code + "）。"); }
function mdPage(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 1; }
function mdId(value, kind) { const m = new RegExp("^https://mangadex\\.org/" + kind + "/([0-9a-f-]{36})(?:[/?#]|$)").exec(String(value || "")); return m ? m[1] : ""; }
function mdWide(text) { return text.replace(/[0-9]/g, d => String.fromCharCode(d.charCodeAt(0) + 0xFEE0)); }
// The first of the given languages a localized-string map has.
function mdPick(map, langs) { if (!map) return ""; for (const l of langs) if (map[l]) return map[l]; const v = Object.values(map); return v.length ? v[0] : ""; }
function mdTitle(attr) {
    const alt = {};
    for (const a of attr.altTitles || []) for (const [k, v] of Object.entries(a)) if (!alt[k]) alt[k] = v;
    return mdPick(alt, ["zh-hk", "zh-tw", "zh"]) || mdPick(attr.title, ["en", "ja-ro"]);
}
function mdCover(manga, size) {
    const rel = (manga.relationships || []).find(r => r.type === "cover_art" && r.attributes);
    return rel ? MD_COVER + manga.id + "/" + rel.attributes.fileName + (size ? "." + size + ".jpg" : "") : "";
}

class DefaultExtension extends MProvider {
    constructor() { super(); this.client = new Client(); this.prefs = new SharedPreferences(); }
    get supportsLatest() { return true; }
    // The API answers 403 "Bot challenge" to browser User-Agents, which is what the app sends by default.
    getHeaders(url) { return {Referer: MD_WEB + "/", "User-Agent": "Mangayomi"}; }
    _langs() { const v = this.prefs.get("languages"); return (MD_LANGS.some(l => l[0] === v) ? v : MD_LANGS[0][0]).split(","); }
    async _json(path) {
        let res;
        try { res = await this.client.get(MD_API + path, this.getHeaders()); } catch (_) { throw mdError("HTTP", "API 暫時無法連線"); }
        if (Number(res.statusCode) === 404) throw mdError("404", "找不到這部作品或章節");
        if (Number(res.statusCode) === 429) throw mdError("RATE", "請求太頻繁，請稍後再試");
        let data;
        try { data = JSON.parse(res.body); } catch (_) { throw mdError("JSON", "API 回應格式錯誤"); }
        if (Number(res.statusCode) !== 200 || data.result !== "ok") throw mdError("HTTP", "API 回應 " + res.statusCode);
        return data;
    }
    async _list(sort, page, title) {
        page = mdPage(page);
        const langs = this._langs().map(l => "&availableTranslatedLanguage[]=" + l).join("");
        const data = await this._json("/manga?limit=" + MD_LIMIT + "&offset=" + (page - 1) * MD_LIMIT + "&order[" + sort + "]=desc&includes[]=cover_art&hasAvailableChapters=true" + langs + MD_RATINGS + (title ? "&title=" + encodeURIComponent(title) : ""));
        if (!Array.isArray(data.data)) throw mdError("LIST", "清單格式錯誤，API 可能已改版");
        return {list: data.data.map(m => ({name: mdTitle(m.attributes), link: MD_WEB + "/title/" + m.id, imageUrl: mdCover(m, 256)})), hasNextPage: page * MD_LIMIT < Number(data.total)};
    }
    getPopular(page) { return this._list("followedCount", page); }
    getLatestUpdates(page) { return this._list("latestUploadedChapter", page); }
    search(query, page, filters) {
        const f = Array.isArray(filters) ? filters[0] : null, opt = f && Array.isArray(f.values) ? f.values[Number(f.state) || 0] : null;
        const text = String(query || "").trim(), sort = opt && MD_SORTS.some(s => s[0] === opt.value) ? opt.value : "relevance";
        return this._list(sort === "relevance" && !text ? "followedCount" : sort, page, text);
    }
    async getDetail(url) {
        const id = mdId(url, "title");
        if (!id) throw mdError("URL", "不是 MangaDex 作品網址");
        const m = (await this._json("/manga/" + id + "?includes[]=author&includes[]=artist&includes[]=cover_art")).data, a = m.attributes;
        const people = type => [...new Set(m.relationships.filter(r => r.type === type && r.attributes).map(r => r.attributes.name))];
        const langs = this._langs(), chapters = [];
        for (let offset = 0, total = 1; offset < total; offset += 500) {
            const feed = await this._json("/manga/" + id + "/feed?limit=500&offset=" + offset + langs.map(l => "&translatedLanguage[]=" + l).join("") +
                "&order[volume]=asc&order[chapter]=asc&includes[]=scanlation_group&includeExternalUrl=0" + MD_RATINGS);
            total = Number(feed.total) || 0;
            for (const c of feed.data) {
                const ca = c.attributes, group = c.relationships.find(r => r.type === "scanlation_group" && r.attributes);
                const label = (ca.volume ? "第" + ca.volume + "卷 " : "") + (ca.chapter ? "第" + ca.chapter + "話" : "單話") + (ca.title ? " " + ca.title : "");
                chapters.push({name: String(chapters.length + 1).padStart(4, "0") + "｜" + mdWide(label), url: MD_WEB + "/chapter/" + c.id,
                    dateUpload: String(Date.parse(ca.publishAt) || ""), scanlator: (group ? group.attributes.name : "") + (langs.length > 1 ? (ca.translatedLanguage === "zh-hk" ? "（繁）" : "（簡）") : "")});
            }
        }
        return {
            name: mdTitle(a), imageUrl: mdCover(m), author: people("author").join("、"), artist: people("artist").join("、"),
            description: mdPick(a.description, ["zh-hk", "zh-tw", "zh", "en"]), status: MD_STATUS[a.status] !== undefined ? MD_STATUS[a.status] : 5,
            genre: a.tags.map(t => mdPick(t.attributes.name, ["en"])).filter(Boolean), chapters: chapters.reverse()
        };
    }
    async getPageList(url) {
        const id = mdId(url, "chapter");
        if (!id) throw mdError("URL", "不是 MangaDex 章節網址");
        const data = await this._json("/at-home/server/" + id), ch = data.chapter;
        if (!/^https:\/\/[^/\s]+$/.test(data.baseUrl) || !ch || !/^[0-9a-f]+$/.test(ch.hash) || !Array.isArray(ch.data) || !ch.data.length) throw mdError("PAGES", "圖片清單格式錯誤，可能是外部連結章節");
        return ch.data.map(file => ({url: data.baseUrl + "/data/" + ch.hash + "/" + file, headers: this.getHeaders(url)}));
    }
    getFilterList() { return [{type_name: "SelectFilter", name: "排序", state: 0, values: MD_SORTS.map(o => ({type_name: "SelectOption", value: o[0], name: o[1]}))}]; }
    getSourcePreferences() {
        return [{key: "languages", listPreference: {title: "章節語言", summary: "清單只顯示有這些翻譯的作品，章節也只列這些語言。", valueIndex: 0, entries: MD_LANGS.map(l => l[1]), entryValues: MD_LANGS.map(l => l[0])}}];
    }
}

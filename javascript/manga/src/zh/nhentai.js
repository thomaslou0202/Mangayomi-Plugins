/* nhentai public API v2 source. MIT. */
const mangayomiSources = [{
    name: "nhentai", id: 1827634464, lang: "zh", baseUrl: "https://nhentai.net", apiUrl: "https://nhentai.net/api/v2",
    iconUrl: "https://nhentai.net/favicon.png", typeSource: "single", itemType: 0, isManga: true,
    sourceCodeLanguage: 1, version: "0.1.0", appMinVerReq: "0.9.9", pkgPath: "manga/src/zh/nhentai.js",
    hasCloudflare: false, isNsfw: true,
    notes: "nhentai 公開 API：熱門、最新、關鍵字搜尋（可用站方 tag:、artist:、parody:、language: 等語法），輸入編號可直接開啟本子。來源設定可切換預設語言（中文／日文／英文／全部）。"
}];
const NH_BASE = "https://nhentai.net", NH_API = NH_BASE + "/api/v2", NH_HEADERS = {Referer: NH_BASE + "/"};
// shortcut: fixed hosts from /api/v2/cdn; read that endpoint if these hosts stop working.
const NH_IMAGE = "https://i1.nhentai.net/", NH_THUMB = "https://t1.nhentai.net/";
const NH_SORTS = [["date", "最新"], ["popular", "總人氣"], ["popular-today", "今日人氣"], ["popular-week", "本週人氣"], ["popular-month", "本月人氣"]];
const NH_LANGS = [["language:chinese", "中文"], ["language:japanese", "日文"], ["language:english", "英文"], ["", "全部"]];
function nhError(code, text) { return new Error("nhentai：" + text + "（NH-" + code + "）。"); }
function nhPage(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 1; }
function nhId(value) { const m = /^(?:https:\/\/nhentai\.net\/g\/)?([1-9]\d{0,8})\/?$/.exec(String(value || "").trim()); return m ? m[1] : ""; }
function nhPath(value) { return /^galleries\/\d+\/[\w.]+$/.test(String(value)) ? value : ""; }
function nhItem(id, japanese, english, thumb) { return {name: japanese || english || String(id), link: NH_BASE + "/g/" + id + "/", imageUrl: thumb ? NH_THUMB + thumb : ""}; }

class DefaultExtension extends MProvider {
    constructor() { super(); this.client = new Client(); this.prefs = new SharedPreferences(); }
    get supportsLatest() { return true; }
    getHeaders(url) { return NH_HEADERS; }
    async _json(path) {
        let res;
        try { res = await this.client.get(NH_API + path, NH_HEADERS); } catch (_) { throw nhError("HTTP", "網站暫時無法連線"); }
        if (Number(res.statusCode) === 404) throw nhError("404", "找不到這本，可能已被刪除");
        if (Number(res.statusCode) === 429) throw nhError("RATE", "請求太頻繁，請稍後再試");
        if (Number(res.statusCode) !== 200) throw nhError("HTTP", "伺服器回應 " + res.statusCode);
        try { return JSON.parse(res.body); } catch (_) { throw nhError("JSON", "回應不是 API 資料，可能被 Cloudflare 擋下，請先在 WebView 開啟網站"); }
    }
    async _gallery(url) {
        const id = nhId(url);
        if (!id) throw nhError("URL", "不是 nhentai 本子網址");
        const g = await this._json("/galleries/" + id);
        if (!g || String(g.id) !== id || !Array.isArray(g.pages) || !g.title) throw nhError("DETAIL", "本子資料格式錯誤，API 可能已改版");
        return g;
    }
    async _search(query, sort, page) {
        const text = String(query || "").trim(), lang = /language:/i.test(text) ? "" : await this.prefs.get("language");
        const q = (text + " " + (lang == null ? NH_LANGS[0][0] : String(lang))).trim() || "pages:>0";
        page = nhPage(page);
        const data = await this._json("/search?query=" + encodeURIComponent(q) + "&sort=" + sort + "&page=" + page);
        if (!data || !Array.isArray(data.result)) throw nhError("LIST", "清單格式錯誤，API 可能已改版");
        return {list: data.result.map(g => nhItem(g.id, g.japanese_title, g.english_title, nhPath(g.thumbnail))), hasNextPage: page < Number(data.num_pages)};
    }
    getPopular(page) { return this._search("", "popular-week", page); }
    getLatestUpdates(page) { return this._search("", "date", page); }
    async search(query, page, filters) {
        const filter = Array.isArray(filters) ? filters[0] : null, option = filter && Array.isArray(filter.values) ? filter.values[Number(filter.state) || 0] : null;
        const sort = option && NH_SORTS.some(s => s[0] === option.value) ? option.value : "date";
        if (nhId(query) && nhPage(page) === 1) {
            try { const g = await this._gallery(query); return {list: [nhItem(g.id, g.title.japanese, g.title.english, nhPath(g.thumbnail && g.thumbnail.path))], hasNextPage: false}; }
            catch (e) { if (!/NH-404/.test(e.message)) throw e; } // a number that is no gallery id is searched as a keyword
        }
        return this._search(query, sort, page);
    }
    async getDetail(url) {
        const g = await this._gallery(url), tags = type => (g.tags || []).filter(t => t.type === type).map(t => t.name);
        const info = [["原作", "parody"], ["角色", "character"], ["社團", "group"], ["語言", "language"], ["分類", "category"]]
            .filter(([, type]) => tags(type).length).map(([label, type]) => label + "：" + tags(type).join("、"));
        return {
            name: g.title.japanese || g.title.english || String(g.id), imageUrl: NH_THUMB + nhPath(g.cover && g.cover.path),
            author: tags("artist").join("、"), genre: tags("tag"), status: 1,
            description: [g.title.english, ...info, "頁數：" + g.num_pages, "編號：" + g.id].filter(Boolean).join("\n"),
            chapters: [{name: "單本", url: NH_BASE + "/g/" + g.id + "/", dateUpload: String(Number(g.upload_date) * 1000 || ""), scanlator: g.scanlator || ""}]
        };
    }
    async getPageList(url) {
        const g = await this._gallery(url), pages = g.pages.slice().sort((a, b) => a.number - b.number).map(p => nhPath(p.path));
        if (!pages.length || pages.some(p => !p)) throw nhError("PAGES", "圖片清單格式錯誤，API 可能已改版");
        return pages.map(p => ({url: NH_IMAGE + p, headers: NH_HEADERS}));
    }
    getFilterList() { return [{type_name: "SelectFilter", name: "排序", state: 0, values: NH_SORTS.map(o => ({type_name: "SelectOption", value: o[0], name: o[1]}))}]; }
    getSourcePreferences() {
        return [{key: "language", listPreference: {title: "預設語言", summary: "熱門、最新與搜尋都只顯示這個語言；搜尋時可自己加 language: 覆蓋。",
            valueIndex: 0, entries: NH_LANGS.map(l => l[1]), entryValues: NH_LANGS.map(l => l[0])}}];
    }
}

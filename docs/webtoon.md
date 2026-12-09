# WEBTOON

LINE WEBTOON 繁體中文站（`https://www.webtoons.com/zh-hant/`）的原創 Mangayomi JavaScript 漫畫來源，固定 ID `1827634463`，最低 App 版本 0.9.9。

在漫畫套件庫加入 `https://raw.githubusercontent.com/thomaslou0202/Mangayomi-Plugins/main/index.json`，重新整理擴充套件清單後安裝「WEBTOON」。Windows 和 Android 使用同一份套件。

## 支援範圍

- 熱門：站方「人氣排行」前 30 名。
- 最新：今天（台灣時間）的原創更新清單，依更新時間排序。
- 搜尋：預設搜尋原創作品；在篩選的「搜尋範圍」選 CANVAS 可搜尋投稿作品。沿用站方分頁。
- 瀏覽：搜尋欄留空時，依篩選的「瀏覽」顯示熱門趨勢、CANVAS 排行、星期一到日的原創、完結作品，或各類型（依人氣排序）。站方把整份清單放在同一頁，來源每 60 部分成一頁。
- 章節：從站方手機版的章節介面一次取得全部免費章節，依話數排序並附上發布時間。章節名稱前加上話數（例如 `0001｜[第１話]`），讓 Mangayomi 的章節識別與閱讀器下一章順序一致；原標題的數字改成全形，避免被誤認成話數。
- 圖片：讀取公開閱讀頁的圖片，附上站方要求的 `https://www.webtoons.com/` Referer。

## 限制

- 需付費、快速看或只在官方 App 提供的章節不會出現在章節清單。
- 不提供登入。標示 18 歲以上的「大人系」作品目前不需登入即可閱讀；站方改成需要驗證時就無法讀取。

## 驗證

2026-12-09 以實際來源程式測試公開網站：

- 人氣排行 30 部；今日更新分成 3 頁；原創搜尋「女」共 6 頁；CANVAS 搜尋、完結、類型與 CANVAS 排行均可瀏覽。
- [看臉時代](https://www.webtoons.com/zh-hant/school/kanlianshidai/list?title_no=546)取得 628 話；第 1 話 103 張圖片，圖片伺服器回傳 HTTP 200、JPEG。
- CANVAS 作品與完結作品的作品頁、章節與圖片均可讀取。
- 自動測試涵蓋清單分頁與去重、搜尋範圍與分頁、章節介面分頁、App 章節去重及閱讀順序、CANVAS 章節網址、錯誤作品、圖片網域與 Referer。

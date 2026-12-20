# 媽媽的食譜

純靜態網站（無框架、無 npm），部署在 GitHub Pages。使用者是媽媽，介面要字大、簡單、莫蘭迪深藍。

## 新增食譜（最常見的工作）

使用者會給手寫照片或截圖。**不需要讀其他檔案**，照下面做：

0. 先 `git pull --rebase`（家人會從網站上直接新增食譜，遠端常有新 commit）。
1. 辨識圖片，在 `recipes/` 新增一個檔 `<英文小寫-連字號>.json`（檔名就是 id）。
2. 執行 `python3 tools/build.py`（自動整理全形標點、檢查格式、打包成 `data/recipes.js`）。有錯會印出來，修到顯示 OK。
3. `git add -A && git commit -m "新增：菜名" && git push`。push 後約一分鐘上線。

一次給多張就一次全部做完再 build、commit 一次。

### 格式

```json
{
  "title": "紅豆湯",
  "category": "中式點心",
  "sub": "甜湯",
  "tags": ["甜湯", "電鍋"],
  "time": 120,
  "servings": 6,
  "servingsUnit": "碗",
  "intro": "一句話介紹。",
  "ingredients": [
    { "items": [
      { "name": "紅豆", "amount": 300, "unit": "公克" },
      { "name": "鹽", "amount": "一小撮" }
    ] },
    { "group": "調味", "items": [
      { "name": "糖", "amount": 1.5, "unit": "大匙", "note": "依口味增減" }
    ] }
  ],
  "steps": ["第一步。", "第二步。"],
  "tips": ["小叮嚀。"],
  "image": "images/red-bean-soup.jpg",
  "source": "images/original/red-bean-soup.jpg"
}
```

- 必填：`title`、`category`、`ingredients`、`steps`。其餘沒有就整個省略，不要填空字串。
- `category`（大類）只能用：中式點心、中式料理、麵包、蛋糕、西點、冰淇淋、其他。
- `sub`（細項，選填）：中式點心 → 酥餅餅乾、糕粿、包子饅頭、麵食餅類、凍類、甜湯；麵包 → 吐司、餐包甜麵包、歐式麵包、Pizza；蛋糕 → 戚風海綿、磅蛋糕、乳酪蛋糕、慕斯、蛋糕捲；西點 → 餅乾、布丁、果凍、塔派、泡芙；中式料理 → 肉類、海鮮、蔬菜、蛋與豆腐、湯品、飯麵。其他大類沒有細項。中西都有的品項（餅乾、果凍）先看是中式還是西式再選大類，例如桃酥是中式點心的酥餅餅乾。要增減分類改 `data/site.js`。
- `amount`：能換算的寫**數字**（半匙寫 `0.5`，1/3 寫 `0.33`），網站會依人數自動換算；「適量、少許」寫字串且不寫 `unit`。
- `time` 是總分鐘數（含發酵、冷藏）；`servings` 是這個配方做出的數量，單位不是「人份」才寫 `servingsUnit`（個、條、球…）。
- `oven`（烤溫與時間，例如 `"170°C 烤 40 分鐘"`）、`mold`（模具，例如 `"6 吋圓模"`）是烘焙用的選填文字。烘焙食材盡量用公克。
- `notes` 是家人在網站上記的「做過的筆記」（`[{ "date": "2026-12-20", "text": "…" }]`），修改既有食譜時要原樣保留。
- `source` 是媽媽的原稿照片（會顯示在食譜頁「原稿」區），`image` 是成品照。圖片先縮到長邊 1600 以內：`sips -Z 1600 檔案 --out images/original/<id>.jpg`。

### 辨識原則

- 忠於原稿：份量、順序、媽媽的用語照寫，不要自己改配方或補步驟。
- 看不清楚或原稿沒寫的（份量、時間、人數）**不要猜**，該欄省略，最後列給使用者確認。
- 原稿的口語單位照用（一碗、一飯匙、一把）。
- 步驟一句一個動作，寫成完整句子；原稿的訣竅放 `tips`。

## 其他

- `data/recipes.js` 是自動產生的，不要手改、不要讀。
- 網站上的「＋ 新增食譜／編輯」會用 GitHub API 直接 commit（`js/editor.js` 表單、`js/github.js` 存檔），檔名是 `recipes/r-xxxx.json`，格式同上。`data/key.json` 是用家人密碼加密過的存檔金鑰，不要動、不要刪。
- `data/wishes.js` 是家人在網站上存的「想做清單」（文字、連結、截圖 `images/wish/`），由網站寫入，不要手改。使用者說「把想做清單的某一則做成食譜」時才讀它。
- 改外觀：`css/style.css`（顏色變數在最上面）；改功能：`js/app.js`；網站名稱：`data/site.js`。
- 本機預覽：`python3 -m http.server 8765` 後開 http://localhost:8765 。

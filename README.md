# 像素小遊戲

復古像素風格的瀏覽器小遊戲。每款都是一個獨立的 HTML 檔，不用安裝，也不用任何函式庫或圖片素材：

- 地形在 Web Worker 裡產生，用 WebGL2 逐像素光線步進繪製。
- 儀表板和 HUD 用 Canvas 2D 手繪。
- 音效全部由 Web Audio 即時合成，預設靜音。

唯一的外部資源是 Google Fonts。

## STARGRAZER

深夜草原上的飛碟，用牽引光束把乳牛吸上天。第一次玩會有簡易教學。

![STARGRAZER](screenshots/stargrazer.png)

### 怎麼玩

用瀏覽器直接開啟 `stargrazer/dist/stargrazer.html`。

也可以開啟這個 repo 的 GitHub Pages（Settings → Pages → Deploy from a branch → `main` / root），再從首頁進入。

### 操作

| 動作 | 滑鼠／鍵盤 | 觸控 |
|---|---|---|
| 飛行 | 移動滑鼠：俯視時飛向游標；追尾和駕駛艙時左右轉向、上下升降 | 拖曳 |
| 旋轉衝刺 | 左鍵點一下，或 R | DASH |
| 反重力超速 | 按住左鍵，或 Shift | 按住 BOOST |
| 牽引光束 | 按住右鍵，或 F／E（可以和左鍵同時按） | 按住 BEAM |
| 調整高度（俯視） | 滑鼠滾輪，或 Q／Z | — |
| 切換視角 | Space（1／2／3 直接選） | VIEW |
| 音效開關 | M，或右上角按鈕 | 右上角按鈕 |

第一次開始遊戲時，左上角會跳出 5 步教學：轉向、升降、用光束抓一頭牛、衝刺，以及切換視角。按 SKIP 或 Esc 可以跳過。

![首次教學](screenshots/stargrazer_training.png)

### 網址參數

- `?seed=123`：固定世界種子，每次都產生同一片地形。
- `?fixedres`：關閉自動降低解析度。
- `?tutorial`：重新顯示首次教學。

### 修改與建置

原始碼在 `stargrazer/src/`：

- `src/js/*.js`：主程式，依檔名順序合併（核心、著色器、WebGL、網格、世界、模擬、攝影機、渲染、UI、音效、輸入、教學、主迴圈）。
- `src/gen.js`：在 Web Worker 中執行的地形產生器。
- `src/template.html`：HTML 外殼和 CSS。

改完之後，在 `stargrazer/` 資料夾執行：

```sh
python3 build.py
```

就會重新產生 `dist/stargrazer.html`。只需要 Python 3，不用其他套件。

## 致謝

這款遊戲的設計需求（prompt）並非原創，是從 Threads 上的分享取得；目前找到最早的出處是 X 使用者 [@meta_pavy](https://x.com/meta_pavy/status/2122241297482408234) 的貼文。遊戲以這份 prompt 為基礎，使用 Claude 製作。

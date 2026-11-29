# 像素小遊戲

復古像素風格的瀏覽器小遊戲。每款都是一個獨立的 HTML 檔，不用安裝，也不用任何函式庫或圖片素材：

- 場景資料（地形、水池帆布、水波焦散）在 Web Worker 裡產生，畫面用 WebGL2 逐像素計算光線。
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

## 夜市撈金魚（NIGHT MARKET GOLDFISH）

夏夜夜市的撈金魚攤。先看整個魚池，點一下想撈的地方，鏡頭就會拉近過去。之後把手機當成紙網的握柄：傾斜手機移動紙網，往下壓一下入水，快速往上抬就能撈起，趁紙還沒破多撈幾條。

![夜市撈金魚](screenshots/night-market-goldfish.png)

### 怎麼玩

體感操控要用手機的 Safari 或 Chrome，直接打開 **HTTPS** 網址，例如開啟 GitHub Pages 後的：

`https://ti-na0619.github.io/pixel-mini-games/night-market-goldfish/dist/night-market-goldfish.html`

在 Claude App 或其他 App 的預覽視窗裡、或直接打開本機檔案時，手機不會提供陀螺儀資料。這時遊戲會顯示「NO GYRO DATA」和原因，也可以改用觸控模式玩。

按 START 之後：

1. iPhone 會詢問能不能存取「動作與方向」，請按「允許」。
2. 倒數時拿穩手機，這時的角度會成為水平基準。之後隨時可以按 RE-CENTER 重新校準。按 PLAY AGAIN 再玩一次時不會重新倒數，看到 READY? 時拿穩手機就好。
3. 畫面先顯示整個魚池。用拇指點想撈的位置，鏡頭會拉近到那裡。
4. 近景裡紙網固定在畫面右下角，像透過手機鏡頭看水面（AR）：傾斜手機時網子不動，是魚池在畫面裡移動。RE-CENTER 旁的小方塊會即時顯示傾斜方向，左上角的小地圖則標出目前看到魚池的哪一塊。
5. 撈到魚後鏡頭會拉回全景，讓你挑下一個位置；沒撈到就留在原地再試一次。想換地方可以隨時按 ZOOM OUT 或小地圖。

傾斜手機只會移動網子，不會讓網子入水或撈起：

- **入水**：手機往下壓一下。也可以把網子移到想撈的位置後拿穩不動，網子外圍會出現一圈黃色進度環，集滿就會自動入水。
- **撈起**：網子在水裡時，剛好在網子上方、撈得到的魚會閃閃發亮，底部的提示也會變成閃爍的「LIFT UP NOW!」；同時撈得到兩條以上時，還會顯示 x2、x3。這時快速往上抬手機就能撈起。
- 魚的上方出現紅色「!」，代表牠被網子嚇到、準備逃走。

喜歡原本固定俯視全景的玩法，可以在標題畫面按 VIEW 按鈕切換成 CLASSIC，遊戲會記住你的選擇。

在電腦上會自動改用滑鼠和鍵盤模擬體感。

### 操作

| 動作 | 手機體感 | 觸控 | 滑鼠／鍵盤 |
|---|---|---|---|
| 選擇撈魚位置（全景） | 點魚池 | 點魚池 | 點魚池，或 Enter（選畫面中央） |
| 移動紙網 | 前後左右傾斜手機 | 手指按在網子哪一側，網子就往哪邊走（CLASSIC：拖曳） | 游標指向要去的方向（CLASSIC：移動滑鼠），或方向鍵／WASD |
| 入水 | 手機往下壓一下；或拿穩不動約 1 秒，等黃色進度環集滿 | 手指按在網子上停住約 0.3 秒 | 按住左鍵，或按住 Space |
| 撈起 | 快速往上抬手機 | 放開手指 | 放開左鍵或 Space |
| 拉回全景 | ZOOM OUT 或小地圖 | ZOOM OUT 或小地圖 | Z 或 Esc |
| 重新校準水平 | RE-CENTER | — | R |
| 音效開關 | 右上角按鈕 | 右上角按鈕 | M，或右上角按鈕 |

訣竅：慢慢入水、穩穩跟著魚、再順勢上撈。紙網在水裡移動太快會撕破；泡得越久紙越軟，撐不住大隻的金色錦鯉。每局有 3 支紙網。

### 調整手感（`?tune`）

如果覺得網子太快或太慢、往下壓卻沒入水，或是還不想撈就撈起來了，可以在網址後面加上 `?tune`：

`https://ti-na0619.github.io/pixel-mini-games/night-market-goldfish/dist/night-market-goldfish.html?tune`

畫面上方會多一個「⚙ 調整」按鈕，打開後可以邊玩邊調：

- **傾斜**：死區、左右和前後各要傾斜幾度才達到全速，以及反應曲線。
- **網子速度**：AR 近景、CLASSIC 和網子在水裡時，各自分開調。
- **判定門檻**：往下壓要多用力才算入水、往上抬要多快才算撈起。
- **自動入水**：拿穩不動幾秒後自動入水。設成 0 就關掉，只能靠往下壓入水。

面板裡的小圖會即時畫出目前的傾斜，以及上下方向的加速度和兩條門檻線（橘線是入水，綠線是撈起），可以看出自己的動作有沒有超過門檻。

數值會存在這支手機上，之後用一般網址玩也會套用；按「恢復預設」可以清除。按「複製數值」會把目前的設定複製成 JSON，填進 `input.js` 開頭的 `TUNE_DEFAULTS` 再重新建置，就會成為新的預設值。

### 修改與建置

原始碼在 `night-market-goldfish/src/`，依下列順序合併：

- `head.html`：HTML 外殼和 CSS。
- `util.js`：數學工具和 32 色調色盤。
- `assets.js`：在 Web Worker 中產生帆布高度場和水波焦散。
- `audio.js`：Web Audio 合成音效。
- `input.js`：陀螺儀、低通濾波、手勢偵測，以及手感參數（`TUNE`）。
- `world.js`：水波、金魚群、紙網物理、遊戲流程，以及全景與 AR 近景之間的鏡頭切換。
- `render.js`：WebGL2 渲染（水面折射與反射、4×4 拜耳抖動）。
- `ui.js`：Canvas 2D 介面。
- `main.js`：啟動、主迴圈和 `?tune` 調整面板。

改完之後，在 `night-market-goldfish/` 資料夾執行：

```sh
python3 build.py
```

就會重新產生 `dist/night-market-goldfish.html`。只需要 Python 3，不用其他套件。

## 致謝

STARGRAZER 的設計需求（prompt）並非原創，是從 Threads 上的分享取得；目前找到最早的出處是 X 使用者 [@meta_pavy](https://x.com/meta_pavy/status/2122241297482408234) 的貼文。遊戲以這份 prompt 為基礎，使用 Claude 製作。

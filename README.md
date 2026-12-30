# 舞台寫燈模擬器

3D 舞台燈光模擬，寫 cue、排站位圖。純靜態網頁，不需要建置。

網址：https://lisanlabco.github.io/stage-light/

## 模型來源

- 人物（`models/lead.glb`、`guitar.glb`、`bass.glb`、`drummer.glb`、`keys.glb`）：由 [Grab3D](https://grab3d.com/) 的 vampire、hoodie teen、teen character、teen girl、man、cyberpunk character、kunoichi、female mechanic 重新組合，CC0 1.0（網站說明為 AI 輔助產生）。有修改：頭部與身體重組、減面、重做貼圖、改髮色和衣服顏色、統一骨架、加上陰影用的低面數版本。
- 吉他和貝斯（`models/axe.glb`、`axeb.glb`）：[Grab3D](https://grab3d.com/)，CC0 1.0。
- 鼓組（`models/drums.glb`）：[Grab3D](https://grab3d.com/models/music/drum-kit/)，CC0 1.0。
- `gltf-loader.min.js`：three.js r170 的 GLTFLoader，MIT。

## 自動編 cue

`auto-cue.js` 聽一首歌（音樂檔或麥克風），找出節拍、段落和強弱，排出 cue 和換燈時間。全部在瀏覽器裡計算；麥克風的聲音只轉成頻段、和聲、音量的數字，不錄音、不保存、不上傳。

存檔多了四個選用欄位，舊存檔沒有也能照常打開：`bt`（每四拍的時間）、`bd`（歌的長度）、`vt`（用麥克風聽來的，沒有音樂檔）、cue 的 `au`（自動編、還沒手動改過）。

電腦按「連手機」後，也能用手機的麥克風聽歌：手機自己分析，只把節拍和段落傳給電腦排 cue。

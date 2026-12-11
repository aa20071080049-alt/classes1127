# 好價 GoodBuy

依《網購商品比價與選購推薦系統_最終系統規格書》完成的前端。使用原生 HTML、CSS 與 JavaScript ES modules；Firebase Web SDK 從官方 CDN 載入。

## 本階段包含

- 電視搜尋、平台網址比對、篩選與排序。
- momo、PChome 示範刊登與同型號比較；明確標示示範資料。
- 電視必要條件、4K 偏好、含運價計算、運費未知提示及手動輸入折價金額。
- 商品規格與價格歷史檢視。
- Firebase Authentication Google 登入；登入後以 Cloud Firestore 保存個人追蹤、通知及已讀狀態。
- Firestore 使用者資料依 UID 隔離；公開商品與價格集合唯讀，前端不能寫入。
- Firebase adapter 與本機 demo repository 分離，登入前仍可搜尋和比較示範資料。

商品、刊登、價格、評分及歷史仍為示範資料；手動價格檢查只檢查目前示範快照，沒有背景更新、外部 AI 或購物平台連線。手動輸入的個人折價額只保存在該登入者目前瀏覽器。

## 本機執行

在專案根目錄執行：

    python -m http.server 8000 --directory docs

開啟 http://localhost:8000。由於使用 JavaScript modules，請透過 HTTP 伺服器載入，不要直接以 file:// 開啟。Firebase Authentication 的本機測試網址需要在 Firebase Authentication 的授權網域中包含 `localhost`。

## Firebase 專案

- Firebase 專案：`goodbuy-compare-20261211-ncu`
- Web App：`1:460579045666:web:dba84a0e4bd133e328257b`
- Cloud Firestore Standard 預設資料庫位於 `asia-east1`（台灣）。
- Google Sign-In 提供者已啟用；Firestore 安全規則已部署。
- 前端公開設定位於 `docs/js/firebase-config.js`。Firebase Web API key 是用來識別專案的公開設定；資料安全由 `firestore.rules` 控制。
- `firebase.json` 設定 Firestore Rules 部署路徑。Google Sign-In 提供者設定已部署至 Firebase。
- 已用 Google 登入驗證前端連線，並測試追蹤資料寫入/讀取後刪除測試追蹤。
- 重新發布 Rules：`npx -y firebase-tools@latest deploy --only firestore:rules`。若未來調整登入提供者，可用 Firebase Console 設定。
- Firebase CLI 預設專案已寫入 `.firebaserc`。CLI 僅用於服務設定；網站仍依規格部署到 GitHub Pages。

## 功能測試

    npm test

GitHub Pages 可由 main 分支的 /docs 目錄部署。部署到 GitHub Pages 前，需在 Firebase Authentication 的授權網域中加入實際的 GitHub Pages 網域。目前沒有任何平台正式資料來源。

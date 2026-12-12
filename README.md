# 全球呼吸治療醫材上市後安全監控平台 (Global Respiratory Device PMS Monitor)

依據 **ISO 13485:2016 §8.2.1**、**MDSAP** 與 **EU MDR Art. 83–87** 設計的每週自動更新全球呼吸治療醫療器材不良事件與召回監控網站。

- **線上瀏覽**：`https://lin550family-stack.github.io/respiratory-pms-monitor/`
- **自動更新排程**：每週一 08:30（台灣時間，Asia/Taipei）自動檢索全球 10 大主管機關並更新網站資料。

## 涵蓋監管機構（全球 10 大法規區域）

1. 美國 US FDA（MAUDE / Medical Device Recalls / Recalls & Early Alerts / openFDA）
2. 歐盟 - 德國 BfArM（製造商現場安全通知 FSN）
3. 歐盟 - 法國 ANSM（醫療產品安全資訊與召回）
4. 歐盟 - 愛爾蘭 HPRA（Safety Notices & FSN Summary）
5. 英國 UK MHRA（藥物與醫材警訊及 FSN）
6. 日本 Japan PMDA（醫療器材自主回收情報 / 醫療安全情報）
7. 台灣 Taiwan TFDA（醫療器材安全及回收訊息）
8. 澳洲 Australia TGA（DAEN / SARA / DRAC）
9. 加拿大 Health Canada（Recalls and Safety Alerts）
10. 巴西 Brazil ANVISA（Tecnovigilância 安全警訊）

## 涵蓋呼吸治療器材分類（US FDA Product Codes）

- `BTM`：手動急救甦醒球（Manual Resuscitator）
- `BZD`：CPAP / BiPAP 面罩與呼吸器（CPAP / BiPAP & Ventilators）
- `CAI`：呼吸管路系統（Breathing Circuits）
- `BTT`：呼吸氣體濕化器（Respiratory Humidifiers）
- `CAH/BYG`：細菌/病毒過濾器與人工鼻（Filters & HMEF）
- `BTO/BTR`：氣切與插管耗材（Airway Management）

## 專案結構

- `index.html` / `styles.css` / `app.js`：前端靜態監控介面（含互動式品保評估紀錄 `localStorage` 與 UTF-8 BOM CSV 稽核報表匯出）。
- `data/index.json`、`data/latest.json`、`data/YYYY-WXX.json`：每週結構化監控資料與歷史存檔索引。
- `scripts/update_weekly.py`：資料結構驗證與歷週索引更新腳本。
- `scripts/publish_gh_pages_api.py`：透過 GitHub Git Data REST API 自動發布更新至 `gh-pages` 分支。

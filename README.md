# 國立暨南國際大學管理學院空間與排課整合系統

本專案為 **1151 軟體工程學期專案**，旨在為國立暨南國際大學管理學院打造一套整合「空間查詢與 360° 導覽」、「空間與物品預約借用」及「教師志願排課」的 Web 系統。全系統共用單一帳號驗證機制與 PostgreSQL 關聯式資料庫，並支援本機開發執行與 Vercel 雲端部署。

**SQL 資料庫檔案**：[docs_and_sql/DATABASE_SCHEMA.sql](docs_and_sql/DATABASE_SCHEMA.sql)

> **現況基準說明**：本專案功能、API 與資料表結構皆以現行程式碼及 [docs_and_sql/DATABASE_SCHEMA.sql](docs_and_sql/DATABASE_SCHEMA.sql) 為準，其餘早期規劃文件（如 `system.md`、`資料庫＆後端.md`）僅供背景參考。

---

## 主要功能

- **帳號與權限管理**
  - 支援使用者註冊、登入與修改密碼，新註冊帳號需經管理員審核通過後方可啟用。
  - 依角色（訪客、學生／一般使用者、教師、管理員）提供對應的操作權限。

- **空間查詢與導覽（`frontend/space-query.html`）**
  - 支援依樓層、空間類型與容納人數篩選管院教室。
  - 整合 1F–3F 互動式 SVG 平面圖與 Pannellum 2.5.6 360° 全景檢視，並提供一鍵跳轉至該教室預約頁面的功能。

- **空間與物品預約借用（`frontend/booking.html`）**
  - 提供教室週借用表與可用時段查詢，並自動整合已確認的課表資料，避免與正式課程衝突。
  - 支援同時申請借用教室與多項器材；管理員可進行審核（通過／退件）與領用、歸還紀錄管理。

- **志願排課與課表管理（`frontend/schedule.html`）**
  - 教師可登記授課志願並管理個人課程。
  - 管理員可於週曆介面調整課表、進行批次審核與移動，系統會自動偵測教師衝堂、教室衝堂與借用衝突，並支援將課表匯出為 Excel（`.xlsx`）。

- **整合首頁（`frontend/index.html`）**
  - 提供統一登入入口、各功能模組快速切換介面及資料匯出功能。

---

## 技術架構

- **後端**：Python、FastAPI、SQLModel / SQLAlchemy、PostgreSQL（`psycopg`）、`passlib[bcrypt]`、`python-dotenv`
- **前端**：HTML5 / CSS3 / JavaScript、Pannellum 2.5.6（360° 全景）、SVG 互動平面圖（1F–3F）、SheetJS（`xlsx.full.min.js`，Excel 匯出）
- **部署**：本機透過 Uvicorn 啟動；雲端支援 Vercel 部署（設定於 `vercel.json`）

---

## 專案目錄結構

```text
1151ncnuse/
├── main.py                        # FastAPI 主程式入口（掛載 API 路由與前端靜態頁面）
├── requirements.txt               # Python 相依套件清單
├── vercel.json                    # Vercel 部署與路由設定
├── backend/
│   ├── main.py                    # 後端獨立啟動入口（Auth / Booking）
│   ├── database.py                # 讀取 DATABASE_URL 與資料庫連線／欄位檢查
│   ├── models.py                  # 資料表模型（User, Classroom, Booking, Course, SemesterSetting, CourseChangeNotification）
│   ├── classrooms_seed.py         # 管院官方教室種子資料同步
│   └── routers/
│       ├── auth.py                # 帳號註冊、登入、密碼修改與審核 API
│       ├── booking.py             # 空間與器材預約、週借用表、審核與領還 API
│       ├── bookings.py            # 空間預約相容補充端點
│       ├── classrooms.py          # 教室資料查詢與管理 CRUD API
│       └── schedule.py            # 學期設定、志願排課、調課、通知與衝突偵測 API
├── frontend/
│   ├── index.html                 # 系統整合首頁與管理儀表板
│   ├── space-query.html           # 空間查詢、平面圖與 360° 全景導覽頁
│   ├── booking.html               # 空間與物品預約借用頁
│   ├── schedule.html              # 教師志願排課與週曆管理頁
│   ├── app.js / schedule.js       # 前端主邏輯腳本
│   ├── css/                       # 樣式表
│   └── js/                        # 各模組與共用前端腳本
├── assets/
│   └── maps/                      # 管院 1F–3F 向量平面圖（floor-1f.svg ~ floor-3f.svg）
├── docs_and_sql/
│   ├── SYSTEM_ARCHITECTURE.md     # 系統整體架構設計文件
│   ├── DATABASE_SCHEMA.sql        # 資料庫 DDL 與初始資料腳本
│   └── API_SPECIFICATION.md       # RESTful API 規格說明
├── system.md                      # 三模組整合系統架構規劃書
└── 資料庫＆後端.md                # 團隊協作與雲端資料庫設定指南
```

---

## 本機啟動與部署方式

### 1. 本機啟動（Quick Start）

1. **安裝相依套件**
   ```bash
   pip install -r requirements.txt
   ```

2. **設定資料庫連線**
   在 `backend/.env` 中新增環境變數 `DATABASE_URL`（PostgreSQL 連線字串）：
   ```env
   DATABASE_URL="postgresql://username:password@host:5432/dbname"
   ```
   > 註：若連線至非本機資料庫，系統會自動套用 `sslmode=require`；啟動時亦會自動檢查相關欄位並同步管院教室資料。

3. **啟動伺服器**
   ```bash
   uvicorn main:app --reload
   ```

4. **開啟系統**
   - 系統首頁：`http://127.0.0.1:8000`
   - FastAPI 互動式 API 文件：`http://127.0.0.1:8000/docs`

### 2. 雲端部署（Vercel）

專案已包含 `vercel.json`，部署至 Vercel 時會自動將 `/api/*` 與 `/docs`、`/redoc`、`/openapi.json` 導向 `main.py`（Python Serverless Function），其餘頁面與資源則由 `frontend/` 與 `assets/` 提供靜態服務。請記得於 Vercel 專案設定中配置 `DATABASE_URL` 環境變數。

---

## 相關設計文件

- [docs_and_sql/SYSTEM_ARCHITECTURE.md](docs_and_sql/SYSTEM_ARCHITECTURE.md)：系統整體架構設計書
- [docs_and_sql/DATABASE_SCHEMA.sql](docs_and_sql/DATABASE_SCHEMA.sql)：資料庫建表與初始資料腳本
- [docs_and_sql/API_SPECIFICATION.md](docs_and_sql/API_SPECIFICATION.md)：API 介面規格書
- [system.md](system.md)：三模組整合架構與分工規劃
- [資料庫＆後端.md](資料庫＆後端.md)：多人協作與雲端 PostgreSQL 設定指南

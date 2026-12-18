# 國立暨南國際大學 管理學院空間與排課整合系統
## 系統架構與軟體工程規格設計書 (System Architecture & Software Engineering Specification)

---

## 1. 系統概述與模組整合範圍

本系統整合國立暨南國際大學管理學院三大核心業務，並共用單一帳號驗證機制與 PostgreSQL 關聯式資料庫（`backend/models.py` / `docs_and_sql/DATABASE_SCHEMA.sql`）：

1. **帳號驗證與權限管理（Auth & RBAC）**：支援註冊申請、管理員帳號審核（`pending` / `active` / `rejected`）、登入簽發 Bearer Token 與修改密碼。
2. **空間查詢與 360° 導覽模組（`frontend/space-query.html`）**：提供樓層／容量／設備篩選、1F–3F 互動式 SVG 平面圖定位、Pannellum 2.5.6 360° 全景瀏覽、一鍵跳轉預約與管理員教室 CRUD。
3. **空間與物品預約借用模組（`frontend/booking.html`）**：整合正式課表顯示週借用狀態，支援教室與多項器材借用申請、衝突阻擋、管理員審核（通過／退件）與領用／歸還核銷。
4. **教師志願排課與課表管理模組（`frontend/schedule.html`）**：支援學期設定、教師授課志願登記、管理員週曆調課與批次操作、教師／教室／借用三類衝突偵測、課程異動通知與 Excel（`.xlsx`）匯出。

### 1.1 使用者角色與權限矩陣

| 角色 | 權限需求 | 核心使用場景 |
| :--- | :--- | :--- |
| **訪客 (Guest)** | 免登入 | 瀏覽管理學院教室資訊、設備說明、1F–3F 平面圖與 360° 全景影像；查詢教室可借用時段與週表。 |
| **學生／一般借用者 (`student`)** | 須登入 (`active`) | 提交空間與器材借用申請、查詢個人借用紀錄、取消尚未完成之借用申請、修改個人密碼。 |
| **教師 (`teacher`)** | 須登入 (`active`) | 包含學生權限，另可登記授課志願、管理個人課程、接收課程異動通知。 |
| **系統管理員 (`admin`)** | 須登入 (`active`) | 審核新註冊帳號、增刪修教室資料、審核空間借用並紀錄領用／歸還、管理學期設定與全系排課（含批次審核／移動與衝突檢視）。 |

---

## 2. 系統整體架構 (System Architecture)

系統採用前後端分離與單體式 FastAPI 服務整合部署架構：本機透過 Uvicorn 啟動 `main.py`，雲端透過 `vercel.json` 將 `/api/*` 與 OpenAPI 文件路由轉發至 Python Serverless Function，其餘靜態頁面與圖資由 `frontend/` 與 `assets/` 提供。

```mermaid
flowchart TD
    subgraph ClientLayer["客戶端展示層 (Frontend Static Pages)"]
        IndexPage["整合首頁 (frontend/index.html)"]
        SpacePage["空間查詢與 360° 導覽 (frontend/space-query.html)"]
        BookingPage["空間與物品借用 (frontend/booking.html)"]
        SchedulePage["志願排課週曆 (frontend/schedule.html)"]
    end

    subgraph APILayer["FastAPI 應用服務層 (main.py + backend/routers/)"]
        AuthRouter["auth.py (/api/auth/*)"]
        ClassroomsRouter["classrooms.py (/api/classrooms/*)"]
        BookingRouter["booking.py & bookings.py (/api/bookings/*)"]
        ScheduleRouter["schedule.py (/api/courses/*)"]
        OptionsAPI["main.py (/api/options)"]
    end

    subgraph DataLayer["資料持久層 (PostgreSQL / Supabase)"]
        DB[("關聯式資料庫 (DATABASE_URL)")]
        Seed["classrooms_seed.py (41 間管院教室同步)"]
        Maps["assets/maps/ (floor-1f.svg ~ floor-3f.svg)"]
    end

    ClientLayer <-->|RESTful APIs / JSON + Bearer Token| APILayer
    ClientLayer -->|靜態圖資載入| Maps
    APILayer <-->|SQLModel / SQLAlchemy| DB
    Seed -->|啟動時同步| DB
```

---

## 3. 資料庫設計 (Database Schema & ERD)

實際資料表定義於 `backend/models.py`，對應之 DDL 與種子資料腳本為 `docs_and_sql/DATABASE_SCHEMA.sql`，共包含 6 張資料表：

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : submits
    CLASSROOMS ||--o{ BOOKINGS : reserved_in
    USERS ||--o{ COURSES : teaches
    CLASSROOMS ||--o{ COURSES : assigned_to
    USERS ||--o{ COURSE_CHANGE_NOTIFICATIONS : receives

    USERS {
        int id PK
        string username UK "學號 / 教職員編號"
        string password_hash "bcrypt 雜湊密碼"
        string name "姓名"
        string email UK "電子信箱"
        string role "student / teacher / admin"
        string status "pending / active / rejected"
        datetime created_at
    }

    CLASSROOMS {
        int id PK
        string room_code UK "教室代號 (如: 管112, 管213)"
        string name "空間名稱"
        string floor "樓層 (B1, 1F ~ 5F)"
        int capacity "容納人數"
        text equipment_desc "設備說明"
        text panorama_url "360 全景圖 URL"
        float map_x "平面圖 X 座標 (%)"
        float map_y "平面圖 Y 座標 (%)"
        datetime created_at
    }

    BOOKINGS {
        int id PK
        string booking_code "借用單編號 (BK-YYYYMMDD-0001)"
        int user_id FK
        int classroom_id FK
        date booking_date
        time start_time
        time end_time
        text purpose
        text note
        string status "pending / approved / rejected / cancelled / checked_out / returned"
        text admin_comment
        string review_status
        datetime reviewed_at
        text review_note
        text reject_reason
        text cancel_reason
        datetime checked_out_at
        datetime returned_at
        datetime created_at
    }

    COURSES {
        int id PK
        string course_code "課程代碼"
        string course_name "課程名稱"
        int teacher_id FK
        int classroom_id FK "可為 NULL"
        date course_date
        time start_time
        time end_time
        string status "pending / confirmed"
        datetime created_at
    }

    SEMESTER_SETTINGS {
        int id PK
        string semester_name "預設 115-1 學期"
        date start_date "預設 2026-09-06"
        int total_weeks "預設 18"
        boolean is_active
        datetime updated_at
    }

    COURSE_CHANGE_NOTIFICATIONS {
        int id PK
        int teacher_id FK
        string course_code
        string course_name
        string action_type "updated / moved / deleted"
        text changes_json
        text summary
        boolean is_read
        datetime created_at
    }
```

---

## 4. API 模組總覽

完整端點規格請參閱 [docs_and_sql/API_SPECIFICATION.md](API_SPECIFICATION.md)：

- **共用選項**：`GET /api/options`
- **帳號與權限 (`/api/auth/*`)**：註冊、登入、改密碼、使用者查詢、審核（`approve` / `reject` / `status`）與刪除。
- **教室空間 (`/api/classrooms/*`)**：教室清單查詢與管理員 CRUD（`GET`, `POST`, `PUT`, `DELETE`）。
- **空間與物品借用 (`/api/bookings/*`)**：可用性查詢、週借用表、器材與課表整合查詢、借用申請、審核（`review`）、領還（`handover`）、取消（`cancel`）與刪除。
- **志願排課與通知 (`/api/courses/*`)**：學期設定管理、課程 CRUD、批次審核／移動／刪除、單筆拖曳移動（`move`）、三類衝堂偵測（`conflicts`）與教師異動通知（`notifications`）。

---

## 5. 前端互動設計

1. **空間查詢與 360° 導覽（`frontend/space-query.html`）**
   - 整合 Pannellum 2.5.6（`equirectangular` 2:1 全景投影）與 1F–3F 向量平面圖（`assets/maps/floor-1f.svg` ~ `floor-3f.svg`），採用 `0.0 ~ 100.0%` 相對百分比座標（`map_x`, `map_y`），並支援一鍵跳轉至預約頁面預選教室。
2. **空間與物品預約借用（`frontend/booking.html`）**
   - 提供週曆檢視與時段衝突檢查，自動標示已核定課程（`courses.status = 'confirmed'`）與已核准／領用中之借用單（`bookings.status IN ('approved', 'checked_out')`）。
3. **志願排課週曆（`frontend/schedule.html`）**
   - 教師可登記課程志願；管理員可於週曆拖曳調整課程日期、時間與教室，即時檢視教師衝堂、教室衝堂與借用衝突，並透過 SheetJS 匯出 `.xlsx` 課表。

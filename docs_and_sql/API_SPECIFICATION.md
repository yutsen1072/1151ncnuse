# 國立暨南國際大學 管理學院空間與排課整合系統
## RESTful API 規格書 (API Specification)

- **Base URL**: `/api`
- **內容格式 (Content-Type)**: `application/json; charset=utf-8`
- **回應結構**: 直接回傳 JSON 陣列或物件（錯誤時回傳 HTTP 4xx/5xx 與 `{"detail": "..."}`）。
- **身份驗證機制 (Authentication)**:
  - 公開端點：免驗證（無須 Bearer Token）。
  - 受保護端點：於 Header 帶入 `Authorization: Bearer <ACCESS_TOKEN>`（由 `POST /api/auth/login` 簽發，採用 HMAC-SHA256 簽章，預設效期 8 小時）。

---

## 1. 共用選項端點 (Common Options)

### 1.1 取得教師與教室下拉清單
- **端點**: `GET /api/options`
- **權限**: 公開
- **回應範例 (200 OK)**:
```json
{
  "teachers": [
    { "id": 2, "name": "王老師", "username": "t001" }
  ],
  "classrooms": [
    {
      "id": 3,
      "room_code": "管112",
      "name": "一般教室",
      "floor": "1F",
      "capacity": 50
    }
  ]
}
```

---

## 2. 帳號驗證與管理模組 (`/api/auth/*`)

| 方法 | 路徑 | 說明 | 權限 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | 提交帳號註冊申請（預設狀態為 `pending`，被退回者可重新申請） | 公開 |
| `POST` | `/api/auth/login` | 帳號登入（須 `status == "active"`），回傳 `access_token` 與使用者資訊 | 公開 |
| `POST` | `/api/auth/change-password` | 驗證舊密碼並更新為新密碼，同時換發新 `access_token` | 已登入 |
| `GET` | `/api/auth/users` | 查詢使用者清單（可依 `status` 篩選） | Admin |
| `PATCH` | `/api/auth/users/{user_id}/approve` | 核准待審核帳號（狀態設為 `active`） | Admin |
| `PATCH` | `/api/auth/users/{user_id}/reject` | 退回帳號申請（狀態設為 `rejected`） | Admin |
| `PATCH` | `/api/auth/users/{user_id}/status` | 更新帳號審核狀態 | Admin |
| `DELETE` | `/api/auth/users/{user_id}` | 刪除使用者帳號 | Admin |

### 2.1 帳號登入範例 (`POST /api/auth/login`)
- **請求主體 (JSON)**:
```json
{
  "username": "admin",
  "password": "your_password"
}
```
- **回應範例 (200 OK)**:
```json
{
  "access_token": "<HMAC_SHA256_TOKEN>",
  "token_type": "bearer",
  "user": {
    "id": 1,
    "username": "admin",
    "name": "系統管理員",
    "email": "admin@ncnu.edu.tw",
    "role": "admin",
    "status": "active"
  }
}
```

---

## 3. 教室空間查詢與管理模組 (`/api/classrooms/*`)

### 3.1 取得所有教室空間清單
- **端點**: `GET /api/classrooms`
- **權限**: 公開
- **回應範例 (200 OK)**（直接回傳 JSON 陣列，依樓層與教室編號排序）:
```json
[
  {
    "id": 3,
    "room_code": "管112",
    "name": "一般教室",
    "floor": "1F",
    "capacity": 50,
    "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
    "panorama_url": "https://pannellum.org/images/bma-0.jpg",
    "map_x": 25.0,
    "map_y": 32.0
  },
  {
    "id": 12,
    "room_code": "管213",
    "name": "個案教室",
    "floor": "2F",
    "capacity": 50,
    "equipment_desc": "投影機、布幕、無線麥克風1支、擴大機",
    "panorama_url": "https://pannellum.org/images/bma-0.jpg",
    "map_x": 69.0,
    "map_y": 26.0
  }
]
```

### 3.2 新增教室 (`POST /api/classrooms`)
- **權限**: Admin (`Authorization: Bearer <token>`)
- **請求主體 (JSON)**:
```json
{
  "room_code": "管228",
  "name": "個案階梯教室",
  "floor": "2F",
  "capacity": 80,
  "equipment_desc": "投影機、布幕、資訊講桌、無線麥克風1支、冷氣、擴大機",
  "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
  "map_x": 34.0,
  "map_y": 72.0
}
```
- **回應 (201 Created)**: 直接回傳新建的教室 JSON 物件。

### 3.3 修改教室 (`PUT /api/classrooms/{classroom_id}`)
- **權限**: Admin (`Authorization: Bearer <token>`)
- **請求主體**: 同 `POST /api/classrooms`。
- **回應 (200 OK)**: 直接回傳更新後的教室 JSON 物件。

### 3.4 刪除教室 (`DELETE /api/classrooms/{classroom_id}`)
- **權限**: Admin (`Authorization: Bearer <token>`)
- **說明**: 若該教室尚有關聯的 `bookings` 紀錄則阻擋刪除（400）；有關聯 `courses` 時會將其 `classroom_id` 設為 `NULL`。
- **回應 (200 OK)**:
```json
{
  "message": "已刪除教室 管228",
  "id": 16
}
```

---

## 4. 空間與物品預約借用模組 (`/api/bookings/*`)

| 方法 | 路徑 | 說明 | 權限 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bookings/availability` | 查詢指定日期與時段之可用／不可用教室狀態 | 公開 |
| `GET` | `/api/bookings/classrooms` | 取得借用模組用教室清單 | 公開 |
| `GET` | `/api/bookings/equipment` | 取得可借用器材清單與庫存資訊 | 公開 |
| `GET` | `/api/bookings/courses` | 取得借用週表所需的已確認課程資料 | 公開 |
| `GET` | `/api/bookings/weekly` | 查詢指定教室與週次之借用與排課佔用週表 | 公開 |
| `GET` | `/api/bookings` | 查詢借用申請單清單（管理員可看全部，一般使用者看本人） | 已登入 |
| `POST` | `/api/bookings` | 提交空間／器材借用申請（含課表與既有借用衝突檢查） | 已登入 |
| `PATCH` | `/api/bookings/{booking_id}/review` | 管理員審核借用單（核准 / 退回與審核意見） | Admin |
| `PATCH` | `/api/bookings/{booking_id}/handover` | 管理員註記領用（`checked_out`）與歸還（`returned`） | Admin |
| `PATCH` | `/api/bookings/{booking_id}/cancel` | 申請人或管理員取消借用單 | 已登入 |
| `DELETE` | `/api/bookings/{booking_id}` | 刪除借用紀錄 | 已登入 / Admin |
| `PATCH` | `/api/bookings/{booking_id}/approve` | （相容端點）管理員核准空間借用 | Admin |

---

## 5. 志願排課與學期管理模組 (`/api/courses/*`)

| 方法 | 路徑 | 說明 | 權限 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/courses/semester-settings` | 取得所有學期設定與現行學期 | 公開 / 已登入 |
| `PUT` | `/api/courses/semester-settings` | 新增或更新學期設定 | Admin |
| `PATCH` | `/api/courses/semester-settings/{semester_id}/activate` | 切換現行啟用學期 | Admin |
| `DELETE` | `/api/courses/semester-settings/{semester_id}` | 刪除學期設定 | Admin |
| `GET` | `/api/courses` | 取得排課清單（支援依角色、日期或教師篩選） | 已登入 |
| `GET` | `/api/courses/conflicts` | 檢測教師衝堂、教室衝堂與借用衝突清單 | Admin |
| `GET` | `/api/courses/lookup` | 依條件查詢課程資訊 | 已登入 |
| `POST` | `/api/courses` | 教師登記授課志願或管理員新增排課 | Teacher / Admin |
| `PATCH` | `/api/courses/batch/approve` | 批次核定待確認課程為 `confirmed` | Admin |
| `PUT` | `/api/courses/{course_id}` | 更新課程資訊（含衝突檢查與異動通知） | Teacher / Admin |
| `PATCH` | `/api/courses/batch/move` | 批次移動多筆課程日期／時段／教室 | Admin |
| `PATCH` | `/api/courses/{course_id}/move` | 拖曳移動單筆課程日期／時段／教室 | Admin |
| `DELETE` | `/api/courses/batch` | 批次刪除課程 | Admin |
| `DELETE` | `/api/courses/{course_id}` | 刪除單筆課程 | Teacher / Admin |
| `GET` | `/api/courses/notifications` | 取得教師課程異動通知清單 | Teacher / Admin |
| `PATCH` | `/api/courses/notifications/read-all` | 將全部異動通知標記為已讀 | Teacher / Admin |
| `PATCH` | `/api/courses/notifications/{notif_id}/read` | 將單筆異動通知標記為已讀 | Teacher / Admin |
| `DELETE` | `/api/courses/notifications` | 清空目前使用者的異動通知 | Teacher / Admin |

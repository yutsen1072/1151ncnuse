-- ==============================================================================
-- 國立暨南國際大學 管理學院空間查詢與借用排課系統 (1151ncnuse)
-- 資料庫結構與初始資料腳本 (Database Schema & Seed Data)
-- 對應後端模型: backend/models.py
-- 對應教室種子資料: backend/classrooms_seed.py (共 41 間管理學院空間)
-- 適用資料庫: PostgreSQL / Supabase
-- ==============================================================================

-- 1. 使用者帳號表 (users)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,          -- 學號 / 教職員編號
    password_hash VARCHAR(255) NOT NULL,           -- 密碼雜湊值
    name VARCHAR(50) NOT NULL,                     -- 姓名
    email VARCHAR(100) NOT NULL UNIQUE,            -- 電子信箱
    role VARCHAR(20) NOT NULL DEFAULT 'student',   -- student / teacher / admin
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending / active / rejected
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_users_username ON users (username);

-- 2. 教室空間表 (classrooms)
CREATE TABLE IF NOT EXISTS classrooms (
    id SERIAL PRIMARY KEY,
    room_code VARCHAR(20) NOT NULL UNIQUE,         -- 教室代號 (如: 管B11, 管112, 管213)
    name VARCHAR(100) NOT NULL,                    -- 空間名稱 (如: 一般教室, 個案教室)
    floor VARCHAR(20) NOT NULL,                    -- 樓層 (B1, 1F ~ 5F)
    capacity INTEGER NOT NULL,                     -- 容納人數 (未標示者為 0)
    equipment_desc TEXT,                           -- 設備說明
    panorama_url TEXT,                             -- 360 度全景圖網址
    map_x DOUBLE PRECISION,                        -- 平面圖 X 座標百分比
    map_y DOUBLE PRECISION,                        -- 平面圖 Y 座標百分比
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_classrooms_room_code ON classrooms (room_code);

-- 3. 空間借用單表 (bookings)
CREATE TABLE IF NOT EXISTS bookings (
    id SERIAL PRIMARY KEY,
    booking_code VARCHAR(32),                      -- 借用單編號 (如: BK-YYYYMMDD-0001)
    user_id INTEGER NOT NULL REFERENCES users(id),
    classroom_id INTEGER NOT NULL REFERENCES classrooms(id),
    booking_date DATE NOT NULL,                    -- 借用日期
    start_time TIME NOT NULL,                      -- 開始時間
    end_time TIME NOT NULL,                        -- 結束時間
    purpose TEXT,                                  -- 借用事由
    note TEXT,                                     -- 備註
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending / approved / rejected / cancelled / checked_out / returned
    admin_comment TEXT,                            -- 管理員意見
    review_status VARCHAR(20),                     -- 審核狀態
    reviewed_at TIMESTAMP WITH TIME ZONE,          -- 審核時間
    review_note TEXT,                              -- 審核備註
    reject_reason TEXT,                            -- 退回原因
    cancel_reason TEXT,                            -- 取消原因
    checked_out_at TIMESTAMP WITH TIME ZONE,       -- 領用時間
    returned_at TIMESTAMP WITH TIME ZONE,          -- 歸還時間
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_bookings_booking_code ON bookings (booking_code);

-- 4. 排課主表 (courses)
CREATE TABLE IF NOT EXISTS courses (
    id SERIAL PRIMARY KEY,
    course_code VARCHAR(20) DEFAULT '',            -- 課程代碼
    course_name VARCHAR(100) NOT NULL,             -- 課程名稱
    teacher_id INTEGER NOT NULL REFERENCES users(id),
    classroom_id INTEGER REFERENCES classrooms(id),
    course_date DATE NOT NULL,                     -- 上課/排課日期
    start_time TIME NOT NULL,                      -- 開始時間
    end_time TIME NOT NULL,                        -- 結束時間
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending / confirmed
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_courses_course_code ON courses (course_code);

-- 5. 學期設定表 (semester_settings)
CREATE TABLE IF NOT EXISTS semester_settings (
    id SERIAL PRIMARY KEY,
    semester_name VARCHAR(50) NOT NULL DEFAULT '115-1 學期',
    start_date DATE NOT NULL DEFAULT '2026-09-06',
    total_weeks INTEGER NOT NULL DEFAULT 18,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 6. 課程異動通知表 (course_change_notifications)
CREATE TABLE IF NOT EXISTS course_change_notifications (
    id SERIAL PRIMARY KEY,
    teacher_id INTEGER NOT NULL REFERENCES users(id),
    course_code VARCHAR(20) DEFAULT '',
    course_name VARCHAR(100) NOT NULL,
    action_type VARCHAR(20) NOT NULL,              -- updated / moved / deleted
    changes_json TEXT NOT NULL DEFAULT '[]',
    summary TEXT NOT NULL DEFAULT '',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_course_change_notifications_teacher_id
    ON course_change_notifications (teacher_id);

-- ==============================================================================
-- 初始資料 (Seed Data)
-- ==============================================================================

-- 預設學期設定 (若尚未設定任何學期)
INSERT INTO semester_settings (semester_name, start_date, total_weeks, is_active)
SELECT '115-1 學期', '2026-09-06', 18, TRUE
WHERE NOT EXISTS (SELECT 1 FROM semester_settings);

-- 41 間管理學院官方教室空間 (與 backend/classrooms_seed.py 同步)
INSERT INTO classrooms (room_code, name, floor, capacity, equipment_desc, panorama_url, map_x, map_y) VALUES
    ('管B11', '一般教室', 'B1', 100, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/cerro-toco-0.jpg', 32, 32),
    ('管B15', '未來教室', 'B1', 40, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/alma.jpg', 68, 32),
    ('管112', '一般教室', '1F', 50, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/bma-0.jpg', 25, 32),
    ('管113', '一般教室', '1F', 50, '黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/cerro-toco-0.jpg', 50, 32),
    ('管115', '一般教室', '1F', 50, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/alma.jpg', 75, 32),
    ('管203', '一般教室', '2F', 40, '白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/bma-0.jpg', 15, 26),
    ('管204', '一般教室', '2F', 40, '白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/cerro-toco-0.jpg', 24, 26),
    ('管206', '一般教室', '2F', 40, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/alma.jpg', 33, 26),
    ('管207', '一般教室', '2F', 40, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/bma-0.jpg', 42, 26),
    ('管210', '一般教室', '2F', 40, '黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/cerro-toco-0.jpg', 51, 26),
    ('管212', '一般教室', '2F', 40, '投影機、投影螢幕、無線麥克風、數位講桌', 'https://pannellum.org/images/alma.jpg', 60, 26),
    ('管213', '個案教室', '2F', 50, '投影機、布幕、無線麥克風1支、擴大機', 'https://pannellum.org/images/bma-0.jpg', 69, 26),
    ('管215', '個案階梯教室', '2F', 100, '投影機、布幕2個、資訊講桌、無線麥克風2支', 'https://pannellum.org/images/cerro-toco-0.jpg', 78, 26),
    ('管217', '財金系研討室', '2F', 20, '投影機、移動式白板', 'https://pannellum.org/images/alma.jpg', 86, 26),
    ('管226', '個案階梯教室', '2F', 80, '投影機、布幕、資訊講桌、無線麥克風1支、冷氣', 'https://pannellum.org/images/bma-0.jpg', 20, 72),
    ('管228', '個案階梯教室', '2F', 80, '投影機、布幕、資訊講桌、無線麥克風1支、冷氣、擴大機', 'https://pannellum.org/images/cerro-toco-0.jpg', 34, 72),
    ('管241', '個案階梯教室', '2F', 100, '投影機、布幕、資訊講桌、無線麥克風1支、冷氣', 'https://pannellum.org/images/alma.jpg', 48, 72),
    ('管255', '會議室', '2F', 30, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/bma-0.jpg', 62, 72),
    ('管260', '會議廳', '2F', 120, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/cerro-toco-0.jpg', 76, 72),
    ('管268', '會議廳', '2F', 270, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/alma.jpg', 88, 55),
    ('管305', '一般教室', '3F', 30, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/bma-0.jpg', 18, 28),
    ('管312', '一般教室', '3F', 40, '白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/cerro-toco-0.jpg', 34, 28),
    ('管316', '經濟系會議室', '3F', 10, '白板、冷氣與電扇、無線網路', 'https://pannellum.org/images/alma.jpg', 50, 28),
    ('管320', '經濟系研討室', '3F', 15, '黑板、冷氣與電扇、無線網路、投影機、布幕', 'https://pannellum.org/images/bma-0.jpg', 66, 28),
    ('管328', '觀餐系研討室', '3F', 20, '黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/cerro-toco-0.jpg', 82, 28),
    ('管329', '一般教室', '3F', 60, '黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/alma.jpg', 18, 72),
    ('管331', '一般教室', '3F', 100, '黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/bma-0.jpg', 34, 72),
    ('管350', '國企系研討室', '3F', 20, '投影機、投影螢幕、無線網路、有線網路、玻璃白板、冷氣與電扇', 'https://pannellum.org/images/cerro-toco-0.jpg', 50, 72),
    ('管352', '默契咖啡', '3F', 42, '咖啡機、冰箱、沙發', 'https://pannellum.org/images/alma.jpg', 66, 72),
    ('管371', '會議廳', '3F', 250, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/bma-0.jpg', 82, 72),
    ('管405', '國企系碩士生研究室(1)', '4F', 12, '鐵櫃*2、冰箱*1、白板*1、螢幕*2、主機*2、印表機*1、椅子*24、桌子*2、桌板*22、活動櫃*22、電腦桌*2、電風扇*1、IP分享器*1、電話*1、OA*1', 'https://pannellum.org/images/cerro-toco-0.jpg', 18, 28),
    ('管406', '國企系碩士生研究室(2)', '4F', 12, '鐵櫃*1、冰箱*1、白板*2、螢幕*2、主機*2、印表機*2、椅子*26、桌子*16、桌板*8、活動櫃*8、電腦桌*2、電風扇*1、IP分享器*3、電話*1、OA*1、防潮箱*1、塑膠架*1', 'https://pannellum.org/images/alma.jpg', 34, 28),
    ('管427', '會議室', '4F', 40, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/bma-0.jpg', 50, 28),
    ('管428', '國企系學會辦公室', '4F', 14, NULL, 'https://pannellum.org/images/cerro-toco-0.jpg', 66, 28),
    ('管429', '國企系主任辦公室', '4F', 0, NULL, 'https://pannellum.org/images/alma.jpg', 82, 28),
    ('管431', '國企系辦公室', '4F', 0, NULL, 'https://pannellum.org/images/bma-0.jpg', 18, 72),
    ('管432', '國企系會議室', '4F', 20, '投影機、投影螢幕、無線網路、有線網路、玻璃白板、冷氣與電扇', 'https://pannellum.org/images/cerro-toco-0.jpg', 34, 72),
    ('管443', '一般教室', '4F', 50, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/alma.jpg', 50, 72),
    ('管451', '研討室', '4F', 20, '移動式白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌', 'https://pannellum.org/images/bma-0.jpg', 66, 72),
    ('管457', '一般教室', '4F', 60, '投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風', 'https://pannellum.org/images/cerro-toco-0.jpg', 82, 72),
    ('管5003~5119', '教師研究室', '5F', 0, NULL, 'https://pannellum.org/images/alma.jpg', 50, 32)
ON CONFLICT (room_code) DO UPDATE SET
    name = EXCLUDED.name,
    floor = EXCLUDED.floor,
    capacity = EXCLUDED.capacity,
    equipment_desc = EXCLUDED.equipment_desc,
    panorama_url = EXCLUDED.panorama_url,
    map_x = EXCLUDED.map_x,
    map_y = EXCLUDED.map_y;

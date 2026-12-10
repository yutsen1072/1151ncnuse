-- ==============================================================================
-- 國立暨南國際大學 管理學院空間查詢模組 (NCNU Management College Space Query)
-- 資料庫結構腳本 (Database Schema & Seed Data)
-- 資料依據: 國立暨南國際大學國際企業學系教室資源 (不含教育學院)
-- https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom
-- ==============================================================================

CREATE TABLE IF NOT EXISTS floors (
    floor_code VARCHAR(10) PRIMARY KEY,
    building VARCHAR(50) NOT NULL DEFAULT '管理學院大樓',
    floor_name VARCHAR(50) NOT NULL,
    svg_map_path VARCHAR(255) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS classrooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_code VARCHAR(20) NOT NULL UNIQUE,    -- 教室代號 (如: 管112, 管213, 管432)
    name VARCHAR(100) NOT NULL,               -- 空間名稱 (如: 一般教室, 個案教室, 國企系會議室)
    floor_code VARCHAR(10) NOT NULL,          -- 所屬樓層
    room_type VARCHAR(50) NOT NULL,           -- 空間性質
    capacity INT,                             -- 容納人數 (依官網標示，部分辦公室/教師研究室未標示則為 NULL)
    map_coord_x REAL NOT NULL DEFAULT 50.0,   -- 平面圖相對 X 座標比例 (0.00 ~ 100.00%)
    map_coord_y REAL NOT NULL DEFAULT 50.0,   -- 平面圖相對 Y 座標比例 (0.00 ~ 100.00%)
    panorama_url VARCHAR(500) NOT NULL,       -- 360 度全景等距長方投影照片
    default_yaw REAL DEFAULT 0.0,
    default_pitch REAL DEFAULT 0.0,
    default_hfov REAL DEFAULT 100.0,
    description TEXT,
    borrow_info TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (floor_code) REFERENCES floors(floor_code) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS facilities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(50) NOT NULL UNIQUE,
    category VARCHAR(30) NOT NULL,
    icon_class VARCHAR(50) DEFAULT 'fa-tv',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS classroom_facilities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    classroom_id INT NOT NULL,
    facility_id INT NOT NULL,
    quantity INT DEFAULT 1,
    FOREIGN KEY (classroom_id) REFERENCES classrooms(id) ON DELETE CASCADE,
    FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE,
    UNIQUE(classroom_id, facility_id)
);

CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username VARCHAR(50) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(50) NOT NULL,
    email VARCHAR(100),
    role VARCHAR(20) NOT NULL DEFAULT 'admin',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 樓層資料 (B1 ~ 5F)
INSERT INTO floors (floor_code, building, floor_name, svg_map_path, sort_order) VALUES
('B1', '管理學院大樓', '地下一樓 (一般教室/未來教室)', '/assets/maps/floor-b1.svg', 1),
('1F', '管理學院大樓', '一樓 (一般教學教室)', '/assets/maps/floor-1f.svg', 2),
('2F', '管理學院大樓', '二樓 (一般教室/個案教室/會議室/會議廳)', '/assets/maps/floor-2f.svg', 3),
('3F', '管理學院大樓', '三樓 (一般教室/研討室/會議廳/默契咖啡)', '/assets/maps/floor-3f.svg', 4),
('4F', '管理學院大樓', '四樓 (一般教室/會議室/研討室/國企系空間)', '/assets/maps/floor-4f.svg', 5),
('5F', '管理學院大樓', '五樓 (教師研究室)', '/assets/maps/floor-5f.svg', 6);

-- 預設管理員 (帳號: admin, 密碼: admin123)
INSERT INTO admins (username, password_hash, display_name, email, role) VALUES
('admin', '$2a$10$wTfk1j4sXk2MvV2oQ6x.2OUKzJkUlnFwI3K65m09g1rL6V4jM6p6e', '管院空間系統管理員', 'admin@ibs.ncnu.edu.tw', 'superadmin');

-- 依據國立暨南國際大學國企系官網 3 分頁精確匯入全部 41 筆管理學院空間
INSERT INTO classrooms (room_code, name, floor_code, room_type, capacity, map_coord_x, map_coord_y, panorama_url, description, borrow_info) VALUES
('管B11', '一般教室', 'B1', '一般教室', 100, 32.0, 32.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院B1樓。管理單位：管院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管B15', '未來教室', 'B1', '未來教室', 40, 68.0, 32.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院地下1樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管112', '一般教室', '1F', '一般教室', 50, 25.0, 32.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院1樓。管理單位：管院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管113', '一般教室', '1F', '一般教室', 50, 50.0, 32.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院1樓。管理單位：觀餐系辦公室。設備：黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管115', '一般教室', '1F', '一般教室', 50, 75.0, 32.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院1樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管203', '一般教室', '2F', '一般教室', 40, 15.0, 26.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院2樓。管理單位：資管系辦公室。設備：白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管204', '一般教室', '2F', '一般教室', 40, 24.0, 26.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院2樓。管理單位：資管系辦公室。設備：白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管206', '一般教室', '2F', '一般教室', 40, 33.0, 26.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院2樓。管理單位：國企系辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向國企系辦借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管207', '一般教室', '2F', '一般教室', 40, 42.0, 26.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院2樓。管理單位：國企系辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向國企系辦借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管210', '一般教室', '2F', '一般教室', 40, 51.0, 26.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院2樓。管理單位：經濟系辦公室。設備：黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向經濟系借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管212', '一般教室', '2F', '一般教室', 40, 60.0, 26.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院2樓。管理單位：財金系辦公室（內頁標示：財金系教室）。設備：投影機、投影螢幕、無線麥克風、數位講桌。', '需先向財金系辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管213', '個案教室', '2F', '個案教室', 50, 69.0, 26.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院2樓。管理單位：管理學院辦公室。設備：投影機、布幕、無線麥克風1支、擴大機。', '需先向管理學院辦公室借鑰匙'),
('管215', '個案階梯教室', '2F', '個案階梯教室', 100, 78.0, 26.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院2樓。管理單位：管理學院辦公室。設備：投影機、布幕2個、資訊講桌、無線麥克風2支。', '需先向管理學院辦公室借鑰匙'),
('管217', '財金系研討室', '2F', '研討室', 20, 86.0, 26.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院2樓。管理單位：財金系辦公室。設備：投影機、移動式白板。', '需先向財金系辦公室借鑰匙，多為討論使用的空間。'),
('管226', '個案階梯教室', '2F', '個案階梯教室', 80, 20.0, 72.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院2樓。管理單位：管理學院辦公室。設備：投影機、布幕、資訊講桌、無線麥克風1支、冷氣。', '需先向管理學院辦公室借鑰匙'),
('管228', '個案階梯教室', '2F', '個案階梯教室', 80, 34.0, 72.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院2樓。管理單位：管理學院辦公室。設備：投影機、布幕、資訊講桌、無線麥克風1支、冷氣、擴大機。', '需先向管理學院辦公室借鑰匙'),
('管241', '個案階梯教室', '2F', '個案階梯教室', 100, 48.0, 72.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院2樓。管理單位：管理學院辦公室。設備：投影機、布幕、資訊講桌、無線麥克風1支、冷氣。', '需先向管理學院辦公室借鑰匙'),
('管255', '會議室', '2F', '會議室', 30, 62.0, 72.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院2樓。管理單位：逕洽管院祕書。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '逕洽管院祕書'),
('管260', '會議廳', '2F', '會議廳', 120, 76.0, 72.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院2樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管268', '會議廳', '2F', '會議廳', 270, 88.0, 55.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院2樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管305', '一般教室', '3F', '一般教室', 30, 18.0, 28.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院3樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管312', '一般教室', '3F', '一般教室', 40, 34.0, 28.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院3樓。管理單位：管院辦公室。設備：白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向管院借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管316', '經濟系會議室', '3F', '會議室', 10, 50.0, 28.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院3樓。管理單位：經濟系辦公室。設備：白板、冷氣與電扇、無線網路。', '需先向經濟系借鑰匙，多為討論的空間。'),
('管320', '經濟系研討室', '3F', '研討室', 15, 66.0, 28.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院3樓。管理單位：經濟系辦公室。設備：黑板、冷氣與電扇、無線網路、投影機、布幕。', '需先向經濟系借鑰匙，多為討論的空間。'),
('管328', '觀餐系研討室', '3F', '研討室', 20, 82.0, 28.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院3樓。管理單位：觀餐系辦公室。設備：黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管329', '一般教室', '3F', '一般教室', 60, 18.0, 72.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院3樓。管理單位：經濟系辦公室。設備：黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向經濟系借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管331', '一般教室', '3F', '一般教室', 100, 34.0, 72.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院3樓。管理單位：觀餐系辦公室。設備：黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管350', '國企系研討室', '3F', '研討室', 20, 50.0, 72.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院3樓，用於企專討論。設備：投影機、投影螢幕、無線網路、有線網路、玻璃白板、冷氣與電扇。', '用於企專討論（因地板材質關係，入內需脫鞋）。'),
('管352', '默契咖啡', '3F', '交誼空間', 42, 66.0, 72.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院3樓。管理單位：逕洽管院祕書。設備：咖啡機、冰箱、沙發。', '逕洽管院祕書'),
('管371', '會議廳', '3F', '會議廳', 250, 82.0, 72.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院3樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管405', '國企系碩士生研究室(1)', '4F', '研究室', 12, 18.0, 28.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院4樓，國企系碩士生專用。管理單位：國企系辦公室。', '國企系碩士生專用空間。'),
('管406', '國企系碩士生研究室(2)', '4F', '研究室', 12, 34.0, 28.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院4樓，國企系碩士生專用。管理單位：國企系辦公室。', '國企系碩士生專用空間。'),
('管427', '會議室', '4F', '會議室', 40, 50.0, 28.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院4樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管428', '國企系學會辦公室', '4F', '辦公室', 14, 66.0, 28.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院4樓，國企系系學會專用。管理單位：國企系辦公室。', '國企系系學會專用。'),
('管429', '國企系主任辦公室', '4F', '辦公室', NULL, 82.0, 28.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院4樓，國企系辦裏面。管理單位：國企系辦公室。', '系主任辦公室。'),
('管431', '國企系辦公室', '4F', '辦公室', NULL, 18.0, 72.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院4樓，電梯出來右轉第2間。人員：系主任、系辦助理姐姐、張老師。', '國企系辦公室。'),
('管432', '國企系會議室', '4F', '會議室', 20, 34.0, 72.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院4樓，電梯出來右轉第1間。管理單位：國企系辦公室。設備：投影機、投影螢幕、無線網路、有線網路、玻璃白板、冷氣與電扇。', '若需要使用，請先至國企系預約空教室網頁登記。'),
('管443', '一般教室', '4F', '一般教室', 50, 50.0, 72.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院4樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管451', '研討室', '4F', '研討室', 20, 66.0, 72.0, 'https://pannellum.org/images/bma-0.jpg', '所在位置：管理學院4樓。管理單位：資管系辦公室。設備：移動式白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌。', '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管457', '一般教室', '4F', '一般教室', 60, 82.0, 72.0, 'https://pannellum.org/images/cerro-toco-0.jpg', '所在位置：管理學院4樓。管理單位：管理學院辦公室。設備：投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風。', '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）'),
('管5003~5119', '教師研究室', '5F', '研究室', NULL, 50.0, 32.0, 'https://pannellum.org/images/alma.jpg', '所在位置：管理學院5樓。', '管理學院教師研究室。');

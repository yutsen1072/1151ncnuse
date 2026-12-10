/**
 * 教室空間業務邏輯控制器 (Classroom Controller)
 * 資料依據: 國立暨南國際大學國際企業學系教室資源 (不含教育學院)
 * - https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom
 * - https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom?start=18
 * - https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom?start=36
 */

let classroomsData = [
  { id: 1, room_code: '管B11', name: '一般教室', floor_code: 'B1', room_type: '一般教室', capacity: 100, map_coord_x: 32.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院B1樓。管理單位：管院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 2, room_code: '管B15', name: '未來教室', floor_code: 'B1', room_type: '未來教室', capacity: 40, map_coord_x: 68.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院地下1樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 3, room_code: '管112', name: '一般教室', floor_code: '1F', room_type: '一般教室', capacity: 50, map_coord_x: 25.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院1樓。管理單位：管院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 4, room_code: '管113', name: '一般教室', floor_code: '1F', room_type: '一般教室', capacity: 50, map_coord_x: 50.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院1樓。管理單位：觀餐系辦公室。', borrow_info: '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 5, room_code: '管115', name: '一般教室', floor_code: '1F', room_type: '一般教室', capacity: 50, map_coord_x: 75.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院1樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 6, room_code: '管203', name: '一般教室', floor_code: '2F', room_type: '一般教室', capacity: 40, map_coord_x: 15.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院2樓。管理單位：資管系辦公室。', borrow_info: '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['白板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 7, room_code: '管204', name: '一般教室', floor_code: '2F', room_type: '一般教室', capacity: 40, map_coord_x: 24.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院2樓。管理單位：資管系辦公室。', borrow_info: '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['白板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 8, room_code: '管206', name: '一般教室', floor_code: '2F', room_type: '一般教室', capacity: 40, map_coord_x: 33.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院2樓。管理單位：國企系辦公室。', borrow_info: '需先向國企系辦借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 9, room_code: '管207', name: '一般教室', floor_code: '2F', room_type: '一般教室', capacity: 40, map_coord_x: 42.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院2樓。管理單位：國企系辦公室。', borrow_info: '需先向國企系辦借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 10, room_code: '管210', name: '一般教室', floor_code: '2F', room_type: '一般教室', capacity: 40, map_coord_x: 51.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院2樓。管理單位：經濟系辦公室。', borrow_info: '需先向經濟系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 11, room_code: '管212', name: '一般教室', floor_code: '2F', room_type: '一般教室', capacity: 40, map_coord_x: 60.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院2樓。管理單位：財金系辦公室（內頁標示：財金系教室）。', borrow_info: '需先向財金系辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線麥克風', '數位講桌'] },
  { id: 12, room_code: '管213', name: '個案教室', floor_code: '2F', room_type: '個案教室', capacity: 50, map_coord_x: 69.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。', borrow_info: '需先向管理學院辦公室借鑰匙', facilities: ['投影機', '布幕', '無線麥克風1支', '擴大機'] },
  { id: 13, room_code: '管215', name: '個案階梯教室', floor_code: '2F', room_type: '個案階梯教室', capacity: 100, map_coord_x: 78.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。', borrow_info: '需先向管理學院辦公室借鑰匙', facilities: ['投影機', '布幕2個', '資訊講桌', '無線麥克風2支'] },
  { id: 14, room_code: '管217', name: '財金系研討室', floor_code: '2F', room_type: '研討室', capacity: 20, map_coord_x: 86.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院2樓。管理單位：財金系辦公室。', borrow_info: '需先向財金系辦公室借鑰匙，多為討論使用的空間。', facilities: ['投影機', '移動式白板'] },
  { id: 15, room_code: '管226', name: '個案階梯教室', floor_code: '2F', room_type: '個案階梯教室', capacity: 80, map_coord_x: 20.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。', borrow_info: '需先向管理學院辦公室借鑰匙', facilities: ['投影機', '布幕', '資訊講桌', '無線麥克風1支', '冷氣'] },
  { id: 16, room_code: '管228', name: '個案階梯教室', floor_code: '2F', room_type: '個案階梯教室', capacity: 80, map_coord_x: 34.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。', borrow_info: '需先向管理學院辦公室借鑰匙', facilities: ['投影機', '布幕', '資訊講桌', '無線麥克風1支', '冷氣', '擴大機'] },
  { id: 17, room_code: '管241', name: '個案階梯教室', floor_code: '2F', room_type: '個案階梯教室', capacity: 100, map_coord_x: 48.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。', borrow_info: '需先向管理學院辦公室借鑰匙', facilities: ['投影機', '布幕', '資訊講桌', '無線麥克風1支', '冷氣'] },
  { id: 18, room_code: '管255', name: '會議室', floor_code: '2F', room_type: '會議室', capacity: 30, map_coord_x: 62.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院2樓。管理單位：逕洽管院祕書。', borrow_info: '逕洽管院祕書', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 19, room_code: '管260', name: '會議廳', floor_code: '2F', room_type: '會議廳', capacity: 120, map_coord_x: 76.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 20, room_code: '管268', name: '會議廳', floor_code: '2F', room_type: '會議廳', capacity: 270, map_coord_x: 88.0, map_coord_y: 55.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 21, room_code: '管305', name: '一般教室', floor_code: '3F', room_type: '一般教室', capacity: 30, map_coord_x: 18.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院3樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 22, room_code: '管312', name: '一般教室', floor_code: '3F', room_type: '一般教室', capacity: 40, map_coord_x: 34.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院3樓。管理單位：管院辦公室。', borrow_info: '需先向管院借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['白板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 23, room_code: '管316', name: '經濟系會議室', floor_code: '3F', room_type: '會議室', capacity: 10, map_coord_x: 50.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院3樓。管理單位：經濟系辦公室。', borrow_info: '需先向經濟系借鑰匙，多為討論的空間。', facilities: ['白板', '冷氣與電扇', '無線網路'] },
  { id: 24, room_code: '管320', name: '經濟系研討室', floor_code: '3F', room_type: '研討室', capacity: 15, map_coord_x: 66.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院3樓。管理單位：經濟系辦公室。', borrow_info: '需先向經濟系借鑰匙，多為討論的空間。', facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕'] },
  { id: 25, room_code: '管328', name: '觀餐系研討室', floor_code: '3F', room_type: '研討室', capacity: 20, map_coord_x: 82.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院3樓。管理單位：觀餐系辦公室。', borrow_info: '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 26, room_code: '管329', name: '一般教室', floor_code: '3F', room_type: '一般教室', capacity: 60, map_coord_x: 18.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院3樓。管理單位：經濟系辦公室。', borrow_info: '需先向經濟系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 27, room_code: '管331', name: '一般教室', floor_code: '3F', room_type: '一般教室', capacity: 100, map_coord_x: 34.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院3樓。管理單位：觀餐系辦公室。', borrow_info: '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 28, room_code: '管350', name: '國企系研討室', floor_code: '3F', room_type: '研討室', capacity: 20, map_coord_x: 50.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院3樓，用於企專討論。備註：因地板材質關係，入內需脫鞋。', borrow_info: '用於企專討論（入內需脫鞋）。', facilities: ['投影機', '投影螢幕', '無線網路', '有線網路', '玻璃白板', '冷氣與電扇'] },
  { id: 29, room_code: '管352', name: '默契咖啡', floor_code: '3F', room_type: '交誼空間', capacity: 42, map_coord_x: 66.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院3樓。管理單位：逕洽管院祕書。', borrow_info: '逕洽管院祕書', facilities: ['咖啡機', '冰箱', '沙發'] },
  { id: 30, room_code: '管371', name: '會議廳', floor_code: '3F', room_type: '會議廳', capacity: 250, map_coord_x: 82.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院3樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 31, room_code: '管405', name: '國企系碩士生研究室(1)', floor_code: '4F', room_type: '研究室', capacity: 12, map_coord_x: 18.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院4樓，國企系碩士生專用。管理單位：國企系辦公室。研究室內設有討論桌、電腦和投影機，供同學進行個案研討、論文撰寫，並有印表機與儲物櫃。', borrow_info: '國企系碩士生專用空間。', facilities: ['鐵櫃*2', '冰箱*1', '白板*1', '螢幕*2', '主機*2', '印表機*1', '椅子*24', '桌子*2', '桌板*22', '活動櫃*22', '電腦桌*2', '電風扇*1', 'IP分享器*1', '電話*1', 'OA*1'] },
  { id: 32, room_code: '管406', name: '國企系碩士生研究室(2)', floor_code: '4F', room_type: '研究室', capacity: 12, map_coord_x: 34.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院4樓，國企系碩士生專用。管理單位：國企系辦公室。研究室內設有討論桌、電腦和投影機，供同學進行個案研討、論文撰寫，並有印表機與儲物櫃。', borrow_info: '國企系碩士生專用空間。', facilities: ['鐵櫃*1', '冰箱*1', '白板*2', '螢幕*2', '主機*2', '印表機*2', '椅子*26', '桌子*16', '桌板*8', '活動櫃*8', '電腦桌*2', '電風扇*1', 'IP分享器*3', '電話*1', 'OA*1', '防潮箱*1', '塑膠架*1'] },
  { id: 33, room_code: '管427', name: '會議室', floor_code: '4F', room_type: '會議室', capacity: 40, map_coord_x: 50.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院4樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 34, room_code: '管428', name: '國企系學會辦公室', floor_code: '4F', room_type: '辦公室', capacity: 14, map_coord_x: 66.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院4樓，國企系系學會專用。管理單位：國企系辦公室。', borrow_info: '國企系系學會專用（網站未列設備明細）。', facilities: [] },
  { id: 35, room_code: '管429', name: '國企系主任辦公室', floor_code: '4F', room_type: '辦公室', capacity: null, map_coord_x: 82.0, map_coord_y: 28.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院4樓，國企系辦裏面。管理單位：國企系辦公室。', borrow_info: '系主任辦公室（網站未標示容納人數與設備明細）。', facilities: [] },
  { id: 36, room_code: '管431', name: '國企系辦公室', floor_code: '4F', room_type: '辦公室', capacity: null, map_coord_x: 18.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院4樓，電梯出來右轉第2間。人員：系主任、系辦助理姐姐、張老師。', borrow_info: '國企系系辦公室（網站未標示容納人數與設備明細）。', facilities: [] },
  { id: 37, room_code: '管432', name: '國企系會議室', floor_code: '4F', room_type: '會議室', capacity: 20, map_coord_x: 34.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院4樓，電梯出來右轉第1間。管理單位：國企系辦公室。', borrow_info: '若需要使用，請先至國企系預約空教室網頁登記。', facilities: ['投影機', '投影螢幕', '無線網路', '有線網路', '玻璃白板', '冷氣與電扇'] },
  { id: 38, room_code: '管443', name: '一般教室', floor_code: '4F', room_type: '一般教室', capacity: 50, map_coord_x: 50.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院4樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 39, room_code: '管451', name: '研討室', floor_code: '4F', room_type: '研討室', capacity: 20, map_coord_x: 66.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', description: '所在位置：管理學院4樓。管理單位：資管系辦公室。', borrow_info: '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['移動式白板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 40, room_code: '管457', name: '一般教室', floor_code: '4F', room_type: '一般教室', capacity: 60, map_coord_x: 82.0, map_coord_y: 72.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', description: '所在位置：管理學院4樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 41, room_code: '管5003~5119', name: '教師研究室', floor_code: '5F', room_type: '研究室', capacity: null, map_coord_x: 50.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/alma.jpg', description: '所在位置：管理學院5樓。', borrow_info: '管理學院教師研究室（網站僅標示樓層，未標示容納人數與設備明細）。', facilities: [] }
];

let nextId = 42;

export const getClassrooms = (req, res) => {
  const { floor, type, min_capacity, keyword } = req.query;

  let results = [...classroomsData];

  if (floor && floor !== 'ALL') {
    results = results.filter(c => c.floor_code.toUpperCase() === floor.toUpperCase());
  }
  if (type) {
    results = results.filter(c => c.room_type === type);
  }
  if (min_capacity) {
    results = results.filter(c => c.capacity !== null && c.capacity >= parseInt(min_capacity, 10));
  }
  if (keyword) {
    const q = keyword.toLowerCase();
    results = results.filter(c => 
      c.room_code.toLowerCase().includes(q) || 
      c.name.toLowerCase().includes(q) ||
      (c.description && c.description.toLowerCase().includes(q)) ||
      (c.facilities && c.facilities.join(' ').toLowerCase().includes(q))
    );
  }

  res.json({
    success: true,
    total: results.length,
    data: results
  });
};

export const getClassroomById = (req, res) => {
  const id = parseInt(req.params.id, 10);
  const classroom = classroomsData.find(c => c.id === id);

  if (!classroom) {
    return res.status(404).json({ success: false, message: '查無該教室資料' });
  }

  res.json({
    success: true,
    data: classroom
  });
};

export const createClassroom = (req, res) => {
  const { room_code, name, floor_code, room_type, capacity, map_coord_x, map_coord_y, panorama_url, description, borrow_info, facilities } = req.body;

  if (!room_code || !name || !floor_code) {
    return res.status(400).json({ success: false, message: '教室代號、名稱與樓層為必填欄位' });
  }

  const existing = classroomsData.find(c => c.room_code.trim().toLowerCase() === room_code.trim().toLowerCase());
  if (existing) {
    return res.status(409).json({ success: false, message: `教室代號 ${room_code} 已存在` });
  }

  const parsedCap = capacity !== null && capacity !== undefined && capacity !== '' ? parseInt(capacity, 10) : null;

  const newClassroom = {
    id: nextId++,
    room_code,
    name,
    floor_code,
    room_type: room_type || '一般教室',
    capacity: Number.isNaN(parsedCap) ? null : parsedCap,
    map_coord_x: parseFloat(map_coord_x) || 50.0,
    map_coord_y: parseFloat(map_coord_y) || 50.0,
    panorama_url: panorama_url || 'https://pannellum.org/images/cerro-toco-0.jpg',
    default_yaw: 0,
    default_pitch: 0,
    default_hfov: 100,
    description: description || '',
    borrow_info: borrow_info || '依管理學院相關規定辦理借用。',
    facilities: Array.isArray(facilities) ? facilities : ['投影機', '無線網路', '冷氣與電扇']
  };

  classroomsData.push(newClassroom);

  res.status(201).json({
    success: true,
    message: '教室新增成功',
    data: newClassroom
  });
};

export const updateClassroom = (req, res) => {
  const id = parseInt(req.params.id, 10);
  const index = classroomsData.findIndex(c => c.id === id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: '查無欲修改之教室' });
  }

  const current = classroomsData[index];
  const updated = {
    ...current,
    ...req.body,
    id: current.id
  };

  classroomsData[index] = updated;

  res.json({
    success: true,
    message: '教室資料更新成功',
    data: updated
  });
};

export const deleteClassroom = (req, res) => {
  const id = parseInt(req.params.id, 10);
  const index = classroomsData.findIndex(c => c.id === id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: '查無欲刪除之教室' });
  }

  const deleted = classroomsData.splice(index, 1)[0];

  res.json({
    success: true,
    message: `教室 ${deleted.room_code} 已刪除`
  });
};

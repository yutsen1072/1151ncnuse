/**
 * 國立暨南國際大學 管理學院空間查詢模組
 * 前端整合執行腳本 (自包含獨立運行版，相容 file:// 協議與 http:// 協議)
 * 教室資料完全依據官網 3 頁清單：
 * - https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom
 * - https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom?start=18
 * - https://www.ibs.ncnu.edu.tw/index.php/resources/space-classroom?start=36
 */

(function () {
  'use strict';

  document.addEventListener('click', (event) => {
    const clicked = event.target instanceof Element ? event.target : event.target?.parentElement;
    const button = clicked?.closest(
      '[data-action="book-classroom"], .btn-book-room, #btn-book-room, button'
    );
    if (!button) return;

    const hasBookingHook = button.matches(
      '[data-action="book-classroom"], .btn-book-room, #btn-book-room'
    );
    if (!hasBookingHook && !button.textContent.includes('預約此教室')) return;

    event.preventDefault();
    event.stopPropagation();

    const detailPane = button.closest('#classroom-detail-pane') ||
      document.getElementById('classroom-detail-pane');
    const headingParts = Array.from(detailPane?.querySelectorAll('h2 span') || [])
      .map((part) => part.textContent.trim());
    const selection = {
      roomCode: button.dataset.roomCode || headingParts[0] || '',
      roomName: button.dataset.roomName || headingParts[1] || '',
      roomId: button.dataset.roomId || '',
      timestamp: Date.now(),
    };
    if (!selection.roomCode && !selection.roomName) return;

    try {
      localStorage.setItem('pending_booking_room', JSON.stringify(selection));
    } catch (error) {
      console.warn('無法暫存預約教室，改用視窗訊息傳遞', error);
    }

    if (window.parent !== window) {
      window.parent.postMessage(
        { type: 'BOOK_THIS_ROOM', targetPage: 'booking', ...selection },
        '*'
      );
    }
  });

  // 1. 依據國立暨南國際大學國際企業學系官網之管理學院完整空間資料 (不含教育學院)
  const OFFICIAL_CLASSROOMS = [
    // ================= B1 =================
    {
      id: 1,
      room_code: '管B11',
      name: '一般教室',
      floor_code: 'B1',
      room_type: '一般教室',
      capacity: 100,
      map_coord_x: 32.0,
      map_coord_y: 32.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院B1樓。管理單位：管院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 2,
      room_code: '管B15',
      name: '未來教室',
      floor_code: 'B1',
      room_type: '未來教室',
      capacity: 40,
      map_coord_x: 68.0,
      map_coord_y: 32.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院地下1樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },

    // ================= 1F =================
    {
      id: 3,
      room_code: '管112',
      name: '一般教室',
      floor_code: '1F',
      room_type: '一般教室',
      capacity: 50,
      map_coord_x: 25.0,
      map_coord_y: 32.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院1樓。管理單位：管院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 4,
      room_code: '管113',
      name: '一般教室',
      floor_code: '1F',
      room_type: '一般教室',
      capacity: 50,
      map_coord_x: 50.0,
      map_coord_y: 32.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院1樓。管理單位：觀餐系辦公室。',
      borrow_info: '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 5,
      room_code: '管115',
      name: '一般教室',
      floor_code: '1F',
      room_type: '一般教室',
      capacity: 50,
      map_coord_x: 75.0,
      map_coord_y: 32.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院1樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },

    // ================= 2F =================
    {
      id: 6,
      room_code: '管203',
      name: '一般教室',
      floor_code: '2F',
      room_type: '一般教室',
      capacity: 40,
      map_coord_x: 15.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：資管系辦公室。',
      borrow_info: '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['白板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 7,
      room_code: '管204',
      name: '一般教室',
      floor_code: '2F',
      room_type: '一般教室',
      capacity: 40,
      map_coord_x: 24.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：資管系辦公室。',
      borrow_info: '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['白板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 8,
      room_code: '管206',
      name: '一般教室',
      floor_code: '2F',
      room_type: '一般教室',
      capacity: 40,
      map_coord_x: 33.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院2樓。管理單位：國企系辦公室。',
      borrow_info: '需先向國企系辦借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 9,
      room_code: '管207',
      name: '一般教室',
      floor_code: '2F',
      room_type: '一般教室',
      capacity: 40,
      map_coord_x: 42.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：國企系辦公室。',
      borrow_info: '需先向國企系辦借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 10,
      room_code: '管210',
      name: '一般教室',
      floor_code: '2F',
      room_type: '一般教室',
      capacity: 40,
      map_coord_x: 51.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：經濟系辦公室。',
      borrow_info: '需先向經濟系借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 11,
      room_code: '管212',
      name: '一般教室',
      floor_code: '2F',
      room_type: '一般教室',
      capacity: 40,
      map_coord_x: 60.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院2樓。管理單位：財金系辦公室（內頁標示：財金系教室）。',
      borrow_info: '需先向財金系辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線麥克風', '數位講桌']
    },
    {
      id: 12,
      room_code: '管213',
      name: '個案教室',
      floor_code: '2F',
      room_type: '個案教室',
      capacity: 50,
      map_coord_x: 69.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管理學院辦公室借鑰匙',
      facilities: ['投影機', '布幕', '無線麥克風1支', '擴大機']
    },
    {
      id: 13,
      room_code: '管215',
      name: '個案階梯教室',
      floor_code: '2F',
      room_type: '個案階梯教室',
      capacity: 100,
      map_coord_x: 78.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管理學院辦公室借鑰匙',
      facilities: ['投影機', '布幕2個', '資訊講桌', '無線麥克風2支']
    },
    {
      id: 14,
      room_code: '管217',
      name: '財金系研討室',
      floor_code: '2F',
      room_type: '研討室',
      capacity: 20,
      map_coord_x: 86.0,
      map_coord_y: 26.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院2樓。管理單位：財金系辦公室。',
      borrow_info: '需先向財金系辦公室借鑰匙，多為討論使用的空間。',
      facilities: ['投影機', '移動式白板']
    },
    {
      id: 15,
      room_code: '管226',
      name: '個案階梯教室',
      floor_code: '2F',
      room_type: '個案階梯教室',
      capacity: 80,
      map_coord_x: 20.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管理學院辦公室借鑰匙',
      facilities: ['投影機', '布幕', '資訊講桌', '無線麥克風1支', '冷氣']
    },
    {
      id: 16,
      room_code: '管228',
      name: '個案階梯教室',
      floor_code: '2F',
      room_type: '個案階梯教室',
      capacity: 80,
      map_coord_x: 34.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管理學院辦公室借鑰匙',
      facilities: ['投影機', '布幕', '資訊講桌', '無線麥克風1支', '冷氣', '擴大機']
    },
    {
      id: 17,
      room_code: '管241',
      name: '個案階梯教室',
      floor_code: '2F',
      room_type: '個案階梯教室',
      capacity: 100,
      map_coord_x: 48.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管理學院辦公室借鑰匙',
      facilities: ['投影機', '布幕', '資訊講桌', '無線麥克風1支', '冷氣']
    },
    {
      id: 18,
      room_code: '管255',
      name: '會議室',
      floor_code: '2F',
      room_type: '會議室',
      capacity: 30,
      map_coord_x: 62.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：逕洽管院祕書。',
      borrow_info: '逕洽管院祕書',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 19,
      room_code: '管260',
      name: '會議廳',
      floor_code: '2F',
      room_type: '會議廳',
      capacity: 120,
      map_coord_x: 76.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 20,
      room_code: '管268',
      name: '會議廳',
      floor_code: '2F',
      room_type: '會議廳',
      capacity: 270,
      map_coord_x: 88.0,
      map_coord_y: 55.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },

    // ================= 3F =================
    {
      id: 21,
      room_code: '管305',
      name: '一般教室',
      floor_code: '3F',
      room_type: '一般教室',
      capacity: 30,
      map_coord_x: 18.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院3樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 22,
      room_code: '管312',
      name: '一般教室',
      floor_code: '3F',
      room_type: '一般教室',
      capacity: 40,
      map_coord_x: 34.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院3樓。管理單位：管院辦公室。',
      borrow_info: '需先向管院借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['白板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 23,
      room_code: '管316',
      name: '經濟系會議室',
      floor_code: '3F',
      room_type: '會議室',
      capacity: 10,
      map_coord_x: 50.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院3樓。管理單位：經濟系辦公室。',
      borrow_info: '需先向經濟系借鑰匙，多為討論的空間。',
      facilities: ['白板', '冷氣與電扇', '無線網路']
    },
    {
      id: 24,
      room_code: '管320',
      name: '經濟系研討室',
      floor_code: '3F',
      room_type: '研討室',
      capacity: 15,
      map_coord_x: 66.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院3樓。管理單位：經濟系辦公室。',
      borrow_info: '需先向經濟系借鑰匙，多為討論的空間。',
      facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕']
    },
    {
      id: 25,
      room_code: '管328',
      name: '觀餐系研討室',
      floor_code: '3F',
      room_type: '研討室',
      capacity: 20,
      map_coord_x: 82.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院3樓。管理單位：觀餐系辦公室。',
      borrow_info: '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 26,
      room_code: '管329',
      name: '一般教室',
      floor_code: '3F',
      room_type: '一般教室',
      capacity: 60,
      map_coord_x: 18.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院3樓。管理單位：經濟系辦公室。',
      borrow_info: '需先向經濟系借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 27,
      room_code: '管331',
      name: '一般教室',
      floor_code: '3F',
      room_type: '一般教室',
      capacity: 100,
      map_coord_x: 34.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院3樓。管理單位：觀餐系辦公室。',
      borrow_info: '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 28,
      room_code: '管350',
      name: '國企系研討室',
      floor_code: '3F',
      room_type: '研討室',
      capacity: 20,
      map_coord_x: 50.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院3樓，用於企專討論。備註：因地板材質關係，入內需脫鞋。',
      borrow_info: '用於企專討論（入內需脫鞋）。',
      facilities: ['投影機', '投影螢幕', '無線網路', '有線網路', '玻璃白板', '冷氣與電扇']
    },
    {
      id: 29,
      room_code: '管352',
      name: '默契咖啡',
      floor_code: '3F',
      room_type: '交誼空間',
      capacity: 42,
      map_coord_x: 66.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院3樓。管理單位：逕洽管院祕書。',
      borrow_info: '逕洽管院祕書',
      facilities: ['咖啡機', '冰箱', '沙發']
    },
    {
      id: 30,
      room_code: '管371',
      name: '會議廳',
      floor_code: '3F',
      room_type: '會議廳',
      capacity: 250,
      map_coord_x: 82.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院3樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },

    // ================= 4F =================
    {
      id: 31,
      room_code: '管405',
      name: '國企系碩士生研究室(1)',
      floor_code: '4F',
      room_type: '研究室',
      capacity: 12,
      map_coord_x: 18.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院4樓，國企系碩士生專用。管理單位：國企系辦公室。研究室內設有討論桌、電腦和投影機，供同學進行個案研討、論文撰寫，並有印表機與儲物櫃。',
      borrow_info: '國企系碩士生專用空間。',
      facilities: ['鐵櫃*2', '冰箱*1', '白板*1', '螢幕*2', '主機*2', '印表機*1', '椅子*24', '桌子*2', '桌板*22', '活動櫃*22', '電腦桌*2', '電風扇*1', 'IP分享器*1', '電話*1', 'OA*1']
    },
    {
      id: 32,
      room_code: '管406',
      name: '國企系碩士生研究室(2)',
      floor_code: '4F',
      room_type: '研究室',
      capacity: 12,
      map_coord_x: 34.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院4樓，國企系碩士生專用。管理單位：國企系辦公室。研究室內設有討論桌、電腦和投影機，供同學進行個案研討、論文撰寫，並有印表機與儲物櫃。',
      borrow_info: '國企系碩士生專用空間。',
      facilities: ['鐵櫃*1', '冰箱*1', '白板*2', '螢幕*2', '主機*2', '印表機*2', '椅子*26', '桌子*16', '桌板*8', '活動櫃*8', '電腦桌*2', '電風扇*1', 'IP分享器*3', '電話*1', 'OA*1', '防潮箱*1', '塑膠架*1']
    },
    {
      id: 33,
      room_code: '管427',
      name: '會議室',
      floor_code: '4F',
      room_type: '會議室',
      capacity: 40,
      map_coord_x: 50.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院4樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 34,
      room_code: '管428',
      name: '國企系學會辦公室',
      floor_code: '4F',
      room_type: '辦公室',
      capacity: 14,
      map_coord_x: 66.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院4樓，國企系系學會專用。管理單位：國企系辦公室。',
      borrow_info: '國企系系學會專用（網站未列設備明細）。',
      facilities: []
    },
    {
      id: 35,
      room_code: '管429',
      name: '國企系主任辦公室',
      floor_code: '4F',
      room_type: '辦公室',
      capacity: null,
      map_coord_x: 82.0,
      map_coord_y: 28.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院4樓，國企系辦裏面。管理單位：國企系辦公室。',
      borrow_info: '系主任辦公室（網站未標示容納人數與設備明細）。',
      facilities: []
    },
    {
      id: 36,
      room_code: '管431',
      name: '國企系辦公室',
      floor_code: '4F',
      room_type: '辦公室',
      capacity: null,
      map_coord_x: 18.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院4樓，電梯出來右轉第2間。人員：系主任、系辦助理姐姐、張老師。',
      borrow_info: '國企系系辦公室（網站未標示容納人數與設備明細）。',
      facilities: []
    },
    {
      id: 37,
      room_code: '管432',
      name: '國企系會議室',
      floor_code: '4F',
      room_type: '會議室',
      capacity: 20,
      map_coord_x: 34.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院4樓，電梯出來右轉第1間。管理單位：國企系辦公室。',
      borrow_info: '若需要使用，請先至國企系預約空教室網頁登記。',
      facilities: ['投影機', '投影螢幕', '無線網路', '有線網路', '玻璃白板', '冷氣與電扇']
    },
    {
      id: 38,
      room_code: '管443',
      name: '一般教室',
      floor_code: '4F',
      room_type: '一般教室',
      capacity: 50,
      map_coord_x: 50.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院4樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },
    {
      id: 39,
      room_code: '管451',
      name: '研討室',
      floor_code: '4F',
      room_type: '研討室',
      capacity: 20,
      map_coord_x: 66.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/bma-0.jpg',
      description: '所在位置：管理學院4樓。管理單位：資管系辦公室。',
      borrow_info: '需先向資管系借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['移動式白板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌']
    },
    {
      id: 40,
      room_code: '管457',
      name: '一般教室',
      floor_code: '4F',
      room_type: '一般教室',
      capacity: 60,
      map_coord_x: 82.0,
      map_coord_y: 72.0,
      panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg',
      description: '所在位置：管理學院4樓。管理單位：管理學院辦公室。',
      borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）',
      facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風']
    },

    // ================= 5F =================
    {
      id: 41,
      room_code: '管5003~5119',
      name: '教師研究室',
      floor_code: '5F',
      room_type: '研究室',
      capacity: null,
      map_coord_x: 50.0,
      map_coord_y: 32.0,
      panorama_url: 'https://pannellum.org/images/alma.jpg',
      description: '所在位置：管理學院5樓。',
      borrow_info: '管理學院教師研究室（網站僅標示樓層，未標示容納人數與設備明細）。',
      facilities: []
    }
  ];

  const FLOORS = [
    { code: 'ALL', name: '全部空間' },
    { code: 'B1', name: 'B1' },
    { code: '1F', name: '1F' },
    { code: '2F', name: '2F' },
    { code: '3F', name: '3F' },
    { code: '4F', name: '4F' },
    { code: '5F', name: '5F' }
  ];

  const SPACE_API_ROOT = window.location.protocol === 'file:' ? 'http://127.0.0.1:8000/api' : '/api';
  const CLASSROOM_API = `${SPACE_API_ROOT}/classrooms`;

  function getAuthToken() {
    try {
      return localStorage.getItem('authToken') || localStorage.getItem('token') || '';
    } catch (e) {
      return '';
    }
  }

  function mergeServerClassroom(row, fallbackList) {
    const seed = (fallbackList || OFFICIAL_CLASSROOMS).find(
      item => item.room_code === row.room_code || item.id === row.id
    ) || {};
    const facilities = row.equipment_desc
      ? String(row.equipment_desc).split(',').map(s => s.trim()).filter(Boolean)
      : (Array.isArray(seed.facilities) ? seed.facilities : []);
    return {
      ...seed,
      id: row.id,
      room_code: row.room_code,
      name: row.name,
      floor_code: row.floor || seed.floor_code || '1F',
      room_type: seed.room_type || '一般教室',
      capacity: row.capacity ?? seed.capacity ?? 0,
      facilities,
      panorama_url: row.panorama_url || seed.panorama_url || 'https://pannellum.org/images/cerro-toco-0.jpg',
      map_coord_x: row.map_x ?? seed.map_coord_x ?? 50.0,
      map_coord_y: row.map_y ?? seed.map_coord_y ?? 35.0,
      description: seed.description || `管理學院 ${row.floor || ''} ${row.name || row.room_code}。`,
      borrow_info: seed.borrow_info || '依管理學院相關借用辦法辦理。',
    };
  }

  function toServerPayload(payload) {
    return {
      room_code: payload.room_code,
      name: payload.name,
      floor: payload.floor_code || '1F',
      capacity: Number.isFinite(Number(payload.capacity)) ? Number(payload.capacity) : 0,
      equipment_desc: Array.isArray(payload.facilities) ? payload.facilities.join(', ') : (payload.equipment_desc || null),
      panorama_url: payload.panorama_url || null,
      map_x: Number.isFinite(Number(payload.map_coord_x)) ? Number(payload.map_coord_x) : null,
      map_y: Number.isFinite(Number(payload.map_coord_y)) ? Number(payload.map_coord_y) : null,
    };
  }

  // 2. 資料庫與後端 API 同步控制器
  const DB = {
    key: 'ncnu_official_space_v3',
    _cache: null,
    getAll: function () {
      if (Array.isArray(this._cache) && this._cache.length > 0) {
        return this._cache;
      }
      try {
        const stored = localStorage.getItem(this.key);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            this._cache = parsed;
            return parsed;
          }
        }
      } catch (e) {
        console.warn('LocalStorage read error, use memory', e);
      }
      this.save(OFFICIAL_CLASSROOMS);
      return [...OFFICIAL_CLASSROOMS];
    },
    save: function (data) {
      this._cache = data;
      try {
        localStorage.setItem(this.key, JSON.stringify(data));
      } catch (e) {}
    },
    syncFromServer: async function () {
      try {
        const res = await fetch(CLASSROOM_API);
        if (!res.ok) return this.getAll();
        const rows = await res.json();
        if (!Array.isArray(rows) || rows.length === 0) return this.getAll();
        const prev = this.getAll();
        const merged = rows.map(row => mergeServerClassroom(row, prev));
        this.save(merged);
        return merged;
      } catch (e) {
        return this.getAll();
      }
    },
    addRemote: async function (payload) {
      const token = getAuthToken();
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(CLASSROOM_API, {
        method: 'POST',
        headers,
        body: JSON.stringify(toServerPayload(payload)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || '新增教室失敗');
      const merged = { ...payload, ...mergeServerClassroom(data, this.getAll()) };
      const list = [...this.getAll(), merged];
      this.save(list);
      return merged;
    },
    updateRemote: async function (id, payload) {
      const token = getAuthToken();
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${CLASSROOM_API}/${id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(toServerPayload(payload)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || '更新教室失敗');
      const list = this.getAll();
      const idx = list.findIndex(c => c.id === id);
      const merged = { ...(idx >= 0 ? list[idx] : {}), ...payload, ...mergeServerClassroom(data, list) };
      if (idx >= 0) list[idx] = merged;
      else list.push(merged);
      this.save(list);
      return merged;
    },
    deleteRemote: async function (id) {
      const token = getAuthToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${CLASSROOM_API}/${id}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || '刪除教室失敗');
      const list = this.getAll().filter(c => c.id !== id);
      this.save(list);
      return true;
    },
    add: function (item) {
      const list = this.getAll();
      const newId = list.length > 0 ? Math.max(...list.map(c => c.id)) + 1 : 1;
      const newItem = { ...item, id: newId };
      list.push(newItem);
      this.save(list);
      return newItem;
    },
    update: function (id, data) {
      const list = this.getAll();
      const idx = list.findIndex(c => c.id === id);
      if (idx === -1) return null;
      list[idx] = { ...list[idx], ...data, id: id };
      this.save(list);
      return list[idx];
    },
    delete: function (id) {
      let list = this.getAll();
      list = list.filter(c => c.id !== id);
      this.save(list);
      return true;
    },
    reset: function () {
      this.save(OFFICIAL_CLASSROOMS);
      return [...OFFICIAL_CLASSROOMS];
    }
  };

  // 3. 內嵌向量平面圖模板 (徹底避免 file:// 協議下 fetch() 的 CORS 阻擋)
  function getFloorSvgTemplate(floorCode) {
    return `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 560" width="100%" height="100%" class="select-none">
        <defs>
          <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF" />
            <stop offset="100%" stop-color="#F2F0EB" />
          </linearGradient>
        </defs>
        <!-- 外牆與建築本體 -->
        <rect x="20" y="20" width="960" height="520" rx="16" fill="url(#bgGrad)" stroke="#D8D4CD" stroke-width="2" />
        
        <!-- 中央通透中庭 -->
        <rect x="360" y="190" width="280" height="180" rx="10" fill="#7F988D" fill-opacity="0.12" stroke="#7F988D" stroke-width="1.5" stroke-dasharray="6,4" />
        <text x="500" y="285" fill="#637E72" font-size="16" font-weight="bold" text-anchor="middle">
          🌿 暨大管院大樓中央中庭
        </text>

        <!-- 走廊與通道 -->
        <rect x="120" y="150" width="760" height="30" fill="#EAE7E1" />
        <rect x="120" y="380" width="760" height="30" fill="#EAE7E1" />
        <rect x="120" y="150" width="30" height="260" fill="#EAE7E1" />
        <rect x="850" y="150" width="30" height="260" fill="#EAE7E1" />

        <!-- 樓層示意標記 -->
        <rect x="50" y="42" width="150" height="36" rx="8" fill="#FFFFFF" stroke="#D8D4CD" />
        <text x="125" y="65" fill="#3F3C3A" font-size="13" font-weight="bold" text-anchor="middle">
          📍 ${floorCode === 'ALL' ? '管院全樓層總覽' : '管院 ' + floorCode + ' 平面圖'}
        </text>

        <!-- 出入口與安全梯 -->
        <text x="135" y="445" fill="#88827D" font-size="12" font-weight="bold">🛗 西側梯/電梯</text>
        <text x="760" y="445" fill="#88827D" font-size="12" font-weight="bold">🛗 東側梯/電梯</text>
        <text x="500" y="475" fill="#6B8378" font-size="13" font-weight="bold" text-anchor="middle">🚪 管院空間通道主出入口</text>
      </svg>
    `;
  }

  // 4. 主應用類別
  class SpaceApp {
    constructor() {
      this.currentFloor = 'ALL';
      this.selectedClassroom = null;
      this.filterType = '';
      this.filterKeyword = '';
      this.filterCapacity = 0;
      this.isAdmin = this.getStoredUser()?.role === 'admin';
      this.editingId = null;
      this.isPickingCoord = false;
      this.pannellumViewer = null;

      this.init();
    }

    getStoredUser() {
      try {
        const user = JSON.parse(localStorage.getItem('currentUser'));
        return user && typeof user === 'object' ? user : null;
      } catch (error) {
        console.error('無法讀取登入使用者資料', error);
        return null;
      }
    }

    async init() {
      this.bindDOMEvents();
      window.addEventListener('storage', (event) => {
        if (event.key !== 'currentUser') return;
        this.isAdmin = this.getStoredUser()?.role === 'admin';
        this.updateAdminState();
        this.renderClassroomList();
      });
      this.renderFloorTabs();
      this.renderClassroomList();
      this.renderFloorMap();
      this.updateAdminState();

      // 剛進去時，立即預設選取第一個教室並加載全景與詳細資訊
      const initialList = this.getFilteredClassrooms();
      if (initialList.length > 0) {
        this.selectClassroom(initialList[0], false);
      }

      await DB.syncFromServer();
      this.renderClassroomList();
      this.renderFloorMap();
      const syncedList = this.getFilteredClassrooms();
      if (syncedList.length > 0) {
        const currentMatch = this.selectedClassroom
          ? syncedList.find(c => c.room_code === this.selectedClassroom.room_code || c.id === this.selectedClassroom.id)
          : null;
        this.selectClassroom(currentMatch || syncedList[0], false);
      }
    }

    bindDOMEvents() {
      // 搜尋與篩選
      const searchInput = document.getElementById('search-input');
      if (searchInput) {
        searchInput.addEventListener('input', (e) => {
          this.filterKeyword = e.target.value.trim().toLowerCase();
          this.renderClassroomList();
          this.renderFloorMap();
        });
      }

      const typeFilter = document.getElementById('filter-room-type');
      if (typeFilter) {
        typeFilter.addEventListener('change', (e) => {
          this.filterType = e.target.value;
          this.renderClassroomList();
          this.renderFloorMap();
        });
      }

      const slider = document.getElementById('filter-capacity-slider');
      const sliderVal = document.getElementById('filter-capacity-val');
      if (slider) {
        slider.addEventListener('input', (e) => {
          this.filterCapacity = parseInt(e.target.value, 10);
          if (sliderVal) {
            sliderVal.textContent = this.filterCapacity === 0 ? '不限' : `${this.filterCapacity} 人以上`;
          }
          this.renderClassroomList();
          this.renderFloorMap();
        });
      }

      // 360 控制按鈕
      const btnRotate = document.getElementById('btn-autorotate');
      if (btnRotate) {
        btnRotate.addEventListener('click', () => {
          if (!this.pannellumViewer) return;
          if (this.isRotating) {
            this.pannellumViewer.stopAutoRotate();
            this.isRotating = false;
            btnRotate.innerHTML = '<i class="fas fa-play mr-1"></i>自動旋轉';
          } else {
            this.pannellumViewer.startAutoRotate(-2);
            this.isRotating = true;
            btnRotate.innerHTML = '<i class="fas fa-pause mr-1"></i>暫停旋轉';
          }
        });
      }

      const btnReset = document.getElementById('btn-reset-view');
      if (btnReset) {
        btnReset.addEventListener('click', () => {
          if (this.pannellumViewer) {
            this.pannellumViewer.setYaw(0);
            this.pannellumViewer.setPitch(0);
            this.pannellumViewer.setHfov(100);
          }
        });
      }

      const btnFull = document.getElementById('btn-fullscreen');
      if (btnFull) {
        btnFull.addEventListener('click', () => {
          if (this.pannellumViewer) {
            this.pannellumViewer.toggleFullscreen();
          }
        });
      }

      // 新增教室按鈕
      const btnAddClassroom = document.getElementById('btn-add-classroom');
      if (btnAddClassroom) {
        btnAddClassroom.onclick = () => this.openEditModal(null);
      }

      // 編輯/新增 Modal 關閉
      const btnCloseEdit = document.getElementById('btn-close-edit');
      const editModal = document.getElementById('classroom-edit-modal');
      if (btnCloseEdit && editModal) {
        btnCloseEdit.onclick = () => {
          editModal.classList.add('hidden');
          this.setPickingMode(false);
        };
      }

      // 編輯 Form 提交
      const form = document.getElementById('classroom-form');
      if (form) {
        form.onsubmit = async (e) => {
          e.preventDefault();
          const rawCap = document.getElementById('form-capacity').value;
          const parsedCap = rawCap ? parseInt(rawCap, 10) : null;
          const payload = {
            room_code: document.getElementById('form-room-code').value.trim(),
            name: document.getElementById('form-name').value.trim(),
            floor_code: document.getElementById('form-floor').value,
            room_type: document.getElementById('form-type').value,
            capacity: Number.isNaN(parsedCap) ? null : parsedCap,
            map_coord_x: parseFloat(document.getElementById('form-coord-x').value) || 50.0,
            map_coord_y: parseFloat(document.getElementById('form-coord-y').value) || 35.0,
            panorama_url: document.getElementById('form-panorama').value.trim() || 'https://pannellum.org/images/cerro-toco-0.jpg',
            facilities: document.getElementById('form-facilities').value.split(',').map(s => s.trim()).filter(Boolean),
            description: document.getElementById('form-description').value,
            borrow_info: document.getElementById('form-borrow').value
          };

          try {
            if (this.editingId) {
              const confirmed = await window.showConfirmModal({
                title: '確認儲存教室修改',
                message: `確定要儲存對教室【${payload.room_code} ${payload.name}】的修改嗎？`,
                confirmText: '確認修改',
                cancelText: '取消',
              });
              if (!confirmed) return;
              const updated = await DB.updateRemote(this.editingId, payload);
              if (this.selectedClassroom && this.selectedClassroom.id === this.editingId && updated) {
                this.selectedClassroom = updated;
                this.renderDetailCard(updated);
              }
            } else {
              await DB.addRemote(payload);
            }

            if (editModal) editModal.classList.add('hidden');
            this.setPickingMode(false);
            this.renderClassroomList();
            this.renderFloorMap();
            alert('教室資料儲存成功！');
          } catch (err) {
            alert(err?.message || '儲存教室資料失敗，請確認管理員登入狀態');
          }
        };
      }

      // 拾取座標按鈕
      const btnPickCoord = document.getElementById('btn-pick-coord');
      if (btnPickCoord) {
        btnPickCoord.onclick = () => {
          this.setPickingMode(true);
          alert('【座標拾取模式已啟動】請直接在右側平面圖上點選教室位置，系統將自動捕獲 (X, Y) 百分比！');
        };
      }
    }

    setPickingMode(enabled) {
      this.isPickingCoord = enabled;
      const mapWrapper = document.getElementById('floor-map-container');
      if (mapWrapper) {
        if (enabled) {
          mapWrapper.classList.add('ring-4', 'ring-emerald-500', 'cursor-crosshair');
        } else {
          mapWrapper.classList.remove('ring-4', 'ring-emerald-500', 'cursor-crosshair');
        }
      }
    }

    updateAdminState() {
      const btn = document.getElementById('btn-admin-auth');
      const bar = document.getElementById('admin-actions-bar');

      if (this.isAdmin) {
        if (btn) {
          btn.innerHTML = '<i class="fas fa-user-shield text-emerald-400"></i> <span class="hidden sm:inline">管理員已登入 (登出)</span>';
          btn.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-900 transition flex items-center gap-1.5 shadow-sm cursor-pointer';
        }
        if (bar) bar.classList.remove('hidden');
      } else {
        if (btn) {
          btn.innerHTML = '<i class="fas fa-lock"></i> <span class="hidden sm:inline">管理員登入</span>';
          btn.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 transition flex items-center gap-1.5 shadow-sm cursor-pointer';
        }
        if (bar) bar.classList.add('hidden');
      }
    }

    renderFloorTabs() {
      const container = document.getElementById('floor-tabs');
      if (!container) return;

      container.innerHTML = FLOORS.map(f => `
        <button data-floor="${f.code}" type="button" class="floor-tab-btn px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
          f.code === this.currentFloor 
            ? 'bg-blue-600 text-white shadow-md' 
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        }">
          ${f.name}
        </button>
      `).join('');

      container.querySelectorAll('.floor-tab-btn').forEach(btn => {
        btn.onclick = () => {
          this.currentFloor = btn.dataset.floor;
          this.renderFloorTabs();
          this.renderClassroomList();
          this.renderFloorMap();
        };
      });
    }

    getFilteredClassrooms() {
      const all = DB.getAll();
      return all.filter(c => {
        if (this.currentFloor !== 'ALL' && c.floor_code !== this.currentFloor) return false;
        if (this.filterType && c.room_type !== this.filterType) return false;
        if (this.filterCapacity > 0 && (c.capacity === null || c.capacity < this.filterCapacity)) return false;
        if (this.filterKeyword) {
          const facText = (c.facilities || []).join(' ');
          const text = `${c.room_code} ${c.name} ${c.room_type} ${c.description || ''} ${facText}`.toLowerCase();
          if (!text.includes(this.filterKeyword)) return false;
        }
        return true;
      });
    }

    renderClassroomList() {
      const container = document.getElementById('classroom-list-container');
      const badge = document.getElementById('classroom-count-badge');
      if (!container) return;

      const list = this.getFilteredClassrooms();
      if (badge) badge.textContent = `${list.length} 間空間`;

      if (list.length === 0) {
        container.innerHTML = `
          <div class="p-8 text-center text-slate-400 bg-slate-900/40 rounded-xl border border-slate-800">
            <i class="fas fa-search text-3xl mb-3 text-slate-600"></i>
            <p class="text-sm font-medium">查無相符之空間</p>
            <p class="text-xs text-slate-500 mt-1">請嘗試調整容納人數滑桿或切換至其他樓層</p>
          </div>
        `;
        return;
      }

      container.innerHTML = list.map(c => {
        const isSelected = this.selectedClassroom && this.selectedClassroom.id === c.id;
        const capacityLabel = c.capacity !== null && c.capacity !== undefined ? `容納 ${c.capacity} 人` : '未標示人數';

        return `
          <div data-id="${c.id}" class="classroom-card p-3.5 rounded-xl cursor-pointer transition-all border ${
            isSelected 
              ? 'bg-blue-950/60 border-blue-500 ring-2 ring-blue-500/30' 
              : 'bg-slate-900/60 border-slate-800 hover:bg-slate-800/80 hover:border-slate-700'
          }">
            <div class="flex items-start justify-between">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-extrabold text-white text-base">${c.room_code}</span>
                  <span class="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    ${c.name}
                  </span>
                  <span class="text-xs text-slate-400">
                    <i class="fas fa-layer-group text-slate-500 text-[10px] mr-0.5"></i>${c.floor_code}
                  </span>
                </div>
                <div class="flex items-center gap-3 mt-1.5 text-xs text-slate-300 font-medium">
                  <span class="${c.capacity !== null ? 'text-sky-300 font-bold' : 'text-slate-500'}">
                    <i class="fas fa-users mr-1"></i>${capacityLabel}
                  </span>
                  <span class="text-slate-400">${c.room_type}</span>
                </div>
              </div>

              ${this.isAdmin ? `
                <div class="flex items-center gap-1 shrink-0">
                  <button class="btn-edit-room p-1.5 text-xs text-slate-400 hover:text-amber-300 transition cursor-pointer" title="修改教室">
                    <i class="fas fa-edit"></i>
                  </button>
                  <button class="btn-delete-room p-1.5 text-xs text-slate-400 hover:text-red-400 transition cursor-pointer" title="刪除教室">
                    <i class="fas fa-trash-alt"></i>
                  </button>
                </div>
              ` : ''}
            </div>

            <div class="mt-2.5 flex flex-wrap gap-1.5">
              ${(c.facilities || []).length > 0 ? (c.facilities || []).slice(0, 4).map(f => `
                <span class="text-[10px] px-2 py-0.5 bg-slate-800 text-slate-300 rounded border border-slate-700/60">
                  ${f}
                </span>
              `).join('') : '<span class="text-[10px] text-slate-500">官網未標示設備項目</span>'}
              ${(c.facilities || []).length > 4 ? `<span class="text-[10px] text-slate-400 self-center">+${c.facilities.length - 4}</span>` : ''}
            </div>
          </div>
        `;
      }).join('');

      // 綁定卡片點擊
      container.querySelectorAll('.classroom-card').forEach(card => {
        card.onclick = async (e) => {
          const id = parseInt(card.dataset.id, 10);
          const classroom = DB.getAll().find(item => item.id === id);
          if (!classroom) return;

          if (e.target.closest('.btn-edit-room')) {
            e.stopPropagation();
            this.openEditModal(classroom);
            return;
          }
          if (e.target.closest('.btn-delete-room')) {
            e.stopPropagation();
            const confirmed = await window.showConfirmModal({
              title: '確認刪除教室',
              message: `確定要刪除教室【${classroom.room_code} ${classroom.name || ''}】嗎？`,
              confirmText: '確認刪除',
              cancelText: '取消',
              variant: 'danger',
              warningText: '刪除後將無法復原此教室資料。',
            });
            if (confirmed) {
              try {
                await DB.deleteRemote(classroom.id);
                this.renderClassroomList();
                this.renderFloorMap();
              } catch (err) {
                alert(err?.message || '刪除教室失敗');
              }
            }
            return;
          }

          this.selectClassroom(classroom, true);
        };
      });
    }

    renderFloorMap() {
      const container = document.getElementById('floor-map-container');
      if (!container) return;

      const currentClassrooms = this.getFilteredClassrooms();
      const svgMarkup = getFloorSvgTemplate(this.currentFloor);

      container.innerHTML = `
        <div class="relative w-full min-h-[380px] flex items-center justify-center overflow-hidden">
          <div class="w-full h-full select-none">
            ${svgMarkup}
          </div>
          <div id="pins-layer" class="absolute inset-0 pointer-events-none"></div>
        </div>
      `;

      // 座標點擊監聽 (管理員拾取模式)
      container.onclick = (e) => {
        if (!this.isPickingCoord) return;

        const rect = container.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;

        const pctX = ((clickX / rect.width) * 100).toFixed(1);
        const pctY = ((clickY / rect.height) * 100).toFixed(1);

        document.getElementById('form-coord-x').value = pctX;
        document.getElementById('form-coord-y').value = pctY;
        this.setPickingMode(false);
        alert(`已成功設定平面圖標註座標: X=${pctX}%, Y=${pctY}%`);
      };

      // 繪製 Pins
      const pinsLayer = container.querySelector('#pins-layer');
      if (!pinsLayer) return;

      currentClassrooms.forEach(c => {
        const isSelected = this.selectedClassroom && this.selectedClassroom.id === c.id;
        const capInfo = c.capacity !== null && c.capacity !== undefined ? `容納 ${c.capacity} 人` : '未標示人數';

        const pin = document.createElement('div');
        pin.className = 'absolute pointer-events-auto transform -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-all duration-300 z-10 group';
        pin.style.left = `${c.map_coord_x}%`;
        pin.style.top = `${c.map_coord_y}%`;

        pin.innerHTML = `
          <div class="relative flex items-center justify-center">
            ${isSelected ? '<span class="animate-ping absolute inline-flex h-8 w-8 rounded-full bg-blue-400 opacity-75"></span>' : ''}
            
            <div class="w-8 h-8 rounded-full flex items-center justify-center shadow-lg border-2 font-bold text-xs transition-transform transform group-hover:scale-125 ${
              isSelected 
                ? 'bg-blue-600 text-white border-white scale-125 ring-4 ring-blue-300 z-20' 
                : 'bg-white text-slate-800 border-blue-500 hover:bg-blue-50'
            }">
              <i class="fas fa-map-marker-alt"></i>
            </div>

            <div class="absolute bottom-full mb-2 left-1/2 transform -translate-x-1/2 hidden group-hover:flex flex-col items-center pointer-events-none z-30">
              <div class="bg-slate-900 text-white text-xs rounded-lg py-1.5 px-3 whitespace-nowrap shadow-xl border border-slate-700">
                <span class="font-bold text-sky-400">${c.room_code}</span> · ${c.name} (${c.floor_code})
                <div class="text-[10px] text-slate-300 font-normal">${capInfo} | 點擊切換全景</div>
              </div>
              <div class="w-2 h-2 bg-slate-900 transform rotate-45 -mt-1"></div>
            </div>
          </div>
        `;

        pin.onclick = (e) => {
          e.stopPropagation();
          this.selectClassroom(c, false);
        };

        pinsLayer.appendChild(pin);
      });
    }

    selectClassroom(classroom, updateMap = true) {
      this.selectedClassroom = classroom;

      // 1. 高亮左側卡片
      this.renderClassroomList();

      // 2. 重新繪製平面圖 Pin 標記選取態
      if (updateMap) {
        this.renderFloorMap();
      }

      // 3. 載入 360 度全景相片
      this.loadPanorama(classroom.panorama_url);

      // 4. 渲染空間詳細資訊卡
      this.renderDetailCard(classroom);
    }

    loadPanorama(url) {
      const container = document.getElementById('panorama-viewer-container');
      if (!container) return;

      try {
        if (this.pannellumViewer) {
          this.pannellumViewer.destroy();
          this.pannellumViewer = null;
        }
      } catch (e) {}

      container.innerHTML = '';

      if (typeof window.pannellum !== 'undefined') {
        try {
          this.pannellumViewer = window.pannellum.viewer('panorama-viewer-container', {
            type: 'equirectangular',
            panorama: url || 'https://pannellum.org/images/alma.jpg',
            autoLoad: true,
            autoRotate: -2,
            compass: true,
            showZoomCtrl: true,
            showFullscreenCtrl: true,
            strings: {
              loadingLabel: '正在載入教室 360° 全景環境...',
              loadButtonLabel: '點擊載入全景'
            }
          });
          this.isRotating = true;
          const btn = document.getElementById('btn-autorotate');
          if (btn) btn.innerHTML = '<i class="fas fa-pause mr-1"></i>暫停旋轉';
        } catch (err) {
          console.error('Pannellum init error', err);
          container.innerHTML = `<div class="p-6 text-center text-red-400">全景圖片載入失敗: ${err.message}</div>`;
        }
      } else {
        container.innerHTML = `
          <div class="flex items-center justify-center h-full bg-slate-900 text-slate-400 text-sm">
            <span>正在載入 360° WebGL 環景組件...</span>
          </div>
        `;
      }
    }

    renderDetailCard(c) {
      const pane = document.getElementById('classroom-detail-pane');
      if (!pane) return;

      const capText = c.capacity !== null && c.capacity !== undefined ? c.capacity : '未標示';

      pane.innerHTML = `
        <div class="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-xl backdrop-blur">
          <div class="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h2 class="text-xl font-extrabold text-white flex items-center gap-2">
                <span class="text-sky-400">${c.room_code}</span> <span>${c.name}</span>
              </h2>
              <p class="text-xs text-slate-400 mt-1">
                國立暨南國際大學 · 管理學院 ${c.floor_code} · ${c.room_type}
              </p>
            </div>
            <div class="text-right bg-blue-950/60 border border-blue-500/30 px-3.5 py-1.5 rounded-xl">
              <div class="text-2xl font-black text-blue-400 leading-none">${capText}</div>
              <div class="text-[10px] text-blue-300 font-semibold uppercase tracking-wider mt-0.5">容納人數</div>
            </div>
          </div>

          <div class="py-3">
            <h4 class="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">空間位置與管理單位</h4>
            <p class="text-sm text-slate-200 leading-relaxed font-normal">
              ${c.description || '管理學院空間。'}
            </p>
          </div>

          <div class="py-3 border-t border-slate-800/80">
            <h4 class="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">設備與配備（依官網標示）</h4>
            <div class="flex flex-wrap gap-2">
              ${(c.facilities || []).length > 0 ? (c.facilities || []).map(f => `
                <span class="inline-flex items-center gap-1.5 text-xs bg-slate-800/80 text-sky-200 px-3 py-1.5 rounded-lg border border-slate-700">
                  <i class="fas fa-check-circle text-sky-400 text-[10px]"></i> ${f}
                </span>
              `).join('') : '<span class="text-xs text-slate-500">官網未提供設備明細</span>'}
            </div>
          </div>

          <div class="pt-3 border-t border-slate-800/80 flex items-start gap-2.5 text-xs text-amber-200/90 bg-amber-950/30 p-3 rounded-xl border border-amber-500/20">
            <i class="fas fa-info-circle text-amber-400 text-sm mt-0.5"></i>
            <div>
              <span class="font-bold text-amber-300">使用與借用方式：</span>
              ${c.borrow_info || '依管理學院相關借用辦法辦理。'}
            </div>
          </div>
          <div class="pt-4">
            <button type="button" data-action="book-classroom" data-room-code="${c.room_code}"
              data-room-name="${c.name}" data-room-id="${c.id}"
              class="w-full px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition">
              預約此教室
            </button>
          </div>
        </div>
      `;
    }

    openEditModal(classroom = null) {
      const modal = document.getElementById('classroom-edit-modal');
      const title = document.getElementById('modal-edit-title');
      if (!modal) return;

      if (classroom) {
        this.editingId = classroom.id;
        if (title) title.textContent = `修改教室資料 - ${classroom.room_code}`;
        document.getElementById('form-room-code').value = classroom.room_code;
        document.getElementById('form-name').value = classroom.name;
        document.getElementById('form-floor').value = classroom.floor_code;
        document.getElementById('form-type').value = classroom.room_type;
        document.getElementById('form-capacity').value = classroom.capacity !== null && classroom.capacity !== undefined ? classroom.capacity : '';
        document.getElementById('form-coord-x').value = classroom.map_coord_x;
        document.getElementById('form-coord-y').value = classroom.map_coord_y;
        document.getElementById('form-panorama').value = classroom.panorama_url;
        document.getElementById('form-facilities').value = (classroom.facilities || []).join(', ');
        document.getElementById('form-description').value = classroom.description || '';
        document.getElementById('form-borrow').value = classroom.borrow_info || '';
      } else {
        this.editingId = null;
        if (title) title.textContent = '新增管院教室空間';
        document.getElementById('classroom-form').reset();
        document.getElementById('form-floor').value = this.currentFloor === 'ALL' ? '1F' : this.currentFloor;
        document.getElementById('form-coord-x').value = 50.0;
        document.getElementById('form-coord-y').value = 35.0;
        document.getElementById('form-panorama').value = 'https://pannellum.org/images/alma.jpg';
      }

      modal.classList.remove('hidden');
    }
  }

  // 頁面載入後自動啟動
  window.addEventListener('DOMContentLoaded', () => {
    window.ncnuSpaceApp = new SpaceApp();
  });
})();

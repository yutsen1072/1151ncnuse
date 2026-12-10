/**
 * 國立暨南國際大學 管理學院空間查詢模組
 * 資料儲存與 API 服務轉接層 (ES Module 備用版本，實際前端執行由 app-bundle.js 提供)
 * 資料依據: 國立暨南國際大學國際企業學系教室資源 (不含教育學院)
 */

export const INITIAL_CLASSROOMS = [
  { id: 1, room_code: '管B11', name: '一般教室', floor_code: 'B1', room_type: '一般教室', capacity: 100, map_coord_x: 32.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', default_yaw: 0, default_pitch: 0, default_hfov: 100, description: '所在位置：管理學院B1樓。管理單位：管院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 2, room_code: '管B15', name: '未來教室', floor_code: 'B1', room_type: '未來教室', capacity: 40, map_coord_x: 68.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/alma.jpg', default_yaw: 0, default_pitch: 0, default_hfov: 100, description: '所在位置：管理學院地下1樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 3, room_code: '管112', name: '一般教室', floor_code: '1F', room_type: '一般教室', capacity: 50, map_coord_x: 25.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', default_yaw: 0, default_pitch: 0, default_hfov: 100, description: '所在位置：管理學院1樓。管理單位：管院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 4, room_code: '管113', name: '一般教室', floor_code: '1F', room_type: '一般教室', capacity: 50, map_coord_x: 50.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/cerro-toco-0.jpg', default_yaw: 0, default_pitch: 0, default_hfov: 100, description: '所在位置：管理學院1樓。管理單位：觀餐系辦公室。', borrow_info: '需先向觀餐系借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['黑板', '冷氣與電扇', '無線網路', '投影機', '布幕', '智慧講桌'] },
  { id: 5, room_code: '管115', name: '一般教室', floor_code: '1F', room_type: '一般教室', capacity: 50, map_coord_x: 75.0, map_coord_y: 32.0, panorama_url: 'https://pannellum.org/images/alma.jpg', default_yaw: 0, default_pitch: 0, default_hfov: 100, description: '所在位置：管理學院1樓。管理單位：管理學院辦公室。', borrow_info: '需先向管院辦公室借鑰匙，多為上課使用的教室。（上課使用優先）', facilities: ['投影機', '投影螢幕', '無線網路', '白板', '冷氣與電扇', '有線麥克風'] },
  { id: 8, room_code: '管213', name: '個案教室', floor_code: '2F', room_type: '個案教室', capacity: 50, map_coord_x: 69.0, map_coord_y: 26.0, panorama_url: 'https://pannellum.org/images/bma-0.jpg', default_yaw: 10, default_pitch: -5, default_hfov: 100, description: '所在位置：管理學院2樓。管理單位：管理學院辦公室。', borrow_info: '需先向管理學院辦公室借鑰匙', facilities: ['投影機', '布幕', '無線麥克風1支', '擴大機'] }
];

export const FLOORS_CONFIG = [
  { code: 'B1', name: 'B1 (地下一樓)', svg: '../assets/maps/floor-b1.svg' },
  { code: '1F', name: '1F (一樓)', svg: '../assets/maps/floor-1f.svg' },
  { code: '2F', name: '2F (二樓)', svg: '../assets/maps/floor-2f.svg' },
  { code: '3F', name: '3F (三樓)', svg: '../assets/maps/floor-3f.svg' },
  { code: '4F', name: '4F (四樓)', svg: '../assets/maps/floor-4f.svg' },
  { code: '5F', name: '5F (五樓)', svg: '../assets/maps/floor-5f.svg' }
];

const STORAGE_KEY = 'ncnu_official_space_v3';

export class DataStore {
  static getClassrooms() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) return JSON.parse(stored);
    } catch (e) {
      console.warn('LocalStorage unavailable, fallback to memory', e);
    }
    this.saveClassrooms(INITIAL_CLASSROOMS);
    return [...INITIAL_CLASSROOMS];
  }

  static saveClassrooms(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.error('Save failed', e);
    }
  }

  static addClassroom(item) {
    const list = this.getClassrooms();
    const newId = list.length > 0 ? Math.max(...list.map(c => c.id)) + 1 : 1;
    const newItem = { ...item, id: newId };
    list.push(newItem);
    this.saveClassrooms(list);
    return newItem;
  }

  static updateClassroom(id, updatedFields) {
    const list = this.getClassrooms();
    const index = list.findIndex(c => c.id === id);
    if (index === -1) return null;
    list[index] = { ...list[index], ...updatedFields, id };
    this.saveClassrooms(list);
    return list[index];
  }

  static deleteClassroom(id) {
    let list = this.getClassrooms();
    list = list.filter(c => c.id !== id);
    this.saveClassrooms(list);
    return true;
  }

  static resetToDefault() {
    this.saveClassrooms(INITIAL_CLASSROOMS);
    return [...INITIAL_CLASSROOMS];
  }
}

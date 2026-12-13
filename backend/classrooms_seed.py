"""Canonical Management Building classrooms aligned with frontend/js/app-bundle.js."""

import re
from typing import Any, Dict, List, Tuple

from sqlalchemy import inspect, text

from backend.database import engine

FLOOR_ORDER: Dict[str, int] = {
    "B1": 0,
    "1F": 1,
    "2F": 2,
    "3F": 3,
    "4F": 4,
    "5F": 5,
}

OFFICIAL_CLASSROOMS: List[Dict[str, Any]] = [
    {
        "room_code": "管B11",
        "name": "一般教室",
        "floor": "B1",
        "capacity": 100,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 32,
        "map_y": 32
    },
    {
        "room_code": "管B15",
        "name": "未來教室",
        "floor": "B1",
        "capacity": 40,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 68,
        "map_y": 32
    },
    {
        "room_code": "管112",
        "name": "一般教室",
        "floor": "1F",
        "capacity": 50,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 25,
        "map_y": 32
    },
    {
        "room_code": "管113",
        "name": "一般教室",
        "floor": "1F",
        "capacity": 50,
        "equipment_desc": "黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 50,
        "map_y": 32
    },
    {
        "room_code": "管115",
        "name": "一般教室",
        "floor": "1F",
        "capacity": 50,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 75,
        "map_y": 32
    },
    {
        "room_code": "管203",
        "name": "一般教室",
        "floor": "2F",
        "capacity": 40,
        "equipment_desc": "白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 15,
        "map_y": 26
    },
    {
        "room_code": "管204",
        "name": "一般教室",
        "floor": "2F",
        "capacity": 40,
        "equipment_desc": "白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 24,
        "map_y": 26
    },
    {
        "room_code": "管206",
        "name": "一般教室",
        "floor": "2F",
        "capacity": 40,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 33,
        "map_y": 26
    },
    {
        "room_code": "管207",
        "name": "一般教室",
        "floor": "2F",
        "capacity": 40,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 42,
        "map_y": 26
    },
    {
        "room_code": "管210",
        "name": "一般教室",
        "floor": "2F",
        "capacity": 40,
        "equipment_desc": "黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 51,
        "map_y": 26
    },
    {
        "room_code": "管212",
        "name": "一般教室",
        "floor": "2F",
        "capacity": 40,
        "equipment_desc": "投影機、投影螢幕、無線麥克風、數位講桌",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 60,
        "map_y": 26
    },
    {
        "room_code": "管213",
        "name": "個案教室",
        "floor": "2F",
        "capacity": 50,
        "equipment_desc": "投影機、布幕、無線麥克風1支、擴大機",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 69,
        "map_y": 26
    },
    {
        "room_code": "管215",
        "name": "個案階梯教室",
        "floor": "2F",
        "capacity": 100,
        "equipment_desc": "投影機、布幕2個、資訊講桌、無線麥克風2支",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 78,
        "map_y": 26
    },
    {
        "room_code": "管217",
        "name": "財金系研討室",
        "floor": "2F",
        "capacity": 20,
        "equipment_desc": "投影機、移動式白板",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 86,
        "map_y": 26
    },
    {
        "room_code": "管226",
        "name": "個案階梯教室",
        "floor": "2F",
        "capacity": 80,
        "equipment_desc": "投影機、布幕、資訊講桌、無線麥克風1支、冷氣",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 20,
        "map_y": 72
    },
    {
        "room_code": "管228",
        "name": "個案階梯教室",
        "floor": "2F",
        "capacity": 80,
        "equipment_desc": "投影機、布幕、資訊講桌、無線麥克風1支、冷氣、擴大機",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 34,
        "map_y": 72
    },
    {
        "room_code": "管241",
        "name": "個案階梯教室",
        "floor": "2F",
        "capacity": 100,
        "equipment_desc": "投影機、布幕、資訊講桌、無線麥克風1支、冷氣",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 48,
        "map_y": 72
    },
    {
        "room_code": "管255",
        "name": "會議室",
        "floor": "2F",
        "capacity": 30,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 62,
        "map_y": 72
    },
    {
        "room_code": "管260",
        "name": "會議廳",
        "floor": "2F",
        "capacity": 120,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 76,
        "map_y": 72
    },
    {
        "room_code": "管268",
        "name": "會議廳",
        "floor": "2F",
        "capacity": 270,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 88,
        "map_y": 55
    },
    {
        "room_code": "管305",
        "name": "一般教室",
        "floor": "3F",
        "capacity": 30,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 18,
        "map_y": 28
    },
    {
        "room_code": "管312",
        "name": "一般教室",
        "floor": "3F",
        "capacity": 40,
        "equipment_desc": "白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 34,
        "map_y": 28
    },
    {
        "room_code": "管316",
        "name": "經濟系會議室",
        "floor": "3F",
        "capacity": 10,
        "equipment_desc": "白板、冷氣與電扇、無線網路",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 50,
        "map_y": 28
    },
    {
        "room_code": "管320",
        "name": "經濟系研討室",
        "floor": "3F",
        "capacity": 15,
        "equipment_desc": "黑板、冷氣與電扇、無線網路、投影機、布幕",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 66,
        "map_y": 28
    },
    {
        "room_code": "管328",
        "name": "觀餐系研討室",
        "floor": "3F",
        "capacity": 20,
        "equipment_desc": "黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 82,
        "map_y": 28
    },
    {
        "room_code": "管329",
        "name": "一般教室",
        "floor": "3F",
        "capacity": 60,
        "equipment_desc": "黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 18,
        "map_y": 72
    },
    {
        "room_code": "管331",
        "name": "一般教室",
        "floor": "3F",
        "capacity": 100,
        "equipment_desc": "黑板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 34,
        "map_y": 72
    },
    {
        "room_code": "管350",
        "name": "國企系研討室",
        "floor": "3F",
        "capacity": 20,
        "equipment_desc": "投影機、投影螢幕、無線網路、有線網路、玻璃白板、冷氣與電扇",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 50,
        "map_y": 72
    },
    {
        "room_code": "管352",
        "name": "默契咖啡",
        "floor": "3F",
        "capacity": 42,
        "equipment_desc": "咖啡機、冰箱、沙發",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 66,
        "map_y": 72
    },
    {
        "room_code": "管371",
        "name": "會議廳",
        "floor": "3F",
        "capacity": 250,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 82,
        "map_y": 72
    },
    {
        "room_code": "管405",
        "name": "國企系碩士生研究室(1)",
        "floor": "4F",
        "capacity": 12,
        "equipment_desc": "鐵櫃*2、冰箱*1、白板*1、螢幕*2、主機*2、印表機*1、椅子*24、桌子*2、桌板*22、活動櫃*22、電腦桌*2、電風扇*1、IP分享器*1、電話*1、OA*1",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 18,
        "map_y": 28
    },
    {
        "room_code": "管406",
        "name": "國企系碩士生研究室(2)",
        "floor": "4F",
        "capacity": 12,
        "equipment_desc": "鐵櫃*1、冰箱*1、白板*2、螢幕*2、主機*2、印表機*2、椅子*26、桌子*16、桌板*8、活動櫃*8、電腦桌*2、電風扇*1、IP分享器*3、電話*1、OA*1、防潮箱*1、塑膠架*1",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 34,
        "map_y": 28
    },
    {
        "room_code": "管427",
        "name": "會議室",
        "floor": "4F",
        "capacity": 40,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 50,
        "map_y": 28
    },
    {
        "room_code": "管428",
        "name": "國企系學會辦公室",
        "floor": "4F",
        "capacity": 14,
        "equipment_desc": None,
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 66,
        "map_y": 28
    },
    {
        "room_code": "管429",
        "name": "國企系主任辦公室",
        "floor": "4F",
        "capacity": 0,
        "equipment_desc": None,
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 82,
        "map_y": 28
    },
    {
        "room_code": "管431",
        "name": "國企系辦公室",
        "floor": "4F",
        "capacity": 0,
        "equipment_desc": None,
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 18,
        "map_y": 72
    },
    {
        "room_code": "管432",
        "name": "國企系會議室",
        "floor": "4F",
        "capacity": 20,
        "equipment_desc": "投影機、投影螢幕、無線網路、有線網路、玻璃白板、冷氣與電扇",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 34,
        "map_y": 72
    },
    {
        "room_code": "管443",
        "name": "一般教室",
        "floor": "4F",
        "capacity": 50,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 50,
        "map_y": 72
    },
    {
        "room_code": "管451",
        "name": "研討室",
        "floor": "4F",
        "capacity": 20,
        "equipment_desc": "移動式白板、冷氣與電扇、無線網路、投影機、布幕、智慧講桌",
        "panorama_url": "https://pannellum.org/images/bma-0.jpg",
        "map_x": 66,
        "map_y": 72
    },
    {
        "room_code": "管457",
        "name": "一般教室",
        "floor": "4F",
        "capacity": 60,
        "equipment_desc": "投影機、投影螢幕、無線網路、白板、冷氣與電扇、有線麥克風",
        "panorama_url": "https://pannellum.org/images/cerro-toco-0.jpg",
        "map_x": 82,
        "map_y": 72
    },
    {
        "room_code": "管5003~5119",
        "name": "教師研究室",
        "floor": "5F",
        "capacity": 0,
        "equipment_desc": None,
        "panorama_url": "https://pannellum.org/images/alma.jpg",
        "map_x": 50,
        "map_y": 32
    }
]

OFFICIAL_ROOM_CODES: Tuple[str, ...] = tuple(item["room_code"] for item in OFFICIAL_CLASSROOMS)
OFFICIAL_ROOM_SET = set(OFFICIAL_ROOM_CODES)


def classroom_sort_key(room_code: str, floor: str = "") -> Tuple[int, int, str]:
    floor_rank = FLOOR_ORDER.get(str(floor).strip(), 99)
    m = re.search(r"(\d+)", str(room_code or ""))
    num = int(m.group(1)) if m else 999999
    return (floor_rank, num, str(room_code or ""))


def sync_official_classrooms(database_engine=None) -> None:
    """Ensure all 41 official Management Building classrooms exist and stay aligned in DB."""
    target_engine = database_engine or engine
    inspector = inspect(target_engine)
    if not inspector.has_table("classrooms"):
        return

    with target_engine.begin() as connection:
        existing_rows = connection.execute(
            text("SELECT id, room_code FROM classrooms")
        ).mappings().all()
        existing_by_code = {row["room_code"]: row["id"] for row in existing_rows}

        for item in OFFICIAL_CLASSROOMS:
            if item["room_code"] in existing_by_code:
                connection.execute(
                    text(
                        """
                        UPDATE classrooms
                        SET name = :name,
                            floor = :floor,
                            capacity = :capacity,
                            equipment_desc = :equipment_desc,
                            panorama_url = :panorama_url,
                            map_x = :map_x,
                            map_y = :map_y
                        WHERE room_code = :room_code
                        """
                    ),
                    item,
                )
            else:
                connection.execute(
                    text(
                        """
                        INSERT INTO classrooms (
                            room_code, name, floor, capacity, equipment_desc, panorama_url, map_x, map_y
                        ) VALUES (
                            :room_code, :name, :floor, :capacity, :equipment_desc, :panorama_url, :map_x, :map_y
                        )
                        """
                    ),
                    item,
                )

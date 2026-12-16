from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from backend.classrooms_seed import classroom_sort_key
from backend.database import get_session
from backend.models import Booking, Classroom, Course, User
from backend.routers.auth import require_admin_account

router = APIRouter(prefix="/api/classrooms", tags=["Classrooms"])


class ClassroomPayload(BaseModel):
    room_code: str = Field(..., min_length=1, max_length=20)
    name: str = Field(..., min_length=1, max_length=100)
    floor: str = Field(..., min_length=1, max_length=20)
    capacity: int = Field(default=0, ge=0)
    equipment_desc: Optional[str] = None
    panorama_url: Optional[str] = None
    map_x: Optional[float] = None
    map_y: Optional[float] = None


def serialize_classroom(c: Classroom) -> dict:
    return {
        "id": c.id,
        "room_code": c.room_code,
        "name": c.name,
        "floor": c.floor,
        "capacity": c.capacity,
        "equipment_desc": c.equipment_desc,
        "panorama_url": c.panorama_url,
        "map_x": c.map_x,
        "map_y": c.map_y,
    }


@router.get("")
def list_classrooms(session: Session = Depends(get_session)):
    rows = session.exec(select(Classroom)).all()
    rows.sort(key=lambda c: classroom_sort_key(c.room_code, c.floor))
    return [serialize_classroom(c) for c in rows]


@router.post("", status_code=201)
def create_classroom(
    payload: ClassroomPayload,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    room_code = payload.room_code.strip()
    existing = session.exec(select(Classroom).where(Classroom.room_code == room_code)).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"教室代碼 {room_code} 已存在")

    classroom = Classroom(
        room_code=room_code,
        name=payload.name.strip(),
        floor=payload.floor.strip(),
        capacity=payload.capacity,
        equipment_desc=payload.equipment_desc,
        panorama_url=payload.panorama_url,
        map_x=payload.map_x,
        map_y=payload.map_y,
    )
    session.add(classroom)
    session.commit()
    session.refresh(classroom)
    return serialize_classroom(classroom)


@router.put("/{classroom_id}")
def update_classroom(
    classroom_id: int,
    payload: ClassroomPayload,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    classroom = session.get(Classroom, classroom_id)
    if not classroom:
        raise HTTPException(status_code=404, detail="找不到該教室資料")

    room_code = payload.room_code.strip()
    dup = session.exec(
        select(Classroom).where(Classroom.room_code == room_code, Classroom.id != classroom_id)
    ).first()
    if dup:
        raise HTTPException(status_code=400, detail=f"教室代碼 {room_code} 已被其他教室使用")

    classroom.room_code = room_code
    classroom.name = payload.name.strip()
    classroom.floor = payload.floor.strip()
    classroom.capacity = payload.capacity
    classroom.equipment_desc = payload.equipment_desc
    classroom.panorama_url = payload.panorama_url
    classroom.map_x = payload.map_x
    classroom.map_y = payload.map_y

    session.add(classroom)
    session.commit()
    session.refresh(classroom)
    return serialize_classroom(classroom)


@router.delete("/{classroom_id}")
def delete_classroom(
    classroom_id: int,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    classroom = session.get(Classroom, classroom_id)
    if not classroom:
        raise HTTPException(status_code=404, detail="找不到該教室資料")

    has_booking = session.exec(select(Booking).where(Booking.classroom_id == classroom_id)).first()
    if has_booking:
        raise HTTPException(status_code=400, detail="此教室尚有空間借用紀錄關聯，無法刪除")

    linked_courses = session.exec(select(Course).where(Course.classroom_id == classroom_id)).all()
    for course in linked_courses:
        course.classroom_id = None
        session.add(course)

    session.delete(classroom)
    session.commit()
    return {"message": f"已刪除教室 {classroom.room_code}", "id": classroom_id}

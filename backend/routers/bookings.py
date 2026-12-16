from datetime import date, time

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import Booking, Classroom, Course, User

router = APIRouter(prefix="/api/bookings", tags=["Space Bookings"])


class BookingCreate(BaseModel):
    purpose: str
    applicant_name: str
    username: str
    classroom_id: int
    booking_date: date
    start_time: time
    end_time: time


@router.post("", operation_id="legacy_create_space_booking")
def create_booking(payload: BookingCreate, session: Session = Depends(get_session)):
    if payload.start_time >= payload.end_time:
        raise HTTPException(status_code=400, detail="結束時間必須晚於開始時間")

    purpose = payload.purpose.strip()
    applicant_name = payload.applicant_name.strip()
    username = payload.username.strip()
    if not purpose or not applicant_name or not username:
        raise HTTPException(status_code=400, detail="活動名稱、租借人與學號／教師編號皆不可空白")

    user = session.exec(select(User).where(User.username == username)).first()
    if user is None or user.id is None:
        raise HTTPException(status_code=404, detail="找不到對應的學號／教師編號")

    classroom = session.get(Classroom, payload.classroom_id)
    if classroom is None or classroom.id is None:
        raise HTTPException(status_code=404, detail="找不到指定的教室")

    booking = Booking(
        user_id=user.id,
        classroom_id=classroom.id,
        booking_date=payload.booking_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
        purpose=f"{purpose}（借用人：{applicant_name} / {username}）",
        status="pending",
    )
    session.add(booking)
    session.commit()
    session.refresh(booking)
    return {"message": "空間租借申請已送出，等待管理員審核", "booking": booking}


@router.patch("/{booking_id}/approve")
def approve_booking(
    booking_id: int,
    operator_id: int = Query(...),
    operator_role: str = Query(...),
    session: Session = Depends(get_session),
):
    if operator_role != "admin" or session.get(User, operator_id) is None:
        raise HTTPException(status_code=403, detail="只有管理員可以核准空間借用")

    booking = session.get(Booking, booking_id)
    if booking is None:
        raise HTTPException(status_code=404, detail="找不到該空間借用紀錄")
    if booking.status != "pending":
        raise HTTPException(status_code=400, detail="此空間借用已處理，無法再次核准")

    confirmed_courses = session.exec(
        select(Course).where(
            Course.course_date == booking.booking_date,
            Course.classroom_id == booking.classroom_id,
            Course.status == "confirmed",
        )
    ).all()
    for course in confirmed_courses:
        if booking.start_time < course.end_time and booking.end_time > course.start_time:
            raise HTTPException(
                status_code=400,
                detail=f"教室已被已核定課程「{course.course_name}」佔用，無法核准空間借用",
            )

    approved_bookings = session.exec(
        select(Booking).where(
            Booking.id != booking.id,
            Booking.booking_date == booking.booking_date,
            Booking.classroom_id == booking.classroom_id,
            Booking.status.in_(["approved", "checked_out"]),
        )
    ).all()
    for existing in approved_bookings:
        if booking.start_time < existing.end_time and booking.end_time > existing.start_time:
            raise HTTPException(
                status_code=400,
                detail=f"此時段已被已核定空間借用「{existing.purpose or '未命名活動'}」佔用",
            )

    booking.status = "approved"
    session.add(booking)
    session.commit()
    session.refresh(booking)
    return {"message": "空間借用已核准", "booking": booking}


@router.delete("/{booking_id}", operation_id="legacy_delete_space_booking")
def delete_booking(
    booking_id: int,
    operator_id: int = Query(...),
    operator_role: str = Query(...),
    session: Session = Depends(get_session),
):
    operator = session.get(User, operator_id)
    if operator is None:
        raise HTTPException(status_code=403, detail="找不到操作者帳號")

    booking = session.get(Booking, booking_id)
    if booking is None:
        raise HTTPException(status_code=404, detail="找不到該空間借用紀錄")

    if operator_role != "admin":
        if booking.user_id != operator_id or booking.status != "pending":
            raise HTTPException(status_code=403, detail="僅能刪除本人尚未審核的借用申請")

    session.delete(booking)
    session.commit()
    return {"message": "已刪除待審核借用申請"}

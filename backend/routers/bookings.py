from datetime import date, time

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import Booking, Classroom, User

router = APIRouter(prefix="/api/bookings", tags=["Space Bookings"])


class BookingCreate(BaseModel):
    purpose: str
    applicant_name: str
    username: str
    classroom_id: int
    booking_date: date
    start_time: time
    end_time: time


@router.post("")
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

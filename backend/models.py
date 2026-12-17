from datetime import date, datetime, time, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(SQLModel, table=True):
    __tablename__ = "users"
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(unique=True, index=True, max_length=50)
    password_hash: str = Field(max_length=255)
    name: str = Field(max_length=50)
    email: str = Field(unique=True, max_length=100)
    role: str = Field(default="student", max_length=20)  # student / teacher / admin
    status: str = Field(default="pending", max_length=20)  # pending / active / rejected
    created_at: datetime = Field(default_factory=utc_now)


class Classroom(SQLModel, table=True):
    __tablename__ = "classrooms"
    id: Optional[int] = Field(default=None, primary_key=True)
    room_code: str = Field(unique=True, index=True, max_length=20)
    name: str = Field(max_length=100)
    floor: str = Field(max_length=20)
    capacity: int
    equipment_desc: Optional[str] = None
    panorama_url: Optional[str] = None
    map_x: Optional[float] = None
    map_y: Optional[float] = None
    created_at: datetime = Field(default_factory=utc_now)


class Booking(SQLModel, table=True):
    __tablename__ = "bookings"
    id: Optional[int] = Field(default=None, primary_key=True)
    booking_code: Optional[str] = Field(default=None, index=True, max_length=32)
    user_id: int = Field(foreign_key="users.id")
    classroom_id: int = Field(foreign_key="classrooms.id")
    booking_date: date
    start_time: time
    end_time: time
    purpose: Optional[str] = None
    note: Optional[str] = None
    status: str = Field(default="pending", max_length=20)
    admin_comment: Optional[str] = None
    review_status: Optional[str] = Field(default=None, max_length=20)
    reviewed_at: Optional[datetime] = None
    review_note: Optional[str] = None
    reject_reason: Optional[str] = None
    cancel_reason: Optional[str] = None
    checked_out_at: Optional[datetime] = None
    returned_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utc_now)


class Course(SQLModel, table=True):
    __tablename__ = "courses"
    id: Optional[int] = Field(default=None, primary_key=True)
    course_code: Optional[str] = Field(default="", max_length=20, index=True)
    course_name: str = Field(max_length=100)
    teacher_id: int = Field(foreign_key="users.id")
    classroom_id: Optional[int] = Field(default=None, foreign_key="classrooms.id")
    course_date: date
    start_time: time
    end_time: time
    status: str = Field(default="pending", max_length=20)  # pending / confirmed
    created_at: datetime = Field(default_factory=utc_now)


class SemesterSetting(SQLModel, table=True):
    __tablename__ = "semester_settings"
    id: Optional[int] = Field(default=None, primary_key=True)
    semester_name: str = Field(default="115-1 學期", max_length=50)
    start_date: date = Field(default_factory=lambda: date(2026, 9, 6))
    total_weeks: int = Field(default=18)
    is_active: bool = Field(default=False)
    updated_at: datetime = Field(default_factory=utc_now)


class CourseChangeNotification(SQLModel, table=True):
    __tablename__ = "course_change_notifications"
    id: Optional[int] = Field(default=None, primary_key=True)
    teacher_id: int = Field(foreign_key="users.id", index=True)
    course_code: Optional[str] = Field(default="", max_length=20)
    course_name: str = Field(max_length=100)
    action_type: str = Field(max_length=20)  # updated / moved / deleted
    changes_json: str = Field(default="[]")
    summary: str = Field(default="")
    is_read: bool = Field(default=False)
    created_at: datetime = Field(default_factory=utc_now)
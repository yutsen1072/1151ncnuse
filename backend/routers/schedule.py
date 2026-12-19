import json
import re
import unicodedata
from datetime import date, datetime, time, timedelta, timezone
from typing import List, Optional, Union
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from backend.database import get_session
from backend.models import Booking, Course, Classroom, CourseChangeNotification, SemesterSetting, User, utc_now
from backend.routers.auth import get_authenticated_user, require_admin_account

router = APIRouter(prefix="/api/courses", tags=["Schedule (志願排課模組)"])
LUNCH_BREAK_START = time(12, 0)
LUNCH_BREAK_END = time(13, 30)
LUNCH_BREAK_ERROR = "12:00 - 13:30 午間時段僅開放借用，不開放排課"
SEMESTER_START_DATE = date(2026, 9, 6)
SEMESTER_WEEK_COUNT = 18


def normalize_course_code(raw_code: Optional[str]) -> str:
    """將課程代碼正規化為半形大寫英數字與常見半形符號。"""
    normalized = unicodedata.normalize("NFKC", raw_code or "").strip()
    return "".join(ch for ch in normalized if 0x21 <= ord(ch) <= 0x7E)[:20].upper()


def validate_course_code_consistency(
    course_code: str,
    course_name: str,
    session: Session,
    exclude_course_id: Optional[int] = None,
) -> None:
    if not course_code:
        return
    stmt = select(Course).where(func.lower(func.trim(Course.course_code)) == course_code.lower())
    if exclude_course_id is not None:
        stmt = stmt.where(Course.id != exclude_course_id)
    existing = session.exec(stmt.order_by(Course.id.desc())).first()
    if existing and (existing.course_name or "").strip() != (course_name or "").strip():
        raise HTTPException(
            status_code=409,
            detail=f"課程代碼「{course_code}」已對應課程「{existing.course_name}」，不可重複使用於不同課程名稱",
        )


def commit_course_changes(session: Session) -> None:
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail="課程代碼與相同上課時段已存在重複排課紀錄，請確認課程代碼或調整時段後再試",
        )


def serialize_semester_setting(row: SemesterSetting) -> dict:
    return {
        "id": row.id,
        "semester_name": row.semester_name,
        "start_date": row.start_date.isoformat(),
        "total_weeks": row.total_weeks,
        "is_active": bool(row.is_active),
    }


def list_all_semester_settings(session: Session) -> list[dict]:
    rows = session.exec(
        select(SemesterSetting).order_by(SemesterSetting.start_date.desc(), SemesterSetting.id.desc())
    ).all()
    return [serialize_semester_setting(row) for row in rows]


def get_active_semester_setting(session: Session) -> dict:
    row = session.exec(
        select(SemesterSetting).where(SemesterSetting.is_active == True).order_by(SemesterSetting.id.desc())  # noqa: E712
    ).first()
    if row is None:
        row = session.exec(select(SemesterSetting).order_by(SemesterSetting.id)).first()
    if row:
        return {
            "id": row.id,
            "semester_name": row.semester_name,
            "start_date": row.start_date,
            "total_weeks": row.total_weeks,
            "is_active": bool(row.is_active),
        }
    return {
        "id": None,
        "semester_name": "115-1 學期",
        "start_date": SEMESTER_START_DATE,
        "total_weeks": SEMESTER_WEEK_COUNT,
        "is_active": True,
    }


class SemesterSettingPayload(BaseModel):
    semester_name: str
    start_date: date
    total_weeks: int


class CourseBatchMove(BaseModel):
    ids: List[int]
    day_shift: int
    start_time: time
    end_time: time


@router.get("/semester-settings")
def read_semester_settings(session: Session = Depends(get_session)):
    setting = get_active_semester_setting(session)
    return {
        "id": setting["id"],
        "semester_name": setting["semester_name"],
        "start_date": setting["start_date"].isoformat(),
        "total_weeks": setting["total_weeks"],
        "is_active": setting["is_active"],
        "semesters": list_all_semester_settings(session),
    }


@router.put("/semester-settings")
def update_semester_settings(
    payload: SemesterSettingPayload,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    semester_name = payload.semester_name.strip()
    if not semester_name:
        raise HTTPException(status_code=400, detail="學期名稱不可空白")
    if payload.total_weeks < 1 or payload.total_weeks > 30:
        raise HTTPException(status_code=400, detail="學期總週數須介於 1 至 30 週之間")
    if payload.start_date.weekday() != 6:
        raise HTTPException(status_code=400, detail="開學第一週起始日期必須為週日")

    all_rows = session.exec(select(SemesterSetting)).all()
    for existing in all_rows:
        existing.is_active = False
        session.add(existing)

    row = session.exec(
        select(SemesterSetting).where(SemesterSetting.semester_name == semester_name)
    ).first()
    if row is None:
        row = SemesterSetting(
            semester_name=semester_name,
            start_date=payload.start_date,
            total_weeks=payload.total_weeks,
            is_active=True,
        )
    else:
        row.start_date = payload.start_date
        row.total_weeks = payload.total_weeks
        row.is_active = True
        row.updated_at = utc_now()

    session.add(row)
    session.commit()
    session.refresh(row)
    return {
        "message": f"已儲存並啟用「{row.semester_name}」",
        **serialize_semester_setting(row),
        "semesters": list_all_semester_settings(session),
    }


@router.patch("/semester-settings/{semester_id}/activate")
def activate_semester_setting(
    semester_id: int,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    target = session.get(SemesterSetting, semester_id)
    if target is None:
        raise HTTPException(status_code=404, detail="找不到該學期設定")

    all_rows = session.exec(select(SemesterSetting)).all()
    for row in all_rows:
        row.is_active = row.id == semester_id
        if row.id == semester_id:
            row.updated_at = utc_now()
        session.add(row)

    session.commit()
    session.refresh(target)
    return {
        "message": f"已切換至「{target.semester_name}」",
        **serialize_semester_setting(target),
        "semesters": list_all_semester_settings(session),
    }


@router.delete("/semester-settings/{semester_id}")
def delete_semester_setting(
    semester_id: int,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    target = session.get(SemesterSetting, semester_id)
    if target is None:
        raise HTTPException(status_code=404, detail="找不到該學期設定")
    if target.is_active:
        raise HTTPException(status_code=400, detail="無法刪除目前啟用中的學期，請先切換至其他學期")

    deleted_name = target.semester_name
    session.delete(target)
    session.commit()
    return {
        "message": f"已刪除學期「{deleted_name}」",
        "semesters": list_all_semester_settings(session),
    }


def validate_course_time(start_time: time, end_time: time) -> None:
    if start_time >= end_time:
        raise HTTPException(status_code=400, detail="結束時間必須晚於開始時間")
    if start_time < LUNCH_BREAK_END and end_time > LUNCH_BREAK_START:
        raise HTTPException(status_code=400, detail=LUNCH_BREAK_ERROR)


def find_active_booking_conflict(
    session: Session,
    classroom_id: int,
    target_date: date,
    start_time: time,
    end_time: time,
) -> Optional[Booking]:
    bookings = session.exec(
        select(Booking).where(
            Booking.classroom_id == classroom_id,
            Booking.booking_date == target_date,
            Booking.status.in_(["approved", "borrowed", "checked_out"]),
        )
    ).all()
    return next(
        (
            booking
            for booking in bookings
            if start_time < booking.end_time and end_time > booking.start_time
        ),
        None,
    )


# ==========================================
# Pydantic 請求 / 回應格式定義 (Schemas)
# ==========================================
class CourseCreate(BaseModel):
    course_code: Optional[str] = Field(default="", max_length=20)
    course_name: str
    teacher_id: Union[int, str, None] = None
    classroom_id: Optional[int] = None
    course_date: date
    dates: Optional[List[date]] = None
    start_time: time
    end_time: time
    status: str = "pending"  # 老師登記預設 'pending'，管理員指派可傳 'confirmed'
    allow_conflict: bool = False


class CourseUpdate(BaseModel):
    course_code: Optional[str] = Field(default=None, max_length=20)
    course_name: Optional[str] = None
    teacher_id: Union[int, str, None] = None
    classroom_id: Optional[int] = None
    course_date: Optional[date] = None
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    status: Optional[str] = None


class CourseMove(BaseModel):
    course_date: date
    start_time: time
    end_time: time


class CourseBatchRequest(BaseModel):
    ids: List[int]


class CourseBatchUpdate(CourseUpdate):
    ids: List[int]
    day_shift: int = 0


def get_optional_viewer(
    authorization: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
) -> Optional[User]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    try:
        return get_authenticated_user(authorization=authorization, session=session)
    except HTTPException:
        return None


def strip_booking_applicant_suffix(purpose: Optional[str]) -> str:
    text = (purpose or "").strip()
    return re.sub(r"（借用人：.*?）$", "", text).strip() or "未命名活動"


# ==========================================
# 1. 取得排課與空間借用清單，供自訂日曆與管理表格使用
# ==========================================
@router.get("")
def get_courses(
    teacher_id: Optional[int] = Query(None, description="傳入老師ID則只回傳該老師的課程"),
    viewer: Optional[User] = Depends(get_optional_viewer),
    session: Session = Depends(get_session),
):
    statement = select(Course)
    if teacher_id is not None:
        statement = statement.where(Course.teacher_id == teacher_id)

    courses = session.exec(statement).all()
    is_restricted_viewer = viewer is not None and viewer.role != "admin"

    # 預先撈出老師與教室對照表，方便組裝顯示名稱
    users = session.exec(select(User)).all()
    users_map = {u.id: u.name for u in users}
    usernames_map = {u.id: u.username for u in users}
    rooms_map = {r.id: r.room_code for r in session.exec(select(Classroom)).all()}

    CONFIRMED_STATUSES = {"confirmed", "approved", "已核定"}
    result = []
    for c in courses:
        is_own_course = viewer is not None and c.teacher_id == viewer.id
        is_confirmed = c.status in CONFIRMED_STATUSES
        if is_restricted_viewer:
            if viewer.role == "teacher" and not is_own_course and not is_confirmed:
                continue
            if viewer.role == "student" and not is_confirmed:
                continue

        raw_teacher_name = users_map.get(c.teacher_id, "未指派")
        teacher_name = raw_teacher_name if (not is_restricted_viewer or is_own_course) else ""
        teacher_code = usernames_map.get(c.teacher_id, "") if (not is_restricted_viewer or is_own_course) else ""
        room_code = rooms_map.get(c.classroom_id, "未定教室") if c.classroom_id else "未定教室"
        display_title = (
            f"[{room_code}] {c.course_name} ({teacher_name})"
            if teacher_name
            else f"[{room_code}] {c.course_name}"
        )

        result.append({
            "id": c.id,
            "course_code": c.course_code,
            "course_name": c.course_name,
            "teacher_id": c.teacher_id,
            "teacher_code": teacher_code,
            "teacher_name": teacher_name,
            "classroom_id": c.classroom_id,
            "room_code": room_code,
            "course_date": str(c.course_date),
            "start_time": str(c.start_time),
            "end_time": str(c.end_time),
            "status": c.status,
            "created_at": c.created_at.isoformat() if c.created_at is not None else None,
            # Keep date-time fields compatible with the custom calendar views.
            "title": display_title,
            "start": f"{c.course_date}T{c.start_time}",
            "end": f"{c.course_date}T{c.end_time}",
            "backgroundColor": "#E4EEF3" if is_confirmed else "#F8E7DD",
            "borderColor": "#9BB3CD" if is_confirmed else "#E09A78",
            "textColor": "#34475C" if is_confirmed else "#663B26",
        })

    # Approved and checked-out bookings are shown; booking records remain read-only in this module.
    calendar_bookings = session.exec(
        select(Booking).where(Booking.status.in_(["approved", "checked_out"]))
    ).all()

    for b in calendar_bookings:
        room_code = rooms_map.get(b.classroom_id, "未定教室") if b.classroom_id else "未定教室"
        purpose = strip_booking_applicant_suffix(b.purpose) if is_restricted_viewer else (b.purpose or "未命名活動")
        applicant_name = "" if is_restricted_viewer else users_map.get(b.user_id, "未提供")
        username = "" if is_restricted_viewer else usernames_map.get(b.user_id, "")
        title_prefix = "[已借用]" if is_restricted_viewer else "[空間借用]"

        result.append({
            "id": f"booking-{b.id}",
            "booking_id": b.id,
            "booking_code": b.booking_code or f"BK-{b.booking_date.strftime('%Y%m%d')}-{b.id:04d}",
            "title": f"[{room_code}] {title_prefix} {purpose}",
            "room_code": room_code,
            "purpose": purpose,
            "note": b.note if (not is_restricted_viewer or b.user_id == viewer.id) else None,
            "applicant_name": applicant_name,
            "username": username,
            "status": b.status,
            "booking_date": str(b.booking_date),
            "start_time": str(b.start_time),
            "end_time": str(b.end_time),
            "created_at": b.created_at.isoformat() if b.created_at is not None else None,
            "start": f"{b.booking_date}T{b.start_time}",
            "end": f"{b.booking_date}T{b.end_time}",
            "backgroundColor": "#E4EEF3",
            "borderColor": "#7897A5",
            "textColor": "#34475C",
            "classNames": ["schedule-booking"],
            "editable": False,       # 空間借用不可在排課日曆直接拖曳
            "is_booking": True,      # 標記為空間借用，避免混入下方課程管理表格
            "is_own_booking": viewer is not None and b.user_id == viewer.id,
        })

    return result


# ==========================================
# 2. 時間衝突偵測 API (管理員專用：檢查老師衝堂、教室衝堂、空間借用衝堂)
# ==========================================
@router.get("/conflicts")
def get_schedule_conflicts(
    confirmed_only: bool = False,
    session: Session = Depends(get_session),
):
    CONFIRMED_STATUSES = {"confirmed", "approved", "已核定"}
    ACTIVE_COURSE_STATUSES = {"confirmed", "approved", "已核定", "pending", "待審核"}
    course_stmt = select(Course).where(
        Course.status.in_(CONFIRMED_STATUSES if confirmed_only else ACTIVE_COURSE_STATUSES)
    )
    courses = session.exec(course_stmt).all()
    bookings = session.exec(
        select(Booking).where(Booking.status.in_(["approved", "checked_out"]))
    ).all()

    users = session.exec(select(User)).all()
    users_map = {u.id: u.name for u in users}
    usernames_map = {u.id: u.username for u in users}
    rooms_map = {r.id: r.room_code for r in session.exec(select(Classroom)).all()}

    conflicts = []

    def is_overlap(s1: time, e1: time, s2: time, e2: time) -> bool:
        return s1 < e2 and e1 > s2

    # A. 檢查課程與課程之間的衝突 (同老師衝堂 / 同教室衝堂)
    for i in range(len(courses)):
        for j in range(i + 1, len(courses)):
            c1, c2 = courses[i], courses[j]
            if c1.course_date != c2.course_date:
                continue
            if not is_overlap(c1.start_time, c1.end_time, c2.start_time, c2.end_time):
                continue

            # 條件 1：同一位老師在同一時段排了兩門課（即使在不同教室也判為衝堂）
            t1_id = c1.teacher_id
            t2_id = c2.teacher_id
            t1_code = (usernames_map.get(t1_id, "") if t1_id is not None else "").strip()
            t2_code = (usernames_map.get(t2_id, "") if t2_id is not None else "").strip()
            t1_name = (users_map.get(t1_id, "") if t1_id is not None else "").strip()
            t2_name = (users_map.get(t2_id, "") if t2_id is not None else "").strip()
            same_teacher = (
                (t1_id is not None and t2_id is not None and t1_id == t2_id)
                or (bool(t1_code) and t1_code == t2_code)
                or (bool(t1_name) and t1_name == t2_name)
            )
            r1_code = rooms_map.get(c1.classroom_id, "") if c1.classroom_id else ""
            same_room = bool(
                c1.classroom_id
                and c2.classroom_id
                and c1.classroom_id == c2.classroom_id
                and r1_code
                and r1_code != "未定教室"
            )
            if same_teacher or same_room:
                t_ids = [tid for tid in (t1_id, t2_id) if tid is not None]
                if same_teacher and same_room:
                    conflict_type = "教師與教室時間衝突"
                    detail = f"{users_map.get(c1.teacher_id)} 於教室 {r1_code} 同時段有「{c1.course_name}」({c1.start_time}-{c1.end_time}) 與「{c2.course_name}」({c2.start_time}-{c2.end_time})"
                elif same_teacher:
                    conflict_type = "教師時間衝突"
                    detail = f"{users_map.get(c1.teacher_id)} 同時段有「{c1.course_name}」({c1.start_time}-{c1.end_time}) 與「{c2.course_name}」({c2.start_time}-{c2.end_time})"
                else:
                    conflict_type = "教室排課衝突"
                    detail = f"教室 {r1_code} 同時段有「{c1.course_name}」({c1.start_time}-{c1.end_time}) 與「{c2.course_name}」({c2.start_time}-{c2.end_time})"
                conflicts.append({
                    "type": conflict_type,
                    "date": str(c1.course_date),
                    "detail": detail,
                    "course_ids": [c1.id, c2.id],
                    "teacher_ids": t_ids,
                    "teacher_codes": [usernames_map[tid] for tid in t_ids if usernames_map.get(tid)],
                    "teacher_names": [users_map[tid] for tid in t_ids if users_map.get(tid)],
                })

    # B. Cross-module conflicts between active courses and approved bookings.
    for c in courses:
        if c.status not in ACTIVE_COURSE_STATUSES or not c.classroom_id:
            continue
        for b in bookings:
            if c.course_date == b.booking_date and c.classroom_id == b.classroom_id:
                if is_overlap(c.start_time, c.end_time, b.start_time, b.end_time):
                    t_ids = [c.teacher_id] if c.teacher_id is not None else []
                    conflicts.append({
                        "type": "空間借用衝突",
                        "date": str(c.course_date),
                        "detail": f"教室 {rooms_map.get(c.classroom_id)} 排課「{c.course_name}」({c.start_time}-{c.end_time}) 與活動借用「{b.purpose}」({b.start_time}-{b.end_time}) 衝堂",
                        "course_ids": [c.id],
                        "booking_id": b.id,
                        "teacher_ids": t_ids,
                        "teacher_codes": [usernames_map[tid] for tid in t_ids if usernames_map.get(tid)],
                        "teacher_names": [users_map[tid] for tid in t_ids if users_map.get(tid)],
                        "booking_user_id": b.user_id,
                        "booking_username": usernames_map.get(b.user_id, "") if b.user_id is not None else "",
                        "booking_applicant_name": users_map.get(b.user_id, "") if b.user_id is not None else "",
                    })

    return {"total_conflicts": len(conflicts), "conflicts": conflicts}


@router.get("/lookup")
def lookup_course_by_code(
    course_code: str = Query("", max_length=20, description="依課程代碼查詢既有課程資料"),
    viewer: Optional[User] = Depends(get_optional_viewer),
    session: Session = Depends(get_session),
):
    normalized_code = normalize_course_code(course_code)
    if not normalized_code:
        return {"found": False, "course": None}

    matched = session.exec(
        select(Course)
        .where(func.lower(Course.course_code) == normalized_code.lower())
        .order_by(Course.id.desc())
    ).first()
    if matched is None:
        return {"found": False, "course": None}

    teacher = session.get(User, matched.teacher_id) if matched.teacher_id is not None else None
    classroom = session.get(Classroom, matched.classroom_id) if matched.classroom_id is not None else None
    is_privileged = viewer is not None and viewer.role in {"admin", "teacher"}

    return {
        "found": True,
        "course": {
            "course_code": matched.course_code or normalized_code,
            "course_name": matched.course_name,
            "teacher_id": matched.teacher_id if is_privileged else None,
            "teacher_username": teacher.username if (is_privileged and teacher) else None,
            "teacher_name": teacher.name if (is_privileged and teacher) else None,
            "classroom_id": matched.classroom_id,
            "room_code": classroom.room_code if classroom else None,
            "room_name": classroom.name if classroom else None,
        },
    }


# ==========================================
# 3. 老師登記志願 / 管理員新增課程
# ==========================================
def resolve_target_teacher_id(
    raw_teacher_id: Union[int, str, None],
    viewer: Optional[User],
    session: Session,
) -> int:
    if viewer is not None and viewer.role == "teacher":
        return viewer.id

    if raw_teacher_id is None or str(raw_teacher_id).strip() == "":
        if viewer is not None:
            return viewer.id
        raise HTTPException(status_code=400, detail="請指定授課教師編號")

    raw_text = str(raw_teacher_id).strip()
    target_user: Optional[User] = session.exec(
        select(User).where(User.username == raw_text)
    ).first()
    if target_user is None and raw_text.isdigit():
        target_user = session.get(User, int(raw_text))

    if target_user is None:
        raise HTTPException(status_code=400, detail="查無此教師編號，請確認後再試")
    return target_user.id


@router.post("")
def create_course(
    payload: CourseCreate,
    viewer: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    if viewer.role not in {"teacher", "admin"}:
        raise HTTPException(status_code=403, detail="只有教師或管理員可以新增排課")
    validate_course_time(payload.start_time, payload.end_time)
    resolved_teacher_id = resolve_target_teacher_id(payload.teacher_id, viewer, session)

    recurring_dates = payload.dates or []
    requested_dates = recurring_dates or [payload.course_date]
    if len(set(recurring_dates)) != len(recurring_dates):
        raise HTTPException(status_code=400, detail="申請日期重複，請檢查租用週次")

    semester = get_active_semester_setting(session)
    sem_start: date = semester["start_date"]
    sem_weeks: int = semester["total_weeks"]
    sem_name: str = semester["semester_name"]

    if recurring_dates:
        if len(recurring_dates) > sem_weeks:
            raise HTTPException(status_code=400, detail=f"申請週次不可超過 {sem_weeks} 週")
        if any(requested_date.weekday() != payload.course_date.weekday() for requested_date in recurring_dates):
            raise HTTPException(status_code=400, detail="各週上課日期必須與所選上課日期為相同星期")
        semester_end_date = sem_start + timedelta(days=sem_weeks * 7 - 1)
        if any(not sem_start <= requested_date <= semester_end_date for requested_date in recurring_dates):
            raise HTTPException(
                status_code=400,
                detail=f"申請日期必須位於 {sem_name}（第 1～{sem_weeks} 週，{sem_start} 至 {semester_end_date}）",
            )

    courses_by_date: dict[date, list[Course]] = {}
    course_query = select(Course).where(Course.course_date.in_(requested_dates))
    if payload.status == "pending":
        course_query = course_query.where(Course.status == "confirmed")
    existing_courses = session.exec(course_query).all()
    for existing_course in existing_courses:
        courses_by_date.setdefault(existing_course.course_date, []).append(existing_course)

    bookings_by_date: dict[date, list[Booking]] = {}
    if payload.classroom_id is not None:
        existing_bookings = session.exec(
            select(Booking).where(
                Booking.booking_date.in_(requested_dates),
                Booking.classroom_id == payload.classroom_id,
                Booking.status.in_(["approved", "borrowed", "checked_out"]),
            )
        ).all()
        for booking in existing_bookings:
            bookings_by_date.setdefault(booking.booking_date, []).append(booking)

    schedule_conflicts = []
    conflict_details = []
    for requested_date in requested_dates:
        week_number = (requested_date - sem_start).days // 7 + 1
        date_label = (
            f"第 {week_number} 週（{requested_date}）"
            if recurring_dates
            else str(requested_date)
        )
        for existing_course in courses_by_date.get(requested_date, []):
            if payload.start_time < existing_course.end_time and payload.end_time > existing_course.start_time:
                conflict_reasons = []
                if existing_course.teacher_id == resolved_teacher_id:
                    conflict_reasons.append("授課教師時段重疊")
                if payload.classroom_id is not None and existing_course.classroom_id == payload.classroom_id:
                    conflict_reasons.append("教室時段重疊")
                if conflict_reasons:
                    reason = "、".join(conflict_reasons)
                    course_status_label = "已排定課程" if existing_course.status == "confirmed" else "志願待審"
                    time_range = f"{existing_course.start_time.strftime('%H:%M')}-{existing_course.end_time.strftime('%H:%M')}"
                    schedule_conflicts.append(
                        f"{date_label}與{course_status_label}「{existing_course.course_name}」衝突（{reason}）"
                    )
                    conflict_details.append({
                        "date": str(requested_date),
                        "week_label": date_label,
                        "type": course_status_label,
                        "name": existing_course.course_name,
                        "time_range": time_range,
                        "reason": reason,
                    })

        for booking in bookings_by_date.get(requested_date, []):
            if payload.start_time < booking.end_time and payload.end_time > booking.start_time:
                booking_name = strip_booking_applicant_suffix(booking.purpose) or "未命名活動"
                time_range = f"{booking.start_time.strftime('%H:%M')}-{booking.end_time.strftime('%H:%M')}"
                schedule_conflicts.append(
                    f"{date_label}與已核准空間借用「{booking_name}」衝突"
                )
                conflict_details.append({
                    "date": str(requested_date),
                    "week_label": date_label,
                    "type": "已核准空間借用",
                    "name": booking_name,
                    "time_range": time_range,
                    "reason": "教室時段重疊",
                })

    if schedule_conflicts and not payload.allow_conflict:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "偵測到排課或空間借用時段重疊",
                "conflicts": conflict_details,
                "summary": "；".join(schedule_conflicts),
            },
        )

    course_data = payload.model_dump(exclude={"dates", "allow_conflict", "teacher_id"})
    course_data["course_code"] = normalize_course_code(course_data.get("course_code"))
    validate_course_code_consistency(course_data["course_code"], course_data.get("course_name", ""), session)
    course_data["teacher_id"] = resolved_teacher_id
    if course_data["course_code"]:
        dup_slot = session.exec(
            select(Course).where(
                func.lower(func.trim(Course.course_code)) == course_data["course_code"].lower(),
                Course.course_date.in_(requested_dates),
                Course.start_time == payload.start_time,
                Course.end_time == payload.end_time,
            )
        ).first()
        if dup_slot:
            raise HTTPException(
                status_code=409,
                detail=f"課程代碼「{course_data['course_code']}」在 {dup_slot.course_date} {dup_slot.start_time.strftime('%H:%M')}-{dup_slot.end_time.strftime('%H:%M')} 已有重複排課紀錄",
            )
    new_courses = [
        Course(
            **{
                **course_data,
                "course_date": requested_date,
            }
        )
        for requested_date in requested_dates
    ]
    session.add_all(new_courses)
    if viewer.role == "admin" and resolved_teacher_id != viewer.id and new_courses:
        sorted_new = sorted(new_courses, key=lambda c: c.course_date)
        first_new = sorted_new[0]
        last_new = sorted_new[-1]
        record_course_change_notification(
            session,
            teacher_id=resolved_teacher_id,
            action_type="created",
            before_snapshot={
                "course_code": first_new.course_code,
                "course_name": first_new.course_name,
                "teacher_id": first_new.teacher_id,
                "classroom_id": first_new.classroom_id,
                "course_date": first_new.course_date,
                "start_time": first_new.start_time,
                "end_time": first_new.end_time,
                "status": first_new.status,
            },
            week_count=len(sorted_new),
            end_date=last_new.course_date,
        )
    commit_course_changes(session)
    for new_course in new_courses:
        session.refresh(new_course)
    if payload.status == "confirmed":
        message = "課程已排入課表" if not recurring_dates else f"課程已排入課表，共 {len(new_courses)} 筆"
    else:
        message = "課程登記成功" if not recurring_dates else f"課程志願已批次登記，共 {len(new_courses)} 筆"
    return {"message": message, "course": new_courses[0], "courses": new_courses}


@router.patch("/batch/approve")
def approve_courses_batch(
    payload: CourseBatchRequest,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    if not payload.ids or len(set(payload.ids)) != len(payload.ids):
        raise HTTPException(status_code=400, detail="批次課程 ID 不可為空或重複")

    courses = session.exec(select(Course).where(Course.id.in_(payload.ids))).all()
    courses_by_id = {course.id: course for course in courses}
    missing_ids = [course_id for course_id in payload.ids if course_id not in courses_by_id]
    if missing_ids:
        raise HTTPException(status_code=404, detail=f"找不到課程紀錄：{missing_ids}")
    if any(course.status != "pending" for course in courses):
        raise HTTPException(status_code=400, detail="批次內含非待審核課程，無法核定")

    target_ids = set(payload.ids)
    for index, course in enumerate(courses):
        validate_course_time(course.start_time, course.end_time)
        if course.classroom_id is None:
            continue

        confirmed_courses = session.exec(
            select(Course).where(
                Course.course_date == course.course_date,
                Course.classroom_id == course.classroom_id,
                Course.status == "confirmed",
            )
        ).all()
        for existing in confirmed_courses:
            if existing.id in target_ids:
                continue
            if course.start_time < existing.end_time and course.end_time > existing.start_time:
                raise HTTPException(
                    status_code=400,
                    detail=f"{course.course_date} 教室已被已核定課程「{existing.course_name}」佔用，無法批次核定",
                )

        approved_bookings = session.exec(
            select(Booking).where(
                Booking.booking_date == course.course_date,
                Booking.classroom_id == course.classroom_id,
                Booking.status.in_(["approved", "borrowed", "checked_out"]),
            )
        ).all()
        for booking in approved_bookings:
            if course.start_time < booking.end_time and course.end_time > booking.start_time:
                raise HTTPException(
                    status_code=400,
                    detail=f"{course.course_date} 教室已被已核定空間借用「{booking.purpose or '未命名活動'}」佔用，無法批次核定",
                )

        for other in courses[index + 1:]:
            if (other.classroom_id == course.classroom_id and
                    other.course_date == course.course_date and
                    course.start_time < other.end_time and course.end_time > other.start_time):
                raise HTTPException(
                    status_code=400,
                    detail=f"{course.course_date} 批次課程彼此時段衝突，無法核定",
                )

    approved_groups: dict[tuple, list[Course]] = {}
    for course in courses:
        course.status = "confirmed"
        session.add(course)
        if course.teacher_id != _admin.id:
            key = (course.teacher_id, (course.course_code or "").strip(), course.course_name)
            approved_groups.setdefault(key, []).append(course)

    if approved_groups:
        rooms_map = {r.id: r.room_code for r in session.exec(select(Classroom)).all()}
        for (target_teacher_id, _code, _name), group_courses in approved_groups.items():
            sorted_group = sorted(group_courses, key=lambda c: c.course_date)
            first_c = sorted_group[0]
            last_c = sorted_group[-1]
            record_course_change_notification(
                session,
                teacher_id=target_teacher_id,
                action_type="approved",
                before_snapshot={
                    "course_code": first_c.course_code,
                    "course_name": first_c.course_name,
                    "teacher_id": first_c.teacher_id,
                    "classroom_id": first_c.classroom_id,
                    "course_date": first_c.course_date,
                    "start_time": first_c.start_time,
                    "end_time": first_c.end_time,
                    "status": first_c.status,
                },
                rooms_map=rooms_map,
                week_count=len(sorted_group),
                end_date=last_c.course_date,
            )
    session.commit()
    return {"message": f"共 {len(courses)} 筆課程已核定", "ids": payload.ids}


def _format_utc_z(value: Optional[datetime]) -> Optional[str]:
    if value is None:
        return None
    dt = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


def _weekday_zh(d: Optional[date]) -> str:
    if d is None:
        return ""
    names = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"]
    return names[d.weekday()]


def record_course_change_notification(
    session: Session,
    *,
    teacher_id: Optional[int],
    action_type: str,
    before_snapshot: dict,
    after_snapshot: Optional[dict] = None,
    rooms_map: Optional[dict[int, str]] = None,
    week_count: int = 1,
    end_date: Optional[date] = None,
) -> None:
    CONFIRMED_STATUSES = {"confirmed", "approved", "已核定"}
    if not teacher_id:
        return
    if action_type not in {"created", "approved"} and before_snapshot.get("status") not in CONFIRMED_STATUSES:
        return

    if rooms_map is None:
        rooms_map = {r.id: r.room_code for r in session.exec(select(Classroom)).all()}

    before_room = rooms_map.get(before_snapshot.get("classroom_id"), "未定教室") if before_snapshot.get("classroom_id") else "未定教室"
    before_date = before_snapshot.get("course_date")
    before_start = str(before_snapshot.get("start_time") or "")[:5]
    before_end = str(before_snapshot.get("end_time") or "")[:5]

    def _format_date_range(start_d: Optional[date]) -> str:
        if week_count > 1 and start_d and end_date and end_date != start_d:
            return f"{start_d} ~ {end_date}（{_weekday_zh(start_d)}，共 {week_count} 週）"
        if week_count > 1 and start_d:
            return f"{start_d}（{_weekday_zh(start_d)}，共 {week_count} 週）"
        return f"{start_d or ''}（{_weekday_zh(start_d)}）".strip("（）")

    changes = []
    if action_type == "created":
        time_range_label = f"{_format_date_range(before_date)} {before_start}-{before_end}".strip()
        changes.append({
            "kind": "info",
            "field": "通知",
            "before": "未排課",
            "after": "管理員已為您新增課程",
            "text": "管理員已為您新增課程",
        })
        changes.append({
            "kind": "info",
            "field": "教室",
            "before": "-",
            "after": before_room,
            "text": f"教室：{before_room}",
        })
        changes.append({
            "kind": "info",
            "field": "時段",
            "before": "-",
            "after": time_range_label,
            "text": f"時段：{time_range_label}",
        })
    elif action_type == "approved":
        time_range_label = f"{_format_date_range(before_date)} {before_start}-{before_end}".strip()
        changes.append({
            "kind": "text",
            "field": "狀態",
            "before": "待審核",
            "after": "已核定",
        })
        changes.append({
            "kind": "info",
            "field": "教室",
            "before": "待審核",
            "after": before_room,
            "text": f"教室：{before_room}",
        })
        changes.append({
            "kind": "info",
            "field": "時段",
            "before": "待審核",
            "after": time_range_label,
            "text": f"時段：{time_range_label}",
        })
    elif action_type == "deleted":
        changes.append({
            "field": "狀態",
            "kind": "text",
            "before": "已核定課程",
            "after": f"已刪除／取消{f'（共 {week_count} 週）' if week_count > 1 else ''}",
        })
        changes.append({
            "field": "教室",
            "kind": "text",
            "before": before_room,
            "after": "已釋出",
        })
        changes.append({
            "field": "時段",
            "kind": "schedule",
            "before_date": str(before_date or ""),
            "before_weekday": _weekday_zh(before_date),
            "before_start": before_start,
            "before_end": before_end,
            "after_date": "",
            "after_weekday": "",
            "after_start": "",
            "after_end": "",
        })
    elif after_snapshot is not None:
        before_code = (before_snapshot.get("course_code") or "").strip()
        after_code = (after_snapshot.get("course_code") or "").strip()
        if before_code != after_code:
            changes.append({
                "field": "代碼",
                "kind": "text",
                "before": before_code or "-",
                "after": after_code or "-",
            })
        if before_snapshot.get("course_name") != after_snapshot.get("course_name"):
            changes.append({
                "field": "課程名稱",
                "kind": "text",
                "before": before_snapshot.get("course_name") or "-",
                "after": after_snapshot.get("course_name") or "-",
            })
        after_room = rooms_map.get(after_snapshot.get("classroom_id"), "未定教室") if after_snapshot.get("classroom_id") else "未定教室"
        if before_snapshot.get("classroom_id") != after_snapshot.get("classroom_id"):
            changes.append({
                "field": "教室",
                "kind": "text",
                "before": before_room,
                "after": after_room,
            })
        after_date = after_snapshot.get("course_date")
        after_start = str(after_snapshot.get("start_time") or "")[:5]
        after_end = str(after_snapshot.get("end_time") or "")[:5]
        if before_date != after_date or before_start != after_start or before_end != after_end:
            changes.append({
                "field": "時段",
                "kind": "schedule",
                "before_date": str(before_date or ""),
                "before_weekday": _weekday_zh(before_date),
                "before_start": before_start,
                "before_end": before_end,
                "after_date": str(after_date or ""),
                "after_weekday": _weekday_zh(after_date),
                "after_start": after_start,
                "after_end": after_end,
            })
        if changes and week_count > 1:
            range_label = _format_date_range(after_date)
            changes.append({
                "kind": "info",
                "field": "適用範圍",
                "before": "單週",
                "after": range_label,
                "text": f"適用範圍：{range_label}",
            })

    if not changes:
        return

    notif = CourseChangeNotification(
        teacher_id=teacher_id,
        course_code=str(before_snapshot.get("course_code") or ""),
        course_name=str(before_snapshot.get("course_name") or ""),
        action_type=action_type,
        changes_json=json.dumps(changes, ensure_ascii=False),
        summary=f"{before_snapshot.get('course_code') or ''} {before_snapshot.get('course_name') or ''}".strip(),
        is_read=False,
    )
    session.add(notif)


@router.get("/notifications")
def list_course_change_notifications(
    user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(CourseChangeNotification)
        .where(CourseChangeNotification.teacher_id == user.id)
        .order_by(CourseChangeNotification.created_at.desc(), CourseChangeNotification.id.desc())
    ).all()
    return [
        {
            "id": row.id,
            "teacher_id": row.teacher_id,
            "course_code": row.course_code,
            "course_name": row.course_name,
            "action_type": row.action_type,
            "changes": json.loads(row.changes_json or "[]"),
            "summary": row.summary,
            "is_read": bool(row.is_read),
            "created_at": _format_utc_z(row.created_at),
        }
        for row in rows
    ]


@router.patch("/notifications/read-all")
def mark_all_course_notifications_read(
    user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(CourseChangeNotification).where(
            CourseChangeNotification.teacher_id == user.id,
            CourseChangeNotification.is_read == False,  # noqa: E712
        )
    ).all()
    for row in rows:
        row.is_read = True
        session.add(row)
    session.commit()
    return {"message": "已全部標記為已讀", "count": len(rows)}


@router.patch("/notifications/{notif_id}/read")
def mark_course_notification_read(
    notif_id: int,
    user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    row = session.get(CourseChangeNotification, notif_id)
    if row is None or row.teacher_id != user.id:
        raise HTTPException(status_code=404, detail="找不到該通知")
    row.is_read = True
    session.add(row)
    session.commit()
    return {"message": "已標記為已讀", "id": notif_id}


@router.delete("/notifications")
def delete_all_course_notifications(
    user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(CourseChangeNotification).where(CourseChangeNotification.teacher_id == user.id)
    ).all()
    for row in rows:
        session.delete(row)
    session.commit()
    return {"message": "已清空課程異動通知", "count": len(rows)}


# ==========================================
# 4. 修改課程 (老師僅能改自己課程 / 管理員可改全部並指派老師)
# ==========================================
def _apply_course_update(
    course: Course,
    raw_update_data: dict,
    current_user: User,
    session: Session,
    *,
    exclude_course_ids: Optional[set[int]] = None,
) -> tuple[dict, dict]:
    """Validate and apply an update dict to a single Course without committing."""
    operator_id = current_user.id
    operator_role = current_user.role
    if operator_role == "teacher" and course.teacher_id != operator_id:
        raise HTTPException(status_code=403, detail="權限不足：老師只能修改自己的課程")

    update_data = dict(raw_update_data)
    if "course_code" in update_data:
        update_data["course_code"] = normalize_course_code(update_data["course_code"])
        if update_data["course_code"] != normalize_course_code(course.course_code):
            validate_course_code_consistency(
                update_data["course_code"],
                update_data.get("course_name", course.course_name),
                session,
                exclude_course_id=course.id,
            )
    if "teacher_id" in update_data:
        if operator_role == "teacher":
            update_data["teacher_id"] = operator_id
        else:
            update_data["teacher_id"] = resolve_target_teacher_id(
                update_data["teacher_id"], current_user, session
            )

    CONFIRMED_STATUSES = {"confirmed", "approved", "已核定"}
    if update_data.get("status") in CONFIRMED_STATUSES and operator_role != "admin":
        raise HTTPException(status_code=403, detail="只有管理員可以核定課程")

    validate_course_time(
        update_data.get("start_time", course.start_time),
        update_data.get("end_time", course.end_time),
    )

    schedule_changed = any(
        field in update_data and update_data[field] != getattr(course, field)
        for field in ("course_date", "start_time", "end_time", "classroom_id")
    )

    if operator_role == "teacher":
        if course.status in CONFIRMED_STATUSES:
            if schedule_changed:
                update_data["status"] = "pending"
            elif "status" not in update_data:
                update_data["status"] = course.status
        else:
            update_data["status"] = "pending"

    target_status = update_data.get("status", course.status)
    if target_status in CONFIRMED_STATUSES and (course.status not in CONFIRMED_STATUSES or schedule_changed):
        target_date = update_data.get("course_date", course.course_date)
        target_room_id = update_data.get("classroom_id", course.classroom_id)
        target_start = update_data.get("start_time", course.start_time)
        target_end = update_data.get("end_time", course.end_time)
        if target_room_id is not None:
            excluded = exclude_course_ids or {course.id}
            confirmed_courses = session.exec(
                select(Course).where(
                    Course.course_date == target_date,
                    Course.classroom_id == target_room_id,
                    Course.status == "confirmed",
                    Course.id.notin_(excluded),
                )
            ).all()
            for existing in confirmed_courses:
                if target_start < existing.end_time and target_end > existing.start_time:
                    raise HTTPException(
                        status_code=400,
                        detail=f"教室已被已核定課程「{existing.course_name}」佔用，無法核定",
                    )

            booking = find_active_booking_conflict(
                session, target_room_id, target_date, target_start, target_end
            )
            if booking:
                raise HTTPException(
                    status_code=400,
                    detail=f"教室已被已核准空間借用「{booking.purpose or '未命名活動'}」佔用，無法排課",
                )

    before_snapshot = {
        "course_code": course.course_code,
        "course_name": course.course_name,
        "teacher_id": course.teacher_id,
        "classroom_id": course.classroom_id,
        "course_date": course.course_date,
        "start_time": course.start_time,
        "end_time": course.end_time,
        "status": course.status,
    }

    for key, value in update_data.items():
        setattr(course, key, value)

    after_snapshot = {
        "course_code": course.course_code,
        "course_name": course.course_name,
        "teacher_id": course.teacher_id,
        "classroom_id": course.classroom_id,
        "course_date": course.course_date,
        "start_time": course.start_time,
        "end_time": course.end_time,
        "status": course.status,
    }
    session.add(course)
    return before_snapshot, after_snapshot


@router.put("/batch")
def update_courses_batch(
    payload: CourseBatchUpdate,
    current_user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    operator_id = current_user.id
    operator_role = current_user.role
    if operator_role not in {"teacher", "admin"}:
        raise HTTPException(status_code=403, detail="權限不足：只有教師或管理員可以修改課程")
    if not payload.ids or len(set(payload.ids)) != len(payload.ids):
        raise HTTPException(status_code=400, detail="批次課程 ID 不可為空或重複")

    courses = session.exec(select(Course).where(Course.id.in_(payload.ids))).all()
    courses_by_id = {course.id: course for course in courses}
    missing_ids = [course_id for course_id in payload.ids if course_id not in courses_by_id]
    if missing_ids:
        raise HTTPException(status_code=404, detail=f"找不到課程紀錄：{missing_ids}")

    ordered_courses = [courses_by_id[cid] for cid in payload.ids]
    base_update_data = payload.model_dump(exclude_unset=True, exclude={"ids", "day_shift", "course_date"})
    day_shift = payload.day_shift or 0
    exclude_ids = set(payload.ids)
    updated_snapshots: list[tuple[Course, dict, dict]] = []

    try:
        for course in ordered_courses:
            per_course_data = dict(base_update_data)
            if day_shift:
                per_course_data["course_date"] = course.course_date + timedelta(days=day_shift)
            before_snapshot, after_snapshot = _apply_course_update(
                course,
                per_course_data,
                current_user,
                session,
                exclude_course_ids=exclude_ids,
            )
            updated_snapshots.append((course, before_snapshot, after_snapshot))

        if operator_role == "admin":
            CONFIRMED_STATUSES = {"confirmed", "approved", "已核定"}
            notified_groups: dict[int, list[tuple[dict, dict]]] = {}
            for _course, before_snap, after_snap in updated_snapshots:
                if operator_id != before_snap["teacher_id"]:
                    notified_groups.setdefault(before_snap["teacher_id"], []).append((before_snap, after_snap))
            if notified_groups:
                rooms_map = {r.id: r.room_code for r in session.exec(select(Classroom)).all()}
                for target_teacher_id, snaps in notified_groups.items():
                    sorted_snaps = sorted(snaps, key=lambda pair: pair[1]["course_date"])
                    first_before, first_after = sorted_snaps[0]
                    _last_before, last_after = sorted_snaps[-1]
                    is_newly_approved = (
                        first_before.get("status") not in CONFIRMED_STATUSES
                        and first_after.get("status") in CONFIRMED_STATUSES
                    )
                    record_course_change_notification(
                        session,
                        teacher_id=target_teacher_id,
                        action_type="approved" if is_newly_approved else "updated",
                        before_snapshot=first_before,
                        after_snapshot=first_after,
                        rooms_map=rooms_map,
                        week_count=len(sorted_snaps),
                        end_date=last_after.get("course_date"),
                    )

        commit_course_changes(session)
    except Exception:
        session.rollback()
        raise

    for course in ordered_courses:
        session.refresh(course)
    return {
        "message": f"共 {len(ordered_courses)} 筆課程已更新",
        "updated_count": len(ordered_courses),
        "courses": ordered_courses,
    }


@router.put("/{course_id}")
def update_course(
    course_id: int,
    payload: CourseUpdate,
    current_user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    operator_id = current_user.id
    operator_role = current_user.role
    if operator_role not in {"teacher", "admin"}:
        raise HTTPException(status_code=403, detail="權限不足：只有教師或管理員可以修改課程")
    course = session.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="找不到該課程")

    update_data = payload.model_dump(exclude_unset=True)
    before_snapshot, after_snapshot = _apply_course_update(
        course,
        update_data,
        current_user,
        session,
    )

    if operator_role == "admin" and operator_id != before_snapshot["teacher_id"]:
        CONFIRMED_STATUSES = {"confirmed", "approved", "已核定"}
        is_newly_approved = (
            before_snapshot.get("status") not in CONFIRMED_STATUSES
            and after_snapshot.get("status") in CONFIRMED_STATUSES
        )
        record_course_change_notification(
            session,
            teacher_id=before_snapshot["teacher_id"],
            action_type="approved" if is_newly_approved else "updated",
            before_snapshot=before_snapshot,
            after_snapshot=after_snapshot,
        )

    commit_course_changes(session)
    session.refresh(course)
    return {"message": "課程更新成功", "course": course}


# ==========================================
# 5. 管理員滑鼠 Drag & Drop 拖曳更新日期與時間
# ==========================================
@router.patch("/batch/move")
def move_courses_batch(
    payload: CourseBatchMove,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    if not payload.ids or len(set(payload.ids)) != len(payload.ids):
        raise HTTPException(status_code=400, detail="批次課程 ID 不可為空或重複")

    validate_course_time(payload.start_time, payload.end_time)

    courses = session.exec(select(Course).where(Course.id.in_(payload.ids))).all()
    courses_by_id = {c.id: c for c in courses}
    missing = [cid for cid in payload.ids if cid not in courses_by_id]
    if missing:
        raise HTTPException(status_code=404, detail=f"找不到課程紀錄：{missing}")

    semester = get_active_semester_setting(session)
    sem_start: date = semester["start_date"]
    rooms_map = {r.id: r.room_code for r in session.exec(select(Classroom)).all()}

    target_dates = [c.course_date + timedelta(days=payload.day_shift) for c in courses]
    other_courses = session.exec(
        select(Course).where(
            Course.course_date.in_(target_dates),
            ~Course.id.in_(payload.ids),
        )
    ).all()
    other_by_date: dict[date, list[Course]] = {}
    for oc in other_courses:
        other_by_date.setdefault(oc.course_date, []).append(oc)

    conflicts = []
    for course in courses:
        new_date = course.course_date + timedelta(days=payload.day_shift)
        week_num = (new_date - sem_start).days // 7 + 1
        room_label = rooms_map.get(course.classroom_id, "未定教室") if course.classroom_id else "未定教室"

        if course.classroom_id is not None:
            booking = find_active_booking_conflict(
                session,
                course.classroom_id,
                new_date,
                payload.start_time,
                payload.end_time,
            )
            if booking:
                conflicts.append(
                    f"第 {week_num} 週（{new_date}）{room_label} 已有已核准空間借用「{booking.purpose or '未命名活動'}」"
                )

        for oc in other_by_date.get(new_date, []):
            if payload.start_time < oc.end_time and payload.end_time > oc.start_time:
                if course.classroom_id is not None and oc.classroom_id == course.classroom_id:
                    conflicts.append(
                        f"第 {week_num} 週（{new_date}）{room_label} 與課程「{oc.course_name}」教室衝堂"
                    )
                elif oc.teacher_id == course.teacher_id:
                    conflicts.append(
                        f"第 {week_num} 週（{new_date}）與課程「{oc.course_name}」教師衝堂"
                    )

    if conflicts:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "批次調整失敗，偵測到以下週次衝突：",
                "conflicts": conflicts,
            },
        )

    notified_batches: set[tuple] = set()
    for course in courses:
        before_snapshot = {
            "course_code": course.course_code,
            "course_name": course.course_name,
            "teacher_id": course.teacher_id,
            "classroom_id": course.classroom_id,
            "course_date": course.course_date,
            "start_time": course.start_time,
            "end_time": course.end_time,
            "status": course.status,
        }
        course.course_date = course.course_date + timedelta(days=payload.day_shift)
        course.start_time = payload.start_time
        course.end_time = payload.end_time
        session.add(course)

        batch_key = (course.teacher_id, (course.course_code or "").strip(), course.course_name)
        if _admin.id != course.teacher_id and batch_key not in notified_batches:
            notified_batches.add(batch_key)
            record_course_change_notification(
                session,
                teacher_id=course.teacher_id,
                action_type="moved",
                before_snapshot=before_snapshot,
                after_snapshot={
                    **before_snapshot,
                    "course_date": course.course_date,
                    "start_time": course.start_time,
                    "end_time": course.end_time,
                    "status": course.status,
                },
                rooms_map=rooms_map,
            )

    commit_course_changes(session)
    return {"message": f"已批次調整全學期共 {len(courses)} 週課程", "count": len(courses)}


@router.patch("/{course_id}/move")
def move_course_schedule(
    course_id: int,
    payload: CourseMove,
    viewer: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    course = session.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="找不到該課程")

    validate_course_time(payload.start_time, payload.end_time)

    if course.classroom_id is not None:
        booking = find_active_booking_conflict(
            session,
            course.classroom_id,
            payload.course_date,
            payload.start_time,
            payload.end_time,
        )
        if booking:
            raise HTTPException(
                status_code=400,
                detail=f"無法移動課程：該教室於此時段已有已核准空間借用「{booking.purpose or '未命名活動'}」",
            )

    before_snapshot = {
        "course_code": course.course_code,
        "course_name": course.course_name,
        "teacher_id": course.teacher_id,
        "classroom_id": course.classroom_id,
        "course_date": course.course_date,
        "start_time": course.start_time,
        "end_time": course.end_time,
        "status": course.status,
    }

    course.course_date = payload.course_date
    course.start_time = payload.start_time
    course.end_time = payload.end_time

    if viewer is None or (viewer.role == "admin" and viewer.id != course.teacher_id):
        record_course_change_notification(
            session,
            teacher_id=course.teacher_id,
            action_type="moved",
            before_snapshot=before_snapshot,
            after_snapshot={
                **before_snapshot,
                "course_date": course.course_date,
                "start_time": course.start_time,
                "end_time": course.end_time,
                "status": course.status,
            },
        )

    session.add(course)
    commit_course_changes(session)
    session.refresh(course)
    return {"message": "日曆拖曳排課時間已更新", "course": course}


# ==========================================
# 6. 刪除課程
# ==========================================
@router.delete("/batch")
def delete_courses_batch(
    payload: CourseBatchRequest,
    current_user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    operator_id = current_user.id
    operator_role = current_user.role
    if not payload.ids or len(set(payload.ids)) != len(payload.ids):
        raise HTTPException(status_code=400, detail="批次課程 ID 不可為空或重複")

    courses = session.exec(select(Course).where(Course.id.in_(payload.ids))).all()
    courses_by_id = {course.id: course for course in courses}
    missing_ids = [course_id for course_id in payload.ids if course_id not in courses_by_id]
    if missing_ids:
        raise HTTPException(status_code=404, detail=f"找不到課程紀錄：{missing_ids}")
    if operator_role == "teacher":
        if any(course.teacher_id != operator_id for course in courses):
            raise HTTPException(status_code=403, detail="權限不足：老師只能刪除自己的課程")
    elif operator_role != "admin":
        raise HTTPException(status_code=403, detail="權限不足：只有教師或管理員可以刪除課程")

    rooms_map = {r.id: r.room_code for r in session.exec(select(Classroom)).all()}
    notified_batches: dict[tuple, list[Course]] = {}
    for course in courses:
        if operator_role == "admin" and operator_id != course.teacher_id and course.status == "confirmed":
            key = (course.teacher_id, (course.course_code or "").strip(), course.course_name)
            notified_batches.setdefault(key, []).append(course)
        session.delete(course)

    for (teacher_id, _code, _name), group_courses in notified_batches.items():
        first = group_courses[0]
        record_course_change_notification(
            session,
            teacher_id=teacher_id,
            action_type="deleted",
            before_snapshot={
                "course_code": first.course_code,
                "course_name": first.course_name,
                "teacher_id": first.teacher_id,
                "classroom_id": first.classroom_id,
                "course_date": first.course_date,
                "start_time": first.start_time,
                "end_time": first.end_time,
                "status": first.status,
            },
            rooms_map=rooms_map,
            week_count=len(group_courses),
        )

    session.commit()
    return {"message": f"共 {len(courses)} 筆課程已刪除", "ids": payload.ids}


@router.delete("/{course_id}")
def delete_course(
    course_id: int,
    current_user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    operator_id = current_user.id
    operator_role = current_user.role
    if operator_role not in {"teacher", "admin"}:
        raise HTTPException(status_code=403, detail="權限不足：只有教師或管理員可以刪除課程")
    course = session.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="找不到該課程")

    if operator_role == "teacher" and course.teacher_id != operator_id:
        raise HTTPException(status_code=403, detail="權限不足：老師只能刪除自己的課程")

    if operator_role == "admin" and operator_id != course.teacher_id:
        record_course_change_notification(
            session,
            teacher_id=course.teacher_id,
            action_type="deleted",
            before_snapshot={
                "course_code": course.course_code,
                "course_name": course.course_name,
                "teacher_id": course.teacher_id,
                "classroom_id": course.classroom_id,
                "course_date": course.course_date,
                "start_time": course.start_time,
                "end_time": course.end_time,
                "status": course.status,
            },
        )

    session.delete(course)
    session.commit()
    return {"message": "課程已刪除"}
import base64
import binascii
import hashlib
import hmac
import json
import time as _time
from datetime import date, datetime, time, timedelta, timezone
from typing import List, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session

from backend.classrooms_seed import OFFICIAL_ROOM_SET, classroom_sort_key
from backend.database import get_db

router = APIRouter(prefix="/bookings", tags=["空間與物品借用"])


class CurrentUser(BaseModel):
    id: int
    username: str
    name: str
    role: str


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    x_dev_user_id: Optional[int] = Header(default=None),
    db: Session = Depends(get_db),
) -> CurrentUser:
    if authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
        try:
            payload_segment, signature = token.split(".", 1)
            padding = "=" * (-len(payload_segment) % 4)
            payload = json.loads(base64.urlsafe_b64decode(payload_segment + padding))
            user_id = payload.get("sub") or payload.get("user_id")
            expires_at = payload.get("exp")
        except (ValueError, TypeError, binascii.Error):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="登入憑證無效",
            )

        if (
            isinstance(user_id, bool)
            or not isinstance(user_id, int)
            or not isinstance(expires_at, int)
            or expires_at <= int(_time.time())
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="登入憑證無效或已過期",
            )

        row = db.execute(
            text("SELECT id, username, name, role, status, password_hash FROM users WHERE id = :uid"),
            {"uid": user_id},
        ).mappings().first()
        if not row or row["status"] != "active":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="帳號尚未啟用或登入憑證無效",
            )

        expected_signature = hmac.new(
            str(row["password_hash"]).encode(),
            payload_segment.encode(),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected_signature, signature):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="登入憑證無效",
            )

        return CurrentUser(
            id=row["id"],
            username=row["username"],
            name=row["name"],
            role=row["role"],
        )

    if x_dev_user_id is not None:
        row = db.execute(
            text("SELECT id, username, name, role, status FROM users WHERE id = :uid"),
            {"uid": x_dev_user_id},
        ).mappings().first()
        if row and row["status"] == "active":
            return CurrentUser(
                id=row["id"],
                username=row["username"],
                name=row["name"],
                role=row["role"],
            )

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="請先登入後再使用空間/物品預約借用模組",
    )


def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="僅系統管理員可執行此操作",
        )
    return user


class BookingItemInput(BaseModel):
    item_id: int
    quantity: int = Field(default=1, ge=1, le=20)


class BookingCreateRequest(BaseModel):
    classroom_id: int
    booking_date: date
    start_time: time
    end_time: time
    purpose: Optional[str] = Field(default=None, max_length=300)
    note: Optional[str] = Field(default=None, max_length=500)
    items: List[BookingItemInput] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_time_range(self) -> "BookingCreateRequest":
        if self.end_time <= self.start_time:
            raise ValueError("結束時間必須晚於開始時間")
        return self


class ReviewRequest(BaseModel):
    action: str = Field(..., pattern="^(approve|reject|cancel)$")
    admin_comment: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def require_reason_for_rejection_or_cancellation(self) -> "ReviewRequest":
        if self.action in {"reject", "cancel"} and not (self.admin_comment or "").strip():
            raise ValueError("退件或取消時必須填寫原因")
        return self


class HandoverRequest(BaseModel):
    action: str = Field(..., pattern="^(checkout|return)$")


TAIWAN_TZ = timezone(timedelta(hours=8))


def current_taiwan_naive() -> datetime:
    return datetime.now(TAIWAN_TZ).replace(tzinfo=None)


def format_utc_iso(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        return dt.isoformat().replace("+00:00", "Z")
    if isinstance(value, str):
        text_val = value.strip().replace(" ", "T")
        if text_val and "T" in text_val and not (
            text_val.endswith(("Z", "z")) or "+" in text_val[10:] or "-" in text_val[10:]
        ):
            return f"{text_val}Z"
        return text_val
    return value


def serialize_booking_record(row_dict: dict) -> dict:
    for field in ("checked_out_at", "returned_at", "reviewed_at", "created_at"):
        if field in row_dict and row_dict[field] is not None:
            row_dict[field] = format_utc_iso(row_dict[field])
    return row_dict


def _as_date(value) -> Optional[date]:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, str):
        return date.fromisoformat(value[:10])
    return None


def _as_time(value) -> Optional[time]:
    if isinstance(value, time):
        return value
    if isinstance(value, str):
        return time.fromisoformat(value[:8])
    return None


def is_booking_no_show(booking_date: date, end_time: time, status: str) -> bool:
    if str(status or "").lower() != "approved":
        return False
    d_val = _as_date(booking_date)
    t_val = _as_time(end_time)
    if d_val is None or t_val is None:
        return False
    return datetime.combine(d_val, t_val) <= current_taiwan_naive()


def sync_expired_bookings(db: Session) -> None:
    taipei_now = datetime.now(ZoneInfo("Asia/Taipei")).replace(tzinfo=None)
    is_sqlite = getattr(getattr(db.get_bind(), "dialect", None), "name", "") == "sqlite"
    today_d = taipei_now.strftime("%Y-%m-%d") if is_sqlite else taipei_now.date()
    now_t = taipei_now.strftime("%H:%M:%S") if is_sqlite else taipei_now.time()
    params = {"today_d": today_d, "now_t": now_t}

    res_pending = db.execute(
        text(
            """
            UPDATE bookings
            SET status = 'expired'
            WHERE status = 'pending'
              AND (booking_date < :today_d OR (booking_date = :today_d AND end_time <= :now_t))
            """
        ),
        params,
    )
    res_approved = db.execute(
        text(
            """
            UPDATE bookings
            SET status = 'no_show'
            WHERE status = 'approved'
              AND checked_out_at IS NULL
              AND (booking_date < :today_d OR (booking_date = :today_d AND end_time <= :now_t))
            """
        ),
        params,
    )
    if (res_pending.rowcount or 0) > 0 or (res_approved.rowcount or 0) > 0:
        db.commit()


def has_time_overlap(s1: time, e1: time, s2: time, e2: time) -> bool:
    t_s1, t_e1 = _as_time(s1), _as_time(e1)
    t_s2, t_e2 = _as_time(s2), _as_time(e2)
    return t_s1 < t_e2 and t_e1 > t_s2


def check_classroom_conflicts(
    db: Session,
    classroom_id: int,
    target_date: date,
    start_t: time,
    end_t: time,
    exclude_booking_id: Optional[int] = None,
) -> List[str]:
    conflicts: List[str] = []

    sql = """
        SELECT id, start_time, end_time, status
        FROM bookings
        WHERE classroom_id = :cid
          AND booking_date = :bdate
          AND status IN ('approved', 'borrowed', 'checked_out')
    """
    params: dict = {"cid": classroom_id, "bdate": target_date}
    if exclude_booking_id is not None:
        sql += " AND id != :exclude_id"
        params["exclude_id"] = exclude_booking_id

    existing_bookings = db.execute(text(sql), params).mappings().all()

    for b in existing_bookings:
        if has_time_overlap(start_t, end_t, b["start_time"], b["end_time"]):
            conflicts.append(
                f"與借用單 #{b['id']}（{str(b['start_time'])[:5]} - {str(b['end_time'])[:5]}，狀態：{b['status']}）時段重疊"
            )

    existing_courses = db.execute(
        text(
            """
            SELECT id, course_code, course_name, start_time, end_time
            FROM courses
            WHERE classroom_id = :cid
              AND course_date = :cdate
              AND COALESCE(status, 'confirmed') = 'confirmed'
            """
        ),
        {"cid": classroom_id, "cdate": target_date},
    ).mappings().all()

    for course in existing_courses:
        if has_time_overlap(start_t, end_t, course["start_time"], course["end_time"]):
            course_label = " ".join(part for part in (course["course_code"], course["course_name"]) if part)
            conflicts.append(
                f"與已核定課程「{course_label}」（{str(course['start_time'])[:5]} - {str(course['end_time'])[:5]}）排課時段衝突"
            )

    return conflicts


def is_booking_inactive_for_stock(booking_date: date, end_time: time, status: str) -> bool:
    normalized = str(status or "").lower()
    if normalized in ("returned", "completed", "rejected", "cancelled", "expired", "no_show", "overdue_unclaimed"):
        return True
    d_val = _as_date(booking_date)
    t_val = _as_time(end_time)
    if normalized in ("pending", "approved") and d_val is not None and t_val is not None:
        return datetime.combine(d_val, t_val) <= current_taiwan_naive()
    return False


def check_equipment_availability(
    db: Session,
    target_date: date,
    start_t: time,
    end_t: time,
    merged_items: dict[int, int],
    exclude_booking_id: Optional[int] = None,
) -> None:
    if not merged_items:
        return
    sync_expired_bookings(db)

    sql = """
        SELECT b.id, b.booking_date, b.start_time, b.end_time, b.status, bi.item_id, bi.quantity
        FROM bookings b
        JOIN booking_items bi ON bi.booking_id = b.id
        WHERE b.returned_at IS NULL
          AND bi.item_id IN :item_ids
          AND (
            (b.booking_date = :bdate AND b.status IN ('pending', 'approved', 'borrowed', 'checked_out'))
            OR (b.booking_date < :bdate AND b.status IN ('borrowed', 'checked_out'))
          )
    """
    params: dict = {
        "bdate": target_date,
        "item_ids": list(merged_items.keys()),
    }
    if exclude_booking_id is not None:
        sql += " AND b.id != :exclude_id"
        params["exclude_id"] = exclude_booking_id

    stmt = text(sql).bindparams(bindparam("item_ids", expanding=True))
    overlapping_rows = db.execute(stmt, params).mappings().all()

    reserved_qty: dict[int, int] = {}
    for row in overlapping_rows:
        if is_booking_inactive_for_stock(row["booking_date"], row["end_time"], row["status"]):
            continue
        row_date = _as_date(row["booking_date"])
        if row_date < target_date or has_time_overlap(start_t, end_t, row["start_time"], row["end_time"]):
            iid = row["item_id"]
            reserved_qty[iid] = reserved_qty.get(iid, 0) + int(row["quantity"] or 0)

    for item_id, req_qty in merged_items.items():
        eq = db.execute(
            text("SELECT id, name, total_stock FROM equipment_items WHERE id = :iid"),
            {"iid": item_id},
        ).mappings().first()
        if not eq:
            raise HTTPException(status_code=404, detail=f"物品 ID {item_id} 不存在")

        already_used = reserved_qty.get(item_id, 0)
        available_stock = max(eq["total_stock"] - already_used, 0)
        if req_qty > available_stock:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"「{eq['name']}」在所選時段剩餘可借數量為 {available_stock}（總庫存 {eq['total_stock']}，已占用 {already_used}），"
                    f"本次申請 {req_qty} 超過可用量"
                ),
            )


def attach_items_to_bookings(db: Session, booking_ids: List[int]) -> dict[int, list[dict]]:
    if not booking_ids:
        return {}
    rows = db.execute(
        text(
            """
            SELECT bi.booking_id, bi.item_id, ei.name AS item_name, bi.quantity
            FROM booking_items bi
            JOIN equipment_items ei ON ei.id = bi.item_id
            WHERE bi.booking_id IN :bids
            """
        ).bindparams(bindparam("bids", expanding=True)),
        {"bids": booking_ids},
    ).mappings().all()

    result: dict[int, list[dict]] = {bid: [] for bid in booking_ids}
    for r in rows:
        result[r["booking_id"]].append(
            {
                "item_id": r["item_id"],
                "item_name": r["item_name"],
                "quantity": r["quantity"],
            }
        )
    return result


@router.get("/availability")
def get_classroom_availability(
    booking_date: date = Query(...),
    start_time: time = Query(...),
    end_time: time = Query(...),
    _user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if start_time >= end_time:
        raise HTTPException(status_code=400, detail="結束時間必須晚於開始時間")

    booking_rows = db.execute(
        text(
            """
            SELECT DISTINCT classroom_id
            FROM bookings
            WHERE booking_date = :bdate
              AND status IN ('pending', 'approved', 'borrowed', 'checked_out')
              AND start_time < :etime
              AND end_time > :stime
            """
        ),
        {"bdate": booking_date, "stime": start_time, "etime": end_time},
    ).fetchall()

    course_rows = db.execute(
        text(
            """
            SELECT DISTINCT classroom_id
            FROM courses
            WHERE course_date = :bdate
              AND status = 'confirmed'
              AND classroom_id IS NOT NULL
              AND start_time < :etime
              AND end_time > :stime
            """
        ),
        {"bdate": booking_date, "stime": start_time, "etime": end_time},
    ).fetchall()

    occupied_ids = sorted(
        {
            int(row[0])
            for row in [*booking_rows, *course_rows]
            if row[0] is not None
        }
    )
    return {"occupied_classroom_ids": occupied_ids}


@router.get("/classrooms")
def list_classrooms_for_booking(
    _user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        text(
            """
            SELECT id, room_code, name, floor, capacity, equipment_desc
            FROM classrooms
            """
        )
    ).mappings().all()
    official_rows = [dict(r) for r in rows]
    official_rows.sort(key=lambda r: classroom_sort_key(r["room_code"], r["floor"]))
    return official_rows


@router.get("/equipment")
def list_equipment_items(
    booking_date: Optional[date] = Query(default=None, description="查詢日期 (預設今天)"),
    start_time: Optional[time] = Query(default=None, description="開始時間 (選填)"),
    end_time: Optional[time] = Query(default=None, description="結束時間 (選填)"),
    _user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sync_expired_bookings(db)
    target_date = booking_date or datetime.now(ZoneInfo("Asia/Taipei")).date()
    items = db.execute(
        text("SELECT id, name, total_stock FROM equipment_items ORDER BY id ASC")
    ).mappings().all()

    booking_rows = db.execute(
        text(
            """
            SELECT b.booking_date, b.start_time, b.end_time, b.status, bi.item_id, bi.quantity
            FROM bookings b
            JOIN booking_items bi ON bi.booking_id = b.id
            WHERE b.returned_at IS NULL
              AND (
                (b.booking_date = :bdate AND b.status IN ('pending', 'approved', 'borrowed', 'checked_out'))
                OR (b.booking_date < :bdate AND b.status IN ('borrowed', 'checked_out'))
              )
            """
        ),
        {"bdate": target_date},
    ).mappings().all()

    filter_by_time = start_time is not None and end_time is not None and start_time < end_time
    occupied_map: dict[int, int] = {}
    for row in booking_rows:
        if is_booking_inactive_for_stock(row["booking_date"], row["end_time"], row["status"]):
            continue
        if row["booking_date"] == target_date and filter_by_time:
            if not has_time_overlap(start_time, end_time, row["start_time"], row["end_time"]):
                continue
        iid = row["item_id"]
        occupied_map[iid] = occupied_map.get(iid, 0) + int(row["quantity"] or 0)

    result = []
    for eq in items:
        total_stock = max(int(eq["total_stock"] or 0), 0)
        occupied_qty = max(int(occupied_map.get(eq["id"], 0)), 0)
        available_stock = max(total_stock - occupied_qty, 0)
        result.append(
            {
                "id": eq["id"],
                "name": eq["name"],
                "total_stock": total_stock,
                "occupied_qty": occupied_qty,
                "available_stock": available_stock,
                "booking_date": target_date.isoformat(),
            }
        )
    return result


@router.get("/courses")
def list_courses_for_booking(
    _user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        rows = db.execute(
            text(
                """
                SELECT id, course_code, course_name, course_date, start_time, end_time
                FROM courses
                WHERE COALESCE(status, 'confirmed') != 'cancelled'
                ORDER BY course_date DESC, start_time ASC
                """
            )
        ).mappings().all()
        return [dict(r) for r in rows]
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"讀取課程清單失敗：{e}")


@router.get("/weekly")
def get_weekly_schedule(
    classroom_id: int = Query(..., description="空間/教室 ID"),
    week_start: date = Query(..., description="該週週一日期 (YYYY-MM-DD)"),
    approved_only: bool = Query(default=False, description="僅回傳已核准空間借用與已核定課程"),
    _user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    room = db.execute(
        text("SELECT id, room_code, name, floor, capacity FROM classrooms WHERE id = :cid"),
        {"cid": classroom_id},
    ).mappings().first()
    if not room:
        raise HTTPException(status_code=404, detail="找不到指定的空間/教室")

    monday = week_start - timedelta(days=week_start.weekday())
    sunday = monday + timedelta(days=6)

    booking_status_clause = (
        "AND b.status = 'approved'"
        if approved_only
        else "AND b.status NOT IN ('rejected', 'cancelled')"
    )
    booking_rows = db.execute(
        text(
            f"""
            SELECT b.id, b.user_id, b.booking_date, b.start_time, b.end_time, b.purpose,
                   b.status, b.admin_comment, u.name AS borrower_name, u.username AS borrower_no
            FROM bookings b
            JOIN users u ON u.id = b.user_id
            WHERE b.classroom_id = :cid
              AND b.booking_date BETWEEN :start_d AND :end_d
              {booking_status_clause}
            ORDER BY b.booking_date ASC, b.start_time ASC
            """
        ),
        {"cid": classroom_id, "start_d": monday, "end_d": sunday},
    ).mappings().all()

    items_map = attach_items_to_bookings(db, [r["id"] for r in booking_rows])

    course_rows = []
    course_status_clause = "AND c.status = 'confirmed'" if approved_only else ""
    try:
        course_rows = db.execute(
            text(
                f"""
                SELECT c.id, c.teacher_id, c.course_code, c.course_name, c.course_date,
                       c.start_time, c.end_time, c.status, u.name AS teacher_name
                FROM courses c
                LEFT JOIN users u ON u.id = c.teacher_id
                WHERE c.classroom_id = :cid
                  AND c.course_date BETWEEN :start_d AND :end_d
                  {course_status_clause}
                ORDER BY c.course_date ASC, c.start_time ASC
                """
            ),
            {"cid": classroom_id, "start_d": monday, "end_d": sunday},
        ).mappings().all()
    except Exception:
        db.rollback()

    is_admin = _user.role == "admin"
    days = []
    for i in range(7):
        day_date = monday + timedelta(days=i)
        day_bookings = []
        for b in booking_rows:
            if b["booking_date"] == day_date:
                is_own_booking = b["user_id"] == _user.id
                can_view_details = is_admin or is_own_booking
                day_bookings.append(
                    {
                        "id": b["id"],
                        "type": "booking",
                        "start_time": str(b["start_time"])[:5],
                        "end_time": str(b["end_time"])[:5],
                        "status": b["status"],
                        "borrower_name": b["borrower_name"] if can_view_details else "",
                        "borrower_no": b["borrower_no"] if can_view_details else "",
                        "purpose": b["purpose"] if can_view_details else "",
                        "items": items_map.get(b["id"], []) if can_view_details else [],
                    }
                )

        day_courses = []
        for c in course_rows:
            if c["course_date"] == day_date:
                is_own_course = c["teacher_id"] == _user.id
                if not is_admin and c["status"] != "confirmed" and not is_own_course:
                    continue
                day_courses.append(
                    {
                        "id": c["id"],
                        "type": "course",
                        "start_time": str(c["start_time"])[:5],
                        "end_time": str(c["end_time"])[:5],
                        "course_code": c["course_code"],
                        "course_name": c["course_name"],
                        "teacher_name": (c["teacher_name"] or "未指派") if (is_admin or is_own_course) else "",
                        "status": c["status"],
                    }
                )

        days.append(
            {
                "date": day_date.isoformat(),
                "weekday": i + 1,
                "bookings": day_bookings,
                "courses": day_courses,
            }
        )

    return {
        "classroom": dict(room),
        "week_start": monday.isoformat(),
        "week_end": sunday.isoformat(),
        "days": days,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreateRequest,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.end_time <= payload.start_time:
        raise HTTPException(status_code=400, detail="結束時間必須晚於開始時間")

    purpose_text = (payload.purpose or "").strip()
    note_text = (payload.note or "").strip() or None
    if user.role == "admin":
        if len(purpose_text) < 2 and not note_text:
            raise HTTPException(status_code=400, detail="請至少填寫借用事由或備註內容")
        if not purpose_text:
            purpose_text = "管理員預約"
    else:
        if len(purpose_text) < 2:
            raise HTTPException(status_code=400, detail="請選擇課程或輸入至少 2 個字的借用事由")
        note_text = None

    taipei_tz = ZoneInfo("Asia/Taipei")
    taipei_now = datetime.now(taipei_tz)
    booking_start_dt = datetime.combine(payload.booking_date, payload.start_time, tzinfo=taipei_tz)
    booking_end_dt = datetime.combine(payload.booking_date, payload.end_time, tzinfo=taipei_tz)
    if booking_end_dt <= taipei_now:
        raise HTTPException(status_code=400, detail="所選時段已過，請選擇之後的日期或時段。")
    if booking_start_dt < taipei_now < booking_end_dt:
        raise HTTPException(status_code=400, detail="開始時間已過，請將開始時間向後調整。")

    room = db.execute(
        text("SELECT id, room_code, name FROM classrooms WHERE id = :cid"),
        {"cid": payload.classroom_id},
    ).mappings().first()
    if not room:
        raise HTTPException(status_code=404, detail="所選空間/教室不存在")

    merged_items: dict[int, int] = {}
    for item in payload.items:
        eq = db.execute(
            text("SELECT id, name, total_stock FROM equipment_items WHERE id = :iid"),
            {"iid": item.item_id},
        ).mappings().first()
        if not eq:
            raise HTTPException(status_code=404, detail=f"物品 ID {item.item_id} 不存在")
        new_qty = merged_items.get(item.item_id, 0) + item.quantity
        if new_qty > eq["total_stock"]:
            raise HTTPException(
                status_code=400,
                detail=f"「{eq['name']}」借用數量（{new_qty}）超過總庫存（{eq['total_stock']}）",
            )
        merged_items[item.item_id] = new_qty

    check_equipment_availability(
        db=db,
        target_date=payload.booking_date,
        start_t=payload.start_time,
        end_t=payload.end_time,
        merged_items=merged_items,
    )

    conflicts = check_classroom_conflicts(
        db=db,
        classroom_id=payload.classroom_id,
        target_date=payload.booking_date,
        start_t=payload.start_time,
        end_t=payload.end_time,
    )
    if conflicts:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "該教室於此時段已有課程或已核准的借用紀錄，請更換時段或教室",
                "conflicts": conflicts,
            },
        )

    created = db.execute(
        text(
            """
            INSERT INTO bookings (
                user_id, classroom_id, booking_date, start_time, end_time, purpose, note, status, created_at
            )
            VALUES (
                :uid, :cid, :bdate, :stime, :etime, :purpose, :note, 'pending', :created_at
            )
            RETURNING id, user_id, classroom_id, booking_date, start_time, end_time,
                      purpose, note, status, admin_comment, review_status, reviewed_at,
                      review_note, reject_reason, cancel_reason, checked_out_at,
                      returned_at, created_at
            """
        ),
        {
            "uid": user.id,
            "cid": payload.classroom_id,
            "bdate": payload.booking_date,
            "stime": payload.start_time,
            "etime": payload.end_time,
            "purpose": purpose_text,
            "note": note_text,
            "created_at": datetime.now(timezone.utc),
        },
    ).mappings().first()

    for item_id, qty in merged_items.items():
        db.execute(
            text(
                """
                INSERT INTO booking_items (booking_id, item_id, quantity)
                VALUES (:bid, :iid, :qty)
                """
            ),
            {"bid": created["id"], "iid": item_id, "qty": qty},
        )

    booking_code = f"BK-{payload.booking_date.strftime('%Y%m%d')}-{created['id']:04d}"
    db.execute(
        text("UPDATE bookings SET booking_code = :bcode WHERE id = :bid"),
        {"bcode": booking_code, "bid": created["id"]},
    )

    db.commit()

    items_map = attach_items_to_bookings(db, [created["id"]])
    result = dict(created)
    result["booking_code"] = booking_code
    result["room_code"] = room["room_code"]
    result["room_name"] = room["name"]
    result["borrower_name"] = user.name
    result["items"] = items_map.get(created["id"], [])
    return result


@router.get("")
def list_bookings(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    classroom_id: Optional[int] = Query(default=None),
    booking_code: Optional[str] = Query(default=None),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sync_expired_bookings(db)
    conditions = []
    params: dict = {}

    if user.role != "admin":
        conditions.append("b.user_id = :uid")
        params["uid"] = user.id

    if status_filter:
        conditions.append("b.status = :st")
        params["st"] = status_filter

    if classroom_id:
        conditions.append("b.classroom_id = :cid")
        params["cid"] = classroom_id

    if booking_code and booking_code.strip():
        conditions.append("LOWER(COALESCE(b.booking_code, '')) LIKE :bcode")
        params["bcode"] = f"%{booking_code.strip().lower()}%"

    where_sql = ("WHERE " + " AND ".join(conditions)) if conditions else ""

    rows = db.execute(
        text(
            f"""
            SELECT b.id, b.booking_code, b.user_id, u.name AS borrower_name, u.username AS borrower_no,
                   b.classroom_id, c.room_code, c.name AS room_name,
                   b.booking_date, b.start_time, b.end_time, b.purpose, b.note,
                   b.status, b.admin_comment, b.review_status, b.reviewed_at,
                   b.review_note, b.reject_reason, b.cancel_reason,
                   b.checked_out_at, b.returned_at, b.created_at
            FROM bookings b
            JOIN users u ON u.id = b.user_id
            JOIN classrooms c ON c.id = b.classroom_id
            {where_sql}
            ORDER BY b.created_at DESC, b.id DESC
            """
        ),
        params,
    ).mappings().all()

    items_map = attach_items_to_bookings(db, [r["id"] for r in rows])
    output = []
    for r in rows:
        d = dict(r)
        if not d.get("booking_code") and d.get("id") is not None:
            bdate = d.get("booking_date")
            date_part = bdate.strftime("%Y%m%d") if hasattr(bdate, "strftime") else str(bdate or "").replace("-", "")[:8]
            d["booking_code"] = f"BK-{date_part or '00000000'}-{int(d['id']):04d}"
        if is_booking_no_show(d.get("booking_date"), d.get("end_time"), d.get("status")):
            d["status"] = "no_show"
        elif str(d.get("status") or "").lower() == "checked_out":
            d["status"] = "borrowed"
        d["items"] = items_map.get(r["id"], [])
        output.append(serialize_booking_record(d))
    return output


@router.patch("/{booking_id}/review")
def review_booking(
    booking_id: int,
    payload: ReviewRequest,
    _admin: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    booking = db.execute(
        text("SELECT * FROM bookings WHERE id = :bid"),
        {"bid": booking_id},
    ).mappings().first()
    if not booking:
        raise HTTPException(status_code=404, detail="找不到該筆借用紀錄")

    if payload.action in {"approve", "reject"} and booking["status"] != "pending":
        raise HTTPException(
            status_code=400,
            detail=f"目前狀態為「{booking['status']}」，僅待審核（pending）狀態可進行審核",
        )

    if payload.action == "cancel" and booking["status"] not in {"pending", "approved"}:
        raise HTTPException(
            status_code=400,
            detail=f"目前狀態為「{booking['status']}」，僅待審核或已核准的借用單可取消",
        )

    new_status = {
        "approve": "approved",
        "reject": "rejected",
        "cancel": "cancelled",
    }[payload.action]

    if new_status == "approved":
        conflicts = check_classroom_conflicts(
            db=db,
            classroom_id=booking["classroom_id"],
            target_date=booking["booking_date"],
            start_t=booking["start_time"],
            end_t=booking["end_time"],
            exclude_booking_id=booking_id,
        )
        if conflicts:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "無法核准：該教室於此時段已有課程或已核准的借用紀錄，請更換時段或教室",
                    "conflicts": conflicts,
                },
            )

        req_rows = db.execute(
            text("SELECT item_id, quantity FROM booking_items WHERE booking_id = :bid"),
            {"bid": booking_id},
        ).mappings().all()
        merged_items = {r["item_id"]: r["quantity"] for r in req_rows}
        check_equipment_availability(
            db=db,
            target_date=booking["booking_date"],
            start_t=booking["start_time"],
            end_t=booking["end_time"],
            merged_items=merged_items,
            exclude_booking_id=booking_id,
        )

    updated = db.execute(
        text(
            """
            UPDATE bookings
            SET status = CAST(:new_status AS varchar),
                admin_comment = :comment,
                review_status = CAST(:new_status AS text),
                reviewed_at = :reviewed_at,
                review_note = :comment,
                reject_reason = :reject_reason,
                cancel_reason = :cancel_reason
            WHERE id = :bid
            RETURNING *
            """
        ),
        {
            "new_status": new_status,
            "comment": payload.admin_comment.strip() if payload.admin_comment else None,
            "reviewed_at": datetime.now(timezone.utc),
            "reject_reason": payload.admin_comment.strip() if payload.action == "reject" else None,
            "cancel_reason": payload.admin_comment.strip() if payload.action == "cancel" else None,
            "bid": booking_id,
        },
    ).mappings().first()

    db.commit()
    return serialize_booking_record(dict(updated))


@router.patch("/{booking_id}/handover")
def handover_booking(
    booking_id: int,
    payload: HandoverRequest,
    _admin: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    booking = db.execute(
        text("SELECT * FROM bookings WHERE id = :bid"),
        {"bid": booking_id},
    ).mappings().first()
    if not booking:
        raise HTTPException(status_code=404, detail="找不到該筆借用紀錄")

    now_ts = datetime.now(timezone.utc)

    if payload.action == "checkout":
        if booking["status"] != "approved":
            raise HTTPException(
                status_code=400,
                detail="僅「已核准・待領用（approved）」的借用單可確認領出",
            )
        if is_booking_no_show(booking["booking_date"], booking["end_time"], booking["status"]):
            raise HTTPException(
                status_code=400,
                detail="此預約已超過結束時間（逾期未領用），無法再辦理領出",
            )
        updated = db.execute(
            text(
                """
                UPDATE bookings
                SET status = 'borrowed',
                    checked_out_at = :now_ts
                WHERE id = :bid
                RETURNING *
                """
            ),
            {"now_ts": now_ts, "bid": booking_id},
        ).mappings().first()
    else:
        if booking["status"] not in ("borrowed", "checked_out"):
            raise HTTPException(
                status_code=400,
                detail="僅「借用中（borrowed）」的借用單可確認歸還",
            )
        updated = db.execute(
            text(
                """
                UPDATE bookings
                SET status = 'returned',
                    checked_out_at = COALESCE(checked_out_at, :now_ts),
                    returned_at = :now_ts
                WHERE id = :bid
                RETURNING *
                """
            ),
            {"now_ts": now_ts, "bid": booking_id},
        ).mappings().first()

    db.commit()
    return serialize_booking_record(dict(updated))


@router.patch("/{booking_id}/cancel")
def cancel_booking(
    booking_id: int,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.execute(
        text("SELECT * FROM bookings WHERE id = :bid"),
        {"bid": booking_id},
    ).mappings().first()
    if not booking:
        raise HTTPException(status_code=404, detail="找不到該筆借用紀錄")

    if user.role != "admin" and booking["user_id"] != user.id:
        raise HTTPException(status_code=403, detail="僅能取消本人的借用申請")

    allowed_statuses = {"pending", "approved"} if user.role == "admin" else {"pending"}
    if booking["status"] not in allowed_statuses:
        detail_msg = (
            f"目前狀態為「{booking['status']}」，僅待審核或已核准的借用單可取消"
            if user.role == "admin"
            else "僅能取消本人尚未審核的借用申請"
        )
        raise HTTPException(status_code=400, detail=detail_msg)

    updated = db.execute(
        text(
            """
            UPDATE bookings
            SET status = 'cancelled',
                review_status = 'cancelled',
                reviewed_at = COALESCE(reviewed_at, :now_ts)
            WHERE id = :bid
            RETURNING *
            """
        ),
        {"now_ts": datetime.now(timezone.utc), "bid": booking_id},
    ).mappings().first()

    db.commit()
    return serialize_booking_record(dict(updated))


@router.delete("/{booking_id}")
def delete_booking(
    booking_id: int,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = db.execute(
        text("SELECT id, user_id, status FROM bookings WHERE id = :bid"),
        {"bid": booking_id},
    ).mappings().first()
    if not booking:
        raise HTTPException(status_code=404, detail="找不到該筆借用紀錄")

    if user.role != "admin":
        if booking["user_id"] != user.id or booking["status"] != "pending":
            raise HTTPException(status_code=403, detail="僅能刪除本人尚未審核的借用申請")

    db.execute(text("DELETE FROM booking_items WHERE booking_id = :bid"), {"bid": booking_id})
    db.execute(text("DELETE FROM bookings WHERE id = :bid"), {"bid": booking_id})
    db.commit()
    return {"message": "已刪除待審核借用申請", "id": booking_id}

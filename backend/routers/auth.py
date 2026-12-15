import base64
import binascii
import hashlib
import hmac
import json
import re
import time
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from sqlmodel import Session, select
from sqlalchemy import text
from passlib.context import CryptContext
from backend.database import get_session
from backend.models import User

router = APIRouter(prefix="/api/auth", tags=["Auth 帳號驗證"])
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto", bcrypt__rounds=10)
ACCESS_TOKEN_TTL_SECONDS = 8 * 60 * 60
EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def create_access_token(user_id: int, password_hash: str) -> str:
    payload = json.dumps(
        {"sub": user_id, "exp": int(time.time()) + ACCESS_TOKEN_TTL_SECONDS},
        separators=(",", ":"),
    ).encode()
    payload_segment = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    signature = hmac.new(
        password_hash.encode(),
        payload_segment.encode(),
        hashlib.sha256,
    ).hexdigest()
    return f"{payload_segment}.{signature}"


def get_authenticated_user(
    authorization: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="請先登入帳號")

    token = authorization.removeprefix("Bearer ").strip()
    try:
        payload_segment, signature = token.split(".", 1)
        padding = "=" * (-len(payload_segment) % 4)
        payload = json.loads(base64.urlsafe_b64decode(payload_segment + padding))
        user_id = payload.get("sub")
        expires_at = payload.get("exp")
    except (ValueError, TypeError, binascii.Error):
        raise HTTPException(status_code=401, detail="登入憑證無效")

    if (
        isinstance(user_id, bool)
        or not isinstance(user_id, int)
        or not isinstance(expires_at, int)
        or expires_at <= int(time.time())
    ):
        raise HTTPException(status_code=401, detail="登入憑證無效或已過期")

    user = session.get(User, user_id)
    if user is None or user.status != "active":
        raise HTTPException(status_code=401, detail="帳號尚未啟用或登入憑證無效")

    expected_signature = hmac.new(
        user.password_hash.encode(),
        payload_segment.encode(),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(signature, expected_signature):
        raise HTTPException(status_code=401, detail="登入憑證無效")
    return user


def require_admin_account(
    user: User = Depends(get_authenticated_user),
) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="僅系統管理員可執行此操作")
    return user

class RegisterRequest(BaseModel):
    username: str
    password: str = Field(min_length=8)
    name: str
    email: str
    role: Literal["student", "teacher"] = "student"

class LoginRequest(BaseModel):
    username: str
    password: str = Field(min_length=8)


class ChangePasswordRequest(BaseModel):
    old_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8)


class UpdateUserStatusRequest(BaseModel):
    status: Literal["active", "suspended"]

@router.post("/register")
def register(req: RegisterRequest, session: Session = Depends(get_session)):
    username = req.username.strip()
    name = req.name.strip()
    email = req.email.strip().lower()

    if not username:
        raise HTTPException(status_code=400, detail="請輸入學號 / 教職員編號")
    if not EMAIL_REGEX.match(email):
        raise HTTPException(status_code=400, detail="電子信箱格式不正確，必須包含 @ 與有效網域")

    existing = session.exec(select(User).where(User.username == username)).first()
    if existing and existing.status != "rejected":
        raise HTTPException(status_code=400, detail="此帳號已被註冊")
    existing_email = session.exec(select(User).where(User.email == email)).first()
    if existing_email and existing_email.status != "rejected" and (not existing or existing_email.id != existing.id):
        raise HTTPException(status_code=400, detail="此電子信箱已被註冊")

    reapply_target = existing or existing_email
    if reapply_target is not None:
        if existing and existing_email and existing_email.id != existing.id:
            session.delete(existing_email)
        reapply_target.username = username
        reapply_target.password_hash = pwd_context.hash(req.password)
        reapply_target.name = name
        reapply_target.email = email
        reapply_target.role = req.role
        reapply_target.status = "pending"
        session.add(reapply_target)
        session.commit()
        session.refresh(reapply_target)
        return {"message": "註冊申請已重新送出，請等待管理員審核", "user_id": reapply_target.id}

    new_user = User(
        username=username,
        password_hash=pwd_context.hash(req.password),
        name=name,
        email=email,
        role=req.role,
        status="pending"
    )
    session.add(new_user)
    session.commit()
    session.refresh(new_user)
    return {"message": "註冊成功，請等待管理員審核", "user_id": new_user.id}

@router.post("/login")
def login(req: LoginRequest, session: Session = Depends(get_session)):
    user = session.exec(
        select(
            User.id,
            User.username,
            User.name,
            User.role,
            User.status,
            User.password_hash,
        ).where(User.username == req.username)
    ).first()
    if not user or not pwd_context.verify(req.password, user.password_hash):
        raise HTTPException(status_code=401, detail="帳號或密碼錯誤")
    if user.status not in {"active", "approved"}:
        if user.status == "pending":
            detail = "管理員正在驗證中，請耐心等候審核通過後再登入。"
        elif user.status == "rejected":
            detail = "您的帳號申請已被退回，請重新註冊。"
        elif user.status == "suspended":
            detail = "此帳號已停用／凍結，請聯絡管理員"
        else:
            detail = f"帳號目前狀態為 {user.status}，尚未啟用"
        raise HTTPException(status_code=403, detail=detail)
    
    return {
        "message": "登入成功",
        "access_token": create_access_token(user.id, user.password_hash),
        "token_type": "bearer",
        "user": {"id": user.id, "username": user.username, "name": user.name, "role": user.role}
    }


@router.post("/change-password")
def change_password(
    req: ChangePasswordRequest,
    current_user: User = Depends(get_authenticated_user),
    session: Session = Depends(get_session),
):
    if not pwd_context.verify(req.old_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="原密碼不正確")

    current_user.password_hash = pwd_context.hash(req.new_password)
    session.add(current_user)
    session.commit()
    session.refresh(current_user)
    return {
        "message": "密碼已更新",
        "access_token": create_access_token(current_user.id, current_user.password_hash),
        "token_type": "bearer",
    }


@router.get("/users")
def list_users(
    status_filter: Literal["pending", "active", "suspended", "rejected", "all"] = Query(
        default="pending",
        alias="status",
    ),
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    statement = select(User).order_by(User.created_at, User.id)
    if status_filter != "all":
        statement = statement.where(User.status == status_filter)

    return [
        {
            "id": user.id,
            "username": user.username,
            "name": user.name,
            "email": user.email,
            "role": user.role,
            "status": user.status,
            "created_at": user.created_at,
        }
        for user in session.exec(statement).all()
    ]


@router.patch("/users/{user_id}/approve")
def approve_user(
    user_id: int,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="找不到此帳號")
    if user.status not in {"pending", "active"}:
        raise HTTPException(
            status_code=409,
            detail=f"帳號目前狀態為 {user.status}，無法直接核准",
        )
    if user.status == "pending":
        user.status = "active"
        session.add(user)
        session.commit()
        session.refresh(user)

    return {"message": "帳號已核准", "user_id": user.id, "status": user.status}


@router.patch("/users/{user_id}/reject")
def reject_user(
    user_id: int,
    _admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="找不到此帳號")
    if user.role == "admin":
        raise HTTPException(status_code=400, detail="無法退回管理員帳號")
    user.status = "rejected"
    session.add(user)
    session.commit()
    session.refresh(user)
    return {"message": "已退回帳號申請", "user_id": user.id, "status": user.status}


@router.patch("/users/{user_id}/status")
def update_user_status(
    user_id: int,
    req: UpdateUserStatusRequest,
    admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="找不到此帳號")
    if user.id == admin.id and req.status != "active":
        raise HTTPException(status_code=400, detail="無法停用目前登入中的管理員帳號")

    user.status = req.status
    session.add(user)
    session.commit()
    session.refresh(user)
    msg = "帳號已恢復啟用" if req.status == "active" else "帳號已停用／凍結"
    return {"message": msg, "user_id": user.id, "status": user.status}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    admin: User = Depends(require_admin_account),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="找不到此帳號")
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="無法刪除目前登入中的管理員帳號")

    try:
        session.execute(
            text(
                """
                DELETE FROM booking_items
                WHERE booking_id IN (SELECT id FROM bookings WHERE user_id = :uid)
                """
            ),
            {"uid": user_id},
        )
        session.execute(text("DELETE FROM bookings WHERE user_id = :uid"), {"uid": user_id})
        session.execute(text("DELETE FROM courses WHERE teacher_id = :uid"), {"uid": user_id})
        session.delete(user)
        session.commit()
    except Exception as e:
        session.rollback()
        raise HTTPException(status_code=500, detail=f"刪除帳號失敗：{e}")

    return {"message": f"已刪除帳號 {user.name}（{user.username}）", "user_id": user_id}
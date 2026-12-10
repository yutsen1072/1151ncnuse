from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import get_db
from routers import booking

app = FastAPI(title="管院空間與物品預約借用模組 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(booking.router, prefix="/api")


class LoginRequest(BaseModel):
    username: str
    password: str


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    username = payload.username.strip()
    password = payload.password

    try:
        row = db.execute(
            text(
                """
                SELECT id, username, name, role, status
                FROM users
                WHERE username = :username
                """
            ),
            {"username": username},
        ).mappings().first()
    except Exception:
        db.rollback()
        row = None

    if row:
        if row["status"] and row["status"] != "active":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="帳號尚未啟用",
            )
        if not password:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="請輸入密碼",
            )
        user_data = {
            "id": row["id"],
            "username": row["username"],
            "name": row["name"],
            "role": row["role"],
        }
        return {
            "access_token": f"dev-token-{row['id']}",
            "token_type": "bearer",
            "user": user_data,
        }

    if username == "113251007" and password == "forever0530":
        user_data = {
            "id": 1,
            "username": "113251007",
            "name": "測試使用者",
            "role": "user",
        }
        return {
            "access_token": "dev-token-113251007",
            "token_type": "bearer",
            "user": user_data,
        }

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="帳號或密碼錯誤",
    )


@app.get("/")
def root():
    return {"message": "Booking module backend is running"}
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from contextlib import asynccontextmanager
import logging
import traceback

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session, select

from backend.classrooms_seed import OFFICIAL_ROOM_SET, classroom_sort_key, sync_official_classrooms
from backend.database import ensure_booking_review_columns, get_session
from backend.models import Classroom, User
from backend.routers import auth, booking, bookings, schedule


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        ensure_booking_review_columns()
        sync_official_classrooms()
    except Exception as e:
        logger.exception("Startup DB initialization failed (non-fatal): %s", e)
        print(f"[startup] DB initialization failed (non-fatal): {e}")
        traceback.print_exc()
    yield


app = FastAPI(title="管院空間與排課整合系統 API", lifespan=lifespan)


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    traceback.print_exception(type(exc), exc, exc.__traceback__)
    return JSONResponse(
        status_code=500,
        content={"detail": f"{type(exc).__name__}: {exc}"},
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 掛載帳號驗證、空間預約借用與志願排課模組
app.include_router(auth.router)
app.include_router(booking.router, prefix="/api")
app.include_router(bookings.router)
app.include_router(schedule.router)


# 提供下拉選單所需的老師與教室基本清單
@app.get("/api/options")
def get_form_options(session: Session = Depends(get_session)):
    teachers = session.exec(select(User).where(User.role == "teacher")).all()
    classrooms = [
        c for c in session.exec(select(Classroom)).all()
        if c.room_code in OFFICIAL_ROOM_SET
    ]
    classrooms.sort(key=lambda c: classroom_sort_key(c.room_code, c.floor))
    return {
        "teachers": [{"id": t.id, "name": t.name, "username": t.username} for t in teachers],
        "classrooms": [
            {
                "id": c.id,
                "room_code": c.room_code,
                "name": c.name,
                "floor": c.floor,
                "capacity": c.capacity,
            }
            for c in classrooms
        ],
    }


FRONTEND_DIR = ROOT_DIR / "frontend"
ASSETS_DIR = ROOT_DIR / "assets"

if ASSETS_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")

if FRONTEND_DIR.is_dir():
    @app.get("/", include_in_schema=False)
    def serve_frontend_index():
        return FileResponse(str(FRONTEND_DIR / "index.html"))

    app.mount("/frontend", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend-root")
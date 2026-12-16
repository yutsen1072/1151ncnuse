from contextlib import asynccontextmanager
import logging
import sys
import traceback
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlmodel import Session, select

project_root = str(Path(__file__).resolve().parent.parent)
if project_root not in sys.path:
    sys.path.insert(0, project_root)

from backend.classrooms_seed import classroom_sort_key, sync_official_classrooms
from backend.database import ensure_booking_review_columns, get_session
from backend.models import Classroom, User
from backend.routers import auth, booking, bookings, classrooms, schedule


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
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(booking.router, prefix="/api")
app.include_router(bookings.router)
app.include_router(classrooms.router)
app.include_router(schedule.router)


@app.get("/api/options")
def get_form_options(session: Session = Depends(get_session)):
    teachers = session.exec(select(User).where(User.role == "teacher")).all()
    classrooms = list(session.exec(select(Classroom)).all())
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


@app.get("/")
def root():
    return {"message": "Booking module backend is running"}
from contextlib import asynccontextmanager
import logging
import sys
import traceback
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

project_root = str(Path(__file__).resolve().parent.parent)
if project_root not in sys.path:
    sys.path.insert(0, project_root)

from backend.classrooms_seed import sync_official_classrooms
from backend.database import ensure_booking_review_columns
from backend.routers import auth, booking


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

app.include_router(auth.router)
app.include_router(booking.router, prefix="/api")


@app.get("/")
def root():
    return {"message": "Booking module backend is running"}
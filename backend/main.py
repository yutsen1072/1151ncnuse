import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

project_root = str(Path(__file__).resolve().parent.parent)
if project_root not in sys.path:
    sys.path.insert(0, project_root)

from backend.database import ensure_booking_review_columns
from backend.routers import auth, booking

app = FastAPI(title="管院空間與排課整合系統 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(booking.router, prefix="/api")
app.add_event_handler("startup", ensure_booking_review_columns)


@app.get("/")
def root():
    return {"message": "Booking module backend is running"}
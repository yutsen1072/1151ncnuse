from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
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


@app.get("/")
def root():
    return {"message": "Booking module backend is running"}

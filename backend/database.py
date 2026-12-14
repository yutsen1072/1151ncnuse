import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import inspect, text
from sqlmodel import Session, SQLModel, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

env_path = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=env_path)

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("找不到環境變數 DATABASE_URL，請確認 backend/.env 是否已設定。")

engine = create_engine(
    DATABASE_URL,
    echo=False,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
    pool_recycle=300,
    pool_timeout=30,
)

# 供 schedule 模組 (SQLModel) 使用
def get_session():
    with Session(engine) as session:
        yield session

# 供 booking 模組 (SQLAlchemy) 使用
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_booking_review_columns(database_engine=None):
    target_engine = database_engine or engine
    from backend.models import SemesterSetting
    SQLModel.metadata.create_all(target_engine, tables=[SemesterSetting.__table__])
    inspector = inspect(target_engine)
    if not inspector.has_table("bookings"):
        return
    existing_columns = {column["name"] for column in inspector.get_columns("bookings")}

    columns = {
        "booking_code": "VARCHAR(32) NULL",
        "review_status": "VARCHAR(20) NULL",
        "reviewed_at": "TIMESTAMP NULL",
        "review_note": "TEXT NULL",
        "reject_reason": "TEXT NULL",
        "cancel_reason": "TEXT NULL",
        "checked_out_at": "TIMESTAMP NULL",
        "returned_at": "TIMESTAMP NULL",
    }
    with target_engine.begin() as connection:
        if target_engine.dialect.name == "postgresql":
            for name, column_type in columns.items():
                connection.execute(
                    text(f"ALTER TABLE bookings ADD COLUMN IF NOT EXISTS {name} {column_type}")
                )
            connection.execute(
                text(
                    """
                    UPDATE bookings
                    SET booking_code = 'BK-' || TO_CHAR(COALESCE(booking_date, CURRENT_DATE), 'YYYYMMDD') || '-' || LPAD(id::text, 4, '0')
                    WHERE booking_code IS NULL OR booking_code = ''
                    """
                )
            )
            connection.execute(
                text(
                    """
                    UPDATE semester_settings
                    SET start_date = '2026-09-06'
                    WHERE start_date = '2026-09-07'
                    """
                )
            )
            return

        for name, column_type in columns.items():
            if name not in existing_columns:
                connection.execute(
                    text(f"ALTER TABLE bookings ADD COLUMN {name} {column_type}")
                )
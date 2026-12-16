import os
import threading
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import inspect, text
from sqlalchemy.pool import NullPool
from sqlmodel import Session, SQLModel, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

env_path = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=env_path)

RAW_DATABASE_URL = (os.getenv("DATABASE_URL") or "").strip()
if not RAW_DATABASE_URL:
    raise RuntimeError("找不到環境變數 DATABASE_URL，請確認環境變數或 backend/.env 是否已設定。")

DATABASE_URL = (
    "postgresql://" + RAW_DATABASE_URL[len("postgres://"):]
    if RAW_DATABASE_URL.startswith("postgres://")
    else RAW_DATABASE_URL
)

def _is_psycopg3_driver(url: str) -> bool:
    try:
        from sqlalchemy.engine.url import make_url
        return make_url(url).get_dialect().driver == "psycopg"
    except Exception:
        return url.startswith("postgresql+psycopg://")


is_postgres = DATABASE_URL.startswith("postgresql")
is_local_db = any(host in DATABASE_URL for host in ("localhost", "127.0.0.1"))
is_supabase = "supabase" in DATABASE_URL.lower()
connect_args = {}
if is_postgres and not is_local_db:
    if "sslmode=" not in DATABASE_URL:
        connect_args["sslmode"] = "require"
    if _is_psycopg3_driver(DATABASE_URL):
        connect_args["prepare_threshold"] = None

if os.getenv("VERCEL") or is_supabase:
    engine = create_engine(
        DATABASE_URL,
        echo=False,
        pool_pre_ping=True,
        poolclass=NullPool,
        connect_args=connect_args,
    )
else:
    engine = create_engine(
        DATABASE_URL,
        echo=False,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=10,
        pool_recycle=300,
        pool_timeout=30,
        connect_args=connect_args,
    )

_schema_lock = threading.Lock()
_schema_initialized = False


def ensure_schema_initialized():
    global _schema_initialized
    if _schema_initialized:
        return
    with _schema_lock:
        if _schema_initialized:
            return
        ensure_booking_review_columns()
        _schema_initialized = True


# 供 schedule 模組 (SQLModel) 使用
def get_session():
    ensure_schema_initialized()
    with Session(engine) as session:
        yield session

# 供 booking 模組 (SQLAlchemy) 使用
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    ensure_schema_initialized()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_booking_review_columns(database_engine=None):
    target_engine = database_engine or engine
    from backend.models import CourseChangeNotification, SemesterSetting
    SQLModel.metadata.create_all(
        target_engine,
        tables=[SemesterSetting.__table__, CourseChangeNotification.__table__],
    )
    inspector = inspect(target_engine)
    if not inspector.has_table("bookings"):
        return
    existing_columns = {column["name"] for column in inspector.get_columns("bookings")}

    columns = {
        "booking_code": "VARCHAR(32) NULL",
        "review_status": "VARCHAR(20) NULL",
        "reviewed_at": "TIMESTAMP NULL",
        "review_note": "TEXT NULL",
        "note": "TEXT NULL",
        "reject_reason": "TEXT NULL",
        "cancel_reason": "TEXT NULL",
        "checked_out_at": "TIMESTAMP NULL",
        "returned_at": "TIMESTAMP NULL",
    }
    with target_engine.begin() as connection:
        if target_engine.dialect.name == "postgresql":
            if inspector.has_table("users"):
                connection.execute(
                    text("ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'active'")
                )
            if inspector.has_table("courses"):
                connection.execute(
                    text("ALTER TABLE courses ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'confirmed'")
                )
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
                    ALTER TABLE semester_settings
                    ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT FALSE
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
            connection.execute(
                text(
                    """
                    UPDATE semester_settings
                    SET is_active = TRUE
                    WHERE id = (SELECT MIN(id) FROM semester_settings)
                      AND NOT EXISTS (SELECT 1 FROM semester_settings WHERE is_active = TRUE)
                    """
                )
            )
            return

        for name, column_type in columns.items():
            if name not in existing_columns:
                connection.execute(
                    text(f"ALTER TABLE bookings ADD COLUMN {name} {column_type}")
                )
        if inspector.has_table("semester_settings"):
            sem_cols = {column["name"] for column in inspector.get_columns("semester_settings")}
            if "is_active" not in sem_cols:
                connection.execute(
                    text("ALTER TABLE semester_settings ADD COLUMN is_active BOOLEAN DEFAULT 0")
                )
            connection.execute(
                text(
                    """
                    UPDATE semester_settings
                    SET is_active = 1
                    WHERE id = (SELECT MIN(id) FROM semester_settings)
                      AND NOT EXISTS (SELECT 1 FROM semester_settings WHERE is_active = 1)
                    """
                )
            )
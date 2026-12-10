import os
from pathlib import Path
from dotenv import load_dotenv
from sqlmodel import Session, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

env_path = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=env_path)

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("找不到環境變數 DATABASE_URL，請確認 backend/.env 是否已設定。")

engine = create_engine(DATABASE_URL, echo=False, pool_pre_ping=True)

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
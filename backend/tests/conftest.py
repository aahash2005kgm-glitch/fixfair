import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

# Isolate test database and upload dir before importing app
_TMP_DIR = Path(tempfile.mkdtemp(prefix="fixfair_test_"))
_TEST_DB_PATH = _TMP_DIR / "test_fixfair.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_PATH.as_posix()}"
os.environ["UPLOAD_DIR"] = str(_TMP_DIR / "uploads")
os.environ["SECRET_KEY"] = "test-secret-key-for-pytest-only-123456"
os.environ["COOKIE_SECURE"] = "false"
os.environ["ENABLE_DEMO_MODE"] = "true"
os.environ["VISITOR_SUBMISSION_MAX"] = "100"  # relaxed for general workflow tests; rate-limit test overrides explicitly

from app.config import get_settings

get_settings.cache_clear()

import app.database as app_db
from app.database import Base, get_db
from app.main import app


def _make_engine():
    eng = create_engine(
        os.environ["DATABASE_URL"],
        connect_args={"check_same_thread": False, "timeout": 30},
    )

    @event.listens_for(eng, "connect")
    def _pragmas(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA busy_timeout=15000")
        cur.close()

    return eng


test_engine = _make_engine()
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

# Patch SessionLocal used by WebSocket handlers too
app_db.engine = test_engine
app_db.SessionLocal = TestingSessionLocal

import app.api.ws as ws_mod
ws_mod.SessionLocal = TestingSessionLocal


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def reset_db():
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    yield


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def db_session_factory():
    return TestingSessionLocal

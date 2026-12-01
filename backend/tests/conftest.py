import os
import tempfile
from pathlib import Path

# Set isolated DB before loading the app or its cached settings.
TEST_DB_PATH = Path(tempfile.mkdtemp(prefix="ledgersplit-test-")) / "test.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"
os.environ["SECRET_KEY"] = "test-secret-only-not-for-production-with-enough-entropy"
os.environ["FRONTEND_ORIGIN"] = "http://localhost:5173"
os.environ["DEMO_LOGIN"] = "false"  # never inherit a developer's local demo setting

import pytest
from fastapi.testclient import TestClient
from app.database import Base, engine
from app import models  # noqa: F401
from app.main import app


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client

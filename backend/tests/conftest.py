import os
import tempfile
from pathlib import Path

# Must run before the app is imported: use a throwaway database and known users.
_tmp = tempfile.mkdtemp()
os.environ.update(
    {
        "APP_ENV": "dev",
        "DATABASE_URL": f"sqlite:///{Path(_tmp, 'test.db').as_posix()}",
        "USERS": "alice:pw-alice,bob:pw-bob",
        "SECRET_KEY": "test-secret",
        "FRONTEND_DIST": "/nonexistent",
    }
)

import pytest  # noqa: E402


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:  # the `with` runs startup, which creates the tables
        yield c


@pytest.fixture(autouse=True)
def clean_orders(request):
    """Empty active and archived orders before every API test."""
    if "client" in request.fixturenames:
        from app.db import SessionLocal
        from app.models import Contact, DeletedOrder, Order, OrderAttachment, PendingObjectDeletion, UsefulInfo

        with SessionLocal() as db:
            db.query(OrderAttachment).delete()
            db.query(DeletedOrder).delete()
            db.query(Order).delete()
            db.query(Contact).delete()
            db.query(UsefulInfo).delete()
            db.query(PendingObjectDeletion).delete()
            db.commit()
    yield


@pytest.fixture()
def auth(client):
    token = client.post("/api/login", json={"username": "alice"}).json()["token"]
    return {"Authorization": f"Bearer {token}"}

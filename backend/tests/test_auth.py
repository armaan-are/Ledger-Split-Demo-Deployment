from sqlalchemy import select
from app.database import SessionLocal
from app.models import User

SAMPLE = {"name": "Sam Student", "email": "Sam@uconn.edu", "password": "SecurePass123!"}


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_register_login_me_logout(client):
    assert client.get("/api/auth/me").status_code == 401
    r = client.post("/api/auth/register", json=SAMPLE)
    assert r.status_code == 201, r.text
    assert r.json()["email"] == "sam@uconn.edu"
    assert "password" not in r.json()
    assert "httponly" in r.headers["set-cookie"].lower()
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "sam@uconn.edu"))
        assert user and user.password_hash != SAMPLE["password"]
        assert SAMPLE["password"] not in user.password_hash
    assert client.get("/api/auth/me").json()["name"] == "Sam Student"
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={"email": "sam@uconn.edu", "password": "bad-password"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "SAM@UCONN.EDU", "password": SAMPLE["password"]}).status_code == 200
    assert client.get("/api/auth/me").status_code == 200


def test_duplicate_email_and_bad_input(client):
    assert client.post("/api/auth/register", json=SAMPLE).status_code == 201
    assert client.post("/api/auth/register", json=SAMPLE).status_code == 409
    assert client.post("/api/auth/register", json={**SAMPLE, "password": "abc"}).status_code == 422
    assert client.post("/api/auth/register", json={**SAMPLE, "email": "not-an-email"}).status_code == 422
    assert client.post("/api/auth/register", json={**SAMPLE, "email": "other@example.com", "name": "  "}).status_code == 422


def test_independent_clients_do_not_share_sessions(client):
    assert client.post("/api/auth/register", json=SAMPLE).status_code == 201
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as stranger:
        assert stranger.get("/api/auth/me").status_code == 401


def test_cookie_cors_allowed_origin(client):
    r = client.options("/api/auth/me", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert r.headers["access-control-allow-credentials"] == "true"


def test_demo_login_accepts_any_credentials(client, monkeypatch):
    from app import main
    monkeypatch.setattr(main.settings, "demo_login", True)
    client.post("/api/auth/register", json=SAMPLE)
    client.post("/api/auth/logout")
    # Existing account, wrong password
    resp = client.post("/api/auth/login", json={"email": SAMPLE["email"], "password": "anything"})
    assert resp.status_code == 200 and resp.json()["email"] == SAMPLE["email"].lower()
    # Unknown bare username creates an account and logs in
    resp = client.post("/api/auth/login", json={"email": "Jo.Smith", "password": ""})
    assert resp.status_code == 200, resp.text
    assert resp.json()["email"] == "jo.smith@uconn.edu" and resp.json()["name"] == "Jo Smith"
    assert client.get("/api/auth/me").json()["email"] == "jo.smith@uconn.edu"


def test_login_rejects_unknown_username_without_demo_mode(client):
    assert client.post("/api/auth/login", json={"email": "nobody", "password": "x"}).status_code == 401

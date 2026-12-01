from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .database import get_db
from .models import User
from .schemas import LoginInput, MessageOutput, RegisterInput, UserOutput
from .security import decode_access_token, hash_password, make_access_token, verify_password

settings = get_settings()
app = FastAPI(title="LedgerSplit API", version="0.2.0", description="Week 2: expense CRUD, dashboard, first groups and equal splits")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type"],
)
COOKIE_NAME = "ledgersplit_session"


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(COOKIE_NAME)
    user_id = decode_access_token(token) if token else None
    if user_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Invalid session")
    return user


def set_session_cookie(response: Response, user_id: int) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=make_access_token(user_id),
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.token_expire_minutes * 60,
        path="/",
    )


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "ledgersplit"}


@app.post("/api/auth/register", response_model=UserOutput, status_code=201)
def register(data: RegisterInput, response: Response, db: Session = Depends(get_db)):
    email = str(data.email).lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Email already registered")
    user = User(name=data.name.strip(), email=email, password_hash=hash_password(data.password))
    if not user.name:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Name must not be blank")
    db.add(user)
    try:
        db.commit()
    except Exception:
        db.rollback()
        # Defensive fallback for uniqueness races without leaking data.
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Could not register this email")
    db.refresh(user)
    set_session_cookie(response, user.id)
    return user


@app.post("/api/auth/login", response_model=UserOutput)
def login(data: LoginInput, response: Response, db: Session = Depends(get_db)):
    email = data.email.strip().lower()
    if settings.demo_login and "@" not in email:
        email = f"{email.replace(' ', '.')}@uconn.edu"
    user = db.scalar(select(User).where(User.email == email))
    if settings.demo_login:
        # Demo mode: skip the password check and create unknown accounts on the fly.
        if not user:
            name = email.split("@")[0].replace(".", " ").replace("_", " ").title() or "Demo User"
            user = User(name=name[:120], email=email, password_hash=hash_password(data.password or "demo"))
            db.add(user)
            db.commit()
            db.refresh(user)
        set_session_cookie(response, user.id)
        return user
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    set_session_cookie(response, user.id)
    return user


@app.get("/api/auth/me", response_model=UserOutput)
def me(user: User = Depends(current_user)):
    return user


@app.post("/api/auth/logout", response_model=MessageOutput)
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/", secure=settings.cookie_secure, samesite=settings.cookie_samesite)
    return {"message": "Logged out"}


from .week2 import create_router
app.include_router(create_router(current_user))


# Single-host deployment (e.g. Heroku): serve the built React app from the same
# origin as the API so the session cookie needs no cross-site configuration.
# Local development is unaffected: Vite serves the frontend and proxies /api.
from pathlib import Path
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if settings.serve_frontend and (FRONTEND_DIST / "index.html").is_file():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path.startswith("api/"):
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not Found")
        file = (FRONTEND_DIST / path).resolve()
        if path and file.is_file() and FRONTEND_DIST in file.parents:
            return FileResponse(file)
        return FileResponse(FRONTEND_DIST / "index.html")

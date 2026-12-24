import os
import re
import threading
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from ..auth import create_access_token, get_current_user, hash_password, verify_password
from ..database import get_db
from ..models import User
from ..schemas import AuthResponse, LoginRequest, RegisterRequest, UserOut

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_RL_LOCK = threading.Lock()
_RL_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_RL_WINDOW_SECONDS = 300.0
_RL_MAX_ATTEMPTS = 25
_RL_PRUNE_COUNTER = 0


def _client_ip(request: Request) -> str:
    # Only trust X-Forwarded-For when explicitly running behind a managed reverse proxy (e.g. Render)
    if os.environ.get("RENDER", "").lower() == "true" or os.environ.get("INVOIQ_TRUST_PROXY") == "1":
        xff = request.headers.get("x-forwarded-for", "").strip()
        if xff:
            parts = [p.strip() for p in xff.split(",") if p.strip()]
            if parts:
                return parts[-1]
    return request.client.host if request.client else "unknown"


def _check_rate_limit(request: Request, action: str) -> None:
    global _RL_PRUNE_COUNTER
    key = f"{action}:{_client_ip(request)}"
    now = time.monotonic()
    with _RL_LOCK:
        _RL_PRUNE_COUNTER += 1
        if _RL_PRUNE_COUNTER % 100 == 0:
            stale_keys = [
                k for k, dq in _RL_BUCKETS.items()
                if not dq or (now - dq[-1]) > _RL_WINDOW_SECONDS
            ]
            for k in stale_keys:
                del _RL_BUCKETS[k]
        dq = _RL_BUCKETS[key]
        while dq and (now - dq[0]) > _RL_WINDOW_SECONDS:
            dq.popleft()
        if len(dq) >= _RL_MAX_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please wait a few minutes and try again.",
            )
        dq.append(now)


@router.post("/register", response_model=AuthResponse)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    _check_rate_limit(request, "register")
    name_clean = payload.name.strip()
    email_clean = payload.email.lower().strip()
    if len(name_clean) < 2:
        raise HTTPException(status_code=400, detail="Please enter your full name (at least 2 characters).")
    if not _EMAIL_RE.match(email_clean):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(payload.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters long.")
    if len(payload.password) > 128:
        raise HTTPException(status_code=400, detail="Password is too long (max 128 characters).")

    existing = db.query(User).filter(User.email == email_clean).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user = User(
        name=name_clean,
        email=email_clean,
        password_hash=hash_password(payload.password),
        role="owner",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    _check_rate_limit(request, "login")
    user = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/demo-login", response_model=AuthResponse)
def demo_login(request: Request, db: Session = Depends(get_db)):
    """One-click Demo Login for project demonstrations (disable via INVOIQ_DISABLE_DEMO_LOGIN=1)."""
    if os.environ.get("INVOIQ_DISABLE_DEMO_LOGIN") == "1":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Demo login is disabled in this environment.")
    _check_rate_limit(request, "demo")
    demo_email = "demo@invoiq.in"
    user = db.query(User).filter(User.email == demo_email).first()
    if not user:
        user = User(
            name="Dev & Nisarg (Demo Owner)",
            email=demo_email,
            password_hash=hash_password("invoiq2026"),
            role="owner",
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)

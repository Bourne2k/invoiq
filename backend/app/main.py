import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from .database import Base, SessionLocal, engine, ensure_schema_upgrades
from .models import User
from .routers import (
    analytics_router,
    auth_router,
    business_router,
    catalog_router,
    clients_router,
    invoices_router,
    recurring_router,
)

Base.metadata.create_all(bind=engine)
ensure_schema_upgrades()


def _auto_seed_if_empty():
    """Auto-seed demo workspaces on a fresh/empty database (useful for cloud & 1-click local launch)."""
    if os.getenv("INVOIQ_SKIP_AUTO_SEED") == "1":
        return
    db = SessionLocal()
    try:
        if db.query(User).count() == 0:
            import sys
            backend_dir = str(Path(__file__).resolve().parent.parent)
            if backend_dir not in sys.path:
                sys.path.insert(0, backend_dir)
            from seed_data import seed_database
            seed_database(force_reset=False)
    except Exception:
        pass
    finally:
        db.close()


_auto_seed_if_empty()

app = FastAPI(
    title="InvoIQ — Adaptive Multi-Business Invoicing & Deep Sales Intelligence API",
    description=(
        "REST API powering InvoIQ: Config-driven multi-business invoicing (Retail, Freelancer/Agency, "
        "B2B Wholesale, Service & Repair, SaaS), GST/Export LUT tax engine, Credit Notes, "
        "real configurable UPI QR & multi-currency PDF themes, Escalating Follow-Up Playbook, "
        "Entrepreneur Growth Hub, 13-Week Cash Flow, and CA-Ready GSTR-1 Export Pack."
    ),
    version="2.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(business_router.router)
app.include_router(clients_router.router)
app.include_router(catalog_router.router)
app.include_router(invoices_router.router)
app.include_router(recurring_router.router)
app.include_router(analytics_router.router)


@app.get("/api/health", tags=["System"])
def health_check():
    frontend_dist = _find_frontend_dist()
    return {
        "status": "healthy",
        "service": "InvoIQ Unified Server",
        "version": "2.1.0",
        "unified_spa": bool(frontend_dist),
    }


def _find_frontend_dist() -> Path | None:
    """Locate pre-built React/Vite dist directory for single-port unified serving."""
    env_dir = os.getenv("INVOIQ_FRONTEND_DIST")
    candidates = []
    if env_dir:
        candidates.append(Path(env_dir))
    repo_root = Path(__file__).resolve().parent.parent.parent
    candidates.append(repo_root / "frontend" / "dist")
    candidates.append(Path("/app/frontend/dist"))
    for c in candidates:
        if (c / "index.html").is_file():
            return c
    return None


FRONTEND_DIST = _find_frontend_dist()

if FRONTEND_DIST is not None:
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")
    icons_dir = FRONTEND_DIST / "icons"
    if icons_dir.is_dir():
        app.mount("/icons", StaticFiles(directory=str(icons_dir)), name="icons")

    @app.get("/manifest.json", include_in_schema=False)
    def serve_manifest():
        return FileResponse(str(FRONTEND_DIST / "manifest.json"), media_type="application/manifest+json")

    @app.get("/sw.js", include_in_schema=False)
    def serve_sw():
        return FileResponse(
            str(FRONTEND_DIST / "sw.js"),
            media_type="application/javascript",
            headers={"Service-Worker-Allowed": "/", "Cache-Control": "no-cache"},
        )

    @app.get("/apple-touch-icon.png", include_in_schema=False)
    def serve_apple_icon():
        icon_path = FRONTEND_DIST / "apple-touch-icon.png"
        if icon_path.is_file():
            return FileResponse(str(icon_path), media_type="image/png")
        raise HTTPException(status_code=404, detail="Not found")

    @app.get("/", include_in_schema=False)
    def serve_spa_root():
        return FileResponse(str(FRONTEND_DIST / "index.html"))

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_fallback(full_path: str):
        if full_path.startswith("api/") or full_path in ("docs", "redoc", "openapi.json"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        candidate = (FRONTEND_DIST / full_path).resolve()
        if str(candidate).startswith(str(FRONTEND_DIST.resolve())) and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))

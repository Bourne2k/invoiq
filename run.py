#!/usr/bin/env python3
"""
InvoIQ — Zero-Friction Cross-Platform Launcher (Windows / macOS / Linux)
Starts the unified FastAPI + React PWA server on a single port (default: http://127.0.0.1:8000).
Uses sys.executable so it never fails with 'uvicorn is not recognized' on Windows.
"""
import argparse
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
FRONTEND_DIR = ROOT / "frontend"
DIST_INDEX = FRONTEND_DIR / "dist" / "index.html"


def ensure_backend_deps():
    try:
        import fastapi  # noqa: F401
        import uvicorn  # noqa: F401
        import sqlalchemy  # noqa: F401
        import pandas  # noqa: F401
        import sklearn  # noqa: F401
        import reportlab  # noqa: F401
        import qrcode  # noqa: F401
    except ImportError:
        print("[InvoIQ] Installing backend Python dependencies...")
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-r", str(BACKEND_DIR / "requirements.txt")])


def ensure_frontend_build(force_build: bool = False):
    if DIST_INDEX.is_file() and not force_build:
        return
    npm_cmd = shutil.which("npm") or shutil.which("npm.cmd")
    if not npm_cmd:
        if DIST_INDEX.is_file():
            return
        print("[InvoIQ] Warning: frontend/dist is missing and npm was not found on PATH.")
        print("         Install Node.js 18+ or run 'npm install && npm run build' inside frontend/.")
        return
    print("[InvoIQ] Building React + TypeScript frontend bundle...")
    if not (FRONTEND_DIR / "node_modules").is_dir():
        subprocess.check_call([npm_cmd, "install"], cwd=str(FRONTEND_DIR))
    subprocess.check_call([npm_cmd, "run", "build"], cwd=str(FRONTEND_DIR))


def ensure_seeded_db():
    db_file = BACKEND_DIR / "invoiq.db"
    if not db_file.is_file():
        print("[InvoIQ] Seeding realistic 18-month multi-business database...")
        subprocess.check_call([sys.executable, "seed_data.py"], cwd=str(BACKEND_DIR))


def open_browser_when_ready(url: str):
    health_url = f"{url}/api/health"
    for _ in range(40):
        time.sleep(0.4)
        try:
            with urllib.request.urlopen(health_url, timeout=1.5) as resp:
                if resp.status == 200:
                    webbrowser.open(url)
                    return
        except Exception:
            pass


def main():
    parser = argparse.ArgumentParser(description="Launch InvoIQ Unified Server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=int(os.getenv("PORT", "8000")), help="Port (default: 8000)")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open browser")
    parser.add_argument("--rebuild", action="store_true", help="Force rebuild of frontend/dist before starting")
    args = parser.parse_args()

    print("============================================================")
    print("  InvoIQ — Adaptive Multi-Business Invoicing & BI Platform")
    print("============================================================")

    ensure_backend_deps()
    ensure_frontend_build(force_build=args.rebuild)
    ensure_seeded_db()

    url = f"http://{args.host}:{args.port}"
    print(f"\n[InvoIQ] Launching unified server at {url}")
    print(f"[InvoIQ] API Swagger Docs:           {url}/docs")
    print("[InvoIQ] Demo Login:                 demo@invoiq.in / invoiq2026")
    print("[InvoIQ] Press Ctrl+C to stop.\n")

    if not args.no_browser:
        threading.Thread(target=open_browser_when_ready, args=(url,), daemon=True).start()

    env = os.environ.copy()
    env["PYTHONPATH"] = str(BACKEND_DIR)
    subprocess.call(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            args.host,
            "--port",
            str(args.port),
        ],
        cwd=str(BACKEND_DIR),
        env=env,
    )


if __name__ == "__main__":
    main()

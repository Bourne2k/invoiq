# InvoIQ — Adaptive Multi-Business Invoicing & Deep Sales Intelligence Platform

**InvoIQ** is a full-stack, config-driven multi-business invoicing and business intelligence web application built as a B.E. Computer Engineering capstone project at **LDRP Institute of Technology and Research, Gandhinagar** (2026–2027) by **Bhalodia Dev** (`24BECE30022`) and **Bachani Nisarg** (`24BECE30009`).

---

## Key Capabilities

- **Adaptive Multi-Business Engine:** Switch between 5 industry archetypes (*Retail & E-Commerce, Freelancer / Agency, B2B Wholesale, Service & Repair, SaaS Subscription*) with automatic UI columns, PDF themes, KPIs, and tax logic.
- **GST + Foreign / Export Sales:** Automatic Intra-State (CGST + SGST) vs. Inter-State (IGST) calculation, plus **0% GST Export under LUT** (`export_lut` with LUT ARN & statutory declaration), multi-currency billing (INR, USD, EUR, GBP, AED, SGD, AUD, CAD) with FX rate normalization to INR, and Bank/SWIFT wire details.
- **Real Configurable UPI QR (Zero Paid APIs):** Validates your actual UPI VPA (`name@bank`), embeds a standard NPCI `upi://pay` QR code on domestic INR invoices with an optional amount-lock toggle, and automatically hides UPI QR when unconfigured or on foreign-currency exports.
- **GST-Compliant Credit Notes & 1-Click Overdue Follow-Ups:** Issue partial/full Credit Notes linked to original invoices (with optional stock restoration) and send escalating 5-stage reminders via `wa.me` WhatsApp or `mailto:` links.
- **Holistic Entrepreneur Growth Hub:** 5-pillar Business Health Scorecard (0–100), customizable monthly/quarterly/annual goals & milestone ladder, Top 3 quantified growth levers, interactive What-If Growth Simulator, Quote-to-Cash conversion funnel, and honest forecast confidence badges ($R^2$ / MAPE).
- **13-Week Rolling Cash Inflow & CA-Ready GSTR-1 Export Pack:** Reliability-adjusted 13-week cash schedule, Monthly Profit-vs-Cash Gap, concrete operational alerts, GSTR-3B net liability preview, GSTIN format audit, and 1-click CSV exports (Table 12 HSN, B2B 4A, Exports 6A, Credit Notes 9B).
- **Installable PWA & Unified Single-Port Server:** FastAPI serves both `/api/*` and the compiled React PWA on one port (`http://127.0.0.1:8000`).

---

## Quick Start (1 Command — No Node.js Needed!)

The compiled frontend (`frontend/dist/`) is bundled with the project, so you only need **Python 3.10+**:

### Windows
Double-click **`start.bat`** — or run in Command Prompt / PowerShell:
```bat
python run.py
```

### macOS / Linux
```bash
./start.sh
# or:
python3 run.py
```

`run.py` automatically installs any missing Python packages, seeds the 18-month multi-business SQLite database (`backend/invoiq.db`) on first run, starts the unified server at **`http://127.0.0.1:8000`**, and opens your browser.

- **Demo Login:** `demo@invoiq.in` / `invoiq2026` (or click **1-Click Demo Login**)
- **Interactive API Docs:** `http://127.0.0.1:8000/docs`

### Useful Flags
```bash
python run.py --port 8080        # Run on a custom port
python run.py --no-browser       # Don't auto-open browser
python run.py --rebuild          # Rebuild React frontend/dist/ before starting (requires Node.js)
```

---

## Installing InvoIQ as a Desktop / Mobile App (PWA)

InvoIQ ships with a full Web App Manifest (`manifest.json`), app icons (`192x192`, `512x512`), and a registered Service Worker (`sw.js`).

1. Open InvoIQ in Chrome, Edge, or Brave (on `http://127.0.0.1:8000` locally, or your HTTPS cloud URL).
2. Click the **Install InvoIQ App** button in the sidebar (or the browser's address-bar install icon).
3. InvoIQ launches in its own standalone app window with a desktop/home-screen icon.

> **Local vs. Cloud PWA — Important Note:**
> - **Running locally (`127.0.0.1:8000`):** Installing the PWA gives you a native-feeling app icon, but your backend still lives on your laptop—so `python run.py` (or `start.bat`) must be running for live invoices and analytics.
> - **Hosted in the cloud (`https://your-app.onrender.com`):** Once deployed online, installing the PWA on your laptop or phone works **100% seamlessly with zero terminal or local server ever needed**!

---

## Free Cloud Deployment (5 Minutes)

### Option A: Render.com (1-Click Blueprint)
1. Push this `invoiq/` folder to a GitHub repository.
2. Go to [render.com](https://render.com) → **New** → **Blueprint** → connect your repo.
3. Render automatically detects **`render.yaml`** and **`Dockerfile`**, builds the React PWA + FastAPI container, auto-seeds the demo database, and gives you a live `https://<your-app>.onrender.com` URL.

### Option B: Any Docker Host (Railway, Fly.io, VPS, Local Docker)
```bash
docker build -t invoiq .
docker run -p 8000:8000 invoiq
```

---

## Developer Mode (Live Hot-Reload)

If you are actively editing React/TypeScript files and want Vite HMR:
```bash
# Terminal 1 — Backend API
cd backend
python -m uvicorn app.main:app --reload --port 8000

# Terminal 2 — Frontend Dev Server (proxies /api to :8000)
cd frontend
npm install
npm run dev
```

## Running Automated Tests
```bash
cd backend
pytest -v tests/test_invoiq.py
```

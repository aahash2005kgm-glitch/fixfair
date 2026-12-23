# FIXFAIR — Community Repair Event Coordination Platform

FIXFAIR is a local, production-quality full-stack web application for coordinating physical community repair events (such as **Coimbatore Community Repair Day**). It connects **visitors** (no account required), **volunteer technicians**, and **event organisers** in real time over WebSockets, backed by FastAPI, SQLAlchemy, Alembic, and SQLite (ready to swap to PostgreSQL).

---

## 1. Project Overview

- **Zero paid services or API keys:** runs 100% locally.
- **Visual Direction A — Workshop Industrial:** flat electric blue (`#2457D6`), workshop orange (`#FF6B35`), crisp white canvas (`#FFFFFF`), charcoal text (`#20252B`), `Space Grotesk` headings, and `Inter` body text.
- **Role-specific experiences:**
  - **Public / Visitor:** event code entry, device registration with optional photo upload (max 5 MB), private tracking token (`FX-XXXX-XXXX-XXXX`), live status stepper & timeline, printable repair receipt.
  - **Technician:** mobile-first bench console, live available queue, atomic repair claim + workstation reservation, inspection workspace, spare-parts request/usage logging, release back to queue, repair history.
  - **Organiser:** event lifecycle (create, start, close), technician management (max 30/event), workstation bench management, spare-parts inventory with reservation approval, live WebSocket activity feed, 6 Recharts analytics visualizations, saved summary reports, and CSV export.

## 2. Features & Critical Business Rules

1. **Unique repair claims:** atomic conditional SQL UPDATE + version bump ensures only one technician claims a repair; concurrent duplicates receive `HTTP 409 Conflict`.
2. **Workstation conflict prevention:** partial unique index (`uq_active_repair_per_workstation`) and atomic bench reservation prevent double-booking; benches release automatically on completion, unrepairable, or release.
3. **One active repair per technician:** enforced by partial unique index (`uq_active_repair_per_technician`) and transaction check.
4. **Safe spare-parts inventory:** `CHECK` constraints (`quantity >= 0`, `reserved_quantity >= 0`, `reserved_quantity <= quantity`) plus atomic updates and `idempotency_key` deduplication prevent negative stock and double consumption.
5. **Strict status state machine:**
   - `SUBMITTED → QUEUED → CLAIMED → INSPECTING → REPAIRING → COMPLETED`
   - `INSPECTING → UNREPAIRABLE`
   - `CLAIMED → RELEASED → QUEUED`
6. **Event closure:** closing an event blocks new visitor submissions, new claims, and inventory edits while preserving records for reporting and CSV export.

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, React Router 7, CSS, Recharts, Lucide Icons, Native WebSocket API |
| Backend | Python 3.14 (3.11+ compatible), FastAPI, SQLAlchemy ORM, SQLite (WAL mode), Alembic, Pydantic v2, Pillow |
| Security | Argon2id (`argon2-cffi`), server-side hashed sessions, HTTP-only cookies, `SameSite=Lax`, double-submit CSRF tokens, DB-backed rate limiting, RBAC & event ownership |
| Testing | Pytest, HTTPX / Starlette TestClient, concurrent `ThreadPoolExecutor` tests, WebSocket integration tests |

## 4. Architecture & Scaling Note

- **Single-process WebSockets:** The local deployment uses an in-memory `ConnectionManager` in `backend/app/websocket/manager.py` with a 5-connection-per-account limit. For multi-worker or multi-instance production deployments, replace the fan-out with PostgreSQL `LISTEN/NOTIFY` or a shared message broker (such as Redis Pub/Sub).
- **Database portability:** Replace `DATABASE_URL` in `backend/.env` with a PostgreSQL URL (`postgresql+psycopg://...`) to migrate off SQLite. Partial unique indexes and Alembic migrations are already structured for both engines.

## 5. Database Tables

1. `users` — organiser & technician accounts (Argon2id hashes)
2. `user_sessions` — server-side sessions (hashed session token + CSRF token + expiry/revocation)
3. `events` — repair events with unique `event_code`, status, and `is_demo` flag
4. `event_members` — links technicians to assigned events
5. `workstations` — physical repair benches with `is_occupied` lock
6. `visitors` — anonymous visitors storing only `tracking_token_hash`
7. `repair_requests` — device tickets with version column and partial unique indexes
8. `repair_updates` — complete immutable status audit trail with `visible_to_visitor` flag
9. `inventory_items` — spare-parts stock with check constraints
10. `part_usage` — requested/consumed parts with optional `idempotency_key`
11. `notifications` — organiser notifications
12. `event_summaries` — saved post-event statistical snapshots
13. `login_attempts` — hashed-IP failed login tracker (5 attempts / 15 min)
14. `visitor_submission_attempts` — hashed-IP submission rate limiter (3 / 10 min)

## 6. Prerequisites (Windows)

- **Python 3.11+** (verified on Python 3.14.6)
- **Node.js 20+** and **npm 10+** (verified on Node v26.5.0 / npm 11.17.0)
- Windows PowerShell 5.1+

## 7. Backend Setup (Windows PowerShell)

```powershell
cd C:\Users\Gendral498-Pc\.gemini\antigravity\scratch\FIXFAIR\backend

# Create virtual environment (if not already created)
& "C:\Users\Gendral498-Pc\AppData\Local\Python\bin\python.exe" -m venv .venv

# Install dependencies
& ".\.venv\Scripts\python.exe" -m pip install -r requirements.txt

# Configure environment variables
Copy-Item .env.example .env -Force

# Apply Alembic database migrations
& ".\.venv\Scripts\python.exe" -m alembic upgrade head
```

> **Note:** On machines with Python 2 installed on `PATH`, always invoke your Python 3 binary or `.\.venv\Scripts\python.exe` directly.

## 8. Frontend Setup (Windows PowerShell)

```powershell
cd C:\Users\Gendral498-Pc\.gemini\antigravity\scratch\FIXFAIR\frontend
npm install
```

## 9. Environment Configuration (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and update values for production:

- `SECRET_KEY` — long cryptographically random key used for HMAC hashing tokens/IPs.
- `COOKIE_SECURE` — `false` for local HTTP, `true` behind HTTPS.
- `DATABASE_URL` — `sqlite:///./fixfair.db` by default.
- `ENABLE_DEMO_MODE` — `true` locally to enable **LOAD DEMO DATA**.
- `DEMO_ORGANISER_PASSWORD` / `DEMO_TECHNICIAN_PASSWORD` — local demo passwords (never commit real production credentials).

## 10. Running the Application Locally

### Start Backend (Terminal 1)

```powershell
cd C:\Users\Gendral498-Pc\.gemini\antigravity\scratch\FIXFAIR\backend
& ".\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### Start Frontend (Terminal 2)

```powershell
cd C:\Users\Gendral498-Pc\.gemini\antigravity\scratch\FIXFAIR\frontend
npm run dev
```

Open the app at: `http://127.0.0.1:5173` (Vite automatically proxies `/api`, `/ws`, and `/uploads` to port `8000`).

## 11. Demo Mode & Credentials

Click **LOAD DEMO DATA** on the landing page (`http://127.0.0.1:5173`). It idempotently creates **Coimbatore Community Repair Day** (`CBE-2026`) with 5 technicians, 3 workstations, 20 repair requests, 15 spare-parts items, repair histories, and notifications.

| Role | Email | Default Local Password |
| --- | --- | --- |
| Organiser | `organiser@fixfair.local` | `FixFairOrg!2026` |
| Technician 1 | `technician1@fixfair.local` | `FixFairTech!2026` |
| Technician 2 | `technician2@fixfair.local` | `FixFairTech!2026` |

- **Visitor Event Code:** `CBE-2026`
- **Sample Live Tracking Code:** `FX-DEMO-2026-FAN1`

To reset demo data without affecting real events, click **Reset Demo** on the landing page and type `RESET DEMO`.

## 12. Key API Endpoints

- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/technicians`
- **Events:** `POST /api/events`, `GET /api/events`, `GET /api/events/{event_id}`, `PATCH /api/events/{event_id}`, `POST /api/events/{event_id}/start`, `POST /api/events/{event_id}/close`
- **Public Visitor:** `GET /api/public/events/{event_code}`, `POST /api/public/events/{event_code}/repairs`, `GET /api/public/repairs/{tracking_code}`
- **Repairs:** `GET /api/repairs`, `GET /api/repairs/{repair_id}`, `POST /api/repairs/{repair_id}/claim`, `PATCH /api/repairs/{repair_id}/status`, `POST /api/repairs/{repair_id}/release`, `GET /api/repairs/{repair_id}/history`
- **Workstations:** `POST /api/workstations`, `GET /api/workstations`, `PATCH /api/workstations/{workstation_id}`
- **Inventory & Parts:** `POST /api/inventory`, `GET /api/inventory`, `PATCH /api/inventory/{item_id}`, `POST /api/repairs/{repair_id}/parts`, `GET /api/part-requests`, `PATCH /api/part-requests/{usage_id}`
- **Reports:** `GET /api/events/{event_id}/summary`, `POST /api/events/{event_id}/summary/generate`, `GET /api/events/{event_id}/export`
- **Demo:** `GET /api/demo/status`, `POST /api/demo/load`, `POST /api/demo/reset`
- **WebSockets:** `/ws/events/{event_id}`, `/ws/repairs/{repair_id}?tracking_code=...`

## 13. Running Tests

### Backend Tests (Pytest + Concurrency + WebSockets)

```powershell
cd C:\Users\Gendral498-Pc\.gemini\antigravity\scratch\FIXFAIR\backend
& ".\.venv\Scripts\python.exe" -m pytest -v
```

### Frontend Type-Check & Production Build

```powershell
cd C:\Users\Gendral498-Pc\.gemini\antigravity\scratch\FIXFAIR\frontend
npm run build
```

### Playwright E2E Tests (Optional)

Playwright is not bundled by default in `frontend/package.json` to keep local installation fast. To add and run Playwright browser tests locally:

```powershell
cd C:\Users\Gendral498-Pc\.gemini\antigravity\scratch\FIXFAIR\frontend
npm install -D @playwright/test
npx playwright install chromium
npx playwright test
```

## 14. Troubleshooting

- **`python` runs Python 2.7:** Use `.\.venv\Scripts\python.exe` inside `backend\`.
- **`403 Invalid CSRF token`:** Ensure cookies are enabled and requests go through `http://127.0.0.1:5173` (same origin via Vite proxy).
- **`429 Too many failed login attempts`:** Wait 15 minutes or reset the local SQLite database file during development.
- **WebSocket shows `Offline`:** Make sure the FastAPI backend is running on port `8000`.

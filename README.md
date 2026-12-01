# LedgerSplit — Week 2 MVP

CSE 4095 Group Project. See [CONTRIBUTING.md](CONTRIBUTING.md) for the team's
branch, review, and verification workflow. Project proposal and milestone
presentation files are under [docs/project](docs/project/).

A runnable full-stack expense tracker for college students, extending the Week 1 authentication foundation.

## What works in Week 2

- Registration, login, logout and HTTP-only session cookies (Week 1).
- **Expense CRUD:** create, list, view, edit and delete personal or group expenses, with authorization enforced by the API.
- **Dashboard:** monthly totals, personal spending, each user's share of group expenses, counts and category totals.
- **Groups:** create, list and view groups; group owners can add users **who have already registered** by email.
- **Initial splits:** automatic **equal** shares for group expenses with deterministic leftover-cent allocation (sorted user ID). Non-equal splits and settlement are not yet implemented.
- Existing seven-table schema and Alembic migration. All monetary values are integer cents.
- Python/FastAPI backend and React/Vite frontend.

**Not implemented yet:** invitation emails, percent/exact splits, net balances, settlement payments, budgets/alerts, receipt scanning, payment-error flags, production deployment.

## Run locally (Windows PowerShell)

Requirements: Python 3.11+, Node.js 20+, npm. Open two VS Code terminals in the project root.

**Terminal 1 — backend:**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

No virtual-environment activation is required; this avoids PowerShell execution-policy blocks. Start with a fresh SQLite database for this classroom demo unless you intentionally want to reuse data from Week 1. Set a strong `SECRET_KEY` in `backend/.env` as described in `.env.example`.

**Terminal 2 — frontend:**

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open **http://localhost:5173**. API documentation: **http://localhost:8000/docs**. Vite proxies `/api` to FastAPI on port 8000.

## Run locally (macOS / Linux)

```bash
# Terminal 1 — backend
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env    # then set SECRET_KEY to a long random string
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --reload

# Terminal 2 — frontend
cd frontend
npm install
npm run dev
```

If another dev server already uses port 5173, Vite moves to the next free port; use the URL it prints.

## Demo data

With the backend running, fill it with three roommates sharing "Apartment 4B" and two months of expenses:

```bash
cd backend
.venv/bin/python seed_demo.py          # Windows: .\.venv\Scripts\python.exe seed_demo.py
```

Log in as `sam@uconn.edu`, `jo@uconn.edu` or `alex@uconn.edu` with password `demo-password`. To start over, stop the backend, delete `backend/ledgersplit.db`, and run `alembic upgrade head` again.

**Run backend tests:**

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m alembic check
```

## Quick Week 2 demo

1. Register as Sam. Add a personal expense (e.g. Food $12.34), edit the amount and review the overview totals. Delete the expense and confirm the total decreases.
2. Create a group called Apartment 4B. Log out; register as Jo. Log in as Sam and add Jo's registered email to the group.
3. Create a $10.01 expense in that group. It splits as $5.01 / $5.00 between two members (first cent goes to lower user ID). Both can see it, but only the paying user can edit/delete.
4. Log in as Jo: the dashboard counts **Jo's share**, not the full paid amount. API docs show the Week 2 endpoints.
5. In the progress slides, use screenshot placeholders for the real dashboard, expense list, and group screens once you run the app locally.

## Project layout

```text
frontend/src/main.jsx              React UI: auth, overview, expenses, groups
frontend/src/style.css             Styling and responsive layouts
backend/app/main.py               Auth routes, API entrypoint, Week 2 router registration
backend/app/week2.py              Expense CRUD, dashboard, groups and equal split logic
backend/app/schemas.py            Request and response validation
backend/app/models.py             SQLAlchemy seven-table schema
backend/alembic/versions/         Initial schema migration (no schema changes in Week 2)
backend/tests/                   Auth, schema, expense and group tests
docs/API_CONTRACT.md              Current API contract
docs/WEEK2_PROGRESS.md            Evidence and Week 3 handoff
```

## Verification and limitations

Backend: **11 automated pytest tests passed**, including Week 2 CRUD and isolation tests. The existing Alembic migration applied and `alembic check` found no model/migration drift. **Frontend production build could not be verified in this environment because the npm registry installation stalled.** The React source is included; run `npm.cmd install` and `npm.cmd run build` locally to verify it. A live cloud deployment and real browser end-to-end test have **not** been performed here.

Classroom MVP, not a production security audit: before live deployment add CSRF review, rate limiting, session invalidation, richer authorization coverage, secret management, and security tests. Group member addition currently requires an existing account and does not send an invitation email. Existing equal splits are snapshotted at creation/edit time, not automatically retroactively changed when group membership changes.

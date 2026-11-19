# Week 1 progress check — implementation evidence

Prepared from the original LedgerSplit CSE 4095 proposal. The proposal's Week 1 goal was: "Finish the plan, database design, and API contract. Set up the project and deployment. Basic login works."

| Week 1 deliverable | Status | Concrete evidence |
|---|---|---|
| Project plan and responsibility matrix | **Documented** | Proposal + `README.md`; responsibilities below |
| Database design | **Implemented locally** | Seven SQLAlchemy models and Alembic `0001_initial_schema`; migration applied and schema check passed |
| API contract | **Drafted** | `docs/API_CONTRACT.md`, implemented auth endpoints in `/docs` |
| Project scaffold | **Implemented** | `frontend/`, `backend/`, tests, `.gitignore`, GitHub Actions workflow |
| Basic login | **Implemented and backend-tested** | Registration, credential checks, current-user, logout; `pytest` suite passed |
| Deployment setup | **Configured but NOT deployed** | `render.yaml`, `frontend/vercel.json`, environment examples |
| Frontend login UI | **Source implemented; build unverified here** | `frontend/src/main.jsx`; local npm registry inaccessible for full JS build test |

## Test evidence (this build)

- `pytest -q` in `backend/`: **7 passed**.
- `alembic upgrade head` on a clean SQLite database: **passed**.
- `alembic check` on migrated schema: **No new upgrade operations detected**.
- Frontend build not run: installing npm dependencies was unavailable in this environment. Run `npm install && npm run build` on your machine.
- Public URL, production PostgreSQL, HTTPS cookies, end-to-end browser run, and external service deployment: **not verified**.

## Demonstration flow

1. Launch API and React frontend per `README.md`.
2. Create a user with name, email, password of at least 8 characters.
3. Verify sign-in state displays name/email and survives a browser refresh.
4. Log out and verify the page returns to authentication.
5. Sign in again and confirm a wrong password is rejected.
6. Show `/docs` for API endpoints and `docs/API_CONTRACT.md` for Week 2 interface.
7. Show the SQLAlchemy models and migration for all seven tables, then `pytest -q` test results.

## Responsibilities from proposal

- **Armaan Arellano**: Front-end lead — dashboard and budgets pages (Week 2+).
- **Brian Nguyen**: Front-end — expenses/groups pages and styling (Week 2+).
- **Kris Rimal**: Back-end lead — API structure, authentication, deployment setup (Week 1 foundation).
- **Mihir Kulkarni**: Back-end — split/balance/settle-up logic and tests (Week 3).
- **Rohan Sinha**: Database lead — schema, migrations, queries, budget warnings, test data (Week 1 schema).

**Note:** This package was generated as a project starter and tested locally; it is not evidence that the named team members individually authored or approved the code. Assign actual commits/PRs to teammates before grading.

## Week 2 handoff

Implement protected expense CRUD and dashboard end-to-end, then begin group create/list and member invitation. Add access-control tests for two accounts before sharing data.

# Contributing to LedgerSplit

This is the CSE 4095 Group Project. The proposal defines the team's workflow:

- Create a feature branch for each change; do not push directly to `main`.
- Open a pull request and get at least one other team member's review before merging.
- Each member writes tests for their work and reviews at least one pull request each week.
- Review AI-generated code before merging it.
- Keep the API contract in `docs/API_CONTRACT.md` aligned with implementation.
- Meet twice a week and use the team chat to resolve questions.

## Check a change

From `backend/`, run `python -m pytest -q`. For database changes, apply migrations
with `python -m alembic upgrade head` and check model drift with
`python -m alembic check` against your local development database.

From `frontend/`, run `npm.cmd install` and `npm.cmd run build`. Manually check
affected browser workflows, including two-account permissions for shared data.
The GitHub Actions workflow also defines backend tests and the frontend build;
its execution depends on the university GitHub server's Actions availability.

Never commit real `.env` files, secrets, local databases, virtual environments,
dependency folders, or generated frontend builds. Copy the checked-in
`.env.example` when configuring a local environment.

## Milestones

- Week 2: expense CRUD and the first dashboard end to end; start groups and splits.
- Week 3: finish groups, split options, balances, settle-up, budgets, and alerts.
- Week 4: integration testing, fixes, interface polish, deployment, and final demo.

See `docs/WEEK2_PROGRESS.md` for implemented features and outstanding verification.

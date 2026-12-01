# Contributing to LedgerSplit

This is the CSE 4095 Group Project. The proposal defines the team's workflow:

- Create a feature branch for each change; do not push directly to `main`.
- Open a pull request and get at least one other team member's review before merging.
- Each member writes tests for their work and reviews at least one pull request each week.
- Review AI-generated code before merging it.
- Keep the API contract in `docs/API_CONTRACT.md` aligned with implementation.
- Meet twice a week and use the team chat to resolve questions.

## Check a change

From the repository root, run `npm ci` and `npm test`. The test suite builds
the React frontend, applies D1 migrations to an isolated local database, and
exercises the API through Wrangler. Manually check affected browser workflows,
including two-account permissions for shared data.

Never commit secrets, local databases, dependency folders, or generated
frontend builds. Copy `.dev.vars.example` to `.dev.vars` for local development.
The hosted app uses the Pages deployment steps in the README.

## Milestones

- Week 2: expense CRUD and the first dashboard end to end; start groups and splits.
- Week 3: finish groups, split options, balances, settle-up, budgets, and alerts.
- Week 4: integration testing, fixes, interface polish, deployment, and final demo.

See `docs/WEEK2_PROGRESS.md` for implemented features and outstanding verification.

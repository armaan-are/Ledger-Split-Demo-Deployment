# LedgerSplit

LedgerSplit is a shared-expense tracker for the CSE 4095 group project. It supports accounts, personal expenses, groups, equal splits, and monthly spending totals.

Cloudflare Pages serves the React frontend. Pages Functions run the JavaScript API under `/api`, and Cloudflare D1 stores accounts, sessions, and expenses. The browser uses a same-origin session cookie.

## Run locally

Install Node.js 22.12+ or 24+ and run these from the repository root.

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

In PowerShell, use `Copy-Item .dev.vars.example .dev.vars` in place of `cp`.

Open `http://localhost:8788`. Wrangler runs the frontend, API, and local D1 together. To rebuild frontend changes while Wrangler is running, use `npm run build -- --watch` in another terminal. Use `npm test` to apply migrations and test the built site and API against an isolated Wrangler database.

For classroom demo data, you can run the existing seed script against the local Pages server. The script requires Python and `httpx`.

```sh
python backend/seed_demo.py http://localhost:8788
```

Try `sam@uconn.edu`, `jo@uconn.edu`, or `alex@uconn.edu` with `demo-password`. For a local presentation that allows username-only sign-in, set `DEMO_LOGIN=true` in `.dev.vars` and restart Wrangler.

## Deploy to Cloudflare Pages

Use **Workers & Pages → Pages → Direct Upload** and deploy with Wrangler. Pages' Git integration does not support the team's self-hosted `github.uconn.edu` remote. Wrangler uploads both the static build and the Pages Functions from this checkout.

1. Sign in and create the resources. If you already have a Pages project, use its name and configured production branch. If you already have a D1 database for this project, use its database name and ID.

   ```sh
   npm ci
   npx wrangler login
   npx wrangler pages project create ledgersplit --production-branch main
   npx wrangler d1 create ledgersplit
   ```

2. In [wrangler.jsonc](wrangler.jsonc), replace the placeholder `database_id` with the ID returned by D1. Set `name` to your Pages project name and `database_name` to your D1 database name. Keep the binding name `DB`. Run the migrations.

   ```sh
   npm run db:migrate:remote
   ```

3. Store a unique, stable secret of at least 32 characters as `AUTH_PEPPER` in the Pages project's **Settings → Variables and Secrets**, or paste it at the Wrangler prompt below. Generate and save the value in your password manager. Existing password hashes depend on it.

   ```sh
   npx wrangler pages secret put AUTH_PEPPER --project-name ledgersplit
   ```

4. Deploy to the project's production branch. `--branch main` targets the Pages production URL even when your local checkout is on a feature branch.

   ```sh
   npm run deploy -- --branch main
   ```

5. Open the deployment URL and check `/api/health`, registration, login after reload, and a group expense shared by two accounts. For later releases, apply any new D1 migrations before deploying. If you use Pages preview deployments, configure a separate D1 binding in `env.preview` and a preview secret before deploying a preview.

See Cloudflare's [Direct Upload guide](https://developers.cloudflare.com/pages/get-started/direct-upload/) and [Pages configuration reference](https://developers.cloudflare.com/pages/functions/wrangler-configuration/).

## Project layout

| Path | Purpose |
| --- | --- |
| `frontend/` | React UI and static assets |
| `functions/api/` | Cloudflare Pages entry point for `/api` |
| `pages-api/` | Auth, validation, expenses, groups, and dashboard |
| `migrations/` | D1 schema and split calculation triggers |
| `tests/pages.test.js` | Integration tests against local Pages and D1 |
| `backend/` | Legacy FastAPI implementation, tests, and demo seed script |
| [API contract](docs/API_CONTRACT.md) | Routes and JSON response shapes |

The Pages setup starts with a fresh D1 database. The legacy FastAPI backend can still open its original database. Moving data from that database requires a separate import and password migration.

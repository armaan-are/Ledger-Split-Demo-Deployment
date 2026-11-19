# Week 2 progress check — LedgerSplit

## Original Week 2 objective

From the original proposal: **“Expense CRUD and the first dashboard, end to end. Start groups and splits.”**

## Delivered in source code

1. Created `backend/app/week2.py` endpoints for expense creation, listing, detail, update and deletion. API enforces payer ownership for modifying expenses and group membership for reading group expenses.
2. Added `/api/dashboard` with calendar-month totals, category breakdown and counts; shared spending is the current viewer's recorded split share.
3. Added group create/list/detail, group-owner addition of already-registered users by email.
4. Implemented a first equal split using integer cents and deterministic remainder distribution. Full settlement, percent and exact splits stay in Week 3 scope.
5. Added new logged-in React dashboard, expense form/history, and group view. Week 1 login/signup remain in place.
6. Expanded API contract and tests.

## Verified

- `pytest -q`: **11 passed** (4 Week 2 tests plus 7 existing Week 1 tests).
- `alembic upgrade head`: existing seven-table schema migrated successfully.
- `alembic check`: **No new upgrade operations detected**.

## Unverified / outstanding

- Frontend production build and interactive browser QA (npm installation stalled in the generation environment).
- No live cloud deployment yet.
- Account invitations are not emailed; membership owner can add existing registered users.
- No balance, settle-up, payments, budget limits/alerts, receipt OCR or payment-error flags.

## Week 2 demo steps

Register → add personal expense → edit/delete → inspect dashboard → create group → add pre-registered roommate → create shared expense → inspect equal split and both users' share.

## Week 3 next steps

Full split choices (equal / percentage / exact), balances, settle-up and payment records, personal budgets and alerts, stronger end-to-end tests and deployment. Receipt scanning and incorrect-payment detection remain optional/stretch features, not commitments for Week 3.

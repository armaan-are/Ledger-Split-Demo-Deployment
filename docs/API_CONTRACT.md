# LedgerSplit API contract — Week 2 implemented routes

Base path `/api`; JSON; protected requests authenticate using the HTTP-only `ledgersplit_session` cookie. Frontend sends `credentials: 'include'`. All amounts are **integer cents** (never floating-point currency).

| Method | Path | Request | Success |
|---|---|---|---|
| GET | `/health` | none | `{status,service}` |
| POST | `/auth/register` | `{name,email,password}` | `201 {id,name,email}`, cookie |
| POST | `/auth/login` | `{email,password}` | `{id,name,email}`, cookie |
| GET | `/auth/me` | cookie | `{id,name,email}` |
| POST | `/auth/logout` | none | `{message}`; clears cookie |
| GET | `/expenses` | cookie | visible `ExpenseOutput[]` |
| POST | `/expenses` | `ExpenseInput` | `201 ExpenseOutput` |
| GET | `/expenses/{id}` | cookie | `ExpenseOutput` |
| PUT | `/expenses/{id}` | complete `ExpenseInput` | updated `ExpenseOutput` |
| DELETE | `/expenses/{id}` | cookie | `204` |
| GET | `/dashboard?month=YYYY-MM` | cookie; optional month defaults current UTC month | totals by category |
| GET | `/groups` | cookie | group list with members |
| POST | `/groups` | `{name}` | `201 GroupOutput` |
| GET | `/groups/{id}` | cookie | `GroupOutput` |
| POST | `/groups/{id}/members` | `{email}` (registered account) | `GroupOutput` |

**ExpenseInput:** `{amount_cents:1234,date:"2026-11-17",category:"Food",note:"Lunch",group_id:null}`. `paid_by` is derived from the authenticated user, never accepted from the browser. Date uses ISO `YYYY-MM-DD`. Amount must be positive; `group_id` can be null (personal expense).

**ExpenseOutput:** `{id,paid_by,group_id,amount_cents,date,category,note,splits:[{user_id,share_cents}]}`.

**DashboardOutput:** `{month,personal_spend_cents,shared_spend_cents,expense_count,group_count,categories:[{category,amount_cents}]}`. Group expense totals reflect the signed-in user's stored split share; personal expense totals reflect the full purchase amount. Month covers expense dates in the selected calendar month.

**GroupOutput:** `{id,name,owner_id,members:[{id,name,email}]}`.

**Group split rule (Week 2 preview):** New or edited group expenses divide the bill equally among current members, rounding each share up to a whole cent when necessary. The amount by which the sum of the shares exceeds the bill is set aside for charity. LedgerSplit records this amount for payment separately. Stored splits are preserved until the expense is edited. The payer can edit/delete; group members may view. Only group owners may add existing registered members.

**Errors:** 401 unauthenticated, 403 insufficient permission on an accessible group resource, 404 hidden or missing expense/group, 409 duplicate group member or email, 422 invalid input.

## Planned (not yet implemented)

Week 3: percent and exact splits, balances, settle-up and recorded payments; per-category budgets and 80%/100% alerts. Later if time: receipt scanning, duplicates/incorrect payment flags, recurring expenses, exports. These are not functional Week 2 endpoints.

# 05 · API Specification

> This is the contract between the React frontend and the Express API. Entity fields are in [04_data-model.md](04_data-model.md). Who is allowed to call each route is in [06_rbac.md](06_rbac.md).

**Base path:** `/api` · **Auth:** every request needs `Authorization: Bearer <JWT>` except `/auth/register` and `/auth/login`.

**Response envelope** (every response uses one of these three shapes):
- Success: `{ "success": true, "data": ... }`
- List (paginated): `{ "success": true, "data": [...], "page": 1, "pageSize": 20, "total": 137 }`
- Error: `{ "success": false, "error": { "code": "STRING_CODE", "message": "..." } }`

**Role column** = who may call the route. `M` = Member, `A` = Advisor, `Admin` = Admin, `*` = any signed-in user.

Roles are a superset ladder (each role includes the one below it), so an `M` route also works for Advisors and Admins — but only for *their own* data. The service layer still checks ownership and, for advisor read access, an ACTIVE engagement.

Example: an advisor opens `/advisor/members/123/transactions`. Layer 1 checks their token, Layer 2 checks their role is ADVISOR, Layer 3 checks an ACTIVE engagement links them to member 123. If member 123 ended the engagement, this returns 403.

---

## Auth  `/api/auth`

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| POST | `/register` | public | `{ email, password, fullName }` → creates a **MEMBER**. Returns `{ user, token }`. (You can never pick ADVISOR or ADMIN here.) |
| POST | `/login` | public | `{ email, password }` → `{ user, token }`. |
| POST | `/logout` | `*` | Stateless — the client just throws the token away. |
| GET | `/me` | `*` | The current user (id, role, status, and `hasAdvisorProfile`). |

The `authenticate` middleware reads the token, then loads the fresh user row from the database and uses the DB's current role and status. So a suspended user is rejected right away, and a just-approved advisor gets advisor access on their very next request with no re-login.

## Profile  `/api/users`

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| PATCH | `/me` | `*` | Update `fullName`, `avatarUrl`, `baseCurrency`. |
| PATCH | `/me/password` | `*` | `{ currentPassword, newPassword }`. |

## Ledger — Categories / Wallets / Transactions / Budgets / Goals / Reports  *(Member-owned; Advisors and Admins use these for their **own** money)*

See [04_data-model.md](04_data-model.md) for the full field lists.

A **wallet** is an account (cash, bank, card, or digital). Its balance is calculated from its transactions, never typed in. All balance changes happen inside a single DB transaction, so create/edit/delete/transfer are all-or-nothing.

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| GET / POST | `/categories` | `M` | List (system + your own) / create a **custom** category. |
| PATCH / DELETE | `/categories/:id` | `M` | Edit / delete your own custom category (only if nothing uses it). |
| GET / POST | `/wallets` | `M` | List your accounts with balances / create one (cash/bank/card/digital). |
| GET / PATCH / DELETE | `/wallets/:id` | `M` | Read / edit (not the balance) / delete. Returns **409** if the wallet still has transactions. |
| GET | `/transactions` | `M` | **Search & filter** (search surface #1) — `q` (matches title + note), `type, categoryId, walletId, dateFrom, dateTo, sort, page, pageSize`. |
| POST | `/transactions` | `M` | Create `{ type, amount, title, note?, walletId, toWalletId?, categoryId?, occurredAt }`. Updates the wallet balance atomically. A **TRANSFER** needs two different wallets you own; it debits one and credits the other in the same DB transaction. |
| GET / PATCH / DELETE | `/transactions/:id` | `M` | Read / edit / delete. Editing undoes the old amount, then applies the new one (all inside one DB transaction). |
| POST | `/transactions/:id/receipt` | `M` | `multipart/form-data` image → sets `receiptUrl`. Images only, size-limited; never changes a balance. |
| POST | `/wallets/:id/adjust` | `M` | Set a corrected balance → posts a signed **ADJUSTMENT** transaction for the difference (can move the balance up or down). |
| GET / POST / PATCH / DELETE | `/budgets` , `/budgets/:id` | `M` | Monthly limits (overall or per-category). Each item includes computed `spent, remaining, status`. |
| GET / POST / PATCH / DELETE | `/goals` , `/goals/:id` | `M` | Savings goals. |
| POST | `/goals/:id/contribute` | `M` | `{ amount }` → adds to `savedAmount`. When the target is reached the goal auto-marks **ACHIEVED** (the completion logic). |
| GET | `/reports/summary` | `M` | Period totals: income, expense, and net for a date range. |

> `/reports/cashflow` (a time series) and `/reports/by-category` (a category breakdown) are planned for v2 — see [docs/future/deferred-features.md](future/deferred-features.md).

## Advisor application & approval  `/api/advisor-applications`

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| POST | `/` | `M` | Apply to become an advisor: `{ pitch }` → status `PENDING`. |
| GET | `/me` | `*` | My own application status. |
| GET | `/` | `Admin` | The application queue; filter with `?status=PENDING`. |
| PATCH | `/:id` | `Admin` | Decide in one step: `{ status: "APPROVED" | "REJECTED" }`. Approval sets `role=ADVISOR` and creates the 1:1 AdvisorProfile. |

## Advisor marketplace (browse)  `/api/advisors`  *(any signed-in user)*

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| GET | `/` | `*` | **Discover advisors** (search surface #2). Filters: `q` (headline/bio), `expertise`, `openForWork=true`, `minRating`, `sort`, pagination. |
| GET | `/:id` | `*` | A public advisor profile: bio, expertise, services, reviews, average rating. |

## Advisor provider area  `/api/advisor`  *(Advisor only — Admins are deliberately NOT allowed here)*

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| GET / PUT | `/profile` | `A` | View / edit your own `AdvisorProfile` (headline, bio, tags). |
| PATCH | `/profile/availability` | `A` | `{ isOpenForWork }` — toggle whether you show up in discovery. |
| GET / POST | `/services` | `A` | List / create services (`title, description, pricingType, amount, interval?`). |
| PATCH / DELETE | `/services/:id` | `A` | Edit / retire (`isActive=false`) a service. |
| GET | `/members` | `A` | Your clients — members you have an `ACTIVE` engagement with (summary tiles). |
| GET | `/members/:memberId/summary` | `A` | **Read-only** summary of that member. **403** unless an ACTIVE engagement links you to them. |
| GET | `/members/:memberId/transactions` | `A` | Read-only member transactions (same filters as the ledger; engagement-scoped). |
| GET | `/members/:memberId/budgets` `/goals` | `A` | Read-only budgets and goals for that member (engagement-scoped). |

These advisor read-only routes reuse the same query functions as the member ledger, just with the client's `memberId`. Writes are disabled. Advisor read access covers transactions, budgets, goals, and the summary only — nothing else.

## Engagements  `/api/engagements`  *(the hire → connect flow)*

An **engagement** is the paid link between a member and an advisor. States: `REQUESTED → ACTIVE → ENDED/REJECTED`. An **ACTIVE** engagement is the only thing that grants advisor read access.

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| POST | `/` | `M` | Hire an advisor: `{ advisorId, serviceId }` → creates a `REQUESTED` engagement plus a **simulated** Payment. |
| GET | `/` | `M` or `A` | My engagements (as client if member, as provider if advisor); filter with `?status=`. |
| GET | `/:id` | `M` or `A` | One engagement (participants only). |
| PATCH | `/:id/accept` | `A` | Advisor accepts → `ACTIVE` (read access turns on). |
| PATCH | `/:id/reject` | `A` | Advisor rejects → `REJECTED` (payment marked `REFUNDED_SIM`). |
| PATCH | `/:id/end` | `M` or `A` | Either party ends → `ENDED` (read access turns off; the next advisor read returns 403). |

## Payments (SIMULATED)  `/api/payments`

> Payments are **fake** (simulated) in v1 — there is no real payment gateway. They are clearly labelled as simulated everywhere.

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| GET | `/` | `M` or `A` | My payments (paid as a member, received as an advisor), grouped by engagement. |

## Recommendations / action items  `/api/recommendations`

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| POST | `/` | `A` | Create an action item for an engaged member: `{ engagementId, title, body, topic }`. **403** if the engagement is not `ACTIVE`. |
| GET | `/` | `M` or `A` | Member sees received items; advisor sees sent items. Filter `?engagementId=&status=`. |
| PATCH | `/:id` | `M` | Member sets `{ status: "COMPLETED" | "DISMISSED" }` — this drives the progress both sides see (the completion logic). |

## Reviews  `/api/reviews`

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| POST | `/` | `M` | Rate an advisor after an engagement: `{ engagementId, rating, comment }`. One review per engagement. Updates the advisor's average rating. |
| GET | `/advisor/:advisorId` | `*` | Public reviews for an advisor (shown on their profile). |

## Reports / moderation  `/api/reports`

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| POST | `/` | `*` | Flag another user: `{ reportedUserId, reason, description }` → status `OPEN`. |
| GET | `/` | `Admin` | The moderation queue; filter with `?status=`. |
| PATCH | `/:id` | `Admin` | Resolve: `{ status, adminNote? }`. May trigger a user suspension. |

## Admin  `/api/admin`  *(Admin platform ops — no god-mode; admins CANNOT read a member's private finances)*

| Method | Path | Role | Purpose |
|--------|------|------|---------|
| GET | `/users` | `Admin` | List / search users. |
| PATCH | `/users/:id/status` | `Admin` | Suspend or reactivate a user. |
| GET / POST / PATCH / DELETE | `/categories` | `Admin` | Manage the **system** categories everyone shares. |
| GET | `/insights` | `Admin` | Platform **aggregate** stats only: users by role, active engagements, simulated GMV, open reports, rating distribution — never any member's raw records. |

*(The advisor-application queue and the moderation queue live under their own routes above.)*

---

## Standard error codes

| Code | HTTP | When |
|------|------|------|
| `VALIDATION_ERROR` | 400 | Body or query failed validation |
| `UNAUTHENTICATED` | 401 | Missing, invalid, or expired token; or the user is suspended |
| `FORBIDDEN` | 403 | Wrong role; advisor without an `ACTIVE` engagement; accessing another user's data; admin trying to reach private finances |
| `NOT_FOUND` | 404 | Resource missing or not visible to the caller |
| `CONFLICT` | 409 | Deleting a wallet that still has transactions; duplicate email; duplicate review; duplicate open engagement |
| `INTERNAL` | 500 | Unexpected server error |

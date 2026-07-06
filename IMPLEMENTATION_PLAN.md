# FinPilot — v1 Implementation Plan (college build)

## Context

All the design docs in `docs/` are written (vision, requirements, architecture, data model, API spec, RBAC), but **no code exists yet** — `client/` and `server/` are empty. This plan turns those docs into a **step-by-step build order**. Each step is a small, working slice you can demo on its own. The steps are ordered so each one only needs things already built, and every graded college requirement is covered by a specific step.

**Stack:** React + TypeScript (Vite) frontend, Express + TypeScript backend, PostgreSQL database, TypeORM, and JWT for login and roles. Payments are **simulated (fake, clearly labelled)**, and there is no AI. The backend is split by layer, with each file named after its feature — folders: `server/src/{entities, controllers, services, routes, dto, middlewares, utils, common, config}/`.

**The three roles build on each other (a "superset ladder"):**
- **Member** = the base user. Manages their own money (wallets, transactions, budgets, goals). Can browse and hire advisors, and can apply to become an advisor.
- **Advisor** = a member whose application an admin approved. Keeps every member power, and adds a public profile, services to sell, and **read-only** access to clients who hired them.
- **Admin** = a member with platform powers. Approves advisor applications, handles reports (can suspend users), sees aggregate insights, and manages users and system categories. An admin **cannot** read a member's private finances (no god-mode).

**What the app is:** a personal money-tracker plus an advisor marketplace — **14 main database tables (entities)**. On the ledger side: wallets (accounts), transactions, budgets, goals. On the marketplace side: a member hires an approved advisor, who then gets read-only access and gives them action items.

**The 14 entities:** User, Wallet, Category, Transaction (the core entity), Budget, Goal, AdvisorApplication, AdvisorProfile, Service, Engagement, Payment (simulated), Recommendation, Review, Report.

**How to build it:** each step is *one group of backend endpoints plus the screen that uses them*, working end-to-end. Build the must-haves in order; only add extras if you are ahead (there is a trim list at the end). Be realistic — this is a lot for one student by ~week 11, so the order puts every graded requirement early. You still pass the rubric even if you run out of time before the end.

---

## Rules you must not get wrong (examiners will check these)

These are the things an examiner is most likely to poke at. Build them correctly from the start rather than fixing them later.

1. **The role check is an explicit list of allowed roles, not a "rank" comparison.** Each route lists the exact roles allowed: `roleGuard('MEMBER')` allows `{MEMBER, ADVISOR, ADMIN}` (everyone can do member things); `roleGuard('ADVISOR')` allows `{ADVISOR}` **only** (an admin is deliberately *not* allowed on `/advisor/*` routes — see [docs/06_rbac.md](docs/06_rbac.md)); `roleGuard('ADMIN')` allows `{ADMIN}` only. Why an allow-set and not a rank? If you ranked roles by number and checked "is your rank high enough," an admin would slip into advisor-only routes and silently gain advisor powers over clients. Example: an admin opens `/advisor/members/123/transactions`; the allow-set for that route is `{ADVISOR}`, so the admin gets 403.

2. **Only one place checks the advisor↔member link.** Write a single function `assertActiveEngagement(advisorId, memberId)` in `engagement.service.ts`, and reuse it everywhere an advisor touches a member (reading their data, writing recommendations, leaving reviews). Don't also make it a middleware — the check needs the member's id from the data and is called from places that aren't routes.

3. **Every finance read/query function takes `ownerId` as a parameter** — don't hard-code `req.user.id` inside it. The controller passes `req.user.id` when a member views their own data, and passes `memberId` when an advisor views a client's. This is what lets the advisor's read-only screens (M7) reuse the same queries from M2/M3 (transactions, budgets, goals, summary) instead of rewriting them.

4. **A wallet balance is calculated, and only ever changed inside a database transaction** (all-or-nothing: it all saves together or nothing does). Create, edit, delete, and transfer all go through `dataSource.transaction(...)`. Editing works by **undoing the old amount, then applying the new one**. This rule and rule #2 are the two things you should be able to explain on a whiteboard from memory at viva. Example: a transfer debits wallet A and credits wallet B; if the credit fails, the debit is rolled back too, so no money vanishes.

5. **Store money as `numeric(14,2)` and do the math with decimals, never plain JavaScript numbers.** JS floats give rounding errors — `0.1 + 0.2` isn't exactly `0.3`, an easy viva trap. A `utils/money.ts` helper (decimal strings, or integer paise) does the arithmetic; the frontend `Money` component only *displays* it, never calculates.

6. **`authenticate` reloads the fresh user from the database on every request.** The JWT carries only `sub` (userId) and `role`, but the middleware then loads the current user row and trusts the **database's** `role` and `status`, not the token's. Two payoffs: a **suspended** user is rejected right away (`status = SUSPENDED` → 401/403), and a **freshly approved advisor** gets advisor access on their **next request with no log-out/log-in step**. (There is no "re-login after approval" step in v1 — the DB reload replaces it.)

7. **A TRANSFER needs two *different* wallets, both owned by the same member.** It debits one and credits the other inside the same database transaction. Reject a transfer to the same wallet, or to a wallet owned by someone else.

8. **An ADJUSTMENT carries a signed delta** — it can move a balance UP or DOWN, so do **not** force `amount > 0` for ADJUSTMENT. Every other type (INCOME, EXPENSE, TRANSFER) keeps `amount > 0`. Example: a `-50.00` ADJUSTMENT lowers a wallet to match a real-world count.

9. **All permission checks happen on the server (the API), not just in the UI.** The frontend `RoleGuard` only hides things for a nicer experience (add a code comment saying so). Every rule is re-checked server-side in **three layers**: `authenticate` confirms who you are and reloads the fresh user (Layer 1), `roleGuard` confirms your role is in the allow-set (Layer 2), and an ownership / `assertActiveEngagement` check confirms this specific record is yours to touch (Layer 3). Example: an advisor opens `/advisor/members/123/transactions`. Layer 1 checks their token and loads their user row, Layer 2 checks their role is ADVISOR, Layer 3 checks an ACTIVE engagement links them to member 123 — if member 123 ended it, this returns 403.

10. **Protect the database with `onDelete` rules and add the search indexes.** Use `onDelete RESTRICT` on Transaction→Wallet (so you **can't delete a wallet that still has transactions — return 409**) and `onDelete CASCADE` on user-owned rows (so deleting a user cleans up their data). Declare these `@Index`es on the entities so TypeORM builds them: `Transaction(userId, occurredAt)`, `Transaction(categoryId)`, `Transaction(walletId)`, `Engagement(advisorId, status)`, `Engagement(memberId, status)`, `AdvisorProfile(isOpenForWork)`, `Report(status)`. These make the two search surfaces fast.

---

## What to install and set up once (M0)

- **Install:** Node (LTS version) and PostgreSQL. Create an empty database, e.g. `finpilot`.
- **`server/` setup** — run `npm init`, then set up TypeScript. In `tsconfig.json` turn on **`experimentalDecorators`, `emitDecoratorMetadata`, and `strict`** (forgetting the two decorator options is the single most common TypeORM setup bug). Packages: `express typeorm pg reflect-metadata bcrypt jsonwebtoken class-validator class-transformer dotenv cors multer`; dev packages: `typescript ts-node nodemon @types/* eslint prettier`. npm scripts: `dev` (nodemon → ts-node), `build`, `start`, `seed`, `lint`, `format`. Commit a **`.env.example`** listing every setting: `PORT, NODE_ENV, DB_* / DATABASE_URL, JWT_SECRET, JWT_EXPIRES_IN, CORS_ORIGIN, BCRYPT_ROUNDS, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME`.
- **`client/` setup** — start from Vite's `react-ts` template. Packages: `react-router-dom axios`, plus `tailwindcss`, `react-hook-form`, `recharts` (for charts), and a toast library. In `.env`: `VITE_API_BASE_URL=http://localhost:4000/api`.
- **`config/env.ts`** — load `dotenv` first, read the environment once, and **stop the server immediately if `JWT_SECRET` or the database details are missing** (fail fast).
- **`config/data-source.ts`** — set up `AppDataSource` with `synchronize: NODE_ENV !== 'production'`, so TypeORM builds the tables from your entities. **This is the college's hard rule** of no manual table creation — add a comment saying it's deliberate. The `entities` list and `app.ts` are **files you keep adding to** as each step introduces a new entity or router.

---

## Build order (each step is demoable on its own)

> The order follows dependencies: build the backend for a slice, then its screen. Keep adding to `data-source.entities[]` and the routers in `app.ts` as you go.
>
> **Every frontend data screen must handle loading / empty / error states** (this is graded). Use one shared wrapper or hook so every screen does it the same way.

### M0 — Skeleton
- **Backend:** `env.ts`, `data-source.ts`, `common/AppError.ts` (error types matching the exact codes in [docs/05_api-spec.md](docs/05_api-spec.md): `VALIDATION_ERROR / UNAUTHENTICATED / FORBIDDEN / NOT_FOUND / CONFLICT / INTERNAL`), `common/response.ts` (`ok/list/fail` helpers for the standard response shape), `middlewares/errorHandler.ts` plus a `notFoundHandler`, `app.ts` / `server.ts`, and a `/api/health` route. Add empty interface stubs `common/PaymentService.ts` and `common/AIService.ts` (interfaces only — reserved seams). Redis / StorageService seams stay as interfaces too.
- **Frontend:** the Vite app runs, `services/api.ts` sets up axios with the base URL, a basic layout, and a call to the health route.
- **Demo:** the server starts and connects to the database, the client loads, and the health check works end-to-end.

### M1 — Login + roles  *(the foundation everything needs)*
- **Backend:** the `User` entity (role is one of `MEMBER|ADVISOR|ADMIN`, plus a status and a bcrypt-hashed password). `auth.service` (register hashes the password; login checks it and returns a signed JWT holding `{sub, role}`; logout; `me`), `auth.controller`, `auth.routes` (`/register`, `/login`, `/logout`, `/me`), with request bodies validated by `middlewares/validate.ts`. `middlewares/auth.ts` — **`authenticate` reads the token, then loads the fresh user row and attaches `req.user` using the DB's current role + status, rejecting a suspended user** (rule #6). `middlewares/roleGuard.ts` — the **allow-set** check (rule #1). `utils/seed.ts` creates the **admin** account.
- **Frontend:** `context/AuthContext` (stores the token; provides `login/logout/refreshMe`), an axios interceptor (adds the token; handles 401s), `ProtectedRoute` and `RoleGuard` (UI-only), login and register pages, and three **empty** dashboards each role is redirected to.
- **Tests (write now):** `auth.test.ts` (register / login / me / reject bad token); `roleGuard.test.ts` — a member hitting an admin route = 403, **and** an admin hitting an `/advisor/*` route = 403.
- **Covers:** JWT login, RBAC layers 1–2, role-based routing.

### M2 — The ledger core (getting balances right)
- **Backend:** `Category` (system-wide OR a member's own custom one), `Wallet` (an account: cash / bank / card / digital; CRUD; **balance is calculated from transactions, never typed in**; you **can't delete one that still has transactions — return 409**), and `Transaction` (the core entity). Transaction fields: `id, userId, walletId, toWalletId (null; TRANSFER only), categoryId (null), type (INCOME|EXPENSE|TRANSFER|ADJUSTMENT), amount numeric(14,2), title, note, receiptUrl (null), occurredAt`. Rules: **balance changes happen inside a DB transaction** (rule #4); editing undoes-then-reapplies; a TRANSFER needs two different owned wallets (rule #7); ADJUSTMENT carries a signed delta, all other types are `amount > 0` (rule #8); **every list/get function takes `ownerId`** (rule #3). Add `utils/money.ts`. Add the `@Index`es and `onDelete` rules from rule #10.
- **Frontend:** an Accounts page (CRUD), a Transactions page (list plus a create/edit/delete form with title and note), and a `Money` component (display only).
- **Test (write now):** `walletBalance.test.ts` — **force a transfer to fail partway → check both balances are unchanged** (proves the DB-transaction rollback).
- **Demo:** create accounts and transactions; balances stay correct through edits, deletes, and transfers.
- **Covers:** the core entity (`Transaction` — title, note/description, occurredAt/date, category/type, receiptUrl/media, userId/ownership), data integrity, and database constraints.

### M3 — More ledger features
- **Backend:** transaction **search and filtering** (`q` = title+note, plus `type, categoryId, walletId, dateFrom, dateTo, sort, page, pageSize`) — this is **search surface #1**; `Budget` (monthly limit, overall or per-category, with spent / remaining / status worked out); `Goal` (savings target with contributions, and **auto-marks ACHIEVED** — the guaranteed "completion logic"); receipt upload (`multer` saves an image to `receiptUrl`, images only, size-limited, with **no effect on balances**); a basic `reports/summary`.
- **Frontend:** a filter bar, a budgets page, a goals page, a receipt-upload control, and summary tiles.
- **Covers:** advanced search and filtering; completion logic (goal auto-achieve — the safe version that must not be cut).

### M4 — Member dashboard
- **Frontend only:** pull together income vs expense, budget status, goal progress, and recent transactions — all from endpoints that already exist.
- **Covers:** role-based UI (dashboard #1).

### M5 — Applying to be an advisor → admin approval
- **Backend:** `AdvisorApplication` (a member applies → status PENDING); an admin `PATCH` to approve or reject, which **in one step** sets `User.role = ADVISOR` and creates the `AdvisorProfile` (one-to-one with User). Update `/auth/me` to also return `hasAdvisorProfile`. (No re-login needed — the freshly approved advisor gets access on their next request, per rule #6.)
- **Frontend:** a "Become an advisor" page and the admin's application queue.
- **Covers:** role change, one-to-one relationship, admin approval flow.

### M6 — Advisor profile, services, and discovery
- **Backend:** `AdvisorProfile` CRUD plus an `isOpenForWork` toggle; `Service` CRUD (one-time or recurring price); advisor **discovery** (`q, expertise, openForWork, minRating, sort, pagination`) and a public profile view — this is **search surface #2**.
- **Frontend:** the advisor profile editor, a services manager, a discover-advisors list, and a public profile view.
- **Covers:** one-to-many relationship (AdvisorProfile → Service), a second search surface.

### M7 — Hiring, simulated payment, and read-only access  *(the RBAC highlight)*
- **Backend:** `Engagement` (moves through REQUESTED → ACTIVE → ENDED/REJECTED) plus `Payment` (a one-time **simulated** `charge()` via the `PaymentService` stub — clearly labelled fake). An **ACTIVE** engagement is the **only** thing that grants advisor read access. Use the single `assertActiveEngagement`. The advisor's read-only view of a member **reuses the M2/M3 query functions with `memberId`** — transactions, budgets, goals, and a summary — **with all writing disabled**. Ending the engagement flips its status, so the check fails on the very next request.
- **Frontend:** the hire flow (pick a service → simulated payment), the advisor's client list with read-only member finance views, and controls to accept / reject / end an engagement.
- **Test (write now):** `engagementScope.test.ts` — read = 200 → end the engagement → the same read = 403.
- **Demo (practise this):** the advisor reads a member's finances (200) → the member ends the engagement → the same read now returns **403**.
- **Covers:** a self-referential many-to-many relationship with state (Member↔Advisor via Engagement), engagement-scoped RBAC (Layer 3), and simulated payments.

### M8 — The coaching loop
- **Backend:** `Recommendation` (an advisor creates one inside an ACTIVE engagement; the member marks it `COMPLETED` or `DISMISSED`).
- **Frontend:** a recommendation composer for the advisor, and an action-items panel with completion for the member.
- **Covers:** the review/completion logic (the real coaching loop; Engagement → many Recommendations).

### M9 — Trust, moderation, admin, and the other dashboards
- **Backend:** `Review` (one per engagement, after it's been active; **updates the advisor's average rating**); `Report` (any user flags another; goes OPEN → RESOLVED, and can suspend a user — a self-referential User↔User relationship); admin `insights` (**aggregate totals only — never anyone's raw finances**); `/admin/users` (list + suspend / reactivate); and `/admin/categories` for managing system categories.
- **Frontend:** the review flow, report-a-user, the admin moderation queue, admin insights, the advisor and admin dashboards, and profile edit + change-password.
- **Covers:** ratings, moderation, dashboards #2 and #3, and the User↔User relationship (reports).

### M10 — Finish and get ready to submit
- **Seed data:** one user of each role, plus sample finances, one ACTIVE engagement, one recommendation, and one review.
- **Submission:** a README with run steps, the `ai_usage.md` quantification (**keep it under 30%** — mark the balance logic and engagement check as written/understood by you), `prompt-history.md`, and the correct zip/folder layout the project doc asks for.
- **Confirm the four tests are green:** `auth.test`, `roleGuard.test`, `walletBalance.test`, `engagementScope.test`.

---

## How to check it works

**Run it locally:** start PostgreSQL → `cd server && npm run seed && npm run dev` (port 4000) → `cd client && npm run dev` (port 5173) → log in as each seeded role.

**Automated tests (`npm test` in `server/`):** the four tests (`auth`, `roleGuard`, `walletBalance`, `engagementScope`) are your proof for the RBAC, data-integrity, and engagement-access requirements. Treat them as required, not optional. Each was written inline with its milestone (M1, M1, M2, M7), not saved for the end.

**Manual walkthrough — match it one-to-one to the acceptance list in [docs/02_requirements.md](docs/02_requirements.md) §8.** Practise these especially: (a) balances stay right across edit / delete / transfer, **including when a write fails and rolls back**; (b) transaction search with several filters at once; (c) a suspended user is rejected on their next request; (d) apply → approve → advisor features appear **with no re-login**; (e) hire → simulated payment → accept → advisor reads read-only → **end → 403**; (f) recommendation → member completes it → progress updates; (g) member reviews the advisor → the rating updates; (h) report → admin suspends the user; (i) an admin is refused a member's raw transactions (**403 / the route doesn't exist**).

---

## Minimum-pass tier, and what to drop if you run short

**Minimum-pass tier (this alone still passes the rubric — protect this order):**
- **M0–M3** — RBAC, the core entity, data integrity, one search surface, and goal completion logic.
- **M4** — the member dashboard.
- **A thin M5→M7 marketplace spine** — apply → approve → hire → engagement, ending in the 403 read-only check.
- **M9** — reviews plus report / suspend.
- The **four tests**, plus the **seed + README + `ai_usage.md`** (under 30%).

**Must-have (each one is a graded item):** everything in the minimum-pass tier, plus the allow-set `roleGuard`, the single `assertActiveEngagement`, `ownerId` on every read, the balance-in-a-DB-transaction rule, and loading/empty/error states on every data screen.

**Already deferred to v2 — do not build in v1** (design detail lives in [docs/future/deferred-features.md](docs/future/deferred-features.md)): the **portfolio layer** (Asset, Liability, net worth), **RecurringRule + auto-posting** (salary / EMI / SIP posting on a schedule), **Message + in-app chat**, and **Notification + the notify() function + the bell**. Don't add columns, entities, or business rules for these in v1.

**Nice-to-have (cut in this order, first to last):** the cashflow / by-category report charts → the large UI kit (build ~6 basics — Table, Modal, Money, StatCard, form fields — and inline the rest) → the moderation INVESTIGATING state / admin notes → extra seed data → frontend tests → Redis / AIService (interfaces only, already reserved seams).

**Never cut:** M1 RBAC enforced on the server, M2 balance integrity + its test, at least one search surface, all three dashboards, the M7 403 read-only check + its test, at least one completion-logic feature (goal auto-achieve or recommendation completion), M9 review ratings + report / suspend, and the submission docs.

---

## Where to start once this is approved

Build M0 then M1 first (the foundation), then work through the steps in order. A good first deliverable: **set up `client/` and `server/`** (config, data-source, common, middlewares, `app.ts`/`server.ts`, the health route) plus the **`User` entity, login, the fresh-user `authenticate`, the allow-set `roleGuard`, and the admin seed** — in other words, ship M0 + M1 as the first working slice, with the `auth` and `roleGuard` tests green.

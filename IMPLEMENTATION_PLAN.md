# FinPilot — v1 Implementation Plan (college build)

## Context

All the design docs in `docs/` are written (vision, requirements, architecture, data model, API spec, RBAC), and the build has **started** — the M0 skeleton is mostly running (`server/` boots and connects to Postgres; `client/` is scaffolded). This plan turns those docs into a **step-by-step build order**. Each step is a small, working slice you can demo on its own. The steps are ordered so each one only needs things already built, and every graded college requirement is covered by a specific step.

**Stack:** React + TypeScript (Vite) frontend, Express + TypeScript backend, PostgreSQL database, TypeORM, and JWT for login and roles. Payments are **simulated (fake, clearly labelled)**, and there is no AI. The backend is split by layer, with each file named after its feature — folders: `server/src/{entities, controllers, services, routes, dto, middlewares, utils, common, config}/`.

**The three roles build on each other (a "superset ladder"):**
- **Member** = the base user. Manages their own money (wallets, transactions, budgets, goals). Can browse and hire advisors, and can apply to become an advisor.
- **Advisor** = a member whose application an admin approved. Keeps every member power, and adds a public profile, services to sell, and **read-only** access to clients who hired them.
- **Admin** = a member with platform powers. Approves advisor applications, handles reports (can suspend users), sees aggregate insights, and manages users and system categories. An admin **cannot** read a member's private finances (no god-mode).

**What the app is:** a personal money-tracker plus an advisor marketplace — **14 main database tables (entities)**. On the ledger side: wallets (accounts), transactions, budgets, goals. On the marketplace side: a member hires an approved advisor, who then gets read-only access and gives them action items.

**The 14 entities:** User, Wallet, Category, Transaction (the core entity), Budget, Goal, AdvisorApplication, AdvisorProfile, Service, Engagement, Payment (simulated), Recommendation, Review, Report.

**How to build it:** each step is *one group of backend endpoints plus the screen that uses them*, working end-to-end. Build the must-haves in order; only add extras if you are ahead (there is a trim list at the end). Be realistic — this is a lot for one student by ~week 11, so the order puts every graded requirement early. You still pass the rubric even if you run out of time before the end.

---

## Progress at a glance

| Milestone | Status |
|-----------|--------|
| **M0** — Skeleton (health check end-to-end) | **DONE ✅** *(optional: fail-fast check)* |
| **M1** — Login + roles | NOT STARTED |
| **M2** — The ledger core (balances) | NOT STARTED |
| **M3** — More ledger features (search, budgets, goals, receipts, summary) | NOT STARTED |
| **M4** — Member dashboard | NOT STARTED |
| **M5** — Advisor application → admin approval | NOT STARTED |
| **M6** — Advisor profile, services, discovery | NOT STARTED |
| **M7** — Hiring, simulated payment, read-only access | NOT STARTED |
| **M8** — The coaching loop (recommendations) | NOT STARTED |
| **M9** — Trust, moderation, admin, other dashboards | NOT STARTED |
| **M10** — Finish and submit | NOT STARTED |

**M0 is complete.** The full mandatory stack is wired end-to-end (React → Express → TypeORM → Postgres), with the consistent error envelope, layered folders, the `/api/health` route via the aggregator, both reserved-seam interface stubs (`PaymentService`, `AIService`), and the client health panel showing a live "API is up" (verified in the browser). *Only optional item left:* verify the fail-fast — temporarily remove `JWT_SECRET` from `server/.env` and confirm the server exits with a clear message instead of starting.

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
- **`config/data-source.ts`** — set up `AppDataSource` with `synchronize: NODE_ENV !== 'production'`, so TypeORM builds the tables from your entities. **This is the college's hard rule** of no manual table creation — add a comment saying it's deliberate. The `entities` list (in `data-source.ts`) and `routes/index.ts` (the router aggregator) are **files you keep adding to** as each step introduces a new entity or router.
- **Reserved seams (interfaces only in v1):** `PaymentService` (implemented as a fake in M7), `AIService` (never implemented in v1), Redis (unused in v1), and `StorageService` (the M3 multer-to-local-disk receipt/profile upload IS this seam's v1 implementation; S3 later). Keep the interface list consistent — every upload and payment path goes through one of these seams.

---

## Build order (each step is demoable on its own)

> The order follows dependencies: build the backend for a slice, then its screen. Keep adding entities to `data-source.entities[]` and routers to `routes/index.ts` (the aggregator) as you go — `app.ts` itself stays stable.
>
> **Every frontend data screen must handle loading / empty / error states** (this is graded). Use one shared wrapper or hook so every screen does it the same way.
>
> Checkboxes below are granular — one per file / endpoint / rule / screen. `[x]` = done and running; `[ ]` = not done.

---

## M0 — Skeleton (backend + client bootstrap, health check end-to-end) — DONE ✅
*Goal:* Get an empty-but-running full-stack skeleton — server boots, connects to Postgres, exposes `/api/health`, and the React client calls it and shows the result.
*Depends on:* nothing (this is the foundation).

**Backend**
- [x] `server/src/config/env.ts` — load `dotenv` first, read env once, expose typed config; **fail fast** (throw + exit) if `JWT_SECRET` or DB details missing. Reads `PORT, NODE_ENV, DB_*/DATABASE_URL, JWT_SECRET, JWT_EXPIRES_IN, CORS_ORIGIN, BCRYPT_ROUNDS, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME`.
- [x] `server/src/config/data-source.ts` — `AppDataSource` (PostgreSQL); `synchronize: NODE_ENV !== 'production'` with a comment saying it is deliberate (college's no-manual-tables rule); `entities: []` to be appended to as each entity is built.
- [x] `server/src/common/AppError.ts` — base `AppError` + subclasses mapping to the exact API codes: `ValidationError (VALIDATION_ERROR/400)`, `UnauthenticatedError (UNAUTHENTICATED/401)`, `ForbiddenError (FORBIDDEN/403)`, `NotFoundError (NOT_FOUND/404)`, `ConflictError (CONFLICT/409)`, `InternalError (INTERNAL/500)`.
- [x] `server/src/common/response.ts` — `ok(res, data)`, `list(res, data, {page, pageSize, total})`, `fail(res, code, message)` helpers producing the standard envelope (`{success, data}` / `{success, data, page, pageSize, total}` / `{success:false, error:{code, message}}`).
- [x] `server/src/middlewares/errorHandler.ts` — central error handler (maps `AppError` → its code/status, unknown → `INTERNAL/500`) **plus** `notFoundHandler` for unmatched routes; both wired into `app.ts`.
- [x] `server/src/app.ts` — Express app: request logger, `cors` (from `CORS_ORIGIN`), `express.json()`, then mount the API via the `routes/index.ts` aggregator (`app.use('/api', apiRoutes)`), then `notFoundHandler` and `errorHandler` **last**.
- [x] `server/src/server.ts` — `AppDataSource.initialize()` then `app.listen(PORT)`; boots and connects to Postgres.
- [x] backend layer folders exist: `common, config, controllers, dto, entities, middlewares, routes, services, utils`.
- [x] `server/src/common/PaymentService.ts` — **interface stub only** (reserved seam): `ChargeInput` + `charge()`/`refund()` signatures, no implementation. Real (simulated) impl lands in M7.
- [x] `server/src/common/AIService.ts` — **interface stub only** (reserved seam): `categorize`/`summarizeSpending`/`answer` signatures; not implemented in v1.
- [x] `server/src/routes/health.routes.ts` — `GET /api/health` returns `ok(res, { status: 'up', time })` in the standard envelope; uses a **relative path** (`router.get('/')`).
- [x] `server/src/routes/index.ts` — the **API router aggregator**: mounts each feature router under its prefix (`router.use('/health', healthRoutes)`); `app.ts` mounts it once at `/api`. Every future router is added here, not in `app.ts`.

**Frontend**
- [x] client scaffolded (Vite `react-ts`); `axios` + `react-router-dom` installed; `client/.env` has `VITE_API_BASE_URL=http://localhost:4000/api`.
- [x] `client/src/services/api.ts` — axios instance with `baseURL: import.meta.env.VITE_API_BASE_URL`; **request** interceptor placeholder (attaches the JWT in M1) and **response** interceptor placeholder (handles 401 in M1).
- [x] `client/src/App.tsx` + `client/src/index.css` (design-system theme tokens + `.card`/`.badge`/layout classes, light **and** dark) + `client/src/components/Card.tsx` — the reusable app shell (header + main) rendering the health panel; the theme, layout, and `Card` are the base every real page reuses.
- [x] health-check call — `App.tsx` calls `GET /api/health` via the axios instance on load and shows **loading / "API is up" / "unreachable"** states (the loading/empty/error pattern for every data screen). Verified end-to-end in the browser.

**Tests**
- (none specified for M0)

**Done when (acceptance):**
- [x] `npm run dev` in `server/` starts on port 4000 and logs a successful Postgres connection.
- [x] Hitting `GET http://localhost:4000/api/health` returns the success envelope.
- [x] `npm run dev` in `client/` loads on 5175 and visibly shows the health result fetched from the API.
- [ ] Server exits immediately with a clear message when `JWT_SECRET` or DB env is missing (fail-fast verified).
*Covers (graded requirement):* mandatory stack wired end-to-end; consistent error envelope; layered folder structure; reserved seams for simulated payments / AI.

---

## M1 — Login + roles (the foundation everything needs) — NOT STARTED
*Goal:* JWT register/login/logout/me, the `User` entity, the fresh-user `authenticate` (Layer 1) and allow-set `roleGuard` (Layer 2), the seeded admin, and a role-aware frontend (AuthContext, interceptor, ProtectedRoute/RoleGuard, login/register pages, three empty dashboards).
*Depends on:* M0 (config, data-source, common helpers, error handler, app/server).

**Backend — entity**
- [ ] `server/src/entities/User.ts` — fields: `id uuid PK`, `email varchar unique lowercased`, `passwordHash varchar (bcrypt)`, `fullName varchar`, `role enum MEMBER|ADVISOR|ADMIN default MEMBER`, `status enum ACTIVE|SUSPENDED default ACTIVE`, `baseCurrency char(3) default 'INR'`, `avatarUrl varchar null`, `createdAt`, `updatedAt`. Unique index on `email`. Postgres enum types for `role` and `status`. Add `User` to `data-source.entities[]`.

**Backend — DTOs / validation**
- [ ] `server/src/dto/auth.dto.ts` — `RegisterDto { email, password, fullName }`, `LoginDto { email, password }`. Validation rules: email valid + lowercased; password ≥ 8 chars with upper + lower + digit (per §5). `role` is **never** accepted from the client (always forced MEMBER).
- [ ] `server/src/middlewares/validate.ts` — generic body/query validator (class-validator/class-transformer or manual) → throws `ValidationError` (`VALIDATION_ERROR/400`) with field messages.

**Backend — service**
- [ ] `server/src/services/auth.service.ts`:
  - [ ] `register({ email, password, fullName })` — lowercase email; reject duplicate email with `ConflictError (409)`; bcrypt-hash password (rounds from `BCRYPT_ROUNDS`); create user with `role=MEMBER, status=ACTIVE`; return `{ user, token }`. Never lets caller choose role.
  - [ ] `login({ email, password })` — find by lowercased email; bcrypt compare; on failure `UnauthenticatedError (401)`; sign JWT `{ sub: user.id, role: user.role }` with `JWT_EXPIRES_IN`; return `{ user, token }`.
  - [ ] `logout()` — stateless no-op (client discards token); returns success.
  - [ ] `me(userId)` — return current user (id, email, fullName, role, status, baseCurrency, avatarUrl); `hasAdvisorProfile` scaffolded as `false` (wired for real in M5).
  - [ ] helper `signToken(user)` and `toPublicUser(user)` (never leak `passwordHash`).

**Backend — controller**
- [ ] `server/src/controllers/auth.controller.ts` — `register`, `login`, `logout`, `me` handlers; call the service, return via `ok()`; never expose `passwordHash`.

**Backend — routes**
- [ ] `server/src/routes/auth.routes.ts` — mounted at `/api/auth`:
  - [ ] `POST /register` — public; `validate(RegisterDto)` → `register`.
  - [ ] `POST /login` — public; `validate(LoginDto)` → `login`.
  - [ ] `POST /logout` — `authenticate` (any signed-in `*`) → `logout`.
  - [ ] `GET /me` — `authenticate` (any signed-in `*`) → `me`.
  - [ ] add a line for it in `routes/index.ts` (`router.use('/auth', authRoutes)`).

**Backend — middlewares (the RBAC layers)**
- [ ] `server/src/middlewares/auth.ts` → `authenticate` (**Layer 1, rule #6**) — read `Authorization: Bearer <JWT>`; verify signature/expiry (else `UnauthenticatedError`); **reload the fresh user row from the DB by `sub`**; if missing → 401; if `status === SUSPENDED` → reject (`UnauthenticatedError/401`); attach `req.user` using the **DB's** current `role` + `status` (not the token's). This is what lets a freshly-approved advisor work with no re-login and a suspended user be blocked on the next request.
- [ ] `server/src/middlewares/roleGuard.ts` → `roleGuard(...allowed)` (**Layer 2, rule #1**) — **allow-set** check, not a rank: `roleGuard('MEMBER')` allows `{MEMBER, ADVISOR, ADMIN}`; `roleGuard('ADVISOR')` allows `{ADVISOR}` only (admin deliberately excluded from `/advisor/*`); `roleGuard('ADMIN')` allows `{ADMIN}` only. Rejects with `ForbiddenError (403)`. Runs after `authenticate`.
- [ ] (type) augment Express `Request` with `user` (id, role, status) — e.g. `server/src/types/express.d.ts`.

**Backend — seed**
- [ ] `server/src/utils/seed.ts` — create the **admin** account from `ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME` (bcrypt-hashed, `role=ADMIN, status=ACTIVE`); idempotent (skip if it already exists). Wired to the `npm run seed` script. Admin is only ever created here, never via `/register`.

**Frontend**
- [ ] `client/src/services/api.ts` — fill the interceptor placeholder from M0: **request** interceptor attaches `Authorization: Bearer <token>`; **response** interceptor catches `401` → clears auth + redirects to login.
- [ ] `client/src/context/AuthContext.tsx` — stores the token (persisted, e.g. localStorage) and current user; provides `login(email,password)`, `register(...)`, `logout()`, `refreshMe()`; exposes `user`, `role`, `isLoading`. On app load, if a token exists, calls `GET /me` to hydrate.
- [ ] `client/src/components/ProtectedRoute.tsx` — redirects unauthenticated users to `/login`; shows a loading state while `refreshMe` resolves.
- [ ] `client/src/components/RoleGuard.tsx` — UI-only gate that hides/blocks children not in an allow-set of roles; **code comment stating this is cosmetic only — the server re-checks every rule** (rule #9).
- [ ] `client/src/pages/Login.tsx` — email/password form; on success stores token and redirects to the role's dashboard; handles loading + error (bad credentials) states.
- [ ] `client/src/pages/Register.tsx` — email/password/fullName form (client-side validation mirroring §5, not trusted); on success logs in and redirects; handles loading + error (duplicate email) states.
- [ ] `client/src/pages/MemberDashboard.tsx` — **empty** placeholder dashboard for MEMBER.
- [ ] `client/src/pages/AdvisorDashboard.tsx` — **empty** placeholder dashboard for ADVISOR.
- [ ] `client/src/pages/AdminDashboard.tsx` — **empty** placeholder dashboard for ADMIN.
- [ ] router (`App.tsx`) — public routes `/login`, `/register`; protected role-routed dashboards; a post-login redirect that sends each role to its own dashboard (member→member, advisor→advisor, admin→admin).

**Tests (write now)**
- [ ] `server/test/auth.test.ts` — register succeeds and returns `{user, token}`; login with correct password returns a token; `/me` with a valid token returns the user; a **bad/missing token is rejected (401)**; duplicate-email register returns `409`; weak password returns `400`.
- [ ] `server/test/roleGuard.test.ts` — a **MEMBER hitting an ADMIN-only route → 403**; **and an ADMIN hitting an `/advisor/*` route → 403** (proves the allow-set, not a rank); a matching role → allowed. (Include a suspended-user → 401 check for rule #6 if convenient.)

**Done when (acceptance):**
- [ ] Register → login → `/me` works end-to-end from the frontend; token persists across reload.
- [ ] A request with no/invalid token to a protected route returns `401`; a member calling an admin route returns `403`; an admin calling an `/advisor/*` route returns `403`.
- [ ] Suspending a user in the DB causes their next request to be rejected (no re-login needed to observe) — demonstrates the fresh-user reload.
- [ ] Each seeded/registered role logs in and lands on its own (empty) dashboard.
- [ ] `npm run seed` creates the admin; the admin can log in; a second `seed` run is a no-op.
- [ ] `auth.test.ts` and `roleGuard.test.ts` are green.
*Covers (graded requirement):* JWT login (FR-1); RBAC Layers 1–2 (authenticate + allow-set roleGuard, rules #1 and #6); role-based routing / role-aware UX foundation; server-side validation at the API boundary (§5); the `User` entity and admin seed.

---

## M2 — The ledger core (getting balances right) — NOT STARTED
*Goal:* Build Category, Wallet, and the core Transaction entity so a member can keep accounts whose balances are always calculated correctly from their transactions, including through edits, deletes, and transfers.
*Depends on:* M0 (skeleton, error/response helpers, data-source) and M1 (User entity, `authenticate`, `roleGuard`, `req.user`).

*Covers (graded requirements):* the core business entity (`Transaction` — title, note, occurredAt, category/type, receiptUrl seam, userId ownership); business-logic depth beyond CRUD (calculated balances in DB transactions, transfer safeguards, signed adjustments); data integrity & DB constraints; RBAC rules #3, #4, #5, #7, #8, #10.

**Backend — Entities**
- [ ] `entities/Category.ts` — fields: `id uuid PK`, `userId uuid FK→User null` (null = system category), `name varchar`, `kind enum(INCOME|EXPENSE)`, `isSystem boolean` (true when `userId` is null), `createdAt`, `updatedAt`. Unique on `(userId, name, kind)`. `@ManyToOne`→User with `onDelete CASCADE` (owner's custom categories die with them). Nullable relation for system rows.
- [ ] `entities/Wallet.ts` — fields: `id uuid PK`, `userId uuid FK→User`, `name varchar`, `type enum(CASH|BANK|CARD|DIGITAL)`, `balance numeric(14,2)` (system-maintained, never set from client input), `currency char(3)`, `createdAt`, `updatedAt`. `@ManyToOne`→User `onDelete CASCADE`. Comment: balance is derived/maintained, read-only via API (rule #4, BR-2).
- [ ] `entities/Transaction.ts` (the core entity) — fields: `id uuid PK`, `userId uuid FK→User`, `walletId uuid FK→Wallet`, `toWalletId uuid FK→Wallet null` (TRANSFER only), `categoryId uuid FK→Category null`, `type enum(INCOME|EXPENSE|TRANSFER|ADJUSTMENT)`, `amount numeric(14,2)`, `title varchar`, `note text null`, `receiptUrl varchar null`, `occurredAt date`, `createdAt`, `updatedAt`.
- [ ] `entities/Transaction.ts` relations & onDelete — `@ManyToOne`→User `onDelete CASCADE`; `@ManyToOne`→Wallet (walletId) `onDelete RESTRICT` (rule #10 / BR-4: can't delete a wallet that still has transactions → 409); `@ManyToOne`→Wallet (toWalletId) nullable `onDelete RESTRICT`; `@ManyToOne`→Category nullable `onDelete SET NULL` or `RESTRICT` (category delete only if unused per API spec — use RESTRICT).
- [ ] `entities/Transaction.ts` indexes (rule #10) — `@Index` on `(userId, occurredAt)`, `@Index` on `(categoryId)`, `@Index` on `(walletId)`. These serve search surface #1.
- [ ] `entities/Transaction.ts` DB check constraint — `amount > 0` for every type **except** `ADJUSTMENT` (rule #8, BR-1). Express as a partial/`@Check` constraint (`type = 'ADJUSTMENT' OR amount > 0`).
- [ ] Register all three entities in `config/data-source.ts` `entities: []` array (Category, Wallet, Transaction) — synchronize builds the tables.

**Backend — Utils**
- [ ] `utils/money.ts` (rule #5) — decimal-safe arithmetic helpers so no business logic uses raw JS float math. Functions: `add(a, b)`, `subtract(a, b)`, `isPositive(a)`, `toStored(input)` (parse/validate ≤2 dp → `numeric(14,2)` string), `equals(a,b)`, `negate(a)`. Backed by a decimal lib or integer-paise; store/return decimal strings. Comment explaining the `0.1 + 0.2` viva trap.
- [ ] `utils/money.ts` — validation helper `assertMax2Decimals(amount)` used by DTOs (validation rule: numeric, ≤ 2 decimals).

**Backend — DTOs (class-validator)**
- [ ] `dto/category.dto.ts` — `CreateCategoryDto { name: string, kind: INCOME|EXPENSE }`; `UpdateCategoryDto` (partial name). Reject `userId`/`isSystem` from client (server sets them).
- [ ] `dto/wallet.dto.ts` — `CreateWalletDto { name, type: CASH|BANK|CARD|DIGITAL, currency }`; `UpdateWalletDto` (name/type/currency only — **never** `balance`, rule #4/BR-2).
- [ ] `dto/wallet.dto.ts` — `AdjustWalletDto { targetBalance: numeric }` for `POST /wallets/:id/adjust` (server computes the signed delta).
- [ ] `dto/transaction.dto.ts` — `CreateTransactionDto { type, amount, title, note?, walletId, toWalletId?, categoryId?, occurredAt }`. Rules enforced: `amount > 0` unless `ADJUSTMENT` (rule #8); `toWalletId` required-and-different-from-walletId **only** when `type=TRANSFER`, must be null otherwise (rule #7); `occurredAt` valid date, not in future.
- [ ] `dto/transaction.dto.ts` — `UpdateTransactionDto` (editable subset: amount, title, note, categoryId, occurredAt; type/wallet change rules honored) and `TransactionQueryDto` stub (full query built in M3).

**Backend — Services (every finance read takes `ownerId`, rule #3)**
- [ ] `services/category.service.ts` — `listForOwner(ownerId)` (returns system categories `userId IS NULL` + this owner's own); `create(ownerId, dto)` (sets `isSystem=false`); `update(ownerId, id, dto)` (own custom only); `remove(ownerId, id)` (own custom only, 409 if any transaction/budget references it).
- [ ] `services/wallet.service.ts` — `listForOwner(ownerId)` (each wallet with its calculated balance); `getForOwner(ownerId, id)`; `create(ownerId, dto)` (balance starts 0); `update(ownerId, id, dto)` (never balance); `remove(ownerId, id)` (throws `Conflict`→409 if it still has transactions, rule #10/BR-4).
- [ ] `services/wallet.service.ts` — `adjust(ownerId, walletId, targetBalance)`: compute `delta = targetBalance − currentBalance` via `money.ts`, post a signed `ADJUSTMENT` transaction inside a DB transaction (rule #8).
- [ ] `services/transaction.service.ts` — `create(ownerId, dto)` inside `dataSource.transaction(...)` (rule #4): validate wallet ownership; apply balance effect by `type` (INCOME `+`, EXPENSE `−`, TRANSFER `−from/+to`, ADJUSTMENT `± delta`); TRANSFER asserts two different wallets both owned by `ownerId` (rule #7); save txn + updated wallet(s) atomically.
- [ ] `services/transaction.service.ts` — `getForOwner(ownerId, id)`; `listForOwner(ownerId, query)` (basic list now; full filter in M3).
- [ ] `services/transaction.service.ts` — `update(ownerId, id, dto)` inside one DB transaction: **undo the old amount, then apply the new one** (rule #4); re-run TRANSFER/ADJUSTMENT validation for the new values.
- [ ] `services/transaction.service.ts` — `remove(ownerId, id)` inside one DB transaction: reverse the balance effect, then delete the row.
- [ ] `services/transaction.service.ts` — internal helper `applyEffect(manager, txn, sign)` reused by create/update/delete so the debit/credit math lives in exactly one place (all via `money.ts`).
- [ ] `services/wallet.service.ts` — `computeBalance` derivation confirmed to match the maintained `balance` column (calculated-from-transactions invariant, BR-2).

**Backend — Controllers (pass `req.user.id` as `ownerId`, rule #3)**
- [ ] `controllers/category.controller.ts` — `list`, `create`, `update`, `remove`.
- [ ] `controllers/wallet.controller.ts` — `list`, `get`, `create`, `update`, `remove` (maps Conflict→409), `adjust`.
- [ ] `controllers/transaction.controller.ts` — `list`, `get`, `create`, `update`, `remove` (receipt endpoint added in M3).

**Backend — Routes (all under `authenticate` + `roleGuard('MEMBER')`, rule #1)**
- [ ] `routes/category.routes.ts` — `GET /api/categories`, `POST /api/categories`, `PATCH /api/categories/:id`, `DELETE /api/categories/:id`.
- [ ] `routes/wallet.routes.ts` — `GET /api/wallets`, `POST /api/wallets`, `GET /api/wallets/:id`, `PATCH /api/wallets/:id`, `DELETE /api/wallets/:id`, `POST /api/wallets/:id/adjust`.
- [ ] `routes/transaction.routes.ts` — `GET /api/transactions`, `POST /api/transactions`, `GET /api/transactions/:id`, `PATCH /api/transactions/:id`, `DELETE /api/transactions/:id`.
- [ ] Add all three routers to `routes/index.ts` (put `validate.ts` on the write-body routes inside each router).

**Frontend — Services**
- [ ] `client/src/services/wallets.api.ts` — `listWallets`, `getWallet`, `createWallet`, `updateWallet`, `deleteWallet`, `adjustWallet` (typed against the response envelope).
- [ ] `client/src/services/categories.api.ts` — `listCategories`, `createCategory`, `updateCategory`, `deleteCategory`.
- [ ] `client/src/services/transactions.api.ts` — `listTransactions`, `getTransaction`, `createTransaction`, `updateTransaction`, `deleteTransaction`.

**Frontend — Components**
- [ ] `client/src/components/Money.tsx` — **display-only** formatting of a `numeric(14,2)` string with currency (rule #5: never calculates). Comment saying so.
- [ ] `client/src/components/AsyncBoundary` (or shared hook) — the reusable loading / empty / error wrapper every data screen uses (graded: every screen handles all three states).

**Frontend — Pages**
- [ ] `client/src/pages/AccountsPage.tsx` — list wallets with balances (via `Money`); create / edit / delete forms; delete shows the 409 "wallet still has transactions" error; loading / empty / error states.
- [ ] `client/src/pages/AccountsPage.tsx` — "adjust balance" control that calls `/wallets/:id/adjust` (enter real balance → posts ADJUSTMENT).
- [ ] `client/src/pages/TransactionsPage.tsx` — list transactions; create/edit/delete form with `type`, `amount`, `title`, `note`, `walletId`, `toWalletId` (shown only for TRANSFER), `categoryId`, `occurredAt`; category picker fed by `categories.api`; loading / empty / error states.
- [ ] Register `/accounts` and `/transactions` routes behind `ProtectedRoute` in the client router.

**Tests**
- [ ] `server/src/**/walletBalance.test.ts` — force a TRANSFER to fail partway (e.g. throw after the debit) and assert **both** wallet balances are unchanged, proving the `dataSource.transaction` rollback (rule #4). Also assert: EXPENSE lowers one balance; TRANSFER moves money between two owned wallets; editing an amount undoes-then-reapplies to the correct new balance.

**Done when (acceptance):**
- [ ] A member can create cash/bank/card/digital accounts and see calculated balances.
- [ ] Creating INCOME/EXPENSE/TRANSFER/ADJUSTMENT updates balances correctly; balances stay correct across edit and delete.
- [ ] A TRANSFER to the same wallet, or to a wallet the member does not own, is rejected server-side.
- [ ] Deleting a wallet that still has transactions returns 409.
- [ ] An ADJUSTMENT can move a balance down (e.g. −50) as well as up.
- [ ] A forced mid-transfer failure leaves both balances unchanged (test green).
- [ ] Member B cannot read/edit Member A's wallet or transaction (ownerId scoping).

---

## M3 — More ledger features — NOT STARTED
*Goal:* Add transaction search & filtering (search surface #1), budgets with computed spent/remaining/status, savings goals with the auto-ACHIEVED completion logic, receipt image upload, and a period summary.
*Depends on:* M2 (Category, Wallet, Transaction, `money.ts`, ownerId services).

*Covers (graded requirements):* advanced search & filtering (FR-8, surface #1); completion logic (goal auto-achievement, FR-7 — the safe version that must not be cut); media upload on the core entity (receipt); summary/reports (FR-9). Rules #3 (ownerId on every read) and #5 (decimal math) apply throughout.

**Backend — Transaction search & filter (search surface #1)**
- [ ] `dto/transaction.dto.ts` — `TransactionQueryDto { q?, type?, categoryId?, walletId?, dateFrom?, dateTo?, sort?, page?=1, pageSize?=20 }` with validation/coercion (dates valid, page/pageSize numeric bounds, `sort` an allow-list e.g. `occurredAt:desc`).
- [ ] `services/transaction.service.ts` — extend `listForOwner(ownerId, query)`: `q` matches `title` + `note` (ILIKE, parameterised); filter by `type`, `categoryId`, `walletId`, `occurredAt` between `dateFrom`/`dateTo`; apply `sort`; paginate with `page`/`pageSize`; return `{ rows, total }` using the `(userId, occurredAt)` / `(categoryId)` / `(walletId)` indexes from M2 (rule #10). Still takes `ownerId` (rule #3) so M7 advisor read reuses it.
- [ ] `controllers/transaction.controller.ts` — `list` returns the paginated **list envelope** `{ success, data, page, pageSize, total }`.

**Backend — Budget**
- [ ] `entities/Budget.ts` — fields: `id uuid PK`, `userId uuid FK→User`, `categoryId uuid FK→Category null` (null = overall), `month date` (first of month), `amountLimit numeric(14,2)`, `createdAt`, `updatedAt`. Unique on `(userId, categoryId, month)`. `@ManyToOne`→User `onDelete CASCADE`; `@ManyToOne`→Category nullable. Register in `data-source`.
- [ ] `dto/budget.dto.ts` — `CreateBudgetDto { categoryId?, month, amountLimit }`; `UpdateBudgetDto { amountLimit? }`.
- [ ] `services/budget.service.ts` — `listForOwner(ownerId)` / `getForOwner(ownerId, id)` computing per-budget `spent` (sum of that month's EXPENSE transactions, overall or matching `categoryId`, via `money.ts`), `remaining = amountLimit − spent`, and `status` (e.g. OK / NEAR / OVER); `create`, `update`, `remove` (all `ownerId`-scoped, rule #3). `spent`/`remaining` are computed, never stored.
- [ ] `controllers/budget.controller.ts` — `list`, `get`, `create`, `update`, `remove`.
- [ ] `routes/budget.routes.ts` — `GET/POST /api/budgets`, `GET/PATCH/DELETE /api/budgets/:id` under `authenticate` + `roleGuard('MEMBER')`. Add to `routes/index.ts`.

**Backend — Goal (completion logic — must not be cut)**
- [ ] `entities/Goal.ts` — fields: `id uuid PK`, `userId uuid FK→User`, `name varchar`, `targetAmount numeric(14,2)` (check `> 0`), `savedAmount numeric(14,2)` default 0, `targetDate date null`, `status enum(ACTIVE|ACHIEVED|ARCHIVED)` default ACTIVE, `createdAt`, `updatedAt`. `@ManyToOne`→User `onDelete CASCADE`. Register in `data-source`.
- [ ] `dto/goal.dto.ts` — `CreateGoalDto { name, targetAmount, targetDate? }`; `UpdateGoalDto { name?, targetAmount?, targetDate?, status? }` (allow ARCHIVE); `ContributeGoalDto { amount }` (amount > 0).
- [ ] `services/goal.service.ts` — `listForOwner(ownerId)`, `getForOwner(ownerId, id)`, `create`, `update`, `remove` (ownerId-scoped).
- [ ] `services/goal.service.ts` — `contribute(ownerId, id, amount)`: add to `savedAmount` via `money.ts`; **auto-set `status = ACHIEVED` when `savedAmount >= targetAmount`** (FR-7 completion logic); idempotent re-check on every contribution.
- [ ] `controllers/goal.controller.ts` — `list`, `get`, `create`, `update`, `remove`, `contribute`.
- [ ] `routes/goal.routes.ts` — `GET/POST /api/goals`, `GET/PATCH/DELETE /api/goals/:id`, `POST /api/goals/:id/contribute` under `authenticate` + `roleGuard('MEMBER')`. Add to `routes/index.ts`.

**Backend — Receipt upload (media, no balance effect)**
- [ ] `middlewares/upload.ts` — `multer` config: disk (or configured) storage, **images only** (mime allow-list jpeg/png/webp), size limit (e.g. 2–5 MB), safe filename; rejects non-images with `VALIDATION_ERROR`. **This multer-to-local-disk upload IS the v1 `StorageService` seam** from M0 (S3 later) — keep the seam list consistent.
- [ ] `services/transaction.service.ts` — `attachReceipt(ownerId, id, fileUrl)`: set `receiptUrl` only; **never touches any balance** (explicit comment).
- [ ] `controllers/transaction.controller.ts` — `uploadReceipt` handler.
- [ ] `routes/transaction.routes.ts` — `POST /api/transactions/:id/receipt` (`multipart/form-data`, `upload.single('receipt')`) under `roleGuard('MEMBER')`. Serve/expose the stored file URL.

**Backend — Reports / summary**
- [ ] `dto/report.dto.ts` — `SummaryQueryDto { dateFrom, dateTo }` (valid range).
- [ ] `services/report.service.ts` — `summaryForOwner(ownerId, dateFrom, dateTo)`: totals for `income`, `expense`, and `net = income − expense` over the range, via `money.ts` (rule #3: takes `ownerId` so M7 advisor summary reuses it). Excludes TRANSFER/ADJUSTMENT from income/expense totals (internal moves).
- [ ] `controllers/report.controller.ts` — `summary`.
- [ ] `routes/report.routes.ts` — `GET /api/reports/summary` under `authenticate` + `roleGuard('MEMBER')`. Add to `routes/index.ts`. (Note: `/reports/cashflow` and `/reports/by-category` are v2 — do NOT build.)

**Frontend — Services**
- [ ] `client/src/services/budgets.api.ts` — `listBudgets`, `createBudget`, `updateBudget`, `deleteBudget`.
- [ ] `client/src/services/goals.api.ts` — `listGoals`, `createGoal`, `updateGoal`, `deleteGoal`, `contributeGoal`.
- [ ] `client/src/services/reports.api.ts` — `getSummary`.
- [ ] `client/src/services/transactions.api.ts` — extend with `searchTransactions(query)` (all filter params) and `uploadReceipt(id, file)`.

**Frontend — Pages / Components**
- [ ] `client/src/components/FilterBar.tsx` — controls for `q`, `type`, `categoryId`, `walletId`, `dateFrom`, `dateTo`, `sort`, plus pagination; drives `TransactionsPage`; reflects combined filters; loading / empty / error states on results.
- [ ] `client/src/pages/BudgetsPage.tsx` — list budgets showing limit / spent / remaining / status (via `Money`); create / edit / delete (overall or per-category, per month); loading / empty / error states.
- [ ] `client/src/pages/GoalsPage.tsx` — list goals with progress (saved vs target), a contribute control, and the ACHIEVED badge when auto-completed; create / edit / archive; loading / empty / error states.
- [ ] `client/src/components/ReceiptUpload.tsx` — image picker on a transaction that POSTs to `/transactions/:id/receipt`, shows the thumbnail, rejects non-images; error state on oversize/wrong type.
- [ ] `client/src/components/SummaryTiles.tsx` — income / expense / net tiles for a chosen date range from `/reports/summary`; loading / empty / error states.
- [ ] Register `/budgets` and `/goals` routes behind `ProtectedRoute`; mount FilterBar + SummaryTiles + ReceiptUpload where they belong on the Transactions surface.

**Tests**
- [ ] (No new required test file specified for M3 in the plan — the four required tests are `auth`, `roleGuard`, `walletBalance`, `engagementScope`. Goal auto-achieve and search are verified via the manual acceptance walkthrough.)

**Done when (acceptance):**
- [ ] Transaction search returns correct results for several filters combined at once (keyword + type + category + wallet + date range), sorted and paginated.
- [ ] Budgets show correct computed spent / remaining / status for the month.
- [ ] Contributing to a goal until `savedAmount >= targetAmount` flips its status to `ACHIEVED` automatically.
- [ ] A receipt image uploads to a transaction and sets `receiptUrl` without changing any balance; a non-image or oversized file is rejected.
- [ ] `/reports/summary` returns correct income / expense / net for a date range.
- [ ] All budget/goal/summary/search reads are `ownerId`-scoped (a member sees only their own).

---

## M4 — Member dashboard — NOT STARTED
*Goal:* Give a signed-in member one landing screen that pulls together income-vs-expense, budget status, goal progress, and recent transactions from endpoints that already exist (M2/M3) — no new backend.
*Depends on:* M1 (auth, AuthContext, ProtectedRoute, member dashboard shell), M2 (`/wallets`, `/transactions`), M3 (`/reports/summary`, `/budgets`, `/goals`).

**Backend**
- [ ] None. M4 is frontend-only. It reuses existing endpoints: `GET /api/reports/summary` (income/expense/net for a range), `GET /api/budgets` (each item's computed `spent`/`remaining`/`status`), `GET /api/goals` (each with `savedAmount`/`targetAmount`/`status`), `GET /api/transactions?sort=-occurredAt&page=1&pageSize=5` (recent), `GET /api/wallets` (balances for a total-balance tile). If any tile needs a field the endpoint doesn't return, do NOT add it here — note it and confirm it comes from M2/M3.

**Frontend**
- [ ] `client/src/services/dashboard.api.ts` — thin wrappers over the existing api instance: `getSummary(dateFrom,dateTo)`, `getBudgets()`, `getGoals()`, `getRecentTransactions(limit)`, `getWallets()`. No new axios instance — reuse `services/api.ts`.
- [ ] `client/src/hooks/useDashboardData.ts` (or reuse the shared fetch hook from M1/M3) — fires the calls in parallel, exposes `{ loading, error, data }`; each panel can also load independently so one slow/failed call doesn't blank the whole page.
- [ ] `client/src/pages/member/DashboardPage.tsx` — the member landing route (the empty dashboard from M1 is fleshed out here). Composes the panels below in a responsive grid. Handles the **page-level loading / empty / error** states via the shared wrapper.
- [ ] `IncomeVsExpensePanel` component — reads `/reports/summary` for the current month; shows income, expense, net (via the `Money` display component from M2, never recalculated client-side). Loading skeleton, error retry, and an empty state ("no transactions this month yet").
- [ ] `BudgetStatusPanel` component — lists this month's budgets from `/budgets` with a spent/limit bar and `status` (e.g. under/near/over) using the server-computed `spent`/`remaining`/`status`. Empty state links to the budgets page (M3). Loading + error states.
- [ ] `GoalProgressPanel` component — shows each goal's `savedAmount`/`targetAmount` as a progress bar; badges an `ACHIEVED` goal. Empty state links to the goals page. Loading + error states.
- [ ] `RecentTransactionsPanel` component — last ~5 transactions from `/transactions` (sorted newest first), each row showing title, type, `Money` amount, wallet, date. Empty state ("record your first transaction"); "View all" links to the transactions page. Loading + error states.
- [ ] `TotalBalanceTile` / `StatCard`s — reuse the `StatCard` basic; total balance summed for display only from `/wallets` balances (display component, no client math on money).
- [ ] Discover-advisors entry point — a link/button to the M6 discover page (route may 404 until M6 ships; that's acceptable, it's just navigation). Do NOT build the "My Advisor" recommendations panel here — recommendations are M8; add it later.
- [ ] Wire `DashboardPage` as the MEMBER landing route inside `ProtectedRoute` so ADVISOR/ADMIN (who are also members) can reach their own member dashboard too.

**Tests**
- [ ] None specified by the plan for M4.

**Done when (acceptance):**
- [ ] Logging in as a member lands on the dashboard and all four areas (income/expense, budgets, goals, recent transactions) populate from real data.
- [ ] Each panel independently shows a loading state, an empty state (fresh account), and an error state (server down) — verified by demo.
- [ ] No money value is computed in the browser; every amount renders through the `Money` component.
- [ ] Advisor and admin accounts can also open this same member dashboard for their own finances.

*Covers (graded requirement):* role-based UI — dashboard #1 (the member dashboard); loading/empty/error states on every data screen.

---

## M5 — Applying to be an advisor → admin approval — NOT STARTED
*Goal:* A member applies to become an advisor (→ `PENDING`); an admin approves/rejects, and approval in one step sets `User.role = ADVISOR` and creates the 1:1 `AdvisorProfile`; `/auth/me` then reports `hasAdvisorProfile`; the approved advisor gains access on the next request with no re-login (rule #6).
*Depends on:* M1 (User, authenticate reloading fresh user, roleGuard allow-set, admin seed), M0 (AppError, response helpers, error handler).

**Backend**
- [ ] `server/src/entities/AdvisorApplication.ts` — fields: `id uuid PK`, `userId uuid FK→User` (applicant), `pitch text`, `status enum PENDING|APPROVED|REJECTED` (default `PENDING`), `reviewedByAdminId uuid FK→User null`, `decidedAt timestamp null`, plus `createdAt/updatedAt`. `onDelete CASCADE` on `userId→User` (user-owned row). Enforce **one open (`PENDING`) application per user** (partial unique index or a service-layer guard returning 409).
- [ ] `server/src/entities/AdvisorProfile.ts` — created on approval (full CRUD is M6, but the entity + 1:1 must exist now to create it): `id`, `userId uuid FK→User UNIQUE (1:1)`, `headline varchar`, `bio text`, `expertiseTags text[]`, `isOpenForWork boolean` (default false), `ratingAvg numeric(3,2)` (default 0), `ratingCount int` (default 0), timestamps. `@Index` on `isOpenForWork` (rule #10). `onDelete CASCADE` on `userId`. On creation from an approval, seed sensible defaults (empty headline/bio/tags, `isOpenForWork=false`, rating 0/0).
- [ ] Register both entities in `server/src/config/data-source.ts` `entities: [...]`.
- [ ] `server/src/dto/advisorApplication.dto.ts` — `CreateApplicationDto { pitch: string (non-empty, max len) }`; `DecideApplicationDto { status: 'APPROVED' | 'REJECTED' }`; `ListApplicationsQueryDto { status?: 'PENDING'|'APPROVED'|'REJECTED' }`. Validated by `middlewares/validate.ts` (class-validator).
- [ ] `server/src/services/advisorApplication.service.ts`:
  - [ ] `apply(userId, pitch)` — rejects with 409 if the user already has a `PENDING` application; rejects (409/validation) if the user is already an `ADVISOR`; creates `PENDING`. Returns the application.
  - [ ] `getMine(userId)` — the caller's own latest/current application (or null).
  - [ ] `listForAdmin(statusFilter?)` — the queue, newest first, optional `status` filter.
  - [ ] `decide(applicationId, adminId, status)` — loads the application (404 if missing); rejects if not `PENDING` (409, already decided); sets `status`, `reviewedByAdminId=adminId`, `decidedAt=now`; **on APPROVED, inside one `dataSource.transaction(...)`**: set `User.role='ADVISOR'` and insert the 1:1 `AdvisorProfile` (guard against a pre-existing profile). All-or-nothing so a half-approved user can't exist.
- [ ] `server/src/services/advisorProfile.service.ts` (creation seam only for M5) — `createForUser(manager, userId)` used inside the approval transaction; full CRUD lands in M6.
- [ ] `server/src/controllers/advisorApplication.controller.ts` — `apply`, `getMine`, `list`, `decide`; passes `req.user.id`; uses `ok`/`list`/`fail` response helpers.
- [ ] `server/src/routes/advisorApplication.routes.ts` — mounted at `/api/advisor-applications`:
  - [ ] `POST /` — `authenticate`, `roleGuard('MEMBER')`, `validate(CreateApplicationDto)` → `apply`.
  - [ ] `GET /me` — `authenticate` (any signed-in user) → `getMine`.
  - [ ] `GET /` — `authenticate`, `roleGuard('ADMIN')`, `validate(ListApplicationsQueryDto)` → `list`.
  - [ ] `PATCH /:id` — `authenticate`, `roleGuard('ADMIN')`, `validate(DecideApplicationDto)` → `decide`.
- [ ] Add the router to `server/src/routes/index.ts`.
- [ ] Update `server/src/services/auth.service.ts` `me()` — also return `hasAdvisorProfile: boolean` (true if an `AdvisorProfile` exists for the user). Reflected in `GET /api/auth/me`.

**Frontend**
- [ ] `client/src/services/advisorApplication.api.ts` — `apply(pitch)`, `getMyApplication()`, `listApplications(status?)`, `decideApplication(id, status)`.
- [ ] `client/src/context/AuthContext` — extend the `me` shape with `hasAdvisorProfile`; ensure `refreshMe()` is called after actions that change role so the UI reveals advisor nav without a re-login (relies on rule #6 server-side).
- [ ] `client/src/pages/member/BecomeAdvisorPage.tsx` — a "Become an advisor" page: shows current application status from `GET /me` (none / PENDING / APPROVED / REJECTED). If none (and not already advisor), a pitch form (`react-hook-form`) → `POST /`. If PENDING, a read-only "awaiting review" state. If REJECTED, allow re-apply. If APPROVED/already advisor, show a link into the M6 provider area. Loading/empty/error states.
- [ ] `client/src/pages/admin/AdvisorApplicationsPage.tsx` — the admin application queue: list from `GET /?status=PENDING` (with a status filter), each row showing applicant name/email, pitch, submitted date, and Approve / Reject buttons → `PATCH /:id`. Optimistic or refetch after decide; toast on success/failure. Loading/empty ("no pending applications")/error states.
- [ ] Nav/RoleGuard (UI-only): show "Become an advisor" to members without an advisor profile; show the applications queue only to admins. (Server remains the real gate.)

**Tests**
- [ ] None newly required by the plan (RBAC allow-set already covered by `roleGuard.test.ts` in M1; a member hitting `PATCH /advisor-applications/:id` = 403 is a good manual check).

**Done when (acceptance):**
- [ ] A member applies → status becomes `PENDING`; a second apply while pending is rejected (409).
- [ ] An admin sees the pending queue and approves one; that user's `role` flips to `ADVISOR` and an `AdvisorProfile` row is created atomically.
- [ ] The approved user, **without logging out**, gets `role: ADVISOR` and `hasAdvisorProfile: true` from `/auth/me` on their next request (rule #6 demonstrated).
- [ ] Reject leaves the user a `MEMBER` and they may re-apply.
- [ ] A member or advisor calling the admin decide/list routes gets 403; an admin is allowed.

*Covers (graded requirement):* role change via approval, the User↔AdvisorProfile one-to-one relationship, the admin approval flow, and the no-re-login fresh-user rule (#6).

---

## M6 — Advisor profile, services, and discovery — NOT STARTED
*Goal:* An advisor edits their own `AdvisorProfile` and toggles `isOpenForWork`; manages `Service` offerings (1:N); members discover advisors (search surface #2) and view a public profile.
*Depends on:* M5 (AdvisorProfile entity exists and is created on approval; role=ADVISOR), M1 (auth, allow-set roleGuard — note **admins are deliberately excluded from `/advisor/*`**, rule #1).

**Backend**
- [ ] `server/src/entities/Service.ts` — fields: `id uuid PK`, `advisorId uuid FK→User` (owner), `title varchar`, `description text`, `pricingType enum ONE_TIME|RECURRING`, `amount numeric(14,2)`, `interval enum MONTHLY|QUARTERLY null` (only for RECURRING), `isActive boolean` (default true), timestamps. `onDelete CASCADE` on `advisorId`. Register in `data-source.ts`.
- [ ] Confirm `AdvisorProfile` entity (from M5) carries all discovery/rating fields and the `@Index(isOpenForWork)`; add `@Index` on rating if sorting by rating (optional).
- [ ] `server/src/dto/advisorProfile.dto.ts` — `UpdateProfileDto { headline, bio, expertiseTags: string[] }` (PUT = full replace of editable fields); `AvailabilityDto { isOpenForWork: boolean }`.
- [ ] `server/src/dto/service.dto.ts` — `CreateServiceDto { title, description, pricingType, amount>0, interval? }` with a cross-field rule: `interval` required iff `pricingType==='RECURRING'`, forbidden for `ONE_TIME`; `UpdateServiceDto` (partial, incl. `isActive`).
- [ ] `server/src/dto/discovery.dto.ts` — `DiscoverQueryDto { q?, expertise?, openForWork?: boolean, minRating?: number, sort?, page?, pageSize? }`.
- [ ] `server/src/services/advisorProfile.service.ts` (extend M5):
  - [ ] `getOwn(advisorId)` — the caller's profile (404 if somehow absent).
  - [ ] `updateOwn(advisorId, dto)` — update headline/bio/expertiseTags only (never `ratingAvg`/`ratingCount`/`userId`).
  - [ ] `setAvailability(advisorId, isOpenForWork)`.
  - [ ] `getPublic(advisorUserId)` — public profile: profile fields + `ratingAvg`/`ratingCount` + that advisor's **active** services + (reviews come from M9; return empty/placeholder now). 404 if the user isn't an advisor / has no profile.
  - [ ] `discover(query)` — search surface #2: filter by `q` (headline/bio ILIKE), `expertise` (tag match on `expertiseTags`), `openForWork` (uses the `isOpenForWork` index), `minRating` (`ratingAvg >=`), `sort` (e.g. rating desc, newest), paginated. Returns the `list` envelope with `page/pageSize/total`. Uses `ownerId`-style parameters, not hard-coded caller id (rule #3 spirit — this is a public read).
- [ ] `server/src/services/service.service.ts`:
  - [ ] `listOwn(advisorId)` — the advisor's own services (incl. inactive).
  - [ ] `create(advisorId, dto)` — enforce the pricingType/interval rule.
  - [ ] `update(advisorId, serviceId, dto)` — ownership check (404/403 if not the advisor's).
  - [ ] `retire(advisorId, serviceId)` — sets `isActive=false` (soft-retire, don't hard-delete, so existing engagements keep their reference).
- [ ] `server/src/controllers/advisorProfile.controller.ts` and `service.controller.ts` — pass `req.user.id` as `advisorId`; use response helpers.
- [ ] `server/src/controllers/advisors.controller.ts` (public discovery) — `discover`, `getPublicProfile`.
- [ ] `server/src/routes/advisor.routes.ts` — mounted at `/api/advisor`, **`roleGuard('ADVISOR')` on every route (admins excluded — rule #1)**:
  - [ ] `GET /profile` → `getOwn`; `PUT /profile` → `validate(UpdateProfileDto)` → `updateOwn`.
  - [ ] `PATCH /profile/availability` → `validate(AvailabilityDto)` → `setAvailability`.
  - [ ] `GET /services` → `listOwn`; `POST /services` → `validate(CreateServiceDto)` → `create`.
  - [ ] `PATCH /services/:id` → `validate(UpdateServiceDto)` → `update`; `DELETE /services/:id` → `retire`.
- [ ] `server/src/routes/advisors.routes.ts` — mounted at `/api/advisors`, `authenticate` only (any signed-in user, `roleGuard('MEMBER')` allow-set = everyone):
  - [ ] `GET /` → `validate(DiscoverQueryDto)` → `discover` (search surface #2).
  - [ ] `GET /:id` → `getPublicProfile`.
- [ ] Add both routers to `server/src/routes/index.ts`. (Note the `/advisor/members/*` read-only client routes are M7, not here.)

**Frontend**
- [ ] `client/src/services/advisorProfile.api.ts` — `getMyProfile()`, `updateMyProfile(dto)`, `setAvailability(isOpenForWork)`.
- [ ] `client/src/services/service.api.ts` — `listMyServices()`, `createService(dto)`, `updateService(id,dto)`, `retireService(id)`.
- [ ] `client/src/services/advisors.api.ts` — `discoverAdvisors(query)`, `getPublicAdvisor(id)`.
- [ ] `client/src/pages/advisor/ProfileEditorPage.tsx` — form (react-hook-form) for headline/bio/expertiseTags (tag input), plus an **open-for-work toggle** wired to `PATCH /profile/availability`. Shows current values from `GET /profile`. Loading/empty/error/save states; toast on save.
- [ ] `client/src/pages/advisor/ServicesManagerPage.tsx` — list the advisor's services; create/edit modal (title, description, pricingType, amount via `Money`-safe input, interval shown only for RECURRING); retire button (sets isActive=false, row shows "retired"). Loading/empty ("add your first service")/error states.
- [ ] `client/src/pages/advisors/DiscoverAdvisorsPage.tsx` — the discover list with a filter bar (`q`, expertise, openForWork toggle, minRating, sort) and pagination; each card shows headline, tags, ratingAvg/ratingCount, and a link to the public profile. Loading/empty ("no advisors match")/error states.
- [ ] `client/src/pages/advisors/PublicAdvisorProfilePage.tsx` — public view: headline, bio, expertise, active services (with prices via `Money`), rating summary, and a placeholder reviews section (populated in M9); a "Hire" entry point that will link into the M7 hire flow (route may 404 until M7). Loading/error/404 states.
- [ ] Nav/RoleGuard (UI-only): Provider area (profile editor + services manager) visible only to advisors; Discover visible to all signed-in users. Server remains the real gate.

**Tests**
- [ ] None newly required by the plan. Good manual RBAC check: an **admin** calling any `/api/advisor/*` route returns **403** (rule #1), while an advisor succeeds.

**Done when (acceptance):**
- [ ] An advisor edits their profile and toggles open-for-work; the change is reflected in discovery (open-for-work filter includes/excludes them).
- [ ] An advisor creates, edits, and retires services; retired services stop appearing on the public profile but the row is preserved.
- [ ] Discovery filters combine (`q` + expertise + openForWork + minRating) with working pagination and sort — search surface #2 demonstrated.
- [ ] Any signed-in user opens a public advisor profile and sees bio, expertise, active services, and rating.
- [ ] An admin is refused on `/api/advisor/*` (403); an advisor is allowed — proving the allow-set, not a rank ladder.

*Covers (graded requirement):* the AdvisorProfile→Service one-to-many relationship, the second search surface (advisor discovery), and the admin-excluded allow-set roleGuard (rule #1).

---

## M7 — Hiring, simulated payment, and read-only access — NOT STARTED
*Goal:* A member hires an advisor for a service (simulated payment), the advisor accepts to make the engagement ACTIVE, and that ACTIVE engagement is the single gate granting the advisor read-only reuse of the member's ledger queries.
*Depends on:* M1 (auth, roleGuard, 3-layer enforcement), M2 (transaction/wallet queries with `ownerId`), M3 (budget/goal/summary queries with `ownerId`), M5 (approved advisors exist), M6 (Service + AdvisorProfile exist to hire against).

**Backend**
- [ ] `entities/Engagement.ts` — fields `id uuid PK, memberId uuid FK→User, advisorId uuid FK→User, serviceId uuid FK→Service, status enum(REQUESTED|ACTIVE|ENDED|REJECTED) default REQUESTED, startedAt timestamp null, endedAt timestamp null, createdAt, updatedAt`. This is the self-referential Member↔Advisor M:N (both FKs point to User).
- [ ] `entities/Engagement.ts` — `@Index(['advisorId','status'])` and `@Index(['memberId','status'])` (rule #10, queue/scope reads).
- [ ] `entities/Engagement.ts` — partial-unique constraint enforcing **at most one non-ended engagement per `(memberId, advisorId)`** (BR-10); `onDelete CASCADE` on member/advisor FKs, `onDelete RESTRICT` (or keep) on serviceId so a purchased service isn't silently orphaned.
- [ ] `entities/Payment.ts` — fields `id uuid PK, engagementId uuid FK→Engagement, memberId uuid FK→User (payer), advisorId uuid FK→User (payee), amount numeric(14,2), type enum(ONE_TIME|RECURRING), status enum(SIMULATED_PAID|SCHEDULED|REFUNDED_SIM|FAILED_SIM), nextChargeAt date null (v2 — unused), paidAt timestamp null, createdAt, updatedAt`. `onDelete CASCADE` on engagementId.
- [ ] Add `Engagement` and `Payment` to `data-source.ts` `entities: []`.
- [ ] `common/PaymentService.ts` — replace the M0 interface stub with a **simulated** implementation exposing `charge({ memberId, advisorId, engagementId, amount, type }): Payment` that writes exactly one `SIMULATED_PAID` row (BR-11), and `refund(paymentId)` that flips it to `REFUNDED_SIM`. Clearly labelled fake; no gateway call.
- [ ] `dto/engagement.dto.ts` — `CreateEngagementDto { advisorId uuid, serviceId uuid }`; query DTO `ListEngagementsQuery { status? }`. class-validator decorators.
- [ ] `services/engagement.service.ts` — **`assertActiveEngagement(advisorId, memberId)`** the SINGLE shared function (rule #2): looks up `Engagement(advisorId, memberId, status=ACTIVE)`, throws `ForbiddenError` if none. Reused by M7 reads, M8 recommendations, M9 reviews — not a middleware.
- [ ] `services/engagement.service.ts` — `createEngagement(memberId, dto)`: validate advisor exists + is role ADVISOR, service exists + isActive + belongs to that advisor; reject a member hiring themselves; enforce no existing non-ended engagement for the pair (409 CONFLICT); create `REQUESTED` engagement + call `PaymentService.charge()` for one simulated Payment, all inside `dataSource.transaction(...)`.
- [ ] `services/engagement.service.ts` — `listEngagements(user, statusFilter)`: as client when caller is the member, as provider when caller is the advisor (filter by memberId OR advisorId = caller); optional `?status=`.
- [ ] `services/engagement.service.ts` — `getEngagement(id, user)`: participants-only (memberId or advisorId must equal caller), else 404/403.
- [ ] `services/engagement.service.ts` — `acceptEngagement(id, advisorId)`: only the engagement's advisor; only from `REQUESTED`; set `status=ACTIVE`, `startedAt=now`.
- [ ] `services/engagement.service.ts` — `rejectEngagement(id, advisorId)`: only the engagement's advisor; only from `REQUESTED`; set `status=REJECTED` and mark the Payment `REFUNDED_SIM` (in one DB transaction).
- [ ] `services/engagement.service.ts` — `endEngagement(id, user)`: either participant; from `ACTIVE` (or REQUESTED); set `status=ENDED`, `endedAt=now`. This flips the gate so the next advisor read fails.
- [ ] `services/payment.service.ts` — `listPayments(user)`: payments where caller is payer (member) or payee (advisor), grouped/orderable by engagement.
- [ ] `services/advisorMembers.service.ts` — `listClients(advisorId)`: distinct members with an ACTIVE engagement to this advisor, returned as summary tiles.
- [ ] `services/advisorMembers.service.ts` — read-only member views that **reuse the M2/M3 query functions with `memberId`** (rule #3), each preceded by `assertActiveEngagement(req.user.id, memberId)`: `getMemberSummary`, `listMemberTransactions` (same filters as ledger), `listMemberBudgets`, `listMemberGoals`. No write functions exist here (rule: no write route under `/advisor/*`).
- [ ] `controllers/engagement.controller.ts` — handlers for create/list/get/accept/reject/end; pass `req.user`.
- [ ] `controllers/payment.controller.ts` — `list`.
- [ ] `controllers/advisorMembers.controller.ts` — `listClients`, `memberSummary`, `memberTransactions`, `memberBudgets`, `memberGoals`; each passes `memberId` (from `req.params`) into the shared queries, NOT `req.user.id`.
- [ ] `routes/engagement.routes.ts` — `POST /` roleGuard('MEMBER'); `GET /`, `GET /:id` roleGuard('MEMBER') (member-or-advisor, both allowed by the MEMBER allow-set); `PATCH /:id/accept`, `PATCH /:id/reject` roleGuard('ADVISOR'); `PATCH /:id/end` roleGuard('MEMBER'). Mounted at `/api/engagements`.
- [ ] `routes/payment.routes.ts` — `GET /` roleGuard('MEMBER'). Mounted at `/api/payments`.
- [ ] `routes/advisor.routes.ts` — `GET /members`, `GET /members/:memberId/summary`, `GET /members/:memberId/transactions`, `GET /members/:memberId/budgets`, `GET /members/:memberId/goals`, all **roleGuard('ADVISOR')** (rule #1 — admin gets 403 here). Mounted at `/api/advisor`.
- [ ] `routes/index.ts` — add the engagement, payment, and advisor-members routers.

**Frontend**
- [ ] `services/api.ts` additions — `engagements` (create/list/get/accept/reject/end), `payments.list`, `advisorMembers` (clients/summary/transactions/budgets/goals) API functions.
- [ ] `pages/HireAdvisorPage.tsx` (or modal on public profile) — pick a service → confirm simulated-payment screen (clearly labelled FAKE) → POST engagement; loading/empty/error + success toast; disable if a non-ended engagement already exists.
- [ ] `pages/MyEngagementsPage.tsx` (member view) — list my engagements with status badges + "End" action; loading/empty/error states.
- [ ] `pages/AdvisorRequestsPage.tsx` (advisor view) — incoming REQUESTED engagements with Accept / Reject; loading/empty/error.
- [ ] `pages/AdvisorClientsPage.tsx` — client list (ACTIVE engagements) as summary tiles; empty state "no active clients".
- [ ] `pages/AdvisorClientDetailPage.tsx` — read-only member finance views (summary tiles + transactions list + budgets + goals) reusing the display components from M2/M3 with all edit/create/delete controls hidden/disabled; a visible "Read-only" banner; on 403 (engagement ended) show an "access ended" error state.
- [ ] `components/SimulatedPaymentBadge.tsx` — reusable "Simulated payment — no real money" label used on hire + payments screens.
- [ ] `pages/PaymentsPage.tsx` — my payments grouped by engagement (paid as member / received as advisor); loading/empty/error.

**Tests** (plan-specified)
- [ ] `engagementScope.test.ts` — advisor reads engaged member's transactions = **200** → member (or advisor) ends the engagement → the same read = **403** (proves Layer-3 engagement scope via `assertActiveEngagement`). Also assert: advisor with no engagement = 403; admin hitting `/advisor/members/:id/transactions` = 403 (allow-set).

**Done when (acceptance):**
- [ ] A member hires an advisor and exactly one `SIMULATED_PAID` Payment row is created.
- [ ] The advisor accepts → engagement `ACTIVE`; a second concurrent non-ended hire for the same pair returns 409.
- [ ] Advisor reads the member's transactions/budgets/goals/summary (200) but has no write route anywhere under `/advisor/*`.
- [ ] Member ends the engagement → the advisor's very next read returns 403 (demo the 200→end→403 live).
- [ ] Rejecting a request marks its Payment `REFUNDED_SIM`.
- [ ] An admin is denied the advisor member-read routes (403).

*Covers (graded requirement):* self-referential M:N with state (Member↔Advisor via Engagement), engagement-scoped RBAC Layer 3, single `assertActiveEngagement` reuse, `ownerId`-parameterised query reuse, simulated payment gateway (FR-13, FR-14, BR-6/8/10/11, rules #1/#2/#3/#9).

---

## M8 — The coaching loop — NOT STARTED
*Goal:* Inside an ACTIVE engagement the advisor creates recommendations (action items) and the member marks each COMPLETED or DISMISSED, with progress visible to both sides.
*Depends on:* M7 (ACTIVE Engagement + `assertActiveEngagement`).

**Backend**
- [ ] `entities/Recommendation.ts` — fields `id uuid PK, engagementId uuid FK→Engagement, advisorId uuid FK→User (author), memberId uuid FK→User (recipient), title varchar, body text, topic enum(SPENDING|SAVING|BUDGET|GOAL|DEBT|OTHER), status enum(OPEN|COMPLETED|DISMISSED) default OPEN, createdAt, updatedAt`. Engagement 1─N Recommendation; `onDelete CASCADE` on engagementId.
- [ ] Add `Recommendation` to `data-source.ts` `entities: []`.
- [ ] `dto/recommendation.dto.ts` — `CreateRecommendationDto { engagementId uuid, title, body, topic }`; `UpdateRecommendationStatusDto { status: COMPLETED|DISMISSED }`; `ListRecommendationsQuery { engagementId?, status? }`.
- [ ] `services/recommendation.service.ts` — `createRecommendation(advisorId, dto)`: load engagement, confirm caller is its advisor, call `assertActiveEngagement(advisorId, engagement.memberId)` (403 if not ACTIVE — BR-9), snapshot `memberId`/`advisorId` from the engagement, insert `OPEN`.
- [ ] `services/recommendation.service.ts` — `listRecommendations(user, {engagementId?, status?})`: member sees received (memberId=caller), advisor sees sent (advisorId=caller); optional filters.
- [ ] `services/recommendation.service.ts` — `setStatus(memberId, id, status)`: only the recipient member; only `OPEN → COMPLETED|DISMISSED`; drives the shared progress.
- [ ] `controllers/recommendation.controller.ts` — `create`, `list`, `updateStatus`.
- [ ] `routes/recommendation.routes.ts` — `POST /` roleGuard('ADVISOR'); `GET /` roleGuard('MEMBER') (member-or-advisor); `PATCH /:id` roleGuard('MEMBER') (recipient-only, enforced in service). Mounted at `/api/recommendations`.
- [ ] `routes/index.ts` — add the recommendation router.

**Frontend**
- [ ] `services/api.ts` additions — `recommendations` (create/list/updateStatus).
- [ ] `components/RecommendationComposer.tsx` (advisor) — title/body/topic form on the client-detail screen; only enabled for ACTIVE engagements; loading/error + success toast.
- [ ] `pages/ActionItemsPanel.tsx` (member) — list received recommendations grouped by status with Complete / Dismiss buttons; a progress indicator (e.g. X of Y completed); loading/empty ("no action items yet")/error states.
- [ ] Advisor client-detail view — show sent recommendations with their current status so the advisor sees member progress.

**Done when (acceptance):**
- [ ] An advisor posts a recommendation inside an ACTIVE engagement; posting into a non-ACTIVE engagement returns 403.
- [ ] The member marks it COMPLETED (or DISMISSED); the status change is rejected for anyone who is not the recipient member.
- [ ] Both the member's panel and the advisor's client view reflect the updated progress.

*Covers (graded requirement):* Engagement 1─N Recommendation, completion logic / review-loop depth (FR-15, BR-9), reuse of `assertActiveEngagement`.

---

## M9 — Trust, moderation, admin, and the other dashboards — NOT STARTED
*Goal:* Members review advisors (updating a maintained average rating), any user reports another and admins moderate/suspend, and admins get aggregate-only insights, user management, and system-category management — plus the advisor and admin dashboards and profile/password screens.
*Depends on:* M7 (Engagement for review eligibility), M1 (auth/status/roleGuard), M2/M5/M6 (own finances, applications, profiles for the dashboards).

**Backend**
- [ ] `entities/Review.ts` — fields `id uuid PK, engagementId uuid FK→Engagement **unique** (one per engagement, BR-10), memberId uuid FK→User (author), advisorId uuid FK→User (subject), rating int CHECK 1–5, comment text null, createdAt, updatedAt`. `onDelete CASCADE` on engagementId.
- [ ] `entities/Report.ts` — fields `id uuid PK, reporterId uuid FK→User, reportedUserId uuid FK→User, reason enum(SPAM|ABUSE|FRAUD|INAPPROPRIATE|OTHER), description text, status enum(OPEN|INVESTIGATING|RESOLVED|DISMISSED) default OPEN, handledByAdminId uuid FK→User null, createdAt, updatedAt`. User↔User self-referential; `@Index(['status'])` (rule #10, moderation queue).
- [ ] Add `Review` and `Report` to `data-source.ts` `entities: []`.
- [ ] `dto/review.dto.ts` — `CreateReviewDto { engagementId uuid, rating int(1–5), comment? }`.
- [ ] `dto/report.dto.ts` — `CreateReportDto { reportedUserId uuid, reason, description }`; `ResolveReportDto { status, adminNote? }`.
- [ ] `dto/admin.dto.ts` — `ListUsersQuery { q?, role?, status?, page?, pageSize? }`; `UpdateUserStatusDto { status: ACTIVE|SUSPENDED }`; `SystemCategoryDto { name, kind }`.
- [ ] `services/review.service.ts` — `createReview(memberId, dto)`: load engagement, confirm caller is its member, confirm it has been ACTIVE or is ENDED (eligibility), enforce one-review-per-engagement (409 on duplicate), snapshot advisorId; inside `dataSource.transaction(...)` insert the review AND **recompute `AdvisorProfile.ratingAvg` + `ratingCount`** for that advisor.
- [ ] `services/review.service.ts` — `listAdvisorReviews(advisorId)`: public reviews for a profile.
- [ ] `services/report.service.ts` — `createReport(reporterId, dto)`: reportedUser must exist; reject self-report; insert `OPEN`.
- [ ] `services/report.service.ts` — `listReports(statusFilter)`: admin moderation queue, `?status=`.
- [ ] `services/report.service.ts` — `resolveReport(adminId, id, dto)`: set status (RESOLVED/DISMISSED/INVESTIGATING), set `handledByAdminId`; if the resolution suspends, flip the reported `User.status = SUSPENDED` (BR-13) in one DB transaction.
- [ ] `services/admin.service.ts` — `listUsers(query)`: list/search users (never their finances).
- [ ] `services/admin.service.ts` — `setUserStatus(id, status)`: suspend / reactivate (feeds rule #6 — suspended user rejected on next request).
- [ ] `services/admin.service.ts` — `systemCategories` CRUD: create/edit/delete categories with `userId = NULL, isSystem = true`; block delete if in use (409).
- [ ] `services/admin.service.ts` — `getInsights()`: **aggregate-only** — users by role, count of ACTIVE engagements, simulated GMV (sum of SIMULATED_PAID amounts), open-reports count, rating distribution. Never returns any member's raw records (BR-12).
- [ ] `services/user.service.ts` — `updateMe(userId, {fullName?, avatarUrl?, baseCurrency?})`; `changePassword(userId, {currentPassword, newPassword})` (verify current with bcrypt, enforce password policy, re-hash). *(Covers FR-2 profile — the endpoints the audit flagged as missing a backend step.)*
- [ ] `controllers/` — `review.controller.ts`, `report.controller.ts`, `admin.controller.ts`, `user.controller.ts`.
- [ ] `routes/review.routes.ts` — `POST /` roleGuard('MEMBER'); `GET /advisor/:advisorId` roleGuard('MEMBER') (any signed-in — public reviews). Mounted at `/api/reviews`.
- [ ] `routes/report.routes.ts` — `POST /` roleGuard('MEMBER') (any signed-in user); `GET /` roleGuard('ADMIN'); `PATCH /:id` roleGuard('ADMIN'). Mounted at `/api/reports`.
- [ ] `routes/admin.routes.ts` — `GET /users`, `PATCH /users/:id/status`, `GET/POST/PATCH/DELETE /categories`, `GET /insights`, all roleGuard('ADMIN'). Mounted at `/api/admin`.
- [ ] `routes/user.routes.ts` — `PATCH /me`, `PATCH /me/password` roleGuard('MEMBER') (any signed-in). Mounted at `/api/users`.
- [ ] `routes/index.ts` — add the review, report, admin, and user routers.

**Frontend**
- [ ] `services/api.ts` additions — `reviews`, `reports`, `admin` (users/categories/insights), `users` (updateMe/changePassword).
- [ ] `components/ReviewForm.tsx` (member) — 1–5 star + comment, shown once per eligible engagement; disabled if already reviewed; loading/error + toast.
- [ ] Public advisor profile — render reviews list + average rating (reuse M6 profile view).
- [ ] `components/ReportUserButton.tsx` / modal — reason + description; usable from any profile; loading/error + toast.
- [ ] `pages/admin/ModerationQueuePage.tsx` — reports queue with `?status=` filter, resolve/dismiss + suspend action; loading/empty/error.
- [ ] `pages/admin/UsersPage.tsx` — user list/search with suspend / reactivate; loading/empty/error.
- [ ] `pages/admin/SystemCategoriesPage.tsx` — CRUD system categories; loading/empty/error.
- [ ] `pages/admin/InsightsPage.tsx` — aggregate stat cards + charts (users by role, active engagements, simulated GMV, open reports, rating distribution); explicitly NO per-member data; loading/empty/error.
- [ ] `pages/AdvisorDashboard.tsx` — own finances + provider area entry points (profile/toggle, services, incoming requests, client list, recommendation composer, reviews received). (Dashboard #2)
- [ ] `pages/AdminDashboard.tsx` — own finances + platform ops entry points (application queue from M5, moderation queue, insights, users, system categories). (Dashboard #3)
- [ ] `pages/ProfileSettingsPage.tsx` — edit profile (fullName/avatar/baseCurrency) + change-password form; loading/error + toast.

**Done when (acceptance):**
- [ ] A member reviews an advisor once; a second review for the same engagement returns 409; the advisor's `ratingAvg`/`ratingCount` update.
- [ ] A user reports another; an admin resolves and can suspend the reported user, who is then rejected on their next request.
- [ ] The admin sees aggregate insights but has no route to any member's raw transactions (403 / route absent).
- [ ] Every role lands on its own dashboard.
- [ ] Profile edit and change-password work end-to-end.

*Covers (graded requirement):* review system + ratings, moderation, User↔User self-referential relationship, admin aggregate-only insights (no god-mode), dashboards #2 and #3, and the FR-2 profile/password endpoints (FR-16/17/18, BR-12/13, rule #6).

---

## M10 — Finish and get ready to submit — NOT STARTED
*Goal:* Seed all three roles plus a realistic sample dataset, confirm the four required tests are green, write the README and AI-usage/prompt-history docs (AI under 30%), and package the correct zip/folder layout.
*Depends on:* M0–M9.

**Backend**
- [ ] `utils/seed.ts` — seed one **admin** (from `ADMIN_*` env), one **advisor** (with an APPROVED AdvisorApplication + AdvisorProfile + at least one active Service), and one **member**; all with valid bcrypt passwords and `status=ACTIVE`.
- [ ] `utils/seed.ts` — seed sample ledger data for the member: a few wallets (cash/bank), transactions across INCOME/EXPENSE/TRANSFER/ADJUSTMENT, at least one budget, and one goal (include one that auto-marks ACHIEVED to demo completion logic).
- [ ] `utils/seed.ts` — seed one **ACTIVE Engagement** (member↔advisor) with its one `SIMULATED_PAID` Payment, one **Recommendation**, and one **Review** (so the advisor's rating is non-default).
- [ ] `utils/seed.ts` — a few system categories (`userId=NULL, isSystem=true`).
- [ ] `package.json` — confirm the `seed` script runs `utils/seed.ts`; idempotent or documented as run-once against a fresh DB.

**Tests** (confirm the four are green — written earlier, not new here)
- [ ] `auth.test.ts` — register / login / me / reject bad token (M1).
- [ ] `roleGuard.test.ts` — member→admin route = 403 AND admin→`/advisor/*` = 403 (M1, allow-set).
- [ ] `walletBalance.test.ts` — a transfer forced to fail partway leaves both balances unchanged (M2, DB-transaction rollback).
- [ ] `engagementScope.test.ts` — read 200 → end engagement → read 403 (M7).
- [ ] Run `npm test` in `server/` and confirm all four pass.

**Frontend**
- [ ] Confirm every data screen still shows loading / empty / error states (graded across all milestones).
- [ ] Smoke-test the full role walkthrough against the seed (login as each seeded role and hit its dashboard).

**Submission docs**
- [ ] `README.md` — run steps: prerequisites, create DB, `server/.env` from `.env.example`, `npm install`, `npm run seed`, `npm run dev` (port 4000); `client/.env`, `npm install`, `npm run dev` (port 5175); the seeded login credentials for all three roles.
- [ ] `ai_usage.md` — final quantification; **keep total under 30%**; the wallet-balance logic and `assertActiveEngagement` marked hand-written/understood by me; running total recomputed.
- [ ] `prompt-history.md` — complete, code-only entries with my own-words understanding placeholders filled in.
- [ ] Zip / folder layout — arrange `client/`, `server/`, `docs/`, and the submission docs exactly as the college project doc requires; exclude `node_modules`, `.env`, and build artifacts.

**Done when (acceptance):**
- [ ] `npm run seed` populates a fresh DB and all three seeded roles can log in.
- [ ] All four tests pass under `npm test`.
- [ ] A grader can follow the README from clone to running app with no missing step.
- [ ] `ai_usage.md` total is under 30% and reconciles with `prompt-history.md`.
- [ ] The zip matches the required layout.

*Covers (graded requirement):* end-to-end demoability (requirements §8 acceptance list), the four required proof tests, seed data across all roles/relationships, and the mandatory submission deliverables.

---

## How to check it works

**Run it locally:** start PostgreSQL → `cd server && npm run seed && npm run dev` (port 4000) → `cd client && npm run dev` (port 5175) → log in as each seeded role.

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

Build M0 then M1 first (the foundation), then work through the steps in order. M0 is already ~75% done — finish it by adding the `PaymentService`/`AIService` interface stubs, confirming the health route's envelope, and wiring the client end-to-end (`services/api.ts` + a layout shell that fetches and shows `GET /api/health`). Then ship M1: the **`User` entity, login, the fresh-user `authenticate`, the allow-set `roleGuard`, and the admin seed** — with the `auth` and `roleGuard` tests green. That first working slice (finished M0 + M1) is your foundation for everything after.

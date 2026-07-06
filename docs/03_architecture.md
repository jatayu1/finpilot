# 03 · Architecture

> How the system is built and organized. This is the **only** doc that explains the tech stack and defines the folder structure — everything else links here.

---

## 1. Shape of the system

FinPilot is a normal layered client–server web app. The React frontend talks to an Express REST API using JSON. The API is the only part that touches the database.

```
┌─────────────┐     HTTPS/JSON      ┌──────────────────────────────────────────┐
│ React (SPA) │  ───────────────▶   │ Express API                              │
│  Vite + TS  │                     │  routes → controllers → services → repos │
└─────────────┘  ◀───────────────   │                    │                     │
                                     │              TypeORM entities            │
                                     └────────────────────┬─────────────────────┘
                                                          ▼
                                                   ┌─────────────┐
                                                   │ PostgreSQL  │
                                                   └─────────────┘
                                     (Redis + AIService are reserved seams — see §6)
```

**One rule:** the frontend never trusts itself. Every permission check and every input check happens at the API. Hiding a button in the UI is a convenience for the user, not a security control.

## 2. Backend layers

Every request passes through these layers from top to bottom, like a relay — **each layer does one job, then hands off to the next.** The example column follows one request: *a member adds an expense* (`POST /api/transactions`).

| Layer | What it does (plain) | Example — "member adds an expense" | Never does |
|-------|----------------------|-------------------------------------|------------|
| **Route** | The *address book*: maps a URL to a controller method and lists the middleware to run first. | `router.post('/transactions', authenticate, roleGuard('MEMBER'), validate(CreateTxnDto), txnController.create)` | Contains logic. |
| **Middleware** | *Generic gatekeepers* that run before the controller — checks that have nothing to do with money itself. | `authenticate` verifies the JWT and loads `req.user`; `roleGuard('MEMBER')` blocks non-members; `validate` rejects `amount ≤ 0`. | Knows anything about wallets or transactions (the domain). |
| **Controller** | The *receptionist*: reads the request, calls **one** service method, formats the HTTP reply. | `const t = await txnService.create(req.user.id, req.body); res.status(201).json(ok(t));` | Contains business rules or touches the DB. |
| **Service** | The *brain*: all business logic and decisions. | Checks the wallet belongs to `req.user`, then opens **one** DB transaction to insert the row **and** update the wallet balance. | Knows about HTTP — it has no `req`/`res`, so it is easy to test and reuse. (The advisor's read-only view calls the same service with the member's id.) |
| **Repository** | The *hands*: runs the actual database queries through TypeORM. | `walletRepo.findOneBy({ id })`, `txnRepo.save(txn)`. | Contains business rules. |
| **Entity** | The *blueprint*: a TypeORM class that maps to one database table (its columns, types, and relationships). | `@Entity() class Transaction { @Column('numeric') amount: string; @ManyToOne(() => Wallet) wallet: Wallet; … }` | — (it is just the shape) |

**Why split it this way?** Each layer can change without breaking the others. You could swap Express for another framework and only routes/controllers/middleware would change — the services stay the same. You can test business logic by calling a service directly, with no fake HTTP. And every business rule lives in exactly one place (the service), so there is one place to look and fix. This is where the college's "code structure and maintainability" marks come from.

## 3. Request flow (example: member adds an expense)

```
POST /api/transactions
  → auth middleware        verify JWT, load fresh user into req.user
  → role guard             require role = MEMBER
  → validator              body matches CreateTransactionDto (amount > 0, wallet/category exist)
  → TransactionController   call service
  → TransactionService      check wallet & category belong to req.user;
                            open DB transaction: insert row + update wallet balance; commit
  → TransactionRepository   persist
  → Controller              201 { success: true, data: <transaction> }
```

If any step fails, the central error handler returns the standard envelope (§5). Because the insert and the balance update run inside one DB transaction, the balance never changes without the row (and the row never saves without the balance change).

## 4. Authentication flow

```
Register → validate → hash password (bcrypt) → save User(role)
Login    → verify password → sign JWT { sub: userId, role } → return token + user
Request  → client sends Authorization: Bearer <token>
           → auth middleware verifies the signature/expiry,
             then LOADS THE USER ROW from the DB (fresh role + status)
           → role guard + ownership checks authorize the specific action
```

**Why reload the user from the DB on every request?** The database is the single source of truth for the user's current role and status — not the token. This gives two useful effects for free:

- A **suspended** user is blocked right away: if the loaded row has `status = SUSPENDED`, the middleware rejects the request (401/403), even if their token is still valid.
- A **freshly-approved advisor** gets advisor access on their very next request — no "log out and log back in" step, because the DB now says `role = ADVISOR`.

The JWT itself stays simple: it only carries the user id (`sub`) and role, so there is no session store to manage. The one extra DB read per request is what makes suspension and role changes take effect immediately. Full authorization detail (who can do what, and the advisor read-only scoping) lives in [06_rbac.md](06_rbac.md).

## 5. Cross-cutting conventions

- **Response envelope** — success: `{ "success": true, "data": ... }`; error: `{ "success": false, "error": { "code": "WALLET_NOT_FOUND", "message": "..." } }`. List responses add `{ page, pageSize, total }`.
- **Errors** — services throw typed `AppError`s (for example `NotFoundError`, `ForbiddenError`, `ValidationError`). One Express error-handling middleware turns them into the right HTTP status + envelope. Controllers never build error responses by hand.
- **Validation** — DTOs (request shapes) are validated at the boundary with `class-validator` or `zod`; invalid input never reaches a service.
- **Config** — all secrets and config come from environment variables, loaded once at startup. A committed `.env.example` documents them; the real `.env` is git-ignored.
- **Money** — stored as `numeric(14,2)` in Postgres and handled in code with a decimal helper or as integer paise — never as a floating-point number, so rounding never drifts (plain JS floats get `0.1 + 0.2` wrong).

## 6. Reserved seams (built later, designed now)

These are **not built in v1**, but the architecture leaves a clean hole for each so adding them later is a small addition rather than a rewrite:

- **`PaymentService` interface** — v1 has a **simulated** implementation: `charge()` just records a clearly-labelled `SIMULATED_PAID` payment row. A later version can swap in a real gateway (Razorpay/Stripe) behind the same interface — the hire/engagement flow never changes. This is why payments are labelled *simulated* everywhere, not faked ad hoc.
- **`AIService` interface** — methods like `categorize()` and `summarizeSpending()` sit behind an interface. v1 has **no AI** (a plain rule-based stub); a later version can swap in an LLM implementation behind the same interface, and nothing outside the seam knows AI is involved. *(Planned for v2 — see [future/deferred-features.md](future/deferred-features.md).)*
- **Redis cache** — services read through an interface that is a no-op pass-through in v1. Caching hot reports or advisor listings later needs no changes at the call sites.
- **File storage (`StorageService`)** — receipt and profile-image uploads go through a `StorageService` (local disk in v1, S3-compatible later).

Keeping these as interfaces is the whole point of being "future-ready": no speculative infrastructure now, just clean seams.

## 7. Folder structure

**Flat by layer, files named by feature** — the standard Express + TypeORM convention. This matches the college's suggested tree and maps 1:1 to the AI-usage table (one folder = one row), while the file names keep every feature easy to find. If the codebase later outgrows a flat layout, moving to a `modules/<feature>/` layout is a mechanical refactor with no logic changes.

```
finpilot/
├── client/                     # React + Vite + TypeScript
│   └── src/
│       ├── components/         # reusable UI (Navbar, forms, tables, charts)
│       ├── pages/              # route-level screens (per-role dashboards)
│       ├── services/           # API client (axios), typed calls per feature
│       ├── hooks/              # custom React hooks
│       ├── context/            # auth/session context
│       └── main.tsx
│
├── server/                     # Express + TypeORM + TypeScript
│   └── src/
│       ├── entities/           # TypeORM models — one file per entity (the 14 core entities)
│       │                       #   user, wallet, category, transaction, budget, goal,
│       │                       #   advisor-application, advisor-profile, service,
│       │                       #   engagement, payment, recommendation, review, report
│       ├── controllers/        # <feature>.controller.ts (parse request, call service, shape response)
│       │                       #   auth, user, wallet, transaction, category, budget, goal,   # ledger
│       │                       #   advisor, service, engagement, payment,                     # marketplace
│       │                       #   recommendation, review, report, admin
│       ├── services/           # <feature>.service.ts (business logic, ownership/engagement checks)
│       ├── routes/             # <feature>.routes.ts    (path → middleware → controller)
│       ├── dto/                # <feature>.dto.ts       (request validation schemas)
│       ├── middlewares/        # auth, roleGuard, validate, errorHandler
│       ├── utils/              # money, dates, pagination helpers
│       ├── common/             # AppError, response envelope, PaymentService & AIService seams
│       ├── config/             # data-source (TypeORM), env
│       ├── app.ts              # Express app wiring
│       └── server.ts           # entry point
│
├── docs/                       # these documents
├── README.md
└── ai_usage.md
```

The layer folders make the request pipeline obvious at a glance (`routes/` → `controllers/` → `services/` → `entities/`), and the `<feature>.` prefix means an examiner who asks "where is the engagement logic?" finds `engagement.controller.ts` / `engagement.service.ts` instantly. Cross-cutting code lives in `middlewares/`, `common/`, and `utils/`.

**On the repository layer:** the data-access job from §2 is done by **TypeORM repositories** obtained inside services (`dataSource.getRepository(Entity)`), so there is no separate `repositories/` folder by default. If a feature needs complex custom queries, add a `repositories/<feature>.repository.ts` and inject it into the service — the layering stays the same, only the query code moves out of the service.

## 8. Technology choices

The stack is mandated by the college; this table is *why each piece earns its place* (also required in the initial report).

| Tech | Why it's used |
|------|---------------|
| **React + TypeScript (Vite)** | Component-based UI with compile-time type safety across the client; Vite gives fast dev builds. Sharing types with the API contract cuts integration bugs. |
| **Node.js (LTS)** | The JavaScript runtime the whole backend runs on. Its single-threaded, non-blocking I/O model suits an I/O-bound REST API (most requests wait on Postgres, not the CPU), and it lets the client and server share one language (TypeScript) — fewer context switches and fewer integration bugs. Express, TypeORM, and all backend tooling (`ts-node`, `nodemon`, `npm`) run on it. |
| **Express** | A minimal, unopinionated HTTP layer *(a Node.js web framework)* — it lets us impose our own clean layering instead of fighting a framework's conventions. |
| **PostgreSQL** | Relational integrity is the whole point of a ledger: foreign keys, check constraints, and **ACID transactions** keep wallet balances correct. |
| **TypeORM** | Model the schema as TypeScript entities; the tables are built programmatically from those entities (a college hard rule — no manual table creation). Its parameterized queries also prevent SQL injection. |
| **JWT** | Stateless auth that fits a REST API and carries the role claim; no server session store needed. (We still reload the user from the DB per request — see §4 — for instant suspension and role changes.) |
| **bcrypt** | Industry-standard adaptive password hashing. |
| **Redis** *(optional, deferred)* | Reserved seam for caching hot reports later; not wired in for v1. |

## 9. Deployment (v1)

Everything runs on the local machine, as the college requires: Postgres locally, the `server` on one port, the `client` dev server on another, and the API base URL supplied via an environment variable. No Docker or cloud dependency for the demo. Containerization and CI are v2 concerns and are intentionally left out now.

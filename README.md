# FinPilot

FinPilot is a full-stack personal money tracker and advisor marketplace. Members maintain a transaction-backed ledger, budgets, and savings goals; approved advisors sell services and receive strictly read-only access to an active client's finances; administrators manage the platform without a route to any member's raw financial data.

This repository implements the v1 scope described in `docs/college/initial-report.md`. Payments are deliberately simulated and clearly labelled in the interface. No real money is charged.

## Technology stack

- React 19, TypeScript, Vite, React Router, Axios, React Hook Form, Tailwind CSS
- Express 5, TypeScript, TypeORM, PostgreSQL
- JWT authentication with a fresh database user lookup on every protected request
- bcrypt password hashing, class-validator request validation, Multer uploads, and Sharp image normalization
- Recharts for aggregate-only admin charts, Jest/Supertest for API and integrity tests

## Implemented v1 features

- Role-aware registration, login, profile settings, profile-picture uploads, password changes, and separate member/advisor/admin dashboards.
- Wallets and income, expense, transfer, and signed adjustment transactions. Wallet balances are maintained only by atomic ledger operations.
- Combined transaction search, filters, sorting, pagination, and optional JPEG/PNG/WebP receipts.
- Monthly overall/category budgets, calculated spending state, savings goals, contributions, and automatic goal achievement.
- Advisor applications and admin approval, public advisor profiles with uploaded covers, availability, services, discovery filters, and ratings.
- Hiring, one simulated payment per engagement, request acceptance/rejection, active/ended access state, and payment history.
- Active-engagement-only, read-only advisor views of a client's summary, transactions, budgets, and goals.
- Advisor recommendations, member completion/dismissal, engagement reviews, user reports, suspension/reactivation, system-category management, and aggregate admin insights.
- Responsive light/dark UI with reusable loading, empty, error, confirmation, form-feedback, status, money, progress, pagination, and media-placeholder components.

The v1 build intentionally excludes AI features, real payments, bank synchronisation, portfolios/net worth, scheduled transaction posting, chat, notifications, KYC, and Redis-backed caching.

## Prerequisites

- Node.js LTS with npm
- PostgreSQL (the project was developed with a local `finpilot` database)
- Git is optional for running the project

## First-time setup

Create the database from `psql` or pgAdmin:

```sql
CREATE DATABASE finpilot;
```

From the cloned repository root, configure and install the server:

```powershell
cd server
Copy-Item .env.example .env
npm install
```

Edit `server/.env` and replace `DATABASE_URL` and `JWT_SECRET` with local values. `ADMIN_PASSWORD` controls the seeded admin password. TypeORM creates the 14-entity schema from the entity classes when the app or seed starts in development; no manual table SQL is required.

Return to the repository root, then configure and install the client:

```powershell
cd client
Copy-Item .env.example .env
npm install
```

The committed examples use API port `4000` and client port `5176`.

## Seed the demo

From `server/` run:

```powershell
npm run seed
npm run seed:verify
```

The seed is non-destructive and safe to rerun. It creates or repairs all three roles, system categories, wallets, all four transaction types, a budget, active and achieved goals, an approved/open advisor with a service, an active engagement, exactly one simulated payment, a recommendation, and a review. It verifies maintained wallet balances against the transaction ledger before finishing. `seed:verify` authenticates every seeded role and checks that each account has the expected database role.

Demo sign-ins:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@finpilot.local` | `ADMIN_PASSWORD` from `server/.env` (`Admin@12345` if the example is unchanged) |
| Advisor | `advisor@finpilot.local` | `Advisor@12345` |
| Member | `member@finpilot.local` | `Member@12345` |

## Run locally

Open two terminals:

```powershell
cd server
npm run dev
```

```powershell
cd client
npm run dev
```

Then open `http://localhost:5176`. The API health endpoint is `http://localhost:4000/api/health`. Uploaded files are stored under `server/uploads/`. Receipts are served only through the authenticated, owner-scoped transaction endpoint; randomly named avatar and advisor-cover files are public because they appear on public marketplace profiles.

## Verification commands

```powershell
cd server
npm run build
npm run lint
npm run format:check
npm test -- --runInBand
npm audit
```

```powershell
cd client
npm run lint
npm run format:check
npm run build
npm audit
```

With the API and client development servers running on their documented ports, run the repeatable browser walkthrough from `client/`:

```powershell
npm run test:e2e
```

The walkthrough uses an installed Microsoft Edge or Google Chrome through `playwright-core`. If the admin password differs from the example, set `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD`; use `PLAYWRIGHT_EXECUTABLE_PATH` for a browser installed elsewhere.

The final verification passed both builds, both lint/format checks, all 44 backend tests across 8 suites, fresh and repeat-safe seeding, all three seeded logins, a 30-check live API/receipt smoke test, and the three-role browser walkthrough. The walkthrough includes UI creation of all four wallet types plus reversible avatar and advisor-cover upload cycles. The client production dependency audit reports no known vulnerabilities. The server audit reports one pre-existing moderate transitive `qs` advisory; the new Sharp dependency adds no reported advisory. The backend suite covers authentication, fresh-user RBAC, atomic wallet balance rollback, engagement-scoped access revocation, the complete marketplace flow, reviews/ratings, reports/suspension, admin privacy, secure receipt and profile-image rejection/lifecycle, and profile/password flows.

## Suggested three-role walkthrough

1. Sign in as the member and inspect the seeded accounts, four transaction types, budget, active/achieved goals, recommendations, engagement, and simulated payment.
2. Sign in as the advisor and inspect the public profile/services, active client, read-only financial view, and recommendation state.
3. Sign in as the admin and inspect advisor applications, moderation, users, system categories, and aggregate insights. There is intentionally no admin endpoint for a member's raw ledger.
4. For the access-control demonstration, create or use an active engagement, verify the advisor read succeeds, end it as a participant, and verify the next advisor read is denied. The automated `engagementScope.test.ts` proves the same `200 -> end -> 403` sequence.

## Project structure and documentation

```text
finpilot/
├── client/                 React/Vite application
├── server/                 Express/TypeORM API and tests
├── docs/                   v1 vision, requirements, architecture, data model, API, and RBAC
├── IMPLEMENTATION_PLAN.md  milestone checklist
├── dev-notes.md            implementation and maintenance notes
└── README.md
```

Start with `docs/college/initial-report.md`, then use `docs/02_requirements.md`, `docs/03_architecture.md`, `docs/04_data-model.md`, `docs/05_api-spec.md`, and `docs/06_rbac.md` for the detailed contracts.

Do not commit `.env`, `node_modules/`, `dist/`, or uploaded runtime media. For a college submission archive, include the source and documentation folders but exclude those generated/private paths.

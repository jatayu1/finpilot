# FinPilot

FinPilot is a full-stack personal money tracker, monthly cash-flow planner, manual portfolio manager, and advisor marketplace. Members maintain expected monthly income/expenses separately from the transaction-backed ledger, alongside budgets, savings goals, assets, liabilities, and a derived net-worth figure; approved advisors sell services and receive strictly read-only access to an active client's finances; administrators manage the platform without a route to any member's raw financial data.

This repository implements the v1 scope described in `docs/college/initial-report.md` plus the deliberately selected Portfolio and user-confirmed Monthly Plan extensions from `docs/future/deferred-features.md`. Advisor-marketplace payments are deliberately simulated and clearly labelled in the interface. No real money is charged by the marketplace.

## Technology stack

- React 19, TypeScript, Vite, React Router, Axios, React Hook Form, Tailwind CSS
- Express 5, TypeScript, TypeORM, PostgreSQL
- JWT authentication with a fresh database user lookup on every protected request
- bcrypt password hashing, class-validator request validation, Multer uploads, and Sharp image normalization
- Recharts for aggregate-only admin charts, Jest/Supertest for API and integrity tests

## Implemented features

- Role-aware registration, login, profile settings, profile-picture uploads, password changes, and separate member/advisor/admin dashboards.
- Wallets and income, expense, transfer, and signed adjustment transactions. Wallet balances are maintained only by atomic ledger operations.
- Combined transaction search, filters, sorting, pagination, and optional JPEG/PNG/WebP receipts.
- Monthly overall/category budgets, calculated spending state, savings goals, contributions, and automatic goal achievement.
- A dedicated Monthly Plan for expected salary/other income and subscriptions, bills, EMIs, or other expenses. Members can select any month, see expected income/expense/remainder and due/recorded states, pause/resume plans, and explicitly record the scheduled remainder or a custom amount into the real ledger. The record form locks the plan month to the month currently shown on the page, while the actual payment date remains separate; links from Portfolio and Transactions scroll to and highlight the related item. Plans never post silently in the background.
- Manual assets and liabilities with exact decimal values, valuation dates, full owner-scoped CRUD, and a server-derived net worth (`base-currency wallets + assets - liabilities`). A Liability is the total outstanding debt while its linked EMI is a monthly expense plan. The connection works from either screen: an EMI can link/create a Liability, and adding/changing/removing a Liability's monthly amount synchronizes the unique EMI. New EMI liabilities can use an exact `monthly amount × remaining installments` balance or an explicit outstanding balance.
- Members can record the remaining monthly EMI, a custom amount, or the full outstanding balance from one of their same-currency accounts. Scheduled liabilities show an exact principal-only count of payments left and an estimated completion month based on the current balance/EMI; interest and future changes are explicitly excluded.
- Liability repayments are one atomic operation: debit the selected account, lower the liability, and create a linked expense transaction together. The Portfolio card's **Monthly amount** action delegates to the linked plan's scheduled-record workflow, so its category, plan link, plan month, paused state, and active month range stay consistent; custom and full payments remain direct compatibility actions. Linked repayments can be reversed safely from the transaction list, which restores both balances.
- Historical EMI views reconstruct the best available opening debt from the current balance plus retained linked payments that actually happened on or after the selected month's first day. This preserves old paid/final-payment states after a later payoff, but it is not full event sourcing: manual balance edits or removed links/history can limit an older month's accuracy.
- Advisor applications and admin approval, public advisor profiles with uploaded covers, availability, services, discovery filters, and ratings.
- Hiring, one simulated payment per engagement, request acceptance/rejection, active/ended access state, and payment history.
- Active-engagement-only, read-only advisor views of a client's summary, transactions, budgets, goals, assets, liabilities, and net worth.
- Advisor recommendations, member completion/dismissal, engagement reviews, user reports, suspension/reactivation, system-category management, and aggregate admin insights.
- Responsive light/dark UI with reusable loading, empty, error, confirmation, form-feedback, status, money, progress, pagination, and media-placeholder components.

The current build intentionally excludes advanced/live portfolio valuation, AI features, real payments, bank synchronisation, **automatic background transaction posting**, chat, notifications, KYC, and Redis-backed caching. Assets and liabilities are manually valued in the user's base currency; there are no price feeds, SIP units, interest/principal amortisation schedules, or FX conversion. Monthly Plans and EMI due dates are implemented, but every real occurrence still needs the member to click Record and confirm an account/date; reminders, lender integration, and automatic EMI execution remain deferred.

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

Edit `server/.env` and replace `DATABASE_URL` and `JWT_SECRET` with local values. `ADMIN_PASSWORD` controls the seeded admin password. TypeORM creates the 17-entity schema from the entity classes when the app or seed starts in development; no manual table SQL is required. Production disables automatic synchronization, so a production deployment must apply an explicit schema migration first.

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

The seed is non-destructive and safe to rerun. It creates or repairs all three roles, system categories, wallets, all four transaction types, a budget, active and achieved goals, a recorded salary plan, a bill plan, one manual asset and liability, an approved/open advisor with a service, an active engagement, exactly one simulated payment, a recommendation, and a review. It verifies maintained wallet balances against the transaction ledger and prints the derived demo net worth before finishing. `seed:verify` authenticates every seeded role and checks that each account has the expected database role.

Demo sign-ins:

| Role    | Email                    | Password                                                                        |
| ------- | ------------------------ | ------------------------------------------------------------------------------- |
| Admin   | `admin@finpilot.local`   | `ADMIN_PASSWORD` from `server/.env` (`Admin@12345` if the example is unchanged) |
| Advisor | `advisor@finpilot.local` | `Advisor@12345`                                                                 |
| Member  | `member@finpilot.local`  | `Member@12345`                                                                  |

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
npm run test:money
npm audit
```

With the API and client development servers running on their documented ports, run the repeatable browser walkthrough from `client/`:

```powershell
npm run test:e2e
```

The walkthrough uses an installed Microsoft Edge or Google Chrome through `playwright-core`. If the admin password differs from the example, set `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD`; use `PLAYWRIGHT_EXECUTABLE_PATH` for a browser installed elsewhere.

The release verification passes both builds, both lint/format checks, the exact client money-format check, and **86 backend tests across 12 suites**. Portfolio coverage includes owned CRUD, exact decimal aggregation, validation boundaries including the `Asia/Kolkata` midnight rollover, ownership isolation, base-currency handling, active-advisor read access and immediate revocation. Liability-payment coverage checks monthly/custom/full calculations, scheduled-plan delegation and provenance, atomic account/liability/ledger updates, same-currency ownership checks, double-click/race protection, protected linked transactions, receipt cleanup, and exact reversal. Monthly Plan coverage adds owner-scoped CRUD, type/category/date/money validation, month summaries and historical EMI reconstruction, salary/subscription/EMI recording and reversal, exact EMI-liability creation, bidirectional synchronization/backfill, late-payment plan months, safe detached-history behavior, and concurrent scheduled-record protection. The complete browser walkthrough passes for MEMBER, ADVISOR, and ADMIN; its repayment leg creates disposable data, records a custom partial payment plus the monthly remainder, reverses both, proves the original account/portfolio snapshots return exactly, and confirms that an engaged advisor still receives only a read-only view.

## Suggested three-role walkthrough

1. Sign in as the member and inspect the seeded accounts, four transaction types, Monthly Plan, budget, active/achieved goals, portfolio/net worth, recommendations, engagement, and simulated payment. Create a salary or subscription plan and explicitly record it. Then create an EMI that links/creates a liability, record a payment from a base-currency account, and observe the account balance, liability balance, plan state, net worth, and linked expense update together.
2. Sign in as the advisor and inspect the public profile/services, active client, read-only financial and portfolio view, and recommendation state.
3. Sign in as the admin and inspect advisor applications, moderation, users, system categories, and aggregate insights. There is intentionally no admin endpoint for a member's raw ledger.
4. For the access-control demonstration, create or use an active engagement, verify the advisor read succeeds, end it as a participant, and verify the next advisor read is denied. The automated `engagementScope.test.ts` proves the same `200 -> end -> 403` sequence.

## Project structure and documentation

```text
finpilot/
├── client/                 React/Vite application
├── server/                 Express/TypeORM API and tests
├── docs/                   v1 vision, requirements, architecture, data model, API, and RBAC
├── dev-notes.md            implementation and maintenance notes
└── README.md
```

Start with `docs/college/initial-report.md`, then use `docs/02_requirements.md`, `docs/03_architecture.md`, `docs/04_data-model.md`, `docs/05_api-spec.md`, and `docs/06_rbac.md` for the detailed contracts.

Do not commit `.env`, `node_modules/`, `dist/`, or uploaded runtime media. For a college submission archive, include the source and documentation folders but exclude those generated/private paths.

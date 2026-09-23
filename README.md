# FinPilot

FinPilot is a full-stack personal money tracker, monthly cash-flow planner, manual portfolio manager, and advisor marketplace. Members maintain expected monthly income/expenses separately from the transaction-backed ledger, alongside budgets, savings goals, assets, liabilities, and a derived net-worth figure; approved advisors sell services and receive strictly read-only access to an active client's finances; administrators manage the platform without a route to any member's raw financial data.

This repository implements the v1 scope described in `docs/college/initial-report.md` plus the deliberately selected Portfolio, user-confirmed Monthly Plan, in-app Notification, and Credit facility extensions documented in `docs/future/deferred-features.md`. Advisor-marketplace payments are deliberately simulated and clearly labelled in the interface. No real money is charged by the marketplace.

## Technology stack

- React 19, TypeScript, Vite, React Router, Axios, React Hook Form, Tailwind CSS
- Express 5, TypeScript, TypeORM, PostgreSQL
- JWT authentication with a fresh database user lookup on every protected request
- bcrypt password hashing, class-validator request validation, Multer uploads, and Sharp image normalization
- Recharts for aggregate-only admin charts, Jest/Supertest for API and integrity tests

## Implemented features

- Role-aware registration and login, a dedicated Profile screen for identity/photo/password changes, an account-persisted Settings screen, and separate member/advisor/admin dashboards. Settings include System/Light/Dark appearance and Indian (`1,23,456`) or International (`123,456`) number grouping.
- Every editable money amount accepts manually typed or pasted commas and automatically redraws separators in the selected grouping style while keeping the exact comma-free decimal sent to the API. Displayed currency follows the same preference; dates, ratings, due days, and installment counts remain ordinary ungrouped values.
- Wallets and income, expense, transfer, and signed adjustment transactions. Wallet balances are maintained only by atomic ledger operations.
- Combined transaction search, filters, sorting, pagination, and optional JPEG/PNG/WebP receipts.
- Category selection uses one GitHub-style searchable picker in transaction create/edit, transaction filters, Monthly Plans, and Budgets. Typing ranks matching system and private custom categories, and editable forms offer an explicit **Create** result for a new income/expense category. The filter remains search-only. Members can rename or delete their custom categories from the picker, so there is no separate member Categories page; the administrator's System categories screen remains separate and unchanged.
- Existing-record references such as accounts and liabilities use searchable, keyboard-accessible pickers. These reference pickers deliberately do not create a half-filled record: a new account or liability is still created through its complete form, while typing here only finds an existing choice.
- Monthly overall/category budgets, calculated spending state, savings goals, contributions, and automatic goal achievement.
- A dedicated Monthly Plan for expected salary/other income and subscriptions, bills, EMIs, or other expenses. Members can navigate months, preserve the month/filter in the URL, filter All/Due/Overdue/Unrecorded/Paused items, and separately see planned expenses and the amount still left to pay after selected-month records. In the current month's All view, current expenses and a read-only next-month expense preview are separated and date-sorted; the summary cards still count the current month only, the preview section has one **View and manage** action, and plans outside each month's active range are omitted. Non-All filters and explicitly browsed previous/future months remain selected-month-only views, while the paid-off EMI archive is rendered once. Future views forecast linked EMIs from the current balance without writing financial data: the capped final EMI remains in its payment month, later months omit it, and paused/start/end boundaries are respected. Members can pause/resume plans and explicitly record the scheduled remainder or a custom amount into the real ledger. A review-first **Record due items** flow lets the member select up to 50 due/overdue plans, choose an account per row, and record them atomically after confirming one actual date; the server rejects the whole batch if a displayed remainder changed after review. The Overview surfaces current due/overdue items. A paid-off loan's linked EMI moves out of active Monthly expenses into a completed-loan archive while keeping its selected-month record history. Plans never post silently in the background.
- Manual assets and liabilities with exact decimal values, valuation dates, full owner-scoped CRUD, and a server-derived net worth (`base-currency wallets + assets - liabilities`). The protected accounting kinds remain `PROPERTY | VEHICLE | INVESTMENT | OTHER` for assets and `LOAN | CREDIT_CARD | OTHER` for liabilities. A member can also search, create, rename, and reuse private display types such as “Gold” or “Education loan”; internally these safely refine the canonical `OTHER` kind instead of inventing a new accounting enum. A Liability is the total outstanding debt while its linked EMI is a monthly expense plan. The connection works from either screen: an EMI can link/create a Liability, and adding/changing/removing a Liability's monthly amount synchronizes the unique EMI. New EMI liabilities can use an exact `monthly amount × remaining installments` balance or an explicit outstanding balance.
- Members can record the remaining monthly EMI, a custom amount, or the full outstanding balance from one of their same-currency accounts. Scheduled liabilities show an exact principal-only count of payments left and the estimated final-EMI month based on the current balance/EMI; that month still contains the last payment, and interest and future changes are explicitly excluded.
- Liability repayments are one atomic operation: debit the selected account, lower the liability, and create a linked expense transaction together. The Portfolio card's **Monthly amount** action delegates to the linked plan's scheduled-record workflow, so its category, plan link, plan month, paused state, and active month range stay consistent; custom and full payments remain direct compatibility actions. A zero-balance Liability moves automatically from outstanding balances into **Paid-off liabilities**, and its linked EMI moves into **Completed loan plans**. Both archives retain the useful management/history actions; reversing a payoff restores the balance and automatically returns both records to their active sections. Both Portfolio and Monthly Plan expose a **Review / reverse** history that identifies the exact amount, date, and account before safely restoring every affected balance.
- Historical EMI views reconstruct the best available opening debt from the current balance plus retained linked payments that actually happened on or after the selected month's first day. This preserves old paid/final-payment states after a later payoff, but it is not full event sourcing: manual balance edits or removed links/history can limit an older month's accuracy.
- A dedicated **Credit** page tracks credit cards, pay-later accounts, and lender credit lines: limit, outstanding usage, available credit, utilization, and over-limit amounts. Each borrowing is the same Liability shown in Portfolio, with an optional EMI in Monthly Plan. Opening usage plus its EMI saves atomically; existing liabilities can be linked without copying debt. Payments and reversals recalculate credit automatically. Controls include explicit outstanding corrections, over-limit confirmation, local Active/Frozen/Closed tracking, and safe unlink/delete rules. Unused limits are not money owned and never increase net worth. This is manual tracking, not lender synchronization or statement/interest calculation; see [credit-facilities.md](docs/credit-facilities.md).
- Advisor applications and admin approval, public advisor profiles with uploaded covers, availability, services, discovery filters, and ratings.
- Hiring, one simulated payment per engagement, request acceptance/rejection, active/ended access state, and payment history.
- Active-engagement-only, read-only advisor views of a client's summary, transactions, budgets, goals, assets, liabilities, and net worth.
- Advisor recommendations, member completion/dismissal, engagement reviews, user reports, suspension/reactivation, system-category management, and aggregate admin insights.
- Saved in-app notifications for recommendations, advisor application decisions, engagement updates, completed report reviews, and exceeded budget limits. Every role has a bell/unread count and `/notifications` inbox with All/Unread filters, read/unread controls, mark-all-read, pagination, and contextual links. Alerts share the originating database transaction; one budget/month warning avoids repeat spam. No email, browser push, scheduled reminders, or automatic payments are involved.
- Responsive account-selectable light/dark UI with reusable loading, empty, error, confirmation, form-feedback, status, money, progress, pagination, and media-placeholder components.

The current build intentionally excludes advanced/live portfolio valuation, AI features, real payments, bank synchronisation, **automatic background transaction posting**, chat, KYC, and Redis-backed caching. Assets and liabilities are manually valued in the user's base currency; there are no price feeds, SIP units, interest/principal amortisation schedules, or FX conversion. Monthly Plans and EMI due dates are implemented, but every real occurrence still needs the member to click Record and confirm an account/date; scheduled reminders, lender integration, and automatic EMI execution remain deferred.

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

Edit `server/.env` and replace `DATABASE_URL` and `JWT_SECRET` with local values. `ADMIN_PASSWORD` controls the seeded admin password. TypeORM creates the 20-entity schema from the entity classes when the app or seed starts in development; no manual table SQL is required. Production disables automatic synchronization, so a production deployment must apply an explicit schema migration first.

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

To verify Notifications specifically (bell, inbox, real budget event, read-state persistence, role isolation, and mobile layout):

```powershell
npm run test:notifications
```

This focused check uses disposable accounts and removes only their generated fixture data afterward. The API must use the same local development database as `server/.env`; the script refuses non-local server URLs and production mode. It does not change demo users or their saved notifications.

To verify Credit specifically (opening usage plus EMI, grouped inputs, cross-page links, payment/reversal totals, correction, linking existing debt, and responsive themes):

```powershell
npm run test:credit
```

This check also requires both local development servers, uses a disposable account, and removes only its own fixture data. It never borrows money or contacts a credit provider.

To check consistent repeated-item card widths, incomplete rows, archives, and responsive layouts, start the client development server and run `npm run test:record-grid` from `client/`. This layout-only browser check intercepts API requests with test fixtures; it does not require the API/database or alter user records. It does not change the separate summary/stat tile layouts.

The walkthrough uses an installed Microsoft Edge or Google Chrome through `playwright-core`. If the admin password differs from the example, set `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD`; use `PLAYWRIGHT_EXECUTABLE_PATH` for a browser installed elsewhere.

The release verification passes both builds, both lint/format checks, the exact client money-format check, and **156 backend tests across 18 suites**. Portfolio coverage includes owned CRUD, exact decimal aggregation, validation boundaries including the `Asia/Kolkata` midnight rollover, ownership isolation, base-currency handling, active-advisor read access and immediate revocation. It also covers private Asset/Liability type normalization, protected aliases, concurrent duplicates, owner/scope-safe assignment, nested EMI Liability creation, rename propagation, and in-use deletion conflicts. Liability-payment coverage checks monthly/custom/full calculations, scheduled-plan delegation and provenance, atomic account/liability/ledger updates, same-currency ownership checks, double-click/race protection, protected linked transactions, receipt cleanup, owner-scoped month history, and exact reversal. Monthly Plan coverage adds owner-scoped CRUD, type/category/date/money validation, planned-versus-remaining expense summaries, per-plan overpayment clamping, historical EMI reconstruction, start-month-aware upcoming due dates, display-only future EMI payoff projection with capped final installments and pause/start/end guards, salary/subscription/EMI recording and reversal, exact record-history selection including direct liability contributions, atomic reviewed-batch success/rollback/stale-review/range/future-month guards, exact EMI-liability creation, bidirectional synchronization/backfill, late-payment plan months, safe detached-history behavior, concurrent scheduled-record protection, and deterministic delete/record lock-order checks. Wallet and custom/system-category deletion locks referencing Monthly Plans in stable id order before locking the target row, matching recording and avoiding an inverse lock cycle while preserving friendly in-use conflicts. Preference coverage checks defaults, partial and complete persistence, auth hydration, safe response shapes, and invalid input without mutation. The complete browser walkthrough passes for MEMBER, ADVISOR, and ADMIN; it covers persisted appearance/number settings, Indian and International input grouping with comma-free API payloads, inline category create/search/select/rename/delete across every member category field, private Asset/Liability type create/search/rename/reuse/delete (including protected `mortgage` → **Loan** matching and in-use deletion refusal), searchable account/Liability references, the removed member route and retained admin category route, the separated and date-sorted current/next expense sections, a capped final EMI and its first projected-complete month, read-only preview and URL-backed plan navigation/filtering, current-month-only summaries, the Overview attention link, an atomic reviewed due-item batch with cleanup, exact repayment reversal, the full-payoff → paid-off Liability/completed EMI archives → reversal lifecycle, restored snapshots, and an engaged advisor's strictly read-only view.

The Notifications extension additionally passes 24 focused backend tests and `npm run test:notifications`. These cover recipient-only access, read-state persistence, repeated/concurrent event delivery, commit/rollback coupling, privacy-safe report messages, budget/EMI/batch/loan-payment triggers, simultaneous budget creation/spending and opposing report resolutions, plus desktop/mobile inbox behavior. Existing historical events are not automatically backfilled. The full role walkthrough noted above passed for the preceding settings release; the dedicated notification browser check verifies all three role inboxes for this extension without altering demo-user alerts.

The Credit extension adds 23 focused backend tests for opening usage/EMI, linked debt, exact aggregate totals, ownership, currency, over-limit races, correction, frozen/closed states, payment/batch/reversal integration, and lifecycle safeguards. The dedicated browser check uses its own local fixture; it also checks the Portfolio history month selector for reversing a backdated non-EMI payoff. The existing role walkthrough is not rerun against demo data for this extension.

## Suggested three-role walkthrough

1. Sign in as the member and inspect the seeded accounts, four transaction types, Monthly Plan, budget, active/achieved goals, portfolio/net worth, recommendations, engagement, and simulated payment. Search an account/category instead of scrolling a long list, then create a reusable custom asset or liability type and use it on a portfolio item. Create a salary or subscription plan and explicitly record it. Then create an EMI that links/creates a liability, record a payment from a base-currency account, and observe the account balance, liability balance, plan state, net worth, and linked expense update together.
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

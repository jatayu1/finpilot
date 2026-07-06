# Project Confirmation & Initial Report

> **College deliverable.** Submission format: **PDF** · Deadline: **21 July 2026**.
> Export this file to PDF before submitting. Fill every «placeholder» first.
> This is a standalone document for evaluation — it does not reference internal or future design notes.

---

## 1. Basic Information

| | |
|---|---|
| **Project Title** | FinPilot — Personal Finance Manager with an Advisor Marketplace |
| **Full Name** | Akash Das |
| **Student ID** | «your student ID» |
| **Term** | T22026_cs4010 |

---

## 2. Problem Statement

Money is now hard to track because it moves through many channels: UPI, debit and credit cards, cash, and bank transfers. At the end of a month most people cannot answer simple questions. Where did the money go? Why was the budget missed? How much was actually saved? Most expense-tracker apps only record transactions and draw charts, then stop. They leave the hard part — reading the numbers and changing habits — to the user. Tracking on its own rarely moves anyone to a better position.

The missing piece is a **trusted person**. Many people would do better with a money coach for accountability. Today that means sending screenshots and spreadsheets over chat, with no safe, permission-controlled way for an advisor to see the numbers and reply. There is no clean place to *find* a good advisor, *connect* with consent, and *work together on real data*.

**Who the users are.** The main users are people who manage their own money — students, working professionals, and freelancers — who want clarity and someone to keep them accountable. In the app this base user is called a **member**. The second user type is the **advisor**: a finance-savvy person who offers paid guidance. An advisor is a member whose application an admin approved. The third is the **admin**, who runs the platform.

**Why the app is needed.** FinPilot combines an accurate personal-finance tracker with a **two-sided advisor marketplace**. A member records income, expenses, transfers, budgets, and goals, and gets simple rule-based summaries. A member can also **apply to become an advisor** (an admin must approve), publish a profile with services, and be hired by other members. When a member hires an advisor, a **paid, consent-based engagement** is created. That engagement gives the advisor **read-only** access to the member's finances. The advisor then reviews the data and gives concrete recommendations (action items), which the member marks complete. Reviews, reporting, and admin moderation keep the marketplace trustworthy.

**What gap it fills.** The app moves personal finance from passive record-keeping to guided, accountable action. It gives a structured, permission-controlled way to involve a trusted advisor — something single-user trackers do not offer. This shows real depth in role-based access control (RBAC), relational data modelling, and business logic. *(≈ 330 words)*

---

## 3. System Overview

**What the system does.** FinPilot is a full-stack web application with two layers. The first is a personal **money tracker** every member uses: accounts (called wallets), income and expenses, transfers, budgets, and savings goals. The second is an **advisor marketplace** where members hire advisors for paid, permission-controlled coaching on that data.

**Major components.**
- **React frontend** — a role-aware single-page app; each role (member, advisor, admin) has its own dashboard.
- **Express REST API** — layered as routes → controllers → services → repositories; it enforces all authentication, authorization, and validation.
- **PostgreSQL via TypeORM** — the database schema is built programmatically from TypeORM entities, so no tables are created by hand.
- **JWT authentication + RBAC** — stateless login. The token carries the user id and role, but the API always reloads the user row from the database to get the current role and status before allowing an action.

**Primary business entity.** The **Transaction**. It is one income, expense, transfer, or balance adjustment owned by a member. It carries an amount, a **title and description (note)**, a category (which may be a member's **custom** category), a wallet (the account it affects), a date, and an optional uploaded **receipt image**.

**Typical interactions.** A member manages wallets and transactions; wallet balances are calculated from the transactions, never typed in. The member sets budgets and goals and can search and filter their history. A member may **apply to become an advisor**; once an admin approves, they gain a public profile and can offer services. A member **discovers** advisors, **hires** one through a chosen service (recorded with a **simulated** — fake — payment), and the advisor **accepts** to start an active engagement. The advisor then opens a **read-only** view of the member's finances (transactions, budgets, goals, and a summary), posts **recommendations** the member marks complete, and — after the engagement — can be **reviewed** by the member. Any user can **report** another. The **admin** approves advisor applications, resolves reports (and can suspend users), and views platform-wide aggregate insights only.

**High-level flow.**

```
Register / Login ──> role-specific dashboard
  Member:  Wallets ─> Transactions ─> Budgets & Goals ─> Summary
                 └─> Discover Advisor ─> Hire (simulated pay) ─> receive Recommendations ─> Review
  Advisor: (all member features) + Profile & Services ─> accept Engagement ─> read-only client view ─> advise
  Admin:   (all member features) + Advisor approvals ─> Reports/moderation ─> Platform insights
```

**Architecture (layered):** React → Express REST API → Business Services → TypeORM → PostgreSQL.

---

## 4. User Roles and Responsibilities

The system has **three roles** built as a superset ladder: an advisor is a member plus advisor powers, and an admin is a member plus platform powers. Authorization is enforced at the API in three layers: (1) verify the JWT and load the fresh user (rejecting a suspended user), (2) check the role against an explicit **allow-set** of roles, and (3) check ownership or an active engagement for the specific record.

*Example:* an advisor opens `/advisor/members/123/transactions`. Layer 1 checks their token and loads their user row, Layer 2 checks their role is ADVISOR, Layer 3 checks an ACTIVE engagement links them to member 123. If member 123 ended it, this returns 403.

### 4.1 Admin (platform operator)
- **Approvals & monitoring:** reviews and approves or rejects advisor applications; investigates and resolves user reports (may suspend accounts); manages user accounts and the shared **system category** catalogue.
- **Dashboard:** advisor-application queue, reports/moderation queue, platform **aggregate** insights (users by role, active engagements, ratings), and user management.
- **Privacy boundary:** the admin **cannot** read any member's private finances. There is no god-mode. Cross-user visibility is limited to aggregate totals — never raw transactions.

### 4.2 Member (owns the core entity)
- **Creates:** wallets (accounts), transactions (income, expense, transfer, adjustment; each with a title and description and an optional receipt image), budgets, savings goals, and **custom** categories. Can **apply to become an advisor** and can **hire** advisors.
- **Edits/deletes:** any of their **own** records. Wallet balances are system-maintained (calculated from transactions). A wallet that still has transactions cannot be deleted until they are removed (the API returns 409).
- **Interaction with advisors:** hires an advisor via a chosen service and a simulated payment; receives recommendations and marks them completed or dismissed; reviews the advisor after the engagement.
- **Business-logic limits:** a member can access **only** their own data; a transaction amount must be positive (except an ADJUSTMENT, which carries a signed up-or-down delta); a transfer must move money between two different wallets that both belong to the same member.
- **Dashboard:** income vs expense, budget status, goal progress, recent transactions, and a "My Advisor" panel (action items and engagement status).

### 4.3 Advisor
- **Actions:** keeps all member abilities, and also manages a public **profile** (headline, bio, expertise, open- or closed-for-work), creates **services** (one-time or recurring pricing), and accepts, rejects, or ends engagement requests.
- **Interaction with the core entity:** for members who hired them, the advisor has **read-only** access to that member's transactions, budgets, goals, and a summary. The advisor can **never create, edit, or delete** a member's records.
- **Business-logic limits:** all client access is scoped to an **active** engagement; ending it cuts access immediately (the next read returns 403). Posting a recommendation requires an active engagement.
- **Dashboard:** their own finances (as a member) plus a provider area — profile, services, incoming engagement requests, client list with read-only summaries, recommendation composer, and reviews received.

---

## 5. Core Entity Design

**Name of Core Entity:** `Transaction`

| Attribute | Type | Purpose |
|-----------|------|---------|
| id | UUID | Primary key |
| userId | UUID (FK → User) | **Ownership** — the member who owns it |
| walletId | UUID (FK → Wallet) | Source wallet (account) |
| toWalletId | UUID (FK → Wallet, nullable) | Destination wallet (transfers only) |
| categoryId | UUID (FK → Category, nullable) | Category (supports **custom** categories) |
| type | Enum (INCOME / EXPENSE / TRANSFER / ADJUSTMENT) | Direction of money |
| amount | Numeric(14,2) | Value; > 0 for every type except ADJUSTMENT, which is a signed delta |
| title | Varchar | Short name, e.g. "July salary" |
| note | Text (nullable) | Longer description; searchable together with the title |
| receiptUrl | Varchar (nullable) | **Media support** — uploaded receipt image |
| occurredAt | Date | When it happened |
| createdAt / updatedAt | Timestamp | Audit |

This meets the core-entity checklist: **title** (`title`), description (`note`), date (`occurredAt`), category/type, media upload (`receiptUrl`), and an ownership link to a member (`userId`).

**Related entities (well above the minimum of three).** The full model has 14 entities. Ledger layer: `User`, `Wallet` (an account), `Category` (system-wide or a member's own), `Transaction`, `Budget`, `Goal`. Marketplace layer: `AdvisorApplication`, `AdvisorProfile`, `Service`, `Engagement` (the paid member↔advisor connection; an ACTIVE one is the only thing that grants advisor read access), `Payment` (**simulated**), `Recommendation` (the advisor's action item), `Review`, `Report`.

The design shows every relationship type the requirement asks for:
- **One-to-one:** User ↔ AdvisorProfile.
- **One-to-many:** User → Wallet / Transaction / Budget / Goal; AdvisorProfile → Service; Engagement → Recommendation.
- **Many-to-one:** Transaction → Category / Wallet.
- **Self-referential many-to-many (with state):** Member ↔ Advisor via Engagement; User ↔ User via Report.

---

## 6. Feature Implementation Status

At the time of this initial report the **design is finalized** and implementation is beginning. "Designed" means the entities, endpoints, and rules are specified; "In progress" means coding has started.

| # | Feature | Status |
|---|---------|--------|
| 1 | Multi-role system (Member / Advisor / Admin) with JWT + RBAC | Designed → in progress |
| 2 | Core business entity (Transaction) with wallets and calculated balances | Designed → in progress |
| 3 | Authentication & authorization (JWT, bcrypt, three-layer API guards + engagement scope) | Designed → in progress |
| 4 | Role-specific dashboards | Designed |
| 5 | Ledger operations (income, expense, transfer, signed adjustment; budgets; goals) | Designed |
| 6 | Advanced search & filtering (transactions **and** advisor discovery) | Designed |
| 7 | Review system (advisor recommendations/action items + post-engagement reviews) | Designed |
| 8 | Completion logic (recommendation completion + savings-goal auto-achieve) | Designed |
| 9 | Advisor marketplace (application/approval, profiles, services, hire/engagement, **simulated** payments, moderation) | Designed → planned |

**Planned for a later version (v2).** These are not part of this submission and are listed only for honesty: a portfolio layer (assets, liabilities, and a net-worth number); recurring rules that auto-post salary/EMI/SIP on a schedule; in-app messaging/chat; and notifications. See `docs/future/deferred-features.md`.

---

## 7. Tech Stack Used and Purpose

| Technology | Purpose in Project |
|-----------|--------------------|
| **Node.js (LTS)** | The JavaScript runtime the whole backend runs on. Its non-blocking, event-driven I/O suits an I/O-bound REST API (most time is spent waiting on PostgreSQL, not on the CPU). Using JavaScript/TypeScript on both client and server means less context-switching and fewer integration bugs. Express and all backend tools run on Node.js. |
| **Express** | Small HTTP layer for the REST API *(a Node.js web framework)*; keeps the backend cleanly layered (routes → controllers → services → repositories). |
| **PostgreSQL** | Relational database. Its foreign keys, check constraints, and ACID transactions keep the money ledger and the engagement/payment state correct. *Why Postgres:* a wallet balance is only ever changed inside a DB transaction, so a partly-failed transfer leaves balances unchanged. |
| **TypeORM** | Entity-first ORM: the schema is built **programmatically from entities** (no manual table creation), and parameterized queries prevent SQL injection. |
| **React + TypeScript (Vite)** | Component-based frontend for a responsive, role-aware single-page app; TypeScript adds compile-time type safety. |
| **JWT / Token** | Stateless login. The token carries the user id and role, but the API reloads the user row on every request so the database is the source of truth for role and status. *Why:* a suspended user is rejected at once, and a freshly-approved advisor gets access on their next request with no re-login. |
| **Redis** *(optional, deferred)* | Reserved for caching frequently-read reports and advisor listings later; not used in the initial version. |
| **Additional libraries** | Backend: **bcrypt** (password hashing), **class-validator/zod** (server-side validation), **multer** (receipt image upload, images only, size-limited). Frontend: **react-router** (routing and UI-level role guards), **axios** (typed API calls), **react-hook-form** (forms/validation), **recharts** (report charts), **Tailwind CSS** (styling). |

**Why the allow-set guard.** Roles are checked against an explicit list of allowed roles, not a rank number. This lets us deliberately block admin from `/advisor/*` routes (an admin is not an advisor), which a simple "higher rank wins" check could not do.

---

## 8. Additional Features (If Any)

| Feature | Why it's useful | Technology | Status |
|---------|-----------------|-----------|--------|
| **Advisor marketplace** | Members discover and hire approved advisors; this is the main thing that sets FinPilot apart from a plain tracker. | Express + TypeORM (AdvisorProfile, Service, Engagement) | Core to this project |
| **Coaching loop (recommendations → completion)** | The advisor assigns action items; the member completes or dismisses them; both see progress — this turns advice into accountable action. | Backend service layer | Designed |
| **Read-only engagement access** | An ACTIVE engagement is the only thing that lets an advisor see a member's data, and only for reading; ending it cuts access immediately. | Three-layer RBAC + `assertActiveEngagement` | Designed |
| **Reviews & moderation** | Ratings plus a report/investigate flow keep the marketplace trustworthy; the admin can suspend a user. | PostgreSQL + admin tools | Planned |
| **Payment simulation** | Members "pay" for a service (one-time or recurring price) without a real gateway; payments are clearly labelled fake. | `PaymentService` (stub) | Planned |
| **Receipt image upload** | Attach proof to a transaction; satisfies the media requirement. It never changes a balance. | multer + local storage | Planned |
| **Calculated wallet balances** | A wallet balance is derived from its transactions and only changed inside a DB transaction, so the ledger stays correct even if an operation fails partway. | TypeORM (`dataSource.transaction`) + `utils/money.ts` | Designed |

---

*Prepared by Akash Das · Term T22026_cs4010 · «date of submission»*

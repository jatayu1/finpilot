# Project Confirmation & Initial Report

## 1. Basic Information

| | |
|---|---|
| **Project Title** | FinPilot — Personal Finance Manager with an Advisor Marketplace |
| **Full Name** | Akash Das |
| **Student ID** | «your student ID» |
| **Term** | T22026_cs4010 |

---

## 2. Problem Statement

Money today is hard to manage because it moves through many channels — UPI, debit and credit cards, cash, and bank transfers. At the end of a month, most people cannot answer simple questions: where did the money go, why was the budget missed, how much was actually saved. Even when every transaction is written down, the harder problem remains — understanding what the numbers mean and turning that into better spending habits.

What genuinely helps with that is a **trusted person** who can look at the real numbers and keep someone accountable. Doing this today usually means sending screenshots and spreadsheets over chat, with no safe, permission-controlled way for an advisor to see the actual data and respond — and no trustworthy place to find such an advisor.

FinPilot's target users are people who manage their own money — students, working professionals, and freelancers — who want both clarity about their finances and someone to keep them on track. FinPilot gives them an accurate personal-finance tracker: a **member** records income, expenses, transfers, budgets, and savings goals, with wallet balances calculated automatically from those transactions. On top of this, it adds a **two-sided advisor marketplace**. A member can apply to become an **advisor** (an **admin** approves the application), publish a profile with services, and be hired by other members. Hiring creates a paid, consent-based **engagement** that gives the advisor **read-only** access to that member's finances; the advisor reviews the data, assigns recommendations the member marks complete, and provides ongoing accountability. Reviews, reporting, and admin moderation keep the marketplace trustworthy.

The gap FinPilot addresses is the bridge between tracking money and acting on it — a structured, permission-controlled way to involve a trusted advisor in someone's real financial data. Building it requires genuine depth in role-based access control (RBAC), relational data modelling, and business logic: three roles with strict boundaries, fourteen related entities, and rules such as consent-scoped read-only access and all-or-nothing balance updates.

---

## 3. System Overview

**What it does.** FinPilot is a full-stack web app with two layers: a personal **money tracker** every member uses (wallets, transactions, budgets, goals) and an **advisor marketplace** where members hire advisors for permission-controlled coaching on that data.

**Major components.**
- **React frontend (Vite + TypeScript)** — a role-aware single-page app; each role has its own dashboard.
- **Express REST API** — layered routes → controllers → services → repositories; enforces all authentication, authorization, and validation.
- **PostgreSQL via TypeORM** — the schema is built programmatically from entities; no tables are created by hand.
- **JWT auth + RBAC** — the token carries the user id and role, but the API reloads the user row on each request so the database is the source of truth for role and status.

**Architecture diagram.**

```
React SPA (Vite + TypeScript)   <- browser
   |  HTTPS / JSON
   v
Express REST API
   routes -> controllers -> services -> repositories
   (JWT auth . RBAC . validation)
   |  TypeORM
   v
PostgreSQL   (schema built from entities)
```

**Primary business entity.** The **Transaction** — a single entry in a member's money records. Each transaction is an income, expense, transfer, or balance adjustment, and it stores an amount, a title, a short description, a category, the wallet it affects, the date it happened, and an optional receipt image.

**Interactions in the system.** Members act only on their **own** data; an advisor acts on a client's data only through an **active engagement** (read-only); an admin acts on **platform** items (applications, reports) but never on a member's private finances. The main flow per role:

- **Member:** register / log in → create and manage wallets, transactions, budgets, and goals → discover advisors → hire one (simulated payment) → receive recommendations and mark them complete → review the advisor.
- **Advisor:** everything a member can do, plus → set up a profile and services → accept / reject / end engagement requests → view a hired member's finances **read-only** → post recommendations.
- **Admin:** everything a member can do, plus → approve / reject advisor applications → handle reports (and suspend users) → view aggregate platform insights.

**Flow diagram (member-advisor lifecycle).**

```
Member registers / logs in
   |
   v
Manages wallets, transactions, budgets, goals
   |
   v
Discovers an advisor
   |
   v
Hires: picks a service + pays (simulated)
   |    engagement = REQUESTED
   v
Advisor accepts
   |    engagement = ACTIVE
   v
Advisor reads the member's finances (read-only)
   |
   v
Advisor posts recommendations
   |
   v
Member completes them + reviews the advisor
   |
   v
Either party ends the engagement
        engagement = ENDED (advisor access cut)
```

---

## 4. User Roles and Responsibilities

Three roles form a superset ladder: an advisor is a member plus advisor powers; an admin is a member plus platform powers. Authorization runs in three API layers: (1) verify the JWT and load the fresh user (rejecting a suspended one), (2) check the role against an explicit **allow-set**, (3) check ownership or an active engagement for the specific record.

*Example:* an advisor opens `/advisor/members/123/transactions`. Layer 1 loads their user; Layer 2 confirms role = ADVISOR; Layer 3 confirms an ACTIVE engagement links them to member 123 — if it ended, this returns 403.

### 4.1 Admin (Superuser)
- **Responsibilities:** manages their own finances like any member, and runs the platform.
- **Approvals & monitoring:** approves or rejects advisor applications; investigates and resolves user reports (and can suspend a user); monitors the platform through aggregate insights.
- **Also manages:** user accounts and the shared **system-category** catalogue.
- **Dashboard:** advisor-application queue, reports/moderation queue, aggregate platform insights, and user & system-category management.
- **Privacy boundary:** an admin **cannot** read any member's private finances — cross-user visibility is aggregate totals only.

### 4.2 Member (Role Type A)
- **Creates:** wallets (accounts), transactions, budgets, savings goals, and custom categories.
- **Edits / deletes:** any of their **own** records. A wallet balance is system-calculated (never edited directly), and a wallet that still has transactions cannot be deleted until they are removed (returns **409**).
- **Interaction with the core entity (Transaction):** each transaction is one of four types — an **income** or **expense** changes a single wallet the member owns (paying a shopkeeper in cash simply lowers the Cash wallet; the payee is only a label, not a wallet); a **transfer** moves money between two of the member's own wallets (e.g. bank → cash); an **adjustment** corrects a balance up or down.
- **Marketplace:** can apply to become an advisor; can browse and hire advisors (simulated payment); receives the advisor's **recommendations** (action items, e.g. "cancel unused subscriptions") and marks each one **completed** (done) or **dismissed** (skipped) so both sides can track progress; and reviews (rates) the advisor after the engagement. Any user can **report** another user.
- **Dashboard:** income vs expense, budget status, goal progress, recent transactions, and a "My Advisor" panel (recommendations to complete and engagement status).
- **Business-logic restrictions:** a member sees and changes **only their own** data, and the app stores only that member's own wallets (never anyone else's). Every amount is a **positive** number — the transaction *type* (income vs. expense) decides whether money comes in or goes out, not a minus sign — except an **adjustment**, which may be positive or negative to correct a balance. The two-wallet rule applies **only to transfers** (both wallets must be the member's own, and different); paying anyone else — inside or outside the app — is an **expense** that touches just one wallet; you record *who* you paid in the transaction's title or category (the payee is a label, not a wallet).

### 4.3 Advisor (Role Type B)
- **Actions they can perform:** everything a member can, plus manage a public **profile** (with an open/closed-for-work toggle), create **services** (one-time or recurring pricing), and **accept / reject / end** engagement requests. Within an active engagement they **create recommendations (action items)**; after an engagement they **receive the member's rating/review**.
- **How they interact with the core entity:** within an **active** engagement, an advisor has **read-only** access to the hired member's transactions (and budgets, goals, and summary) — they can **never create, edit, or delete** a member's records. Access is scoped to the active engagement; ending it cuts access immediately (the next read returns **403**).
- **Dashboard:** two parts — (1) their **own finances**, the same as a member's dashboard; and (2) an **advisor work area** with their public profile and the services they offer, incoming hire requests (engagements to accept or reject), a list of current clients with read-only finance summaries, a place to write recommendations, and the reviews members have left them.

---

## 5. Core Entity Design

**Core Entity:** `Transaction`

| Attribute | Type | Purpose |
|-----------|------|---------|
| id | UUID | Primary key |
| userId | UUID (FK → User) | **Ownership** — the member who owns it |
| walletId | UUID (FK → Wallet) | The account it affects |
| toWalletId | UUID (FK → Wallet, nullable) | Destination wallet (transfers only) |
| categoryId | UUID (FK → Category, nullable) | Category (supports custom categories) |
| type | Enum (INCOME / EXPENSE / TRANSFER / ADJUSTMENT) | Direction of money |
| amount | Numeric(14,2) | Value; > 0 except ADJUSTMENT (signed delta) |
| title | Varchar | Short name, e.g. "July salary" |
| note | Text (nullable) | Description; searchable with the title |
| receiptUrl | Varchar (nullable) | **Media** — uploaded receipt image |
| occurredAt | Date | When it happened |
| createdAt / updatedAt | Timestamp | Audit |

Meets the core-entity checklist: title, description (`note`), date (`occurredAt`), category/type, media (`receiptUrl`), and ownership (`userId`).

**Full model — 14 entities.** Ledger: `User`, `Wallet`, `Category`, `Transaction`, `Budget`, `Goal`. Marketplace: `AdvisorApplication`, `AdvisorProfile`, `Service`, `Engagement`, `Payment` (simulated), `Recommendation`, `Review`, `Report`. Relationships:
- **One-to-one:** User ↔ AdvisorProfile
- **One-to-many:** User → Wallet / Transaction / Budget / Goal; AdvisorProfile → Service; Engagement → Recommendation
- **Many-to-one:** Transaction → Category / Wallet
- **Self-referential many-to-many (with state):** Member ↔ Advisor via Engagement; User ↔ User via Report

---

## 6. Feature Implementation Status

The design is finalized and the **project foundation is implemented and running**; feature coding is now beginning. *Implemented* = built and working; *Designed* = entities, endpoints, and rules are specified but not yet coded.

| # | Feature | Status |
|---|---------|--------|
| 0 | Foundation & API skeleton (setup, PostgreSQL via TypeORM, Express app, centralized error handling, `/api/health`) | **Implemented** |
| 1 | Multi-role system (Member / Advisor / Admin) with JWT + RBAC | Designed |
| 2 | Core entity (Transaction) with wallets and calculated balances | Designed |
| 3 | Authentication & authorization (JWT, bcrypt, three-layer guards + engagement scope) | Designed |
| 4 | Role-specific dashboards | Designed |
| 5 | Ledger operations (income, expense, transfer, adjustment; budgets; goals) | Designed |
| 6 | Advanced search & filtering (transactions and advisor discovery) | Designed |
| 7 | Review system (recommendations + post-engagement reviews) | Designed |
| 8 | Completion logic (recommendation completion + savings-goal auto-achieve) | Designed |
| 9 | Advisor marketplace (application/approval, profiles, services, hire/engagement, simulated payments, moderation) | Designed |

**Deferred to v2** (not in this submission, listed for honesty): portfolio layer (assets, liabilities, net worth); recurring auto-posting; in-app chat; notifications.

---

## 7. Tech Stack Used and Purpose

| Technology | Purpose |
|-----------|---------|
| **Node.js (LTS)** | The backend runtime; non-blocking I/O suits an I/O-bound REST API, and one language across client and server reduces integration bugs. |
| **Express** | Minimal Node.js web framework; keeps the backend cleanly layered (routes → controllers → services → repositories). |
| **PostgreSQL** | Relational database; foreign keys, constraints, and ACID transactions keep the ledger correct — a wallet balance only changes inside a DB transaction, so a failed transfer leaves balances unchanged. |
| **TypeORM** | Entity-first ORM; the schema is built programmatically from entities (no manual tables), and parameterized queries prevent SQL injection. |
| **React + TypeScript (Vite)** | Component-based, role-aware SPA; TypeScript gives compile-time type safety. |
| **JWT** | Stateless login; the API reloads the user on each request so the DB is the source of truth for role/status (a suspended user is blocked at once; a new advisor needs no re-login). |
| **Redis** *(deferred)* | Reserved for caching reports/listings later; not used in this version. |
| **Key libraries** | **bcrypt** (password hashing), **class-validator** (server-side validation), **multer** (receipt upload), **axios** + **react-router** (frontend), **react-hook-form**, **Tailwind CSS**. |

---

## 8. Additional Features

| Feature | Why it's useful | Status |
|---------|-----------------|--------|
| **Advisor marketplace** | Members discover and hire approved advisors and get coaching on their finances under consent-based, read-only access. | Designed |
| **Recommendations & completion** | Advisor assigns recommendations (action items); the member marks each completed or dismissed; both sides see progress — turning advice into accountable action. | Designed |
| **Payment simulation** | Members "pay" for a service (clearly labelled fake, no real gateway). | Planned |
| **Receipt image upload** | Attach proof to a transaction; never changes a balance. | Planned |
| **Calculated wallet balances** | Balances are derived from transactions and only changed inside a DB transaction, so the ledger stays correct even if an operation fails partway. | Designed |

---

*Akash Das · Term T22026_cs4010 · «date of submission»*

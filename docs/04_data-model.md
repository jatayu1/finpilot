# 04 · Data Model

> The database, made concrete. This lists every entity, its fields, its types, its relationships, and its constraints. This is the file you generate the TypeORM entities from. Who is allowed to touch each row is in [06_rbac.md](06_rbac.md); how the data is exposed over HTTP is in [05_api-spec.md](05_api-spec.md).

Every table has `id` (UUID, primary key), `createdAt`, and `updatedAt` unless a note says otherwise. Money is always stored as `numeric(14,2)` (a fixed-point decimal, never a float). Enums are Postgres enum types.

FinPilot v1 has **14 entities** in two groups:

- **Ledger** — a member's own money: `User`, `Wallet`, `Category`, `Transaction`, `Budget`, `Goal`.
- **Marketplace** — hiring an advisor: `AdvisorApplication`, `AdvisorProfile`, `Service`, `Engagement`, `Payment`, `Recommendation`, `Review`, `Report`.

> A portfolio layer (assets, liabilities, and a net-worth number) is **planned for v2** — see [future/deferred-features.md](future/deferred-features.md). It is not part of v1.

---

## ER overview

```
   LEDGER (every member owns these)
                       ┌──────────────┐
                       │     User     │  role: MEMBER | ADVISOR | ADMIN
                       └──────┬───────┘
        ┌──────────┬──────────┼──────────┬──────────────┐
        ▼ owns     ▼ owns     ▼ owns     ▼ owns          ▼ (marketplace →)
   ┌────────┐  ┌────────┐  ┌────────┐  ┌────────┐
   │ Wallet │  │ Budget │  │  Goal  │  │Category│  (Category: system OR a member's own)
   │(account)│ └───┬────┘  └────────┘  └───┬────┘
   └───┬────┘      │ N─1 (optional)         │ N─1 (optional)
       │ 1─N       ▼                        ▼
       ▼    ┌──────────────────────────────────────────────┐
   ┌──────────────────────────────────────────────────────┐
   │                     Transaction                       │ ← CORE ENTITY
   │  wallet, toWallet?, category?, type, amount, title,   │
   │  note, receiptUrl?, occurredAt                        │
   └──────────────────────────────────────────────────────┘

   MARKETPLACE
   AdvisorApplication (member → admin approval)
   User ─1:1─▶ AdvisorProfile ─1:N─▶ Service ─chosen in─▶ Engagement (member↔advisor, self-ref M:N)
   Engagement ─1:N─▶ {Payment (simulated), Recommendation}     Engagement ─1:1─▶ Review
   Report (User ↔ User, self-referential)
```

**Relationship types demonstrated** (the "justify why entities exist" requirement):

- **One-to-One:** User ↔ AdvisorProfile (one profile per advisor).
- **One-to-Many:** User → Wallet / Transaction / Budget / Goal; AdvisorProfile → Service; Engagement → Recommendation.
- **Many-to-One:** Transaction → Category; Transaction → Wallet.
- **Self-referential Many-to-Many (with state):** Member ↔ Advisor through `Engagement`; User ↔ User through `Report`.

Example: an `Engagement` row has both a `memberId` and an `advisorId`, and both point back to the `User` table. That is what makes it a self-referential many-to-many — a `User` connects to another `User`, and the row also carries a `status`.

---

## Ledger

### User
The account. `role` drives everything in [06_rbac.md](06_rbac.md). The three roles are a **superset ladder**: an Advisor is a Member who also got an advisor grant; an Admin is a Member who also got platform powers.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| email | varchar, **unique**, lowercased | |
| passwordHash | varchar | bcrypt hash |
| fullName | varchar | |
| role | enum `MEMBER｜ADVISOR｜ADMIN` | starts `MEMBER`; becomes `ADVISOR` when an application is approved; `ADMIN` is seeded |
| status | enum `ACTIVE｜SUSPENDED` | an admin can suspend a user |
| baseCurrency | char(3) | default `INR` |
| avatarUrl | varchar, null | |

### Wallet  *(an account)*
A money account owned by a member. It models **cash in hand, a named bank account, a card, or a digital wallet** (the "which bank" is just the `name`). The balance is **calculated** from the wallet's transactions — it is never typed in. A manual correction is recorded as an `ADJUSTMENT` transaction so the history always adds up.

Why calculated and not typed: if the balance were a number you edit by hand, it could disagree with the transactions behind it. Deriving it from transactions keeps the two in sync by construction.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| userId | uuid FK → User | owner |
| name | varchar | "Cash", "HDFC Savings" |
| type | enum `CASH｜BANK｜CARD｜DIGITAL` | |
| balance | numeric(14,2) | system-maintained (sum of its transactions) |
| currency | char(3) | |

Relationship: **User 1─N Wallet**. Deleting a wallet that still has transactions is blocked (returns 409).

### Category
Two kinds live in one table: **system categories** (`userId = NULL`, managed by admins, shared by everyone) and a **member's own custom categories** (`userId` set).

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| userId | uuid FK → User, **null** | null = system category |
| name | varchar | |
| kind | enum `INCOME｜EXPENSE` | |
| isSystem | boolean | true when userId is null |

Unique on `(userId, name, kind)`.

### Transaction  *(the core entity)*
The heart of the ledger — one income, expense, transfer, or balance adjustment. It meets the college's core-entity checklist: a **title**, a description (`note`), a date (`occurredAt`), a category/type, an owner (`userId`), and a **media upload** (`receiptUrl`, an uploaded image).

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| userId | uuid FK → User | owner (the member) |
| walletId | uuid FK → Wallet | the account this row affects — **credited** for INCOME, **debited** for EXPENSE, and the **"from"** account for a TRANSFER |
| toWalletId | uuid FK → Wallet, null | the **"to"** account — used **only** by a TRANSFER; `null` for INCOME / EXPENSE / ADJUSTMENT |
| categoryId | uuid FK → Category, null | supports **custom** categories (e.g. "agricultural income", "side job") |
| type | enum `INCOME｜EXPENSE｜TRANSFER｜ADJUSTMENT` | see the type notes below |
| amount | numeric(14,2) | **> 0** for every type except `ADJUSTMENT` |
| title | varchar | short name, e.g. "July salary", "Groceries" |
| note | text, null | longer description; searchable |
| receiptUrl | varchar, null | uploaded image (media support) |
| occurredAt | date | when it happened |

**How many wallets does a transaction touch?** Only a **TRANSFER** uses two. **INCOME** and **EXPENSE** use just **one** — your own account — and leave `toWalletId` empty. The `type` (not a plus/minus sign on `amount`) decides whether that wallet goes up or down:

| Type | Wallets involved | Balance effect | `toWalletId` |
|------|------------------|----------------|--------------|
| **INCOME** | one (yours) — the account that **receives** the money | `walletId` **+ amount** | `null` |
| **EXPENSE** | one (yours) — the account the money **leaves** | `walletId` **− amount** | `null` |
| **TRANSFER** | **two, both yours** — moving money between your own accounts | `walletId` **− amount**, `toWalletId` **+ amount** | the "to" account |
| **ADJUSTMENT** | one (yours) — the account being corrected | `walletId` **± signed delta** | `null` |

**The other party is never an account.** When a salary arrives or you pay a shopkeeper, the employer / shopkeeper is **not** a wallet in the system — you only record **your** side of it. You identify them with the `title` or `categoryId`, not a second wallet.

- *Income:* salary ₹50,000 → `INCOME`, `walletId` = "HDFC Savings" (it receives the money), `toWalletId` = `null`. HDFC balance goes **up** ₹50,000.
- *Expense (cash to a shopkeeper):* → `EXPENSE`, `walletId` = "Cash in hand", `toWalletId` = `null`, category "Groceries". Cash balance goes **down** ₹500. The shopkeeper is not stored anywhere.
- *Transfer (your own accounts):* withdraw ₹2,000 from the bank → `TRANSFER`, `walletId` = "HDFC Savings" (**− ₹2,000**), `toWalletId` = "Cash in hand" (**+ ₹2,000**). Both wallets are yours; both updates happen inside **one** DB transaction, so it's all-or-nothing.
- *Adjustment:* the app says a wallet holds ₹1,000 but the real balance is ₹950 → post an `ADJUSTMENT` of **−50** to line them up.

**TRANSFER-only rules** (apply *only* when `type = TRANSFER`): `walletId` and `toWalletId` must both belong to the same member and must be **different** (you can't transfer a wallet into itself). These two-wallet rules do **not** apply to INCOME or EXPENSE, which use `walletId` alone.

Relationships: **User / Wallet / Category 1─N Transaction**. Search covers `title` + `note`.

### Budget
A monthly spending limit — either overall or for one category. Fields: `userId`, `categoryId` (null = overall budget), `month` (stored as the first day of the month), `amountLimit`. Unique on `(userId, categoryId, month)`. The "spent" and "remaining" amounts are computed from that month's transactions, not stored.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| userId | uuid FK → User | owner |
| categoryId | uuid FK → Category, null | null = overall (all spending) |
| month | date | first of the month |
| amountLimit | numeric(14,2) | the limit for that month |

Relationship: **User 1─N Budget**.

### Goal
A savings target the member is working toward. `savedAmount` grows through contributions. When `savedAmount` reaches `targetAmount` the goal auto-marks `ACHIEVED` — this is the "completion logic" the rubric asks for.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| userId | uuid FK → User | owner |
| name | varchar | "Emergency fund", "New laptop" |
| targetAmount | numeric(14,2) | **> 0** |
| savedAmount | numeric(14,2) | default 0; increased by contributions |
| targetDate | date, null | optional deadline |
| status | enum `ACTIVE｜ACHIEVED｜ARCHIVED` | auto-set to `ACHIEVED` when saved ≥ target |

Relationship: **User 1─N Goal**. Example: a goal targets ₹10,000; after contributions total ₹10,000 or more, the app flips its status to `ACHIEVED` automatically.

---

## Marketplace

### AdvisorApplication  *(the approval workflow)*
A member's request to become an advisor. An admin approves or rejects it.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| userId | uuid FK → User | applicant |
| pitch | text | why they qualify |
| status | enum `PENDING｜APPROVED｜REJECTED` | |
| reviewedByAdminId | uuid FK → User, null | which admin decided |
| decidedAt | timestamp, null | |

On `APPROVED`: set `User.role = ADVISOR` and create the member's `AdvisorProfile`. A member may have only one open (`PENDING`) application at a time.

### AdvisorProfile  *(the public profile)*
Created when a member is approved as an advisor. This is what other members browse before hiring.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| userId | uuid FK → User, **unique (1:1)** | the advisor |
| headline | varchar | "Debt-free coaching for freelancers" |
| bio | text | experience / background |
| expertiseTags | text[] | e.g. {budgeting, debt, freelance} |
| isOpenForWork | boolean | advisor toggles their availability |
| ratingAvg | numeric(3,2) | average of their reviews (kept up to date) |
| ratingCount | int | how many reviews |

Relationship: **User 1─1 AdvisorProfile**; **AdvisorProfile 1─N Service**.

### Service  *(what an advisor sells)*
An offering a member can buy from an advisor.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| advisorId | uuid FK → User | owner (the advisor) |
| title | varchar | "Monthly money check-in" |
| description | text | |
| pricingType | enum `ONE_TIME｜RECURRING` | |
| amount | numeric(14,2) | |
| interval | enum `MONTHLY｜QUARTERLY`, null | set only for recurring |
| isActive | boolean | advisor can retire a service |

### Engagement  *(the paid connection — grants read access)*
The link between a member and an advisor for a chosen service. **An `ACTIVE` engagement is the *only* thing that gives an advisor read-only access to that member's finances** (see [06_rbac.md](06_rbac.md)). Read-only means the advisor can see the member's transactions, budgets, goals, and a summary — nothing more, and they cannot change anything.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| memberId | uuid FK → User | the client |
| advisorId | uuid FK → User | the advisor |
| serviceId | uuid FK → Service | what was purchased |
| status | enum `REQUESTED｜ACTIVE｜ENDED｜REJECTED` | |
| startedAt | timestamp, null | set when it becomes `ACTIVE` |
| endedAt | timestamp, null | set when it becomes `ENDED` |

Flow: the member requests (`REQUESTED`) and a simulated payment is charged → the advisor accepts (`ACTIVE`, read access turns on) or rejects (`REJECTED`) → either party ends it (`ENDED`, read access turns off). Constraint: at most one non-ended engagement per `(memberId, advisorId)`. This table is the **self-referential Member ↔ Advisor many-to-many**.

Example: while the engagement is `ACTIVE`, the advisor can open the member's transactions. The moment the engagement is `ENDED`, the very next read returns 403.

### Payment  *(SIMULATED in v1)*
A record of a **fake** payment for a service/engagement. There is no real payment gateway — every payment is clearly labelled as a simulation.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| engagementId | uuid FK → Engagement | |
| memberId | uuid FK → User | payer |
| advisorId | uuid FK → User | payee |
| amount | numeric(14,2) | |
| type | enum `ONE_TIME｜RECURRING` | |
| status | enum `SIMULATED_PAID｜SCHEDULED｜REFUNDED_SIM｜FAILED_SIM` | all clearly labelled simulated |
| nextChargeAt | date, null | recurring schedule — **v2 only**, unused in v1 |
| paidAt | timestamp, null | |

In v1, hiring records exactly **one** simulated payment per engagement: a single `SIMULATED_PAID` row created by a one-time `charge()` through the `PaymentService` stub. (`type` still records whether the service's price was `ONE_TIME` or `RECURRING`.) Automatic recurring billing — the `SCHEDULED` status and the `nextChargeAt` schedule — is **deferred to v2** (see [future/deferred-features.md](future/deferred-features.md)). A real payment gateway is also out of scope for v1.

### Recommendation  *(the coaching loop / completion logic)*
An advisor's action item for a member, tracked to completion. The member marks it done or dismissed.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| engagementId | uuid FK → Engagement | ties it to an active relationship |
| advisorId | uuid FK → User | author |
| memberId | uuid FK → User | recipient |
| title | varchar | "Cancel unused subscriptions" |
| body | text | the advice / action to take |
| topic | enum `SPENDING｜SAVING｜BUDGET｜GOAL｜DEBT｜OTHER` | |
| status | enum `OPEN｜COMPLETED｜DISMISSED` | the member updates this |

An advisor can create one only inside an `ACTIVE` engagement. The member sets the status, which is the "did they do it?" progress both sides can see. This maps to the college's **review system** and **completion logic**.

### Review  *(rating an advisor)*
A member's 1–5 rating of an advisor after working with them.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| engagementId | uuid FK → Engagement, **unique** | one review per engagement |
| memberId | uuid FK → User | author |
| advisorId | uuid FK → User | subject |
| rating | int (1–5) | |
| comment | text, null | |

Allowed once the engagement has been `ACTIVE` (or `ENDED`). Saving a review updates the advisor's `AdvisorProfile.ratingAvg` and `ratingCount`.

### Report  *(moderation)*
Any user flags another user's profile or conduct; an admin investigates and may suspend the reported user.

| Field | Type | Notes |
|-------|------|-------|
| id | uuid PK | |
| reporterId | uuid FK → User | who flagged |
| reportedUserId | uuid FK → User | who was flagged |
| reason | enum `SPAM｜ABUSE｜FRAUD｜INAPPROPRIATE｜OTHER` | |
| description | text | |
| status | enum `OPEN｜INVESTIGATING｜RESOLVED｜DISMISSED` | |
| handledByAdminId | uuid FK → User, null | |

This is the **User ↔ User self-referential** relationship. When an admin resolves a report, they may suspend the reported user.

---

## Indexes & constraints

- **Foreign keys** on every relationship, with sensible `ON DELETE` rules: deleting a `User` **cascades** their finance rows; deleting a `Wallet` is **restricted** (blocked) if it still has transactions (`onDelete RESTRICT` on Transaction → Wallet).
- **Unique:** `User.email`; `Category(userId, name, kind)`; `Budget(userId, categoryId, month)`; `AdvisorProfile.userId`; `Review.engagementId`; at most one non-ended `Engagement(memberId, advisorId)`; one open `AdvisorApplication` per user.
- **Check:** `Transaction.amount > 0` for every type **except** `ADJUSTMENT` (which carries a signed delta); `Goal.targetAmount > 0`; `Review.rating BETWEEN 1 AND 5`.
- **Indexes** (declared as `@Index` on the entities so TypeORM builds them): `Transaction(userId, occurredAt)`, `Transaction(categoryId)`, `Transaction(walletId)`; `Engagement(advisorId, status)`, `Engagement(memberId, status)`; `AdvisorProfile(isOpenForWork)`; `Report(status)`. These are the columns the two search surfaces and the queue screens filter on, so indexing them keeps those reads fast.

## Entity count check (vs college requirement)

**Domain entities:** User, Wallet, Category, Transaction, Budget, Goal, AdvisorApplication, AdvisorProfile, Service, Engagement, Payment, Recommendation, Review, Report = **14** (the requirement is ≥ 3). Every one is a meaningful concept with defined relationships. The model spans a personal-finance ledger and a two-sided advisor marketplace, and it demonstrates 1:1, 1:N, Many-to-One, and self-referential M:N — strong material for the "justify why the entities exist and how they interact" viva question.

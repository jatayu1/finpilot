# Deferred Features (planned for v2)

This file is the home for every feature we designed but left **out of FinPilot v1**. Nothing is lost — it is just parked here so v1 stays small and finishable.

**Rule for the rest of the docs:** none of the things below are part of v1. If another doc needs to mention one, it should only say "(planned for v2 — see docs/future/deferred-features.md)" and link here.

Each section explains three things:

1. **What it is** — in plain words.
2. **The entity and its fields** — the new database table(s) it would need.
3. **How it plugs back into v1** — which existing entities or endpoints it touches when we build it.

---

## 1. Portfolio: Asset, Liability, and Net Worth

**What it is.** Today a member sees their **wallets** (accounts: cash, bank, card, digital). A wallet balance is calculated from transactions. The portfolio layer adds two more things a person owns or owes:

- An **Asset** is something you own that has value but is not a spendable account — for example a house, gold, or a stock holding.
- A **Liability** is something you owe — for example a home loan or a credit-card debt.

With those, we can show one headline number, **net worth**:

> net worth = (sum of all wallet balances) + (sum of all asset values) − (sum of all liability balances)

Example: wallets total ₹80,000, a gold asset is worth ₹50,000, and a home loan liability is ₹1,00,000. Net worth = 80,000 + 50,000 − 1,00,000 = ₹30,000.

The deeper valuation math (how an asset's value is estimated and updated over time) is designed separately in **docs/future/networth-engine.md**.

**Entities and fields.**

| Entity | Fields |
| --- | --- |
| Asset | id, userId (owner), name, kind (property / vehicle / investment / other), value numeric(14,2), asOf (date the value is true for), note |
| Liability | id, userId (owner), name, kind (loan / credit-card / other), balance numeric(14,2), asOf (date), note |

Both are **owned by one user** (one-to-many: User → Asset, User → Liability), matching how Wallet works today.

**How it plugs back into v1.**

- Reuses the same **money rules** as v1: numeric(14,2), decimal math from `utils/money.ts`, never plain floats.
- Adds a portfolio/net-worth summary endpoint that reads wallets (existing) plus the new Asset and Liability tables.
- The Transaction entity stays as-is. In v1 it has **no** `assetId` or `liabilityId` column; v2 would decide separately whether a transaction can be linked to an asset or liability.
- **Advisor read-only access** would extend to include assets, liabilities, and net worth. In v1 the advisor read-only view is only transactions, budgets, goals, and a summary.

---

## 2. Recurring Rules + Auto-Posting

**What it is.** A **recurring rule** is a saved instruction that creates a transaction on a schedule by itself — for example "post ₹50,000 salary income on the 1st of every month" or "post a ₹12,000 EMI expense every month". Instead of the member typing the same transaction again and again, the rule posts it automatically.

**Entity and fields.**

| Entity | Fields |
| --- | --- |
| RecurringRule | id, userId (owner), walletId, categoryId, type (INCOME / EXPENSE / TRANSFER), amount numeric(14,2), title, note, frequency (daily / weekly / monthly), nextRunOn (date the next transaction is due), lastRunOn (date the last one was posted), isActive |

**How it plugs back into v1.**

- A background job wakes up, finds every rule whose `nextRunOn` is due, and **creates a normal Transaction** from it — so it reuses the exact v1 transaction-create logic (balance changes inside a DB transaction).
- **Idempotent catch-up.** If the job did not run for a few days (server was off), it should catch up without creating duplicates. It uses `lastRunOn` and `nextRunOn` to know exactly which dates are still owed, posts each missing one once, and moves `nextRunOn` forward. Example: a monthly rule with `lastRunOn` = 1 May and `nextRunOn` = 1 June is processed on 3 June — it posts the June transaction once, then sets `nextRunOn` = 1 July. Running the job again the same day posts nothing.
- Touches existing entities Wallet and Category, and produces normal Transaction rows.

---

## 3. In-App Messaging (Chat)

**What it is.** A simple text chat so a member and their advisor can talk **inside an active engagement**, instead of using outside email. It is not real-time in v1 terms — it is stored messages you can send and read.

**Entity and fields.**

| Entity | Fields |
| --- | --- |
| Message | id, engagementId, senderId (the user who sent it), body (text), sentAt (date-time), readAt (null until the other person reads it) |

**How it plugs back into v1.**

- Every message belongs to an **Engagement** (the paid member↔advisor connection). One-to-many: Engagement → Message.
- Sending or reading a message is only allowed when the engagement is **ACTIVE**. This reuses the same `assertActiveEngagement(advisorId, memberId)` scope check that guards advisor read-only access in v1.
- Example: an advisor tries to message a member after the member **ended** the engagement — the same check that makes a read return 403 also blocks the message.

---

## 4. Notifications

**What it is.** A small alert saved for a user, shown in a bell icon in the UI — for example "your advisor added a new recommendation" or "your budget is over its limit". In v1 there is no bell and no alerts.

**Entity and fields.**

| Entity | Fields |
| --- | --- |
| Notification | id, userId (who receives it), kind (recommendation / budget / engagement / report / …), title, body, link (where clicking it goes), isRead, createdAt |

Plus a small helper function, **`notify(userId, kind, title, body, link)`**, that other code calls to create a notification row.

**How it plugs back into v1.**

- Owned by one user (one-to-many: User → Notification).
- Many existing actions would call `notify(...)` after they succeed. Examples: creating a **Recommendation** notifies the member; approving an **AdvisorApplication** notifies the applicant; resolving a **Report** notifies the people involved; a **Budget** going over limit notifies the owner.
- It only reads and reacts to things that already exist — it does not change any v1 business rule.

---

## 5. Per-Payee / Merchant Tracking

**What it is.** In v1 a member records *who* they paid using the transaction's **title** and **category** (e.g. title "Ramesh — fruit vendor", category "Groceries"), and categories already give spending trends per category. Per-payee tracking would add a proper **Payee** (a vendor/person/business the member owns as a label) that a transaction can point to, so the member could see totals and trends **per payee** — e.g. "₹5,000 spent with Ramesh over six months" — not just per category.

**Entity and fields.**

| Entity | Fields |
| --- | --- |
| Payee | id, userId (owner), name, kind (vendor / person / business / other), note |

A transaction would gain an optional `payeeId` (FK → Payee, nullable). A payee is **a label the member owns — not a wallet**; the app never tracks the payee's balance.

**How it plugs back into v1.**

- One-to-many: User → Payee, and Payee → Transaction (many transactions can share one payee).
- The Transaction entity gains one nullable `payeeId` column; everything else stays the same. Income/expense still touch one of the member's own wallets — the payee is only extra metadata.
- Paying another app user (e.g. an advisor) is already recorded via the **Payment** entity; a Payee would cover *external* people or vendors that are not app users.
- Reuses existing search/filter: transactions could be filtered and summed by `payeeId` the same way they are by category today.

---

## Why these are deferred

FinPilot v1 is a college build with a fixed scope: a personal money-tracker plus an advisor marketplace with simulated payments. The features above are real and useful, but each adds new tables, new jobs, or new UI that are not needed to prove the graded requirements (RBAC, the core Transaction entity, data integrity, search, and the marketplace spine). Parking them here keeps v1 small enough to finish and grade, while saving the design so v2 can pick it up cleanly.

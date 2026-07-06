# 02 · Requirements (v1)

> What we are actually building for the college submission. Roles → [06_rbac.md](06_rbac.md), data → [04_data-model.md](04_data-model.md), endpoints → [05_api-spec.md](05_api-spec.md). This doc says *what must be true*, not how the code is shaped.

**Scope:** v1 is a personal **money-tracker** (wallets, transactions, budgets, goals) **plus** an advisor marketplace. A member can hire an approved advisor; that advisor then gets **read-only** access to the member's finances and gives them action items. Payments are **simulated** (clearly labelled fake). No AI. No real-time chat.

*Deferred to v2 (portfolio/net worth, recurring auto-posting, chat, notifications): see [future/deferred-features.md](future/deferred-features.md).*

---

## 1. In scope

Term reminder: a **wallet** is one account (cash/bank/card/digital). **Member/advisor/admin** are the three roles. An **engagement** is the paid connection between a member and an advisor. **Read-only** means the advisor can look but never change anything. A **simulated payment** is a fake payment — no real money moves.

| Area | v1 includes |
|------|-------------|
| Auth & roles | Register/login (JWT); Member / Advisor / Admin superset ladder ([06_rbac.md](06_rbac.md)). |
| Member ledger | Wallets (cash/bank/card/digital), transactions (income/expense/transfer/adjustment, **title + note**, **custom categories**, **receipt upload**), budgets, goals, a summary. |
| Search & filter | Search own transactions by keyword, type, category, wallet, and date range. |
| Become an advisor | Member applies → **admin approves** → role becomes Advisor and a profile is created. |
| Advisor marketplace | Advisor profile, expertise tags, an **open/closed for work** toggle, services (one-time or recurring price). |
| Discover & hire | Members browse/filter advisors, view a profile + reviews, hire via a chosen service. |
| Engagement | Hire → **simulated payment** → advisor accepts → `ACTIVE` grants the advisor **read-only** access to that member's finances; either side can end it. |
| Coaching loop | Advisor creates recommendations (action items); the member marks each completed or dismissed; both sides see progress. |
| Trust & safety | After an engagement a member reviews the advisor once; any user can report another; admins moderate. |
| Admin | Advisor-application queue, report/moderation queue, platform **aggregate** insights, user management, system categories. |

## 2. Out of scope (deferred to v2 — see [future/deferred-features.md](future/deferred-features.md))

Real payment gateway / payouts / KYC · real-time or encrypted chat · AI features · bank sync · email/SMS/push.

Also deferred to v2 (design lives in [future/deferred-features.md](future/deferred-features.md)): the **portfolio layer** (assets, liabilities, net worth), **recurring rules** that auto-post transactions on a schedule, **in-app messaging**, and **notifications**.

## 3. Functional requirements

Grouped by module; each maps to endpoints in [05_api-spec.md](05_api-spec.md).

**Ledger (a member owns their own money; advisors and admins have this for their own money too)**
- **FR-1 Auth** — Register as a Member and log in; a JWT is required on every non-auth endpoint.
- **FR-2 Profile** — View/edit own profile; change password.
- **FR-3 Wallets** — CRUD own wallets (cash/bank/card/digital). The balance is **calculated** from transactions, never typed in; a manual correction is posted as an `ADJUSTMENT` transaction.
- **FR-4 Transactions** — CRUD own income/expense/transfer/adjustment with a **title + note**. A transfer moves money between two of the member's own wallets. A receipt image is optional. (This is the core entity — see [04_data-model.md](04_data-model.md).)
- **FR-5 Categories** — Read system categories; CRUD own **custom** categories (e.g. "agricultural income", "side job").
- **FR-6 Budgets** — Monthly overall or per-category limits with calculated spent / remaining / status.
- **FR-7 Goals** — Savings goals with contributions; a goal auto-marks `ACHIEVED` when its target is reached (this is the completion logic).
- **FR-8 Search & filter** — List own transactions by any mix of keyword (title + note), type, category, wallet, and date range, sorted and paginated. (Search surface #1.)
- **FR-9 Summary** — A reports/summary view: income vs expense (net total for a date range). *(A spend-by-category breakdown is deferred to v2 — see [future/deferred-features.md](future/deferred-features.md).)*

**Marketplace**
- **FR-10 Advisor application** — A member can apply to become an advisor; an admin approves or rejects; approval sets the role to Advisor and creates the profile.
- **FR-11 Advisor profile & services** — An advisor manages a public profile, an open/closed-for-work toggle, and services with a one-time or recurring price.
- **FR-12 Discover** — Any user can browse/filter advisors (keyword, expertise, open-for-work, rating) and view a profile with services and reviews. (Search surface #2.)
- **FR-13 Hire / engagement** — A member hires an advisor for a service; a **simulated payment** is recorded; the advisor accepts or rejects; an accepted engagement is `ACTIVE`. Either side can end it.
- **FR-14 Advisor read-only access** — While an engagement is `ACTIVE`, the advisor can **read** that member's **transactions, budgets, goals, and summary** — and nothing else. No write route exists for them. Ending the engagement cuts access immediately.
  - Example: an advisor opens the engaged member's transactions and gets `200`. The member ends the engagement. The advisor's next read returns `403`.
- **FR-15 Coaching loop** — Inside an `ACTIVE` engagement the advisor creates recommendations (action items); the member marks each completed or dismissed; both sides see progress.
- **FR-16 Reviews** — After an engagement a member can rate/review the advisor once (1–5); the rating updates the advisor's average.
- **FR-17 Reporting & moderation** — Any user can report another user; admins investigate and resolve, optionally suspending the reported user.

**Admin**
- **FR-18 Admin ops** — Manage users (list / suspend / reactivate) and system categories; work the advisor-application and report queues; view platform **aggregate** insights only. Admins cannot read a member's private finances.

## 4. Business rules

- **BR-1** For income/expense/transfer, transaction `amount > 0`; the direction comes from `type`, never a negative sign. An `ADJUSTMENT` is the exception — it carries a signed delta so it can move a balance up or down.
- **BR-2** A wallet balance is system-maintained (the sum of its transactions) and read-only via the API.
- **BR-3** A transfer needs two **different** wallets, both owned by the same member. Reject a transfer to the same wallet or to someone else's wallet.
- **BR-4** A wallet that still has transactions cannot be deleted — return `409`. Delete or move those transactions first.
- **BR-5** Every wallet balance change happens **inside one DB transaction** so it is all-or-nothing. Create/edit/delete/transfer either fully succeed or leave balances unchanged. Editing = undo the old amount, then apply the new one.
- **BR-6** A member accesses only their own data. **Exception:** an advisor may *read* a member's finances **only** via an `ACTIVE` engagement — never write.
- **BR-7** Advisor powers (profile, services, serving clients) exist **only after** an approved application; `ADVISOR`/`ADMIN` are never chosen at registration.
- **BR-8** An engagement grants access only while `ACTIVE`; ending or rejecting it revokes access on the next request.
- **BR-9** Recommendations require an `ACTIVE` engagement between the two parties.
- **BR-10** At most one non-ended engagement per (member, advisor); one review per engagement.
- **BR-11** Payments are **simulated** — no real money moves; every payment row is explicitly labelled a simulation.
- **BR-12** Admins have no god-mode over private finances; their cross-user visibility is limited to aggregates and report-surfaced data.
- **BR-13** A member may report any user; a resolved report may suspend the reported account.

## 5. Validation rules

| Field | Rule |
|-------|------|
| Email | Valid, unique, lowercase. |
| Password | ≥ 8 chars, upper + lower + digit; bcrypt-hashed. |
| Amount (transaction / service / payment) | Numeric, ≤ 2 decimals; `> 0` for every type except `ADJUSTMENT` (signed). |
| `occurredAt` | Valid date, not in the future. |
| Rating | Integer 1–5. |
| Service `interval` | Required when `pricingType = RECURRING`. |
| References (wallet/category/service/engagement) | Must exist and be visible to the caller. |

Validation runs **server-side** at the API boundary; the frontend validates for UX but is never trusted.

## 6. Non-functional requirements

- **Security** — JWT; bcrypt; 3-layer role + ownership + **engagement-scope** checks ([06_rbac.md](06_rbac.md)); parameterised queries (TypeORM); server-side validation; secrets in env vars; a member's finances are never exposed outside the permitted scope.
- **Performance** — List/summary endpoints comfortably under ~300 ms on local data; hot paths indexed ([04_data-model.md](04_data-model.md#indexes--constraints)); lists paginated.
- **Reliability** — One consistent error envelope; wallet-balance and engagement/payment state changes run inside DB transactions so a failed write never corrupts state.
- **Maintainability** — TypeScript; layered modules (routes → controllers → services → repositories); ESLint + Prettier.
- **Usability** — Responsive React; each role gets its own dashboard; every data screen handles loading / empty / error states.

## 7. Mapping to the college's mandatory requirements

| College requirement | Where satisfied |
|---------------------|-----------------|
| RBAC, ≥ 3 roles, JWT, enforced at API | Member/Advisor/Admin, 3-layer guard + engagement scope — [06_rbac.md](06_rbac.md) |
| ≥ 3 core entities, well-defined relationships (1:1, 1:N, M:N) | 14 core entities incl. a self-referential M:N (member↔advisor via engagement) — [04_data-model.md](04_data-model.md) |
| Core business entity with title/date/category/media/ownership | `Transaction` — member-owned, **title + note**, custom category, `occurredAt` date, receipt upload |
| Business-logic depth (beyond CRUD) | Calculated wallet balances inside DB transactions, transfer safeguards, signed adjustments, goal auto-achievement |
| Advanced search & filtering | Transactions (FR-8) **and** advisor discovery (FR-12) |
| Role-aware UX (own dashboard per role) | 3 distinct dashboards — [06_rbac.md](06_rbac.md#dashboards-per-role) |
| Data integrity & security | §4–§6 + DB constraints |
| Review system | Reviews (FR-16) **and** the recommendation/action-item loop (FR-15) |
| Completion logic | Goal auto-achievement (FR-7) and recommendation completion (FR-15) |
| Payment gateway simulation *(optional feature)* | Simulated payments (FR-13, BR-11) |
| Mandatory stack | Justified in [03_architecture.md](03_architecture.md#8-technology-choices) |

## 8. Acceptance criteria

v1 is complete when all of these can be shown end-to-end:

- ☐ Register/login works; protected endpoints reject a missing or invalid token; a suspended user is rejected.
- ☐ A member can CRUD wallets, transactions (with receipt), budgets, and goals — only their own — and balances stay correct across edits and transfers, **including when a write fails partway** (balances unchanged).
- ☐ Transaction search returns correct combined-filter results, sorted and paginated.
- ☐ A savings goal auto-marks `ACHIEVED` when its target is reached.
- ☐ A member applies to be an advisor; an admin approves; the role upgrades and a profile appears.
- ☐ An advisor sets availability and creates services; a member discovers them by filter and views the profile.
- ☐ A member hires an advisor (simulated payment); the advisor accepts; the engagement is `ACTIVE`.
- ☐ The advisor can **read** the engaged member's transactions/budgets/goals/summary but has **no** write route (verified via `403`); ending the engagement cuts access on the next request (read `200` → end → read `403`).
- ☐ The advisor posts a recommendation; the member marks it completed; both see updated progress.
- ☐ The member reviews the advisor once; the rating updates the profile.
- ☐ A user reports another; the admin investigates and can suspend the account.
- ☐ The admin sees aggregate insights but is denied a member's raw transactions (`403`).
- ☐ Every role lands on its own dashboard.

# 06 · Roles & Access Control (RBAC)

> This is the single source of truth for who can do what. RBAC is the most heavily-weighted requirement in the project, so this doc is the spec the code must prove at viva.

FinPilot has three roles: **Member**, **Advisor**, **Admin**. The role is stored two ways: as a claim inside the JWT (the login token) and as a column on the `User` table ([04_data-model.md](04_data-model.md#user)). The database column is the source of truth (explained under "Enforcement" below).

---

## The roles are a superset ladder

"Superset ladder" means each role includes everything the role below it can do, then adds more powers on top.

```
ADMIN     = MEMBER + platform powers (approvals, moderation, insights)
ADVISOR   = MEMBER + advisor powers (public profile, services, serve clients)
MEMBER    = base: manage own money, hire advisors
```

- **Member** — the base user. Full control of their own money (wallets, transactions, budgets, goals). Can browse and hire advisors. Can apply to become an advisor.
- **Advisor** — a member whose application an admin approved. Keeps every member ability (an advisor still has their own money to manage, and can even hire another advisor), and gains a public profile, services to sell, and read-only access to clients who hire them.
- **Admin** — a member with platform authority: approve advisor applications, handle reports, view platform-wide insights, manage users and system categories. **Admins are still privacy-bound** — see the next section.

## The two privacy boundaries (examiners will probe these)

1. **An advisor can only ever *read* a member's finances, never write** — and only for members who **hired them** through an `ACTIVE` engagement (the paid connection between a member and an advisor). No active engagement means `403` (forbidden). If the engagement is ended, access is cut on the very next request.
   Example: an advisor may look at client Priya's transactions, but cannot add, edit, or delete any of them.
2. **An admin cannot freely browse a member's raw finances.** Admins see **aggregate** platform insights (totals and counts across all users, never one person's transactions), plus any data a **filed report** deliberately surfaces during an investigation. There is no "read any user's transactions" god-mode. This is a deliberate trust feature, not a missing feature.

## Permission matrix

`✔` allowed · `✕` denied · `own` = the caller's own rows only · `engaged` = only members with an `ACTIVE` engagement, read-only · `agg` = aggregates only.

| Capability | Member | Advisor | Admin |
|-----------|:------:|:-------:|:-----:|
| Register / login / manage own profile | ✔ | ✔ | ✔ |
| CRUD own wallets / transactions / budgets / goals | ✔ own | ✔ own | ✔ own |
| Run summary/reports on **own** finances | ✔ own | ✔ own | ✔ own |
| Browse advisor marketplace & profiles | ✔ | ✔ | ✔ |
| Hire an advisor (request + simulated payment) | ✔ | ✔ | ✔ |
| Apply to become an advisor | ✔ | n/a | n/a |
| **Advisor:** create/manage own profile & open-for-work toggle | ✕ | ✔ | ✕* |
| **Advisor:** create/manage services | ✕ | ✔ | ✕* |
| **Advisor:** accept/reject an engagement request | ✕ | ✔ | ✕* |
| End an engagement (either participant may end it) | ✔ own | ✔ own | n/a |
| **Advisor:** read an engaged member's transactions, budgets, goals, and summary | ✕ | ✔ engaged (read) | ✕ |
| **Advisor:** create recommendations / action items | ✕ | ✔ engaged | ✕ |
| Complete / dismiss a received recommendation | ✔ own | ✔ own | ✔ own |
| Review an advisor after an engagement | ✔ own | ✔ own | ✔ own |
| Report another user | ✔ | ✔ | ✔ |
| **Admin:** approve/reject advisor applications | ✕ | ✕ | ✔ |
| **Admin:** investigate/resolve reports (incl. suspend user) | ✕ | ✕ | ✔ |
| **Admin:** view platform insights | ✕ | ✕ | ✔ agg |
| **Admin:** manage users (list/suspend) & system categories | ✕ | ✕ | ✔ |
| Read any user's **private** raw finances | ✕ | ✔ engaged only | ✕ |

\* An admin *account* focuses on platform duties; the advisor-provider actions assume an advisor profile. In v1 we keep admin and advisor as separate accounts so the demo boundaries stay clean.

Note: the advisor read-only view covers **transactions, budgets, goals, and a summary** — nothing else. (Assets, liabilities, and net worth are planned for v2 — see [docs/future/deferred-features.md](future/deferred-features.md).)

## Enforcement — three layers, not one

The college requires authorization "at the API level, not only on the frontend." So we check permission in three layers on the server. The frontend also hides buttons a role can't use, but that is only for looks — every real decision is re-checked on the server.

```
Layer 1 · Authenticate   verify the JWT, then LOAD THE FRESH USER ROW FROM THE DB
                         (id, role, status). Reject a SUSPENDED user right here.
Layer 2 · Role guard     an allow-set check: roleGuard('ADVISOR') lists the roles
                         allowed on this route and rejects the rest → 403
Layer 3 · Ownership/scope the service checks the row belongs to req.user, OR that an
                         ACTIVE Engagement links advisor→member, OR that an admin
                         action targets a valid queue item → 404 / 403
```

- **Layer 1** verifies the token AND reloads the user from the database on every request. Two important effects:
  - A **suspended** user is blocked immediately — the moment `status = SUSPENDED`, their next request returns `401/403`, even though their old token is still technically valid.
  - A **freshly-approved advisor** gets advisor access on their next request with no "log out and log back in" step, because the reloaded row already says `role = ADVISOR`.
  (This is why the DB column, not the token's role claim, is the source of truth.)
- **Layer 2** is an **allow-set** (an explicit list of allowed roles), not a rank comparison. Why an allow-set? Because it lets us say things a ladder can't: `roleGuard('ADVISOR')` allows **ADVISOR only** — an Admin is deliberately *not* allowed on `/advisor/*` routes. `roleGuard('MEMBER')` allows MEMBER, ADVISOR, and ADMIN. `roleGuard('ADMIN')` allows ADMIN only.
- **Layer 3** answers "is this *specific* resource theirs to touch?" It stops Member A from reading Member B's wallet by guessing an id, and it scopes an advisor to only the members who actually hired them.

### Worked example of the three layers

Example: an advisor opens `GET /advisor/members/123/transactions`.
1. **Layer 1** verifies the advisor's token, reloads their user row from the DB, and confirms the row is not suspended.
2. **Layer 2** checks the reloaded role is `ADVISOR` (an Admin would be rejected here with `403`, because this is an `/advisor/*` route).
3. **Layer 3** calls the shared `assertActiveEngagement(advisorId, memberId)` and confirms an `Engagement(advisorId = req.user.id, memberId = 123, status = ACTIVE)` exists. If member 123 already ended the engagement, this returns `403`.

If all three pass, the data is served **read-only** — there is no write route for member finances under `/advisor/*`.

### The one subtle guard: engagement-scoped advisor access

`GET /advisor/members/:memberId/transactions` must:
1. confirm the reloaded `req.user.role === ADVISOR` (Layer 2), then
2. confirm an `Engagement(advisorId = req.user.id, memberId, status = ACTIVE)` exists via `assertActiveEngagement` (Layer 3), then
3. serve the data **read-only** — there is no write route for member finances under `/advisor/*`.

Ending the engagement flips its status to `ENDED`, so step 2 fails on the very next request and access is cut immediately. All advisor reads reuse the member's own query functions (transactions, budgets, goals, summary) with the member id swapped in and writes disabled.

## Becoming an advisor (state transition)

```
MEMBER submits AdvisorApplication (PENDING)
        │
   Admin reviews
    ┌───┴────┐
 APPROVED   REJECTED
    │           │
 role→ADVISOR   stays MEMBER (may re-apply)
 create AdvisorProfile (1:1 with User)
```

`role: ADMIN` and `role: ADVISOR` can never be picked at registration. Admin is seeded into the database; Advisor is earned through approval. Because Layer 1 reloads the user each request, an approved advisor gains advisor access on their next request — no re-login needed.

## Dashboards per role

Each role lands on its own screen (role-aware UX). The screens share UI components but never share data or actions across roles.

| Role | Dashboard shows |
|------|-----------------|
| **Member** | Income vs expense, budget status, goal progress, recent transactions; a **My Advisor** panel (recommendations/action items to complete, engagement status); a discover-advisors entry point. |
| **Advisor** | Everything a member sees for *their own* finances, **plus** a Provider area: profile & open-for-work toggle, services, incoming engagement requests, a **client list** with read-only summaries, a recommendation composer, and reviews received. |
| **Admin** | Own finances (as a member), **plus** platform ops: the advisor-application queue, the reports/moderation queue, platform insights (aggregate only), user management, and system categories. |

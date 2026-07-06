# Future · Household / Family Model (Phase 3)

> **Status: FUTURE — reference only. Not part of the college submission and not built in v1.**
> We write it down now so the idea and its design are not lost. When Phase 3 starts, this file becomes the working spec. Do **not** link this from the college initial report.

FinPilot v1 ships the **Advisor** model ([06_rbac.md](../06_rbac.md)). This document keeps the other option we thought about — a **shared household** where a family manages money together — as a feature for later. The two ideas fit together: one day a user could have both a personal advisor *and* belong to a household.

---

## Concept

A household (a family, a couple, or roommates) shares wallets (accounts) and budgets. One person owns and runs the household. Others join by invite and get limited powers. This grows FinPilot from purely personal finance into shared, collaborative finance.

Example: two roommates share one "Flat Expenses" wallet. Both add transactions to it, but each can edit only the ones they added.

## Roles (scoped to one household)

v1 gives each user a single global role. The household adds a **role that applies inside one household only** — a user can be the Owner of one household and (later) a Member of another. This is why v1 keeps the global `User.role` simple on purpose: adding household roles later is an addition, not a rewrite.

- **Household Owner** — creates the household; owns the shared wallets and budgets; invites and removes members; full create/read/update/delete on shared finances.
- **Household Member** — joins by invite; adds transactions to shared wallets; edits and deletes **only their own** transactions; views shared budgets and reports; cannot manage the household or other members.

## New entities (added on top of the v1 model)

| Entity | Key fields | Relationships |
|--------|-----------|---------------|
| `Household` | id, name, ownerId → User | Household 1─N Membership; 1─N shared Wallet/Budget |
| `HouseholdMembership` | id, householdId, userId, roleInHousehold `OWNER｜MEMBER`, joinedAt | links Household ↔ User, with role + state |
| *(existing)* `Wallet` / `Budget` | + nullable `householdId` | a wallet/budget is either personal (v1) or household-shared |
| *(existing)* `Transaction` | gets its `householdId` from its wallet | a shared-wallet transaction is tagged with the member who created it |

The nullable `householdId` on Wallet/Budget/Transaction is the key to a safe migration: existing personal data has `householdId = NULL` and works exactly as in v1; shared data sets a value. Nothing has to be deleted or rebuilt.

## Permission changes vs v1

Only the shared-resource rules are new. Personal finance rules stay the same.

| Capability | Owner | Member |
|-----------|:-----:|:------:|
| Create/delete the household | ✔ | ✕ |
| Invite / remove members | ✔ | ✕ |
| CRUD shared wallets & budgets | ✔ | ✕ (view only) |
| Record transaction on a shared wallet | ✔ | ✔ |
| Edit/delete a shared-wallet transaction | ✔ (any) | ✔ (own only) |
| View shared reports | ✔ | ✔ |

Enforcement uses the same 3-layer pattern as v1 ([06_rbac.md](../06_rbac.md#enforcement--three-layers-not-one)). The difference is in Layer 3: it checks the user's `HouseholdMembership` and `roleInHousehold`, instead of (or in addition to) a simple "do you own this row" check.

## API sketch (Phase 3)

```
POST   /api/households                 owner creates
POST   /api/households/:id/invites     owner invites { email }
POST   /api/households/:id/join        invitee accepts
DELETE /api/households/:id/members/:u  owner removes
GET    /api/households/:id/summary     shared dashboard (owner + members)
# shared wallets/budgets reuse the existing routes, scoped by householdId
```

## Design challenges to flag when building

1. **Shared-wallet balance integrity** — two members write to the same wallet at the same time. This needs DB transactions / row locking so the balance can't be corrupted by a race. (Good depth and interview material.)
2. **Attribution vs visibility** — everyone sees the shared ledger, but each transaction records *who* created it; a member can change only their own rows.
3. **Leaving a household** — decide what happens to a departing member's shared transactions: keep them, hand them to the owner, or make them anonymous.
4. **Personal vs shared boundary** — a member's personal wallets must never become visible to the household, and the other way round. The nullable `householdId` plus scoping checks keep the two apart.

## Why it's Phase 3, not v1

For the college's specific requirements, the Advisor model gives clearer role separation, maps directly to the "review system," and is easier to show at the viva. The household model is the stronger *long-term consumer* direction, so we defer it rather than drop it: build the accurate personal ledger first (v1), then add sharing on top.

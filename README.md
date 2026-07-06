# FinPilot — Personal Money Tracker + Advisor Marketplace

*"Not another expense tracker — a money coach in your pocket."*

FinPilot is a full-stack app with two parts:

1. **A personal money tracker** — wallets (accounts), income/expense/transfer transactions, budgets, and savings goals.
2. **A small advisor marketplace** — any member can apply to become an advisor (an admin approves them). An approved advisor publishes a public profile with services and can be hired by other members. Hiring creates a paid **engagement** that gives the advisor **read-only** access to that member's finances, so the advisor can review them and hand out action items the member completes.

Payments in this version are **simulated** (clearly labelled fake money — no real charge). There is no AI and no real-time chat.

Built for a college App Dev Lab project (Term T22026_cs4010).

> **Status:** Design complete. Implementation starting. Nothing here is final.

## Tech stack

React + TypeScript (Vite) · Express · PostgreSQL · TypeORM · JWT auth · bcrypt. Full reasoning (why each tool) is in [docs/03_architecture.md](docs/03_architecture.md#8-technology-choices).

Short "why": PostgreSQL because money data is relational and needs safe multi-step updates (DB transactions). TypeORM because it builds the tables from our entity classes, so we never write tables by hand. JWT so the server can check who you are on every request without server-side sessions.

## Roles (a superset ladder — each role includes the one below, then adds powers)

- **Member** — the base user. Manages their own money (wallets, transactions, budgets, goals). Can browse and hire advisors, and can apply to become an advisor.
- **Advisor** — a member whose application an admin approved. Keeps every member power, and also gets a public profile, services to sell, and **read-only** access to the members who hired them.
- **Admin** — a member with platform powers. Approves advisor applications, handles reports (can suspend users), sees aggregate insights, and manages users and system categories. An admin can **never** read a member's private finances (no god-mode).

Full permission matrix and how it is enforced: [docs/06_rbac.md](docs/06_rbac.md).

## What this version does (v1 scope)

- Wallets (cash/bank/card/digital) with balances **calculated from transactions** (never typed in).
- Transactions: INCOME, EXPENSE, TRANSFER, ADJUSTMENT — with title, note, category, date, and an optional receipt image.
- Budgets (monthly limits, overall or per category) and Goals (savings targets that auto-mark ACHIEVED when reached).
- Transaction search and filtering; a member dashboard (income vs expense, budget status, goal progress).
- Advisor applications and admin approval; advisor profiles, services, and advisor discovery/search.
- Hiring with a **simulated payment**, engagements (REQUESTED → ACTIVE → ENDED/REJECTED), and advisor read-only access while the engagement is ACTIVE.
- Recommendations (advisor action items), reviews (member rates advisor 1–5), and reports/moderation (admin can suspend).

**Planned for v2 (not in this build)** — see [docs/future/deferred-features.md](docs/future/deferred-features.md):

- Portfolio layer: assets, liabilities, and a net-worth number.
- Recurring auto-posting (salary/EMI/SIP posting on a schedule).
- In-app chat (messages).
- Notifications (the bell + notify).

## Documentation

Read in this order:

| Doc | What it covers |
|-----|----------------|
| [docs/01_vision.md](docs/01_vision.md) | Why this exists, who it's for, roadmap |
| [docs/02_requirements.md](docs/02_requirements.md) | v1 scope, functional requirements, business rules, NFRs |
| [docs/03_architecture.md](docs/03_architecture.md) | Layers, folder structure, request/auth flows, tech choices, reserved seams |
| [docs/04_data-model.md](docs/04_data-model.md) | The 14 entities, fields, relationships, constraints, ER diagram |
| [docs/05_api-spec.md](docs/05_api-spec.md) | REST endpoint contract |
| [docs/06_rbac.md](docs/06_rbac.md) | Roles, permission matrix, three-layer enforcement |

Supporting:

- [docs/college/initial-report.md](docs/college/initial-report.md) — the required Project Confirmation & Initial Report (**PDF, due 21 July 2026**).
- [docs/future/deferred-features.md](docs/future/deferred-features.md) — features planned for v2 (portfolio/net-worth, recurring auto-posting, chat, notifications).
- [docs/future/networth-engine.md](docs/future/networth-engine.md) — deferred net-worth math (SIP valuation, loan amortisation) — reference only.
- [docs/future/household-model.md](docs/future/household-model.md) — deferred household/family design — reference only.
- [docs/future/growth-strategy.md](docs/future/growth-strategy.md) — deferred growth plan — reference only.
- [ai_usage.md](ai_usage.md) — AI-usage declaration + quantification table (college requirement).
- [prompt-history.md](prompt-history.md) — running log of AI prompts during development (college requirement).

## Planned structure

```
finpilot/
├── client/      # React + Vite + TypeScript
├── server/      # Express + TypeORM + TypeScript
├── docs/        # design documentation (above)
├── README.md
└── ai_usage.md
```

See [docs/03_architecture.md](docs/03_architecture.md#7-folder-structure) for the full tree.

## Local development

To be filled in once `client/` and `server/` are scaffolded. Both run locally against a local PostgreSQL instance. Configuration is via environment variables (a committed `.env.example` will document them).

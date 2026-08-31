# AI Usage Declaration

> Required by the App Dev Lab **"AI Usage Quantification Guidelines."** This file covers **Section 1 (Quantification Table)** and **Section 3 (Declaration Note)**. The **Section 2 prompt-history log** lives in its own file, [prompt-history.md](prompt-history.md).
>
> ⚠️ **Threshold:** a total AI contribution above **~30%** may hurt the grade. Declare honestly — faking the number is treated as academic misconduct. Keeping the number low is easy: **write the business logic yourself**. You have to be able to explain and change that logic at the viva anyway.

## Important: planning is not code

There are two different kinds of AI help, and only one of them counts toward the percentage.

- **Code help** — AI writing or scaffolding files in `client/` or `server/`. This **is** scored in the table below.
- **Planning help** — using AI to talk through the idea, pick the three-role model, and draft the design docs in `docs/`. This is **not** a code component, so it does **not** count toward the percentage. It is disclosed at a high level in the Section 3 declaration below; the detailed [prompt-history.md](prompt-history.md) log is kept to code work only.

So your declared **code** AI% depends only on how much of the real `client/` and `server/` code AI wrote. Write the logic by hand and this number stays honestly low.

---

## Section 1 · AI Usage Quantification Table

How the math works: a component's `Declared %` is `Weight × (AI fraction)`. Example: a 15% component that is ~40% AI-assisted contributes `15 × 0.4 = 6`. The total AI% is the **sum of every component's Declared %** across all three sections. It is one project-wide number, **not** 30% per section, and it must stay under ~30%.

> This table holds **actual** usage, filled in as each scored component is built — not a plan. Every row stays `—` until that component exists. When AI writes or helps with a scored component, its row and the running total are updated to match what actually happened. If the total nears 30%, the fix is to **hand-write more — never to shrink the number on paper** (faking it is misconduct).

### Frontend (React — 40%)

| Component / Module | Weight | AI-assisted? (N / Partial / Full) | Declared % |
|--------------------|:------:|:---------------------------------:|:----------:|
| Components (`/components`) | 10 | Partial — theme (`index.css`) + `Card` + `ProtectedRoute` + `RoleGuard` AI-provided; more components hand-written later | 2.5 |
| Pages (`/pages`) | 15 | Partial — `Login` + `Register` + the 3 dashboard placeholders (Member/Advisor/Admin, trivial) AI-provided; other pages hand-written | 2.0 |
| Services (`/services/api`) | 5 | Partial — axios instance + auth interceptors (attach token; 401→login) AI-provided; feature API calls added later | 1.5 |
| Context / Hooks (`/context`, `/hooks`) | 5 | Partial — `AuthContext` (token+user state, login/register/logout/refreshMe, /me hydration) AI-provided | 2.0 |
| Main setup (`App`, `main`) | 5 | Partial — `App` router (routes + RoleHome + guards) + `main` providers (BrowserRouter/AuthProvider) AI-provided | 2.5 |

### Backend (Express + TypeORM — 50%)

| Component / Module | Weight | AI-assisted? (N / Partial / Full) | Declared % |
|--------------------|:------:|:---------------------------------:|:----------:|
| Entities (`/entities`) | 10 | Partial — `User` entity AI-provided (1 of 14 v1 entities so far); rest added as built | 1.0 |
| Controllers (`/controllers`) | 15 | Partial — `auth.controller` (register/login/logout/me thin handlers) AI-provided; other controllers to come | 1.0 |
| Services (`/services`) | 10 | Partial — `auth.service` complete (register + login + logout + me + `signToken`/`toPublicUser` helpers) AI-provided; other feature services to come | 0.9 |
| Routes (`/routes`) | 5 | Partial — routing infrastructure (health + aggregator) + `auth.routes` (register) AI-provided; more feature routes to come | 1.5 |
| Middlewares (`/middlewares`) | 5 | Partial — `validate` + `authenticate` (rule #6) + `roleGuard` (rule #1) AI-provided | 3.0 |
| Utils (`/utils`) | 5 | Partial — `seed` (admin seeder) AI-provided; `money.ts` etc. hand-written | 1.0 |

### Infrastructure / Optional (10%)

| Component / Module | Weight | AI-assisted? (N / Partial / Full) | Declared % |
|--------------------|:------:|:---------------------------------:|:----------:|
| Database Config (`data-source`) | 6 | Full — AI-provided config, typed & understood by me (college allows config help) | 6.0 |
| Redis Config *(if used)* | 4 | — | — |
| App & Server Setup (`app`, `server`) | 4 | Full — AI-provided app/server bootstrap, typed & understood by me (config help) | 4.0 |

> **Note on the source table:** the guidelines label Infrastructure "10%", but its rows add up to 14% (6+4+4), so the three sections total 104%, not 100%. This is an arithmetic slip in the guidelines. I reproduced the weights exactly as given — confirm the intended numbers with the instructor.

### Total

**Actual code AI usage so far = 28.9%** — Database Config (6.0) + App & Server Setup (4.0) + Routes (health + aggregator + auth, 1.5) + Frontend Services (axios + interceptors, 1.5) + Main setup (App router + main providers, 2.5) + Components (theme + Card + ProtectedRoute + RoleGuard, 2.5) + Context/Hooks (AuthContext, 2.0) + Pages (Login + Register, 2.0) + Entities (`User`, 1.0) + Middlewares (`validate` + `authenticate` + `roleGuard`, 3.0) + Services (auth.service complete — register/login/logout/me + helpers, 0.9) + Controllers (auth, 1.0) + Utils (seed, 1.0). Recomputed as each component is built; must stay under ~30%.

**Guiding principle:** I hand-write the business logic and security myself — backend Services, the `authenticate` + allow-set `roleGuard` middlewares, `utils/money.ts`, and the frontend auth logic. AI help is honest and safe for boilerplate: repetitive UI markup, axios calls, route wiring, and TypeORM/DB config (the college allows official docs for config).

---

## Section 3 · Declaration Note

*(Short statement to also paste into the final project report. Fill the placeholders before submitting.)*

> **AI Usage Declaration.** During this project, AI assistance (tool/model: «e.g. Claude, ChatGPT, GitHub Copilot») was used as follows:
> - **Planning & documentation** (not a scored code component): structuring the design documents and comparing role-model options. All design decisions — domain, scope, the advisor role model, deferring some features to v2 — were made and reviewed by me.
> - **Code components AI-assisted:** «list any, e.g. "TypeORM data-source config (partial)"; write 'none' if you wrote all code yourself».
> - **Approximate AI contribution to code:** «X»% (see the table above).
> - I confirm I understand every part of the submitted code and can explain and modify it during the viva. A chronological prompt history is provided in `prompt-history.md`.
>
> **Name:** Akash Das  **Student ID:** «your student ID»  **Date:** «date»

---

### How to keep this accurate

1. Each time a scored code component is built with AI help, set its row (N → Partial/Full) and recompute its Declared %.
2. Log the matching prompt(s) in [prompt-history.md](prompt-history.md) at the same time.
3. Re-total before submission and check the sum against the 30% threshold.

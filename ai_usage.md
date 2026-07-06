# AI Usage Declaration

> Required by the App Dev Lab **"AI Usage Quantification Guidelines."** This file covers **Section 1 (Quantification Table)** and **Section 3 (Declaration Note)**. The **Section 2 prompt-history log** lives in its own file, [prompt-history.md](prompt-history.md).
>
> ⚠️ **Threshold:** a total AI contribution above **~30%** may hurt the grade. Declare honestly — faking the number is treated as academic misconduct. Keeping the number low is easy: **write the business logic yourself**. You have to be able to explain and change that logic at the viva anyway.

## Important: planning is not code

There are two different kinds of AI help, and only one of them counts toward the percentage.

- **Code help** — AI writing or scaffolding files in `client/` or `server/`. This **is** scored in the table below.
- **Planning help** — using AI to talk through the idea, pick the three-role model, and draft the design docs in `docs/`. This is **not** a code component, so it does **not** count toward the percentage. I still declare it here and log it in [prompt-history.md](prompt-history.md) so everything is transparent.

So your declared **code** AI% depends only on how much of the real `client/` and `server/` code AI wrote. Write the logic by hand and this number stays honestly low.

---

## Section 1 · AI Usage Quantification Table

How the math works: a component's `Declared %` is `Weight × (AI fraction)`. Example: a 15% component that is ~40% AI-assisted contributes `15 × 0.4 = 6`. The total AI% is the **sum of every component's Declared %** across all three sections. It is one project-wide number, **not** 30% per section.

> ⚠️ **The numbers below are a PLANNED BUDGET, not the final declaration.** They show how much of each component I *intend* to hand-write vs. AI-assist, so the honest total stays under 30%. **As I build, I replace each target with what actually happened.** If I hand-write more than planned, the number drops (good). If I lean on AI more, I raise the number. And if it climbs toward 30%, the fix is to **write more by hand — never to shrink the number on paper.** Faking it is misconduct, and the viva would expose it.

### Frontend (React — 40%)

| Component / Module | Weight | Plan (N / Partial / Full) | Target % |
|--------------------|:------:|:--------------------------|:--------:|
| Components (`/components`) | 10 | Partial — ~30% AI (repetitive form/table markup) | 3.0 |
| Pages (`/pages`) | 15 | Partial — ~30% AI (AI scaffolds layout; I write data-wiring, state, role gating) | 4.5 |
| Services (`/services/api`) | 5 | Partial — ~50% AI (axios call boilerplate) | 2.5 |
| Context / Hooks (`/context`, `/hooks`) | 5 | Partial — ~20% AI (**auth logic is hand-written**) | 1.0 |
| Main setup (`App`, `main`) | 5 | Partial — ~40% AI (routing/bootstrap boilerplate) | 2.0 |
| **Frontend subtotal** | **40** | | **13.0** |

### Backend (Express + TypeORM — 50%)

| Component / Module | Weight | Plan (N / Partial / Full) | Target % |
|--------------------|:------:|:--------------------------|:--------:|
| Entities (`/entities`) | 10 | Partial — ~30% AI (I define every field & relationship; AI helps decorator syntax) | 3.0 |
| Controllers (`/controllers`) | 15 | Partial — ~10% AI (thin; I write the request→service→response flow) | 1.5 |
| Services (`/services`) | 10 | **None — hand-written (all business logic)** | 0 |
| Routes (`/routes`) | 5 | Partial — ~40% AI (path → middleware → controller boilerplate) | 2.0 |
| Middlewares (`/middlewares`) | 5 | **None — hand-written (`authenticate`, allow-set `roleGuard`, validation)** | 0 |
| Utils (`/utils`) | 5 | Partial — ~10% AI (**`money.ts` hand-written**; AI may help a date helper) | 0.5 |
| **Backend subtotal** | **50** | | **7.0** |

### Infrastructure / Optional (10%)

| Component / Module | Weight | Plan (N / Partial / Full) | Target % |
|--------------------|:------:|:--------------------------|:--------:|
| Database Config (`data-source`) | 6 | Partial — ~50% AI (connection/config; official docs permit config help) | 3.0 |
| Redis Config *(if used)* | 4 | N/A — not built in v1 (deferred to v2) | 0 |
| App & Server Setup (`app`, `server`) | 4 | Partial — ~40% AI (Express wiring/bootstrap) | 1.6 |
| **Infra subtotal** | **14** | | **4.6** |

> **Note on the source table:** the guidelines label Infrastructure "10%", but its rows add up to 14% (6+4+4), so the three sections total 104%, not 100%. This is an arithmetic slip in the guidelines. I reproduced the weights exactly as given — confirm the intended numbers with the instructor.

### Total

**Planned code AI usage = 13.0 + 7.0 + 4.6 = 24.6% ≈ ~25%** — under the ~30% threshold, with a ~5-point buffer.

**Hand-written, 0% AI (my business logic & security — I must explain AND modify these at viva):**
- **Backend Services** — every business rule: wallet-balance math, transfers, and `assertActiveEngagement` (the check that an ACTIVE engagement links an advisor to a member).
- **Middlewares** — `authenticate`, the allow-set `roleGuard` (Admin is excluded from `/advisor/*`), and request validation.
- **`utils/money.ts`** — decimal money arithmetic.
- **Auth logic in Context/Hooks** — token storage, login/logout, and the 401 interceptor.

**Where AI help is honest & safe:** repetitive UI markup, axios boilerplate, route wiring, app/server bootstrap, and TypeORM/DB **config** (the college explicitly allows official docs for configuration).

**Not counted at all:** Redis (planned for v2 — see docs/future/deferred-features.md) and all planning/design docs (`docs/`).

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

1. Each time you build or change a code component with AI help, update its row (N → Partial/Full) and the Declared %.
2. Log the actual prompt(s) in [prompt-history.md](prompt-history.md) at the same time.
3. Re-total before submission and check the sum against the 30% threshold.

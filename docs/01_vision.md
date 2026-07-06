# 01 · Vision & Roadmap

> One page on *why this exists* and *where it's going*. Everything aspirational lives **here** so the build docs stay concrete. For what we are actually building now, see [02_requirements.md](02_requirements.md).

**Project:** FinPilot (working title) · **Author:** Akash Das · **Status:** Planning

---

## The problem

People spend money in many ways — UPI, cards, cash, subscriptions — and it is hard to see it all in one place. Most expense trackers only *record transactions* and draw charts. They stop there. Recording your spending is useful, but it does not, on its own, get you to a better financial place.

Two things are usually missing:

1. **One clear place to track your money.** Your accounts (an account is called a "wallet" here — cash, bank, card, or digital), your transactions, your monthly budgets, and your savings goals — all in one honest ledger you actually keep up to date.
2. **A human to help.** Many people would happily pay a money coach for advice and accountability, but today that means trading screenshots over WhatsApp. There is no trusted place to *find* an advisor, *hire* them, and *work together on the real numbers.*

## The idea, in one line

**Not just an expense tracker — a money tracker plus a way to hire a real human advisor who helps you improve.** Track your accounts, spending, budgets, and goals, then hire a vetted advisor who can see those numbers (read-only) and give you concrete action items.

FinPilot is two things stacked together:

1. A **personal money tracker** — wallets (accounts), transactions, budgets, and savings goals. This is the hook, and it is the data the advice is based on.
2. A **small advisor marketplace** — members can browse advisors, hire one with a **simulated payment** (fake, clearly labelled), and get coached. The value is the coaching relationship on top of real numbers, not the charts.

Example: a member records their salary and expenses for a month, sets a "spend under ₹15,000 on food" budget, then hires an advisor who reads that data and tells them exactly where to cut.

## Who it's for

The app has **three roles**. Each role includes the powers of the one below it, then adds more (a "superset ladder").

- **Member (base user, the primary user)** — students, working professionals, and freelancers. A member manages their *own* money: wallets, transactions, budgets, goals. A member can also browse and hire advisors, and can apply to become an advisor.
- **Advisor** — a member whose application an admin approved. An advisor keeps every member power, and gains a public profile, services they sell, and **read-only** access to the finances of clients who hired them.
- **Admin** — a member with platform powers. An admin approves advisor applications, handles reports (and can suspend users), sees aggregate insights, and manages users and system-wide categories. Admins **cannot** read a member's private finances — there is no god-mode.

## Positioning

Sell the **outcome and accountability**, not the dashboard. The tracker is the baseline everyone expects. The thing that makes FinPilot different is the **coaching loop**: an advisor who sees your real numbers, assigns concrete action items, and can see whether you completed them. A plain tracker with no advisor on the other side cannot copy that.

## Product principles

1. **Accuracy before intelligence.** No advice matters if the ledger is wrong. Get the numbers right first. (A wallet's balance is always *calculated* from its transactions, never typed in by hand — so it cannot drift out of sync.)
2. **The member owns their data.** Advisors get **read-only** access, only to members who hired them, and only while the engagement (the paid advisor–member connection) is active. Even admins cannot freely browse a member's raw finances.
3. **Trust is the product.** In a marketplace for money advice, reviews, approval of advisors, and moderation are not extras — they are the reason anyone shows up.
4. **Explainable guidance.** Every recommendation says *why*. That holds for a human advisor today, and for any AI added later.

## Honest challenges (know these going in)

- **Two-sided cold-start.** No advisors → no members → no advisors. Early on we would seed the advisor side ourselves and pick a narrow niche before it can sustain itself.
- **Regulation.** In India, charging for *investment* advice generally needs SEBI RIA registration; *budgeting, debt, and financial-wellness coaching* largely does not. We position FinPilot as **coaching, not investment advice** — and would verify advisors before any real money changes hands. *(This is not legal advice.)*
- **Monetisation.** Tracking alone will not pay the bills (see: Mint). The plan is a **take-rate on advisor fees** plus a premium tracker tier.

## Roadmap

The roadmap is phased. **Only Phase 1 is the college submission.** Everything after it is direction, not a commitment. Deferred items are deliberate "build later" decisions, not gaps.

| Phase | Theme | Highlights |
|-------|-------|-----------|
| **1 — Money tracker + advisor marketplace (now)** | A solid personal money tracker plus a minimal advisor marketplace with the coaching loop | 3 roles + advisor application/approval; member ledger (wallets/accounts, transactions, budgets, goals); advisor profiles & services; browse and hire; **simulated** payments; engagement-scoped read-only access; recommendations the member marks completed/dismissed; reviews; reports + admin moderation & aggregate insights. |
| **2 — Intelligence + portfolio / net worth** | Turn on the AI seam; add the wealth layer | LLM spending insights, natural-language entry, receipt OCR (behind the `AIService` seam); the **portfolio layer** — assets, liabilities, and a net-worth number (accounts + assets − liabilities), including SIP unit valuation and loan amortisation. Full design in [future/networth-engine.md](future/networth-engine.md) and [future/deferred-features.md](future/deferred-features.md). |
| **3 — Shared finance** | Household / family model | Shared accounts and budgets; full design in [future/household-model.md](future/household-model.md). |
| **4 — Real money & scale** | Make the marketplace production-ready | Real payment gateway + payouts/KYC/GST; real-time and encrypted chat; advisor identity verification; regulatory compliance; bank/broker sync + live price feeds (auto-valuing the portfolio from Phase 2). |

### Explicitly deferred (not in Phase 1)

Recorded so nothing is "forgotten" — these are **future work**, not missing pieces. Full detail lives in [future/deferred-features.md](future/deferred-features.md).

- **Portfolio layer** — assets, liabilities, and the net-worth number → Phase 2. Phase 1 tracks cash-flow (income, expenses, transfers) only. Design: [future/networth-engine.md](future/networth-engine.md).
- **Recurring auto-posting** — salary/EMI/SIP transactions posting themselves on a schedule → Phase 2. In Phase 1 the member enters transactions manually.
- **AI features** → Phase 2, behind a seam.
- **Real payments** (gateway, payouts, KYC, GST) → Phase 4. Phase 1 uses a clearly-labelled **payment simulation** (which the college lists as an acceptable optional feature).
- **In-app chat / messaging** → a later version. Phase 1 has no chat; the advisor communicates through recommendations (action items) instead. *(A real-time / encrypted chat is a further Phase-4 hardening — see the roadmap table above.)*
- **Notifications** (a notifications bell and alerts) → a later version.
- **Advisor identity/regulatory verification** beyond an admin-approved badge → Phase 4.
- **Household / family model** → Phase 3.

**Growth direction** (how we acquire users and supply advisors — free tools, education/certification, and the legal coach-vs-adviser tiering) is captured separately in [future/growth-strategy.md](future/growth-strategy.md).

## What "done" looks like for Phase 1

A member can:

- track their money accurately — wallets, transactions, budgets, and goals, with balances calculated from transactions;
- browse advisor profiles and hire one via a **simulated** payment;
- work with that advisor, who can **read (never edit)** their transactions, budgets, goals, and a summary — only while the engagement is active;
- receive action items (recommendations) and mark them completed or dismissed;

and reviews, reporting, and admin moderation close the trust loop. Every permission boundary is enforced at the API, not just hidden in the UI.

Example: an advisor opens a client's transactions while the engagement is ACTIVE and sees them; the member then ends the engagement; the advisor's next request for that data returns 403.

Full checklist in [02_requirements.md](02_requirements.md#8-acceptance-criteria).

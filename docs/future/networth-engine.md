# Future · Net-Worth Engine (v2+)

> **Deferred to v2 — reference only.** This file holds the advanced portfolio math that is out of scope for FinPilot v1. It is referenced by [deferred-features.md](./deferred-features.md). Do not link it from the v1 report.

The v2 portfolio layer starts **simple**: `Asset.currentValue` and `Liability.outstanding` are numbers the user types in. A linked expense just moves `investedAmount` up or `outstanding` down by its amount. That is honest and easy to reason about. This document plans how to make those numbers **smart** later. All of it lives behind a `ValuationService` seam, so code above the seam never has to change.

---

## 1. SIP / asset-linked contributions — the valuation problem

A contribution ties three numbers together: `units = amount ÷ unitPrice`. You usually know only **two of the three**, so each contribution has a **mode**:

- **FIXED_AMOUNT** (e.g. ₹1000 of gold each month): the amount is known, and the **units depend on the price**.
- **FIXED_UNITS** (e.g. 1 g of gold each month): the units are known, and the **amount depends on the price**.

The missing number is filled in from a **unit price**. There are three tiers, from least to most effort:

| Tier | How | Trade-off |
|------|-----|-----------|
| **1 — invested only** | Track `investedAmount` (what you paid) from cash flows; set `currentValue` by hand. No units, no price. | No ambiguity; works for every SIP type; least accurate on live value. |
| **2 — units + manual price** | Store `units` and a per-asset `currentUnitPrice` that the user updates. FIXED_AMOUNT → units = amount ÷ price; FIXED_UNITS → amount = units × price. | Accurate while the user keeps the price current; needs a status per cycle. |
| **3 — live price feeds** | A market-data provider values `units × livePrice` automatically. | Most accurate; adds an outside dependency and cost. |

**Per-contribution status (Tier 2+):** each generated contribution is `CONFIRMED` (user entered the real units/amount), `ESTIMATED` (worked out from the stored price), or `PENDING_UNITS` (the cash side is recorded, units still to be entered — shown with a "needs update" nudge). Accuracy is opt-in and never blocks the user.

**Worked example — gold:**
- *Fixed-money gold SIP* → record the ₹1000 spent; do **not** auto-add grams. The user either sets gold's current value by hand (Tier 1) or enters grams and keeps a ₹/g price (Tier 2).
- *Fixed-grams gold SIP* → the grams are certain; ask for or estimate the ₹ paid each cycle.

**Model additions (Tier 2):** `AssetContribution { assetId, date, amountInvested, unitsAdded?, unitPriceAtTime?, source: SIP|MANUAL, status }`. Then:
- `asset.totalInvested = Σ amountInvested` (always accurate),
- `asset.totalUnits = Σ unitsAdded`,
- `asset.currentValue = manual OR totalUnits × currentUnitPrice`.

---

## 2. Loan amortisation + rate / prepayment changes

The simple version just lowers `outstanding` by each payment amount. The full engine splits every payment into interest and principal, and reacts to changes:

- **Amortisation:** for each EMI, `interest = outstanding × monthlyRate`, `principal = EMI − interest`, then `outstanding -= principal`. Store or generate a full **schedule**.
- **Rate change** — the user chooses what stays fixed, just like a bank restructuring:
  - **Keep EMI → tenure recomputes** (same payment, loan ends sooner or later), or
  - **Keep tenure → EMI recomputes** (loan ends on time, you pay more or less each month).
- **Prepayment** — a lump sum lowers `outstanding`; regenerate the remaining schedule (again, keep-EMI or keep-tenure).
- **Model:** `LiabilityAdjustment { liabilityId, date, type: RATE_CHANGE|PREPAYMENT, newRate?, amount?, keepConstant: EMI|TENURE }`; rebuild the schedule from the *current* outstanding.

Standard EMI formula: `EMI = P·r·(1+r)^n / ((1+r)^n − 1)`, where `r` = monthly rate and `n` = number of months. This is solid business logic and worth building once, but it is real work.

---

## 3. Insurance module

In the simple version a premium is just a recurring expense (a recurring rule with an "Insurance" category). The full module adds:

- **`InsurancePolicy`** — `type (TERM|HEALTH|VEHICLE|ULIP|ENDOWMENT|OTHER)`, insurer, `sumAssured`, premium (a linked recurring rule), `frequency`, `startDate`, `renewalDate`, conditions/notes.
- **Coverage analysis** — an "are you under-insured?" view that compares sum assured to income, dependents, and liabilities. This is informational and does **not** feed net worth.
- **Investment-linked policies** (ULIP/endowment) have a **surrender / current value** → treat that value like an `Asset` so it *does* count toward net worth.
- **Renewal reminders** through the notification system.

---

## 4. Automation & analytics

- **Live price feeds** value assets automatically (Tier 3) and refresh net worth.
- **Bank / broker sync** imports transactions and holdings, cutting manual entry (the main drop-off risk for a manual-first tool).
- **Net-worth trend analytics** — history over time, asset-allocation breakdown, liability-to-asset ratios, and projections.
- **Advisor value:** each item here makes the advisor's read-only picture richer and the advice more useful, which reinforces the marketplace idea.

---

## Why deferred

Each of these — unit valuation, amortisation, insurance analysis, price feeds — is its own sub-system with its own edge cases. They add scope without adding a new mandatory requirement, so they wait for v2. Build the accurate simple version first; make it smart here.

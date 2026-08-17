/**
 * AIService — reserved seam (INTERFACE ONLY; NOT implemented anywhere in v1).
 *
 * A later version plugs an LLM in behind this interface (auto-categorise spending,
 * summarise a member's finances, answer free-text money questions). Nothing in v1
 * depends on it — it exists so adding AI later is additive, not a rewrite.
 *
 * This file has no implementation yet — it just defines the contract (the "empty socket").
 */

export interface AIService {
  /** Suggest a category name for a transaction from its title/note. */
  categorize(text: string): Promise<string>;
  /** Summarise a member's spending over a date range (owner-scoped). */
  summarizeSpending(ownerId: string, from: string, to: string): Promise<string>;
  /** Answer a free-text money question about the member's OWN data. */
  answer(ownerId: string, question: string): Promise<string>;
}

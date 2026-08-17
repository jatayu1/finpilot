/**
 * PaymentService — reserved seam (INTERFACE ONLY in v1).
 *
 * v1 (built in M7): a SIMULATED implementation of this interface writes exactly one
 * `SIMULATED_PAID` Payment row — no real money moves, clearly labelled fake.
 * Later: a real gateway (Razorpay/Stripe) implements the SAME interface, so the
 * hire/engagement code that calls it never changes.
 *
 * This file has no implementation yet — it just defines the contract (the "empty socket").
 */

export interface ChargeInput {
  memberId: string;
  advisorId: string;
  engagementId: string;
  amount: string; // numeric(14,2) as a decimal string — never a JS float
  type: 'ONE_TIME' | 'RECURRING';
}

export interface PaymentService {
  /** Record a (simulated in v1) payment for an engagement. */
  charge(input: ChargeInput): Promise<{ paymentId: string; status: string }>;
  /** Mark a payment refunded — used when an advisor rejects a request. */
  refund(paymentId: string): Promise<void>;
}

import type { Liability } from '../types';

export function toMinorUnits(value: string): bigint | null {
  const match = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const units = BigInt(match[2]) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return match[1] === '-' ? -units : units;
}

export function fromMinorUnits(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / 100n;
  const fraction = String(absolute % 100n).padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/** Mirrors the server's exact current-month target for display; the server remains authoritative. */
export function remainingMonthlyPayment(liability: Liability): string | null {
  if (!liability.monthlyPayment) return null;
  const monthly = toMinorUnits(liability.monthlyPayment);
  const balance = toMinorUnits(liability.balance);
  const paid = toMinorUnits(liability.paidThisMonthAmount);
  if (monthly === null || balance === null || paid === null) return null;

  const openingOutstanding = balance + paid;
  const target = monthly < openingOutstanding ? monthly : openingOutstanding;
  return fromMinorUnits(target > paid ? target - paid : 0n);
}

export type LiabilityPayoffEstimate = {
  installmentsLeft: bigint;
  completionMonth: string | null;
};

/**
 * Estimates the remaining principal-only monthly payments from the current snapshot.
 * A partly completed current-month target counts as one remaining installment. When the current
 * target is already satisfied, the next installment starts in the following calendar month.
 */
export function estimateLiabilityPayoff(
  liability: Liability,
  currentDate: string,
): LiabilityPayoffEstimate | null {
  if (!liability.monthlyPayment) return null;

  const balance = toMinorUnits(liability.balance);
  const monthly = toMinorUnits(liability.monthlyPayment);
  const paidThisMonthAmount = toMinorUnits(liability.paidThisMonthAmount);
  const remainingThisMonthValue = remainingMonthlyPayment(liability);
  const remainingThisMonth = remainingThisMonthValue ? toMinorUnits(remainingThisMonthValue) : null;
  const monthMatch = /^(\d{4})-(\d{2})-\d{2}$/.exec(currentDate);
  if (
    balance === null ||
    monthly === null ||
    paidThisMonthAmount === null ||
    remainingThisMonth === null ||
    balance < 0n ||
    monthly <= 0n ||
    paidThisMonthAmount < 0n ||
    remainingThisMonth < 0n ||
    remainingThisMonth > balance ||
    !monthMatch
  ) {
    return null;
  }

  const currentYear = BigInt(monthMatch[1]);
  const currentMonth = BigInt(monthMatch[2]);
  if (currentMonth < 1n || currentMonth > 12n) return null;
  if (balance === 0n) return { installmentsLeft: 0n, completionMonth: null };
  if (liability.paidThisMonth !== (remainingThisMonth === 0n)) return null;

  const hasCurrentInstallment = remainingThisMonth > 0n;
  const balanceAfterCurrent = hasCurrentInstallment
    ? balance > remainingThisMonth
      ? balance - remainingThisMonth
      : 0n
    : balance;
  const laterInstallments =
    balanceAfterCurrent === 0n ? 0n : (balanceAfterCurrent + monthly - 1n) / monthly;
  const installmentsLeft = laterInstallments + (hasCurrentInstallment ? 1n : 0n);

  const completionOffset = laterInstallments;
  const absoluteMonth = currentYear * 12n + (currentMonth - 1n) + completionOffset;
  const completionYear = absoluteMonth / 12n;
  const completionMonthNumber = (absoluteMonth % 12n) + 1n;
  const completionMonth =
    completionYear <= 9999n
      ? `${String(completionMonthNumber).padStart(2, '0')}/${String(completionYear % 100n).padStart(2, '0')}`
      : null;

  return { installmentsLeft, completionMonth };
}

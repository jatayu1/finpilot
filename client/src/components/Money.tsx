import type { HTMLAttributes } from 'react';
import type { MoneyAmount } from '../types';

export interface MoneyProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  amount: MoneyAmount | number | null | undefined;
  currency?: string;
  locale?: string;
  fallback?: string;
}

/**
 * Display-only money formatter. Business arithmetic must stay on the server and this component
 * must never be used to derive balances, totals, or progress.
 */
export function Money({
  amount,
  currency = 'INR',
  locale = 'en-IN',
  fallback = '—',
  ...spanProps
}: MoneyProps) {
  if (amount === null || amount === undefined || amount === '') {
    return <span {...spanProps}>{fallback}</span>;
  }

  const displayValue = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(displayValue)) {
    return <span {...spanProps}>{fallback}</span>;
  }

  const formatted = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(displayValue);

  return (
    <span {...spanProps} data-money-value={String(amount)}>
      {formatted}
    </span>
  );
}

export default Money;

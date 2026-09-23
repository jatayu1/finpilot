import type { HTMLAttributes } from 'react';
import type { MoneyAmount } from '../types';
import { usePreferences } from '../context/PreferencesContext';
import { formatMoneyAmount } from '../utils/formatMoney';
import { localeForNumberGrouping } from '../utils/numberGrouping';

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
  locale,
  fallback = '—',
  ...spanProps
}: MoneyProps) {
  const { numberGrouping } = usePreferences();

  if (amount === null || amount === undefined || amount === '') {
    return <span {...spanProps}>{fallback}</span>;
  }

  const formatted = formatMoneyAmount(
    amount,
    currency,
    locale ?? localeForNumberGrouping(numberGrouping),
  );
  if (formatted === null) return <span {...spanProps}>{fallback}</span>;

  return (
    <span {...spanProps} data-money-value={String(amount)}>
      {formatted}
    </span>
  );
}

export default Money;

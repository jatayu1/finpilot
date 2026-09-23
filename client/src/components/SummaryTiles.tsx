import type { ReactNode } from 'react';
import { ArrowDownLeft, ArrowUpRight, CalendarDays } from 'lucide-react';
import type { FinanceSummary } from '../types';
import { AsyncBoundary } from './AsyncBoundary';
import { Money } from './Money';
import { StatCard } from './StatCard';

export interface SummaryTilesProps {
  data: FinanceSummary | null;
  currency: string;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  dateFrom: string;
  dateTo: string;
  scopeLabel?: string;
  includeNet?: boolean;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyAction?: ReactNode;
  emptyMedia?: ReactNode | false;
}

/** Server-produced income, expense and net values; this component only formats them. */
export function SummaryTiles({
  data,
  currency,
  loading,
  error,
  onRetry,
  dateFrom,
  dateTo,
  scopeLabel = 'in range',
  includeNet = true,
  isEmpty = !data,
  emptyTitle = 'No summary available',
  emptyMessage = 'There is no transaction activity for this period yet.',
  emptyAction,
  emptyMedia,
}: SummaryTilesProps) {
  return (
    <AsyncBoundary
      loading={loading}
      error={error}
      onRetry={onRetry}
      isEmpty={isEmpty}
      emptyTitle={emptyTitle}
      emptyMessage={emptyMessage}
      emptyAction={emptyAction}
      emptyMedia={emptyMedia}
      minHeight={130}
    >
      <div className={`grid ${includeNet ? 'grid-3' : 'grid-2'}`}>
        <StatCard
          label={`Income ${scopeLabel}`}
          value={<Money amount={data?.income} currency={currency} />}
          icon={<ArrowDownLeft size={20} />}
          tone="positive"
          supportingText={`${dateFrom} to ${dateTo}`}
        />
        <StatCard
          label={`Expenses ${scopeLabel}`}
          value={<Money amount={data?.expense} currency={currency} />}
          icon={<ArrowUpRight size={20} />}
          tone="negative"
          supportingText="Transfers and adjustments excluded"
        />
        {includeNet && (
          <StatCard
            label={`Net ${scopeLabel}`}
            value={<Money amount={data?.net} currency={currency} />}
            icon={<CalendarDays size={20} />}
            tone="brand"
          />
        )}
      </div>
    </AsyncBoundary>
  );
}

export default SummaryTiles;

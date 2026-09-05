import { useEffect, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Search } from 'lucide-react';
import type {
  Category,
  TransactionQuery,
  TransactionSort,
  TransactionType,
  Wallet,
} from '../types';
import { AsyncBoundary } from './AsyncBoundary';
import { Pagination } from './Pagination';

const filterTransactionTypes: TransactionType[] = ['INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT'];

export interface TransactionFilterValues {
  q: string;
  type: '' | TransactionType;
  categoryId: string;
  walletId: string;
  dateFrom: string;
  dateTo: string;
  sort: TransactionSort;
}

export interface FilterBarProps {
  query: TransactionQuery;
  categories: Category[];
  wallets: Wallet[];
  optionsLoading?: boolean;
  loading: boolean;
  error: unknown;
  isEmpty: boolean;
  page: number;
  pageSize: number;
  total: number;
  onApply: (values: TransactionFilterValues) => void;
  onClear: () => void;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  emptyAction?: ReactNode;
  children: ReactNode;
}

function defaultsFromQuery(query: TransactionQuery): TransactionFilterValues {
  return {
    q: query.q ?? '',
    type: query.type ?? '',
    categoryId: query.categoryId ?? '',
    walletId: query.walletId ?? '',
    dateFrom: query.dateFrom ?? '',
    dateTo: query.dateTo ?? '',
    sort: query.sort ?? 'occurredAt:desc',
  };
}

function hasCombinedFilters(query: TransactionQuery): boolean {
  return Boolean(
    query.q || query.type || query.categoryId || query.walletId || query.dateFrom || query.dateTo,
  );
}

/**
 * Transaction search controls and result state live together so URL-backed combined filters,
 * retries, empty results and pagination cannot drift apart on the ledger page.
 */
export function FilterBar({
  query,
  categories,
  wallets,
  optionsLoading = false,
  loading,
  error,
  isEmpty,
  page,
  pageSize,
  total,
  onApply,
  onClear,
  onRetry,
  onPageChange,
  emptyAction,
  children,
}: FilterBarProps) {
  const form = useForm<TransactionFilterValues>({ defaultValues: defaultsFromQuery(query) });
  const { reset } = form;
  const { q, type, categoryId, walletId, dateFrom, dateTo, sort } = defaultsFromQuery(query);

  useEffect(() => {
    reset({ q, type, categoryId, walletId, dateFrom, dateTo, sort });
  }, [categoryId, dateFrom, dateTo, q, reset, sort, type, walletId]);

  const submit = (values: TransactionFilterValues) => {
    form.clearErrors('dateTo');
    if (values.dateFrom && values.dateTo && values.dateFrom > values.dateTo) {
      form.setError('dateTo', { message: 'End date must be on or after start date.' });
      return;
    }
    onApply(values);
  };

  return (
    <>
      <form className="filter-panel" onSubmit={form.handleSubmit(submit)}>
        <input
          className="input"
          aria-label="Search transaction title and note"
          placeholder="Search title or note"
          {...form.register('q', { maxLength: 120 })}
        />
        <select className="select" aria-label="Transaction type" {...form.register('type')}>
          <option value="">All types</option>
          {filterTransactionTypes.map((option) => (
            <option key={option} value={option}>
              {option.toLowerCase()}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Category"
          disabled={optionsLoading}
          {...form.register('categoryId')}
        >
          <option value="">All categories</option>
          {categories.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Account"
          disabled={optionsLoading}
          {...form.register('walletId')}
        >
          <option value="">All accounts</option>
          {wallets.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
        <input
          className="input"
          type="date"
          aria-label="From date"
          {...form.register('dateFrom')}
        />
        <input className="input" type="date" aria-label="To date" {...form.register('dateTo')} />
        <select className="select" aria-label="Sort transactions" {...form.register('sort')}>
          <option value="occurredAt:desc">Newest date</option>
          <option value="occurredAt:asc">Oldest date</option>
          <option value="amount:desc">Highest amount</option>
          <option value="amount:asc">Lowest amount</option>
          <option value="createdAt:desc">Recently added</option>
          <option value="createdAt:asc">First added</option>
          <option value="-occurredAt">Newest date (legacy alias)</option>
          <option value="occurredAt">Oldest date (legacy alias)</option>
        </select>
        <button className="button button-primary" type="submit">
          <Search size={16} /> Apply
        </button>
        <button className="button button-ghost" type="button" onClick={onClear}>
          Clear
        </button>
      </form>

      {form.formState.errors.dateTo?.message && (
        <p className="field-error" role="alert">
          {form.formState.errors.dateTo.message}
        </p>
      )}

      <AsyncBoundary
        loading={loading}
        error={error}
        onRetry={onRetry}
        isEmpty={isEmpty}
        emptyTitle={hasCombinedFilters(query) ? 'No matching transactions' : 'No transactions yet'}
        emptyMessage={
          hasCombinedFilters(query)
            ? 'Try clearing some filters, or record a new transaction.'
            : 'Add an income or expense to begin your ledger.'
        }
        emptyAction={emptyAction}
      >
        {children}
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={onPageChange}
          disabled={loading}
          className="pagination"
        />
      </AsyncBoundary>
    </>
  );
}

export default FilterBar;

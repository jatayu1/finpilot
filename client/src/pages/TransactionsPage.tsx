import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Image as ImageIcon,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../components/AppShell';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FilterBar, type TransactionFilterValues } from '../components/FilterBar';
import { FormError, FormField } from '../components/FormFeedback';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { ReceiptUpload } from '../components/ReceiptUpload';
import { StatusBadge } from '../components/StatusBadge';
import { SummaryTiles } from '../components/SummaryTiles';
import { useAuth } from '../context/AuthContext';
import { useResource } from '../hooks/useResource';
import {
  categoriesApi,
  getApiErrorMessage,
  reportsApi,
  transactionsApi,
  walletsApi,
} from '../services';
import type {
  Category,
  CreateTransactionInput,
  FinanceTransaction,
  TransactionQuery,
  TransactionSort,
  TransactionType,
} from '../types';

const transactionTypes: TransactionType[] = ['INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT'];
const transactionSorts: TransactionSort[] = [
  'occurredAt:desc',
  'occurredAt:asc',
  'amount:desc',
  'amount:asc',
  'createdAt:desc',
  'createdAt:asc',
  '-occurredAt',
  'occurredAt',
];
const moneyPattern = /^-?\d{1,12}(?:\.\d{1,2})?$/;

type TransactionForm = {
  type: TransactionType;
  amount: string;
  title: string;
  note: string;
  walletId: string;
  toWalletId: string;
  categoryId: string;
  occurredAt: string;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function positiveInteger(value: string | null, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function transactionQueryFromParams(params: URLSearchParams): TransactionQuery {
  const typeValue = params.get('type');
  const sortValue = params.get('sort');
  const type = transactionTypes.includes(typeValue as TransactionType)
    ? (typeValue as TransactionType)
    : undefined;

  return {
    q: params.get('q') || undefined,
    type,
    categoryId: params.get('categoryId') || undefined,
    walletId: params.get('walletId') || undefined,
    dateFrom: params.get('dateFrom') || undefined,
    dateTo: params.get('dateTo') || undefined,
    sort: transactionSorts.includes(sortValue as TransactionSort)
      ? (sortValue as TransactionSort)
      : 'occurredAt:desc',
    page: positiveInteger(params.get('page'), 1),
    pageSize: Math.min(100, positiveInteger(params.get('pageSize'), 20)),
  };
}

function typeIcon(type: TransactionType) {
  if (type === 'INCOME') return ArrowDownLeft;
  if (type === 'EXPENSE') return ArrowUpRight;
  if (type === 'TRANSFER') return ArrowLeftRight;
  return RotateCcw;
}

function categoryChoices(categories: Category[], type: TransactionType): Category[] {
  if (type === 'INCOME' || type === 'EXPENSE') {
    return categories.filter((category) => category.kind === type);
  }
  return [];
}

export default function TransactionsPage() {
  const { user } = useAuth();
  const currency = user?.baseCurrency ?? 'INR';
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();
  const query = transactionQueryFromParams(searchParams);
  const currentMonthStart = `${todayIso().slice(0, 7)}-01`;
  const summaryDateFrom = query.dateFrom ?? currentMonthStart;
  const summaryDateTo = query.dateTo ?? todayIso();

  const transactions = useResource(() => transactionsApi.listTransactions(query), [queryKey]);
  const wallets = useResource(() => walletsApi.listWallets(), []);
  const categories = useResource(() => categoriesApi.listCategories(), []);
  const summary = useResource(
    () => reportsApi.getSummary({ dateFrom: summaryDateFrom, dateTo: summaryDateTo }),
    [summaryDateFrom, summaryDateTo],
  );

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceTransaction | null>(null);
  const [deleting, setDeleting] = useState<FinanceTransaction | null>(null);
  const [receiptFor, setReceiptFor] = useState<FinanceTransaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const transactionForm = useForm<TransactionForm>({
    defaultValues: {
      type: 'EXPENSE',
      amount: '',
      title: '',
      note: '',
      walletId: '',
      toWalletId: '',
      categoryId: '',
      occurredAt: todayIso(),
    },
  });

  const selectedType = useWatch({ control: transactionForm.control, name: 'type' }) ?? 'EXPENSE';
  const sourceWalletId = useWatch({ control: transactionForm.control, name: 'walletId' }) ?? '';
  const visibleCategories = categoryChoices(categories.data?.data ?? [], selectedType);

  function openCreate() {
    setEditing(null);
    setFormError(null);
    transactionForm.reset({
      type: 'EXPENSE',
      amount: '',
      title: '',
      note: '',
      walletId: wallets.data?.data[0]?.id ?? '',
      toWalletId: '',
      categoryId: '',
      occurredAt: todayIso(),
    });
    setEditorOpen(true);
  }

  function openEdit(transaction: FinanceTransaction) {
    setEditing(transaction);
    setFormError(null);
    transactionForm.reset({
      type: transaction.type,
      amount: transaction.amount,
      title: transaction.title,
      note: transaction.note ?? '',
      walletId: transaction.walletId,
      toWalletId: transaction.toWalletId ?? '',
      categoryId: transaction.categoryId ?? '',
      occurredAt: transaction.occurredAt,
    });
    setEditorOpen(true);
  }

  function applyFilters(values: TransactionFilterValues) {
    const next = new URLSearchParams();
    const entries: Array<[string, string]> = [
      ['q', values.q.trim()],
      ['type', values.type],
      ['categoryId', values.categoryId],
      ['walletId', values.walletId],
      ['dateFrom', values.dateFrom],
      ['dateTo', values.dateTo],
      ['sort', values.sort],
    ];
    entries.forEach(([key, value]) => {
      if (value) next.set(key, value);
    });
    next.set('page', '1');
    next.set('pageSize', String(query.pageSize ?? 20));
    setSearchParams(next);
  }

  function clearFilters() {
    setSearchParams({ sort: 'occurredAt:desc', page: '1', pageSize: String(query.pageSize ?? 20) });
  }

  function goToPage(page: number) {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(page));
    setSearchParams(next);
  }

  async function saveTransaction(values: TransactionForm) {
    const isTransfer = values.type === 'TRANSFER';
    const usesCategory = values.type === 'INCOME' || values.type === 'EXPENSE';
    const input: CreateTransactionInput = {
      type: values.type,
      amount: values.amount,
      title: values.title.trim(),
      note: values.note.trim() || null,
      walletId: values.walletId,
      toWalletId: isTransfer ? values.toWalletId : null,
      categoryId: usesCategory ? values.categoryId || null : null,
      occurredAt: values.occurredAt,
    };

    setBusy(true);
    setFormError(null);
    try {
      if (editing) await transactionsApi.updateTransaction(editing.id, input);
      else await transactionsApi.createTransaction(input);
      toast.success(
        editing ? 'Transaction updated and balances recalculated.' : 'Transaction recorded.',
      );
      setEditorOpen(false);
      setEditing(null);
      await Promise.all([transactions.reload(), wallets.reload(), summary.reload()]);
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeTransaction() {
    if (!deleting) return;
    setBusy(true);
    try {
      await transactionsApi.deleteTransaction(deleting.id);
      toast.success('Transaction deleted and its balance effect reversed.');
      setDeleting(null);
      await Promise.all([transactions.reload(), wallets.reload(), summary.reload()]);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not delete the transaction.'));
    } finally {
      setBusy(false);
    }
  }

  const formUnavailable = Boolean(wallets.error || categories.error);
  const pageSize = transactions.data?.pageSize ?? query.pageSize ?? 20;
  const page = transactions.data?.page ?? query.page ?? 1;
  const total = transactions.data?.total ?? 0;

  return (
    <AppShell
      title="Transactions"
      eyebrow="My money"
      actions={
        <button
          className="button button-primary"
          onClick={openCreate}
          disabled={!wallets.data?.data.length}
        >
          <Plus size={17} /> Add transaction
        </button>
      }
    >
      <PageIntro>
        Record income, expenses, transfers between your own accounts, and signed balance
        adjustments. Every balance change is applied atomically by the server.
      </PageIntro>

      <div style={{ marginBottom: 20 }}>
        <SummaryTiles
          data={summary.data}
          currency={currency}
          loading={summary.loading}
          error={summary.error}
          onRetry={summary.reload}
          dateFrom={summaryDateFrom}
          dateTo={summaryDateTo}
        />
      </div>

      {formUnavailable && (
        <FormError>
          Account or category options could not be loaded. The ledger remains readable, but editing
          is unavailable until those lists load successfully.
        </FormError>
      )}

      <FilterBar
        query={query}
        categories={categories.data?.data ?? []}
        wallets={wallets.data?.data ?? []}
        optionsLoading={categories.loading || wallets.loading}
        loading={transactions.loading}
        error={transactions.error}
        onRetry={transactions.reload}
        isEmpty={!transactions.data?.data.length}
        page={page}
        pageSize={pageSize}
        total={total}
        onApply={applyFilters}
        onClear={clearFilters}
        onPageChange={goToPage}
        emptyAction={
          wallets.data?.data.length ? (
            <button className="button button-primary" onClick={openCreate}>
              Add transaction
            </button>
          ) : undefined
        }
      >
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Transaction</th>
                <th>Type</th>
                <th>Account</th>
                <th>Category</th>
                <th>Date</th>
                <th>Amount</th>
                <th>Receipt</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {transactions.data?.data.map((transaction) => {
                const TypeIcon = typeIcon(transaction.type);
                const transactionCurrency = transaction.wallet?.currency ?? currency;
                return (
                  <tr key={transaction.id}>
                    <td>
                      <div className="cluster" style={{ flexWrap: 'nowrap' }}>
                        <span className="row-icon">
                          <TypeIcon size={17} />
                        </span>
                        <div className="row-main">
                          <strong>{transaction.title}</strong>
                          {transaction.note && <small>{transaction.note}</small>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={transaction.type} />
                    </td>
                    <td>
                      <strong>{transaction.wallet?.name ?? 'Account'}</strong>
                      {transaction.type === 'TRANSFER' && (
                        <small className="muted" style={{ display: 'block' }}>
                          to {transaction.toWallet?.name ?? 'destination'}
                        </small>
                      )}
                    </td>
                    <td>{transaction.category?.name ?? '—'}</td>
                    <td>{transaction.occurredAt}</td>
                    <td>
                      <strong
                        className={`money ${transaction.type === 'INCOME' ? 'money-positive' : transaction.type === 'EXPENSE' ? 'money-negative' : ''}`}
                      >
                        {transaction.type === 'INCOME' && '+'}
                        {transaction.type === 'EXPENSE' && '−'}
                        <Money amount={transaction.amount} currency={transactionCurrency} />
                      </strong>
                    </td>
                    <td>
                      <button
                        className="button button-ghost button-small"
                        type="button"
                        onClick={() => setReceiptFor(transaction)}
                      >
                        {transaction.receiptUrl ? (
                          <ImageIcon size={15} />
                        ) : (
                          <ReceiptText size={15} />
                        )}
                        {transaction.receiptUrl ? 'View' : 'Add'}
                      </button>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={`Edit ${transaction.title}`}
                          onClick={() => openEdit(transaction)}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={`Delete ${transaction.title}`}
                          onClick={() => setDeleting(transaction)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </FilterBar>

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit transaction' : 'Add transaction'}
        description="The server validates ownership and applies every balance effect atomically."
        size="lg"
      >
        <form onSubmit={transactionForm.handleSubmit(saveTransaction)} className="stack">
          <FormError>{formError}</FormError>
          {formUnavailable && (
            <FormError>Account and category choices are currently unavailable.</FormError>
          )}
          <div className="form-grid">
            <FormField label="Type" required>
              <select className="select" {...transactionForm.register('type', { required: true })}>
                {transactionTypes.map((option) => (
                  <option key={option} value={option}>
                    {option.toLowerCase()}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label={selectedType === 'ADJUSTMENT' ? 'Signed adjustment' : 'Amount'}
              required
              error={transactionForm.formState.errors.amount?.message}
            >
              <input
                className="input"
                inputMode="decimal"
                placeholder={selectedType === 'ADJUSTMENT' ? '-50.00 or 50.00' : '0.00'}
                {...transactionForm.register('amount', {
                  required: 'Amount is required.',
                  pattern: {
                    value: moneyPattern,
                    message: 'Use a number with at most two decimals.',
                  },
                  validate: (value) =>
                    selectedType === 'ADJUSTMENT' ||
                    Number(value) > 0 ||
                    'Amount must be greater than zero.',
                })}
              />
            </FormField>
            <FormField
              label="Title"
              required
              error={transactionForm.formState.errors.title?.message}
            >
              <input
                className="input"
                {...transactionForm.register('title', {
                  required: 'Title is required.',
                  maxLength: { value: 120, message: 'Use 120 characters or fewer.' },
                })}
              />
            </FormField>
            <FormField
              label="Date"
              required
              error={transactionForm.formState.errors.occurredAt?.message}
            >
              <input
                className="input"
                type="date"
                max={todayIso()}
                {...transactionForm.register('occurredAt', {
                  required: 'Date is required.',
                  validate: (value) => value <= todayIso() || 'Date cannot be in the future.',
                })}
              />
            </FormField>
            <FormField
              label={selectedType === 'TRANSFER' ? 'From account' : 'Account'}
              required
              error={transactionForm.formState.errors.walletId?.message}
            >
              <select
                className="select"
                {...transactionForm.register('walletId', { required: 'Choose an account.' })}
              >
                <option value="">Choose account</option>
                {wallets.data?.data.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </FormField>
            {selectedType === 'TRANSFER' && (
              <FormField
                label="To account"
                required
                error={transactionForm.formState.errors.toWalletId?.message}
              >
                <select
                  className="select"
                  {...transactionForm.register('toWalletId', {
                    validate: (value) => {
                      if (!value) return 'Choose a destination account.';
                      return value !== sourceWalletId || 'Choose a different destination account.';
                    },
                  })}
                >
                  <option value="">Choose destination</option>
                  {wallets.data?.data.map((option) => (
                    <option
                      key={option.id}
                      value={option.id}
                      disabled={option.id === sourceWalletId}
                    >
                      {option.name}
                    </option>
                  ))}
                </select>
              </FormField>
            )}
            {(selectedType === 'INCOME' || selectedType === 'EXPENSE') && (
              <FormField label="Category">
                <select className="select" {...transactionForm.register('categoryId')}>
                  <option value="">Uncategorised</option>
                  {visibleCategories.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                      {option.isSystem ? '' : ' · custom'}
                    </option>
                  ))}
                </select>
              </FormField>
            )}
            <FormField
              label="Note"
              error={transactionForm.formState.errors.note?.message}
              style={{ gridColumn: '1 / -1' }}
            >
              <textarea
                className="textarea"
                placeholder="Optional context; also included in search"
                {...transactionForm.register('note', {
                  maxLength: { value: 1000, message: 'Use 1,000 characters or fewer.' },
                })}
              />
            </FormField>
          </div>
          {selectedType === 'TRANSFER' && (
            <p className="help-text" style={{ margin: 0 }}>
              Transfers only move money between two accounts you own. Paying another person is an
              expense from one account.
            </p>
          )}
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setEditorOpen(false)}
            >
              Cancel
            </button>
            <button className="button button-primary" disabled={busy || formUnavailable}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Add transaction'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!receiptFor}
        onClose={() => setReceiptFor(null)}
        title={`Receipt · ${receiptFor?.title ?? 'transaction'}`}
        description="Receipt images are supporting media only and never alter wallet balances."
      >
        {receiptFor && (
          <ReceiptUpload
            key={`${receiptFor.id}:${receiptFor.receiptUrl ?? ''}`}
            transactionId={receiptFor.id}
            existingUrl={receiptFor.receiptUrl}
            onUploaded={(updated) => {
              setReceiptFor(updated);
              toast.success('Receipt uploaded.');
              void transactions.reload();
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title="Delete transaction?"
        message="The transaction will be removed and its wallet balance effect will be reversed in the same database transaction."
        confirmLabel="Delete transaction"
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={removeTransaction}
      />
    </AppShell>
  );
}

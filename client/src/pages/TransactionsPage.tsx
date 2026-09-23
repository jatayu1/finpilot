import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarClock,
  Image as ImageIcon,
  Landmark,
  LockKeyhole,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../components/AppShell';
import { CategoryCombobox } from '../components/CategoryCombobox';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FilterBar, type TransactionFilterValues } from '../components/FilterBar';
import { FormError, FormField } from '../components/FormFeedback';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { MoneyInput } from '../components/MoneyInput';
import { ReceiptImageEditor, ReceiptUpload } from '../components/ReceiptUpload';
import { SearchableSelect } from '../components/SearchableSelect';
import { StatusBadge } from '../components/StatusBadge';
import { SummaryTiles } from '../components/SummaryTiles';
import { useAuth } from '../context/AuthContext';
import { useCategoryOptions } from '../hooks/useCategoryOptions';
import { useResource } from '../hooks/useResource';
import {
  getApiErrorMessage,
  monthlyPlansApi,
  portfolioApi,
  reportsApi,
  transactionsApi,
  walletsApi,
} from '../services';
import type {
  CreateTransactionInput,
  FinanceTransaction,
  TransactionQuery,
  TransactionSort,
  TransactionType,
  UpdateCategoryInput,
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

type TransactionSavePhase = 'idle' | 'saving-transaction' | 'uploading-receipt' | 'receipt-failed';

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
  const categoryOptions = useCategoryOptions();
  const summary = useResource(
    () => reportsApi.getSummary({ dateFrom: summaryDateFrom, dateTo: summaryDateTo }),
    [summaryDateFrom, summaryDateTo],
  );

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceTransaction | null>(null);
  const [deleting, setDeleting] = useState<FinanceTransaction | null>(null);
  const [receiptFor, setReceiptFor] = useState<FinanceTransaction | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptValidationError, setReceiptValidationError] = useState<string | null>(null);
  const [persistedTransaction, setPersistedTransaction] = useState<FinanceTransaction | null>(null);
  const [savePhase, setSavePhase] = useState<TransactionSavePhase>('idle');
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

  function openCreate() {
    setEditing(null);
    setReceiptFile(null);
    setReceiptValidationError(null);
    setPersistedTransaction(null);
    setSavePhase('idle');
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
    setReceiptFile(null);
    setReceiptValidationError(null);
    setPersistedTransaction(null);
    setSavePhase('idle');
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

  function finishEditor() {
    setEditorOpen(false);
    setEditing(null);
    setReceiptFile(null);
    setReceiptValidationError(null);
    setPersistedTransaction(null);
    setSavePhase('idle');
    setFormError(null);
  }

  function closeEditor() {
    if (busy || categoryOptions.mutationBusy) return;
    finishEditor();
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

  async function renameCategoryAndRefresh(id: string, input: UpdateCategoryInput) {
    const renamed = await categoryOptions.renameCategory(id, input);
    await transactions.reload();
    return renamed;
  }

  async function deleteCategoryAndRefresh(id: string): Promise<void> {
    await categoryOptions.deleteCategory(id);
    if (query.categoryId === id) {
      const next = new URLSearchParams(searchParams);
      next.delete('categoryId');
      next.delete('page');
      setSearchParams(next, { replace: true });
    } else {
      await transactions.reload();
    }
  }

  async function saveTransaction(values: TransactionForm) {
    if (busy || categoryOptions.mutationBusy || persistedTransaction || receiptValidationError)
      return;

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

    const pendingReceipt = receiptFile;
    const wasEditing = Boolean(editing);
    setBusy(true);
    setSavePhase('saving-transaction');
    setFormError(null);
    try {
      const savedTransaction = editing
        ? await transactionsApi.updateTransaction(editing.id, input)
        : await transactionsApi.createTransaction(input);

      if (pendingReceipt) {
        // Keep the returned ID before starting the optional second request. If that upload fails,
        // Retry receipt uses this object and never creates/updates the transaction again.
        setPersistedTransaction(savedTransaction);
        setSavePhase('uploading-receipt');
        try {
          await transactionsApi.uploadReceipt(savedTransaction.id, pendingReceipt);
        } catch (receiptError) {
          setSavePhase('receipt-failed');
          setFormError(
            `The transaction was saved, but the receipt could not be uploaded: ${getApiErrorMessage(
              receiptError,
              'Unknown upload error.',
            )} The selected image is still ready. Retry the receipt or finish without it.`,
          );
          toast.error('Transaction saved, but receipt upload failed.');
          await Promise.allSettled([transactions.reload(), wallets.reload(), summary.reload()]);
          return;
        }
      }

      toast.success(
        pendingReceipt
          ? wasEditing
            ? 'Transaction and receipt updated.'
            : 'Transaction and receipt recorded.'
          : wasEditing
            ? 'Transaction updated and balances recalculated.'
            : 'Transaction recorded.',
      );
      finishEditor();
      await Promise.allSettled([transactions.reload(), wallets.reload(), summary.reload()]);
    } catch (error) {
      setSavePhase('idle');
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function retryReceiptUpload() {
    if (!persistedTransaction || !receiptFile || busy || receiptValidationError) return;

    setBusy(true);
    setSavePhase('uploading-receipt');
    setFormError(null);
    try {
      await transactionsApi.uploadReceipt(persistedTransaction.id, receiptFile);
      toast.success('Receipt uploaded. The transaction was already saved.');
      finishEditor();
      await Promise.allSettled([transactions.reload()]);
    } catch (error) {
      setSavePhase('receipt-failed');
      setFormError(
        `The transaction is saved, but the receipt still could not be uploaded: ${getApiErrorMessage(
          error,
          'Unknown upload error.',
        )} You can retry or finish without it.`,
      );
    } finally {
      setBusy(false);
    }
  }

  function finishWithoutReceipt() {
    if (busy) return;
    toast.success('Transaction kept without the new receipt.');
    finishEditor();
  }

  async function removeTransaction() {
    if (!deleting) return;
    setBusy(true);
    try {
      if (deleting.monthlyPlanId) {
        await monthlyPlansApi.reverseMonthlyPlanRecord(deleting.monthlyPlanId, deleting.id);
        toast.success(
          deleting.liabilityId
            ? 'EMI reversed; the account and liability were restored.'
            : 'Monthly-plan transaction reversed and the account was restored.',
        );
      } else if (deleting.liabilityId) {
        await portfolioApi.reverseLiabilityPayment(deleting.liabilityId, deleting.id);
        toast.success('Liability payment reversed; the account and liability were restored.');
      } else {
        await transactionsApi.deleteTransaction(deleting.id);
        toast.success('Transaction deleted and its balance effect reversed.');
      }
      setDeleting(null);
      await Promise.all([transactions.reload(), wallets.reload(), summary.reload()]);
    } catch (error) {
      toast.error(
        getApiErrorMessage(
          error,
          deleting.monthlyPlanId || deleting.liabilityId
            ? 'Could not reverse this monthly payment.'
            : 'Could not delete the transaction.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  const formUnavailable = Boolean(wallets.error || categoryOptions.error);
  const pageSize = transactions.data?.pageSize ?? query.pageSize ?? 20;
  const page = transactions.data?.page ?? query.page ?? 1;
  const total = transactions.data?.total ?? 0;
  const receiptTransaction = persistedTransaction ?? editing;
  const editorTitle = persistedTransaction
    ? savePhase === 'receipt-failed'
      ? 'Transaction saved — receipt needs attention'
      : 'Saving receipt'
    : editing
      ? 'Edit transaction'
      : 'Add transaction';
  const editorDescription = persistedTransaction
    ? 'Your money record is already saved. Finish the optional receipt without submitting the transaction again.'
    : 'Save the transaction details and an optional receipt together with one action.';
  const submitLabel = busy
    ? savePhase === 'uploading-receipt'
      ? 'Uploading receipt…'
      : 'Saving transaction…'
    : receiptFile
      ? editing
        ? 'Save changes and receipt'
        : 'Add transaction and receipt'
      : editing
        ? 'Save changes'
        : 'Add transaction';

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
        adjustments. Every balance change is applied atomically by the server. Add an optional
        receipt while creating or editing a transaction, or manage it later from the Receipt column.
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
        categories={categoryOptions.categories}
        wallets={wallets.data?.data ?? []}
        optionsLoading={categoryOptions.loading || wallets.loading}
        categoriesError={categoryOptions.error}
        onCategoriesRetry={categoryOptions.reload}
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
                          {transaction.monthlyPlanId && (
                            <Link
                              className="transaction-liability-context"
                              to={
                                transaction.scheduleMonth
                                  ? `/monthly-plan?month=${transaction.scheduleMonth}`
                                  : '/monthly-plan'
                              }
                              title="Open Monthly plan"
                            >
                              <CalendarClock size={12} aria-hidden="true" />
                              Monthly plan · {transaction.monthlyPlan?.title ?? transaction.title}
                              {transaction.scheduleMonth
                                ? ` · ${transaction.scheduleMonth.slice(0, 7)}`
                                : ''}
                              {transaction.liability ? ` · ${transaction.liability.name}` : ''}
                            </Link>
                          )}
                          {!transaction.monthlyPlanId && transaction.scheduleMonth && (
                            <span className="transaction-liability-context is-historical">
                              <CalendarClock size={12} aria-hidden="true" />
                              Historical monthly-plan record · {transaction.scheduleMonth}
                              {transaction.liability ? ` · ${transaction.liability.name}` : ''}
                            </span>
                          )}
                          {!transaction.monthlyPlanId &&
                            !transaction.scheduleMonth &&
                            transaction.liabilityId && (
                              <span className="transaction-liability-context">
                                <Landmark size={12} aria-hidden="true" />
                                Liability payment ·{' '}
                                {transaction.liability?.name ?? 'linked liability'}
                              </span>
                            )}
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
                        aria-label={
                          transaction.receiptUrl
                            ? `Manage receipt for ${transaction.title}`
                            : `Add receipt to ${transaction.title}`
                        }
                        onClick={() => setReceiptFor(transaction)}
                      >
                        {transaction.receiptUrl ? (
                          <ImageIcon size={15} />
                        ) : (
                          <ReceiptText size={15} />
                        )}
                        {transaction.receiptUrl ? 'Manage receipt' : 'Add receipt'}
                      </button>
                    </td>
                    <td>
                      <div className="row-actions">
                        {transaction.liabilityId || transaction.monthlyPlanId ? (
                          <span
                            className="transaction-managed-lock"
                            role="note"
                            aria-label="This linked monthly-plan transaction cannot be edited; reverse it from its source workflow."
                            title="Linked monthly-plan transactions cannot be edited. Reverse this one before recording a replacement."
                            tabIndex={0}
                          >
                            <LockKeyhole size={15} aria-hidden="true" />
                          </span>
                        ) : (
                          <button
                            className="icon-button"
                            type="button"
                            aria-label={`Edit ${transaction.title}`}
                            onClick={() => openEdit(transaction)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={
                            transaction.monthlyPlanId
                              ? `Reverse monthly-plan record for ${transaction.title}`
                              : transaction.liabilityId
                                ? `Reverse payment for ${transaction.liability?.name ?? transaction.title}`
                                : `Delete ${transaction.title}`
                          }
                          onClick={() => setDeleting(transaction)}
                        >
                          {transaction.liabilityId || transaction.monthlyPlanId ? (
                            <RotateCcw size={15} />
                          ) : (
                            <Trash2 size={15} />
                          )}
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
        onClose={closeEditor}
        title={editorTitle}
        description={editorDescription}
        size="lg"
        closeOnBackdrop={!busy && !categoryOptions.mutationBusy}
        showCloseButton={!busy && !categoryOptions.mutationBusy}
      >
        <form
          onSubmit={transactionForm.handleSubmit(saveTransaction)}
          className="stack"
          aria-busy={busy}
        >
          <FormError>{formError}</FormError>
          {formUnavailable && (
            <FormError>Account and category choices are currently unavailable.</FormError>
          )}
          <section className="transaction-receipt-field" aria-labelledby="receipt-field-title">
            <div className="transaction-receipt-field__copy">
              <span className="row-icon" aria-hidden="true">
                <ReceiptText size={18} />
              </span>
              <div>
                <h3 id="receipt-field-title">
                  Receipt image <span>(optional)</span>
                </h3>
                <p>
                  {receiptTransaction?.receiptUrl
                    ? 'Keep the saved receipt, or choose an image here to replace it.'
                    : 'Choose an image here now, or add one later from the Receipt column.'}
                </p>
              </div>
            </div>
            <ReceiptImageEditor
              transactionId={receiptTransaction?.id}
              hasStoredReceipt={Boolean(receiptTransaction?.receiptUrl)}
              file={receiptFile}
              onFileChange={setReceiptFile}
              onValidationErrorChange={setReceiptValidationError}
              disabled={busy}
              busy={busy && Boolean(receiptFile)}
              saveWithForm
              ariaLabel="Receipt image (optional)"
            />
          </section>

          <fieldset
            className="transaction-form-fields"
            disabled={busy || categoryOptions.mutationBusy || Boolean(persistedTransaction)}
          >
            <div className="form-grid">
              <FormField label="Type" htmlFor="transaction-type" required>
                <select
                  id="transaction-type"
                  className="select"
                  {...transactionForm.register('type', {
                    required: true,
                    onChange: () => {
                      transactionForm.setValue('categoryId', '', {
                        shouldDirty: true,
                        shouldTouch: true,
                      });
                    },
                  })}
                >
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
                <Controller
                  control={transactionForm.control}
                  name="amount"
                  rules={{
                    required: 'Amount is required.',
                    pattern: {
                      value: moneyPattern,
                      message: 'Use a number with at most two decimals.',
                    },
                    validate: (value) =>
                      selectedType === 'ADJUSTMENT' ||
                      Number(value) > 0 ||
                      'Amount must be greater than zero.',
                  }}
                  render={({ field }) => (
                    <MoneyInput
                      {...field}
                      allowNegative={selectedType === 'ADJUSTMENT'}
                      placeholder={selectedType === 'ADJUSTMENT' ? '-50.00 or 50.00' : '0.00'}
                    />
                  )}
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
                htmlFor="transaction-wallet"
                required
                error={transactionForm.formState.errors.walletId?.message}
              >
                <Controller
                  control={transactionForm.control}
                  name="walletId"
                  rules={{ required: 'Choose an account.' }}
                  render={({ field, fieldState }) => (
                    <SearchableSelect
                      id="transaction-wallet"
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      options={[
                        { value: '', label: 'Choose account' },
                        ...(wallets.data?.data.map((wallet) => ({
                          value: wallet.id,
                          label: wallet.name,
                          description: `${wallet.type.toLowerCase()} · ${wallet.currency} ${wallet.balance}`,
                          keywords: [wallet.type, wallet.currency],
                        })) ?? []),
                      ]}
                      placeholder="Search accounts"
                      required
                      invalid={Boolean(fieldState.error)}
                    />
                  )}
                />
              </FormField>
              {selectedType === 'TRANSFER' && (
                <FormField
                  label="To account"
                  htmlFor="transaction-to-wallet"
                  required
                  error={transactionForm.formState.errors.toWalletId?.message}
                >
                  <Controller
                    control={transactionForm.control}
                    name="toWalletId"
                    rules={{
                      validate: (destinationId) => {
                        if (!destinationId) return 'Choose a destination account.';
                        return (
                          destinationId !== sourceWalletId ||
                          'Choose a different destination account.'
                        );
                      },
                    }}
                    render={({ field, fieldState }) => (
                      <SearchableSelect
                        id="transaction-to-wallet"
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        options={[
                          { value: '', label: 'Choose destination' },
                          ...(wallets.data?.data.map((wallet) => ({
                            value: wallet.id,
                            label: wallet.name,
                            description:
                              wallet.id === sourceWalletId
                                ? 'Already selected as the source account'
                                : `${wallet.type.toLowerCase()} · ${wallet.currency} ${wallet.balance}`,
                            keywords: [wallet.type, wallet.currency],
                            disabled: wallet.id === sourceWalletId,
                          })) ?? []),
                        ]}
                        placeholder="Search destination accounts"
                        required
                        invalid={Boolean(fieldState.error)}
                      />
                    )}
                  />
                </FormField>
              )}
              {(selectedType === 'INCOME' || selectedType === 'EXPENSE') && (
                <FormField label="Category" htmlFor="transaction-category">
                  <Controller
                    control={transactionForm.control}
                    name="categoryId"
                    render={({ field }) => (
                      <CategoryCombobox
                        id="transaction-category"
                        name={field.name}
                        value={field.value}
                        onChange={field.onChange}
                        categories={categoryOptions.categories}
                        kind={selectedType}
                        emptyLabel="Uncategorised"
                        placeholder="Search categories"
                        loading={categoryOptions.loading}
                        error={categoryOptions.error}
                        onRetry={categoryOptions.reload}
                        onCreate={categoryOptions.createCategory}
                        onRename={renameCategoryAndRefresh}
                        onDelete={deleteCategoryAndRefresh}
                        allowManage
                      />
                    )}
                  />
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
          </fieldset>
          <div className="form-actions">
            {persistedTransaction ? (
              <>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  onClick={finishWithoutReceipt}
                >
                  Finish without receipt
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={busy || !receiptFile || Boolean(receiptValidationError)}
                  onClick={() => void retryReceiptUpload()}
                >
                  {busy ? 'Uploading receipt…' : 'Retry receipt'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy || categoryOptions.mutationBusy}
                  onClick={closeEditor}
                >
                  Cancel
                </button>
                <button
                  className="button button-primary"
                  disabled={
                    busy ||
                    categoryOptions.mutationBusy ||
                    formUnavailable ||
                    Boolean(receiptValidationError)
                  }
                >
                  {submitLabel}
                </button>
              </>
            )}
          </div>
        </form>
      </Modal>

      <Modal
        open={!!receiptFor}
        onClose={() => setReceiptFor(null)}
        title={`Manage receipt · ${receiptFor?.title ?? 'transaction'}`}
        description="Use the controls inside the image to add or replace the optional receipt. It never alters the transaction amount or wallet balance."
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
        title={
          deleting?.monthlyPlanId
            ? 'Reverse monthly-plan record?'
            : deleting?.liabilityId
              ? 'Reverse liability payment?'
              : 'Delete transaction?'
        }
        message={
          deleting?.monthlyPlanId
            ? deleting.liabilityId
              ? `This removes the linked EMI transaction and restores both ${deleting.wallet?.name ?? 'the account'} and ${deleting.liability?.name ?? 'the liability'} atomically.`
              : 'This removes the linked transaction, restores its account balance effect, and makes the monthly item recordable again.'
            : deleting?.liabilityId
              ? `This removes the linked payment record, credits ${deleting.wallet?.name ?? 'the account'}, and restores the amount to ${deleting.liability?.name ?? 'the liability'} in one atomic action.`
              : 'The transaction will be removed and its wallet balance effect will be reversed in the same database transaction.'
        }
        confirmLabel={
          deleting?.monthlyPlanId
            ? 'Reverse record'
            : deleting?.liabilityId
              ? 'Reverse payment'
              : 'Delete transaction'
        }
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={removeTransaction}
      />
    </AppShell>
  );
}

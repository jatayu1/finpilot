import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { CategoryCombobox } from '../components/CategoryCombobox';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError, FormField } from '../components/FormFeedback';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { MoneyInput } from '../components/MoneyInput';
import { ProgressBar } from '../components/ProgressBar';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useCategoryOptions } from '../hooks/useCategoryOptions';
import { budgetsApi, getApiErrorMessage } from '../services';
import type { Budget, UpdateCategoryInput } from '../types';
import { useResource } from '../hooks/useResource';

interface BudgetForm {
  categoryId: string;
  month: string;
  amountLimit: string;
}
const thisMonth = new Date().toISOString().slice(0, 7);

export default function BudgetsPage() {
  const { user } = useAuth();
  const currency = user?.baseCurrency ?? 'INR';
  const budgets = useResource(() => budgetsApi.listBudgets(), []);
  const categoryOptions = useCategoryOptions();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [deleting, setDeleting] = useState<Budget | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<BudgetForm>({ defaultValues: { categoryId: '', month: thisMonth, amountLimit: '' } });

  useEffect(() => {
    reset(
      editing
        ? {
            categoryId: editing.categoryId ?? '',
            month: editing.month.slice(0, 7),
            amountLimit: editing.amountLimit,
          }
        : { categoryId: '', month: thisMonth, amountLimit: '' },
    );
  }, [editing, reset]);
  async function submit(values: BudgetForm) {
    if (busy || categoryOptions.mutationBusy) return;
    setBusy(true);
    setFormError(null);
    try {
      if (editing) await budgetsApi.updateBudget(editing.id, { amountLimit: values.amountLimit });
      else
        await budgetsApi.createBudget({
          categoryId: values.categoryId || null,
          month: `${values.month}-01`,
          amountLimit: values.amountLimit,
        });
      toast.success(editing ? 'Budget limit updated.' : 'Budget created.');
      setOpen(false);
      setEditing(null);
      await budgets.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await budgetsApi.deleteBudget(deleting.id);
      toast.success('Budget deleted.');
      setDeleting(null);
      await budgets.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function renameCategoryAndRefresh(id: string, input: UpdateCategoryInput) {
    const renamed = await categoryOptions.renameCategory(id, input);
    await budgets.reload();
    return renamed;
  }

  async function deleteCategoryAndRefresh(id: string): Promise<void> {
    await categoryOptions.deleteCategory(id);
    await budgets.reload();
  }

  function openCreate() {
    setEditing(null);
    setFormError(null);
    setOpen(true);
  }

  function closeEditor() {
    if (busy || categoryOptions.mutationBusy) return;
    setOpen(false);
  }

  return (
    <AppShell
      title="Budgets"
      eyebrow="My money"
      actions={
        <button className="button button-primary" onClick={openCreate}>
          <Plus size={17} /> New budget
        </button>
      }
    >
      <PageIntro>
        Set one overall or category-specific limit per month. Spent, remaining, and status are
        calculated by the server from expense transactions.
      </PageIntro>
      <AsyncBoundary
        loading={budgets.loading}
        error={budgets.error}
        onRetry={budgets.reload}
        isEmpty={!budgets.data?.data.length}
        emptyTitle="No budgets yet"
        emptyMessage="Add a monthly limit and FinPilot will track it automatically."
        emptyAction={
          <button className="button button-primary" onClick={openCreate}>
            Create budget
          </button>
        }
      >
        <div className="record-grid">
          {budgets.data?.data.map((budget) => {
            const percent =
              Number(budget.amountLimit) > 0
                ? (Number(budget.spent) / Number(budget.amountLimit)) * 100
                : 0;
            return (
              <article className="card interactive" key={budget.id}>
                <div className="split">
                  <span className="row-icon">
                    <PiggyBank size={18} />
                  </span>
                  <StatusBadge status={budget.status} />
                </div>
                <h3 style={{ margin: '18px 0 4px' }}>
                  {budget.category?.name ?? 'Overall spending'}
                </h3>
                <p className="muted">
                  {new Date(`${budget.month}T00:00:00`).toLocaleDateString(undefined, {
                    month: 'long',
                    year: 'numeric',
                  })}
                </p>
                <ProgressBar
                  percent={percent}
                  tone={
                    budget.status === 'OVER'
                      ? 'danger'
                      : budget.status === 'NEAR'
                        ? 'warning'
                        : 'brand'
                  }
                />
                <div className="split" style={{ marginTop: 13 }}>
                  <small className="muted">
                    Spent <Money amount={budget.spent} currency={currency} />
                  </small>
                  <small className="muted">
                    Remaining <Money amount={budget.remaining} currency={currency} />
                  </small>
                </div>
                <hr className="divider" />
                <div className="cluster">
                  <button
                    className="button button-secondary button-small"
                    onClick={() => {
                      setEditing(budget);
                      setFormError(null);
                      setOpen(true);
                    }}
                  >
                    <Pencil size={14} /> Edit limit
                  </button>
                  <button
                    className="button button-ghost button-small"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => setDeleting(budget)}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </article>
            );
          })}
          <button type="button" className="card interactive add-item-card" onClick={openCreate}>
            <span className="add-item-card-icon" aria-hidden="true">
              <Plus size={30} />
            </span>
            <span className="add-item-card-copy">
              <strong>Add another budget</strong>
              <small>Set an overall or category limit for a month</small>
            </span>
          </button>
        </div>
      </AsyncBoundary>

      <Modal
        open={open}
        onClose={closeEditor}
        title={editing ? 'Edit budget limit' : 'Create monthly budget'}
        closeOnBackdrop={!busy && !categoryOptions.mutationBusy}
        showCloseButton={!busy && !categoryOptions.mutationBusy}
      >
        <form onSubmit={handleSubmit(submit)} className="stack">
          <FormError>{formError}</FormError>
          {!editing && (
            <div className="form-grid">
              <FormField label="Month" required error={errors.month?.message}>
                <input
                  className="input"
                  type="month"
                  {...register('month', { required: 'Month is required.' })}
                />
              </FormField>
              <FormField label="Scope">
                <Controller
                  name="categoryId"
                  control={control}
                  render={({ field }) => (
                    <CategoryCombobox
                      id="budget-category"
                      name={field.name}
                      value={field.value}
                      onChange={field.onChange}
                      categories={categoryOptions.categories}
                      kind="EXPENSE"
                      emptyLabel="Overall spending"
                      placeholder="Search expense categories"
                      ariaLabel="Budget scope"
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
            </div>
          )}
          <FormField label="Monthly limit" required error={errors.amountLimit?.message}>
            <Controller
              control={control}
              name="amountLimit"
              rules={{
                required: 'Limit is required.',
                pattern: {
                  value: /^\d+(?:\.\d{1,2})?$/,
                  message: 'Use a positive number with at most two decimals.',
                },
                validate: (value) => Number(value) > 0 || 'Limit must be greater than zero.',
              }}
              render={({ field }) => <MoneyInput {...field} />}
            />
          </FormField>
          <div className="form-actions">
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
              disabled={busy || categoryOptions.mutationBusy}
            >
              {busy ? 'Saving…' : 'Save budget'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        title="Delete budget?"
        message="Transactions are not affected. Only this monthly limit is removed."
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </AppShell>
  );
}

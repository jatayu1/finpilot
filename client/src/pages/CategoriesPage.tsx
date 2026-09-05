import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro, SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError, FormField } from '../components/FormFeedback';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { categoriesApi, getApiErrorMessage } from '../services';
import type { Category, CategoryKind, CreateCategoryInput } from '../types';
import { useResource } from '../hooks/useResource';

export default function CategoriesPage() {
  const categories = useResource(() => categoriesApi.listCategories(), []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateCategoryInput>({ defaultValues: { name: '', kind: 'EXPENSE' } });

  useEffect(() => {
    reset(editing ? { name: editing.name, kind: editing.kind } : { name: '', kind: 'EXPENSE' });
  }, [editing, reset]);

  async function submit(values: CreateCategoryInput) {
    setBusy(true);
    setFormError(null);
    try {
      if (editing) await categoriesApi.updateCategory(editing.id, { name: values.name });
      else await categoriesApi.createCategory(values);
      toast.success(editing ? 'Category renamed.' : 'Custom category created.');
      setOpen(false);
      setEditing(null);
      await categories.reload();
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
      await categoriesApi.deleteCategory(deleting.id);
      toast.success('Category deleted.');
      setDeleting(null);
      await categories.reload();
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, 'Categories used by a transaction or budget cannot be deleted.'),
      );
    } finally {
      setBusy(false);
    }
  }

  const grouped = (kind: CategoryKind) =>
    categories.data?.data.filter((item) => item.kind === kind) ?? [];
  return (
    <AppShell
      title="Categories"
      eyebrow="My money"
      actions={
        <button
          className="button button-primary"
          onClick={() => {
            setEditing(null);
            setFormError(null);
            setOpen(true);
          }}
        >
          <Plus size={17} /> Custom category
        </button>
      }
    >
      <PageIntro>
        System categories are shared and read-only. Your custom categories stay private to your
        account and can be renamed or deleted while unused.
      </PageIntro>
      <AsyncBoundary
        loading={categories.loading}
        error={categories.error}
        onRetry={categories.reload}
        isEmpty={!categories.data?.data.length}
        emptyTitle="No categories available"
      >
        <div className="grid grid-2">
          {(['INCOME', 'EXPENSE'] as CategoryKind[]).map((kind) => (
            <section className="card" key={kind}>
              <SectionHeader
                title={kind === 'INCOME' ? 'Income categories' : 'Expense categories'}
                description={`${grouped(kind).length} available`}
              />
              <div className="list">
                {grouped(kind).map((category) => (
                  <div className="list-row" key={category.id}>
                    <span className="row-icon">
                      <Tags size={17} />
                    </span>
                    <div className="row-main">
                      <strong>{category.name}</strong>
                      <small>
                        {category.isSystem || category.userId === null
                          ? 'Shared system category'
                          : 'My custom category'}
                      </small>
                    </div>
                    {category.isSystem || category.userId === null ? (
                      <StatusBadge status="ACTIVE" label="System" tone="neutral" />
                    ) : (
                      <div className="row-actions">
                        <button
                          className="icon-button"
                          aria-label={`Rename ${category.name}`}
                          onClick={() => {
                            setEditing(category);
                            setFormError(null);
                            setOpen(true);
                          }}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label={`Delete ${category.name}`}
                          style={{ color: 'var(--danger)' }}
                          onClick={() => setDeleting(category)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </AsyncBoundary>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Rename category' : 'Create custom category'}
      >
        <form onSubmit={handleSubmit(submit)} className="stack">
          <FormError>{formError}</FormError>
          <FormField label="Name" required error={errors.name?.message}>
            <input
              className="input"
              {...register('name', {
                required: 'Name is required.',
                maxLength: { value: 60, message: 'Use 60 characters or fewer.' },
              })}
            />
          </FormField>
          {!editing && (
            <FormField label="Kind" required>
              <select className="select" {...register('kind')}>
                <option value="EXPENSE">Expense</option>
                <option value="INCOME">Income</option>
              </select>
            </FormField>
          )}
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save category'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        title="Delete custom category?"
        message="Deletion is blocked if an existing transaction or budget still uses this category."
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </AppShell>
  );
}

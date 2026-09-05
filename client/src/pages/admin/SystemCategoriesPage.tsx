import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormError, FormField } from '../../components/FormFeedback';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { adminApi, getApiErrorMessage } from '../../services';
import type { Category, CreateCategoryInput } from '../../types';
import { useResource } from '../../hooks/useResource';

export default function SystemCategoriesPage() {
  const categories = useResource(() => adminApi.listSystemCategories(), []);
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
      if (editing) await adminApi.updateSystemCategory(editing.id, { name: values.name });
      else await adminApi.createSystemCategory(values);
      toast.success(editing ? 'System category renamed.' : 'System category created.');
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
      await adminApi.deleteSystemCategory(deleting.id);
      toast.success('System category deleted.');
      setDeleting(null);
      await categories.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'A system category in use cannot be deleted.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell
      title="System categories"
      eyebrow="Platform operations"
      actions={
        <button
          className="button button-primary"
          onClick={() => {
            setEditing(null);
            setFormError(null);
            setOpen(true);
          }}
        >
          <Plus size={16} /> New system category
        </button>
      }
    >
      <PageIntro>
        These shared categories have no owner (`userId = NULL`) and appear in every member's picker.
        They remain protected by server-side admin authorization.
      </PageIntro>
      <AsyncBoundary
        loading={categories.loading}
        error={categories.error}
        onRetry={categories.reload}
        isEmpty={!categories.data?.data.length}
        emptyTitle="No system categories"
      >
        <div className="grid grid-2">
          {categories.data?.data.map((item) => (
            <article className="card" key={item.id}>
              <div className="list-row" style={{ border: 0, padding: 0 }}>
                <span className="row-icon">
                  <Tags size={17} />
                </span>
                <div className="row-main">
                  <strong>{item.name}</strong>
                  <small>{item.kind.toLowerCase()}</small>
                </div>
                <StatusBadge status="ACTIVE" label="System" tone="info" />
              </div>
              <div className="cluster" style={{ marginTop: 16 }}>
                <button
                  className="button button-secondary button-small"
                  onClick={() => {
                    setEditing(item);
                    setFormError(null);
                    setOpen(true);
                  }}
                >
                  <Pencil size={14} /> Rename
                </button>
                <button
                  className="button button-danger button-small"
                  onClick={() => setDeleting(item)}
                >
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      </AsyncBoundary>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Rename system category' : 'Create system category'}
      >
        <form className="stack" onSubmit={handleSubmit(submit)}>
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
        title="Delete system category?"
        message="Deletion is blocked with 409 while any transaction or budget references this category."
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </AppShell>
  );
}

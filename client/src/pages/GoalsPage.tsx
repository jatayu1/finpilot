import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Archive,
  CalendarDays,
  CheckCircle2,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Undo2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro, SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError, FormField } from '../components/FormFeedback';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { MoneyInput } from '../components/MoneyInput';
import { ProgressBar } from '../components/ProgressBar';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useResource } from '../hooks/useResource';
import { getApiErrorMessage, goalsApi } from '../services';
import type { CreateGoalInput, Goal } from '../types';

const positiveMoneyPattern = /^\d{1,12}(?:\.\d{1,2})?$/;

type GoalForm = {
  name: string;
  targetAmount: string;
  targetDate: string;
};

type ContributionForm = {
  amount: string;
};

function goalProgress(goal: Goal): number {
  const saved = Number(goal.savedAmount);
  const target = Number(goal.targetAmount);
  return Number.isFinite(saved) && Number.isFinite(target) && target > 0
    ? (saved / target) * 100
    : 0;
}

function readableDate(value: string | null): string {
  if (!value) return 'No deadline';
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(parsed);
}

export default function GoalsPage() {
  const { user } = useAuth();
  const currency = user?.baseCurrency ?? 'INR';
  const goals = useResource(() => goalsApi.listGoals(), []);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [contributing, setContributing] = useState<Goal | null>(null);
  const [archiving, setArchiving] = useState<Goal | null>(null);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const goalForm = useForm<GoalForm>({
    defaultValues: { name: '', targetAmount: '', targetDate: '' },
  });
  const contributionForm = useForm<ContributionForm>({ defaultValues: { amount: '' } });

  const allGoals = goals.data?.data ?? [];
  const activeGoals = allGoals.filter((goal) => goal.status === 'ACTIVE');
  const achievedGoals = allGoals.filter((goal) => goal.status === 'ACHIEVED');
  const archivedGoals = allGoals.filter((goal) => goal.status === 'ARCHIVED');

  function openCreate() {
    setEditing(null);
    setFormError(null);
    goalForm.reset({ name: '', targetAmount: '', targetDate: '' });
    setEditorOpen(true);
  }

  function openEdit(goal: Goal) {
    setEditing(goal);
    setFormError(null);
    goalForm.reset({
      name: goal.name,
      targetAmount: goal.targetAmount,
      targetDate: goal.targetDate ?? '',
    });
    setEditorOpen(true);
  }

  function openContribution(goal: Goal) {
    setContributing(goal);
    setFormError(null);
    contributionForm.reset({ amount: '' });
  }

  async function saveGoal(values: GoalForm) {
    const input: CreateGoalInput = {
      name: values.name.trim(),
      targetAmount: values.targetAmount,
      targetDate: values.targetDate || null,
    };

    setBusy(true);
    setFormError(null);
    try {
      if (editing) await goalsApi.updateGoal(editing.id, input);
      else await goalsApi.createGoal(input);
      toast.success(editing ? 'Goal updated.' : 'Savings goal created.');
      setEditorOpen(false);
      setEditing(null);
      await goals.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function contribute(values: ContributionForm) {
    if (!contributing) return;
    setBusy(true);
    setFormError(null);
    try {
      const updated = await goalsApi.contributeGoal(contributing.id, { amount: values.amount });
      if (updated.status === 'ACHIEVED' && contributing.status !== 'ACHIEVED') {
        toast.success(`Goal achieved: ${updated.name}!`);
      } else {
        toast.success('Contribution added.');
      }
      setContributing(null);
      contributionForm.reset();
      await goals.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function archiveGoal() {
    if (!archiving) return;
    setBusy(true);
    try {
      await goalsApi.updateGoal(archiving.id, { status: 'ARCHIVED' });
      toast.success('Goal archived.');
      setArchiving(null);
      await goals.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not archive the goal.'));
    } finally {
      setBusy(false);
    }
  }

  async function reactivateGoal(goal: Goal) {
    setBusy(true);
    try {
      const updated = await goalsApi.updateGoal(goal.id, { status: 'ACTIVE' });
      toast.success(
        updated.status === 'ACHIEVED' ? 'Goal restored as achieved.' : 'Goal reactivated.',
      );
      await goals.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not reactivate the goal.'));
    } finally {
      setBusy(false);
    }
  }

  async function removeGoal() {
    if (!deleting) return;
    setBusy(true);
    try {
      await goalsApi.deleteGoal(deleting.id);
      toast.success('Goal deleted.');
      setDeleting(null);
      await goals.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not delete the goal.'));
    } finally {
      setBusy(false);
    }
  }

  function renderGoalCard(goal: Goal) {
    const progress = goalProgress(goal);
    const isArchived = goal.status === 'ARCHIVED';
    const isAchieved = goal.status === 'ACHIEVED';

    return (
      <article
        className="card interactive"
        key={goal.id}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          opacity: isArchived ? 0.75 : 1,
        }}
      >
        <div className="split">
          <span className="row-icon">
            {isAchieved ? (
              <CheckCircle2 size={19} />
            ) : isArchived ? (
              <Archive size={19} />
            ) : (
              <Target size={19} />
            )}
          </span>
          <StatusBadge status={goal.status} />
        </div>

        <div>
          <h2 style={{ margin: '0 0 5px', fontSize: 19 }}>{goal.name}</h2>
          <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <CalendarDays size={14} /> {readableDate(goal.targetDate)}
          </span>
        </div>

        <ProgressBar
          percent={progress}
          tone={isAchieved ? 'success' : isArchived ? 'warning' : 'brand'}
          label={isAchieved ? 'Target reached' : 'Saved so far'}
        />

        <div className="split" style={{ alignItems: 'flex-end' }}>
          <div>
            <small className="muted">Saved</small>
            <strong style={{ display: 'block', fontSize: 18 }}>
              <Money amount={goal.savedAmount} currency={currency} />
            </strong>
          </div>
          <div style={{ textAlign: 'right' }}>
            <small className="muted">Target</small>
            <strong style={{ display: 'block' }}>
              <Money amount={goal.targetAmount} currency={currency} />
            </strong>
          </div>
        </div>

        {isAchieved && (
          <p
            style={{
              margin: 0,
              padding: 10,
              borderRadius: 10,
              color: 'var(--success)',
              background: 'var(--success-soft)',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            <Sparkles size={15} style={{ verticalAlign: 'text-bottom' }} /> FinPilot marked this
            goal achieved automatically when contributions reached its target.
          </p>
        )}

        <div className="cluster" style={{ marginTop: 'auto' }}>
          {!isArchived && !isAchieved && (
            <button
              className="button button-primary button-small"
              onClick={() => openContribution(goal)}
            >
              <Plus size={14} /> Contribute
            </button>
          )}
          {isArchived ? (
            <button
              className="button button-secondary button-small"
              disabled={busy}
              onClick={() => void reactivateGoal(goal)}
            >
              <Undo2 size={14} /> Reactivate
            </button>
          ) : (
            <button className="button button-ghost button-small" onClick={() => openEdit(goal)}>
              <Pencil size={14} /> Edit
            </button>
          )}
          {!isArchived && (
            <button className="button button-ghost button-small" onClick={() => setArchiving(goal)}>
              <Archive size={14} /> Archive
            </button>
          )}
          <button
            className="button button-ghost button-small"
            style={{ color: 'var(--danger)' }}
            onClick={() => setDeleting(goal)}
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>
      </article>
    );
  }

  return (
    <AppShell
      title="Savings goals"
      eyebrow="My money"
      actions={
        <button className="button button-primary" onClick={openCreate}>
          <Plus size={17} /> New goal
        </button>
      }
    >
      <PageIntro>
        Turn a future expense or safety buffer into a concrete target. Contributions accumulate on
        the server, and reaching the target automatically marks the goal achieved.
      </PageIntro>

      <div className="grid grid-2" style={{ marginBottom: 22 }}>
        <section className="card stack" style={{ justifyContent: 'center' }}>
          <div>
            <p className="eyebrow">Progress at a glance</p>
            <h2 style={{ margin: '3px 0 7px' }}>Small contributions build momentum.</h2>
            <p className="muted" style={{ margin: 0 }}>
              Keep targets realistic, contribute regularly, and let completion logic record the win.
            </p>
          </div>
          <div className="grid grid-3">
            <StatCard
              label="Active"
              value={activeGoals.length}
              icon={<Target size={18} />}
              tone="brand"
            />
            <StatCard
              label="Achieved"
              value={achievedGoals.length}
              icon={<CheckCircle2 size={18} />}
              tone="positive"
            />
            <StatCard label="Archived" value={archivedGoals.length} icon={<Archive size={18} />} />
          </div>
        </section>
        <button type="button" className="card interactive add-item-card" onClick={openCreate}>
          <span className="add-item-card-icon" aria-hidden="true">
            <Plus size={30} />
          </span>
          <span className="add-item-card-copy">
            <strong>Add a savings goal</strong>
            <small>Choose a target amount and an optional deadline</small>
          </span>
        </button>
      </div>

      <AsyncBoundary
        loading={goals.loading}
        error={goals.error}
        onRetry={goals.reload}
        isEmpty={!allGoals.length}
        emptyTitle="No savings goals yet"
        emptyMessage="Create a target, then add contributions until FinPilot marks it achieved."
        emptyAction={
          <button className="button button-primary" onClick={openCreate}>
            Create first goal
          </button>
        }
      >
        {!!activeGoals.length && (
          <section>
            <SectionHeader title="In progress" description="Active goals accepting contributions" />
            <div className="record-grid">{activeGoals.map(renderGoalCard)}</div>
          </section>
        )}

        {!!achievedGoals.length && (
          <section className="section">
            <SectionHeader
              title="Achieved"
              description="Targets completed automatically through contributions"
            />
            <div className="record-grid">{achievedGoals.map(renderGoalCard)}</div>
          </section>
        )}

        {!!archivedGoals.length && (
          <section className="section">
            <SectionHeader title="Archived" description="Paused goals kept for your records" />
            <div className="record-grid">{archivedGoals.map(renderGoalCard)}</div>
          </section>
        )}
      </AsyncBoundary>

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit savings goal' : 'Create savings goal'}
        description="Saved progress is changed only through contributions, never through this form."
      >
        <form onSubmit={goalForm.handleSubmit(saveGoal)} className="stack">
          <FormError>{formError}</FormError>
          <FormField label="Goal name" required error={goalForm.formState.errors.name?.message}>
            <input
              className="input"
              placeholder="Emergency fund"
              {...goalForm.register('name', {
                required: 'Goal name is required.',
                maxLength: { value: 100, message: 'Use 100 characters or fewer.' },
              })}
            />
          </FormField>
          <div className="form-grid">
            <FormField
              label="Target amount"
              required
              error={goalForm.formState.errors.targetAmount?.message}
            >
              <Controller
                control={goalForm.control}
                name="targetAmount"
                rules={{
                  required: 'Target amount is required.',
                  pattern: {
                    value: positiveMoneyPattern,
                    message: 'Use a positive number with at most two decimals.',
                  },
                  validate: (value) =>
                    Number(value) > 0 || 'Target amount must be greater than zero.',
                }}
                render={({ field }) => <MoneyInput {...field} placeholder="10,000.00" />}
              />
            </FormField>
            <FormField
              label="Target date"
              hint="Optional deadline"
              error={goalForm.formState.errors.targetDate?.message}
            >
              <input className="input" type="date" {...goalForm.register('targetDate')} />
            </FormField>
          </div>
          {editing && (
            <p className="help-text" style={{ margin: 0 }}>
              If the saved amount already meets a lowered target, the server marks this goal
              achieved. Raising an achieved target reactivates it when more saving is needed.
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
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Create goal'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!contributing}
        onClose={() => setContributing(null)}
        title={`Contribute to ${contributing?.name ?? 'goal'}`}
        description="A contribution increases saved progress. Reaching the target auto-completes the goal."
      >
        <form onSubmit={contributionForm.handleSubmit(contribute)} className="stack">
          <FormError>{formError}</FormError>
          {contributing && (
            <div className="card" style={{ boxShadow: 'none' }}>
              <div className="split">
                <span className="muted">Current progress</span>
                <strong>
                  <Money amount={contributing.savedAmount} currency={currency} /> of{' '}
                  <Money amount={contributing.targetAmount} currency={currency} />
                </strong>
              </div>
              <ProgressBar
                percent={goalProgress(contributing)}
                showValue
                style={{ marginTop: 12 }}
              />
            </div>
          )}
          <FormField
            label="Contribution amount"
            required
            error={contributionForm.formState.errors.amount?.message}
          >
            <Controller
              control={contributionForm.control}
              name="amount"
              rules={{
                required: 'Contribution amount is required.',
                pattern: {
                  value: positiveMoneyPattern,
                  message: 'Use a positive number with at most two decimals.',
                },
                validate: (value) => Number(value) > 0 || 'Contribution must be greater than zero.',
              }}
              render={({ field }) => <MoneyInput {...field} autoFocus placeholder="500.00" />}
            />
          </FormField>
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setContributing(null)}
            >
              Cancel
            </button>
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Adding…' : 'Add contribution'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!archiving}
        title="Archive this goal?"
        message="Archived goals remain visible for your records but cannot receive contributions until reactivated."
        confirmLabel="Archive goal"
        tone="primary"
        busy={busy}
        onCancel={() => setArchiving(null)}
        onConfirm={archiveGoal}
      />

      <ConfirmDialog
        open={!!deleting}
        title="Delete this goal?"
        message="The target and its contribution progress will be permanently removed."
        confirmLabel="Delete goal"
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={removeGoal}
      />
    </AppShell>
  );
}

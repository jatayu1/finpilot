import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  CirclePause,
  CirclePlay,
  CreditCard,
  Landmark,
  Link2,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
  WalletCards,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro, SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError, FormField } from '../components/FormFeedback';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { StatCard } from '../components/StatCard';
import { StatusBadge, type StatusTone } from '../components/StatusBadge';
import { useResource } from '../hooks/useResource';
import {
  categoriesApi,
  getApiErrorMessage,
  monthlyPlansApi,
  portfolioApi,
  walletsApi,
} from '../services';
import type {
  CreateMonthlyPlanInput,
  Liability,
  LiabilityKind,
  MonthlyPlan,
  MonthlyPlanKind,
  MonthlyPlanRecordMode,
  MonthlyPlanStatus,
  MonthlyPlanType,
} from '../types';
import { fromMinorUnits, toMinorUnits } from '../utils/liabilityPayment';

const INDIA_TIME_ZONE = 'Asia/Kolkata';
const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: INDIA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function todayInIndia(now = new Date()): string {
  const parts = Object.fromEntries(
    dateFormatter
      .formatToParts(now)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const today = todayInIndia();
const currentMonth = today.slice(0, 7);
const planMonthPattern = /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/;
const positiveMoneyPattern = /^\d{1,12}(?:\.\d{1,2})?$/;

const kindLabels: Record<MonthlyPlanKind, string> = {
  SALARY: 'Salary',
  EMI: 'Loan EMI',
  SUBSCRIPTION: 'Subscription',
  BILL: 'Bill',
  OTHER: 'Other',
};

const statusLabels: Record<MonthlyPlanStatus, string> = {
  UPCOMING: 'Upcoming',
  DUE: 'Due this month',
  OVERDUE: 'Overdue',
  RECORDED: 'Recorded',
  PAUSED: 'Paused',
  ENDED: 'Ended',
  COMPLETED: 'Completed',
};

const statusTones: Record<MonthlyPlanStatus, StatusTone> = {
  UPCOMING: 'info',
  DUE: 'warning',
  OVERDUE: 'danger',
  RECORDED: 'success',
  PAUSED: 'neutral',
  ENDED: 'neutral',
  COMPLETED: 'success',
};

const liabilityKindLabels: Record<LiabilityKind, string> = {
  LOAN: 'Loan',
  CREDIT_CARD: 'Credit card',
  OTHER: 'Other debt',
};

function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(
    new Date(Number(match[1]), Number(match[2]) - 1, 1),
  );
}

function dateLabel(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function installmentTotal(amount: string, count: string): string | null {
  const units = toMinorUnits(amount);
  if (units === null || units <= 0n || !/^\d+$/.test(count)) return null;
  const installments = BigInt(count);
  if (installments <= 0n) return null;
  const total = units * installments;
  return total <= 99_999_999_999_999n ? fromMinorUnits(total) : null;
}

type PlanFormValues = {
  type: MonthlyPlanType;
  kind: MonthlyPlanKind;
  title: string;
  amount: string;
  dueDay: string;
  startMonth: string;
  endMonth: string;
  defaultWalletId: string;
  categoryId: string;
  note: string;
  isActive: boolean;
  liabilityMode: 'EXISTING' | 'CREATE';
  liabilityId: string;
  liabilityName: string;
  liabilityKind: LiabilityKind;
  remainingInstallments: string;
  useCalculatedBalance: boolean;
  outstandingBalance: string;
};

type RecordFormValues = {
  mode: MonthlyPlanRecordMode;
  amount: string;
  walletId: string;
  occurredAt: string;
  note: string;
};

function planDefaults(
  type: MonthlyPlanType = 'EXPENSE',
  kind: MonthlyPlanKind = 'SUBSCRIPTION',
): PlanFormValues {
  return {
    type,
    kind,
    title: '',
    amount: '',
    dueDay: '1',
    startMonth: currentMonth,
    endMonth: '',
    defaultWalletId: '',
    categoryId: '',
    note: '',
    isActive: true,
    liabilityMode: 'EXISTING',
    liabilityId: '',
    liabilityName: '',
    liabilityKind: 'LOAN',
    remainingInstallments: '',
    useCalculatedBalance: true,
    outstandingBalance: '',
  };
}

function MonthlyPlanCard({
  plan,
  currency,
  targeted,
  onRecord,
  onEdit,
  onToggle,
  onDelete,
}: {
  plan: MonthlyPlan;
  currency: string;
  targeted: boolean;
  onRecord: (plan: MonthlyPlan, mode?: MonthlyPlanRecordMode) => void;
  onEdit: (plan: MonthlyPlan) => void;
  onToggle: (plan: MonthlyPlan) => void;
  onDelete: (plan: MonthlyPlan) => void;
}) {
  const isIncome = plan.type === 'INCOME';
  const Icon = plan.kind === 'EMI' ? Landmark : isIncome ? ArrowDownLeft : ReceiptText;
  const planMonth = plan.monthState.month;
  const canRecord =
    plan.isActive &&
    planMonth <= currentMonth &&
    planMonth >= plan.startMonth &&
    (!plan.endMonth || planMonth <= plan.endMonth) &&
    plan.monthState.status !== 'COMPLETED';
  const scheduledDone = plan.monthState.remainingAmount === '0.00';

  return (
    <article
      id={`monthly-plan-${plan.id}`}
      className={`card monthly-plan-card${isIncome ? ' is-income' : ' is-expense'}${
        targeted ? ' is-targeted' : ''
      }`}
    >
      <div className="monthly-plan-card-header">
        <span className="monthly-plan-kind-icon" aria-hidden="true">
          <Icon size={19} />
        </span>
        <div>
          <span className="monthly-plan-kind-label">{kindLabels[plan.kind]}</span>
          <h3>{plan.title}</h3>
        </div>
        <StatusBadge
          status={plan.monthState.status}
          label={statusLabels[plan.monthState.status]}
          tone={statusTones[plan.monthState.status]}
        />
      </div>

      <div className="monthly-plan-amount-row">
        <div>
          <span>Expected each month</span>
          <strong className={isIncome ? 'money-positive' : 'money-negative'}>
            {isIncome ? '+' : '−'}
            <Money amount={plan.amount} currency={currency} />
          </strong>
        </div>
        <div>
          <span>Due</span>
          <strong>{dateLabel(plan.monthState.dueOn)}</strong>
        </div>
      </div>

      <div className="monthly-plan-details">
        <span>
          <WalletCards size={14} aria-hidden="true" />
          {plan.defaultWallet?.name ?? 'Choose account when recording'}
        </span>
        <span>
          <CreditCard size={14} aria-hidden="true" />
          {plan.category?.name ?? 'No category'}
        </span>
        {plan.liability && (
          <Link to={`/portfolio?liability=${plan.liability.id}`}>
            <Link2 size={14} aria-hidden="true" />
            {plan.liability.name} · <Money amount={plan.liability.balance} currency={currency} />{' '}
            outstanding
          </Link>
        )}
      </div>

      {plan.monthState.recordedAmount !== '0.00' && (
        <p className="monthly-plan-recorded-copy">
          Recorded for {monthLabel(plan.monthState.month)}:{' '}
          <strong>
            <Money amount={plan.monthState.recordedAmount} currency={currency} />
          </strong>
          {plan.monthState.remainingAmount !== '0.00' && (
            <>
              {' · '}
              <Money amount={plan.monthState.remainingAmount} currency={currency} /> remaining
            </>
          )}
        </p>
      )}

      {plan.note && <p className="monthly-plan-note">{plan.note}</p>}

      <div className="monthly-plan-card-actions">
        {canRecord && (
          <button
            type="button"
            className="button button-primary button-small"
            onClick={() => onRecord(plan, scheduledDone ? 'CUSTOM' : 'SCHEDULED')}
          >
            <ReceiptText size={15} />
            {scheduledDone
              ? `Record another ${isIncome ? 'income' : 'payment'}`
              : plan.kind === 'EMI'
                ? 'Record EMI'
                : `Record ${isIncome ? 'income' : 'expense'}`}
          </button>
        )}
        {canRecord && plan.kind === 'EMI' && plan.liability?.balance !== '0.00' && (
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => onRecord(plan, 'FULL')}
          >
            Pay in full
          </button>
        )}
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={() => onEdit(plan)}
          aria-label={`Edit ${plan.title}`}
        >
          <Pencil size={14} /> Edit
        </button>
      </div>

      <div className="monthly-plan-manage-row">
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={() => onToggle(plan)}
        >
          {plan.isActive ? <CirclePause size={14} /> : <CirclePlay size={14} />}
          {plan.isActive ? 'Pause' : 'Resume'}
        </button>
        <button
          type="button"
          className="button button-ghost button-small portfolio-delete-button"
          onClick={() => onDelete(plan)}
        >
          <Trash2 size={14} /> Delete
        </button>
      </div>
    </article>
  );
}

export default function MonthlyPlanPage() {
  const [searchParams] = useSearchParams();
  const targetLiabilityId = searchParams.get('liability');
  const requestedMonth = searchParams.get('month');
  const [selectedMonth, setSelectedMonth] = useState(
    requestedMonth && planMonthPattern.test(requestedMonth) ? requestedMonth : currentMonth,
  );
  const plans = useResource(() => monthlyPlansApi.getMonthlyPlans(selectedMonth), [selectedMonth]);
  const wallets = useResource(() => walletsApi.listWallets(), []);
  const categories = useResource(() => categoriesApi.listCategories(), []);
  const liabilities = useResource(() => portfolioApi.listLiabilities(), []);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<MonthlyPlan | null>(null);
  const [deleting, setDeleting] = useState<MonthlyPlan | null>(null);
  const [recording, setRecording] = useState<MonthlyPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const handledTargetRef = useRef<string | null>(null);

  const planForm = useForm<PlanFormValues>({
    defaultValues: planDefaults(),
    shouldUnregister: true,
  });
  const selectedType = useWatch({ control: planForm.control, name: 'type' }) ?? 'EXPENSE';
  const selectedKind = useWatch({ control: planForm.control, name: 'kind' }) ?? 'SUBSCRIPTION';
  const liabilityMode =
    useWatch({ control: planForm.control, name: 'liabilityMode' }) ?? 'EXISTING';
  const planAmount = useWatch({ control: planForm.control, name: 'amount' }) ?? '';
  const installmentCount =
    useWatch({ control: planForm.control, name: 'remainingInstallments' }) ?? '';
  const useCalculatedBalance =
    useWatch({ control: planForm.control, name: 'useCalculatedBalance' }) ?? true;
  const calculatedBalance = installmentTotal(planAmount, installmentCount);

  const recordForm = useForm<RecordFormValues>({
    defaultValues: {
      mode: 'SCHEDULED',
      amount: '',
      walletId: '',
      occurredAt: today,
      note: '',
    },
  });
  const recordMode = useWatch({ control: recordForm.control, name: 'mode' }) ?? 'SCHEDULED';
  const customRecordAmount = useWatch({ control: recordForm.control, name: 'amount' }) ?? '';

  const eligibleWallets = useMemo(
    () =>
      (wallets.data?.data ?? []).filter(
        (wallet) =>
          wallet.currency.trim().toUpperCase() ===
          (plans.data?.currency ?? 'INR').trim().toUpperCase(),
      ),
    [plans.data?.currency, wallets.data?.data],
  );
  const visibleCategories = useMemo(
    () => (categories.data?.data ?? []).filter((category) => category.kind === selectedType),
    [categories.data?.data, selectedType],
  );
  const incomePlans = plans.data?.plans.filter((plan) => plan.type === 'INCOME') ?? [];
  const expensePlans = plans.data?.plans.filter((plan) => plan.type === 'EXPENSE') ?? [];
  const currency = plans.data?.currency ?? 'INR';
  const linkableLiabilities = useMemo(() => {
    const alreadyLinked = new Set(
      (plans.data?.plans ?? [])
        .filter((plan) => plan.kind === 'EMI' && plan.liabilityId)
        .map((plan) => plan.liabilityId),
    );
    return (liabilities.data?.data ?? []).filter(
      (liability) =>
        (toMinorUnits(liability.balance) ?? 0n) > 0n && !alreadyLinked.has(liability.id),
    );
  }, [liabilities.data?.data, plans.data?.plans]);

  function openCreate(
    type: MonthlyPlanType = 'EXPENSE',
    kind: MonthlyPlanKind = type === 'INCOME' ? 'SALARY' : 'SUBSCRIPTION',
    liability?: Liability,
  ) {
    setEditing(null);
    setFormError(null);
    planForm.reset({
      ...planDefaults(type, kind),
      startMonth: selectedMonth,
      liabilityMode: 'EXISTING',
      liabilityId: liability?.id ?? '',
      title: liability ? `${liability.name} EMI` : '',
      amount: liability?.monthlyPayment ?? '',
      dueDay: String(liability?.monthlyPaymentDueDay ?? 1),
    });
    setEditorOpen(true);
  }

  useEffect(() => {
    if (!targetLiabilityId || handledTargetRef.current === targetLiabilityId || plans.loading) {
      return;
    }
    handledTargetRef.current = targetLiabilityId;
    const linked = plans.data?.plans.find((plan) => plan.liabilityId === targetLiabilityId);
    if (linked) {
      window.setTimeout(() => {
        document.getElementById(`monthly-plan-${linked.id}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 0);
    }
  }, [plans.data?.plans, plans.loading, targetLiabilityId]);

  function openEdit(plan: MonthlyPlan) {
    setEditing(plan);
    setFormError(null);
    planForm.reset({
      ...planDefaults(plan.type, plan.kind),
      type: plan.type,
      kind: plan.kind,
      title: plan.title,
      amount: plan.amount,
      dueDay: String(plan.dueDay),
      startMonth: plan.startMonth,
      endMonth: plan.endMonth ?? '',
      defaultWalletId: plan.defaultWalletId ?? '',
      categoryId: plan.categoryId ?? '',
      note: plan.note ?? '',
      isActive: plan.isActive,
      liabilityMode: 'EXISTING',
      liabilityId: plan.liabilityId ?? '',
    });
    setEditorOpen(true);
  }

  async function savePlan(values: PlanFormValues) {
    setBusy(true);
    setFormError(null);
    try {
      const common = {
        title: values.title.trim(),
        amount: values.amount,
        dueDay: Number(values.dueDay),
        startMonth: values.startMonth,
        endMonth: values.endMonth || null,
        isActive: values.isActive,
        defaultWalletId: values.defaultWalletId || null,
        categoryId: values.categoryId || null,
        note: values.note.trim() || null,
      };
      if (editing) {
        await monthlyPlansApi.updateMonthlyPlan(editing.id, common);
      } else {
        const input: CreateMonthlyPlanInput = {
          ...common,
          type: values.kind === 'EMI' ? 'EXPENSE' : values.type,
          kind: values.kind,
        };
        if (values.kind === 'EMI') {
          input.liabilityMode = values.liabilityMode;
          if (values.liabilityMode === 'EXISTING') {
            input.liabilityId = values.liabilityId;
          } else {
            input.liabilityName = values.liabilityName.trim();
            input.liabilityKind = values.liabilityKind;
            input.remainingInstallments = Number(values.remainingInstallments);
            input.outstandingBalance = values.useCalculatedBalance
              ? (calculatedBalance ?? undefined)
              : values.outstandingBalance;
          }
        }
        await monthlyPlansApi.createMonthlyPlan(input);
      }
      toast.success(editing ? 'Monthly item updated.' : 'Monthly item created.');
      setEditorOpen(false);
      setEditing(null);
      await Promise.all([plans.reload(), liabilities.reload()]);
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function togglePlan(plan: MonthlyPlan) {
    setBusy(true);
    try {
      await monthlyPlansApi.updateMonthlyPlan(plan.id, { isActive: !plan.isActive });
      toast.success(plan.isActive ? 'Monthly item paused.' : 'Monthly item resumed.');
      await plans.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function deletePlan() {
    if (!deleting) return;
    setBusy(true);
    try {
      await monthlyPlansApi.deleteMonthlyPlan(deleting.id);
      toast.success('Monthly item deleted. Past transactions were kept.');
      setDeleting(null);
      await Promise.all([plans.reload(), liabilities.reload()]);
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function openRecord(plan: MonthlyPlan, mode: MonthlyPlanRecordMode = 'SCHEDULED') {
    setRecording(plan);
    setFormError(null);
    recordForm.reset({
      mode,
      amount: '',
      walletId: plan.defaultWalletId ?? eligibleWallets[0]?.id ?? '',
      occurredAt: today,
      note: '',
    });
  }

  async function recordPlan(values: RecordFormValues) {
    if (!recording) return;
    setBusy(true);
    setFormError(null);
    try {
      await monthlyPlansApi.recordMonthlyPlan(recording.id, {
        mode: values.mode,
        amount: values.mode === 'CUSTOM' ? values.amount : undefined,
        walletId: values.walletId,
        scheduleMonth: selectedMonth,
        occurredAt: values.occurredAt,
        note: values.note.trim() || null,
      });
      toast.success(
        recording.kind === 'EMI'
          ? 'EMI recorded; the account and liability were updated.'
          : `${recording.type === 'INCOME' ? 'Income' : 'Expense'} recorded.`,
      );
      setRecording(null);
      await Promise.all([plans.reload(), liabilities.reload(), wallets.reload()]);
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const selectedRecordAmount = recording
    ? recordMode === 'FULL'
      ? (recording.liability?.balance ?? '0.00')
      : recordMode === 'CUSTOM'
        ? customRecordAmount || '0.00'
        : recording.monthState.remainingAmount
    : '0.00';

  const linkedTarget = targetLiabilityId
    ? plans.data?.plans.find((plan) => plan.liabilityId === targetLiabilityId)
    : null;

  return (
    <AppShell
      title="Monthly income & expenses"
      eyebrow="My money"
      actions={
        <button className="button button-primary" onClick={() => openCreate()}>
          <Plus size={17} /> Add monthly item
        </button>
      }
    >
      <PageIntro>
        Plan recurring salary, bills, subscriptions, and loan EMIs here. These are expected amounts;
        an account changes only after you record what actually happened.
      </PageIntro>

      <div className="monthly-plan-toolbar">
        <label htmlFor="monthly-plan-month">Viewing month</label>
        <input
          id="monthly-plan-month"
          className="input"
          type="month"
          value={selectedMonth}
          onChange={(event) => setSelectedMonth(event.target.value || currentMonth)}
        />
        <span>
          <CalendarClock size={16} aria-hidden="true" />
          Plans do not post silently in the background.
        </span>
      </div>

      <AsyncBoundary loading={plans.loading} error={plans.error} onRetry={plans.reload}>
        {plans.data && (
          <>
            <section className="monthly-plan-summary" aria-label="Monthly plan summary">
              <StatCard
                label="Expected income"
                value={<Money amount={plans.data.summary.expectedIncome} currency={currency} />}
                supportingText={monthLabel(selectedMonth)}
                icon={<ArrowDownLeft size={18} />}
                tone="positive"
              />
              <StatCard
                label="Expected expenses"
                value={<Money amount={plans.data.summary.expectedExpense} currency={currency} />}
                supportingText="Bills, subscriptions, and EMIs"
                icon={<ArrowUpRight size={18} />}
                tone="negative"
              />
              <StatCard
                label="Expected remainder"
                value={<Money amount={plans.data.summary.expectedRemainder} currency={currency} />}
                supportingText="Expected income minus expected expenses"
                icon={<WalletCards size={18} />}
                tone={plans.data.summary.expectedRemainder.startsWith('-') ? 'negative' : 'brand'}
              />
              <StatCard
                label="Month status"
                value={`${plans.data.summary.recordedCount} recorded`}
                supportingText={`${plans.data.summary.dueCount} due · ${plans.data.summary.activeCount} active`}
                icon={<CalendarDays size={18} />}
              />
            </section>

            {targetLiabilityId && !linkedTarget && !liabilities.loading && !editorOpen && (
              <div className="monthly-plan-link-notice" role="note">
                <Link2 size={18} aria-hidden="true" />
                <span>This liability does not have a monthly EMI yet.</span>
                <button
                  type="button"
                  className="button button-primary button-small"
                  onClick={() => {
                    const liability = liabilities.data?.data.find(
                      (item) => item.id === targetLiabilityId,
                    );
                    if (liability) openCreate('EXPENSE', 'EMI', liability);
                  }}
                >
                  Create linked EMI
                </button>
              </div>
            )}

            <section className="monthly-plan-section">
              <SectionHeader
                title="Monthly income"
                description="Salary and other income you expect to receive each month."
              />
              <div className="monthly-plan-grid">
                {incomePlans.map((plan) => (
                  <MonthlyPlanCard
                    key={plan.id}
                    plan={plan}
                    currency={currency}
                    targeted={Boolean(targetLiabilityId && plan.liabilityId === targetLiabilityId)}
                    onRecord={openRecord}
                    onEdit={openEdit}
                    onToggle={togglePlan}
                    onDelete={setDeleting}
                  />
                ))}
                <button
                  type="button"
                  className="card interactive add-item-card monthly-plan-add-card"
                  onClick={() => openCreate('INCOME', 'SALARY')}
                >
                  <span className="add-item-card-icon" aria-hidden="true">
                    <Plus size={28} />
                  </span>
                  <span className="add-item-card-copy">
                    <strong>Add monthly income</strong>
                    <small>Salary, allowance, rent, or another regular credit</small>
                  </span>
                </button>
              </div>
            </section>

            <section className="monthly-plan-section">
              <SectionHeader
                title="Monthly expenses"
                description="Subscriptions, bills, and EMIs. An EMI can create or link a liability."
              />
              <div className="monthly-plan-grid">
                {expensePlans.map((plan) => (
                  <MonthlyPlanCard
                    key={plan.id}
                    plan={plan}
                    currency={currency}
                    targeted={Boolean(targetLiabilityId && plan.liabilityId === targetLiabilityId)}
                    onRecord={openRecord}
                    onEdit={openEdit}
                    onToggle={togglePlan}
                    onDelete={setDeleting}
                  />
                ))}
                <button
                  type="button"
                  className="card interactive add-item-card monthly-plan-add-card"
                  onClick={() => openCreate('EXPENSE', 'SUBSCRIPTION')}
                >
                  <span className="add-item-card-icon" aria-hidden="true">
                    <Plus size={28} />
                  </span>
                  <span className="add-item-card-copy">
                    <strong>Add monthly expense</strong>
                    <small>Create a subscription, bill, EMI, or other regular debit</small>
                  </span>
                </button>
              </div>
            </section>
          </>
        )}
      </AsyncBoundary>

      <Modal
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        title={editing ? 'Edit monthly item' : 'Add monthly item'}
        description="Saving a plan does not create a transaction or change an account."
        size="lg"
      >
        <form className="stack" onSubmit={planForm.handleSubmit(savePlan)}>
          <FormError>{formError}</FormError>

          {!editing && (
            <div className="form-grid">
              <FormField label="Money direction" htmlFor="monthly-plan-type" required>
                <select
                  id="monthly-plan-type"
                  className="select"
                  {...planForm.register('type', {
                    onChange: (event) => {
                      const value = event.target.value as MonthlyPlanType;
                      planForm.setValue('kind', value === 'INCOME' ? 'SALARY' : 'SUBSCRIPTION');
                      planForm.setValue('categoryId', '');
                    },
                  })}
                >
                  <option value="INCOME">Monthly income</option>
                  <option value="EXPENSE">Monthly expense</option>
                </select>
              </FormField>
              <FormField label="Kind" htmlFor="monthly-plan-kind" required>
                <select id="monthly-plan-kind" className="select" {...planForm.register('kind')}>
                  {selectedType === 'INCOME' ? (
                    <>
                      <option value="SALARY">Salary</option>
                      <option value="OTHER">Other income</option>
                    </>
                  ) : (
                    <>
                      <option value="SUBSCRIPTION">Subscription</option>
                      <option value="BILL">Bill</option>
                      <option value="EMI">Loan EMI</option>
                      <option value="OTHER">Other expense</option>
                    </>
                  )}
                </select>
              </FormField>
            </div>
          )}

          <div className="form-grid">
            <FormField
              label="Title"
              htmlFor="monthly-plan-title"
              required
              error={planForm.formState.errors.title?.message}
            >
              <input
                id="monthly-plan-title"
                className="input"
                placeholder={selectedKind === 'EMI' ? 'Education loan EMI' : 'Monthly salary'}
                maxLength={120}
                {...planForm.register('title', {
                  required: 'Title is required.',
                  validate: (value) => value.trim().length > 0 || 'Title is required.',
                })}
              />
            </FormField>
            <FormField
              label="Expected monthly amount"
              htmlFor="monthly-plan-amount"
              required
              error={planForm.formState.errors.amount?.message}
            >
              <input
                id="monthly-plan-amount"
                className="input"
                inputMode="decimal"
                placeholder="0.00"
                {...planForm.register('amount', {
                  required: 'Amount is required.',
                  pattern: {
                    value: positiveMoneyPattern,
                    message: 'Use a positive amount with at most two decimals.',
                  },
                  validate: (value) =>
                    (toMinorUnits(value) ?? 0n) > 0n || 'Amount must be greater than zero.',
                })}
              />
            </FormField>
          </div>

          <div className="form-grid form-grid-3">
            <FormField
              label="Due day"
              htmlFor="monthly-plan-due-day"
              required
              hint="For shorter months, the server uses the month's final day."
              error={planForm.formState.errors.dueDay?.message}
            >
              <input
                id="monthly-plan-due-day"
                className="input"
                type="number"
                min={1}
                max={31}
                {...planForm.register('dueDay', {
                  required: 'Due day is required.',
                  validate: (value) => {
                    const day = Number(value);
                    return (
                      (Number.isInteger(day) && day >= 1 && day <= 31) ||
                      'Choose a day from 1 to 31.'
                    );
                  },
                })}
              />
            </FormField>
            <FormField
              label="Starts"
              htmlFor="monthly-plan-start"
              required
              error={planForm.formState.errors.startMonth?.message}
            >
              <input
                id="monthly-plan-start"
                className="input"
                type="month"
                {...planForm.register('startMonth', { required: 'Start month is required.' })}
              />
            </FormField>
            <FormField
              label="Ends"
              htmlFor="monthly-plan-end"
              hint="Optional"
              error={planForm.formState.errors.endMonth?.message}
            >
              <input
                id="monthly-plan-end"
                className="input"
                type="month"
                {...planForm.register('endMonth', {
                  validate: (value, values) =>
                    !value ||
                    value >= values.startMonth ||
                    'End month cannot be before start month.',
                })}
              />
            </FormField>
          </div>

          {selectedKind === 'EMI' && !editing && (
            <fieldset className="monthly-plan-link-fieldset">
              <legend>Connect this EMI to a liability</legend>
              <p>The EMI is the monthly expense. The liability is the total amount still owed.</p>
              <div className="monthly-plan-radio-row">
                <label>
                  <input type="radio" value="EXISTING" {...planForm.register('liabilityMode')} />
                  Link an existing liability
                </label>
                <label>
                  <input type="radio" value="CREATE" {...planForm.register('liabilityMode')} />
                  Create a liability
                </label>
              </div>

              {liabilityMode === 'EXISTING' ? (
                <FormField
                  label="Liability"
                  htmlFor="monthly-plan-liability"
                  required
                  hint={
                    !liabilities.loading && !linkableLiabilities.length
                      ? 'There is no unpaid, unlinked liability. Choose “Create a liability” above or add one from Portfolio.'
                      : 'Only unpaid liabilities without another EMI plan are shown.'
                  }
                  error={planForm.formState.errors.liabilityId?.message}
                >
                  <select
                    id="monthly-plan-liability"
                    className="select"
                    {...planForm.register('liabilityId', {
                      required: 'Choose the liability this EMI pays.',
                    })}
                  >
                    <option value="">Choose a liability</option>
                    {linkableLiabilities.map((liability) => (
                      <option key={liability.id} value={liability.id}>
                        {liability.name} · {liabilityKindLabels[liability.kind]} ·{' '}
                        {liability.balance} {currency}
                      </option>
                    ))}
                  </select>
                </FormField>
              ) : (
                <>
                  <div className="form-grid">
                    <FormField
                      label="Liability name"
                      htmlFor="monthly-plan-liability-name"
                      required
                      error={planForm.formState.errors.liabilityName?.message}
                    >
                      <input
                        id="monthly-plan-liability-name"
                        className="input"
                        maxLength={100}
                        placeholder="Education loan"
                        {...planForm.register('liabilityName', {
                          required: 'Liability name is required.',
                          validate: (value) =>
                            value.trim().length > 0 || 'Liability name is required.',
                        })}
                      />
                    </FormField>
                    <FormField
                      label="Liability kind"
                      htmlFor="monthly-plan-liability-kind"
                      required
                    >
                      <select
                        id="monthly-plan-liability-kind"
                        className="select"
                        {...planForm.register('liabilityKind')}
                      >
                        <option value="LOAN">Loan</option>
                        <option value="CREDIT_CARD">Credit card</option>
                        <option value="OTHER">Other debt</option>
                      </select>
                    </FormField>
                  </div>
                  <FormField
                    label="EMIs remaining"
                    htmlFor="monthly-plan-installments"
                    required
                    hint="Used to calculate the starting liability when no separate outstanding balance is supplied."
                    error={planForm.formState.errors.remainingInstallments?.message}
                  >
                    <input
                      id="monthly-plan-installments"
                      className="input"
                      type="number"
                      min={1}
                      max={1200}
                      {...planForm.register('remainingInstallments', {
                        required: 'Number of remaining EMIs is required.',
                        validate: (value) => {
                          const count = Number(value);
                          return (
                            (Number.isInteger(count) && count >= 1 && count <= 1200) ||
                            'Use a whole number from 1 to 1,200.'
                          );
                        },
                      })}
                    />
                  </FormField>
                  <label className="monthly-plan-check-row">
                    <input type="checkbox" {...planForm.register('useCalculatedBalance')} />
                    <span>
                      Calculate the liability as monthly EMI × EMIs remaining
                      {calculatedBalance && (
                        <strong>
                          {' '}
                          = <Money amount={calculatedBalance} currency={currency} />
                        </strong>
                      )}
                    </span>
                  </label>
                  {!useCalculatedBalance && (
                    <FormField
                      label="Current outstanding balance"
                      htmlFor="monthly-plan-outstanding"
                      required
                      hint="Use the lender's current balance when it differs from the remaining EMI total."
                      error={planForm.formState.errors.outstandingBalance?.message}
                    >
                      <input
                        id="monthly-plan-outstanding"
                        className="input"
                        inputMode="decimal"
                        {...planForm.register('outstandingBalance', {
                          required: 'Outstanding balance is required.',
                          pattern: {
                            value: positiveMoneyPattern,
                            message: 'Use a positive amount with at most two decimals.',
                          },
                        })}
                      />
                    </FormField>
                  )}
                  {useCalculatedBalance && installmentCount && !calculatedBalance && (
                    <FormError>
                      Enter a valid EMI and installment count whose total fits the supported range.
                    </FormError>
                  )}
                </>
              )}
            </fieldset>
          )}

          <div className="form-grid">
            <FormField label="Preferred account" htmlFor="monthly-plan-wallet" hint="Optional">
              <select
                id="monthly-plan-wallet"
                className="select"
                {...planForm.register('defaultWalletId')}
              >
                <option value="">Choose when recording</option>
                {eligibleWallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {wallet.name} · {wallet.balance} {wallet.currency}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Category" htmlFor="monthly-plan-category" hint="Optional">
              <select
                id="monthly-plan-category"
                className="select"
                {...planForm.register('categoryId')}
              >
                <option value="">No category</option>
                {visibleCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <FormField label="Note" htmlFor="monthly-plan-note" hint="Optional">
            <textarea
              id="monthly-plan-note"
              className="textarea"
              maxLength={1000}
              placeholder="Contract, lender, subscription, or other helpful context"
              {...planForm.register('note')}
            />
          </FormField>

          <label className="monthly-plan-check-row">
            <input type="checkbox" {...planForm.register('isActive')} />
            <span>Active in the monthly plan</span>
          </label>

          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => setEditorOpen(false)}
            >
              Cancel
            </button>
            <button
              className="button button-primary"
              disabled={
                busy ||
                (!editing &&
                  selectedKind === 'EMI' &&
                  useCalculatedBalance &&
                  liabilityMode === 'CREATE' &&
                  !calculatedBalance)
              }
            >
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Add monthly item'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(recording)}
        onClose={() => setRecording(null)}
        title={recording ? `Record · ${recording.title}` : 'Record monthly item'}
        description="This creates an actual transaction and changes the selected account."
      >
        {recording && (
          <form className="stack" onSubmit={recordForm.handleSubmit(recordPlan)}>
            <FormError>{formError}</FormError>
            <div className="monthly-plan-record-summary">
              <span className="row-icon" aria-hidden="true">
                {recording.kind === 'EMI' ? <Landmark size={18} /> : <ReceiptText size={18} />}
              </span>
              <div>
                <small>{recordMode.replaceAll('_', ' ').toLowerCase()} amount</small>
                <strong>
                  <Money amount={selectedRecordAmount} currency={currency} />
                </strong>
              </div>
              {recording.liability && (
                <div>
                  <small>Liability before payment</small>
                  <strong>
                    <Money amount={recording.liability.balance} currency={currency} />
                  </strong>
                </div>
              )}
            </div>

            <FormField label="How much to record" htmlFor="monthly-record-mode" required>
              <select id="monthly-record-mode" className="select" {...recordForm.register('mode')}>
                <option
                  value="SCHEDULED"
                  disabled={recording.monthState.remainingAmount === '0.00'}
                >
                  Remaining planned amount ({recording.monthState.remainingAmount} {currency})
                </option>
                <option value="CUSTOM">Different amount</option>
                {recording.kind === 'EMI' && <option value="FULL">Pay liability in full</option>}
              </select>
            </FormField>

            {recordMode === 'CUSTOM' && (
              <FormField
                label="Amount"
                htmlFor="monthly-record-amount"
                required
                error={recordForm.formState.errors.amount?.message}
              >
                <input
                  id="monthly-record-amount"
                  className="input"
                  inputMode="decimal"
                  {...recordForm.register('amount', {
                    required: 'Amount is required.',
                    pattern: {
                      value: positiveMoneyPattern,
                      message: 'Use a positive amount with at most two decimals.',
                    },
                    validate: (value) =>
                      (toMinorUnits(value) ?? 0n) > 0n || 'Amount must be greater than zero.',
                  })}
                />
              </FormField>
            )}

            <FormField
              label="Account"
              htmlFor="monthly-record-wallet"
              required
              error={recordForm.formState.errors.walletId?.message}
            >
              <select
                id="monthly-record-wallet"
                className="select"
                {...recordForm.register('walletId', { required: 'Choose an account.' })}
              >
                <option value="">Choose an account</option>
                {eligibleWallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {wallet.name} · {wallet.balance} {wallet.currency}
                  </option>
                ))}
              </select>
            </FormField>

            {!eligibleWallets.length && (
              <div className="monthly-plan-link-notice" role="note">
                <WalletCards size={18} aria-hidden="true" />
                <span>Create a {currency} account before recording this item.</span>
                <Link className="button button-secondary button-small" to="/accounts">
                  Manage accounts
                </Link>
              </div>
            )}

            <div className="form-grid">
              <FormField
                label="Plan month"
                htmlFor="monthly-record-schedule-month"
                hint="Change the Viewing month on the page before opening this form"
              >
                <input
                  id="monthly-record-schedule-month"
                  className="input"
                  value={monthLabel(selectedMonth)}
                  readOnly
                />
              </FormField>
              <FormField
                label="Actual date"
                htmlFor="monthly-record-date"
                required
                hint="When the money actually moved"
              >
                <input
                  id="monthly-record-date"
                  className="input"
                  type="date"
                  max={today}
                  {...recordForm.register('occurredAt', { required: true })}
                />
              </FormField>
            </div>

            <FormField label="Transaction note" htmlFor="monthly-record-note" hint="Optional">
              <textarea
                id="monthly-record-note"
                className="textarea"
                maxLength={1000}
                placeholder="Reference, payslip month, or payment note"
                {...recordForm.register('note')}
              />
            </FormField>

            <div className="monthly-plan-record-effect" role="note">
              {recording.type === 'INCOME'
                ? 'Recording this adds the amount to the selected account and creates an income transaction.'
                : recording.kind === 'EMI'
                  ? 'Recording this subtracts from the account, lowers the linked liability, and creates one expense transaction atomically. FinPilot does not send money to the lender.'
                  : 'Recording this subtracts the amount from the selected account and creates an expense transaction.'}
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => setRecording(null)}
              >
                Cancel
              </button>
              <button className="button button-primary" disabled={busy || !eligibleWallets.length}>
                {busy ? 'Recording…' : 'Record transaction'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete monthly item?"
        message={
          deleting?.kind === 'EMI'
            ? 'The liability and past transactions stay. Its linked monthly EMI setting is removed.'
            : 'Past transactions stay in the ledger. Only this monthly plan is removed.'
        }
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={deletePlan}
      />
    </AppShell>
  );
}

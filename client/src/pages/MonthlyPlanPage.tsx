import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CirclePause,
  CirclePlay,
  CreditCard,
  Landmark,
  Link2,
  ListChecks,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Trash2,
  WalletCards,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro, SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { CategoryCombobox } from '../components/CategoryCombobox';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError, FormField } from '../components/FormFeedback';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { MoneyInput } from '../components/MoneyInput';
import {
  PortfolioKindCombobox,
  type PortfolioBuiltInKind,
} from '../components/PortfolioKindCombobox';
import { RecordHistoryModal } from '../components/RecordHistoryModal';
import { SearchableSelect, type SearchableSelectOption } from '../components/SearchableSelect';
import { StatCard } from '../components/StatCard';
import { StatusBadge, type StatusTone } from '../components/StatusBadge';
import { useResource } from '../hooks/useResource';
import { useCategoryOptions } from '../hooks/useCategoryOptions';
import { usePortfolioKindOptions } from '../hooks/usePortfolioKindOptions';
import { getApiErrorMessage, monthlyPlansApi, portfolioApi, walletsApi } from '../services';
import type {
  CreateMonthlyPlanInput,
  FinancialRecordSummary,
  Liability,
  LiabilityKind,
  MonthlyPlan,
  MonthlyPlanKind,
  MonthlyPlanRecordMode,
  MonthlyPlanSnapshot,
  MonthlyPlanStatus,
  MonthlyPlanType,
  UpdateCategoryInput,
  Wallet,
} from '../types';
import { fromMinorUnits, toMinorUnits } from '../utils/liabilityPayment';
import styles from './MonthlyPlanPage.module.css';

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

const planMonthPattern = /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/;
const positiveMoneyPattern = /^\d{1,12}(?:\.\d{1,2})?$/;
const MAX_BATCH_ITEMS = 50;

function currentMonthInIndia(now = new Date()): string {
  return todayInIndia(now).slice(0, 7);
}

type MonthlyPlanFilter = 'all' | 'due' | 'overdue' | 'unrecorded' | 'paused';

type BatchDraftItem = {
  planId: string;
  selected: boolean;
  walletId: string;
  expectedRemainingAmount: string;
};

const monthlyPlanFilters: Array<{ value: MonthlyPlanFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'due', label: 'Due' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'unrecorded', label: 'Unrecorded' },
  { value: 'paused', label: 'Paused' },
];

function isMonthlyPlanFilter(value: string | null): value is MonthlyPlanFilter {
  return monthlyPlanFilters.some((filter) => filter.value === value);
}

function adjacentPlanMonth(month: string, offset: -1 | 1): string | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const absoluteMonth = Number(match[1]) * 12 + Number(match[2]) - 1 + offset;
  const year = Math.floor(absoluteMonth / 12);
  const monthNumber = (absoluteMonth % 12) + 1;
  if (year < 1 || year > 9999) return null;
  return `${year.toString().padStart(4, '0')}-${monthNumber.toString().padStart(2, '0')}`;
}

function canRecordPlan(plan: MonthlyPlan): boolean {
  const planMonth = plan.monthState.month;
  return (
    plan.isActive &&
    planMonth <= currentMonthInIndia() &&
    planMonth >= plan.startMonth &&
    (!plan.endMonth || planMonth <= plan.endMonth) &&
    plan.monthState.status !== 'COMPLETED'
  );
}

function isArchivedLoanPlan(plan: MonthlyPlan): boolean {
  if (plan.kind !== 'EMI' || !plan.liability) return false;
  return toMinorUnits(plan.liability.balance) === 0n;
}

function isProjectedCompletedLoanPlan(plan: MonthlyPlan): boolean {
  return plan.kind === 'EMI' && plan.monthState.status === 'COMPLETED' && !isArchivedLoanPlan(plan);
}

function isDueBatchCandidate(plan: MonthlyPlan): boolean {
  return (
    (plan.monthState.status === 'DUE' || plan.monthState.status === 'OVERDUE') &&
    canRecordPlan(plan) &&
    plan.monthState.remainingAmount !== '0.00'
  );
}

function walletsForCurrency(wallets: Wallet[], currency: string): Wallet[] {
  const normalizedCurrency = currency.trim().toUpperCase();
  return wallets.filter((wallet) => wallet.currency.trim().toUpperCase() === normalizedCurrency);
}

function createBatchDraftItems(
  candidates: MonthlyPlan[],
  eligibleWallets: Wallet[],
): BatchDraftItem[] {
  const firstWalletId = eligibleWallets[0]?.id ?? '';
  return candidates.slice(0, MAX_BATCH_ITEMS).map((plan) => {
    const defaultWalletIsEligible = eligibleWallets.some(
      (wallet) => wallet.id === plan.defaultWalletId,
    );
    const walletId = defaultWalletIsEligible ? plan.defaultWalletId! : firstWalletId;
    return {
      planId: plan.id,
      selected: Boolean(walletId),
      walletId,
      expectedRemainingAmount: plan.monthState.remainingAmount,
    };
  });
}

function batchTotal(
  rows: Array<{ item: BatchDraftItem; plan: MonthlyPlan }>,
  type: MonthlyPlanType,
): string | null {
  let total = 0n;
  for (const { item, plan } of rows) {
    if (plan.type !== type) continue;
    const amount = toMinorUnits(item.expectedRemainingAmount);
    if (amount === null || amount <= 0n) return null;
    total += amount;
  }
  return fromMinorUnits(total);
}

function matchesPlanFilter(plan: MonthlyPlan, filter: MonthlyPlanFilter): boolean {
  switch (filter) {
    case 'due':
      return plan.monthState.status === 'DUE';
    case 'overdue':
      return plan.monthState.status === 'OVERDUE';
    case 'unrecorded':
      return (
        plan.isActive &&
        plan.monthState.month >= plan.startMonth &&
        (!plan.endMonth || plan.monthState.month <= plan.endMonth) &&
        plan.monthState.status !== 'COMPLETED' &&
        plan.monthState.remainingAmount !== '0.00'
      );
    case 'paused':
      return plan.monthState.status === 'PAUSED';
    case 'all':
      return true;
  }
}

function planCoversMonth(plan: MonthlyPlan, month: string): boolean {
  return month >= plan.startMonth && (!plan.endMonth || month <= plan.endMonth);
}

function comparePlansByDueDate(left: MonthlyPlan, right: MonthlyPlan): number {
  return (
    left.monthState.dueOn.localeCompare(right.monthState.dueOn) ||
    left.createdAt.localeCompare(right.createdAt) ||
    left.id.localeCompare(right.id)
  );
}

function sortPlansByDueDate(plans: MonthlyPlan[]): MonthlyPlan[] {
  return [...plans].sort(comparePlansByDueDate);
}

function monthlyPlanTargetAmount(plan: MonthlyPlan): string {
  const recorded = toMinorUnits(plan.monthState.recordedAmount);
  const remaining = toMinorUnits(plan.monthState.remainingAmount);
  return recorded === null || remaining === null
    ? plan.amount
    : fromMinorUnits(recorded + remaining);
}

function isScheduledPreviewPlan(plan: MonthlyPlan, month: string): boolean {
  return (
    plan.isActive &&
    planCoversMonth(plan, month) &&
    plan.monthState.status !== 'PAUSED' &&
    plan.monthState.status !== 'ENDED' &&
    plan.monthState.status !== 'COMPLETED'
  );
}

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

const liabilityKindChoices: Array<PortfolioBuiltInKind<LiabilityKind>> = [
  { value: 'LOAN', label: 'Loan', keywords: ['loans', 'mortgage', 'mortgages'] },
  { value: 'CREDIT_CARD', label: 'Credit card', keywords: ['credit cards', 'creditcard'] },
  { value: 'OTHER', label: 'Other debt', keywords: ['other'] },
];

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
  liabilityKindOptionId: string;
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
    startMonth: currentMonthInIndia(),
    endMonth: '',
    defaultWalletId: '',
    categoryId: '',
    note: '',
    isActive: true,
    liabilityMode: 'EXISTING',
    liabilityId: '',
    liabilityName: '',
    liabilityKind: 'LOAN',
    liabilityKindOptionId: '',
    remainingInstallments: '',
    useCalculatedBalance: true,
    outstandingBalance: '',
  };
}

function MonthlyPlanCard({
  plan,
  currency,
  targeted,
  archived,
  preview = false,
  onRecord,
  onEdit,
  onToggle,
  onDelete,
  onReviewRecords,
}: {
  plan: MonthlyPlan;
  currency: string;
  targeted: boolean;
  archived: boolean;
  preview?: boolean;
  onRecord: (plan: MonthlyPlan, mode?: MonthlyPlanRecordMode) => void;
  onEdit: (plan: MonthlyPlan) => void;
  onToggle: (plan: MonthlyPlan) => void;
  onDelete: (plan: MonthlyPlan) => void;
  onReviewRecords: (plan: MonthlyPlan) => void;
}) {
  const isIncome = plan.type === 'INCOME';
  const Icon = plan.kind === 'EMI' ? Landmark : isIncome ? ArrowDownLeft : ReceiptText;
  const canRecord = !archived && !preview && canRecordPlan(plan);
  const scheduledDone = plan.monthState.remainingAmount === '0.00';
  const isFinalInstallment = !archived && plan.kind === 'EMI' && plan.monthState.isFinalInstallment;
  const displayedAmount = isFinalInstallment ? monthlyPlanTargetAmount(plan) : plan.amount;
  const displayedStatus = isFinalInstallment
    ? `Final EMI · ${statusLabels[plan.monthState.status]}`
    : statusLabels[plan.monthState.status];

  return (
    <article
      id={`monthly-plan-${plan.id}${preview ? `-${plan.monthState.month}` : ''}`}
      data-plan-id={plan.id}
      data-plan-month={plan.monthState.month}
      data-plan-preview={preview ? 'true' : 'false'}
      className={`card monthly-plan-card${isIncome ? ' is-income' : ' is-expense'}${
        targeted ? ' is-targeted' : ''
      }${archived ? ` ${styles.archivedCard}` : ''}${preview ? ` ${styles.previewCard}` : ''}`}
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
          status={archived ? 'ARCHIVED' : plan.monthState.status}
          label={archived ? 'Paid off · Archived' : displayedStatus}
          tone={archived ? 'neutral' : statusTones[plan.monthState.status]}
        />
      </div>

      <div className="monthly-plan-amount-row">
        <div>
          <span>
            {archived
              ? 'Monthly EMI'
              : isFinalInstallment
                ? 'Final planned EMI'
                : 'Expected each month'}
          </span>
          <strong className={isIncome ? 'money-positive' : 'money-negative'}>
            {isIncome ? '+' : '−'}
            <Money amount={displayedAmount} currency={currency} />
          </strong>
        </div>
        <div>
          <span>{archived ? 'Scheduled due' : isFinalInstallment ? 'Final EMI due' : 'Due'}</span>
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
            {archived ? (
              <>{plan.liability.name} · Paid off</>
            ) : (
              <>
                {plan.liability.name} ·{' '}
                <Money amount={plan.liability.balance} currency={currency} /> outstanding
              </>
            )}
          </Link>
        )}
      </div>

      {archived && (
        <p className={styles.archiveCopy}>
          This paid-off loan plan is kept here for your records. Reversing its final payment
          restores it automatically.
        </p>
      )}

      {isFinalInstallment && (
        <p className={styles.finalInstallmentCopy}>
          Paying this final EMI as planned is projected to clear the loan balance.
        </p>
      )}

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

      {!preview && (
        <>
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
            {plan.monthState.recordedAmount !== '0.00' && (
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={() => onReviewRecords(plan)}
                aria-label={`Review or reverse recorded entries for ${plan.title}`}
              >
                <RotateCcw size={14} /> Review / reverse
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
            {archived ? (
              <span className={styles.archiveManageLabel}>Completed loan plan</span>
            ) : (
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() => onToggle(plan)}
              >
                {plan.isActive ? <CirclePause size={14} /> : <CirclePlay size={14} />}
                {plan.isActive ? 'Pause' : 'Resume'}
              </button>
            )}
            <button
              type="button"
              className="button button-ghost button-small portfolio-delete-button"
              onClick={() => onDelete(plan)}
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </>
      )}
    </article>
  );
}

export default function MonthlyPlanPage() {
  const today = todayInIndia();
  const currentMonth = currentMonthInIndia();
  const [searchParams, setSearchParams] = useSearchParams();
  const targetLiabilityId = searchParams.get('liability');
  const requestedMonth = searchParams.get('month');
  const requestedFilter = searchParams.get('filter');
  const selectedMonth =
    requestedMonth && planMonthPattern.test(requestedMonth) ? requestedMonth : currentMonth;
  const selectedFilter = isMonthlyPlanFilter(requestedFilter) ? requestedFilter : 'all';
  const isCurrentMonthView = selectedMonth === currentMonth;
  const previewMonth = adjacentPlanMonth(currentMonth, 1);
  const showNextMonthPreview =
    isCurrentMonthView && selectedFilter === 'all' && previewMonth !== null;
  const plans = useResource(() => monthlyPlansApi.getMonthlyPlans(selectedMonth), [selectedMonth]);
  const nextMonthPlans = useResource<MonthlyPlanSnapshot | null>(
    () =>
      showNextMonthPreview && previewMonth
        ? monthlyPlansApi.getMonthlyPlans(previewMonth)
        : Promise.resolve(null),
    [previewMonth, showNextMonthPreview],
  );
  const wallets = useResource(() => walletsApi.listWallets(), []);
  const categoryOptions = useCategoryOptions();
  const liabilityKindOptions = usePortfolioKindOptions('LIABILITY');
  const liabilities = useResource(() => portfolioApi.listLiabilities(), []);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<MonthlyPlan | null>(null);
  const [deleting, setDeleting] = useState<MonthlyPlan | null>(null);
  const [recording, setRecording] = useState<MonthlyPlan | null>(null);
  const [historyPlan, setHistoryPlan] = useState<MonthlyPlan | null>(null);
  const [reversingRecord, setReversingRecord] = useState<{
    plan: MonthlyPlan;
    record: FinancialRecordSummary;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reversalBusy, setReversalBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchItems, setBatchItems] = useState<BatchDraftItem[]>([]);
  const [batchOccurredAt, setBatchOccurredAt] = useState(() => todayInIndia());
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchNeedsRefresh, setBatchNeedsRefresh] = useState(false);
  const [batchRefreshing, setBatchRefreshing] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [completedLoanArchiveState, setCompletedLoanArchiveState] = useState<{
    key: string;
    expanded: boolean;
  } | null>(null);
  const handledTargetRef = useRef<string | null>(null);
  const reversalInFlight = useRef(false);
  const batchInFlight = useRef(false);

  useEffect(() => {
    if (requestedMonth === selectedMonth && requestedFilter === selectedFilter) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('month', selectedMonth);
    nextParams.set('filter', selectedFilter);
    setSearchParams(nextParams, { replace: true });
  }, [
    requestedFilter,
    requestedMonth,
    searchParams,
    selectedFilter,
    selectedMonth,
    setSearchParams,
  ]);

  const recordHistory = useResource(
    () =>
      historyPlan
        ? monthlyPlansApi.listMonthlyPlanRecords(historyPlan.id, selectedMonth)
        : Promise.resolve([] as FinancialRecordSummary[]),
    [historyPlan?.id ?? null, selectedMonth],
  );

  const planForm = useForm<PlanFormValues>({
    defaultValues: planDefaults(),
    shouldUnregister: true,
  });
  const selectedType = useWatch({ control: planForm.control, name: 'type' }) ?? 'EXPENSE';
  const selectedKind = useWatch({ control: planForm.control, name: 'kind' }) ?? 'SUBSCRIPTION';
  const liabilityMode =
    useWatch({ control: planForm.control, name: 'liabilityMode' }) ?? 'EXISTING';
  const selectedLiabilityKind =
    useWatch({ control: planForm.control, name: 'liabilityKind' }) ?? 'LOAN';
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
      occurredAt: todayInIndia(),
      note: '',
    },
  });
  const recordMode = useWatch({ control: recordForm.control, name: 'mode' }) ?? 'SCHEDULED';
  const customRecordAmount = useWatch({ control: recordForm.control, name: 'amount' }) ?? '';

  const eligibleWallets = useMemo(
    () => walletsForCurrency(wallets.data?.data ?? [], plans.data?.currency ?? 'INR'),
    [plans.data?.currency, wallets.data?.data],
  );
  const allPlans = useMemo(() => plans.data?.plans ?? [], [plans.data?.plans]);
  const { activePlans, archivedLoanPlans } = useMemo(
    () => ({
      activePlans: allPlans.filter((plan) => !isArchivedLoanPlan(plan)),
      archivedLoanPlans: allPlans.filter(isArchivedLoanPlan),
    }),
    [allPlans],
  );
  const completedLoanArchiveKey = `${selectedMonth}:${archivedLoanPlans
    .map(({ id }) => id)
    .sort()
    .join('|')}`;
  const selectedMonthPlans = useMemo(
    () =>
      activePlans.filter(
        (plan) =>
          !isProjectedCompletedLoanPlan(plan) &&
          (planCoversMonth(plan, selectedMonth) ||
            Boolean(targetLiabilityId && plan.liabilityId === targetLiabilityId)),
      ),
    [activePlans, selectedMonth, targetLiabilityId],
  );
  const filteredPlans = selectedMonthPlans.filter(
    (plan) =>
      matchesPlanFilter(plan, selectedFilter) ||
      Boolean(targetLiabilityId && plan.liabilityId === targetLiabilityId),
  );
  const incomePlans = filteredPlans.filter((plan) => plan.type === 'INCOME');
  const expensePlans = sortPlansByDueDate(filteredPlans.filter((plan) => plan.type === 'EXPENSE'));
  const previewExpensePlans = useMemo(
    () =>
      previewMonth
        ? sortPlansByDueDate(
            (nextMonthPlans.data?.plans ?? []).filter(
              (plan) =>
                plan.type === 'EXPENSE' &&
                !isArchivedLoanPlan(plan) &&
                isScheduledPreviewPlan(plan, previewMonth),
            ),
          )
        : [],
    [nextMonthPlans.data?.plans, previewMonth],
  );
  const currency = plans.data?.currency ?? 'INR';
  const filterCounts = useMemo(
    () =>
      Object.fromEntries(
        monthlyPlanFilters.map(({ value }) => [
          value,
          selectedMonthPlans.filter((plan) => matchesPlanFilter(plan, value)).length,
        ]),
      ) as Record<MonthlyPlanFilter, number>,
    [selectedMonthPlans],
  );
  const batchCandidates = useMemo(
    () => selectedMonthPlans.filter(isDueBatchCandidate),
    [selectedMonthPlans],
  );
  const batchRows = batchItems.flatMap((item) => {
    const plan = allPlans.find(({ id }) => id === item.planId);
    return plan ? [{ item, plan }] : [];
  });
  const selectedBatchRows = batchRows.filter(({ item }) => item.selected);
  const batchIncomeTotal = batchTotal(selectedBatchRows, 'INCOME');
  const batchExpenseTotal = batchTotal(selectedBatchRows, 'EXPENSE');
  const batchAmountsValid = batchIncomeTotal !== null && batchExpenseTotal !== null;
  const batchAccountsUnavailable = wallets.loading || Boolean(wallets.error);
  const previousMonth = adjacentPlanMonth(selectedMonth, -1);
  const nextMonth = adjacentPlanMonth(selectedMonth, 1);
  const targetedArchivedPlan = targetLiabilityId
    ? archivedLoanPlans.find((plan) => plan.liabilityId === targetLiabilityId)
    : null;
  const completedLoanArchiveExpanded =
    archivedLoanPlans.length > 0 &&
    (completedLoanArchiveState?.key === completedLoanArchiveKey
      ? completedLoanArchiveState.expanded
      : Boolean(targetedArchivedPlan));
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
  const requiredWalletOptions = useMemo<SearchableSelectOption<string>[]>(
    () => [
      { value: '', label: 'Choose an account', disabled: true },
      ...eligibleWallets.map((wallet) => ({
        value: wallet.id,
        label: wallet.name,
        description: `Balance ${wallet.balance} ${wallet.currency}`,
        keywords: [wallet.type, wallet.currency, wallet.balance],
      })),
    ],
    [eligibleWallets],
  );
  const preferredWalletOptions = useMemo<SearchableSelectOption<string>[]>(
    () => [
      { value: '', label: 'Choose when recording' },
      ...eligibleWallets.map((wallet) => ({
        value: wallet.id,
        label: wallet.name,
        description: `Balance ${wallet.balance} ${wallet.currency}`,
        keywords: [wallet.type, wallet.currency, wallet.balance],
      })),
    ],
    [eligibleWallets],
  );
  const linkableLiabilityOptions = useMemo<SearchableSelectOption<string>[]>(
    () => [
      { value: '', label: 'Choose a liability', disabled: true },
      ...linkableLiabilities.map((liability) => {
        const customName = liabilityKindOptions.options.find(
          (option) => option.id === (liability.kindOptionId ?? liability.kindOption?.id),
        )?.name;
        const kindName =
          customName ?? liability.kindOption?.name ?? liabilityKindLabels[liability.kind];
        return {
          value: liability.id,
          label: liability.name,
          description: `${kindName} · Outstanding ${liability.balance} ${currency}`,
          keywords: [kindName, liability.kind, liability.balance, currency],
        };
      }),
    ],
    [currency, liabilityKindOptions.options, linkableLiabilities],
  );

  function updatePlanView(month: string, filter: MonthlyPlanFilter = selectedFilter) {
    if (!planMonthPattern.test(month)) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('month', month);
    nextParams.set('filter', filter);
    setSearchParams(nextParams, { replace: true });
    setHistoryPlan(null);
    setRecording(null);
    setBatchOpen(false);
  }

  function updatePlanFilter(filter: MonthlyPlanFilter) {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('month', selectedMonth);
    nextParams.set('filter', filter);
    setSearchParams(nextParams, { replace: true });
  }

  async function reloadPlanViews() {
    const reloads = [plans.reload()];
    if (showNextMonthPreview) reloads.push(nextMonthPlans.reload());
    await Promise.all(reloads);
  }

  async function renameCategoryAndRefresh(id: string, input: UpdateCategoryInput) {
    const renamed = await categoryOptions.renameCategory(id, input);
    await reloadPlanViews();
    return renamed;
  }

  async function deleteCategoryAndRefresh(id: string): Promise<void> {
    await categoryOptions.deleteCategory(id);
    await reloadPlanViews();
  }

  async function renameLiabilityKindAndRefresh(id: string, input: { name: string }) {
    const renamed = await liabilityKindOptions.renameKind(id, input);
    await Promise.all([liabilities.reload(), reloadPlanViews()]);
    return renamed;
  }

  async function deleteLiabilityKindAndRefresh(id: string): Promise<void> {
    await liabilityKindOptions.deleteKind(id);
    await Promise.all([liabilities.reload(), reloadPlanViews()]);
  }

  function openBatchReview() {
    if (wallets.loading || wallets.error) return;
    setBatchItems(createBatchDraftItems(batchCandidates, eligibleWallets));
    setBatchOccurredAt(todayInIndia());
    setBatchError(null);
    setBatchNeedsRefresh(false);
    setBatchOpen(true);
  }

  function updateBatchItem(planId: string, update: Partial<BatchDraftItem>) {
    setBatchItems((items) =>
      items.map((item) => (item.planId === planId ? { ...item, ...update } : item)),
    );
    setBatchError(null);
  }

  function toggleAllBatchItems(selected: boolean) {
    setBatchItems((items) =>
      items.map((item) => ({ ...item, selected: selected && Boolean(item.walletId) })),
    );
    setBatchError(null);
  }

  function closeBatchReview() {
    if (batchInFlight.current) return;
    setBatchOpen(false);
    setBatchItems([]);
    setBatchError(null);
    setBatchNeedsRefresh(false);
  }

  async function refreshBatchReview() {
    if (batchInFlight.current) return;
    batchInFlight.current = true;
    setBatchBusy(true);
    setBatchRefreshing(true);
    setBatchError(null);
    try {
      const [latestPlans, latestWallets] = await Promise.all([
        monthlyPlansApi.getMonthlyPlans(selectedMonth),
        walletsApi.listWallets(),
      ]);
      const latestEligibleWallets = walletsForCurrency(latestWallets.data, latestPlans.currency);
      const latestCandidates = latestPlans.plans.filter(
        (plan) => !isArchivedLoanPlan(plan) && isDueBatchCandidate(plan),
      );
      plans.setData(latestPlans);
      wallets.setData(latestWallets);
      setBatchNeedsRefresh(false);

      if (!latestCandidates.length) {
        setBatchOpen(false);
        setBatchItems([]);
        toast.success('Review refreshed. There are no due items left to record.');
        return;
      }

      setBatchItems(createBatchDraftItems(latestCandidates, latestEligibleWallets));
      toast.success('Review refreshed with the latest amounts and accounts.');
    } catch (error) {
      setBatchNeedsRefresh(true);
      setBatchError(
        getApiErrorMessage(
          error,
          'Could not refresh this review. Check your connection and retry.',
        ),
      );
    } finally {
      batchInFlight.current = false;
      setBatchRefreshing(false);
      setBatchBusy(false);
    }
  }

  async function recordDueBatch() {
    if (batchInFlight.current) return;
    const selectedItems = selectedBatchRows;
    if (!selectedItems.length) {
      setBatchError('Select at least one monthly item to record.');
      return;
    }
    if (selectedItems.length > MAX_BATCH_ITEMS) {
      setBatchError(`A reviewed batch can contain at most ${MAX_BATCH_ITEMS} items.`);
      return;
    }
    if (selectedItems.some(({ item }) => !item.walletId)) {
      setBatchError('Choose an account for every selected monthly item.');
      return;
    }
    if (!batchAmountsValid) {
      setBatchError('A selected item has an invalid amount. Refresh the page before recording.');
      return;
    }
    if (!batchOccurredAt) {
      setBatchError('Choose the date when these amounts actually moved.');
      return;
    }

    batchInFlight.current = true;
    setBatchBusy(true);
    setBatchError(null);
    try {
      const result = await monthlyPlansApi.recordMonthlyPlanBatch({
        scheduleMonth: selectedMonth,
        occurredAt: batchOccurredAt,
        items: selectedItems.map(({ item }) => ({
          planId: item.planId,
          walletId: item.walletId,
          expectedRemainingAmount: item.expectedRemainingAmount,
        })),
      });
      toast.success(
        `${result.transactions.length} ${result.transactions.length === 1 ? 'item' : 'items'} recorded.`,
      );
      setBatchOpen(false);
      setBatchItems([]);
      const refreshed = await Promise.allSettled([
        monthlyPlansApi.getMonthlyPlans(selectedMonth).then(plans.setData),
        ...(showNextMonthPreview && previewMonth
          ? [
              monthlyPlansApi
                .getMonthlyPlans(previewMonth)
                .then((snapshot) => nextMonthPlans.setData(snapshot)),
            ]
          : []),
        portfolioApi.listLiabilities().then(liabilities.setData),
        walletsApi.listWallets().then(wallets.setData),
      ]);
      if (refreshed.some(({ status }) => status === 'rejected')) {
        toast.error(
          'Items were recorded, but the latest view could not be loaded. Refresh the page.',
        );
      }
    } catch (error) {
      setBatchNeedsRefresh(true);
      setBatchError(
        getApiErrorMessage(
          error,
          'No items were recorded. Review the selected accounts and try again.',
        ),
      );
    } finally {
      batchInFlight.current = false;
      setBatchBusy(false);
    }
  }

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
    const linked = plans.data?.plans.find((plan) => plan.liabilityId === targetLiabilityId);
    if (!linked) return;
    if (isArchivedLoanPlan(linked) && !completedLoanArchiveExpanded) return;
    window.setTimeout(() => {
      const targetElement = document.getElementById(`monthly-plan-${linked.id}`);
      if (!targetElement) return;
      handledTargetRef.current = targetLiabilityId;
      targetElement.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 0);
  }, [completedLoanArchiveExpanded, plans.data?.plans, plans.loading, targetLiabilityId]);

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

  function closePlanEditor() {
    if (busy || categoryOptions.mutationBusy || liabilityKindOptions.mutationBusy) return;
    setEditorOpen(false);
    setEditing(null);
  }

  async function savePlan(values: PlanFormValues) {
    if (busy || categoryOptions.mutationBusy || liabilityKindOptions.mutationBusy) return;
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
            if (values.liabilityKindOptionId) {
              input.liabilityKindOptionId = values.liabilityKindOptionId;
            }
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
      await Promise.all([reloadPlanViews(), liabilities.reload()]);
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
      await reloadPlanViews();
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
      await Promise.all([reloadPlanViews(), liabilities.reload()]);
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
      occurredAt: todayInIndia(),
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
      await Promise.all([reloadPlanViews(), liabilities.reload(), wallets.reload()]);
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function reverseSelectedRecord() {
    if (!reversingRecord || reversalInFlight.current) return;
    reversalInFlight.current = true;
    setReversalBusy(true);
    try {
      const { plan, record } = reversingRecord;
      if (record.monthlyPlanId === plan.id) {
        await monthlyPlansApi.reverseMonthlyPlanRecord(plan.id, record.id);
      } else if (record.liabilityId) {
        await portfolioApi.reverseLiabilityPayment(record.liabilityId, record.id);
      } else {
        throw new Error('This recorded entry is no longer connected to a reversible workflow.');
      }
      toast.success(
        plan.kind === 'EMI'
          ? 'EMI record reversed; the account and liability were restored.'
          : `${plan.type === 'INCOME' ? 'Income' : 'Expense'} record reversed.`,
      );
      setReversingRecord(null);
      setHistoryPlan(null);
      await Promise.all([reloadPlanViews(), liabilities.reload(), wallets.reload()]);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not reverse this recorded entry.'));
      await recordHistory.reload();
    } finally {
      reversalInFlight.current = false;
      setReversalBusy(false);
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
        <label htmlFor="monthly-plan-month">Browse month</label>
        <div className={styles.monthControls}>
          <button
            type="button"
            className="button button-secondary button-small"
            disabled={!previousMonth}
            aria-label="View previous month"
            onClick={() => previousMonth && updatePlanView(previousMonth)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <input
            id="monthly-plan-month"
            className="input"
            type="month"
            value={selectedMonth}
            onChange={(event) => updatePlanView(event.target.value || currentMonthInIndia())}
          />
          <button
            type="button"
            className="button button-secondary button-small"
            disabled={!nextMonth}
            aria-label="View next month"
            onClick={() => nextMonth && updatePlanView(nextMonth)}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="button button-ghost button-small"
            disabled={selectedMonth === currentMonth}
            onClick={() => updatePlanView(currentMonthInIndia())}
          >
            Current month
          </button>
        </div>
        <span>
          <CalendarClock size={16} aria-hidden="true" />
          {isCurrentMonthView
            ? 'Current-month stats · next-month expense preview below.'
            : `Browsing ${monthLabel(selectedMonth)} · current-month stats hidden.`}
        </span>
      </div>

      <AsyncBoundary loading={plans.loading} error={plans.error} onRetry={plans.reload}>
        {plans.data && (
          <>
            {isCurrentMonthView && (
              <section className="monthly-plan-summary" aria-label="Monthly plan summary">
                <StatCard
                  label="Expected income"
                  value={<Money amount={plans.data.summary.expectedIncome} currency={currency} />}
                  supportingText={monthLabel(selectedMonth)}
                  icon={<ArrowDownLeft size={18} />}
                  tone="positive"
                />
                <StatCard
                  label="Planned expenses"
                  value={<Money amount={plans.data.summary.expectedExpense} currency={currency} />}
                  supportingText="Bills, subscriptions, and EMIs"
                  icon={<ArrowUpRight size={18} />}
                  tone="negative"
                />
                <StatCard
                  label="Expenses left to pay"
                  value={<Money amount={plans.data.summary.remainingExpense} currency={currency} />}
                  supportingText="Excludes payments already recorded for this month"
                  icon={<CalendarDays size={18} />}
                  tone={plans.data.summary.remainingExpense === '0.00' ? 'positive' : 'negative'}
                />
                <StatCard
                  label="Expected remainder"
                  value={
                    <Money amount={plans.data.summary.expectedRemainder} currency={currency} />
                  }
                  supportingText="Expected income minus planned expenses"
                  icon={<WalletCards size={18} />}
                  tone={plans.data.summary.expectedRemainder.startsWith('-') ? 'negative' : 'brand'}
                />
              </section>
            )}

            <section className={styles.planControls} aria-label="Monthly plan filters and actions">
              <div className={styles.filterGroup}>
                <span className={styles.filterLabel}>Show</span>
                {monthlyPlanFilters.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    className={styles.filterButton}
                    aria-pressed={selectedFilter === value}
                    onClick={() => updatePlanFilter(value)}
                  >
                    {label}
                    <span aria-label={`${filterCounts[value]} items`}>{filterCounts[value]}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="button button-primary button-small"
                disabled={!batchCandidates.length || batchAccountsUnavailable}
                onClick={openBatchReview}
              >
                <ListChecks size={16} aria-hidden="true" />
                {wallets.loading && batchCandidates.length
                  ? 'Loading accounts…'
                  : wallets.error && batchCandidates.length
                    ? 'Accounts unavailable'
                    : batchCandidates.length
                      ? batchCandidates.length > MAX_BATCH_ITEMS
                        ? `Review first ${MAX_BATCH_ITEMS} of ${batchCandidates.length} due items`
                        : `Review ${batchCandidates.length} due ${batchCandidates.length === 1 ? 'item' : 'items'}`
                      : 'No due items to record'}
              </button>
            </section>

            {wallets.error && batchCandidates.length > 0 && (
              <div className="monthly-plan-link-notice" role="alert">
                <WalletCards size={18} aria-hidden="true" />
                <span>
                  {getApiErrorMessage(
                    wallets.error,
                    'Accounts could not be loaded, so due items cannot be reviewed yet.',
                  )}
                </span>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={wallets.loading}
                  onClick={() => void wallets.reload()}
                >
                  Retry loading accounts
                </button>
              </div>
            )}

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

            {selectedFilter !== 'all' && filteredPlans.length === 0 && (
              <div className={styles.filterEmpty} role="status">
                <strong>
                  No{' '}
                  {monthlyPlanFilters
                    .find(({ value }) => value === selectedFilter)
                    ?.label.toLowerCase()}{' '}
                  items
                </strong>
                <span>
                  There are no monthly plans matching this filter for {monthLabel(selectedMonth)}.
                </span>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  onClick={() => updatePlanFilter('all')}
                >
                  Show all plans
                </button>
              </div>
            )}

            {(selectedFilter === 'all' || incomePlans.length > 0) && (
              <section
                className="monthly-plan-section"
                aria-label={isCurrentMonthView ? 'Current month income' : 'Selected month income'}
                data-plan-month={selectedMonth}
              >
                <SectionHeader
                  title={
                    isCurrentMonthView
                      ? `Current month income · ${monthLabel(selectedMonth)}`
                      : `${monthLabel(selectedMonth)} income`
                  }
                  description="Salary and other income for this selected month."
                />
                <div className="record-grid monthly-plan-grid">
                  {incomePlans.map((plan) => (
                    <MonthlyPlanCard
                      key={plan.id}
                      plan={plan}
                      currency={currency}
                      archived={false}
                      targeted={Boolean(
                        targetLiabilityId && plan.liabilityId === targetLiabilityId,
                      )}
                      onRecord={openRecord}
                      onEdit={openEdit}
                      onToggle={togglePlan}
                      onDelete={setDeleting}
                      onReviewRecords={setHistoryPlan}
                    />
                  ))}
                  {selectedFilter === 'all' && (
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
                  )}
                </div>
              </section>
            )}

            {(selectedFilter === 'all' || expensePlans.length > 0) && (
              <section
                className="monthly-plan-section"
                aria-label={
                  isCurrentMonthView ? 'Current month expenses' : 'Selected month expenses'
                }
                data-plan-month={selectedMonth}
              >
                <SectionHeader
                  title={
                    isCurrentMonthView
                      ? `Current month expenses · ${monthLabel(selectedMonth)}`
                      : `${monthLabel(selectedMonth)} expenses`
                  }
                  description="Subscriptions, bills, and EMIs sorted by earliest due date."
                />
                <div className="record-grid monthly-plan-grid">
                  {expensePlans.map((plan) => (
                    <MonthlyPlanCard
                      key={plan.id}
                      plan={plan}
                      currency={currency}
                      archived={false}
                      targeted={Boolean(
                        targetLiabilityId && plan.liabilityId === targetLiabilityId,
                      )}
                      onRecord={openRecord}
                      onEdit={openEdit}
                      onToggle={togglePlan}
                      onDelete={setDeleting}
                      onReviewRecords={setHistoryPlan}
                    />
                  ))}
                  {selectedFilter === 'all' && (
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
                  )}
                </div>
              </section>
            )}

            {showNextMonthPreview && previewMonth && (
              <section
                className={`monthly-plan-section ${styles.previewSection}`}
                aria-label="Next month expenses"
                data-plan-month={previewMonth}
              >
                <SectionHeader
                  title={`Next month expenses · ${monthLabel(previewMonth)}`}
                  description="A read-only preview of active expenses, sorted by earliest due date."
                  action={
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      onClick={() => updatePlanView(previewMonth, 'all')}
                    >
                      View and manage {monthLabel(previewMonth)}
                    </button>
                  }
                />
                <AsyncBoundary
                  loading={
                    nextMonthPlans.loading ||
                    (!nextMonthPlans.error && nextMonthPlans.data?.month !== previewMonth)
                  }
                  error={nextMonthPlans.error}
                  onRetry={nextMonthPlans.reload}
                  isEmpty={previewExpensePlans.length === 0}
                  emptyTitle="No expenses planned for next month"
                  emptyMessage={`There are no active expenses scheduled for ${monthLabel(previewMonth)}.`}
                  emptyMedia={false}
                  minHeight={130}
                >
                  <div className="record-grid monthly-plan-grid">
                    {previewExpensePlans.map((plan) => (
                      <MonthlyPlanCard
                        key={`${plan.id}-${previewMonth}`}
                        plan={plan}
                        currency={nextMonthPlans.data?.currency ?? currency}
                        archived={false}
                        preview
                        targeted={false}
                        onRecord={openRecord}
                        onEdit={openEdit}
                        onToggle={togglePlan}
                        onDelete={setDeleting}
                        onReviewRecords={setHistoryPlan}
                      />
                    ))}
                  </div>
                </AsyncBoundary>
              </section>
            )}

            {archivedLoanPlans.length > 0 && (
              <>
                <div className="archive-disclosure-row">
                  <button
                    type="button"
                    className="button button-secondary button-small archive-disclosure-button"
                    aria-label={`${completedLoanArchiveExpanded ? 'Hide' : 'Show'} completed loan plans (${archivedLoanPlans.length})`}
                    aria-expanded={completedLoanArchiveExpanded}
                    aria-controls="completed-loan-plans-archive"
                    onClick={() =>
                      setCompletedLoanArchiveState({
                        key: completedLoanArchiveKey,
                        expanded: !completedLoanArchiveExpanded,
                      })
                    }
                  >
                    <Landmark size={16} aria-hidden="true" />
                    <span>
                      {completedLoanArchiveExpanded ? 'Hide' : 'Show'} completed loan plans
                    </span>
                    <span className="archive-disclosure-count" aria-hidden="true">
                      {archivedLoanPlans.length}
                    </span>
                    <ChevronDown
                      className="archive-disclosure-chevron"
                      size={15}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <div
                  id="completed-loan-plans-archive"
                  className="archive-disclosure-content"
                  hidden={!completedLoanArchiveExpanded}
                >
                  {completedLoanArchiveExpanded && (
                    <section
                      className={`monthly-plan-section ${styles.archiveSection}`}
                      aria-label="Completed loan plans archive"
                    >
                      <SectionHeader
                        title="Completed loan plans"
                        description="Paid-off linked EMIs kept separately for your records. Reversing the final payment restores the loan and returns its plan to the active expenses above."
                      />
                      <div className="record-grid monthly-plan-grid">
                        {archivedLoanPlans.map((plan) => (
                          <MonthlyPlanCard
                            key={plan.id}
                            plan={plan}
                            currency={currency}
                            archived
                            targeted={Boolean(
                              targetLiabilityId && plan.liabilityId === targetLiabilityId,
                            )}
                            onRecord={openRecord}
                            onEdit={openEdit}
                            onToggle={togglePlan}
                            onDelete={setDeleting}
                            onReviewRecords={setHistoryPlan}
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </AsyncBoundary>

      <Modal
        open={batchOpen}
        onClose={closeBatchReview}
        title={`Review due items · ${monthLabel(selectedMonth)}`}
        description="Choose exactly what to record and which account each item uses. Nothing is posted until you confirm."
        size="lg"
        closeOnBackdrop={!batchBusy}
      >
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void recordDueBatch();
          }}
        >
          <FormError>{batchError}</FormError>

          {batchNeedsRefresh && (
            <div className="monthly-plan-link-notice" role="note">
              <RotateCcw size={18} aria-hidden="true" />
              <span>
                Reload the due items and accounts before trying again. This replaces the review with
                the latest server amounts; nothing was recorded by the failed attempt.
              </span>
              <button
                type="button"
                className="button button-secondary button-small"
                disabled={batchBusy}
                onClick={() => void refreshBatchReview()}
              >
                <RotateCcw size={15} aria-hidden="true" />
                {batchRefreshing ? 'Refreshing…' : 'Refresh review'}
              </button>
            </div>
          )}

          <div className={styles.batchSummary}>
            <div>
              <span>Selected</span>
              <strong>
                {selectedBatchRows.length} of {batchRows.length}
              </strong>
            </div>
            <div>
              <span>Income / expense</span>
              <strong className={styles.batchAmounts}>
                {batchAmountsValid ? (
                  <>
                    <span className="money-positive">
                      +<Money amount={batchIncomeTotal} currency={currency} />
                    </span>
                    <span className="money-negative">
                      −<Money amount={batchExpenseTotal} currency={currency} />
                    </span>
                  </>
                ) : (
                  <span className="money-negative">Refresh required</span>
                )}
              </strong>
            </div>
            <FormField
              label="Actual date"
              htmlFor="monthly-plan-batch-date"
              required
              hint="When these amounts really moved"
            >
              <input
                id="monthly-plan-batch-date"
                className="input"
                type="date"
                max={today}
                required
                value={batchOccurredAt}
                disabled={batchBusy}
                onChange={(event) => {
                  setBatchOccurredAt(event.target.value);
                  setBatchError(null);
                }}
              />
            </FormField>
          </div>

          {!eligibleWallets.length && (
            <div className="monthly-plan-link-notice" role="note">
              <WalletCards size={18} aria-hidden="true" />
              <span>Create a {currency} account before recording due items.</span>
              <Link className="button button-secondary button-small" to="/accounts">
                Manage accounts
              </Link>
            </div>
          )}

          {batchCandidates.length > MAX_BATCH_ITEMS && (
            <div className="monthly-plan-link-notice" role="note">
              <ListChecks size={18} aria-hidden="true" />
              <span>
                For a safe review, one batch can contain at most {MAX_BATCH_ITEMS} items. This
                dialog shows the first {MAX_BATCH_ITEMS}; record them, then review the remaining{' '}
                {batchCandidates.length - MAX_BATCH_ITEMS}.
              </span>
            </div>
          )}

          <div className={styles.batchListHeader}>
            <label>
              <input
                type="checkbox"
                checked={batchRows.length > 0 && selectedBatchRows.length === batchRows.length}
                disabled={batchBusy || !eligibleWallets.length || !batchRows.length}
                onChange={(event) => toggleAllBatchItems(event.target.checked)}
              />
              Select all
            </label>
            <span>Scheduled remainder only; custom and full payments stay individual.</span>
          </div>

          <div className={styles.batchList}>
            {batchRows.map(({ item, plan }) => (
              <article
                key={plan.id}
                className={styles.batchRow}
                data-selected={item.selected || undefined}
                aria-label={`${plan.title}, ${kindLabels[plan.kind]}, due ${dateLabel(plan.monthState.dueOn)}`}
              >
                <label className={styles.batchCheckbox}>
                  <input
                    type="checkbox"
                    checked={item.selected}
                    disabled={batchBusy || !eligibleWallets.length}
                    aria-label={`Record ${plan.title}, ${kindLabels[plan.kind]}, due ${dateLabel(plan.monthState.dueOn)}, ${item.expectedRemainingAmount} ${currency}`}
                    onChange={(event) =>
                      updateBatchItem(plan.id, { selected: event.target.checked })
                    }
                  />
                </label>
                <div className={styles.batchPlan}>
                  <div className={styles.batchPlanTitle}>
                    <strong>{plan.title}</strong>
                    <StatusBadge
                      status={plan.monthState.status}
                      label={statusLabels[plan.monthState.status]}
                      tone={statusTones[plan.monthState.status]}
                    />
                  </div>
                  <span>
                    {kindLabels[plan.kind]} · due {dateLabel(plan.monthState.dueOn)}
                  </span>
                  <strong className={plan.type === 'INCOME' ? 'money-positive' : 'money-negative'}>
                    {plan.type === 'INCOME' ? '+' : '−'}
                    <Money amount={item.expectedRemainingAmount} currency={currency} />
                  </strong>
                </div>
                <div className={styles.batchAccount}>
                  <label htmlFor={`batch-wallet-${plan.id}`}>Account</label>
                  <SearchableSelect
                    id={`batch-wallet-${plan.id}`}
                    value={item.walletId}
                    options={requiredWalletOptions}
                    required={item.selected}
                    disabled={batchBusy || !item.selected}
                    loading={wallets.loading}
                    ariaLabel={`Account for ${plan.title}, ${kindLabels[plan.kind]}, due ${dateLabel(plan.monthState.dueOn)}, ${item.expectedRemainingAmount} ${currency}`}
                    emptyLabel="Choose an account"
                    placeholder="Search accounts"
                    onChange={(walletId) => updateBatchItem(plan.id, { walletId })}
                  />
                </div>
              </article>
            ))}
          </div>

          <div className="monthly-plan-record-effect" role="note">
            Every selected item creates its own real transaction. EMI rows also reduce their linked
            liabilities. The whole batch succeeds together or nothing changes, and it never repeats
            automatically.
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={batchBusy}
              onClick={closeBatchReview}
            >
              Cancel
            </button>
            <button
              className="button button-primary"
              disabled={
                batchBusy || batchNeedsRefresh || !selectedBatchRows.length || !batchAmountsValid
              }
            >
              <ListChecks size={17} aria-hidden="true" />
              {batchBusy
                ? batchRefreshing
                  ? 'Refreshing review…'
                  : 'Recording…'
                : `Record ${selectedBatchRows.length} selected ${selectedBatchRows.length === 1 ? 'item' : 'items'}`}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={editorOpen}
        onClose={closePlanEditor}
        title={editing ? 'Edit monthly item' : 'Add monthly item'}
        description="Saving a plan does not create a transaction or change an account."
        size="lg"
        closeOnBackdrop={
          !busy && !categoryOptions.mutationBusy && !liabilityKindOptions.mutationBusy
        }
        showCloseButton={
          !busy && !categoryOptions.mutationBusy && !liabilityKindOptions.mutationBusy
        }
      >
        <form className="stack" onSubmit={planForm.handleSubmit(savePlan)}>
          <FormError>{formError}</FormError>

          {!editing && (
            <div className="form-grid">
              <FormField label="Money direction" htmlFor="monthly-plan-type" required>
                <select
                  id="monthly-plan-type"
                  className="select"
                  disabled={busy || categoryOptions.mutationBusy}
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
                <select
                  id="monthly-plan-kind"
                  className="select"
                  disabled={busy || categoryOptions.mutationBusy}
                  {...planForm.register('kind')}
                >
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
              <Controller
                control={planForm.control}
                name="amount"
                rules={{
                  required: 'Amount is required.',
                  pattern: {
                    value: positiveMoneyPattern,
                    message: 'Use a positive amount with at most two decimals.',
                  },
                  validate: (value) =>
                    (toMinorUnits(value) ?? 0n) > 0n || 'Amount must be greater than zero.',
                }}
                render={({ field }) => (
                  <MoneyInput
                    id="monthly-plan-amount"
                    className="input"
                    placeholder="0.00"
                    {...field}
                  />
                )}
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
                  <Controller
                    name="liabilityId"
                    control={planForm.control}
                    rules={{ required: 'Choose the liability this EMI pays.' }}
                    render={({ field, fieldState }) => (
                      <SearchableSelect
                        id="monthly-plan-liability"
                        name={field.name}
                        value={field.value}
                        options={linkableLiabilityOptions}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        ariaLabel="Liability"
                        emptyLabel="Choose a liability"
                        placeholder="Search liabilities"
                        required
                        invalid={fieldState.invalid}
                        loading={liabilities.loading}
                        disabled={
                          busy ||
                          categoryOptions.mutationBusy ||
                          liabilityKindOptions.mutationBusy ||
                          Boolean(liabilities.error)
                        }
                      />
                    )}
                  />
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
                      <input type="hidden" {...planForm.register('liabilityKind')} />
                      <Controller
                        name="liabilityKindOptionId"
                        control={planForm.control}
                        render={({ field }) => (
                          <PortfolioKindCombobox
                            id="monthly-plan-liability-kind"
                            scope="LIABILITY"
                            kind={selectedLiabilityKind}
                            kindOptionId={field.value}
                            customKind="OTHER"
                            builtInOptions={liabilityKindChoices}
                            options={liabilityKindOptions.options}
                            onChange={(selection) => {
                              planForm.setValue('liabilityKind', selection.kind, {
                                shouldDirty: true,
                                shouldTouch: true,
                              });
                              field.onChange(selection.kindOptionId);
                            }}
                            ariaLabel="Liability kind"
                            placeholder="Search liability types"
                            required
                            disabled={busy || categoryOptions.mutationBusy}
                            loading={liabilityKindOptions.loading}
                            error={liabilityKindOptions.error}
                            onRetry={liabilityKindOptions.reload}
                            onCreate={liabilityKindOptions.createKind}
                            onRename={renameLiabilityKindAndRefresh}
                            onDelete={deleteLiabilityKindAndRefresh}
                            allowManage
                          />
                        )}
                      />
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
                      <Controller
                        control={planForm.control}
                        name="outstandingBalance"
                        rules={{
                          required: 'Outstanding balance is required.',
                          pattern: {
                            value: positiveMoneyPattern,
                            message: 'Use a positive amount with at most two decimals.',
                          },
                        }}
                        render={({ field }) => (
                          <MoneyInput id="monthly-plan-outstanding" className="input" {...field} />
                        )}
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
              <Controller
                name="defaultWalletId"
                control={planForm.control}
                render={({ field }) => (
                  <SearchableSelect
                    id="monthly-plan-wallet"
                    name={field.name}
                    value={field.value}
                    options={preferredWalletOptions}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    ariaLabel="Preferred account"
                    emptyLabel="Choose when recording"
                    placeholder="Search accounts"
                    loading={wallets.loading}
                    disabled={
                      busy || categoryOptions.mutationBusy || liabilityKindOptions.mutationBusy
                    }
                  />
                )}
              />
            </FormField>
            <FormField label="Category" htmlFor="monthly-plan-category" hint="Optional">
              <Controller
                name="categoryId"
                control={planForm.control}
                render={({ field }) => (
                  <CategoryCombobox
                    id="monthly-plan-category"
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    categories={categoryOptions.categories}
                    kind={selectedType}
                    emptyLabel="No category"
                    placeholder={`Search ${selectedType === 'INCOME' ? 'income' : 'expense'} categories`}
                    ariaLabel="Monthly item category"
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
              disabled={busy || categoryOptions.mutationBusy || liabilityKindOptions.mutationBusy}
              onClick={closePlanEditor}
            >
              Cancel
            </button>
            <button
              className="button button-primary"
              disabled={
                busy ||
                categoryOptions.mutationBusy ||
                liabilityKindOptions.mutationBusy ||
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
                <Controller
                  control={recordForm.control}
                  name="amount"
                  rules={{
                    required: 'Amount is required.',
                    pattern: {
                      value: positiveMoneyPattern,
                      message: 'Use a positive amount with at most two decimals.',
                    },
                    validate: (value) =>
                      (toMinorUnits(value) ?? 0n) > 0n || 'Amount must be greater than zero.',
                  }}
                  render={({ field }) => (
                    <MoneyInput id="monthly-record-amount" className="input" {...field} />
                  )}
                />
              </FormField>
            )}

            <FormField
              label="Account"
              htmlFor="monthly-record-wallet"
              required
              error={recordForm.formState.errors.walletId?.message}
            >
              <Controller
                name="walletId"
                control={recordForm.control}
                rules={{ required: 'Choose an account.' }}
                render={({ field, fieldState }) => (
                  <SearchableSelect
                    id="monthly-record-wallet"
                    name={field.name}
                    value={field.value}
                    options={requiredWalletOptions}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    ariaLabel="Account"
                    emptyLabel="Choose an account"
                    placeholder="Search accounts"
                    required
                    invalid={fieldState.invalid}
                    loading={wallets.loading}
                    disabled={busy || !eligibleWallets.length}
                  />
                )}
              />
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

      <RecordHistoryModal
        open={Boolean(historyPlan && !reversingRecord)}
        title={historyPlan ? `Recorded entries · ${historyPlan.title}` : 'Recorded entries'}
        description={`Entries counted for ${monthLabel(selectedMonth)}. Choose the exact transaction you want to reverse.`}
        currency={currency}
        records={recordHistory.data ?? []}
        loading={recordHistory.loading}
        error={
          recordHistory.error
            ? getApiErrorMessage(recordHistory.error, 'Could not load recorded entries.')
            : null
        }
        busy={reversalBusy}
        onRetry={() => void recordHistory.reload()}
        onClose={() => setHistoryPlan(null)}
        onRequestReverse={(record) => {
          if (historyPlan) setReversingRecord({ plan: historyPlan, record });
        }}
      />

      <ConfirmDialog
        open={Boolean(reversingRecord)}
        title={reversingRecord?.plan.kind === 'EMI' ? 'Reverse EMI record?' : 'Reverse record?'}
        message={
          reversingRecord ? (
            <>
              This removes the <Money amount={reversingRecord.record.amount} currency={currency} />
              {' transaction recorded on '}
              {dateLabel(reversingRecord.record.occurredAt)}.{' '}
              {reversingRecord.plan.type === 'INCOME'
                ? `It will be subtracted from ${reversingRecord.record.wallet.name}.`
                : reversingRecord.plan.kind === 'EMI' && reversingRecord.plan.liability
                  ? `It will be returned to ${reversingRecord.record.wallet.name} and added back to ${reversingRecord.plan.liability.name}.`
                  : `It will be returned to ${reversingRecord.record.wallet.name}.`}
            </>
          ) : (
            ''
          )
        }
        confirmLabel={reversingRecord?.plan.kind === 'EMI' ? 'Reverse EMI' : 'Reverse record'}
        busy={reversalBusy}
        onCancel={() => setReversingRecord(null)}
        onConfirm={reverseSelectedRecord}
      />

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

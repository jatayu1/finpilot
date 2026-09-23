import { isUUID } from 'class-validator';
import { EntityManager, In, IsNull } from 'typeorm';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { AppDataSource } from '../config/data-source';
import {
  CreateMonthlyPlanDto,
  isValidPlanMonth,
  MonthlyPlanBatchRecordDto,
  MonthlyPlanLiabilityMode,
  MonthlyPlanRecordDto,
  MonthlyPlanRecordMode,
  UpdateMonthlyPlanDto,
} from '../dto/monthlyPlan.dto';
import { isValidPortfolioAsOfDate, portfolioToday } from '../dto/portfolio.dto';
import { Category, CategoryKind } from '../entities/Category';
import { Liability, LiabilityKind } from '../entities/Liability';
import { MonthlyPlan, MonthlyPlanKind, MonthlyPlanType } from '../entities/MonthlyPlan';
import { PortfolioKindScope } from '../entities/PortfolioKind';
import { Transaction, TransactionType } from '../entities/Transaction';
import { User } from '../entities/User';
import { Wallet, WalletType } from '../entities/Wallet';
import {
  add,
  addAggregate,
  isPositive,
  multiplyAggregateByInteger,
  multiplyByInteger,
  subtract,
  subtractAggregate,
  toAggregate,
  toStored,
} from '../utils/money';
import { localStorageService } from './localStorage.service';
import { notifyOverBudget } from './budget.service';
import * as portfolioKindService from './portfolioKind.service';
import * as transactionService from './transaction.service';

export const DEFAULT_MONTHLY_PLAN_DUE_DAY = 1;

const planRepo = () => AppDataSource.getRepository(MonthlyPlan);
const transactionRepo = () => AppDataSource.getRepository(Transaction);

export type MonthlyPlanStatus =
  'UPCOMING' | 'DUE' | 'OVERDUE' | 'RECORDED' | 'PAUSED' | 'ENDED' | 'COMPLETED';

export interface MonthlyPlanMonthState {
  month: string;
  dueOn: string;
  status: MonthlyPlanStatus;
  recordedAmount: string;
  remainingAmount: string;
  recordedThisMonth: boolean;
  isFinalInstallment: boolean;
}

export interface PublicMonthlyPlan {
  id: string;
  type: MonthlyPlanType;
  kind: MonthlyPlanKind;
  title: string;
  amount: string;
  dueDay: number;
  startMonth: string;
  endMonth: string | null;
  isActive: boolean;
  defaultWalletId: string | null;
  categoryId: string | null;
  liabilityId: string | null;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
  defaultWallet: {
    id: string;
    name: string;
    type: WalletType;
    currency: string;
  } | null;
  category: {
    id: string;
    name: string;
    kind: CategoryKind;
    isSystem: boolean;
  } | null;
  liability: {
    id: string;
    name: string;
    kind: LiabilityKind;
    kindOptionId: string | null;
    kindOption: portfolioKindService.PublicPortfolioKindSummary | null;
    balance: string;
  } | null;
  monthState: MonthlyPlanMonthState;
}

export interface MonthlyPlanSummary {
  expectedIncome: string;
  expectedExpense: string;
  remainingExpense: string;
  expectedRemainder: string;
  activeCount: number;
  dueCount: number;
  recordedCount: number;
}

export interface MonthlyPlanSnapshot {
  month: string;
  currency: string;
  summary: MonthlyPlanSummary;
  plans: PublicMonthlyPlan[];
}

export interface MonthlyPlanRecordResult {
  plan: PublicMonthlyPlan;
  transaction: transactionService.PublicTransaction;
}

export interface MonthlyPlanBatchRecordResult {
  scheduleMonth: string;
  plans: PublicMonthlyPlan[];
  transactions: transactionService.PublicTransaction[];
}

export interface MonthlyPlanReversalResult {
  plan: PublicMonthlyPlan;
  transactionId: string;
  deleted: true;
}

interface CalculatedPlanState {
  publicState: MonthlyPlanMonthState;
  targetAmount: string;
  appliesToMonth: boolean;
}

function assertResourceId(id: string): void {
  if (!isUUID(id)) throw new ValidationError('id must be a valid UUID.');
}

function normalizeTitle(value: unknown): string {
  if (typeof value !== 'string') throw new ValidationError('title is required.');
  const title = value.trim();
  if (!title) throw new ValidationError('title is required.');
  if (title.length > 120) throw new ValidationError('title is too long (max 120 characters).');
  return title;
}

function normalizeLiabilityName(value: unknown): string {
  if (typeof value !== 'string') throw new ValidationError('liabilityName is required.');
  const name = value.trim();
  if (!name) throw new ValidationError('liabilityName is required.');
  if (name.length > 100) {
    throw new ValidationError('liabilityName is too long (max 100 characters).');
  }
  return name;
}

function normalizeNote(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new ValidationError('note must be a string or null.');
  const note = value.trim();
  if (note.length > 1000) throw new ValidationError('note is too long (max 1000 characters).');
  return note || null;
}

function normalizePositiveMoney(value: unknown, field: string): string {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new ValidationError(`${field} must be greater than 0 and fit numeric(14,2).`);
  }
  const normalized = toStored(value);
  if (!isPositive(normalized)) {
    throw new ValidationError(`${field} must be greater than 0 and fit numeric(14,2).`);
  }
  return normalized;
}

function normalizeDueDay(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 31) {
    throw new ValidationError('dueDay must be an integer from 1 to 31.');
  }
  return value as number;
}

function normalizeMonth(value: unknown, field = 'month'): string {
  if (typeof value !== 'string' || !isValidPlanMonth(value.trim())) {
    throw new ValidationError(`${field} must be a valid month in YYYY-MM format.`);
  }
  return `${value.trim()}-01`;
}

function monthFromDate(value: string): string {
  return value.slice(0, 7);
}

function compareExact(a: string, b: string): -1 | 0 | 1 {
  const difference = subtractAggregate(a, b);
  if (difference === '0.00') return 0;
  return difference.startsWith('-') ? -1 : 1;
}

function positiveAggregate(value: string): boolean {
  return value !== '0.00' && !value.startsWith('-');
}

function minimumExact(a: string, b: string): string {
  return compareExact(a, b) <= 0 ? a : b;
}

function maximumExact(a: string, b: string): string {
  return compareExact(a, b) >= 0 ? a : b;
}

function monthBounds(monthDate: string): { start: string; next: string } {
  const year = Number(monthDate.slice(0, 4));
  const month = Number(monthDate.slice(5, 7));
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    start: monthDate,
    next: `${nextYear.toString().padStart(4, '0')}-${nextMonth.toString().padStart(2, '0')}-01`,
  };
}

function monthOrdinal(monthDate: string): number {
  return Number(monthDate.slice(0, 4)) * 12 + Number(monthDate.slice(5, 7)) - 1;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(monthDate: string): number {
  const year = Number(monthDate.slice(0, 4));
  const month = Number(monthDate.slice(5, 7));
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function dueDateForMonth(monthDate: string, dueDay: number): string {
  const day = Math.min(dueDay, daysInMonth(monthDate));
  return `${monthDate.slice(0, 7)}-${day.toString().padStart(2, '0')}`;
}

function assertTypeAndKind(type: MonthlyPlanType, kind: MonthlyPlanKind): void {
  if (!Object.values(MonthlyPlanType).includes(type)) {
    throw new ValidationError('type must be INCOME or EXPENSE.');
  }
  if (!Object.values(MonthlyPlanKind).includes(kind)) {
    throw new ValidationError('kind must be SALARY, EMI, SUBSCRIPTION, BILL or OTHER.');
  }
  if (kind === MonthlyPlanKind.SALARY && type !== MonthlyPlanType.INCOME) {
    throw new ValidationError('A SALARY monthly plan must be INCOME.');
  }
  if (
    [MonthlyPlanKind.EMI, MonthlyPlanKind.SUBSCRIPTION, MonthlyPlanKind.BILL].includes(kind) &&
    type !== MonthlyPlanType.EXPENSE
  ) {
    throw new ValidationError(`${kind} monthly plans must be EXPENSE.`);
  }
}

function assertMonthRange(startMonth: string, endMonth: string | null): void {
  if (endMonth && endMonth < startMonth) {
    throw new ValidationError('endMonth must be the same as or later than startMonth.');
  }
}

async function loadUser(
  manager: EntityManager,
  ownerId: string,
  lock?: 'pessimistic_read' | 'pessimistic_write',
): Promise<User> {
  const user = await manager.findOne(User, {
    where: { id: ownerId },
    ...(lock ? { lock: { mode: lock } } : {}),
  });
  if (!user) throw new NotFoundError('User not found.');
  return user;
}

async function loadOwnedWallet(
  manager: EntityManager,
  ownerId: string,
  walletId: string,
  currency: string,
  lock = false,
): Promise<Wallet> {
  const wallet = await manager.findOne(Wallet, {
    where: { id: walletId, userId: ownerId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!wallet) throw new NotFoundError('Wallet not found.');
  if (wallet.currency.trim().toUpperCase() !== currency.trim().toUpperCase()) {
    throw new ValidationError(
      `Wallet currency must match the monthly-plan currency (${currency}).`,
    );
  }
  return wallet;
}

async function loadVisibleCategory(
  manager: EntityManager,
  ownerId: string,
  categoryId: string,
  type: MonthlyPlanType,
): Promise<Category> {
  const category = await manager.findOne(Category, {
    where: [
      { id: categoryId, userId: ownerId },
      { id: categoryId, userId: IsNull() },
    ],
  });
  if (!category) throw new NotFoundError('Category not found.');
  if (
    category.kind !== (type === MonthlyPlanType.INCOME ? CategoryKind.INCOME : CategoryKind.EXPENSE)
  ) {
    throw new ValidationError(`A ${type} monthly plan requires a matching ${type} category.`);
  }
  return category;
}

async function loadOwnedLiability(
  manager: EntityManager,
  ownerId: string,
  liabilityId: string,
  lock = false,
): Promise<Liability> {
  const liability = await manager.findOne(Liability, {
    where: { id: liabilityId, userId: ownerId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!liability) throw new NotFoundError('Liability not found.');
  return liability;
}

async function loadOwnedPlan(
  manager: EntityManager,
  ownerId: string,
  id: string,
  lock = false,
): Promise<MonthlyPlan> {
  assertResourceId(id);
  const plan = await manager.findOne(MonthlyPlan, {
    where: { id, userId: ownerId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!plan) throw new NotFoundError('Monthly plan not found.');
  return plan;
}

function assertLiabilityCreateFields(dto: CreateMonthlyPlanDto): void {
  const liabilityFieldsPresent =
    dto.liabilityMode !== undefined ||
    dto.liabilityId !== undefined ||
    dto.liabilityName !== undefined ||
    dto.liabilityKind !== undefined ||
    dto.liabilityKindOptionId != null ||
    dto.remainingInstallments !== undefined ||
    dto.outstandingBalance !== undefined;

  if (dto.kind !== MonthlyPlanKind.EMI) {
    if (liabilityFieldsPresent) {
      throw new ValidationError('Liability fields are only allowed for an EMI monthly plan.');
    }
    return;
  }

  if (dto.type !== MonthlyPlanType.EXPENSE) {
    throw new ValidationError('An EMI monthly plan must be an EXPENSE.');
  }
  if (!dto.liabilityMode) {
    throw new ValidationError('An EMI monthly plan requires liabilityMode EXISTING or CREATE.');
  }
  if (dto.liabilityMode === MonthlyPlanLiabilityMode.EXISTING) {
    if (!dto.liabilityId) {
      throw new ValidationError('liabilityId is required when liabilityMode is EXISTING.');
    }
    if (
      dto.liabilityName !== undefined ||
      dto.liabilityKind !== undefined ||
      dto.liabilityKindOptionId != null ||
      dto.remainingInstallments !== undefined ||
      dto.outstandingBalance !== undefined
    ) {
      throw new ValidationError(
        'New-liability fields are not allowed when liabilityMode is EXISTING.',
      );
    }
    return;
  }
  if (dto.liabilityId !== undefined) {
    throw new ValidationError('liabilityId is not allowed when liabilityMode is CREATE.');
  }
  if (!dto.liabilityName || !dto.liabilityKind || dto.remainingInstallments === undefined) {
    throw new ValidationError(
      'liabilityName, liabilityKind and remainingInstallments are required when liabilityMode is CREATE.',
    );
  }
  if (dto.liabilityKindOptionId && dto.liabilityKind !== LiabilityKind.OTHER) {
    throw new ValidationError(
      'liabilityKindOptionId can only be used with the canonical OTHER liabilityKind.',
    );
  }
}

async function recordedTotalsForPlans(
  manager: EntityManager,
  ownerId: string,
  plans: MonthlyPlan[],
  monthDate: string,
): Promise<Map<string, string>> {
  const totals = new Map<string, string>();
  if (plans.length === 0) return totals;

  const directRows = await manager
    .getRepository(Transaction)
    .createQueryBuilder('transaction')
    .select('transaction.monthlyPlanId', 'monthlyPlanId')
    .addSelect('COALESCE(SUM(transaction.amount), 0)', 'recordedAmount')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.monthlyPlanId IN (:...planIds)', {
      planIds: plans.map(({ id }) => id),
    })
    .andWhere('transaction.scheduleMonth = :monthDate', { monthDate })
    .andWhere('transaction.type IN (:...types)', {
      types: [TransactionType.INCOME, TransactionType.EXPENSE],
    })
    .groupBy('transaction.monthlyPlanId')
    .getRawMany<{ monthlyPlanId: string; recordedAmount: string }>();
  for (const row of directRows) totals.set(row.monthlyPlanId, toAggregate(row.recordedAmount));

  const emiPlans = plans.filter(({ liabilityId }) => liabilityId !== null);
  if (emiPlans.length === 0) return totals;
  const byLiability = new Map(emiPlans.map((plan) => [plan.liabilityId!, plan.id]));
  const { start, next } = monthBounds(monthDate);
  const legacyRows = await manager
    .getRepository(Transaction)
    .createQueryBuilder('transaction')
    .select('transaction.liabilityId', 'liabilityId')
    .addSelect('COALESCE(SUM(transaction.amount), 0)', 'recordedAmount')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.monthlyPlanId IS NULL')
    .andWhere('transaction.liabilityId IN (:...liabilityIds)', {
      liabilityIds: [...byLiability.keys()],
    })
    .andWhere('transaction.type = :type', { type: TransactionType.EXPENSE })
    .andWhere(
      '(transaction.scheduleMonth = :monthDate OR (' +
        'transaction.scheduleMonth IS NULL AND ' +
        'transaction.occurredAt >= :start AND transaction.occurredAt < :next))',
      { monthDate, start, next },
    )
    .groupBy('transaction.liabilityId')
    .getRawMany<{ liabilityId: string; recordedAmount: string }>();

  for (const row of legacyRows) {
    const planId = byLiability.get(row.liabilityId);
    if (!planId) continue;
    totals.set(planId, addAggregate(totals.get(planId) ?? '0.00', toAggregate(row.recordedAmount)));
  }
  return totals;
}

/**
 * Reconstruct each EMI plan's debt at the opening of the selected calendar month. Liability keeps
 * only its current balance, so adding every still-linked payment that actually happened from the
 * month boundary onward walks that balance backwards without an N+1 query. A manual balance edit
 * is an explicit snapshot and cannot be reconstructed perfectly without a separate event history.
 */
async function emiOpeningBalancesForPlans(
  manager: EntityManager,
  ownerId: string,
  plans: MonthlyPlan[],
  monthDate: string,
): Promise<Map<string, string>> {
  const emiPlans = plans.filter(
    (plan) => plan.kind === MonthlyPlanKind.EMI && plan.liabilityId && plan.liability,
  );
  const openings = new Map<string, string>();
  if (emiPlans.length === 0) return openings;

  const liabilityIds = [...new Set(emiPlans.map((plan) => plan.liabilityId!))];
  const rows = await manager
    .getRepository(Transaction)
    .createQueryBuilder('transaction')
    .select('transaction.liabilityId', 'liabilityId')
    .addSelect('COALESCE(SUM(transaction.amount), 0)', 'paidSinceMonthStart')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.liabilityId IN (:...liabilityIds)', { liabilityIds })
    .andWhere('transaction.type = :type', { type: TransactionType.EXPENSE })
    .andWhere('transaction.occurredAt >= :monthDate', { monthDate })
    .groupBy('transaction.liabilityId')
    .getRawMany<{ liabilityId: string; paidSinceMonthStart: string }>();
  const paidByLiability = new Map(
    rows.map((row) => [row.liabilityId, toAggregate(row.paidSinceMonthStart)]),
  );

  for (const plan of emiPlans) {
    openings.set(
      plan.id,
      addAggregate(plan.liability!.balance, paidByLiability.get(plan.liabilityId!) ?? '0.00'),
    );
  }
  return openings;
}

/**
 * Estimate the debt that would remain at the opening of a future calendar month if the member
 * finishes this month's still-unpaid target and then pays each intervening EMI on time. This is a
 * read-only principal forecast: it never posts Transactions or changes the Liability snapshot.
 */
function projectedEmiOpeningBalancesForPlans(
  plans: MonthlyPlan[],
  requestedMonth: string,
  currentRecordedTotals: Map<string, string>,
  today: string,
): Map<string, string> {
  const openings = new Map<string, string>();
  const currentMonth = `${today.slice(0, 7)}-01`;
  const requestedOrdinal = monthOrdinal(requestedMonth);
  const currentOrdinal = monthOrdinal(currentMonth);

  for (const plan of plans) {
    if (plan.kind !== MonthlyPlanKind.EMI || !plan.liabilityId || !plan.liability) continue;

    let projectedDebt = toAggregate(plan.liability.balance);
    if (!plan.isActive || !positiveAggregate(projectedDebt)) {
      openings.set(plan.id, projectedDebt);
      continue;
    }

    const currentMonthApplies =
      currentMonth >= plan.startMonth && (!plan.endMonth || currentMonth <= plan.endMonth);
    if (currentMonthApplies) {
      // Current balance already reflects payments recorded for this schedule month. Add those
      // payments back only to find this month's capped target, then subtract just its unpaid part.
      const recordedThisMonth = currentRecordedTotals.get(plan.id) ?? '0.00';
      const openingThisMonth = addAggregate(projectedDebt, recordedThisMonth);
      const targetThisMonth = minimumExact(plan.amount, openingThisMonth);
      const rawCurrentRemainder = subtractAggregate(targetThisMonth, recordedThisMonth);
      const currentRemainder = positiveAggregate(rawCurrentRemainder)
        ? minimumExact(rawCurrentRemainder, projectedDebt)
        : '0.00';
      projectedDebt = subtractAggregate(projectedDebt, currentRemainder);
    }

    // The selected month itself is not subtracted: when debt remains at its opening, that month
    // is the final (possibly smaller) installment month and must still appear in the calendar.
    const firstInterveningOrdinal = Math.max(currentOrdinal + 1, monthOrdinal(plan.startMonth));
    const lastInterveningOrdinal = Math.min(
      requestedOrdinal - 1,
      plan.endMonth ? monthOrdinal(plan.endMonth) : requestedOrdinal - 1,
    );
    const interveningMonthCount = Math.max(0, lastInterveningOrdinal - firstInterveningOrdinal + 1);
    if (interveningMonthCount > 0 && positiveAggregate(projectedDebt)) {
      const interveningPayments = multiplyAggregateByInteger(plan.amount, interveningMonthCount);
      const rawProjectedDebt = subtractAggregate(projectedDebt, interveningPayments);
      projectedDebt = positiveAggregate(rawProjectedDebt) ? rawProjectedDebt : '0.00';
    }

    openings.set(plan.id, projectedDebt);
  }

  return openings;
}

async function emiOpeningBalancesForView(
  manager: EntityManager,
  ownerId: string,
  plans: MonthlyPlan[],
  monthDate: string,
  today: string,
): Promise<Map<string, string>> {
  const currentMonth = `${today.slice(0, 7)}-01`;
  if (monthDate <= currentMonth) {
    return emiOpeningBalancesForPlans(manager, ownerId, plans, monthDate);
  }
  const currentRecordedTotals = await recordedTotalsForPlans(manager, ownerId, plans, currentMonth);
  return projectedEmiOpeningBalancesForPlans(plans, monthDate, currentRecordedTotals, today);
}

function calculatePlanState(
  plan: MonthlyPlan,
  monthDate: string,
  recordedAmountInput: string,
  reconstructedOpeningDebt?: string,
  today = portfolioToday(),
): CalculatedPlanState {
  const recordedAmount = toAggregate(recordedAmountInput);
  let targetAmount = plan.amount;
  let hasEmiObligation = true;
  let isFinalInstallment = false;
  if (plan.kind === MonthlyPlanKind.EMI && plan.liability) {
    // A payment can be assigned to this schedule month but happen shortly before its first day.
    // In that case recordedAmount is the strongest evidence of the obligation that was paid.
    const openingDebt = maximumExact(
      toAggregate(reconstructedOpeningDebt ?? plan.liability.balance),
      recordedAmount,
    );
    targetAmount = minimumExact(plan.amount, openingDebt);
    const currentMonth = `${today.slice(0, 7)}-01`;
    if (monthDate < currentMonth) {
      hasEmiObligation = positiveAggregate(openingDebt);
    } else if (monthDate > currentMonth) {
      hasEmiObligation = positiveAggregate(openingDebt);
    } else {
      hasEmiObligation = isPositive(plan.liability.balance) || positiveAggregate(recordedAmount);
    }
    isFinalInstallment =
      hasEmiObligation && compareExact(openingDebt, toAggregate(plan.amount)) <= 0;
  } else if (plan.kind === MonthlyPlanKind.EMI) {
    hasEmiObligation = false;
  }
  const rawRemaining = subtractAggregate(targetAmount, recordedAmount);
  const remainingAmount = positiveAggregate(rawRemaining) ? rawRemaining : '0.00';
  const recordedThisMonth = positiveAggregate(recordedAmount) && remainingAmount === '0.00';
  // When the selected view is earlier than the plan's start, show the first date on which the
  // plan can really become due. Otherwise an October plan viewed from September would correctly
  // say UPCOMING but misleadingly expose a September due date.
  const dueMonthDate = monthDate < plan.startMonth ? plan.startMonth : monthDate;
  const dueOn = dueDateForMonth(dueMonthDate, plan.dueDay);
  const appliesToMonth =
    plan.isActive &&
    monthDate >= plan.startMonth &&
    (!plan.endMonth || monthDate <= plan.endMonth) &&
    (plan.kind !== MonthlyPlanKind.EMI || hasEmiObligation);
  isFinalInstallment = isFinalInstallment && appliesToMonth;

  let status: MonthlyPlanStatus;
  if (plan.kind === MonthlyPlanKind.EMI && !plan.liability) {
    status = 'PAUSED';
  } else if (plan.kind === MonthlyPlanKind.EMI && !hasEmiObligation) {
    status = 'COMPLETED';
  } else if (!plan.isActive) {
    status = 'PAUSED';
  } else if (plan.endMonth && monthDate > plan.endMonth) {
    status = 'ENDED';
  } else if (monthDate < plan.startMonth) {
    status = 'UPCOMING';
  } else if (recordedThisMonth) {
    status = 'RECORDED';
  } else if (dueOn < today) {
    status = 'OVERDUE';
  } else if (dueOn === today) {
    status = 'DUE';
  } else {
    status = 'UPCOMING';
  }

  return {
    targetAmount,
    appliesToMonth,
    publicState: {
      month: monthFromDate(monthDate),
      dueOn,
      status,
      recordedAmount,
      remainingAmount,
      recordedThisMonth,
      isFinalInstallment,
    },
  };
}

function toPublicPlan(plan: MonthlyPlan, state: MonthlyPlanMonthState): PublicMonthlyPlan {
  return {
    id: plan.id,
    type: plan.type,
    kind: plan.kind,
    title: plan.title,
    amount: plan.amount,
    dueDay: plan.dueDay,
    startMonth: monthFromDate(plan.startMonth),
    endMonth: plan.endMonth ? monthFromDate(plan.endMonth) : null,
    isActive: plan.isActive,
    defaultWalletId: plan.defaultWalletId,
    categoryId: plan.categoryId,
    liabilityId: plan.liabilityId,
    note: plan.note,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    defaultWallet: plan.defaultWallet
      ? {
          id: plan.defaultWallet.id,
          name: plan.defaultWallet.name,
          type: plan.defaultWallet.type,
          currency: plan.defaultWallet.currency,
        }
      : null,
    category: plan.category
      ? {
          id: plan.category.id,
          name: plan.category.name,
          kind: plan.category.kind,
          isSystem: plan.category.userId === null,
        }
      : null,
    liability: plan.liability
      ? {
          id: plan.liability.id,
          name: plan.liability.name,
          kind: plan.liability.kind,
          kindOptionId: plan.liability.kindOptionId,
          kindOption: plan.liability.kindOption
            ? portfolioKindService.toPublicSummary(plan.liability.kindOption)
            : null,
          balance: plan.liability.balance,
        }
      : null,
    monthState: state,
  };
}

async function plansWithRelations(ownerId: string): Promise<MonthlyPlan[]> {
  return planRepo().find({
    where: { userId: ownerId },
    relations: { defaultWallet: true, category: true, liability: { kindOption: true } },
    order: { dueDay: 'ASC', createdAt: 'ASC' },
  });
}

/**
 * Transitional bridge for liabilities created before MonthlyPlan existed. The liability row lock
 * and unique partial index make repeated/concurrent reads idempotent.
 */
export async function ensureLegacyPlansForOwner(ownerId: string): Promise<void> {
  await AppDataSource.transaction(async (manager) => {
    const liabilities = await manager
      .getRepository(Liability)
      .createQueryBuilder('liability')
      .where('liability.userId = :ownerId', { ownerId })
      .andWhere('liability.monthlyPayment IS NOT NULL')
      .orderBy('liability.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();

    for (const liability of liabilities) {
      const existing = await manager.findOne(MonthlyPlan, {
        where: { liabilityId: liability.id },
      });
      if (existing) continue;
      await manager.save(
        MonthlyPlan,
        manager.create(MonthlyPlan, {
          userId: ownerId,
          type: MonthlyPlanType.EXPENSE,
          kind: MonthlyPlanKind.EMI,
          title: `${liability.name} EMI`.slice(0, 120),
          amount: liability.monthlyPayment!,
          dueDay: DEFAULT_MONTHLY_PLAN_DUE_DAY,
          startMonth: `${portfolioToday().slice(0, 7)}-01`,
          endMonth: null,
          isActive: isPositive(liability.balance),
          defaultWalletId: null,
          categoryId: null,
          liabilityId: liability.id,
          note: null,
        }),
      );
    }
  });
}

/** Keep the old Liability.monthlyPayment field as an atomic compatibility mirror. */
export async function syncLiabilityMonthlyPlan(
  manager: EntityManager,
  ownerId: string,
  liability: Liability,
  monthlyPayment: string | null,
  dueDay?: number,
): Promise<void> {
  const existing = await manager.findOne(MonthlyPlan, {
    where: { liabilityId: liability.id, userId: ownerId },
  });
  if (monthlyPayment === null) {
    if (existing) {
      await manager.update(Transaction, { monthlyPlanId: existing.id }, { monthlyPlanId: null });
      await manager.remove(MonthlyPlan, existing);
    }
    return;
  }

  const amount = normalizePositiveMoney(monthlyPayment, 'monthlyPayment');
  if (existing) {
    existing.amount = amount;
    if (dueDay !== undefined) existing.dueDay = normalizeDueDay(dueDay);
    await manager.save(MonthlyPlan, existing);
    return;
  }

  await manager.save(
    MonthlyPlan,
    manager.create(MonthlyPlan, {
      userId: ownerId,
      type: MonthlyPlanType.EXPENSE,
      kind: MonthlyPlanKind.EMI,
      title: `${liability.name} EMI`.slice(0, 120),
      amount,
      dueDay: dueDay === undefined ? DEFAULT_MONTHLY_PLAN_DUE_DAY : normalizeDueDay(dueDay),
      startMonth: `${portfolioToday().slice(0, 7)}-01`,
      endMonth: null,
      isActive: isPositive(liability.balance),
      defaultWalletId: null,
      categoryId: null,
      liabilityId: liability.id,
      note: null,
    }),
  );
}

export async function listForOwner(
  ownerId: string,
  requestedMonth?: string,
): Promise<MonthlyPlanSnapshot> {
  const today = portfolioToday();
  const monthDate = normalizeMonth(requestedMonth ?? today.slice(0, 7));
  await ensureLegacyPlansForOwner(ownerId);
  const [user, plans] = await Promise.all([
    AppDataSource.getRepository(User).findOne({ where: { id: ownerId } }),
    plansWithRelations(ownerId),
  ]);
  if (!user) throw new NotFoundError('User not found.');

  const totals = await recordedTotalsForPlans(AppDataSource.manager, ownerId, plans, monthDate);
  const emiOpeningBalances = await emiOpeningBalancesForView(
    AppDataSource.manager,
    ownerId,
    plans,
    monthDate,
    today,
  );
  const calculated = plans.map((plan) => ({
    plan,
    state: calculatePlanState(
      plan,
      monthDate,
      totals.get(plan.id) ?? '0.00',
      emiOpeningBalances.get(plan.id),
      today,
    ),
  }));
  let expectedIncome = '0.00';
  let expectedExpense = '0.00';
  let remainingExpense = '0.00';
  let activeCount = 0;
  let dueCount = 0;
  let recordedCount = 0;

  for (const { plan, state } of calculated) {
    if (state.appliesToMonth) {
      activeCount += 1;
      if (plan.type === MonthlyPlanType.INCOME) {
        expectedIncome = addAggregate(expectedIncome, state.targetAmount);
      } else {
        expectedExpense = addAggregate(expectedExpense, state.targetAmount);
        remainingExpense = addAggregate(remainingExpense, state.publicState.remainingAmount);
      }
    }
    if (state.publicState.status === 'DUE' || state.publicState.status === 'OVERDUE') {
      dueCount += 1;
    }
    if (state.publicState.status === 'RECORDED') recordedCount += 1;
  }

  return {
    month: monthFromDate(monthDate),
    currency: user.baseCurrency.trim().toUpperCase(),
    summary: {
      expectedIncome,
      expectedExpense,
      remainingExpense,
      expectedRemainder: subtractAggregate(expectedIncome, expectedExpense),
      activeCount,
      dueCount,
      recordedCount,
    },
    plans: calculated.map(({ plan, state }) => toPublicPlan(plan, state.publicState)),
  };
}

export async function getForOwner(
  ownerId: string,
  id: string,
  requestedMonth?: string,
): Promise<PublicMonthlyPlan> {
  assertResourceId(id);
  const today = portfolioToday();
  const monthDate = normalizeMonth(requestedMonth ?? today.slice(0, 7));
  await ensureLegacyPlansForOwner(ownerId);
  const plan = await planRepo().findOne({
    where: { id, userId: ownerId },
    relations: { defaultWallet: true, category: true, liability: { kindOption: true } },
  });
  if (!plan) throw new NotFoundError('Monthly plan not found.');
  const totals = await recordedTotalsForPlans(AppDataSource.manager, ownerId, [plan], monthDate);
  const emiOpeningBalances = await emiOpeningBalancesForView(
    AppDataSource.manager,
    ownerId,
    [plan],
    monthDate,
    today,
  );
  return toPublicPlan(
    plan,
    calculatePlanState(
      plan,
      monthDate,
      totals.get(plan.id) ?? '0.00',
      emiOpeningBalances.get(plan.id),
      today,
    ).publicState,
  );
}

/**
 * Return the exact ledger rows that make up a plan's aggregate for one schedule month. Native
 * plan records follow scheduleMonth. For an EMI, older/direct liability payments use the same
 * legacy fallback as recordedTotalsForPlans so the visible history can never disagree with the
 * amount displayed on the card.
 */
export async function listRecordsForOwner(
  ownerId: string,
  id: string,
  requestedMonth?: string,
): Promise<transactionService.PublicRecordedTransaction[]> {
  const monthDate = normalizeMonth(requestedMonth ?? portfolioToday().slice(0, 7));
  await ensureLegacyPlansForOwner(ownerId);
  const plan = await loadOwnedPlan(AppDataSource.manager, ownerId, id);
  const { start, next } = monthBounds(monthDate);

  const directPredicate =
    '(transaction.monthlyPlanId = :planId AND transaction.scheduleMonth = :monthDate)';
  const legacyPredicate = plan.liabilityId
    ? ' OR (transaction.monthlyPlanId IS NULL AND transaction.liabilityId = :liabilityId AND ' +
      '(transaction.scheduleMonth = :monthDate OR (transaction.scheduleMonth IS NULL AND ' +
      'transaction.occurredAt >= :start AND transaction.occurredAt < :next)))'
    : '';
  const transactions = await transactionRepo()
    .createQueryBuilder('transaction')
    .innerJoinAndSelect('transaction.wallet', 'wallet')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.type IN (:...types)', {
      types: [TransactionType.INCOME, TransactionType.EXPENSE],
    })
    .andWhere(`(${directPredicate}${legacyPredicate})`, {
      planId: plan.id,
      monthDate,
      ...(plan.liabilityId ? { liabilityId: plan.liabilityId, start, next } : {}),
    })
    .orderBy('transaction.createdAt', 'DESC')
    .addOrderBy('transaction.id', 'DESC')
    .getMany();

  return transactions.map(transactionService.toPublicRecordedTransaction);
}

export async function create(
  ownerId: string,
  dto: CreateMonthlyPlanDto,
): Promise<PublicMonthlyPlan> {
  assertTypeAndKind(dto.type, dto.kind);
  assertLiabilityCreateFields(dto);
  const amount = normalizePositiveMoney(dto.amount, 'amount');
  const title = normalizeTitle(dto.title);
  const dueDay = normalizeDueDay(dto.dueDay);
  const startMonth = normalizeMonth(dto.startMonth, 'startMonth');
  const endMonth = dto.endMonth ? normalizeMonth(dto.endMonth, 'endMonth') : null;
  assertMonthRange(startMonth, endMonth);

  const id = await AppDataSource.transaction(async (manager) => {
    // A shared lock keeps baseCurrency stable against profile updates while remaining compatible
    // with the User FK key-share lock taken by concurrent transaction inserts. An exclusive lock
    // here could deadlock with a batch that already owns this plan's liability row.
    const user = await loadUser(manager, ownerId, 'pessimistic_read');
    const currency = user.baseCurrency.trim().toUpperCase();
    if (dto.defaultWalletId) {
      await loadOwnedWallet(manager, ownerId, dto.defaultWalletId, currency);
    }
    if (dto.categoryId) {
      await loadVisibleCategory(manager, ownerId, dto.categoryId, dto.type);
    }

    let liability: Liability | null = null;
    if (dto.kind === MonthlyPlanKind.EMI) {
      if (dto.liabilityMode === MonthlyPlanLiabilityMode.EXISTING) {
        liability = await loadOwnedLiability(manager, ownerId, dto.liabilityId!, true);
        if (!isPositive(liability.balance)) {
          throw new ValidationError('A settled liability cannot be linked to a new EMI plan.');
        }
        const existingPlan = await manager.findOne(MonthlyPlan, {
          where: { liabilityId: liability.id },
        });
        if (existingPlan) {
          throw new ConflictError('This liability already has a monthly EMI plan.');
        }
      } else {
        const installments = dto.remainingInstallments;
        if (!Number.isInteger(installments) || installments! < 1 || installments! > 1200) {
          throw new ValidationError('remainingInstallments must be an integer from 1 to 1200.');
        }
        if (!Object.values(LiabilityKind).includes(dto.liabilityKind!)) {
          throw new ValidationError('liabilityKind must be LOAN, CREDIT_CARD or OTHER.');
        }
        const kindOption = await portfolioKindService.resolveOwnedKindOption(
          manager,
          ownerId,
          PortfolioKindScope.LIABILITY,
          dto.liabilityKind!,
          dto.liabilityKindOptionId,
          'liabilityKindOptionId',
        );
        const balance = dto.outstandingBalance
          ? normalizePositiveMoney(dto.outstandingBalance, 'outstandingBalance')
          : multiplyByInteger(amount, installments!);
        liability = await manager.save(
          Liability,
          manager.create(Liability, {
            userId: ownerId,
            name: normalizeLiabilityName(dto.liabilityName),
            kind: dto.liabilityKind!,
            kindOptionId: kindOption?.id ?? null,
            kindOption,
            balance,
            monthlyPayment: amount,
            asOf: portfolioToday(),
            note: null,
          }),
        );
      }
    }

    const plan = await manager.save(
      MonthlyPlan,
      manager.create(MonthlyPlan, {
        userId: ownerId,
        type: dto.type,
        kind: dto.kind,
        title,
        amount,
        dueDay,
        startMonth,
        endMonth,
        isActive: dto.isActive ?? true,
        defaultWalletId: dto.defaultWalletId ?? null,
        categoryId: dto.categoryId ?? null,
        liabilityId: liability?.id ?? null,
        note: normalizeNote(dto.note),
      }),
    );
    if (liability) {
      liability.monthlyPayment = amount;
      await manager.save(Liability, liability);
    }
    return plan.id;
  });

  return getForOwner(ownerId, id);
}

export async function update(
  ownerId: string,
  id: string,
  dto: UpdateMonthlyPlanDto,
): Promise<PublicMonthlyPlan> {
  await AppDataSource.transaction(async (manager) => {
    const plan = await loadOwnedPlan(manager, ownerId, id, true);
    const user = await loadUser(manager, ownerId);

    const nextStart = dto.startMonth
      ? normalizeMonth(dto.startMonth, 'startMonth')
      : plan.startMonth;
    const hasEnd = Object.prototype.hasOwnProperty.call(dto, 'endMonth');
    const nextEnd = hasEnd
      ? dto.endMonth
        ? normalizeMonth(dto.endMonth, 'endMonth')
        : null
      : plan.endMonth;
    assertMonthRange(nextStart, nextEnd);

    if (dto.defaultWalletId) {
      await loadOwnedWallet(
        manager,
        ownerId,
        dto.defaultWalletId,
        user.baseCurrency.trim().toUpperCase(),
      );
    }
    if (dto.categoryId) {
      await loadVisibleCategory(manager, ownerId, dto.categoryId, plan.type);
    }

    if (dto.title !== undefined) plan.title = normalizeTitle(dto.title);
    if (dto.amount !== undefined) plan.amount = normalizePositiveMoney(dto.amount, 'amount');
    if (dto.dueDay !== undefined) plan.dueDay = normalizeDueDay(dto.dueDay);
    plan.startMonth = nextStart;
    plan.endMonth = nextEnd;
    if (dto.isActive !== undefined) plan.isActive = dto.isActive;
    if (Object.prototype.hasOwnProperty.call(dto, 'defaultWalletId')) {
      plan.defaultWalletId = dto.defaultWalletId ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'categoryId')) {
      plan.categoryId = dto.categoryId ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(dto, 'note')) plan.note = normalizeNote(dto.note);
    await manager.save(MonthlyPlan, plan);

    if (plan.liabilityId && dto.amount !== undefined) {
      const liability = await loadOwnedLiability(manager, ownerId, plan.liabilityId, true);
      liability.monthlyPayment = plan.amount;
      await manager.save(Liability, liability);
    }
  });
  return getForOwner(ownerId, id);
}

export async function remove(ownerId: string, id: string): Promise<void> {
  await AppDataSource.transaction(async (manager) => {
    const plan = await loadOwnedPlan(manager, ownerId, id, true);
    if (plan.liabilityId) {
      const liability = await loadOwnedLiability(manager, ownerId, plan.liabilityId, true);
      liability.monthlyPayment = null;
      await manager.save(Liability, liability);
    }
    await manager.update(Transaction, { monthlyPlanId: plan.id }, { monthlyPlanId: null });
    await manager.remove(MonthlyPlan, plan);
  });
}

function assertRecordRequest(dto: MonthlyPlanRecordDto): {
  scheduleMonth: string;
  occurredAt: string;
} {
  if (!Object.values(MonthlyPlanRecordMode).includes(dto.mode)) {
    throw new ValidationError('mode must be SCHEDULED, CUSTOM or FULL.');
  }
  const scheduleMonth = normalizeMonth(dto.scheduleMonth, 'scheduleMonth');
  if (scheduleMonth > `${portfolioToday().slice(0, 7)}-01`) {
    throw new ValidationError('A future scheduleMonth cannot be recorded yet.');
  }
  if (typeof dto.occurredAt !== 'string' || !isValidPortfolioAsOfDate(dto.occurredAt.trim())) {
    throw new ValidationError(
      'occurredAt must be a valid YYYY-MM-DD date that is not in the future.',
    );
  }
  if (dto.mode === MonthlyPlanRecordMode.CUSTOM) {
    normalizePositiveMoney(dto.amount, 'amount');
  } else if (dto.amount !== undefined) {
    throw new ValidationError('amount is only allowed when mode is CUSTOM.');
  }
  return { scheduleMonth, occurredAt: dto.occurredAt.trim() };
}

function assertBatchRecordRequest(dto: MonthlyPlanBatchRecordDto): {
  scheduleMonth: string;
  occurredAt: string;
  items: Array<{ planId: string; walletId: string; expectedRemainingAmount: string }>;
} {
  const { scheduleMonth, occurredAt } = assertRecordRequest({
    mode: MonthlyPlanRecordMode.SCHEDULED,
    scheduleMonth: dto.scheduleMonth,
    occurredAt: dto.occurredAt,
  });
  if (!Array.isArray(dto.items) || dto.items.length < 1 || dto.items.length > 50) {
    throw new ValidationError('Select between 1 and 50 due monthly items.');
  }

  const seenPlanIds = new Set<string>();
  const items = dto.items.map((item) => {
    if (!item || !isUUID(item.planId)) {
      throw new ValidationError('planId must be a valid plan id.');
    }
    if (!isUUID(item.walletId)) {
      throw new ValidationError('walletId must be a valid wallet id.');
    }
    const expectedRemainingAmount = normalizePositiveMoney(
      item.expectedRemainingAmount,
      'expectedRemainingAmount',
    );
    if (seenPlanIds.has(item.planId)) {
      throw new ValidationError('Each monthly plan can appear only once in a batch.');
    }
    seenPlanIds.add(item.planId);
    return { planId: item.planId, walletId: item.walletId, expectedRemainingAmount };
  });

  return { scheduleMonth, occurredAt, items };
}

/**
 * Record several due items only after one explicit review. Every plan, liability, wallet and
 * Transaction update shares one database transaction, so a stale/invalid row rolls back the
 * entire reviewed batch instead of leaving the month half recorded.
 */
export async function recordBatch(
  ownerId: string,
  dto: MonthlyPlanBatchRecordDto,
): Promise<MonthlyPlanBatchRecordResult> {
  const { scheduleMonth, occurredAt, items } = assertBatchRecordRequest(dto);
  const orderedItems = [...items].sort((left, right) => left.planId.localeCompare(right.planId));

  return AppDataSource.transaction(async (manager) => {
    // Stable UUID ordering prevents two overlapping batches from locking child rows backwards.
    // Do not take an exclusive User lock here: ordinary record/payment flows lock a child first,
    // then acquire a User FK key-share lock when inserting, which would create an inverse cycle.
    const plansById = new Map<string, MonthlyPlan>();
    for (const item of orderedItems) {
      const plan = await loadOwnedPlan(manager, ownerId, item.planId, true);
      plansById.set(plan.id, plan);
    }
    const user = await loadUser(manager, ownerId);

    const liabilitiesById = new Map<string, Liability>();
    const liabilityIds = [
      ...new Set(
        orderedItems
          .map(({ planId }) => plansById.get(planId)?.liabilityId)
          .filter((id): id is string => Boolean(id)),
      ),
    ].sort();
    for (const liabilityId of liabilityIds) {
      liabilitiesById.set(
        liabilityId,
        await loadOwnedLiability(manager, ownerId, liabilityId, true),
      );
    }

    const walletsById = new Map<string, Wallet>();
    const walletIds = [...new Set(orderedItems.map(({ walletId }) => walletId))].sort();
    for (const walletId of walletIds) {
      walletsById.set(
        walletId,
        await loadOwnedWallet(
          manager,
          ownerId,
          walletId,
          user.baseCurrency.trim().toUpperCase(),
          true,
        ),
      );
    }

    const plans = orderedItems.map(({ planId }) => {
      const plan = plansById.get(planId)!;
      plan.liability = plan.liabilityId ? (liabilitiesById.get(plan.liabilityId) ?? null) : null;
      return plan;
    });
    const totals = await recordedTotalsForPlans(manager, ownerId, plans, scheduleMonth);
    const emiOpeningBalances = await emiOpeningBalancesForPlans(
      manager,
      ownerId,
      plans,
      scheduleMonth,
    );
    const transactionIdsByPlan = new Map<string, string>();
    const walletDeltas = new Map<string, string>();

    for (const item of orderedItems) {
      const plan = plansById.get(item.planId)!;
      const state = calculatePlanState(
        plan,
        scheduleMonth,
        totals.get(plan.id) ?? '0.00',
        emiOpeningBalances.get(plan.id),
      );
      if (compareExact(state.publicState.remainingAmount, item.expectedRemainingAmount) !== 0) {
        throw new ConflictError(
          `${plan.title} changed after review. Review the due items again before recording.`,
        );
      }
      if (!plan.isActive) throw new ValidationError(`${plan.title} is paused.`);
      if (scheduleMonth < plan.startMonth || (plan.endMonth && scheduleMonth > plan.endMonth)) {
        throw new ValidationError(`${plan.title} does not apply to the selected month.`);
      }
      if (plan.kind === MonthlyPlanKind.EMI && !plan.liability) {
        throw new ValidationError(`${plan.title} no longer has a linked liability.`);
      }
      if (plan.liability && !isPositive(plan.liability.balance)) {
        throw new ValidationError(`${plan.title}'s linked liability is already settled.`);
      }
      if (state.publicState.status !== 'DUE' && state.publicState.status !== 'OVERDUE') {
        throw new ValidationError(`${plan.title} is no longer due or overdue.`);
      }
      if (!positiveAggregate(state.publicState.remainingAmount)) {
        throw new ValidationError(`${plan.title} has no remaining scheduled amount.`);
      }
      const amount = toStored(state.publicState.remainingAmount);
      if (plan.liability && compareExact(amount, plan.liability.balance) > 0) {
        throw new ValidationError(`${plan.title}'s amount exceeds its outstanding liability.`);
      }
      if (plan.categoryId) {
        await loadVisibleCategory(manager, ownerId, plan.categoryId, plan.type);
      }

      if (plan.liability) {
        plan.liability.balance = subtract(plan.liability.balance, amount);
        plan.liability.asOf = portfolioToday();
        await manager.save(Liability, plan.liability);
      }

      const wallet = walletsById.get(item.walletId)!;
      const transaction = manager.create(Transaction, {
        userId: ownerId,
        walletId: wallet.id,
        toWalletId: null,
        categoryId: plan.categoryId,
        liabilityId: plan.liability?.id ?? null,
        monthlyPlanId: plan.id,
        scheduleMonth,
        type:
          plan.type === MonthlyPlanType.INCOME ? TransactionType.INCOME : TransactionType.EXPENSE,
        amount,
        title: plan.title,
        note: plan.note,
        receiptUrl: null,
        occurredAt,
      });
      await manager.save(Transaction, transaction);
      transactionIdsByPlan.set(plan.id, transaction.id);

      const currentDelta = walletDeltas.get(wallet.id) ?? '0.00';
      walletDeltas.set(
        wallet.id,
        plan.type === MonthlyPlanType.INCOME
          ? addAggregate(currentDelta, amount)
          : subtractAggregate(currentDelta, amount),
      );
    }

    // Apply the net effect once per wallet. This makes an income and expense in the same reviewed
    // batch order-independent and avoids a false numeric overflow from an intermediate balance.
    for (const walletId of walletIds) {
      const wallet = walletsById.get(walletId)!;
      wallet.balance = toStored(addAggregate(wallet.balance, walletDeltas.get(walletId) ?? '0.00'));
      await manager.save(Wallet, wallet);
    }

    // Hydrate the response before the transaction commits. Returning a captured snapshot avoids a
    // second, post-commit read racing with another request that edits or reverses these records.
    if (plans.some((plan) => plan.type === MonthlyPlanType.EXPENSE)) {
      await notifyOverBudget(ownerId, occurredAt, manager);
    }
    const hydratedPlans = await manager.find(MonthlyPlan, {
      where: { id: In(items.map(({ planId }) => planId)), userId: ownerId },
      relations: { defaultWallet: true, category: true, liability: { kindOption: true } },
    });
    const postRecordTotals = await recordedTotalsForPlans(
      manager,
      ownerId,
      hydratedPlans,
      scheduleMonth,
    );
    const postRecordEmiOpenings = await emiOpeningBalancesForPlans(
      manager,
      ownerId,
      hydratedPlans,
      scheduleMonth,
    );
    const publicPlansById = new Map(
      hydratedPlans.map((plan) => [
        plan.id,
        toPublicPlan(
          plan,
          calculatePlanState(
            plan,
            scheduleMonth,
            postRecordTotals.get(plan.id) ?? '0.00',
            postRecordEmiOpenings.get(plan.id),
          ).publicState,
        ),
      ]),
    );

    const transactionIds = items.map(({ planId }) => {
      const transactionId = transactionIdsByPlan.get(planId);
      if (!transactionId) {
        throw new ConflictError('The recorded batch could not be hydrated completely.');
      }
      return transactionId;
    });
    const hydratedTransactions = await manager.find(Transaction, {
      where: { id: In(transactionIds), userId: ownerId },
      relations: {
        wallet: true,
        toWallet: true,
        category: true,
        liability: true,
        monthlyPlan: true,
      },
    });
    const publicTransactionsById = new Map(
      hydratedTransactions.map((transaction) => [
        transaction.id,
        transactionService.toPublicTransaction(transaction),
      ]),
    );
    const publicMonth = monthFromDate(scheduleMonth);
    const responsePlans = items.map(({ planId }) => {
      const plan = publicPlansById.get(planId);
      if (!plan) {
        throw new ConflictError('The recorded batch could not be hydrated completely.');
      }
      return plan;
    });
    const responseTransactions = transactionIds.map((transactionId) => {
      const transaction = publicTransactionsById.get(transactionId);
      if (!transaction) {
        throw new ConflictError('The recorded batch could not be hydrated completely.');
      }
      return transaction;
    });

    return {
      scheduleMonth: publicMonth,
      plans: responsePlans,
      transactions: responseTransactions,
    };
  });
}

export async function record(
  ownerId: string,
  id: string,
  dto: MonthlyPlanRecordDto,
): Promise<MonthlyPlanRecordResult> {
  assertResourceId(id);
  const { scheduleMonth, occurredAt } = assertRecordRequest(dto);
  const transactionId = await AppDataSource.transaction(async (manager) => {
    const plan = await loadOwnedPlan(manager, ownerId, id, true);
    if (!plan.isActive) throw new ValidationError('This monthly plan is paused.');
    if (scheduleMonth < plan.startMonth || (plan.endMonth && scheduleMonth > plan.endMonth)) {
      throw new ValidationError('This monthly plan does not apply to the selected scheduleMonth.');
    }

    const user = await loadUser(manager, ownerId);
    let liability: Liability | null = null;
    if (plan.liabilityId) {
      liability = await loadOwnedLiability(manager, ownerId, plan.liabilityId, true);
      plan.liability = liability;
      if (!isPositive(liability.balance)) {
        throw new ValidationError('The linked liability has no outstanding balance to pay.');
      }
    } else if (plan.kind === MonthlyPlanKind.EMI) {
      throw new ValidationError('This EMI plan no longer has a linked liability.');
    }

    const totals = await recordedTotalsForPlans(manager, ownerId, [plan], scheduleMonth);
    const emiOpeningBalances = await emiOpeningBalancesForPlans(
      manager,
      ownerId,
      [plan],
      scheduleMonth,
    );
    const state = calculatePlanState(
      plan,
      scheduleMonth,
      totals.get(plan.id) ?? '0.00',
      emiOpeningBalances.get(plan.id),
    );
    let amount: string;
    switch (dto.mode) {
      case MonthlyPlanRecordMode.SCHEDULED:
        if (!positiveAggregate(state.publicState.remainingAmount)) {
          throw new ValidationError(
            'This monthly plan is already recorded; its scheduled target is already satisfied for the selected month.',
          );
        }
        amount = toStored(state.publicState.remainingAmount);
        break;
      case MonthlyPlanRecordMode.CUSTOM:
        amount = normalizePositiveMoney(dto.amount, 'amount');
        break;
      case MonthlyPlanRecordMode.FULL:
        if (!liability) {
          throw new ValidationError('FULL is only allowed for an EMI plan linked to a liability.');
        }
        amount = toStored(liability.balance);
        break;
    }

    if (liability && compareExact(amount, liability.balance) > 0) {
      throw new ValidationError('amount cannot exceed the outstanding liability balance.');
    }

    const walletId = dto.walletId ?? plan.defaultWalletId;
    if (!walletId) {
      throw new ValidationError('walletId is required because this plan has no default wallet.');
    }
    const wallet = await loadOwnedWallet(
      manager,
      ownerId,
      walletId,
      user.baseCurrency.trim().toUpperCase(),
      true,
    );
    if (plan.categoryId) {
      await loadVisibleCategory(manager, ownerId, plan.categoryId, plan.type);
    }

    if (liability) {
      liability.balance = subtract(liability.balance, amount);
      liability.asOf = portfolioToday();
      await manager.save(Liability, liability);
    }

    const transaction = manager.create(Transaction, {
      userId: ownerId,
      walletId: wallet.id,
      toWalletId: null,
      categoryId: plan.categoryId,
      liabilityId: liability?.id ?? null,
      monthlyPlanId: plan.id,
      scheduleMonth,
      type: plan.type === MonthlyPlanType.INCOME ? TransactionType.INCOME : TransactionType.EXPENSE,
      amount,
      title: plan.title,
      note: normalizeNote(dto.note) ?? plan.note,
      receiptUrl: null,
      occurredAt,
    });
    await transactionService.applyEffect(
      manager,
      ownerId,
      transaction,
      1,
      new Map([[wallet.id, wallet]]),
    );
    await manager.save(Transaction, transaction);
    if (transaction.type === TransactionType.EXPENSE) {
      await notifyOverBudget(ownerId, occurredAt, manager);
    }
    return transaction.id;
  });

  const [plan, transaction] = await Promise.all([
    getForOwner(ownerId, id, monthFromDate(scheduleMonth)),
    transactionService.getForOwner(ownerId, transactionId),
  ]);
  return { plan, transaction };
}

export async function reverseRecord(
  ownerId: string,
  id: string,
  transactionId: string,
): Promise<MonthlyPlanReversalResult> {
  assertResourceId(id);
  assertResourceId(transactionId);
  const preview = await transactionRepo().findOne({
    where: { id: transactionId, userId: ownerId, monthlyPlanId: id },
  });
  if (!preview?.scheduleMonth) throw new NotFoundError('Monthly-plan record not found.');
  const responseMonth = monthFromDate(preview.scheduleMonth);
  let storedReceiptUrl: string | null = null;

  await AppDataSource.transaction(async (manager) => {
    await loadOwnedPlan(manager, ownerId, id, true);
    let liability: Liability | null = null;
    if (preview.liabilityId) {
      liability = await loadOwnedLiability(manager, ownerId, preview.liabilityId, true);
    }
    const transaction = await manager.findOne(Transaction, {
      where: { id: transactionId, userId: ownerId, monthlyPlanId: id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!transaction) throw new NotFoundError('Monthly-plan record not found.');
    const wallet = await loadOwnedWallet(
      manager,
      ownerId,
      transaction.walletId,
      (await loadUser(manager, ownerId)).baseCurrency.trim().toUpperCase(),
      true,
    );

    await transactionService.applyEffect(
      manager,
      ownerId,
      transaction,
      -1,
      new Map([[wallet.id, wallet]]),
    );
    if (liability) {
      liability.balance = add(liability.balance, transaction.amount);
      liability.asOf = portfolioToday();
      await manager.save(Liability, liability);
    }
    storedReceiptUrl = transaction.receiptUrl;
    await manager.remove(Transaction, transaction);
  });

  if (storedReceiptUrl) {
    try {
      await localStorageService.removePublicUrl(storedReceiptUrl);
    } catch (error) {
      console.error('Failed to clean up reversed monthly-plan receipt:', error);
    }
  }

  return {
    plan: await getForOwner(ownerId, id, responseMonth),
    transactionId,
    deleted: true,
  };
}

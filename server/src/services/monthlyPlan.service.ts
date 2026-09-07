import { isUUID } from 'class-validator';
import { EntityManager, IsNull } from 'typeorm';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { AppDataSource } from '../config/data-source';
import {
  CreateMonthlyPlanDto,
  isValidPlanMonth,
  MonthlyPlanLiabilityMode,
  MonthlyPlanRecordDto,
  MonthlyPlanRecordMode,
  UpdateMonthlyPlanDto,
} from '../dto/monthlyPlan.dto';
import { isValidPortfolioAsOfDate, portfolioToday } from '../dto/portfolio.dto';
import { Category, CategoryKind } from '../entities/Category';
import { Liability, LiabilityKind } from '../entities/Liability';
import { MonthlyPlan, MonthlyPlanKind, MonthlyPlanType } from '../entities/MonthlyPlan';
import { Transaction, TransactionType } from '../entities/Transaction';
import { User } from '../entities/User';
import { Wallet, WalletType } from '../entities/Wallet';
import {
  add,
  addAggregate,
  isPositive,
  multiplyByInteger,
  subtract,
  subtractAggregate,
  toAggregate,
  toStored,
} from '../utils/money';
import { localStorageService } from './localStorage.service';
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
    balance: string;
  } | null;
  monthState: MonthlyPlanMonthState;
}

export interface MonthlyPlanSummary {
  expectedIncome: string;
  expectedExpense: string;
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

async function loadUser(manager: EntityManager, ownerId: string, lock = false): Promise<User> {
  const user = await manager.findOne(User, {
    where: { id: ownerId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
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
  if (plan.kind === MonthlyPlanKind.EMI && plan.liability) {
    // A payment can be assigned to this schedule month but happen shortly before its first day.
    // In that case recordedAmount is the strongest evidence of the obligation that was paid.
    const openingDebt = maximumExact(
      toAggregate(reconstructedOpeningDebt ?? plan.liability.balance),
      recordedAmount,
    );
    targetAmount = minimumExact(plan.amount, openingDebt);
    const selectedIsHistorical = monthDate < `${today.slice(0, 7)}-01`;
    hasEmiObligation = selectedIsHistorical
      ? positiveAggregate(openingDebt)
      : isPositive(plan.liability.balance) || positiveAggregate(recordedAmount);
  } else if (plan.kind === MonthlyPlanKind.EMI) {
    hasEmiObligation = false;
  }
  const rawRemaining = subtractAggregate(targetAmount, recordedAmount);
  const remainingAmount = positiveAggregate(rawRemaining) ? rawRemaining : '0.00';
  const recordedThisMonth = positiveAggregate(recordedAmount) && remainingAmount === '0.00';
  const dueOn = dueDateForMonth(monthDate, plan.dueDay);
  const appliesToMonth =
    plan.isActive &&
    monthDate >= plan.startMonth &&
    (!plan.endMonth || monthDate <= plan.endMonth) &&
    (plan.kind !== MonthlyPlanKind.EMI || hasEmiObligation);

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
          balance: plan.liability.balance,
        }
      : null,
    monthState: state,
  };
}

async function plansWithRelations(ownerId: string): Promise<MonthlyPlan[]> {
  return planRepo().find({
    where: { userId: ownerId },
    relations: { defaultWallet: true, category: true, liability: true },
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
  const monthDate = normalizeMonth(requestedMonth ?? portfolioToday().slice(0, 7));
  await ensureLegacyPlansForOwner(ownerId);
  const [user, plans] = await Promise.all([
    AppDataSource.getRepository(User).findOne({ where: { id: ownerId } }),
    plansWithRelations(ownerId),
  ]);
  if (!user) throw new NotFoundError('User not found.');

  const totals = await recordedTotalsForPlans(AppDataSource.manager, ownerId, plans, monthDate);
  const emiOpeningBalances = await emiOpeningBalancesForPlans(
    AppDataSource.manager,
    ownerId,
    plans,
    monthDate,
  );
  const calculated = plans.map((plan) => ({
    plan,
    state: calculatePlanState(
      plan,
      monthDate,
      totals.get(plan.id) ?? '0.00',
      emiOpeningBalances.get(plan.id),
    ),
  }));
  let expectedIncome = '0.00';
  let expectedExpense = '0.00';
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
  const monthDate = normalizeMonth(requestedMonth ?? portfolioToday().slice(0, 7));
  await ensureLegacyPlansForOwner(ownerId);
  const plan = await planRepo().findOne({
    where: { id, userId: ownerId },
    relations: { defaultWallet: true, category: true, liability: true },
  });
  if (!plan) throw new NotFoundError('Monthly plan not found.');
  const totals = await recordedTotalsForPlans(AppDataSource.manager, ownerId, [plan], monthDate);
  const emiOpeningBalances = await emiOpeningBalancesForPlans(
    AppDataSource.manager,
    ownerId,
    [plan],
    monthDate,
  );
  return toPublicPlan(
    plan,
    calculatePlanState(
      plan,
      monthDate,
      totals.get(plan.id) ?? '0.00',
      emiOpeningBalances.get(plan.id),
    ).publicState,
  );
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
    const user = await loadUser(manager, ownerId, true);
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
        const balance = dto.outstandingBalance
          ? normalizePositiveMoney(dto.outstandingBalance, 'outstandingBalance')
          : multiplyByInteger(amount, installments!);
        liability = await manager.save(
          Liability,
          manager.create(Liability, {
            userId: ownerId,
            name: normalizeLiabilityName(dto.liabilityName),
            kind: dto.liabilityKind!,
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

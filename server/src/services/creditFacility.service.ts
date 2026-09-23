import { isUUID } from 'class-validator';
import { EntityManager, IsNull } from 'typeorm';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { AppDataSource } from '../config/data-source';
import {
  CorrectCreditLiabilityDto,
  CreateCreditFacilityDto,
  CreditUsageDto,
  UpdateCreditFacilityDto,
} from '../dto/creditFacility.dto';
import { isValidPlanMonth } from '../dto/monthlyPlan.dto';
import { isValidPortfolioAsOfDate, portfolioToday } from '../dto/portfolio.dto';
import { Category, CategoryKind } from '../entities/Category';
import {
  CreditFacility,
  CreditFacilityKind,
  CreditFacilityStatus,
} from '../entities/CreditFacility';
import { Liability, LiabilityKind } from '../entities/Liability';
import { MonthlyPlan } from '../entities/MonthlyPlan';
import { User } from '../entities/User';
import { Wallet } from '../entities/Wallet';
import { addAggregate, isPositive, subtractAggregate, toAggregate, toStored } from '../utils/money';
import { syncLiabilityMonthlyPlan } from './monthlyPlan.service';
import { listLiabilitiesForOwner, PublicLiability } from './portfolio.service';

export interface PublicCreditFacility {
  id: string;
  name: string;
  provider: string | null;
  kind: CreditFacilityKind;
  creditLimit: string;
  status: CreditFacilityStatus;
  statementDay: number | null;
  paymentDueDay: number | null;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
  usedCredit: string;
  availableCredit: string;
  overLimit: string;
  utilizationPercent: string;
  liabilities: PublicLiability[];
}

export interface CreditFacilitySnapshot {
  summary: {
    currency: string;
    totalLimit: string;
    totalUsed: string;
    totalAvailable: string;
    totalOverLimit: string;
    facilityCount: number;
    activeCount: number;
  };
  facilities: PublicCreditFacility[];
}

function assertId(value: string): void {
  if (!isUUID(value)) throw new ValidationError('id must be a valid UUID.');
}

function requiredText(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ValidationError(`${field} is required.`);
  }
  const text = value.trim();
  if (text.length > max) throw new ValidationError(`${field} is too long (max ${max} characters).`);
  return text;
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new ValidationError(`${field} must be text or null.`);
  const text = value.trim();
  if (text.length > max) throw new ValidationError(`${field} is too long (max ${max} characters).`);
  return text || null;
}

function optionalDay(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 31) {
    throw new ValidationError(`${field} must be an integer from 1 to 31.`);
  }
  return value as number;
}

function money(value: unknown, field: string, allowZero = false): string {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new ValidationError(`${field} must be a money amount.`);
  }
  const stored = toStored(value);
  if (stored.startsWith('-') || (!allowZero && !isPositive(stored))) {
    throw new ValidationError(`${field} must be ${allowZero ? 'non-negative' : 'greater than 0'}.`);
  }
  return stored;
}

function asOfDate(value: unknown): string {
  if (!isValidPortfolioAsOfDate(value)) {
    throw new ValidationError('asOf must be a valid YYYY-MM-DD date that is not in the future.');
  }
  return value;
}

function assertKind(value: unknown): asserts value is CreditFacilityKind {
  if (!Object.values(CreditFacilityKind).includes(value as CreditFacilityKind)) {
    throw new ValidationError('kind must be CREDIT_CARD, PAY_LATER, CREDIT_LINE or OTHER.');
  }
}

function assertStatus(value: unknown): asserts value is CreditFacilityStatus {
  if (!Object.values(CreditFacilityStatus).includes(value as CreditFacilityStatus)) {
    throw new ValidationError('status must be ACTIVE, FROZEN or CLOSED.');
  }
}

function assertOverLimitFlag(value: unknown): void {
  if (value !== undefined && typeof value !== 'boolean') {
    throw new ValidationError('allowOverLimit must be a boolean.');
  }
}

// Aggregate totals may legitimately exceed a single numeric(14,2) column's capacity.
function minorUnits(value: string): bigint {
  return BigInt(toAggregate(value).replace('.', ''));
}

function zeroFloor(value: string): string {
  return value.startsWith('-') ? '0.00' : value;
}

function utilization(used: string, limit: string): string {
  const denominator = minorUnits(limit);
  // Exact percentage rounded to two decimal places, never a floating-point division.
  const hundredths = (minorUnits(used) * 10000n + denominator / 2n) / denominator;
  return `${hundredths / 100n}.${(hundredths % 100n).toString().padStart(2, '0')}`;
}

function toPublic(
  facility: CreditFacility,
  allLiabilities: PublicLiability[],
): PublicCreditFacility {
  const liabilities = allLiabilities.filter((item) => item.creditFacilityId === facility.id);
  const usedCredit = liabilities.reduce((total, item) => addAggregate(total, item.balance), '0.00');
  return {
    id: facility.id,
    name: facility.name,
    provider: facility.provider,
    kind: facility.kind,
    creditLimit: facility.creditLimit,
    status: facility.status,
    statementDay: facility.statementDay,
    paymentDueDay: facility.paymentDueDay,
    note: facility.note,
    createdAt: facility.createdAt,
    updatedAt: facility.updatedAt,
    usedCredit,
    availableCredit: zeroFloor(subtractAggregate(facility.creditLimit, usedCredit)),
    overLimit: zeroFloor(subtractAggregate(usedCredit, facility.creditLimit)),
    utilizationPercent: utilization(usedCredit, facility.creditLimit),
    liabilities,
  };
}

async function loadUser(manager: EntityManager, ownerId: string, lock = false): Promise<User> {
  const user = await manager.findOne(User, {
    where: { id: ownerId },
    ...(lock ? { lock: { mode: 'pessimistic_read' as const } } : {}),
  });
  if (!user) throw new NotFoundError('User not found.');
  return user;
}

async function loadFacility(
  manager: EntityManager,
  ownerId: string,
  id: string,
  lock = false,
): Promise<CreditFacility> {
  assertId(id);
  const facility = await manager.findOne(CreditFacility, {
    where: { id, userId: ownerId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!facility) throw new NotFoundError('Credit facility not found.');
  return facility;
}

async function usedCreditFor(
  manager: EntityManager,
  ownerId: string,
  facilityId: string,
): Promise<string> {
  const row = await manager
    .createQueryBuilder(Liability, 'liability')
    .select('COALESCE(SUM(liability.balance), 0)', 'used')
    .where('liability.userId = :ownerId AND liability.creditFacilityId = :facilityId', {
      ownerId,
      facilityId,
    })
    .getRawOne<{ used: string }>();
  return toAggregate(row?.used ?? '0');
}

function assertWithinLimit(
  facility: CreditFacility,
  total: string,
  allowOverLimit?: boolean,
): void {
  assertOverLimitFlag(allowOverLimit);
  if (minorUnits(total) > minorUnits(facility.creditLimit) && allowOverLimit !== true) {
    throw new ConflictError(
      'This would exceed the credit limit. Confirm the over-limit amount explicitly to record it.',
    );
  }
}

// Existing financial actions acquire monthly plan -> liability -> wallet. Keep that prefix here,
// then acquire the facility. A new use locks only its facility and inserts a NEW liability;
// it must never lock existing liabilities after the facility (which would deadlock repayments).
async function lockOwnedLiability(
  manager: EntityManager,
  ownerId: string,
  liabilityId: string,
): Promise<Liability> {
  assertId(liabilityId);
  await manager.findOne(MonthlyPlan, {
    where: { userId: ownerId, liabilityId },
    lock: { mode: 'pessimistic_write' },
  });
  const liability = await manager.findOne(Liability, {
    where: { id: liabilityId, userId: ownerId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!liability) throw new NotFoundError('Liability not found.');
  return liability;
}

async function insertUsage(
  manager: EntityManager,
  user: User,
  facility: CreditFacility,
  dto: CreditUsageDto,
  openingBalance = false,
): Promise<void> {
  // Importing debt that already exists on a closed/frozen facility is not new borrowing.
  if (!openingBalance && facility.status !== CreditFacilityStatus.ACTIVE) {
    throw new ConflictError('Only an active credit facility can record new usage.');
  }
  const name = requiredText(dto.name, 'name', 100);
  const amount = money(dto.amount, 'amount');
  const asOf = asOfDate(dto.asOf);
  const note = optionalText(dto.note, 'note', 1000);
  const monthlyPayment =
    dto.monthlyPayment == null ? null : money(dto.monthlyPayment, 'monthlyPayment');
  const dueDay = optionalDay(dto.monthlyPaymentDueDay, 'monthlyPaymentDueDay');
  if (dto.startMonth != null && !isValidPlanMonth(dto.startMonth)) {
    throw new ValidationError('startMonth must be a valid month in YYYY-MM format.');
  }
  if (
    monthlyPayment === null &&
    (dueDay !== null ||
      dto.startMonth != null ||
      dto.defaultWalletId != null ||
      dto.categoryId != null)
  ) {
    throw new ValidationError(
      'Set a monthlyPayment before adding EMI schedule or account details.',
    );
  }
  if (dto.defaultWalletId != null) {
    assertId(dto.defaultWalletId);
    const wallet = await manager.findOneBy(Wallet, { id: dto.defaultWalletId, userId: user.id });
    if (!wallet) throw new NotFoundError('Wallet not found.');
    if (wallet.currency.trim().toUpperCase() !== user.baseCurrency.trim().toUpperCase()) {
      throw new ValidationError(
        `Wallet currency must match the credit currency (${user.baseCurrency.trim()}).`,
      );
    }
  }
  if (dto.categoryId != null) {
    assertId(dto.categoryId);
    const category = await manager.findOneBy(Category, [
      { id: dto.categoryId, userId: user.id },
      { id: dto.categoryId, userId: IsNull() },
    ]);
    if (!category) throw new NotFoundError('Category not found.');
    if (category.kind !== CategoryKind.EXPENSE) {
      throw new ValidationError('An EMI requires an EXPENSE category.');
    }
  }
  const used = await usedCreditFor(manager, user.id, facility.id);
  assertWithinLimit(facility, addAggregate(used, amount), dto.allowOverLimit);
  const liability = await manager.save(
    Liability,
    manager.create(Liability, {
      userId: user.id,
      creditFacilityId: facility.id,
      name,
      kind:
        facility.kind === CreditFacilityKind.CREDIT_CARD
          ? LiabilityKind.CREDIT_CARD
          : LiabilityKind.OTHER,
      kindOptionId: null,
      balance: amount,
      monthlyPayment,
      asOf,
      note,
    }),
  );
  if (monthlyPayment !== null) {
    await syncLiabilityMonthlyPlan(
      manager,
      user.id,
      liability,
      monthlyPayment,
      dueDay ?? facility.paymentDueDay ?? undefined,
    );
    await manager.update(
      MonthlyPlan,
      { userId: user.id, liabilityId: liability.id },
      {
        startMonth: `${dto.startMonth ?? portfolioToday().slice(0, 7)}-01`,
        defaultWalletId: dto.defaultWalletId ?? null,
        categoryId: dto.categoryId ?? null,
      },
    );
  }
}

export async function snapshotForOwner(ownerId: string): Promise<CreditFacilitySnapshot> {
  const [user, facilities, liabilities] = await Promise.all([
    loadUser(AppDataSource.manager, ownerId),
    AppDataSource.getRepository(CreditFacility).find({
      where: { userId: ownerId },
      order: { createdAt: 'DESC', id: 'ASC' },
    }),
    listLiabilitiesForOwner(ownerId),
  ]);
  const visible = facilities.map((facility) => toPublic(facility, liabilities));
  const total = (field: 'creditLimit' | 'usedCredit' | 'overLimit') =>
    visible.reduce((sum, facility) => addAggregate(sum, facility[field]), '0.00');
  const active = visible.filter((facility) => facility.status === CreditFacilityStatus.ACTIVE);
  return {
    summary: {
      currency: user.baseCurrency.trim(),
      totalLimit: total('creditLimit'),
      totalUsed: total('usedCredit'),
      totalAvailable: active.reduce(
        (sum, facility) => addAggregate(sum, facility.availableCredit),
        '0.00',
      ),
      totalOverLimit: total('overLimit'),
      facilityCount: visible.length,
      activeCount: active.length,
    },
    facilities: visible,
  };
}

export async function getForOwner(ownerId: string, id: string): Promise<PublicCreditFacility> {
  const facility = await loadFacility(AppDataSource.manager, ownerId, id);
  return toPublic(facility, await listLiabilitiesForOwner(ownerId));
}

export async function create(
  ownerId: string,
  dto: CreateCreditFacilityDto,
): Promise<PublicCreditFacility> {
  assertKind(dto.kind);
  const status = dto.status === undefined ? CreditFacilityStatus.ACTIVE : dto.status;
  assertStatus(status);
  const id = await AppDataSource.transaction(async (manager) => {
    // Base currency is implicit. A shared user lock serializes this with profile currency changes.
    const user = await loadUser(manager, ownerId, true);
    const facility = await manager.save(
      CreditFacility,
      manager.create(CreditFacility, {
        userId: ownerId,
        name: requiredText(dto.name, 'name', 100),
        provider: optionalText(dto.provider, 'provider', 100),
        kind: dto.kind,
        creditLimit: money(dto.creditLimit, 'creditLimit'),
        status,
        statementDay: optionalDay(dto.statementDay, 'statementDay'),
        paymentDueDay: optionalDay(dto.paymentDueDay, 'paymentDueDay'),
        note: optionalText(dto.note, 'note', 1000),
      }),
    );
    if (dto.openingUsage !== undefined) {
      if (
        !dto.openingUsage ||
        typeof dto.openingUsage !== 'object' ||
        Array.isArray(dto.openingUsage)
      ) {
        throw new ValidationError('openingUsage must be a usage object.');
      }
      await insertUsage(manager, user, facility, dto.openingUsage, true);
    }
    return facility.id;
  });
  return getForOwner(ownerId, id);
}

export async function update(
  ownerId: string,
  id: string,
  dto: UpdateCreditFacilityDto,
): Promise<PublicCreditFacility> {
  await AppDataSource.transaction(async (manager) => {
    const facility = await loadFacility(manager, ownerId, id, true);
    if (dto.name !== undefined) facility.name = requiredText(dto.name, 'name', 100);
    if (dto.provider !== undefined) facility.provider = optionalText(dto.provider, 'provider', 100);
    if (dto.kind !== undefined) {
      assertKind(dto.kind);
      facility.kind = dto.kind;
    }
    if (dto.creditLimit !== undefined) facility.creditLimit = money(dto.creditLimit, 'creditLimit');
    if (dto.status !== undefined) {
      assertStatus(dto.status);
      facility.status = dto.status;
    }
    if (dto.statementDay !== undefined)
      facility.statementDay = optionalDay(dto.statementDay, 'statementDay');
    if (dto.paymentDueDay !== undefined)
      facility.paymentDueDay = optionalDay(dto.paymentDueDay, 'paymentDueDay');
    if (dto.note !== undefined) facility.note = optionalText(dto.note, 'note', 1000);
    // Providers may reduce a real limit below outstanding debt. Show the overage; never hide debt.
    await manager.save(CreditFacility, facility);
  });
  return getForOwner(ownerId, id);
}

export async function remove(ownerId: string, id: string): Promise<void> {
  await AppDataSource.transaction(async (manager) => {
    const facility = await loadFacility(manager, ownerId, id, true);
    const linked = await manager.countBy(Liability, { userId: ownerId, creditFacilityId: id });
    if (linked > 0) {
      throw new ConflictError(
        'Unlink existing liabilities before deleting this facility, or close it to preserve its history.',
      );
    }
    await manager.remove(CreditFacility, facility);
  });
}

export async function addUsage(
  ownerId: string,
  id: string,
  dto: CreditUsageDto,
): Promise<PublicCreditFacility> {
  await AppDataSource.transaction(async (manager) => {
    const user = await loadUser(manager, ownerId, true);
    const facility = await loadFacility(manager, ownerId, id, true);
    await insertUsage(manager, user, facility, dto);
  });
  return getForOwner(ownerId, id);
}

export async function linkLiability(
  ownerId: string,
  id: string,
  liabilityId: string,
): Promise<PublicCreditFacility> {
  await AppDataSource.transaction(async (manager) => {
    const liability = await lockOwnedLiability(manager, ownerId, liabilityId);
    await loadFacility(manager, ownerId, id, true);
    if (liability.creditFacilityId === id) return;
    if (liability.creditFacilityId !== null) {
      throw new ConflictError(
        'This liability is already linked to another credit facility. Unlink it there first.',
      );
    }
    // Existing debt is factual, including debt above a reduced limit or on a closed account.
    liability.creditFacilityId = id;
    await manager.save(Liability, liability);
  });
  return getForOwner(ownerId, id);
}

export async function unlinkLiability(
  ownerId: string,
  id: string,
  liabilityId: string,
): Promise<PublicCreditFacility> {
  await AppDataSource.transaction(async (manager) => {
    const liability = await lockOwnedLiability(manager, ownerId, liabilityId);
    await loadFacility(manager, ownerId, id, true);
    if (liability.creditFacilityId === null) return;
    if (liability.creditFacilityId !== id) throw new NotFoundError('Linked liability not found.');
    liability.creditFacilityId = null;
    await manager.save(Liability, liability);
    // Deliberately do not touch balance, monthly plan, wallet, or repayment transactions.
  });
  return getForOwner(ownerId, id);
}

export async function correctLiability(
  ownerId: string,
  id: string,
  liabilityId: string,
  dto: CorrectCreditLiabilityDto,
): Promise<PublicCreditFacility> {
  const balance = money(dto.balance, 'balance', true);
  const asOf = asOfDate(dto.asOf);
  assertOverLimitFlag(dto.allowOverLimit);
  await AppDataSource.transaction(async (manager) => {
    const liability = await lockOwnedLiability(manager, ownerId, liabilityId);
    const facility = await loadFacility(manager, ownerId, id, true);
    if (liability.creditFacilityId !== id) throw new NotFoundError('Linked liability not found.');
    const increase = subtractAggregate(balance, liability.balance);
    if (minorUnits(increase) > 0n) {
      assertWithinLimit(
        facility,
        addAggregate(await usedCreditFor(manager, ownerId, id), increase),
        dto.allowOverLimit,
      );
    }
    liability.balance = balance;
    liability.asOf = asOf;
    if (dto.note !== undefined) liability.note = optionalText(dto.note, 'note', 1000);
    await manager.save(Liability, liability);
    // Statement/refund corrections are not payments. Posting an expense here would double count.
  });
  return getForOwner(ownerId, id);
}

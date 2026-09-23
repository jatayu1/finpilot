import { isUUID } from 'class-validator';
import { EntityManager } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import {
  CreateAssetDto,
  CreateLiabilityDto,
  isValidPortfolioAsOfDate,
  LiabilityPaymentDto,
  LiabilityPaymentMode,
  portfolioToday,
  UpdateAssetDto,
  UpdateLiabilityDto,
} from '../dto/portfolio.dto';
import { isValidPlanMonth, MonthlyPlanRecordMode } from '../dto/monthlyPlan.dto';
import { Asset, AssetKind } from '../entities/Asset';
import { Liability, LiabilityKind } from '../entities/Liability';
import { MonthlyPlan } from '../entities/MonthlyPlan';
import { PortfolioKindScope } from '../entities/PortfolioKind';
import { Transaction, TransactionType } from '../entities/Transaction';
import { User } from '../entities/User';
import { Wallet } from '../entities/Wallet';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import {
  add,
  addAggregate,
  isPositive,
  subtract,
  subtractAggregate,
  toAggregate,
  toStored,
} from '../utils/money';
import { localStorageService } from './localStorage.service';
import { notifyOverBudget } from './budget.service';
import * as monthlyPlanService from './monthlyPlan.service';
import * as portfolioKindService from './portfolioKind.service';
import * as transactionService from './transaction.service';

const assetRepo = () => AppDataSource.getRepository(Asset);
const liabilityRepo = () => AppDataSource.getRepository(Liability);
const userRepo = () => AppDataSource.getRepository(User);
const walletRepo = () => AppDataSource.getRepository(Wallet);

export interface PublicAsset {
  id: string;
  name: string;
  kind: AssetKind;
  kindOptionId: string | null;
  kindOption: portfolioKindService.PublicPortfolioKindSummary | null;
  value: string;
  asOf: string;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicLiability {
  id: string;
  creditFacilityId: string | null;
  name: string;
  kind: LiabilityKind;
  kindOptionId: string | null;
  kindOption: portfolioKindService.PublicPortfolioKindSummary | null;
  balance: string;
  monthlyPayment: string | null;
  monthlyPaymentDueDay: number | null;
  paidThisMonth: boolean;
  paidThisMonthAmount: string;
  asOf: string;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PortfolioSummary {
  currency: string;
  walletBalance: string;
  assetValue: string;
  liabilityBalance: string;
  netWorth: string;
  assetCount: number;
  liabilityCount: number;
  excludedWalletCount: number;
}

export interface PortfolioSnapshot {
  summary: PortfolioSummary;
  assets: PublicAsset[];
  liabilities: PublicLiability[];
}

export interface LiabilityPaymentResult {
  liability: PublicLiability;
  transaction: transactionService.PublicTransaction;
}

export interface LiabilityPaymentReversalResult {
  liability: PublicLiability;
  transactionId: string;
  deleted: true;
}

function assertResourceId(id: string): void {
  if (!isUUID(id)) throw new ValidationError('id must be a valid UUID.');
}

function normalizeName(value: unknown, resource: 'Asset' | 'Liability'): string {
  if (typeof value !== 'string') throw new ValidationError(`${resource} name is required.`);
  const name = value.trim();
  if (!name) throw new ValidationError(`${resource} name is required.`);
  if (name.length > 100) {
    throw new ValidationError(`${resource} name is too long (max 100 characters).`);
  }
  return name;
}

function normalizeNote(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new ValidationError('note must be a string or null.');
  const note = value.trim();
  if (note.length > 1000) throw new ValidationError('note is too long (max 1000 characters).');
  return note || null;
}

function normalizeNonNegativeMoney(value: unknown, field: 'value' | 'balance'): string {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new ValidationError(`${field} must be non-negative and fit numeric(14,2).`);
  }
  const normalized = toStored(value);
  if (normalized.startsWith('-')) {
    throw new ValidationError(`${field} must be non-negative and fit numeric(14,2).`);
  }
  return normalized;
}

function normalizeOptionalPositiveMoney(value: unknown, field: 'monthlyPayment'): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new ValidationError(`${field} must be greater than 0 and fit numeric(14,2).`);
  }
  const normalized = toStored(value);
  if (!isPositive(normalized)) {
    throw new ValidationError(`${field} must be greater than 0 and fit numeric(14,2).`);
  }
  return normalized;
}

function normalizeAsOf(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('asOf must be a valid YYYY-MM-DD date that is not in the future.');
  }
  const asOf = value.trim();
  if (!isValidPortfolioAsOfDate(asOf)) {
    throw new ValidationError('asOf must be a valid YYYY-MM-DD date that is not in the future.');
  }
  return asOf;
}

function assertAssetKind(kind: AssetKind): void {
  if (!Object.values(AssetKind).includes(kind)) {
    throw new ValidationError('kind must be PROPERTY, VEHICLE, INVESTMENT or OTHER.');
  }
}

function assertLiabilityKind(kind: LiabilityKind): void {
  if (!Object.values(LiabilityKind).includes(kind)) {
    throw new ValidationError('kind must be LOAN, CREDIT_CARD or OTHER.');
  }
}

function toPublicAsset(asset: Asset): PublicAsset {
  return {
    id: asset.id,
    name: asset.name,
    kind: asset.kind,
    kindOptionId: asset.kindOptionId,
    kindOption: asset.kindOption ? portfolioKindService.toPublicSummary(asset.kindOption) : null,
    value: asset.value,
    asOf: asset.asOf,
    note: asset.note,
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt,
  };
}

interface LiabilityMonthState {
  paidThisMonthAmount: string;
  paidThisMonth: boolean;
  remainingMonthlyAmount: string | null;
}

function monthBounds(month: string): { start: string; next: string } {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  return {
    start: `${month}-01`,
    next: `${nextYear.toString().padStart(4, '0')}-${nextMonth.toString().padStart(2, '0')}-01`,
  };
}

function normalizePaymentMonth(value?: string): string {
  const month = value?.trim() || portfolioToday().slice(0, 7);
  if (!isValidPlanMonth(month)) {
    throw new ValidationError('month must be a valid month in YYYY-MM format.');
  }
  return month;
}

async function paymentTotalsForMonth(
  manager: EntityManager,
  ownerId: string,
  liabilityIds: string[],
  month: string,
): Promise<Map<string, string>> {
  const totals = new Map<string, string>();
  if (liabilityIds.length === 0) return totals;
  const { start, next } = monthBounds(month);

  // Native monthly-plan payments belong to their selected schedule month even when the money
  // moves a few days early or late. Older liability-payment records have no scheduleMonth, so
  // they continue to use occurredAt. Keeping the sets disjoint also prevents double counting.
  const scheduledRows = await manager
    .getRepository(Transaction)
    .createQueryBuilder('transaction')
    .select('transaction.liabilityId', 'liabilityId')
    .addSelect('COALESCE(SUM(transaction.amount), 0)', 'paidAmount')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.liabilityId IN (:...liabilityIds)', { liabilityIds })
    .andWhere('transaction.type = :type', { type: TransactionType.EXPENSE })
    .andWhere('transaction.scheduleMonth = :scheduleMonth', {
      scheduleMonth: `${month}-01`,
    })
    .groupBy('transaction.liabilityId')
    .getRawMany<{ liabilityId: string; paidAmount: string }>();
  for (const row of scheduledRows) {
    totals.set(row.liabilityId, toAggregate(row.paidAmount));
  }

  const legacyRows = await manager
    .getRepository(Transaction)
    .createQueryBuilder('transaction')
    .select('transaction.liabilityId', 'liabilityId')
    .addSelect('COALESCE(SUM(transaction.amount), 0)', 'paidAmount')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.liabilityId IN (:...liabilityIds)', { liabilityIds })
    .andWhere('transaction.type = :type', { type: TransactionType.EXPENSE })
    .andWhere('transaction.scheduleMonth IS NULL')
    .andWhere('transaction.occurredAt >= :start', { start })
    .andWhere('transaction.occurredAt < :next', { next })
    .groupBy('transaction.liabilityId')
    .getRawMany<{ liabilityId: string; paidAmount: string }>();
  for (const row of legacyRows) {
    totals.set(
      row.liabilityId,
      addAggregate(totals.get(row.liabilityId) ?? '0.00', toAggregate(row.paidAmount)),
    );
  }
  return totals;
}

function compareExact(a: string, b: string): -1 | 0 | 1 {
  const difference = subtractAggregate(a, b);
  if (difference === '0.00') return 0;
  return difference.startsWith('-') ? -1 : 1;
}

function liabilityMonthState(liability: Liability, paidAmount: string): LiabilityMonthState {
  const paidThisMonthAmount = toAggregate(paidAmount);
  if (!isPositive(liability.balance)) {
    return {
      paidThisMonthAmount,
      paidThisMonth: true,
      remainingMonthlyAmount: liability.monthlyPayment ? '0.00' : null,
    };
  }
  if (!liability.monthlyPayment) {
    return { paidThisMonthAmount, paidThisMonth: false, remainingMonthlyAmount: null };
  }

  // Reconstruct the balance before this month's linked payments. The scheduled target is never
  // more than either that opening balance or the configured monthly amount.
  const openingBalance = addAggregate(liability.balance, paidThisMonthAmount);
  const target =
    compareExact(openingBalance, liability.monthlyPayment) < 0
      ? openingBalance
      : liability.monthlyPayment;
  const rawRemaining = subtractAggregate(target, paidThisMonthAmount);
  const remainingMonthlyAmount =
    rawRemaining === '0.00' || rawRemaining.startsWith('-') ? '0.00' : rawRemaining;
  return {
    paidThisMonthAmount,
    paidThisMonth: remainingMonthlyAmount === '0.00',
    remainingMonthlyAmount,
  };
}

function toPublicLiability(
  liability: Liability,
  state: LiabilityMonthState,
  monthlyPaymentDueDay: number | null = null,
): PublicLiability {
  return {
    id: liability.id,
    creditFacilityId: liability.creditFacilityId ?? null,
    name: liability.name,
    kind: liability.kind,
    kindOptionId: liability.kindOptionId,
    kindOption: liability.kindOption
      ? portfolioKindService.toPublicSummary(liability.kindOption)
      : null,
    balance: liability.balance,
    monthlyPayment: liability.monthlyPayment,
    monthlyPaymentDueDay,
    paidThisMonth: state.paidThisMonth,
    paidThisMonthAmount: state.paidThisMonthAmount,
    asOf: liability.asOf,
    note: liability.note,
    createdAt: liability.createdAt,
    updatedAt: liability.updatedAt,
  };
}

async function hydrateLiabilityKindOption(
  manager: EntityManager,
  ownerId: string,
  liability: Liability,
): Promise<void> {
  liability.kindOption = await portfolioKindService.resolveOwnedKindOption(
    manager,
    ownerId,
    PortfolioKindScope.LIABILITY,
    liability.kind,
    liability.kindOptionId,
  );
}

async function monthlyPaymentDueDays(
  manager: EntityManager,
  liabilityIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (liabilityIds.length === 0) return result;
  const plans = await manager
    .getRepository(MonthlyPlan)
    .createQueryBuilder('plan')
    .select('plan.liabilityId', 'liabilityId')
    .addSelect('plan.dueDay', 'dueDay')
    .where('plan.liabilityId IN (:...liabilityIds)', { liabilityIds })
    .getRawMany<{ liabilityId: string; dueDay: string | number }>();
  for (const plan of plans) result.set(plan.liabilityId, Number(plan.dueDay));
  return result;
}

async function loadOwnedAsset(ownerId: string, id: string): Promise<Asset> {
  assertResourceId(id);
  const asset = await assetRepo().findOne({
    where: { id, userId: ownerId },
    relations: { kindOption: true },
  });
  if (!asset) throw new NotFoundError('Asset not found.');
  return asset;
}

async function loadOwnedLiability(ownerId: string, id: string): Promise<Liability> {
  assertResourceId(id);
  const liability = await liabilityRepo().findOne({
    where: { id, userId: ownerId },
    relations: { kindOption: true },
  });
  if (!liability) throw new NotFoundError('Liability not found.');
  return liability;
}

export async function listAssetsForOwner(ownerId: string): Promise<PublicAsset[]> {
  const assets = await assetRepo().find({
    where: { userId: ownerId },
    relations: { kindOption: true },
    order: { asOf: 'DESC', updatedAt: 'DESC' },
  });
  return assets.map(toPublicAsset);
}

export async function getAssetForOwner(ownerId: string, id: string): Promise<PublicAsset> {
  return toPublicAsset(await loadOwnedAsset(ownerId, id));
}

export async function createAsset(ownerId: string, dto: CreateAssetDto): Promise<PublicAsset> {
  assertAssetKind(dto.kind);
  const name = normalizeName(dto.name, 'Asset');
  const value = normalizeNonNegativeMoney(dto.value, 'value');
  const asOf = normalizeAsOf(dto.asOf);
  const note = normalizeNote(dto.note);
  const id = await AppDataSource.transaction(async (manager) => {
    const kindOption = await portfolioKindService.resolveOwnedKindOption(
      manager,
      ownerId,
      PortfolioKindScope.ASSET,
      dto.kind,
      dto.kindOptionId,
    );
    const asset = manager.create(Asset, {
      userId: ownerId,
      name,
      kind: dto.kind,
      kindOptionId: kindOption?.id ?? null,
      kindOption,
      value,
      asOf,
      note,
    });
    await manager.save(Asset, asset);
    return asset.id;
  });
  return getAssetForOwner(ownerId, id);
}

export async function updateAsset(
  ownerId: string,
  id: string,
  dto: UpdateAssetDto,
): Promise<PublicAsset> {
  assertResourceId(id);
  await AppDataSource.transaction(async (manager) => {
    const asset = await manager.findOne(Asset, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!asset) throw new NotFoundError('Asset not found.');
    if (dto.name !== undefined) asset.name = normalizeName(dto.name, 'Asset');
    if (dto.value !== undefined) asset.value = normalizeNonNegativeMoney(dto.value, 'value');
    if (dto.asOf !== undefined) asset.asOf = normalizeAsOf(dto.asOf);
    if (Object.prototype.hasOwnProperty.call(dto, 'note')) asset.note = normalizeNote(dto.note);

    if (dto.kind !== undefined || Object.prototype.hasOwnProperty.call(dto, 'kindOptionId')) {
      const nextKind = dto.kind ?? asset.kind;
      assertAssetKind(nextKind);
      const explicitlySetOption = Object.prototype.hasOwnProperty.call(dto, 'kindOptionId');
      const nextKindOptionId = explicitlySetOption
        ? (dto.kindOptionId ?? null)
        : dto.kind !== undefined && nextKind !== AssetKind.OTHER
          ? null
          : asset.kindOptionId;
      const kindOption = await portfolioKindService.resolveOwnedKindOption(
        manager,
        ownerId,
        PortfolioKindScope.ASSET,
        nextKind,
        nextKindOptionId,
      );
      asset.kind = nextKind;
      asset.kindOptionId = kindOption?.id ?? null;
      asset.kindOption = kindOption;
    }

    await manager.save(Asset, asset);
  });
  return getAssetForOwner(ownerId, id);
}

export async function removeAsset(ownerId: string, id: string): Promise<void> {
  await assetRepo().remove(await loadOwnedAsset(ownerId, id));
}

export async function listLiabilitiesForOwner(ownerId: string): Promise<PublicLiability[]> {
  await monthlyPlanService.ensureLegacyPlansForOwner(ownerId);
  const liabilities = await liabilityRepo().find({
    where: { userId: ownerId },
    relations: { kindOption: true },
    order: { asOf: 'DESC', updatedAt: 'DESC' },
  });
  const totals = await paymentTotalsForMonth(
    AppDataSource.manager,
    ownerId,
    liabilities.map(({ id }) => id),
    portfolioToday().slice(0, 7),
  );
  const dueDays = await monthlyPaymentDueDays(
    AppDataSource.manager,
    liabilities.map(({ id }) => id),
  );
  return liabilities.map((liability) =>
    toPublicLiability(
      liability,
      liabilityMonthState(liability, totals.get(liability.id) ?? '0.00'),
      dueDays.get(liability.id) ?? null,
    ),
  );
}

export async function getLiabilityForOwner(ownerId: string, id: string): Promise<PublicLiability> {
  await monthlyPlanService.ensureLegacyPlansForOwner(ownerId);
  const liability = await loadOwnedLiability(ownerId, id);
  const totals = await paymentTotalsForMonth(
    AppDataSource.manager,
    ownerId,
    [liability.id],
    portfolioToday().slice(0, 7),
  );
  const dueDays = await monthlyPaymentDueDays(AppDataSource.manager, [liability.id]);
  return toPublicLiability(
    liability,
    liabilityMonthState(liability, totals.get(liability.id) ?? '0.00'),
    dueDays.get(liability.id) ?? null,
  );
}

/** Return the exact current or historical rows represented by a liability's monthly aggregate. */
export async function listLiabilityPaymentsForOwner(
  ownerId: string,
  id: string,
  requestedMonth?: string,
): Promise<transactionService.PublicRecordedTransaction[]> {
  const month = normalizePaymentMonth(requestedMonth);
  const liability = await loadOwnedLiability(ownerId, id);
  const { start, next } = monthBounds(month);
  const transactions = await AppDataSource.getRepository(Transaction)
    .createQueryBuilder('transaction')
    .innerJoinAndSelect('transaction.wallet', 'wallet')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.liabilityId = :liabilityId', { liabilityId: liability.id })
    .andWhere('transaction.type = :type', { type: TransactionType.EXPENSE })
    .andWhere(
      '(transaction.scheduleMonth = :monthDate OR (transaction.scheduleMonth IS NULL AND ' +
        'transaction.occurredAt >= :start AND transaction.occurredAt < :next))',
      { monthDate: `${month}-01`, start, next },
    )
    .orderBy('transaction.createdAt', 'DESC')
    .addOrderBy('transaction.id', 'DESC')
    .getMany();

  return transactions.map(transactionService.toPublicRecordedTransaction);
}

export async function createLiability(
  ownerId: string,
  dto: CreateLiabilityDto,
): Promise<PublicLiability> {
  assertLiabilityKind(dto.kind);
  if (dto.monthlyPaymentDueDay != null && dto.monthlyPayment == null) {
    throw new ValidationError('monthlyPaymentDueDay requires monthlyPayment.');
  }
  const monthlyPayment = normalizeOptionalPositiveMoney(dto.monthlyPayment, 'monthlyPayment');
  const id = await AppDataSource.transaction(async (manager) => {
    const user = await manager.findOne(User, {
      where: { id: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) throw new NotFoundError('User not found.');
    const kindOption = await portfolioKindService.resolveOwnedKindOption(
      manager,
      ownerId,
      PortfolioKindScope.LIABILITY,
      dto.kind,
      dto.kindOptionId,
    );
    const liability = await manager.save(
      Liability,
      manager.create(Liability, {
        userId: ownerId,
        name: normalizeName(dto.name, 'Liability'),
        kind: dto.kind,
        kindOptionId: kindOption?.id ?? null,
        kindOption,
        balance: normalizeNonNegativeMoney(dto.balance, 'balance'),
        monthlyPayment,
        asOf: normalizeAsOf(dto.asOf),
        note: normalizeNote(dto.note),
      }),
    );
    if (monthlyPayment) {
      await monthlyPlanService.syncLiabilityMonthlyPlan(
        manager,
        ownerId,
        liability,
        monthlyPayment,
        dto.monthlyPaymentDueDay ?? undefined,
      );
    }
    return liability.id;
  });
  return getLiabilityForOwner(ownerId, id);
}

export async function updateLiability(
  ownerId: string,
  id: string,
  dto: UpdateLiabilityDto,
): Promise<PublicLiability> {
  assertResourceId(id);
  const patch: Partial<
    Pick<
      Liability,
      'name' | 'kind' | 'kindOptionId' | 'balance' | 'monthlyPayment' | 'asOf' | 'note'
    >
  > = {};
  if (dto.name !== undefined) patch.name = normalizeName(dto.name, 'Liability');
  if (dto.balance !== undefined) {
    patch.balance = normalizeNonNegativeMoney(dto.balance, 'balance');
  }
  if (Object.prototype.hasOwnProperty.call(dto, 'monthlyPayment')) {
    patch.monthlyPayment = normalizeOptionalPositiveMoney(dto.monthlyPayment, 'monthlyPayment');
  }
  if (dto.asOf !== undefined) patch.asOf = normalizeAsOf(dto.asOf);
  if (Object.prototype.hasOwnProperty.call(dto, 'note')) patch.note = normalizeNote(dto.note);

  await AppDataSource.transaction(async (manager) => {
    await manager.findOne(MonthlyPlan, {
      where: { liabilityId: id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    const liability = await manager.findOne(Liability, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!liability) throw new NotFoundError('Liability not found.');
    if (
      liability.creditFacilityId &&
      patch.balance !== undefined &&
      patch.balance !== liability.balance
    ) {
      throw new ConflictError(
        'This balance belongs to a credit facility. Record a payment or correct outstanding credit from the Credit page instead.',
      );
    }
    if (dto.kind !== undefined || Object.prototype.hasOwnProperty.call(dto, 'kindOptionId')) {
      const nextKind = dto.kind ?? liability.kind;
      assertLiabilityKind(nextKind);
      const explicitlySetOption = Object.prototype.hasOwnProperty.call(dto, 'kindOptionId');
      const nextKindOptionId = explicitlySetOption
        ? (dto.kindOptionId ?? null)
        : dto.kind !== undefined && nextKind !== LiabilityKind.OTHER
          ? null
          : liability.kindOptionId;
      const kindOption = await portfolioKindService.resolveOwnedKindOption(
        manager,
        ownerId,
        PortfolioKindScope.LIABILITY,
        nextKind,
        nextKindOptionId,
      );
      patch.kind = nextKind;
      patch.kindOptionId = kindOption?.id ?? null;
      liability.kind = nextKind;
      liability.kindOptionId = kindOption?.id ?? null;
      liability.kindOption = kindOption;
    }
    const nextMonthlyPayment = Object.prototype.hasOwnProperty.call(dto, 'monthlyPayment')
      ? (patch.monthlyPayment ?? null)
      : liability.monthlyPayment;
    if (dto.monthlyPaymentDueDay != null && nextMonthlyPayment === null) {
      throw new ValidationError('monthlyPaymentDueDay requires monthlyPayment.');
    }
    if (Object.keys(patch).length > 0) {
      await manager.update(Liability, { id, userId: ownerId }, patch);
      Object.assign(liability, patch);
    }
    if (
      Object.prototype.hasOwnProperty.call(dto, 'monthlyPayment') ||
      dto.monthlyPaymentDueDay != null
    ) {
      await monthlyPlanService.syncLiabilityMonthlyPlan(
        manager,
        ownerId,
        liability,
        nextMonthlyPayment,
        dto.monthlyPaymentDueDay ?? undefined,
      );
    }
  });
  return getLiabilityForOwner(ownerId, id);
}

export async function removeLiability(ownerId: string, id: string): Promise<void> {
  assertResourceId(id);
  await AppDataSource.transaction(async (manager) => {
    await manager.findOne(MonthlyPlan, {
      where: { liabilityId: id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    const liability = await manager.findOne(Liability, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!liability) throw new NotFoundError('Liability not found.');
    if (liability.creditFacilityId) {
      throw new ConflictError(
        'Unlink this liability from its credit facility on the Credit page before deleting it. Repayments do not require unlinking.',
      );
    }
    await monthlyPlanService.syncLiabilityMonthlyPlan(manager, ownerId, liability, null);
    await manager.remove(Liability, liability);
  });
}

function normalizePaymentDate(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError(
      'occurredAt must be a valid YYYY-MM-DD date that is not in the future.',
    );
  }
  const occurredAt = value.trim();
  if (!isValidPortfolioAsOfDate(occurredAt)) {
    throw new ValidationError(
      'occurredAt must be a valid YYYY-MM-DD date that is not in the future.',
    );
  }
  return occurredAt;
}

export async function createLiabilityPayment(
  ownerId: string,
  id: string,
  dto: LiabilityPaymentDto,
): Promise<LiabilityPaymentResult> {
  assertResourceId(id);
  const commandDate = portfolioToday();
  const occurredAt = normalizePaymentDate(dto.occurredAt);
  if (!Object.values(LiabilityPaymentMode).includes(dto.mode)) {
    throw new ValidationError('mode must be MONTHLY, CUSTOM or FULL.');
  }
  if (
    dto.mode === LiabilityPaymentMode.MONTHLY &&
    occurredAt.slice(0, 7) !== commandDate.slice(0, 7)
  ) {
    throw new ValidationError(
      'A MONTHLY payment must use a date in the current Asia/Kolkata calendar month.',
    );
  }
  await monthlyPlanService.ensureLegacyPlansForOwner(ownerId);

  if (dto.mode === LiabilityPaymentMode.MONTHLY) {
    const linkedPlan = await AppDataSource.getRepository(MonthlyPlan).findOne({
      where: { liabilityId: id, userId: ownerId },
    });
    if (linkedPlan) {
      const recorded = await monthlyPlanService.record(ownerId, linkedPlan.id, {
        mode: MonthlyPlanRecordMode.SCHEDULED,
        walletId: dto.walletId,
        scheduleMonth: commandDate.slice(0, 7),
        occurredAt,
        note: dto.note,
      });
      return {
        liability: await getLiabilityForOwner(ownerId, id),
        transaction: recorded.transaction,
      };
    }
  }

  return AppDataSource.transaction(async (manager) => {
    const liability = await manager.findOne(Liability, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!liability) throw new NotFoundError('Liability not found.');
    if (!isPositive(liability.balance)) {
      throw new ValidationError('This liability has no outstanding balance to pay.');
    }

    const user = await manager.findOne(User, { where: { id: ownerId } });
    if (!user) throw new NotFoundError('User not found.');
    const wallet = await manager.findOne(Wallet, {
      where: { id: dto.walletId, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!wallet) throw new NotFoundError('Wallet not found.');
    const currency = user.baseCurrency.trim().toUpperCase();
    if (wallet.currency.trim().toUpperCase() !== currency) {
      throw new ValidationError(`Wallet currency must match the liability currency (${currency}).`);
    }

    let amount: string;
    switch (dto.mode) {
      case LiabilityPaymentMode.CUSTOM: {
        if (dto.amount === undefined) {
          throw new ValidationError('amount is required when mode is CUSTOM.');
        }
        amount = toStored(dto.amount);
        if (!isPositive(amount)) {
          throw new ValidationError('amount must be greater than 0.');
        }
        if (compareExact(amount, liability.balance) > 0) {
          throw new ValidationError('amount cannot exceed the outstanding liability balance.');
        }
        break;
      }
      case LiabilityPaymentMode.MONTHLY: {
        if (!liability.monthlyPayment) {
          throw new ValidationError('Configure monthlyPayment before recording a MONTHLY payment.');
        }
        const totals = await paymentTotalsForMonth(
          manager,
          ownerId,
          [liability.id],
          occurredAt.slice(0, 7),
        );
        const state = liabilityMonthState(liability, totals.get(liability.id) ?? '0.00');
        if (!state.remainingMonthlyAmount || state.remainingMonthlyAmount === '0.00') {
          throw new ValidationError(
            'The monthly payment target is already satisfied for this month.',
          );
        }
        amount = toStored(state.remainingMonthlyAmount);
        break;
      }
      case LiabilityPaymentMode.FULL:
        amount = toStored(liability.balance);
        break;
    }

    // Save the liability first so a subsequent wallet overflow exercises a real transactional
    // rollback rather than ever leaving one half of the repayment committed.
    liability.balance = subtract(liability.balance, amount);
    liability.asOf = commandDate;
    await manager.save(Liability, liability);

    wallet.balance = subtract(wallet.balance, amount);
    await manager.save(Wallet, wallet);

    const transaction = manager.create(Transaction, {
      userId: ownerId,
      walletId: wallet.id,
      toWalletId: null,
      categoryId: null,
      liabilityId: liability.id,
      monthlyPlanId: null,
      scheduleMonth: null,
      type: TransactionType.EXPENSE,
      amount,
      title: `Liability payment: ${liability.name}`,
      note: normalizeNote(dto.note),
      receiptUrl: null,
      occurredAt,
    });
    await manager.save(Transaction, transaction);
    await notifyOverBudget(ownerId, occurredAt, manager);
    transaction.wallet = wallet;
    transaction.toWallet = null;
    transaction.category = null;
    transaction.liability = liability;

    const totals = await paymentTotalsForMonth(
      manager,
      ownerId,
      [liability.id],
      commandDate.slice(0, 7),
    );
    const dueDays = await monthlyPaymentDueDays(manager, [liability.id]);
    await hydrateLiabilityKindOption(manager, ownerId, liability);
    return {
      liability: toPublicLiability(
        liability,
        liabilityMonthState(liability, totals.get(liability.id) ?? '0.00'),
        dueDays.get(liability.id) ?? null,
      ),
      transaction: transactionService.toPublicTransaction(transaction),
    };
  });
}

export async function reverseLiabilityPayment(
  ownerId: string,
  liabilityId: string,
  transactionId: string,
): Promise<LiabilityPaymentReversalResult> {
  assertResourceId(liabilityId);
  assertResourceId(transactionId);
  const commandDate = portfolioToday();
  let storedReceiptUrl: string | null = null;
  await monthlyPlanService.ensureLegacyPlansForOwner(ownerId);

  const result = await AppDataSource.transaction(async (manager) => {
    // Every repayment mutation takes locks in Liability -> Transaction -> Wallet order.
    const liability = await manager.findOne(Liability, {
      where: { id: liabilityId, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!liability) throw new NotFoundError('Liability payment not found.');

    const transaction = await manager.findOne(Transaction, {
      where: { id: transactionId, userId: ownerId, liabilityId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!transaction) throw new NotFoundError('Liability payment not found.');

    const wallet = await manager.findOne(Wallet, {
      where: { id: transaction.walletId, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!wallet) throw new NotFoundError('Wallet not found.');

    liability.balance = add(liability.balance, transaction.amount);
    liability.asOf = commandDate;
    await manager.save(Liability, liability);
    wallet.balance = add(wallet.balance, transaction.amount);
    await manager.save(Wallet, wallet);
    storedReceiptUrl = transaction.receiptUrl;
    await manager.remove(Transaction, transaction);

    const totals = await paymentTotalsForMonth(
      manager,
      ownerId,
      [liability.id],
      commandDate.slice(0, 7),
    );
    const dueDays = await monthlyPaymentDueDays(manager, [liability.id]);
    await hydrateLiabilityKindOption(manager, ownerId, liability);
    return {
      liability: toPublicLiability(
        liability,
        liabilityMonthState(liability, totals.get(liability.id) ?? '0.00'),
        dueDays.get(liability.id) ?? null,
      ),
      transactionId,
      deleted: true as const,
    };
  });

  if (storedReceiptUrl) {
    try {
      await localStorageService.removePublicUrl(storedReceiptUrl);
    } catch (error) {
      // The financial reversal already committed; do not invite a retry that would double-reverse.
      console.error('Failed to clean up reversed liability payment receipt:', error);
    }
  }

  return result;
}

/**
 * Net worth is expressed in the owner's base currency. Until an FX conversion layer exists,
 * wallets in other currencies are deliberately excluded and reported via excludedWalletCount.
 */
export async function summaryForOwner(ownerId: string): Promise<PortfolioSummary> {
  const user = await userRepo().findOne({ where: { id: ownerId } });
  if (!user) throw new NotFoundError('User not found.');
  const currency = user.baseCurrency.trim().toUpperCase();

  const [walletAggregate, assetAggregate, liabilityAggregate] = await Promise.all([
    walletRepo()
      .createQueryBuilder('wallet')
      .select(
        'COALESCE(SUM(CASE WHEN UPPER(TRIM(wallet.currency)) = :currency THEN wallet.balance ELSE 0 END), 0)',
        'walletBalance',
      )
      .addSelect(
        'COUNT(CASE WHEN UPPER(TRIM(wallet.currency)) <> :currency THEN 1 END)',
        'excludedWalletCount',
      )
      .where('wallet.userId = :ownerId', { ownerId })
      .setParameter('currency', currency)
      .getRawOne<{ walletBalance: string; excludedWalletCount: string }>(),
    assetRepo()
      .createQueryBuilder('asset')
      .select('COALESCE(SUM(asset.value), 0)', 'assetValue')
      .addSelect('COUNT(*)', 'assetCount')
      .where('asset.userId = :ownerId', { ownerId })
      .getRawOne<{ assetValue: string; assetCount: string }>(),
    liabilityRepo()
      .createQueryBuilder('liability')
      .select('COALESCE(SUM(liability.balance), 0)', 'liabilityBalance')
      .addSelect('COUNT(*)', 'liabilityCount')
      .where('liability.userId = :ownerId', { ownerId })
      .getRawOne<{ liabilityBalance: string; liabilityCount: string }>(),
  ]);

  // SUM(numeric(14,2)) may be wider than one numeric(14,2) row. These totals are response-only,
  // so normalize and combine them with the unbounded exact-decimal helpers rather than applying
  // the storage-column cap used by toStored/add/subtract.
  const walletBalance = toAggregate(walletAggregate?.walletBalance ?? '0');
  const assetValue = toAggregate(assetAggregate?.assetValue ?? '0');
  const liabilityBalance = toAggregate(liabilityAggregate?.liabilityBalance ?? '0');
  const netWorth = subtractAggregate(addAggregate(walletBalance, assetValue), liabilityBalance);

  return {
    currency,
    walletBalance,
    assetValue,
    liabilityBalance,
    netWorth,
    assetCount: Number(assetAggregate?.assetCount ?? 0),
    liabilityCount: Number(liabilityAggregate?.liabilityCount ?? 0),
    excludedWalletCount: Number(walletAggregate?.excludedWalletCount ?? 0),
  };
}

export async function snapshotForOwner(ownerId: string): Promise<PortfolioSnapshot> {
  const [summary, assets, liabilities] = await Promise.all([
    summaryForOwner(ownerId),
    listAssetsForOwner(ownerId),
    listLiabilitiesForOwner(ownerId),
  ]);
  return { summary, assets, liabilities };
}

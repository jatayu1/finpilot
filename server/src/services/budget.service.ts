import { isUUID } from 'class-validator';
import { EntityManager, IsNull } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { Budget } from '../entities/Budget';
import { Category, CategoryKind } from '../entities/Category';
import { Transaction, TransactionType } from '../entities/Transaction';
import { NotificationKind } from '../entities/Notification';
import { CreateBudgetDto, UpdateBudgetDto } from '../dto/budget.dto';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { subtractAggregate, toAggregate, toStored } from '../utils/money';
import { notify } from './notification.service';

const budgetRepo = () => AppDataSource.getRepository(Budget);
const categoryRepo = () => AppDataSource.getRepository(Category);

export type BudgetStatus = 'OK' | 'NEAR' | 'OVER';

export interface PublicBudget {
  id: string;
  categoryId: string | null;
  category: {
    id: string;
    name: string;
    kind: CategoryKind;
    isSystem: boolean;
  } | null;
  month: string;
  amountLimit: string;
  spent: string;
  remaining: string;
  status: BudgetStatus;
  createdAt: Date;
  updatedAt: Date;
}

function assertResourceId(id: string): void {
  if (!isUUID(id)) throw new ValidationError('id must be a valid UUID.');
}

function nextMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
}

// Inputs here are already normalized fixed-two-decimal strings. BigInt keeps the 80% comparison
// exact without ever converting money to an IEEE-754 number.
function toMinorUnits(value: string): bigint {
  const negative = value.startsWith('-');
  const digits = (negative ? value.slice(1) : value).replace('.', '');
  const units = BigInt(digits);
  return negative ? -units : units;
}

function statusFor(spent: string, limit: string): BudgetStatus {
  if (toMinorUnits(spent) > toMinorUnits(limit)) return 'OVER';
  return toMinorUnits(spent) * 5n >= toMinorUnits(limit) * 4n ? 'NEAR' : 'OK';
}

async function loadOwned(ownerId: string, id: string): Promise<Budget> {
  assertResourceId(id);
  const budget = await budgetRepo().findOne({ where: { id, userId: ownerId } });
  // Another owner's id is deliberately indistinguishable from a missing row.
  if (!budget) throw new NotFoundError('Budget not found.');
  return budget;
}

async function assertUsableExpenseCategory(ownerId: string, categoryId: string): Promise<void> {
  const category = await categoryRepo().findOne({ where: { id: categoryId } });
  if (!category || (category.userId !== null && category.userId !== ownerId)) {
    throw new NotFoundError('Category not found.');
  }
  if (category.kind !== CategoryKind.EXPENSE) {
    throw new ValidationError('A budget category must be an EXPENSE category.');
  }
}

async function assertNoDuplicate(
  ownerId: string,
  categoryId: string | null,
  month: string,
): Promise<void> {
  const existing = await budgetRepo().findOne({
    where:
      categoryId === null
        ? { userId: ownerId, categoryId: IsNull(), month }
        : { userId: ownerId, categoryId, month },
  });
  if (existing) {
    throw new ConflictError('A budget already exists for this category and month.');
  }
}

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code === '23505' || candidate.driverError?.code === '23505';
}

async function computeSpent(
  ownerId: string,
  budget: Budget,
  manager: EntityManager = AppDataSource.manager,
): Promise<string> {
  const query = manager
    .getRepository(Transaction)
    .createQueryBuilder('transaction')
    .select('COALESCE(SUM(transaction.amount), 0)', 'spent')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.type = :type', { type: TransactionType.EXPENSE })
    .andWhere('transaction.occurredAt >= :month', { month: budget.month })
    .andWhere('transaction.occurredAt < :nextMonth', { nextMonth: nextMonth(budget.month) });

  if (budget.categoryId !== null) {
    query.andWhere('transaction.categoryId = :categoryId', { categoryId: budget.categoryId });
  }

  const row = await query.getRawOne<{ spent: string }>();
  return toAggregate(row?.spent ?? '0');
}

/**
 * Called only by successful expense/budget writes, never by a GET. Use the caller's database
 * transaction so an alert cannot survive a failed payment. Lock budgets in UUID order before
 * reading totals: concurrent expenses from different wallets must not both miss a crossing.
 * One historical warning per budget/month is enough; further spending, reads, or a repayment
 * undo do not spam the inbox or erase the warning about what happened earlier.
 */
async function lockBudgetNotifications(
  ownerId: string,
  occurredAt: string,
  manager: EntityManager,
): Promise<void> {
  // Row locks cannot protect a budget that is being created but is not yet visible. All budget
  // writes/checks share this owner/month transaction-scoped lock, including creation before its
  // INSERT. A waiting expense checks again after commit and sees both the budget and spending.
  // It is acquired after wallet locks (if any) and before budget row locks everywhere.
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `finpilot:budget-notifications:${ownerId}:${occurredAt.slice(0, 7)}`,
  ]);
}

export async function notifyOverBudget(
  ownerId: string,
  occurredAt: string,
  manager: EntityManager,
  budgetId?: string,
): Promise<void> {
  await lockBudgetNotifications(ownerId, occurredAt, manager);
  const query = manager
    .getRepository(Budget)
    .createQueryBuilder('budget')
    .where('budget.userId = :ownerId', { ownerId })
    .andWhere('budget.month = :month', { month: `${occurredAt.slice(0, 7)}-01` })
    .orderBy('budget.id', 'ASC')
    .setLock('pessimistic_write');
  if (budgetId) query.andWhere('budget.id = :budgetId', { budgetId });
  const budgets = await query.getMany();
  for (const budget of budgets) {
    const spent = await computeSpent(ownerId, budget, manager);
    if (statusFor(spent, budget.amountLimit) !== 'OVER') continue;
    const category = budget.categoryId
      ? await manager.findOneBy(Category, { id: budget.categoryId })
      : null;
    const label = category ? `your ${category.name} budget` : 'your overall budget';
    await notify(
      ownerId,
      NotificationKind.BUDGET,
      'Budget limit exceeded',
      `Spending exceeded ${label} for ${budget.month.slice(0, 7)}. Open Budgets for the latest totals.`,
      '/budgets',
      { manager, dedupKey: `budget:${budget.id}:${budget.month}:over` },
    );
  }
}

async function toPublicBudget(ownerId: string, budget: Budget): Promise<PublicBudget> {
  const spent = await computeSpent(ownerId, budget);
  const remaining = subtractAggregate(budget.amountLimit, spent);
  const category = budget.categoryId
    ? (budget.category ?? (await categoryRepo().findOne({ where: { id: budget.categoryId } })))
    : null;
  return {
    id: budget.id,
    categoryId: budget.categoryId,
    category: category
      ? {
          id: category.id,
          name: category.name,
          kind: category.kind,
          isSystem: category.userId === null,
        }
      : null,
    month: budget.month,
    amountLimit: budget.amountLimit,
    spent,
    remaining,
    status: statusFor(spent, budget.amountLimit),
    createdAt: budget.createdAt,
    updatedAt: budget.updatedAt,
  };
}

// ownerId is explicit so M7 can safely reuse this read for an engaged member.
export async function listForOwner(ownerId: string): Promise<PublicBudget[]> {
  const budgets = await budgetRepo().find({
    where: { userId: ownerId },
    relations: { category: true },
    order: { month: 'DESC', createdAt: 'ASC' },
  });
  return Promise.all(budgets.map((budget) => toPublicBudget(ownerId, budget)));
}

export async function getForOwner(ownerId: string, id: string): Promise<PublicBudget> {
  return toPublicBudget(ownerId, await loadOwned(ownerId, id));
}

export async function create(ownerId: string, dto: CreateBudgetDto): Promise<PublicBudget> {
  const categoryId = dto.categoryId ?? null;
  if (categoryId !== null) await assertUsableExpenseCategory(ownerId, categoryId);
  await assertNoDuplicate(ownerId, categoryId, dto.month);

  const budget = budgetRepo().create({
    userId: ownerId,
    categoryId,
    month: dto.month,
    amountLimit: toStored(dto.amountLimit),
  });

  try {
    await AppDataSource.transaction(async (manager) => {
      await lockBudgetNotifications(ownerId, budget.month, manager);
      await manager.save(Budget, budget);
      await notifyOverBudget(ownerId, budget.month, manager, budget.id);
    });
  } catch (error) {
    // The DB indexes close the race between the friendly pre-check and INSERT.
    if (isUniqueViolation(error)) {
      throw new ConflictError('A budget already exists for this category and month.');
    }
    throw error;
  }

  return toPublicBudget(ownerId, budget);
}

export async function update(
  ownerId: string,
  id: string,
  dto: UpdateBudgetDto,
): Promise<PublicBudget> {
  const preview = await loadOwned(ownerId, id);
  await AppDataSource.transaction(async (manager) => {
    // A budget's month is immutable. Read it before acquiring its row lock so this order stays
    // consistent with expense creation and other budget edits.
    await lockBudgetNotifications(ownerId, preview.month, manager);
    const budget = await manager.findOne(Budget, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!budget) throw new NotFoundError('Budget not found.');
    if (dto.amountLimit !== undefined) budget.amountLimit = toStored(dto.amountLimit);
    await manager.save(Budget, budget);
    await notifyOverBudget(ownerId, budget.month, manager, budget.id);
  });
  return getForOwner(ownerId, id);
}

export async function remove(ownerId: string, id: string): Promise<void> {
  await budgetRepo().remove(await loadOwned(ownerId, id));
}

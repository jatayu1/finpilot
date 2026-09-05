import { isUUID } from 'class-validator';
import { IsNull } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { Budget } from '../entities/Budget';
import { Category, CategoryKind } from '../entities/Category';
import { Transaction, TransactionType } from '../entities/Transaction';
import { CreateBudgetDto, UpdateBudgetDto } from '../dto/budget.dto';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { add, isPositive, subtract, toStored } from '../utils/money';

const budgetRepo = () => AppDataSource.getRepository(Budget);
const categoryRepo = () => AppDataSource.getRepository(Category);
const transactionRepo = () => AppDataSource.getRepository(Transaction);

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
  if (isPositive(subtract(spent, limit))) return 'OVER';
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

async function computeSpent(ownerId: string, budget: Budget): Promise<string> {
  const query = transactionRepo()
    .createQueryBuilder('transaction')
    .select('transaction.amount', 'amount')
    .where('transaction.userId = :ownerId', { ownerId })
    .andWhere('transaction.type = :type', { type: TransactionType.EXPENSE })
    .andWhere('transaction.occurredAt >= :month', { month: budget.month })
    .andWhere('transaction.occurredAt < :nextMonth', { nextMonth: nextMonth(budget.month) });

  if (budget.categoryId !== null) {
    query.andWhere('transaction.categoryId = :categoryId', { categoryId: budget.categoryId });
  }

  const rows = await query.getRawMany<{ amount: string }>();
  return rows.reduce((total, row) => add(total, row.amount), '0.00');
}

async function toPublicBudget(ownerId: string, budget: Budget): Promise<PublicBudget> {
  const spent = await computeSpent(ownerId, budget);
  const remaining = subtract(budget.amountLimit, spent);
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
    await budgetRepo().save(budget);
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
  const budget = await loadOwned(ownerId, id);
  if (dto.amountLimit !== undefined) budget.amountLimit = toStored(dto.amountLimit);
  await budgetRepo().save(budget);
  return toPublicBudget(ownerId, budget);
}

export async function remove(ownerId: string, id: string): Promise<void> {
  await budgetRepo().remove(await loadOwned(ownerId, id));
}

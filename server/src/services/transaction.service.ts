import { EntityManager, IsNull } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { Category, CategoryKind } from '../entities/Category';
import { Transaction, TransactionType } from '../entities/Transaction';
import { Wallet, WalletType } from '../entities/Wallet';
import {
  CreateTransactionDto,
  TransactionQueryDto,
  UpdateTransactionDto,
} from '../dto/transaction.dto';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { add, isPositive, negate, toStored } from '../utils/money';
import { localStorageService } from './localStorage.service';
import { notifyOverBudget } from './budget.service';

const transactionRepo = () => AppDataSource.getRepository(Transaction);

export interface TransactionWalletSummary {
  id: string;
  name: string;
  type: WalletType;
  currency: string;
}

export interface PublicTransaction {
  id: string;
  walletId: string;
  toWalletId: string | null;
  categoryId: string | null;
  liabilityId: string | null;
  monthlyPlanId: string | null;
  scheduleMonth: string | null;
  type: TransactionType;
  amount: string;
  title: string;
  note: string | null;
  receiptUrl: string | null;
  occurredAt: string;
  createdAt: Date;
  updatedAt: Date;
  wallet?: TransactionWalletSummary;
  toWallet?: TransactionWalletSummary | null;
  category?: { id: string; name: string; kind: CategoryKind; isSystem: boolean } | null;
  liability?: { id: string; name: string } | null;
  monthlyPlan?: { id: string; title: string; kind: string } | null;
}

/**
 * The small, immutable part of a linked ledger row needed by an undo/history UI. Keeping this
 * separate from PublicTransaction avoids returning notes, receipt URLs, and unrelated relations
 * when a monthly-plan or liability card only needs to identify one exact record.
 */
export interface PublicRecordedTransaction {
  id: string;
  amount: string;
  occurredAt: string;
  createdAt: Date;
  wallet: { id: string; name: string };
  monthlyPlanId: string | null;
  liabilityId: string | null;
  scheduleMonth: string | null;
}

export interface TransactionListResult {
  rows: PublicTransaction[];
  total: number;
  page: number;
  pageSize: number;
}

function walletSummary(wallet: Wallet | undefined | null): TransactionWalletSummary | undefined {
  if (!wallet) return undefined;
  return {
    id: wallet.id,
    name: wallet.name,
    type: wallet.type,
    currency: wallet.currency,
  };
}

export function toPublicTransaction(transaction: Transaction): PublicTransaction {
  const destination = walletSummary(transaction.toWallet);
  return {
    id: transaction.id,
    walletId: transaction.walletId,
    toWalletId: transaction.toWalletId,
    categoryId: transaction.categoryId,
    liabilityId: transaction.liabilityId,
    monthlyPlanId: transaction.monthlyPlanId ?? null,
    scheduleMonth: transaction.scheduleMonth?.slice(0, 7) ?? null,
    type: transaction.type,
    amount: transaction.amount,
    title: transaction.title,
    note: transaction.note,
    // The database keeps the storage URL, but clients receive only the authenticated API URL.
    receiptUrl: transaction.receiptUrl ? `/api/transactions/${transaction.id}/receipt` : null,
    occurredAt: transaction.occurredAt,
    createdAt: transaction.createdAt,
    updatedAt: transaction.updatedAt,
    wallet: walletSummary(transaction.wallet),
    toWallet: transaction.toWalletId ? (destination ?? null) : null,
    category: transaction.category
      ? {
          id: transaction.category.id,
          name: transaction.category.name,
          kind: transaction.category.kind,
          isSystem: transaction.category.userId === null,
        }
      : null,
    liability: transaction.liability
      ? { id: transaction.liability.id, name: transaction.liability.name }
      : null,
    monthlyPlan: transaction.monthlyPlan
      ? {
          id: transaction.monthlyPlan.id,
          title: transaction.monthlyPlan.title,
          kind: transaction.monthlyPlan.kind,
        }
      : null,
  };
}

export function toPublicRecordedTransaction(transaction: Transaction): PublicRecordedTransaction {
  return {
    id: transaction.id,
    amount: transaction.amount,
    occurredAt: transaction.occurredAt,
    createdAt: transaction.createdAt,
    wallet: { id: transaction.wallet.id, name: transaction.wallet.name },
    monthlyPlanId: transaction.monthlyPlanId ?? null,
    liabilityId: transaction.liabilityId ?? null,
    scheduleMonth: transaction.scheduleMonth?.slice(0, 7) ?? null,
  };
}

function isValidOccurredDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= new Date().toISOString().slice(0, 10)
  );
}

async function visibleCategory(
  manager: EntityManager,
  ownerId: string,
  categoryId: string | null,
  type: TransactionType,
): Promise<Category | null> {
  if (!categoryId) return null;

  const category = await manager.findOne(Category, {
    where: [
      { id: categoryId, userId: ownerId },
      { id: categoryId, userId: IsNull() },
    ],
  });
  if (!category) throw new NotFoundError('Category not found.');

  if (type === TransactionType.INCOME && category.kind !== CategoryKind.INCOME) {
    throw new ValidationError('An INCOME transaction requires an income category.');
  }
  if (type === TransactionType.EXPENSE && category.kind !== CategoryKind.EXPENSE) {
    throw new ValidationError('An EXPENSE transaction requires an expense category.');
  }
  return category;
}

export interface TransactionShape {
  type: TransactionType;
  amount: string;
  title: string;
  walletId: string;
  toWalletId: string | null;
  categoryId: string | null;
  occurredAt: string;
}

async function validateShape(
  manager: EntityManager,
  ownerId: string,
  transaction: TransactionShape,
): Promise<void> {
  transaction.amount = toStored(transaction.amount);

  if (transaction.type !== TransactionType.ADJUSTMENT && !isPositive(transaction.amount)) {
    throw new ValidationError('amount must be greater than 0 unless type is ADJUSTMENT.');
  }

  if (transaction.type === TransactionType.TRANSFER) {
    if (!transaction.toWalletId || transaction.toWalletId === transaction.walletId) {
      throw new ValidationError('A TRANSFER requires two different wallets.');
    }
  } else if (transaction.toWalletId !== null) {
    throw new ValidationError('toWalletId is only allowed for a TRANSFER.');
  }

  if (!transaction.title.trim()) throw new ValidationError('title is required.');
  if (!isValidOccurredDate(transaction.occurredAt)) {
    throw new ValidationError('occurredAt must be a valid date that is not in the future.');
  }

  await visibleCategory(manager, ownerId, transaction.categoryId, transaction.type);
}

/**
 * Lock wallet rows in UUID order. Every ledger mutation uses these locks, preventing two
 * concurrent requests from reading the same old balance and overwriting one another.
 */
async function lockOwnedWallets(
  manager: EntityManager,
  ownerId: string,
  walletIds: Array<string | null>,
): Promise<Map<string, Wallet>> {
  const ids = [...new Set(walletIds.filter((id): id is string => Boolean(id)))].sort();
  const wallets = new Map<string, Wallet>();

  for (const id of ids) {
    const wallet = await manager.findOne(Wallet, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    // Treat another member's UUID exactly like a missing wallet: never disclose ownership.
    if (!wallet || wallet.userId !== ownerId) throw new NotFoundError('Wallet not found.');
    wallets.set(id, wallet);
  }
  return wallets;
}

/** Apply (`direction=1`) or reverse (`direction=-1`) one row's wallet effects. */
export async function applyEffect(
  manager: EntityManager,
  ownerId: string,
  transaction: TransactionShape,
  direction: 1 | -1,
  alreadyLocked?: Map<string, Wallet>,
): Promise<void> {
  const wallets =
    alreadyLocked ??
    (await lockOwnedWallets(manager, ownerId, [transaction.walletId, transaction.toWalletId]));
  const source = wallets.get(transaction.walletId);
  if (!source) throw new NotFoundError('Wallet not found.');

  let sourceDelta: string;
  switch (transaction.type) {
    case TransactionType.INCOME:
      sourceDelta = transaction.amount;
      break;
    case TransactionType.EXPENSE:
    case TransactionType.TRANSFER:
      sourceDelta = negate(transaction.amount);
      break;
    case TransactionType.ADJUSTMENT:
      sourceDelta = transaction.amount;
      break;
  }
  if (direction === -1) sourceDelta = negate(sourceDelta);

  // Save the source before calculating/saving the transfer destination. If the latter fails,
  // PostgreSQL rolls this write back with the rest of the callback (proved by walletBalance.test).
  source.balance = add(source.balance, sourceDelta);
  await manager.save(Wallet, source);

  if (transaction.type === TransactionType.TRANSFER) {
    const destinationId = transaction.toWalletId;
    const destination = destinationId ? wallets.get(destinationId) : undefined;
    if (!destination) throw new NotFoundError('Destination wallet not found.');
    const destinationDelta = direction === 1 ? transaction.amount : negate(transaction.amount);
    destination.balance = add(destination.balance, destinationDelta);
    await manager.save(Wallet, destination);
  }
}

export async function create(
  ownerId: string,
  dto: CreateTransactionDto,
): Promise<PublicTransaction> {
  const id = await AppDataSource.transaction(async (manager) => {
    const transaction = manager.create(Transaction, {
      userId: ownerId,
      walletId: dto.walletId,
      toWalletId: dto.toWalletId ?? null,
      categoryId: dto.categoryId ?? null,
      // liabilityId is server-owned provenance. The normal DTO does not declare it, and this
      // explicit value is a second backstop against forging a repayment link.
      liabilityId: null,
      monthlyPlanId: null,
      scheduleMonth: null,
      type: dto.type,
      amount: toStored(dto.amount),
      title: dto.title.trim(),
      note: dto.note?.trim() || null,
      receiptUrl: null,
      occurredAt: dto.occurredAt,
    });

    await validateShape(manager, ownerId, transaction);
    await applyEffect(manager, ownerId, transaction, 1);
    await manager.save(Transaction, transaction);
    if (transaction.type === TransactionType.EXPENSE) {
      await notifyOverBudget(ownerId, transaction.occurredAt, manager);
    }
    return transaction.id;
  });
  return getForOwner(ownerId, id);
}

export async function getForOwner(ownerId: string, id: string): Promise<PublicTransaction> {
  const transaction = await transactionRepo().findOne({
    where: { id, userId: ownerId },
    relations: {
      wallet: true,
      toWallet: true,
      category: true,
      liability: true,
      monthlyPlan: true,
    },
  });
  if (!transaction) throw new NotFoundError('Transaction not found.');
  return toPublicTransaction(transaction);
}

function resolveSort(sort: string | undefined): { column: string; direction: 'ASC' | 'DESC' } {
  switch (sort) {
    case 'occurredAt:asc':
    case 'occurredAt':
      return { column: 'txn.occurredAt', direction: 'ASC' };
    case 'amount:asc':
      return { column: 'txn.amount', direction: 'ASC' };
    case 'amount:desc':
      return { column: 'txn.amount', direction: 'DESC' };
    case 'createdAt:asc':
      return { column: 'txn.createdAt', direction: 'ASC' };
    case 'createdAt:desc':
      return { column: 'txn.createdAt', direction: 'DESC' };
    case '-occurredAt':
    case 'occurredAt:desc':
    default:
      return { column: 'txn.occurredAt', direction: 'DESC' };
  }
}

export async function listForOwner(
  ownerId: string,
  query: TransactionQueryDto = new TransactionQueryDto(),
): Promise<TransactionListResult> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    throw new ValidationError('Invalid pagination values.');
  }
  const validCalendarDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (query.dateFrom && !validCalendarDate(query.dateFrom)) {
    throw new ValidationError('dateFrom must be a valid date.');
  }
  if (query.dateTo && !validCalendarDate(query.dateTo)) {
    throw new ValidationError('dateTo must be a valid date.');
  }
  if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
    throw new ValidationError('dateFrom must be on or before dateTo.');
  }

  // Filter references obey the same visibility rules as write references. A guessed foreign UUID
  // is indistinguishable from a missing one instead of merely producing a revealing empty list.
  if (query.walletId) {
    const wallet = await AppDataSource.getRepository(Wallet).findOne({
      where: { id: query.walletId, userId: ownerId },
    });
    if (!wallet) throw new NotFoundError('Wallet not found.');
  }
  if (query.categoryId) {
    const category = await AppDataSource.getRepository(Category).findOne({
      where: [
        { id: query.categoryId, userId: ownerId },
        { id: query.categoryId, userId: IsNull() },
      ],
    });
    if (!category) throw new NotFoundError('Category not found.');
  }

  const builder = transactionRepo()
    .createQueryBuilder('txn')
    .leftJoinAndSelect('txn.wallet', 'wallet')
    .leftJoinAndSelect('txn.toWallet', 'toWallet')
    .leftJoinAndSelect('txn.category', 'category')
    .leftJoinAndSelect('txn.liability', 'liability')
    .leftJoinAndSelect('txn.monthlyPlan', 'monthlyPlan')
    .where('txn.userId = :ownerId', { ownerId });

  if (query.q?.trim()) {
    builder.andWhere("(txn.title ILIKE :q OR COALESCE(txn.note, '') ILIKE :q)", {
      q: `%${query.q.trim()}%`,
    });
  }
  if (query.type) builder.andWhere('txn.type = :type', { type: query.type });
  if (query.categoryId) {
    builder.andWhere('txn.categoryId = :categoryId', { categoryId: query.categoryId });
  }
  if (query.walletId) {
    builder.andWhere('(txn.walletId = :walletId OR txn.toWalletId = :walletId)', {
      walletId: query.walletId,
    });
  }
  if (query.dateFrom) builder.andWhere('txn.occurredAt >= :dateFrom', { dateFrom: query.dateFrom });
  if (query.dateTo) builder.andWhere('txn.occurredAt <= :dateTo', { dateTo: query.dateTo });

  const sort = resolveSort(query.sort);
  builder.orderBy(sort.column, sort.direction);
  if (sort.column !== 'txn.createdAt') builder.addOrderBy('txn.createdAt', 'DESC');
  builder
    .addOrderBy('txn.id', 'ASC')
    .skip((page - 1) * pageSize)
    .take(pageSize);

  const [transactions, total] = await builder.getManyAndCount();
  return { rows: transactions.map(toPublicTransaction), total, page, pageSize };
}

export async function update(
  ownerId: string,
  id: string,
  dto: UpdateTransactionDto,
): Promise<PublicTransaction> {
  await AppDataSource.transaction(async (manager) => {
    const current = await manager.findOne(Transaction, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!current) throw new NotFoundError('Transaction not found.');
    if (current.liabilityId || current.monthlyPlanId) {
      throw new ConflictError(
        'Monthly-plan and liability-payment transactions cannot be edited from the transaction ledger. Reverse the payment or monthly-plan record instead.',
      );
    }

    const oldShape: TransactionShape = {
      type: current.type,
      amount: current.amount,
      title: current.title,
      walletId: current.walletId,
      toWalletId: current.toWalletId,
      categoryId: current.categoryId,
      occurredAt: current.occurredAt,
    };

    const has = (key: keyof UpdateTransactionDto) => Object.prototype.hasOwnProperty.call(dto, key);
    const nextShape: TransactionShape = {
      type: dto.type ?? current.type,
      amount: dto.amount !== undefined ? toStored(dto.amount) : current.amount,
      title: dto.title !== undefined ? dto.title.trim() : current.title,
      walletId: dto.walletId ?? current.walletId,
      toWalletId: has('toWalletId') ? (dto.toWalletId ?? null) : current.toWalletId,
      categoryId: has('categoryId') ? (dto.categoryId ?? null) : current.categoryId,
      occurredAt: dto.occurredAt ?? current.occurredAt,
    };

    // Moving away from TRANSFER naturally clears the old destination unless the caller
    // explicitly supplied an invalid destination (which validateShape rejects).
    if (nextShape.type !== TransactionType.TRANSFER && !has('toWalletId')) {
      nextShape.toWalletId = null;
    }
    await validateShape(manager, ownerId, nextShape);

    // Lock the union once, in deterministic order, so undo-old/apply-new cannot deadlock when
    // an edit changes wallets or transaction type.
    const wallets = await lockOwnedWallets(manager, ownerId, [
      oldShape.walletId,
      oldShape.toWalletId,
      nextShape.walletId,
      nextShape.toWalletId,
    ]);
    await applyEffect(manager, ownerId, oldShape, -1, wallets);
    await applyEffect(manager, ownerId, nextShape, 1, wallets);

    current.type = nextShape.type;
    current.amount = nextShape.amount;
    current.title = nextShape.title;
    current.walletId = nextShape.walletId;
    current.toWalletId = nextShape.toWalletId;
    current.categoryId = nextShape.categoryId;
    current.occurredAt = nextShape.occurredAt;
    // A deleted plan leaves scheduleMonth behind as read-only historical provenance. If the user
    // later edits that now-standalone ledger row, it becomes an ordinary transaction and the old
    // obligation month no longer reliably describes it.
    if (!current.monthlyPlanId && !current.liabilityId && current.scheduleMonth) {
      current.scheduleMonth = null;
    }
    if (has('note')) current.note = dto.note?.trim() || null;
    await manager.save(Transaction, current);
    if (current.type === TransactionType.EXPENSE) {
      await notifyOverBudget(ownerId, current.occurredAt, manager);
    }
  });
  return getForOwner(ownerId, id);
}

export async function remove(ownerId: string, id: string): Promise<void> {
  let storedReceiptUrl: string | null = null;
  await AppDataSource.transaction(async (manager) => {
    const transaction = await manager.findOne(Transaction, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!transaction) throw new NotFoundError('Transaction not found.');
    if (transaction.liabilityId || transaction.monthlyPlanId) {
      throw new ConflictError(
        'Monthly-plan and liability-payment transactions cannot be deleted from the transaction ledger. Reverse the payment or monthly-plan record instead.',
      );
    }
    storedReceiptUrl = transaction.receiptUrl;

    await applyEffect(manager, ownerId, transaction, -1);
    await manager.remove(Transaction, transaction);
  });
  await cleanStoredReceipt(storedReceiptUrl, 'deleted transaction');
}

/** Receipt changes are deliberately isolated from all wallet-balance code. */
export async function attachReceipt(
  ownerId: string,
  id: string,
  fileUrl: string,
): Promise<PublicTransaction> {
  const result = await AppDataSource.transaction(async (manager) => {
    // Serialize attachment with transaction edits/deletion, then update only receiptUrl. This can
    // never replay stale amount/wallet fields or desynchronize the maintained wallet balance.
    const transaction = await manager.findOne(Transaction, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!transaction) throw new NotFoundError('Transaction not found.');
    const previousReceiptUrl = transaction.receiptUrl;
    await manager.update(Transaction, { id, userId: ownerId }, { receiptUrl: fileUrl });
    const updatedTransaction = await manager.findOne(Transaction, {
      where: { id, userId: ownerId },
      relations: {
        wallet: true,
        toWallet: true,
        category: true,
        liability: true,
        monthlyPlan: true,
      },
    });
    if (!updatedTransaction) throw new NotFoundError('Transaction not found.');
    return { previousReceiptUrl, transaction: toPublicTransaction(updatedTransaction) };
  });

  if (result.previousReceiptUrl !== fileUrl) {
    await cleanStoredReceipt(result.previousReceiptUrl, 'replaced receipt');
  }
  return result.transaction;
}

/** Resolve the private storage object only after proving the transaction belongs to this caller. */
export async function getReceiptStorageUrlForOwner(ownerId: string, id: string): Promise<string> {
  const transaction = await transactionRepo().findOne({
    select: { id: true, receiptUrl: true },
    where: { id, userId: ownerId },
  });
  if (!transaction?.receiptUrl) throw new NotFoundError('Receipt not found.');
  return transaction.receiptUrl;
}

async function cleanStoredReceipt(fileUrl: string | null, context: string): Promise<void> {
  if (!fileUrl) return;
  try {
    await localStorageService.removePublicUrl(fileUrl);
  } catch (error) {
    // The database operation has already committed; surface cleanup operationally without making
    // the client retry a ledger mutation that actually succeeded.
    console.error(`Failed to clean up ${context}:`, error);
  }
}

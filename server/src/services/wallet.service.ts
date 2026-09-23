import { AppDataSource } from '../config/data-source';
import { MonthlyPlan } from '../entities/MonthlyPlan';
import { Wallet, WalletType } from '../entities/Wallet';
import { Transaction, TransactionType } from '../entities/Transaction';
import { CreateWalletDto, UpdateWalletDto } from '../dto/wallet.dto';
import { ConflictError, NotFoundError } from '../common/AppError';
import { add, subtract, equals } from '../utils/money';

// Lazy repository accessors — resolved after AppDataSource.initialize() (same pattern as auth.service).
const walletRepo = () => AppDataSource.getRepository(Wallet);
const transactionRepo = () => AppDataSource.getRepository(Transaction);

// The shape returned to clients. `balance` is a numeric(14,2) decimal STRING (rule #5, never a float)
// and is read-only from the API's point of view — it's system-maintained (rule #4). userId is internal.
export interface PublicWallet {
  id: string;
  name: string;
  type: WalletType;
  balance: string;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
}

function toPublicWallet(w: Wallet): PublicWallet {
  return {
    id: w.id,
    name: w.name,
    type: w.type,
    balance: w.balance,
    currency: w.currency,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

// Load a wallet this owner is allowed to touch. Wallets have no shared "system" flavour, so the only
// failure is 404 — and another user's wallet also returns 404 (privacy: never confirm it exists, rule #3).
async function loadOwned(ownerId: string, id: string): Promise<Wallet> {
  const wallet = await walletRepo().findOne({ where: { id } });
  if (!wallet || wallet.userId !== ownerId) throw new NotFoundError('Wallet not found.');
  return wallet;
}

function postgresCode(error: unknown): string | undefined {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code ?? candidate.driverError?.code;
}

// GET /wallets — the owner's wallets, each carrying its balance. That balance is the MAINTAINED
// `balance` column: transaction.service keeps it correct inside DB transactions on every create/edit/
// delete (rule #4). We read it here rather than re-summing per request; the standalone computeBalance
// reconciliation (a separate step) is what proves the column still matches the transactions (BR-2).
export async function listForOwner(ownerId: string): Promise<PublicWallet[]> {
  const wallets = await walletRepo().find({
    where: { userId: ownerId },
    order: { createdAt: 'ASC' },
  });
  return wallets.map(toPublicWallet);
}

// GET /wallets/:id — one owned wallet (404 if missing or not this owner's).
export async function getForOwner(ownerId: string, id: string): Promise<PublicWallet> {
  return toPublicWallet(await loadOwned(ownerId, id));
}

/**
 * Independently derive a wallet balance from its ledger rows. Normal reads use the maintained
 * column for speed; this function is the reconciliation/proof path for BR-2 and tests.
 */
export async function computeBalance(ownerId: string, walletId: string): Promise<string> {
  await loadOwned(ownerId, walletId);
  const transactions = await transactionRepo().find({
    where: [
      { userId: ownerId, walletId },
      { userId: ownerId, toWalletId: walletId },
    ],
  });

  let balance = '0.00';
  for (const transaction of transactions) {
    if (transaction.walletId === walletId) {
      switch (transaction.type) {
        case TransactionType.INCOME:
        case TransactionType.ADJUSTMENT:
          balance = add(balance, transaction.amount);
          break;
        case TransactionType.EXPENSE:
        case TransactionType.TRANSFER:
          balance = subtract(balance, transaction.amount);
          break;
      }
    }
    if (transaction.type === TransactionType.TRANSFER && transaction.toWalletId === walletId) {
      balance = add(balance, transaction.amount);
    }
  }
  return balance;
}

export async function balanceMatchesLedger(ownerId: string, walletId: string): Promise<boolean> {
  const wallet = await loadOwned(ownerId, walletId);
  return equals(wallet.balance, await computeBalance(ownerId, walletId));
}

// POST /wallets — create a wallet owned by this member. Balance starts at 0.
export async function create(ownerId: string, dto: CreateWalletDto): Promise<PublicWallet> {
  const wallet = walletRepo().create({
    userId: ownerId,
    name: dto.name.trim(),
    type: dto.type,
    currency: dto.currency,
    balance: '0.00', // starts at 0 — SYSTEM-set, never from the client (rule #4/BR-2)
  });
  await walletRepo().save(wallet);
  return toPublicWallet(wallet);
}

// PATCH /wallets/:id — edit the descriptive fields only.
export async function update(
  ownerId: string,
  id: string,
  dto: UpdateWalletDto,
): Promise<PublicWallet> {
  // Update only descriptive columns. Saving a stale full Wallet could overwrite a balance that a
  // concurrent ledger transaction just maintained, even though this endpoint accepts no balance.
  const patch: Partial<Pick<Wallet, 'name' | 'type' | 'currency'>> = {};
  if (dto.name !== undefined) patch.name = dto.name.trim();
  if (dto.type !== undefined) patch.type = dto.type;
  if (dto.currency !== undefined) patch.currency = dto.currency;

  if (Object.keys(patch).length > 0) {
    const result = await walletRepo().update({ id, userId: ownerId }, patch);
    if (result.affected === 0) throw new NotFoundError('Wallet not found.');
  }
  return getForOwner(ownerId, id);
}

// DELETE /wallets/:id — delete a wallet, but only when it has no transaction history.
export async function remove(ownerId: string, id: string): Promise<void> {
  await AppDataSource.transaction(async (manager) => {
    // Recording locks MonthlyPlan before Wallet. Take the same order here before the SET NULL
    // referential action touches a default-wallet plan, otherwise concurrent record/delete can form
    // the inverse Wallet -> MonthlyPlan cycle. UUID ordering also matches reviewed batch recording.
    await manager
      .getRepository(MonthlyPlan)
      .createQueryBuilder('plan')
      .select('plan.id')
      .where('plan.userId = :ownerId', { ownerId })
      .andWhere('plan.defaultWalletId = :walletId', { walletId: id })
      .orderBy('plan.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();

    const wallet = await manager.findOne(Wallet, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!wallet) throw new NotFoundError('Wallet not found.');

    // rule #10 / BR-4: a wallet with any transaction history CANNOT be deleted → 409. Count inside
    // the locked transaction so a concurrent ledger insert either commits first and is observed, or
    // waits for this deletion and is rejected by the FK after the wallet has gone.
    const inUse = await manager.getRepository(Transaction).count({
      where: [{ walletId: id }, { toWalletId: id }],
    });
    if (inUse > 0) {
      throw new ConflictError('This wallet still has transactions and cannot be deleted.');
    }

    try {
      await manager.remove(Wallet, wallet);
    } catch (error) {
      if (postgresCode(error) === '23503') {
        throw new ConflictError('This wallet still has transactions and cannot be deleted.');
      }
      throw error;
    }
  });
}

// POST /wallets/:id/adjust — reconcile a wallet to a real-world `targetBalance` by posting a signed
// ADJUSTMENT for the difference. The whole thing is ATOMIC (rule #4): the ADJUSTMENT row and the new
// balance commit together, or — if anything throws — both roll back, so there is never a half-applied
// reconciliation.
export async function adjust(
  ownerId: string,
  walletId: string,
  targetBalance: string,
): Promise<PublicWallet> {
  // Fail fast on ownership/existence (404) before opening a DB transaction.
  await loadOwned(ownerId, walletId);

  return AppDataSource.transaction(async (manager) => {
    // Re-read the wallet INSIDE the transaction under a write lock (SELECT … FOR UPDATE). This makes
    // the delta computation authoritative: a concurrent transaction can't change the balance between
    // our read and our write, so there's no lost update — the target the user reconciled to is exact.
    const wallet = await manager.findOne(Wallet, {
      where: { id: walletId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!wallet) throw new NotFoundError('Wallet not found.'); // deleted between the check and here

    // Signed delta: how far the balance must move to reach the target. MAY be negative — via money.ts
    // integer math, never a JS float (rule #5).
    const delta = subtract(targetBalance, wallet.balance);

    // Already reconciled → don't record a no-op ADJUSTMENT (keeps the ledger clean).
    if (equals(delta, '0')) return toPublicWallet(wallet);

    // Post the signed ADJUSTMENT. Rule #8: an ADJUSTMENT may be negative/zero — the CHECK constraint
    // (type='ADJUSTMENT' OR amount>0) permits it, unlike INCOME/EXPENSE/TRANSFER.
    const adjustment = manager.create(Transaction, {
      userId: ownerId,
      walletId,
      type: TransactionType.ADJUSTMENT,
      amount: delta,
      title: 'Balance adjustment',
      occurredAt: new Date().toISOString().slice(0, 10), // today (UTC) as YYYY-MM-DD
    });
    await manager.save(adjustment);

    // The balance moves by EXACTLY the posted amount (the delta) → lands on the target. Same invariant
    // the transaction service will apply for every type: balance changes by the transaction's amount.
    wallet.balance = add(wallet.balance, delta);
    await manager.save(wallet);

    return toPublicWallet(wallet);
  });
}

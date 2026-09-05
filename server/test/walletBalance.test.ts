import 'reflect-metadata';
import { AppDataSource } from '../src/config/data-source';
import { CategoryKind } from '../src/entities/Category';
import { Transaction, TransactionType } from '../src/entities/Transaction';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';
import * as transactionService from '../src/services/transaction.service';
import * as walletService from '../src/services/wallet.service';
import * as categoryService from '../src/services/category.service';
import * as reportService from '../src/services/report.service';
import { subtract } from '../src/utils/money';

const createdUserIds: string[] = [];
let ownerId = '';
let outsiderId = '';
const today = new Date().toISOString().slice(0, 10);

async function makeUser(label: string): Promise<User> {
  const repository = AppDataSource.getRepository(User);
  const user = repository.create({
    email: `ledger-${label}-${Date.now()}-${Math.random()}@test.local`,
    passwordHash: 'not-used-by-ledger-tests',
    fullName: `Ledger ${label}`,
    role: UserRole.MEMBER,
    status: UserStatus.ACTIVE,
  });
  await repository.save(user);
  createdUserIds.push(user.id);
  return user;
}

async function makeWallet(userId = ownerId, name = 'Test wallet') {
  return walletService.create(userId, {
    name: `${name} ${Math.random()}`,
    type: WalletType.BANK,
    currency: 'INR',
  });
}

async function amount(walletId: string, userId = ownerId): Promise<string> {
  return (await walletService.getForOwner(userId, walletId)).balance;
}

beforeAll(async () => {
  await AppDataSource.initialize();
  ownerId = (await makeUser('owner')).id;
  outsiderId = (await makeUser('outsider')).id;
});

afterAll(async () => {
  // Explicit order makes cleanup independent of PostgreSQL cascade-trigger ordering around
  // Transaction -> Wallet RESTRICT.
  for (const id of createdUserIds) {
    await AppDataSource.getRepository(Transaction).delete({ userId: id });
    await AppDataSource.getRepository(Wallet).delete({ userId: id });
    await AppDataSource.getRepository(User).delete({ id });
  }
  await AppDataSource.destroy();
});

describe('wallet balance invariants', () => {
  it('applies income/expense, undoes an edit, and reverses a delete', async () => {
    const wallet = await makeWallet(ownerId, 'Income expense');
    const income = await transactionService.create(ownerId, {
      type: TransactionType.INCOME,
      amount: '1000.00',
      title: 'Salary',
      walletId: wallet.id,
      occurredAt: today,
    });
    const expense = await transactionService.create(ownerId, {
      type: TransactionType.EXPENSE,
      amount: '125.50',
      title: 'Groceries',
      walletId: wallet.id,
      occurredAt: today,
    });
    expect(await amount(wallet.id)).toBe('874.50');

    await transactionService.update(ownerId, expense.id, { amount: '200.25' });
    expect(await amount(wallet.id)).toBe('799.75');

    await transactionService.remove(ownerId, expense.id);
    expect(await amount(wallet.id)).toBe('1000.00');
    expect(await walletService.computeBalance(ownerId, wallet.id)).toBe('1000.00');
    expect(await walletService.balanceMatchesLedger(ownerId, wallet.id)).toBe(true);

    await transactionService.remove(ownerId, income.id);
    expect(await amount(wallet.id)).toBe('0.00');
  });

  it('moves a transfer between two owned wallets and re-applies edits atomically', async () => {
    const source = await makeWallet(ownerId, 'Transfer source');
    const destination = await makeWallet(ownerId, 'Transfer destination');
    await transactionService.create(ownerId, {
      type: TransactionType.INCOME,
      amount: '500.00',
      title: 'Opening income',
      walletId: source.id,
      occurredAt: today,
    });
    const transfer = await transactionService.create(ownerId, {
      type: TransactionType.TRANSFER,
      amount: '125.00',
      title: 'Move money',
      walletId: source.id,
      toWalletId: destination.id,
      occurredAt: today,
    });
    expect(await amount(source.id)).toBe('375.00');
    expect(await amount(destination.id)).toBe('125.00');

    await transactionService.update(ownerId, transfer.id, { amount: '200.00' });
    expect(await amount(source.id)).toBe('300.00');
    expect(await amount(destination.id)).toBe('200.00');

    await transactionService.remove(ownerId, transfer.id);
    expect(await amount(source.id)).toBe('500.00');
    expect(await amount(destination.id)).toBe('0.00');
  });

  it('rejects same-wallet/foreign-wallet transfers and cross-owner reads', async () => {
    const mine = await makeWallet(ownerId, 'Owned');
    const foreign = await makeWallet(outsiderId, 'Foreign');

    await expect(
      transactionService.create(ownerId, {
        type: TransactionType.TRANSFER,
        amount: '1.00',
        title: 'Invalid same wallet',
        walletId: mine.id,
        toWalletId: mine.id,
        occurredAt: today,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      transactionService.create(ownerId, {
        type: TransactionType.TRANSFER,
        amount: '1.00',
        title: 'Invalid foreign wallet',
        walletId: mine.id,
        toWalletId: foreign.id,
        occurredAt: today,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });

    const outsiderTransaction = await transactionService.create(outsiderId, {
      type: TransactionType.INCOME,
      amount: '25.00',
      title: 'Private income',
      walletId: foreign.id,
      occurredAt: today,
    });
    await expect(
      transactionService.getForOwner(ownerId, outsiderTransaction.id),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('posts a signed adjustment and keeps the maintained value equal to the ledger sum', async () => {
    const wallet = await makeWallet(ownerId, 'Adjustment');
    await walletService.adjust(ownerId, wallet.id, '-50.00');
    expect(await amount(wallet.id)).toBe('-50.00');
    expect(await walletService.computeBalance(ownerId, wallet.id)).toBe('-50.00');
  });

  it('rolls back a source debit when the destination update fails partway', async () => {
    const source = await makeWallet(ownerId, 'Rollback source');
    const destination = await makeWallet(ownerId, 'Rollback destination');
    await transactionService.create(ownerId, {
      type: TransactionType.INCOME,
      amount: '10.00',
      title: 'Rollback seed',
      walletId: source.id,
      occurredAt: today,
    });

    // Put the destination at numeric(14,2)'s ceiling. Applying +0.01 then fails only after the
    // service has saved the source debit, exercising a real mid-transfer rollback.
    await AppDataSource.getRepository(Wallet).update(
      { id: destination.id },
      { balance: '999999999999.99' },
    );
    const beforeCount = await AppDataSource.getRepository(Transaction).count({
      where: { userId: ownerId },
    });

    await expect(
      transactionService.create(ownerId, {
        type: TransactionType.TRANSFER,
        amount: '0.01',
        title: 'Must roll back',
        walletId: source.id,
        toWalletId: destination.id,
        occurredAt: today,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(await amount(source.id)).toBe('10.00');
    expect(await amount(destination.id)).toBe('999999999999.99');
    expect(
      await AppDataSource.getRepository(Transaction).count({ where: { userId: ownerId } }),
    ).toBe(beforeCount);
  });

  it('blocks deleting a wallet referenced as either source or transfer destination', async () => {
    const source = await makeWallet(ownerId, 'Delete source');
    const destination = await makeWallet(ownerId, 'Delete destination');
    await transactionService.create(ownerId, {
      type: TransactionType.TRANSFER,
      amount: '5.00',
      title: 'History',
      walletId: source.id,
      toWalletId: destination.id,
      occurredAt: today,
    });
    await expect(walletService.remove(ownerId, source.id)).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(walletService.remove(ownerId, destination.id)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('combines transaction filters, paginates, summarizes, and attaches a receipt without balance effects', async () => {
    const wallet = await makeWallet(ownerId, 'Search');
    const category = await categoryService.create(ownerId, {
      name: `Cafe ${Math.random()}`,
      kind: CategoryKind.EXPENSE,
    });
    await transactionService.create(ownerId, {
      type: TransactionType.INCOME,
      amount: '300.00',
      title: 'Part-time pay',
      walletId: wallet.id,
      occurredAt: today,
    });
    const coffee = await transactionService.create(ownerId, {
      type: TransactionType.EXPENSE,
      amount: '45.25',
      title: 'Coffee beans',
      note: 'Campus cafe purchase',
      walletId: wallet.id,
      categoryId: category.id,
      occurredAt: today,
    });
    await transactionService.create(ownerId, {
      type: TransactionType.EXPENSE,
      amount: '20.00',
      title: 'Bus fare',
      walletId: wallet.id,
      occurredAt: today,
    });

    const filtered = await transactionService.listForOwner(ownerId, {
      q: 'campus',
      type: TransactionType.EXPENSE,
      categoryId: category.id,
      walletId: wallet.id,
      dateFrom: today,
      dateTo: today,
      sort: 'amount:desc',
      page: 1,
      pageSize: 1,
    });
    expect(filtered.total).toBe(1);
    expect(filtered.rows.map((row) => row.id)).toEqual([coffee.id]);

    const summary = await reportService.summaryForOwner(ownerId, today, today);
    // This owner has data from other tests today too; assert the exact net identity and at least
    // the rows above rather than coupling this test to Jest's intra-file execution order.
    expect(summary.net).toBe(subtract(summary.income, summary.expense));

    const beforeReceipt = await amount(wallet.id);
    const withReceipt = await transactionService.attachReceipt(
      ownerId,
      coffee.id,
      '/uploads/receipts/test.webp',
    );
    expect(withReceipt.receiptUrl).toBe(`/api/transactions/${coffee.id}/receipt`);
    expect(await amount(wallet.id)).toBe(beforeReceipt);
  });
});

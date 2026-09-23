import 'reflect-metadata';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { QueryRunner } from 'typeorm';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { Category, CategoryKind } from '../src/entities/Category';
import { Liability, LiabilityKind } from '../src/entities/Liability';
import { MonthlyPlan } from '../src/entities/MonthlyPlan';
import { Transaction, TransactionType } from '../src/entities/Transaction';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';
import * as adminService from '../src/services/admin.service';
import * as categoryService from '../src/services/category.service';
import * as walletService from '../src/services/wallet.service';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'Test1234';
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const month = today.slice(0, 7);
const todayDay = Number(today.slice(8, 10));
const [currentYear, currentMonthNumber] = month.split('-').map(Number);
const previousMonth = `${currentMonthNumber === 1 ? currentYear - 1 : currentYear}-${String(
  currentMonthNumber === 1 ? 12 : currentMonthNumber - 1,
).padStart(2, '0')}`;
const nextMonth = `${currentMonthNumber === 12 ? currentYear + 1 : currentYear}-${String(
  currentMonthNumber === 12 ? 1 : currentMonthNumber + 1,
).padStart(2, '0')}`;

function shiftedMonth(source: string, offset: number): string {
  const [year, monthNumber] = source.split('-').map(Number);
  const ordinal = year * 12 + monthNumber - 1 + offset;
  const shiftedYear = Math.floor(ordinal / 12);
  const shiftedMonthNumber = (ordinal % 12) + 1;
  return `${shiftedYear}-${String(shiftedMonthNumber).padStart(2, '0')}`;
}

const twoMonthsAhead = shiftedMonth(month, 2);
const threeMonthsAhead = shiftedMonth(month, 3);
const createdUserIds: string[] = [];
let passwordHash = '';

interface Fixture {
  user: User;
  token: string;
  wallet: Wallet;
  wrongCurrencyWallet: Wallet;
  incomeCategory: Category;
  expenseCategory: Category;
}

function tokenFor(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' });
}

async function createFixture(
  label: string,
  options: { role?: UserRole; openingBalance?: string } = {},
): Promise<Fixture> {
  const userRepository = AppDataSource.getRepository(User);
  const user = await userRepository.save(
    userRepository.create({
      email: `monthly-plan-${label}-${marker}@test.local`,
      passwordHash,
      fullName: `Monthly plan ${label}`,
      role: options.role ?? UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      baseCurrency: 'INR',
    }),
  );
  createdUserIds.push(user.id);

  const openingBalance = options.openingBalance ?? '5000.00';
  const walletRepository = AppDataSource.getRepository(Wallet);
  const [wallet, wrongCurrencyWallet] = await walletRepository.save([
    walletRepository.create({
      userId: user.id,
      name: `${label} INR account`,
      type: WalletType.BANK,
      balance: openingBalance,
      currency: 'INR',
    }),
    walletRepository.create({
      userId: user.id,
      name: `${label} USD account`,
      type: WalletType.DIGITAL,
      balance: '0.00',
      currency: 'USD',
    }),
  ]);

  if (openingBalance !== '0.00') {
    const transactionRepository = AppDataSource.getRepository(Transaction);
    await transactionRepository.save(
      transactionRepository.create({
        userId: user.id,
        walletId: wallet.id,
        toWalletId: null,
        categoryId: null,
        liabilityId: null,
        type: TransactionType.ADJUSTMENT,
        amount: openingBalance,
        title: 'Fixture opening balance',
        note: null,
        receiptUrl: null,
        occurredAt: today,
      }),
    );
  }

  const categoryRepository = AppDataSource.getRepository(Category);
  const [incomeCategory, expenseCategory] = await categoryRepository.save([
    categoryRepository.create({
      userId: user.id,
      name: `${label} income`,
      kind: CategoryKind.INCOME,
    }),
    categoryRepository.create({
      userId: user.id,
      name: `${label} expense`,
      kind: CategoryKind.EXPENSE,
    }),
  ]);

  return {
    user,
    token: tokenFor(user),
    wallet,
    wrongCurrencyWallet,
    incomeCategory,
    expenseCategory,
  };
}

function salaryBody(fixture: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    type: 'INCOME',
    kind: 'SALARY',
    title: 'Monthly salary',
    amount: '1000.00',
    dueDay: todayDay,
    startMonth: month,
    endMonth: null,
    isActive: true,
    defaultWalletId: fixture.wallet.id,
    categoryId: fixture.incomeCategory.id,
    note: 'Expected salary',
    ...overrides,
  };
}

function expenseBody(fixture: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    type: 'EXPENSE',
    kind: 'SUBSCRIPTION',
    title: 'Monthly subscription',
    amount: '250.00',
    dueDay: todayDay,
    startMonth: month,
    endMonth: null,
    isActive: true,
    defaultWalletId: fixture.wallet.id,
    categoryId: fixture.expenseCategory.id,
    note: null,
    ...overrides,
  };
}

async function postPlan(fixture: Fixture, body: Record<string, unknown>) {
  return request(app)
    .post('/api/monthly-plans')
    .set('Authorization', `Bearer ${fixture.token}`)
    .send(body);
}

async function listPlans(fixture: Fixture) {
  return listPlansForMonth(fixture, month);
}

async function listPlansForMonth(fixture: Fixture, requestedMonth: string) {
  return request(app)
    .get('/api/monthly-plans')
    .query({ month: requestedMonth })
    .set('Authorization', `Bearer ${fixture.token}`);
}

async function walletBalance(walletId: string): Promise<string> {
  return (await AppDataSource.getRepository(Wallet).findOneByOrFail({ id: walletId })).balance;
}

async function liabilityBalance(liabilityId: string): Promise<string> {
  return (await AppDataSource.getRepository(Liability).findOneByOrFail({ id: liabilityId }))
    .balance;
}

async function publicLiability(fixture: Fixture, liabilityId: string) {
  return request(app)
    .get(`/api/portfolio/liabilities/${liabilityId}`)
    .set('Authorization', `Bearer ${fixture.token}`);
}

async function recordPlan(fixture: Fixture, planId: string, body: Record<string, unknown>) {
  return request(app)
    .post(`/api/monthly-plans/${planId}/records`)
    .set('Authorization', `Bearer ${fixture.token}`)
    .send(body);
}

async function recordBatch(fixture: Fixture, body: Record<string, unknown>) {
  return request(app)
    .post('/api/monthly-plans/records/batch')
    .set('Authorization', `Bearer ${fixture.token}`)
    .send(body);
}

async function listPlanRecords(fixture: Fixture, planId: string, recordMonth = month) {
  return request(app)
    .get(`/api/monthly-plans/${planId}/records`)
    .query({ month: recordMonth })
    .set('Authorization', `Bearer ${fixture.token}`);
}

async function reverseRecord(fixture: Fixture, planId: string, transactionId: string) {
  return request(app)
    .delete(`/api/monthly-plans/${planId}/records/${transactionId}`)
    .set('Authorization', `Bearer ${fixture.token}`);
}

/** Wait until another database session is blocked by a lock held by this exact runner. */
async function waitUntilBlockedBy(blocker: QueryRunner): Promise<void> {
  const [{ pid }] = (await blocker.query('SELECT pg_backend_pid()::int AS pid')) as Array<{
    pid: number;
  }>;
  const deadline = Date.now() + 5_000;

  while (Date.now() < deadline) {
    // Observe from a separate autocommit session. PostgreSQL caches statistics snapshots inside
    // a transaction, so polling pg_stat_activity through `blocker` could keep seeing its first
    // pre-block snapshot forever on a cold connection.
    const [{ blocked }] = (await AppDataSource.query(
      `SELECT EXISTS (
         SELECT 1
         FROM pg_stat_activity AS activity
         WHERE activity.pid <> $1
           AND $1 = ANY(pg_blocking_pids(activity.pid))
       ) AS blocked`,
      [pid],
    )) as Array<{ blocked: boolean }>;
    if (blocked) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }

  throw new Error('Timed out waiting for deletion to reach the monthly-plan lock.');
}

beforeAll(async () => {
  await AppDataSource.initialize();
  passwordHash = await bcrypt.hash(password, env.bcryptRounds);
});

afterAll(async () => {
  if (!AppDataSource.isInitialized) return;
  for (const userId of createdUserIds) {
    await AppDataSource.getRepository(User).delete({ id: userId });
  }
  await AppDataSource.destroy();
});

describe('monthly income, expense, and EMI plans', () => {
  it('supports owner-scoped CRUD and returns the complete public month snapshot', async () => {
    const fixture = await createFixture('crud');
    const created = await postPlan(
      fixture,
      salaryBody(fixture, {
        title: '  Campus salary  ',
        amount: 1250.5,
        note: '  Paid by the college  ',
        userId: 'forged-owner',
      }),
    );

    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      success: true,
      data: expect.objectContaining({
        id: expect.any(String),
        type: 'INCOME',
        kind: 'SALARY',
        title: 'Campus salary',
        amount: '1250.50',
        dueDay: todayDay,
        startMonth: month,
        endMonth: null,
        isActive: true,
        defaultWalletId: fixture.wallet.id,
        categoryId: fixture.incomeCategory.id,
        liabilityId: null,
        note: 'Paid by the college',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        defaultWallet: expect.objectContaining({
          id: fixture.wallet.id,
          name: fixture.wallet.name,
          currency: 'INR',
        }),
        category: expect.objectContaining({
          id: fixture.incomeCategory.id,
          name: fixture.incomeCategory.name,
          kind: 'INCOME',
        }),
        liability: null,
        monthState: {
          month,
          dueOn: today,
          status: 'DUE',
          recordedAmount: '0.00',
          remainingAmount: '1250.50',
          recordedThisMonth: false,
          isFinalInstallment: false,
        },
      }),
    });
    expect(created.body.data).not.toHaveProperty('userId');
    const planId = created.body.data.id as string;

    const listed = await listPlans(fixture);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual({
      success: true,
      data: {
        month,
        currency: 'INR',
        summary: {
          expectedIncome: '1250.50',
          expectedExpense: '0.00',
          remainingExpense: '0.00',
          expectedRemainder: '1250.50',
          activeCount: 1,
          dueCount: 1,
          recordedCount: 0,
        },
        plans: [expect.objectContaining({ id: planId })],
      },
    });

    const updated = await request(app)
      .patch(`/api/monthly-plans/${planId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        title: '  Updated salary  ',
        amount: '1300',
        note: null,
        type: 'EXPENSE',
        kind: 'OTHER',
        liabilityId: 'forged-link',
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      id: planId,
      type: 'INCOME',
      kind: 'SALARY',
      title: 'Updated salary',
      amount: '1300.00',
      liabilityId: null,
      note: null,
    });
    expect(updated.body.data).not.toHaveProperty('userId');

    const removed = await request(app)
      .delete(`/api/monthly-plans/${planId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ success: true, data: { id: planId, deleted: true } });

    const afterDelete = await listPlans(fixture);
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.data.plans).toEqual([]);
  });

  it('moves an upcoming due date to a later edited start month', async () => {
    const fixture = await createFixture('later-start-date');
    const created = await postPlan(
      fixture,
      expenseBody(fixture, { title: 'Starts next month', amount: '100.00', dueDay: 1 }),
    );
    expect(created.status).toBe(201);

    const updated = await request(app)
      .patch(`/api/monthly-plans/${created.body.data.id}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ startMonth: nextMonth });

    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      startMonth: nextMonth,
      monthState: {
        month,
        dueOn: `${nextMonth}-01`,
        status: 'UPCOMING',
        recordedAmount: '0.00',
        remainingAmount: '100.00',
        recordedThisMonth: false,
      },
    });

    const listed = await listPlans(fixture);
    expect(listed.status).toBe(200);
    expect(listed.body.data.summary).toMatchObject({
      expectedExpense: '0.00',
      remainingExpense: '0.00',
      activeCount: 0,
      dueCount: 0,
    });
    expect(
      listed.body.data.plans.find((plan: { id: string }) => plan.id === created.body.data.id)
        ?.monthState,
    ).toMatchObject({ month, dueOn: `${nextMonth}-01`, status: 'UPCOMING' });
  });

  it('records and reverses salary income using the default account', async () => {
    const fixture = await createFixture('salary-record');
    const plan = await postPlan(fixture, salaryBody(fixture));
    const planId = plan.body.data.id as string;

    const recorded = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      scheduleMonth: month,
      occurredAt: today,
      note: '  Salary received  ',
    });
    expect(recorded.status).toBe(201);
    expect(recorded.body.data.plan).toMatchObject({
      id: planId,
      monthState: {
        month,
        dueOn: today,
        status: 'RECORDED',
        recordedAmount: '1000.00',
        remainingAmount: '0.00',
        recordedThisMonth: true,
      },
    });
    expect(recorded.body.data.transaction).toMatchObject({
      walletId: fixture.wallet.id,
      toWalletId: null,
      categoryId: fixture.incomeCategory.id,
      liabilityId: null,
      monthlyPlanId: planId,
      scheduleMonth: month,
      type: 'INCOME',
      amount: '1000.00',
      note: 'Salary received',
      occurredAt: today,
    });
    const transactionId = recorded.body.data.transaction.id as string;
    expect(await walletBalance(fixture.wallet.id)).toBe('6000.00');

    const fetchedTransaction = await request(app)
      .get(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(fetchedTransaction.status).toBe(200);
    expect(fetchedTransaction.body.data).toMatchObject({
      id: transactionId,
      monthlyPlanId: planId,
      scheduleMonth: month,
      monthlyPlan: expect.objectContaining({ id: planId, title: 'Monthly salary' }),
    });

    const genericEdit = await request(app)
      .patch(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ amount: '1.00' });
    expect(genericEdit.status).toBe(409);
    expect(genericEdit.body.error.message).toContain('Reverse');

    const genericDelete = await request(app)
      .delete(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(genericDelete.status).toBe(409);
    expect(genericDelete.body.error.message).toContain('Reverse');
    expect(await walletBalance(fixture.wallet.id)).toBe('6000.00');

    const reversed = await reverseRecord(fixture, planId, transactionId);
    expect(reversed.status).toBe(200);
    expect(reversed.body.data).toMatchObject({
      transactionId,
      deleted: true,
      plan: {
        id: planId,
        monthState: expect.objectContaining({
          recordedAmount: '0.00',
          remainingAmount: '1000.00',
          recordedThisMonth: false,
        }),
      },
    });
    expect(await walletBalance(fixture.wallet.id)).toBe('5000.00');
    await request(app)
      .get(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .expect(404);
  });

  it('lists exact owner-scoped records by schedule month with newest entries first', async () => {
    const fixture = await createFixture('record-history');
    const foreign = await createFixture('record-history-foreign');
    const plan = await postPlan(
      fixture,
      salaryBody(fixture, { startMonth: previousMonth, amount: '1000.00' }),
    );
    const planId = plan.body.data.id as string;

    const firstCurrent = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '100.00',
      scheduleMonth: month,
      occurredAt: today,
    });
    const secondCurrent = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '150.00',
      scheduleMonth: month,
      occurredAt: today,
    });
    const historical = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      scheduleMonth: previousMonth,
      occurredAt: today,
    });
    expect(firstCurrent.status).toBe(201);
    expect(secondCurrent.status).toBe(201);
    expect(historical.status).toBe(201);

    await AppDataSource.getRepository(Transaction).update(
      { id: firstCurrent.body.data.transaction.id },
      { createdAt: new Date('2020-01-01T00:00:00.000Z') },
    );
    const currentRecords = await listPlanRecords(fixture, planId);
    expect(currentRecords.status).toBe(200);
    expect(currentRecords.body.data).toHaveLength(2);
    expect(currentRecords.body.data.map(({ id }: { id: string }) => id)).toEqual([
      secondCurrent.body.data.transaction.id,
      firstCurrent.body.data.transaction.id,
    ]);
    expect(currentRecords.body.data[0]).toEqual(
      expect.objectContaining({
        id: secondCurrent.body.data.transaction.id,
        amount: '150.00',
        occurredAt: today,
        wallet: { id: fixture.wallet.id, name: fixture.wallet.name },
        monthlyPlanId: planId,
        liabilityId: null,
        scheduleMonth: month,
      }),
    );
    expect(currentRecords.body.data[0]).toHaveProperty('createdAt');
    expect(currentRecords.body.data[0]).not.toHaveProperty('note');

    const historicalRecords = await listPlanRecords(fixture, planId, previousMonth);
    expect(historicalRecords.status).toBe(200);
    expect(historicalRecords.body.data).toEqual([
      expect.objectContaining({
        id: historical.body.data.transaction.id,
        occurredAt: today,
        scheduleMonth: previousMonth,
      }),
    ]);

    const foreignAttempt = await listPlanRecords(foreign, planId);
    expect(foreignAttempt.status).toBe(404);
    const invalidMonth = await listPlanRecords(fixture, planId, '2026-13');
    expect(invalidMonth.status).toBe(400);
  });

  it('includes direct liability payments that contribute to an EMI plan month', async () => {
    const fixture = await createFixture('emi-record-history');
    const created = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'History EMI',
      amount: '400.00',
      dueDay: todayDay,
      startMonth: month,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'History loan',
      liabilityKind: 'LOAN',
      remainingInstallments: 3,
    });
    const planId = created.body.data.id as string;
    const liabilityId = created.body.data.liabilityId as string;

    const direct = await request(app)
      .post(`/api/portfolio/liabilities/${liabilityId}/payments`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '100.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    const native = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '50.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(direct.status).toBe(201);
    expect(native.status).toBe(201);

    const records = await listPlanRecords(fixture, planId);
    expect(records.status).toBe(200);
    expect(records.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: direct.body.data.transaction.id,
          amount: '100.00',
          monthlyPlanId: null,
          liabilityId,
          scheduleMonth: null,
        }),
        expect.objectContaining({
          id: native.body.data.transaction.id,
          amount: '50.00',
          monthlyPlanId: planId,
          liabilityId,
          scheduleMonth: month,
        }),
      ]),
    );
  });

  it('records a reviewed due-item batch atomically across income, wallet, and EMI liability', async () => {
    const fixture = await createFixture('batch-record');
    const salary = await postPlan(fixture, salaryBody(fixture, { amount: '1000.00' }));
    const emi = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Batch education EMI',
      amount: '400.00',
      dueDay: todayDay,
      startMonth: month,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'Batch education loan',
      liabilityKind: 'LOAN',
      remainingInstallments: 3,
    });
    expect(salary.status).toBe(201);
    expect(emi.status).toBe(201);

    const response = await recordBatch(fixture, {
      scheduleMonth: month,
      occurredAt: today,
      items: [
        {
          planId: salary.body.data.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: '1000.00',
        },
        {
          planId: emi.body.data.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: '400.00',
        },
      ],
    });

    expect(response.status).toBe(201);
    expect(response.body.data.scheduleMonth).toBe(month);
    expect(response.body.data.plans.map(({ id }: { id: string }) => id)).toEqual([
      salary.body.data.id,
      emi.body.data.id,
    ]);
    expect(response.body.data.plans[0]).toMatchObject({
      defaultWallet: { id: fixture.wallet.id },
      category: { id: fixture.incomeCategory.id },
    });
    expect(response.body.data.plans).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: salary.body.data.id,
          monthState: expect.objectContaining({ status: 'RECORDED' }),
        }),
        expect.objectContaining({
          id: emi.body.data.id,
          monthState: expect.objectContaining({ status: 'RECORDED' }),
        }),
      ]),
    );
    expect(response.body.data.transactions).toEqual([
      expect.objectContaining({
        type: 'INCOME',
        amount: '1000.00',
        monthlyPlanId: salary.body.data.id,
        scheduleMonth: month,
        wallet: expect.objectContaining({ id: fixture.wallet.id }),
        category: expect.objectContaining({ id: fixture.incomeCategory.id }),
        monthlyPlan: expect.objectContaining({ id: salary.body.data.id }),
      }),
      expect.objectContaining({
        type: 'EXPENSE',
        amount: '400.00',
        monthlyPlanId: emi.body.data.id,
        liabilityId: emi.body.data.liabilityId,
        scheduleMonth: month,
        wallet: expect.objectContaining({ id: fixture.wallet.id }),
        category: expect.objectContaining({ id: fixture.expenseCategory.id }),
        liability: expect.objectContaining({ id: emi.body.data.liabilityId }),
        monthlyPlan: expect.objectContaining({ id: emi.body.data.id }),
      }),
    ]);
    expect(await walletBalance(fixture.wallet.id)).toBe('5600.00');
    expect(await liabilityBalance(emi.body.data.liabilityId)).toBe('800.00');
  });

  it('rolls back an earlier ledger and liability mutation when a later reviewed amount is stale', async () => {
    const fixture = await createFixture('batch-rollback');
    const createEmi = (title: string) =>
      postPlan(fixture, {
        type: 'EXPENSE',
        kind: 'EMI',
        title,
        amount: '100.00',
        dueDay: todayDay,
        startMonth: month,
        defaultWalletId: fixture.wallet.id,
        categoryId: fixture.expenseCategory.id,
        liabilityMode: 'CREATE',
        liabilityName: `${title} loan`,
        liabilityKind: 'LOAN',
        remainingInstallments: 5,
      });
    const created = await Promise.all([createEmi('Rollback EMI A'), createEmi('Rollback EMI B')]);
    expect(created.every(({ status }) => status === 201)).toBe(true);

    // The service locks/processes plan UUIDs in ascending order. Making the second locked row stale
    // guarantees that the first row has already inserted a transaction and reduced its liability.
    const [first, stale] = created
      .map(({ body }) => body.data as { id: string; liabilityId: string })
      .sort((left, right) => left.id.localeCompare(right.id));
    const response = await recordBatch(fixture, {
      scheduleMonth: month,
      occurredAt: today,
      items: [
        {
          planId: stale.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: '99.00',
        },
        {
          planId: first.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: '100.00',
        },
      ],
    });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/changed after review/i);
    expect(await walletBalance(fixture.wallet.id)).toBe('5000.00');
    expect(await liabilityBalance(first.liabilityId)).toBe('500.00');
    expect(await liabilityBalance(stale.liabilityId)).toBe('500.00');
    expect((await listPlanRecords(fixture, first.id)).body.data).toHaveLength(0);
    expect((await listPlanRecords(fixture, stale.id)).body.data).toHaveLength(0);
    expect(
      await AppDataSource.getRepository(Transaction).count({ where: { userId: fixture.user.id } }),
    ).toBe(1);
  });

  it('rejects duplicate, foreign, or wrong-currency rows in a reviewed batch', async () => {
    const fixture = await createFixture('batch-guards');
    const foreign = await createFixture('batch-guards-foreign');
    const plan = await postPlan(fixture, salaryBody(fixture));
    const foreignPlan = await postPlan(foreign, salaryBody(foreign));
    const duplicateBody = {
      scheduleMonth: month,
      occurredAt: today,
      items: [
        {
          planId: plan.body.data.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: '1000.00',
        },
        {
          planId: plan.body.data.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: '1000.00',
        },
      ],
    };

    const duplicate = await recordBatch(fixture, duplicateBody);
    expect(duplicate.status).toBe(400);
    expect(duplicate.body.error.message).toMatch(/only once/i);

    const missingReviewedAmount = await recordBatch(fixture, {
      scheduleMonth: month,
      occurredAt: today,
      items: [{ planId: plan.body.data.id, walletId: fixture.wallet.id }],
    });
    expect(missingReviewedAmount.status).toBe(400);
    expect(missingReviewedAmount.body.success).toBe(false);

    const foreignAttempt = await recordBatch(fixture, {
      scheduleMonth: month,
      occurredAt: today,
      items: [
        {
          planId: foreignPlan.body.data.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: '1000.00',
        },
      ],
    });
    expect(foreignAttempt.status).toBe(404);

    const wrongCurrency = await recordBatch(fixture, {
      scheduleMonth: month,
      occurredAt: today,
      items: [
        {
          planId: plan.body.data.id,
          walletId: fixture.wrongCurrencyWallet.id,
          expectedRemainingAmount: '1000.00',
        },
      ],
    });
    expect(wrongCurrency.status).toBe(400);
    expect(wrongCurrency.body.error.message).toMatch(/currency/i);
    expect(await walletBalance(fixture.wallet.id)).toBe('5000.00');
    expect((await listPlanRecords(fixture, plan.body.data.id)).body.data).toHaveLength(0);
  });

  it('rejects a reviewed amount that changed after a partial record without adding another row', async () => {
    const fixture = await createFixture('batch-stale-review');
    const created = await postPlan(fixture, expenseBody(fixture));
    const planId = created.body.data.id as string;
    const reviewed = await listPlans(fixture);
    const reviewedPlan = reviewed.body.data.plans.find(
      (candidate: { id: string }) => candidate.id === planId,
    );
    expect(reviewedPlan.monthState.remainingAmount).toBe('250.00');

    const partial = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '50.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(partial.status).toBe(201);

    const stale = await recordBatch(fixture, {
      scheduleMonth: month,
      occurredAt: today,
      items: [
        {
          planId,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: reviewedPlan.monthState.remainingAmount,
        },
      ],
    });

    expect(stale.status).toBe(409);
    expect(stale.body.error.message).toMatch(/changed after review/i);
    expect(await walletBalance(fixture.wallet.id)).toBe('4950.00');
    expect((await listPlanRecords(fixture, planId)).body.data).toHaveLength(1);
  });

  it('nets opposing effects before one same-wallet save near the numeric limit', async () => {
    const maximum = '999999999999.99';
    const openingBalance = '999999999999.98';
    const fixture = await createFixture('batch-net-wallet', { openingBalance });
    const salary = await postPlan(
      fixture,
      salaryBody(fixture, { title: 'Maximum income', amount: maximum }),
    );
    const expense = await postPlan(
      fixture,
      expenseBody(fixture, { title: 'Maximum expense', amount: maximum }),
    );
    expect(salary.status).toBe(201);
    expect(expense.status).toBe(201);

    const response = await recordBatch(fixture, {
      scheduleMonth: month,
      occurredAt: today,
      items: [
        {
          planId: salary.body.data.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: maximum,
        },
        {
          planId: expense.body.data.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: maximum,
        },
      ],
    });

    expect(response.status).toBe(201);
    expect(await walletBalance(fixture.wallet.id)).toBe(openingBalance);
    expect(response.body.data.transactions).toEqual([
      expect.objectContaining({ type: 'INCOME', amount: maximum }),
      expect.objectContaining({ type: 'EXPENSE', amount: maximum }),
    ]);
  });

  it('records a custom subscription amount and schedules only its exact remainder', async () => {
    const fixture = await createFixture('subscription-record');
    const plan = await postPlan(fixture, expenseBody(fixture));
    const planId = plan.body.data.id as string;

    const custom = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: 125.5,
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(custom.status).toBe(201);
    expect(custom.body.data.transaction).toMatchObject({
      monthlyPlanId: planId,
      scheduleMonth: month,
      type: 'EXPENSE',
      amount: '125.50',
    });
    expect(custom.body.data.plan.monthState).toMatchObject({
      recordedAmount: '125.50',
      remainingAmount: '124.50',
      recordedThisMonth: false,
    });
    const afterCustom = await listPlans(fixture);
    expect(afterCustom.body.data.summary).toMatchObject({
      expectedExpense: '250.00',
      remainingExpense: '124.50',
    });
    expect(await walletBalance(fixture.wallet.id)).toBe('4874.50');

    const remainder = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(remainder.status).toBe(201);
    expect(remainder.body.data.transaction.amount).toBe('124.50');
    expect(remainder.body.data.plan.monthState).toMatchObject({
      status: 'RECORDED',
      recordedAmount: '250.00',
      remainingAmount: '0.00',
      recordedThisMonth: true,
    });
    const afterRemainder = await listPlans(fixture);
    expect(afterRemainder.body.data.summary).toMatchObject({
      expectedExpense: '250.00',
      remainingExpense: '0.00',
    });
    expect(await walletBalance(fixture.wallet.id)).toBe('4750.00');

    const duplicate = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(duplicate.status).toBe(400);
    expect(await walletBalance(fixture.wallet.id)).toBe('4750.00');
  });

  it('does not let one overpaid expense hide another expense that is still left to pay', async () => {
    const fixture = await createFixture('remaining-expense-clamp');
    const overpaid = await postPlan(
      fixture,
      expenseBody(fixture, { title: 'Overpaid subscription' }),
    );
    await postPlan(fixture, expenseBody(fixture, { title: 'Unpaid utility bill', kind: 'BILL' }));

    const recorded = await recordPlan(fixture, overpaid.body.data.id, {
      mode: 'CUSTOM',
      amount: '300.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(recorded.status).toBe(201);

    const listed = await listPlans(fixture);
    expect(listed.body.data.summary).toMatchObject({
      expectedExpense: '500.00',
      remainingExpense: '250.00',
    });
  });

  it('keeps records after deleting a plan and safely treats later edits as standalone', async () => {
    const fixture = await createFixture('detached-plan-records');
    const plan = await postPlan(fixture, expenseBody(fixture, { title: 'Temporary bill plan' }));
    expect(plan.status).toBe(201);
    const planId = plan.body.data.id as string;

    const first = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '100.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    const second = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '50.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await walletBalance(fixture.wallet.id)).toBe('4850.00');

    const removedPlan = await request(app)
      .delete(`/api/monthly-plans/${planId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(removedPlan.status).toBe(200);

    const firstId = first.body.data.transaction.id as string;
    const secondId = second.body.data.transaction.id as string;
    const detached = await request(app)
      .get(`/api/transactions/${firstId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(detached.body.data).toMatchObject({
      monthlyPlanId: null,
      liabilityId: null,
      scheduleMonth: month,
    });

    const edited = await request(app)
      .patch(`/api/transactions/${firstId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ amount: '120.00', occurredAt: new Date().toISOString().slice(0, 10) });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({
      amount: '120.00',
      monthlyPlanId: null,
      liabilityId: null,
      scheduleMonth: null,
    });
    expect(await walletBalance(fixture.wallet.id)).toBe('4830.00');

    const deletedDetached = await request(app)
      .delete(`/api/transactions/${secondId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(deletedDetached.status).toBe(200);
    expect(await walletBalance(fixture.wallet.id)).toBe('4880.00');
  });

  it('creates an EMI and its liability with an exact amount-times-installments balance', async () => {
    const fixture = await createFixture('emi-create');
    const created = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Precision loan EMI',
      amount: '333.33',
      dueDay: todayDay,
      startMonth: month,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'Precision loan',
      liabilityKind: 'LOAN',
      remainingInstallments: 3,
    });

    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      type: 'EXPENSE',
      kind: 'EMI',
      amount: '333.33',
      liabilityId: expect.any(String),
      liability: expect.objectContaining({
        id: expect.any(String),
        name: 'Precision loan',
        kind: 'LOAN',
        balance: '999.99',
      }),
    });
    const liabilityId = created.body.data.liabilityId as string;
    const liability = await AppDataSource.getRepository(Liability).findOneByOrFail({
      id: liabilityId,
    });
    expect(liability).toMatchObject({
      userId: fixture.user.id,
      balance: '999.99',
      monthlyPayment: '333.33',
    });
    const publicRow = await publicLiability(fixture, liabilityId);
    expect(publicRow.status).toBe(200);
    expect(publicRow.body.data).toMatchObject({
      id: liabilityId,
      monthlyPayment: '333.33',
      monthlyPaymentDueDay: todayDay,
    });
  });

  it('links an EMI to an existing liability and keeps edits and deletion synchronized', async () => {
    const fixture = await createFixture('emi-existing');
    const liabilityResponse = await request(app)
      .post('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        name: 'Existing education loan',
        kind: LiabilityKind.LOAN,
        balance: '900.00',
        monthlyPayment: null,
        asOf: today,
      });
    expect(liabilityResponse.status).toBe(201);
    const liabilityId = liabilityResponse.body.data.id as string;

    const plan = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Education EMI',
      amount: '200.00',
      dueDay: todayDay,
      startMonth: month,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'EXISTING',
      liabilityId,
    });
    expect(plan.status).toBe(201);
    expect(plan.body.data).toMatchObject({
      liabilityId,
      liability: expect.objectContaining({ id: liabilityId, balance: '900.00' }),
    });
    const planId = plan.body.data.id as string;

    let liability = await AppDataSource.getRepository(Liability).findOneByOrFail({
      id: liabilityId,
    });
    expect(liability.monthlyPayment).toBe('200.00');
    let publicRow = await publicLiability(fixture, liabilityId);
    expect(publicRow.body.data).toMatchObject({
      monthlyPayment: '200.00',
      monthlyPaymentDueDay: todayDay,
    });

    const changed = await request(app)
      .patch(`/api/monthly-plans/${planId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ amount: '225.50', dueDay: 15 });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ amount: '225.50', dueDay: 15, liabilityId });
    liability = await AppDataSource.getRepository(Liability).findOneByOrFail({ id: liabilityId });
    expect(liability.monthlyPayment).toBe('225.50');
    publicRow = await publicLiability(fixture, liabilityId);
    expect(publicRow.body.data).toMatchObject({
      monthlyPayment: '225.50',
      monthlyPaymentDueDay: 15,
    });

    const deleted = await request(app)
      .delete(`/api/monthly-plans/${planId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(deleted.status).toBe(200);
    liability = await AppDataSource.getRepository(Liability).findOneByOrFail({ id: liabilityId });
    expect(liability).toMatchObject({
      balance: '900.00',
      monthlyPayment: null,
    });
    publicRow = await publicLiability(fixture, liabilityId);
    expect(publicRow.body.data).toMatchObject({
      monthlyPayment: null,
      monthlyPaymentDueDay: null,
    });
  });

  it('creates, updates, and removes the matching EMI plan from the liability side', async () => {
    const fixture = await createFixture('liability-side');
    const created = await request(app)
      .post('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        name: 'Bike loan',
        kind: LiabilityKind.LOAN,
        balance: '1200.00',
        monthlyPayment: '150.00',
        monthlyPaymentDueDay: 18,
        asOf: today,
      });
    expect(created.status).toBe(201);
    const liabilityId = created.body.data.id as string;

    let listed = await listPlans(fixture);
    let linkedPlan = listed.body.data.plans.find(
      (candidate: { liabilityId: string | null }) => candidate.liabilityId === liabilityId,
    );
    expect(linkedPlan).toMatchObject({
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Bike loan EMI',
      amount: '150.00',
      dueDay: 18,
      liabilityId,
      liability: expect.objectContaining({ id: liabilityId, balance: '1200.00' }),
    });

    const updated = await request(app)
      .patch(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ monthlyPayment: '175.00', monthlyPaymentDueDay: 20 });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      monthlyPayment: '175.00',
      monthlyPaymentDueDay: 20,
    });

    listed = await listPlans(fixture);
    linkedPlan = listed.body.data.plans.find(
      (candidate: { liabilityId: string | null }) => candidate.liabilityId === liabilityId,
    );
    expect(linkedPlan).toMatchObject({ amount: '175.00', dueDay: 20 });

    const cleared = await request(app)
      .patch(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ monthlyPayment: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data).toMatchObject({
      monthlyPayment: null,
      monthlyPaymentDueDay: null,
    });
    listed = await listPlans(fixture);
    expect(
      listed.body.data.plans.some(
        (candidate: { liabilityId: string | null }) => candidate.liabilityId === liabilityId,
      ),
    ).toBe(false);
  });

  it('counts legacy liability payments once alongside native EMI records', async () => {
    const fixture = await createFixture('legacy-payment-count');
    const created = await request(app)
      .post('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        name: 'Legacy-compatible loan',
        kind: LiabilityKind.LOAN,
        balance: '1000.00',
        monthlyPayment: '300.00',
        monthlyPaymentDueDay: todayDay,
        asOf: today,
      });
    expect(created.status).toBe(201);
    const liabilityId = created.body.data.id as string;

    const listed = await listPlans(fixture);
    const plan = listed.body.data.plans.find(
      (candidate: { liabilityId: string | null }) => candidate.liabilityId === liabilityId,
    );
    expect(plan).toBeDefined();
    const planId = plan.id as string;

    const legacyPayment = await request(app)
      .post(`/api/portfolio/liabilities/${liabilityId}/payments`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '100.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    expect(legacyPayment.status).toBe(201);
    expect(legacyPayment.body.data.transaction).toMatchObject({
      liabilityId,
      monthlyPlanId: null,
      scheduleMonth: null,
    });

    const nativePayment = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '50.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(nativePayment.status).toBe(201);
    expect(nativePayment.body.data.plan.monthState).toMatchObject({
      recordedAmount: '150.00',
      remainingAmount: '150.00',
      recordedThisMonth: false,
    });

    const scheduledRemainder = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(scheduledRemainder.status).toBe(201);
    expect(scheduledRemainder.body.data.transaction.amount).toBe('150.00');
    expect(scheduledRemainder.body.data.plan.monthState).toMatchObject({
      status: 'RECORDED',
      recordedAmount: '300.00',
      remainingAmount: '0.00',
      recordedThisMonth: true,
    });
    expect(await walletBalance(fixture.wallet.id)).toBe('4700.00');
    expect(await liabilityBalance(liabilityId)).toBe('700.00');
  });

  it('uses scheduleMonth rather than the payment date for a late EMI payment', async () => {
    const fixture = await createFixture('late-payment-month');
    const created = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Late EMI',
      amount: '200.00',
      dueDay: 1,
      startMonth: previousMonth,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'Late-payment loan',
      liabilityKind: 'LOAN',
      remainingInstallments: 5,
    });
    expect(created.status).toBe(201);
    const planId = created.body.data.id as string;
    const liabilityId = created.body.data.liabilityId as string;

    const paidLate = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      walletId: fixture.wallet.id,
      scheduleMonth: previousMonth,
      occurredAt: today,
    });
    expect(paidLate.status).toBe(201);
    expect(paidLate.body.data.plan.monthState).toMatchObject({
      month: previousMonth,
      status: 'RECORDED',
      recordedAmount: '200.00',
    });
    const previousPlans = await request(app)
      .get('/api/monthly-plans')
      .query({ month: previousMonth })
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(previousPlans.body.data.summary).toMatchObject({
      expectedExpense: '200.00',
      remainingExpense: '0.00',
    });

    const liability = await publicLiability(fixture, liabilityId);
    expect(liability.status).toBe(200);
    expect(liability.body.data).toMatchObject({
      monthlyPaymentDueDay: 1,
      paidThisMonth: false,
      paidThisMonthAmount: '0.00',
    });
    const currentPlans = await listPlans(fixture);
    const currentPlan = currentPlans.body.data.plans.find(
      (candidate: { id: string }) => candidate.id === planId,
    );
    expect(currentPlan.monthState).toMatchObject({
      month,
      recordedAmount: '0.00',
      remainingAmount: '200.00',
      recordedThisMonth: false,
    });
    expect(currentPlans.body.data.summary).toMatchObject({
      expectedExpense: '200.00',
      remainingExpense: '200.00',
    });
  });

  it('backfills an old monthly-payment liability before returning its public due day', async () => {
    const fixture = await createFixture('portfolio-backfill');
    const repository = AppDataSource.getRepository(Liability);
    const oldLiability = await repository.save(
      repository.create({
        userId: fixture.user.id,
        name: 'Pre-plan loan',
        kind: LiabilityKind.LOAN,
        balance: '600.00',
        monthlyPayment: '100.00',
        asOf: today,
        note: null,
      }),
    );

    const liability = await publicLiability(fixture, oldLiability.id);
    expect(liability.status).toBe(200);
    expect(liability.body.data).toMatchObject({
      id: oldLiability.id,
      monthlyPayment: '100.00',
      monthlyPaymentDueDay: 1,
    });

    const plans = await listPlans(fixture);
    expect(plans.body.data.plans).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'EXPENSE',
          kind: 'EMI',
          amount: '100.00',
          dueDay: 1,
          liabilityId: oldLiability.id,
        }),
      ]),
    );
  });

  it('rejects a payment due day when the liability has no resulting monthly payment', async () => {
    const fixture = await createFixture('orphan-due-day');
    const createWithoutPayment = await request(app)
      .post('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        name: 'No schedule loan',
        kind: LiabilityKind.LOAN,
        balance: '500.00',
        monthlyPayment: null,
        monthlyPaymentDueDay: 18,
        asOf: today,
      });
    expect(createWithoutPayment.status).toBe(400);

    const created = await request(app)
      .post('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        name: 'Unscheduled loan',
        kind: LiabilityKind.LOAN,
        balance: '500.00',
        monthlyPayment: null,
        monthlyPaymentDueDay: null,
        asOf: today,
      });
    expect(created.status).toBe(201);
    const liabilityId = created.body.data.id as string;

    const dueDayOnly = await request(app)
      .patch(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ monthlyPaymentDueDay: 18 });
    expect(dueDayOnly.status).toBe(400);

    const clearWithDueDay = await request(app)
      .patch(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ monthlyPayment: null, monthlyPaymentDueDay: 18 });
    expect(clearWithDueDay.status).toBe(400);

    const nullPair = await request(app)
      .patch(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ monthlyPayment: null, monthlyPaymentDueDay: null });
    expect(nullPair.status).toBe(200);

    const unchanged = await publicLiability(fixture, liabilityId);
    expect(unchanged.body.data).toMatchObject({
      monthlyPayment: null,
      monthlyPaymentDueDay: null,
    });
  });

  it('deleting a linked liability removes its EMI plan but retains detached ledger history', async () => {
    const fixture = await createFixture('linked-liability-delete');
    const created = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Delete-safe EMI',
      amount: '200.00',
      dueDay: todayDay,
      startMonth: month,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'Delete-safe loan',
      liabilityKind: 'LOAN',
      remainingInstallments: 4,
    });
    expect(created.status).toBe(201);
    const planId = created.body.data.id as string;
    const liabilityId = created.body.data.liabilityId as string;

    const recorded = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '75.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(recorded.status).toBe(201);
    const transactionId = recorded.body.data.transaction.id as string;

    const removed = await request(app)
      .delete(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data).toEqual({ id: liabilityId, deleted: true });

    await request(app)
      .get(`/api/monthly-plans/${planId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .expect(404);
    const retained = await request(app)
      .get(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(retained.status).toBe(200);
    expect(retained.body.data).toMatchObject({
      id: transactionId,
      amount: '75.00',
      liabilityId: null,
      monthlyPlanId: null,
      scheduleMonth: month,
    });
    expect(await walletBalance(fixture.wallet.id)).toBe('4925.00');

    const ordinaryDelete = await request(app)
      .delete(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(ordinaryDelete.status).toBe(200);
    expect(await walletBalance(fixture.wallet.id)).toBe('5000.00');
  });

  it('records custom, scheduled remainder, and full EMI payments and reverses them exactly', async () => {
    const fixture = await createFixture('emi-record');
    const created = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Laptop EMI',
      amount: '400.00',
      dueDay: todayDay,
      startMonth: month,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'Laptop loan',
      liabilityKind: 'OTHER',
      remainingInstallments: 3,
    });
    const planId = created.body.data.id as string;
    const liabilityId = created.body.data.liabilityId as string;

    const custom = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '150.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(custom.status).toBe(201);
    expect(custom.body.data.transaction).toMatchObject({
      type: 'EXPENSE',
      amount: '150.00',
      liabilityId,
      monthlyPlanId: planId,
      scheduleMonth: month,
    });
    expect(custom.body.data.plan).toMatchObject({
      liability: expect.objectContaining({ balance: '1050.00' }),
      monthState: expect.objectContaining({
        recordedAmount: '150.00',
        remainingAmount: '250.00',
        recordedThisMonth: false,
      }),
    });

    const scheduled = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(scheduled.status).toBe(201);
    expect(scheduled.body.data.transaction.amount).toBe('250.00');
    expect(scheduled.body.data.plan).toMatchObject({
      liability: expect.objectContaining({ balance: '800.00' }),
      monthState: expect.objectContaining({
        status: 'RECORDED',
        recordedAmount: '400.00',
        remainingAmount: '0.00',
        recordedThisMonth: true,
      }),
    });

    const full = await recordPlan(fixture, planId, {
      mode: 'FULL',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(full.status).toBe(201);
    expect(full.body.data.transaction).toMatchObject({ amount: '800.00', liabilityId });
    expect(full.body.data.plan).toMatchObject({
      liability: expect.objectContaining({ balance: '0.00' }),
      monthState: expect.objectContaining({ status: 'RECORDED', remainingAmount: '0.00' }),
    });
    expect(await walletBalance(fixture.wallet.id)).toBe('3800.00');
    expect(await liabilityBalance(liabilityId)).toBe('0.00');

    const fullTransactionId = full.body.data.transaction.id as string;
    const blockedEdit = await request(app)
      .patch(`/api/transactions/${fullTransactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ amount: '1.00' });
    const blockedDelete = await request(app)
      .delete(`/api/transactions/${fullTransactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(blockedEdit.status).toBe(409);
    expect(blockedDelete.status).toBe(409);

    const reversedFull = await reverseRecord(fixture, planId, fullTransactionId);
    expect(reversedFull.status).toBe(200);
    expect(reversedFull.body.data.plan).toMatchObject({
      liability: expect.objectContaining({ balance: '800.00' }),
      monthState: expect.objectContaining({
        status: 'RECORDED',
        recordedAmount: '400.00',
        remainingAmount: '0.00',
      }),
    });
    expect(await walletBalance(fixture.wallet.id)).toBe('4600.00');
    expect(await liabilityBalance(liabilityId)).toBe('800.00');

    expect((await reverseRecord(fixture, planId, scheduled.body.data.transaction.id)).status).toBe(
      200,
    );
    expect((await listPlans(fixture)).body.data.summary.remainingExpense).toBe('250.00');
    expect((await reverseRecord(fixture, planId, custom.body.data.transaction.id)).status).toBe(
      200,
    );
    expect((await listPlans(fixture)).body.data.summary.remainingExpense).toBe('400.00');
    expect(await walletBalance(fixture.wallet.id)).toBe('5000.00');
    expect(await liabilityBalance(liabilityId)).toBe('1200.00');
  });

  it('projects future EMI payoff months without writing and caps the final installment', async () => {
    const fixture = await createFixture('future-emi-projection');
    const created = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Projected final EMI',
      amount: '400.00',
      dueDay: 15,
      startMonth: month,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'Projected loan',
      liabilityKind: 'LOAN',
      remainingInstallments: 3,
      outstandingBalance: '1050.00',
    });
    expect(created.status).toBe(201);
    const planId = created.body.data.id as string;
    const liabilityId = created.body.data.liabilityId as string;

    const partial = await recordPlan(fixture, planId, {
      mode: 'CUSTOM',
      amount: '150.00',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(partial.status).toBe(201);
    expect(partial.body.data.plan.monthState).toMatchObject({
      recordedAmount: '150.00',
      remainingAmount: '250.00',
      isFinalInstallment: false,
    });
    expect(await liabilityBalance(liabilityId)).toBe('900.00');

    const transactionRepository = AppDataSource.getRepository(Transaction);
    const transactionCountBeforeForecast = await transactionRepository.count({
      where: { userId: fixture.user.id },
    });

    const next = await listPlansForMonth(fixture, nextMonth);
    const nextPlan = next.body.data.plans.find((plan: { id: string }) => plan.id === planId);
    expect(nextPlan.monthState).toMatchObject({
      month: nextMonth,
      status: 'UPCOMING',
      recordedAmount: '0.00',
      remainingAmount: '400.00',
      recordedThisMonth: false,
      isFinalInstallment: false,
    });
    expect(next.body.data.summary).toMatchObject({
      expectedExpense: '400.00',
      remainingExpense: '400.00',
      activeCount: 1,
    });

    const finalMonth = await listPlansForMonth(fixture, twoMonthsAhead);
    const finalPlan = finalMonth.body.data.plans.find((plan: { id: string }) => plan.id === planId);
    expect(finalPlan.monthState).toMatchObject({
      month: twoMonthsAhead,
      status: 'UPCOMING',
      recordedAmount: '0.00',
      remainingAmount: '250.00',
      recordedThisMonth: false,
      isFinalInstallment: true,
    });
    expect(finalMonth.body.data.summary).toMatchObject({
      expectedExpense: '250.00',
      remainingExpense: '250.00',
      activeCount: 1,
    });

    const finalDetail = await request(app)
      .get(`/api/monthly-plans/${planId}`)
      .query({ month: twoMonthsAhead })
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(finalDetail.status).toBe(200);
    expect(finalDetail.body.data.monthState).toEqual(finalPlan.monthState);

    const afterPayoff = await listPlansForMonth(fixture, threeMonthsAhead);
    const completedPlan = afterPayoff.body.data.plans.find(
      (plan: { id: string }) => plan.id === planId,
    );
    expect(completedPlan.monthState).toMatchObject({
      month: threeMonthsAhead,
      status: 'COMPLETED',
      recordedAmount: '0.00',
      remainingAmount: '0.00',
      recordedThisMonth: false,
      isFinalInstallment: false,
    });
    expect(afterPayoff.body.data.summary).toMatchObject({
      expectedExpense: '0.00',
      remainingExpense: '0.00',
      activeCount: 0,
    });

    expect(await walletBalance(fixture.wallet.id)).toBe('4850.00');
    expect(await liabilityBalance(liabilityId)).toBe('900.00');
    expect(await transactionRepository.count({ where: { userId: fixture.user.id } })).toBe(
      transactionCountBeforeForecast,
    );
  });

  it('respects future EMI start, end, and paused boundaries while forecasting', async () => {
    const fixture = await createFixture('future-emi-boundaries');
    const common = {
      type: 'EXPENSE',
      kind: 'EMI',
      amount: '400.00',
      dueDay: 15,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityKind: 'LOAN',
      remainingInstallments: 2,
      outstandingBalance: '800.00',
    };
    const [futureStart, ended, paused] = await Promise.all([
      postPlan(fixture, {
        ...common,
        title: 'Future-start EMI',
        startMonth: nextMonth,
        liabilityName: 'Future-start loan',
      }),
      postPlan(fixture, {
        ...common,
        title: 'One-month EMI range',
        startMonth: month,
        endMonth: month,
        liabilityName: 'Ended-range loan',
      }),
      postPlan(fixture, {
        ...common,
        title: 'Paused EMI',
        startMonth: month,
        isActive: false,
        liabilityName: 'Paused loan',
      }),
    ]);
    expect([futureStart.status, ended.status, paused.status]).toEqual([201, 201, 201]);
    const futureStartId = futureStart.body.data.id as string;
    const endedId = ended.body.data.id as string;
    const pausedId = paused.body.data.id as string;

    const secondFutureMonth = await listPlansForMonth(fixture, twoMonthsAhead);
    const byId = new Map<string, { monthState: Record<string, unknown> }>(
      secondFutureMonth.body.data.plans.map(
        (plan: { id: string; monthState: Record<string, unknown> }) => [plan.id, plan],
      ),
    );
    expect(byId.get(futureStartId)?.monthState).toMatchObject({
      status: 'UPCOMING',
      remainingAmount: '400.00',
      isFinalInstallment: true,
    });
    expect(byId.get(endedId)?.monthState).toMatchObject({
      status: 'ENDED',
      remainingAmount: '400.00',
      isFinalInstallment: false,
    });
    expect(byId.get(pausedId)?.monthState).toMatchObject({
      status: 'PAUSED',
      remainingAmount: '400.00',
      isFinalInstallment: false,
    });

    const monthAfterFuturePayoff = await listPlansForMonth(fixture, threeMonthsAhead);
    const futureStartAfterPayoff = monthAfterFuturePayoff.body.data.plans.find(
      (plan: { id: string }) => plan.id === futureStartId,
    );
    expect(futureStartAfterPayoff.monthState).toMatchObject({
      status: 'COMPLETED',
      remainingAmount: '0.00',
      isFinalInstallment: false,
    });
    expect(monthAfterFuturePayoff.body.data.summary).toMatchObject({
      expectedExpense: '0.00',
      remainingExpense: '0.00',
      activeCount: 0,
    });
  });

  it('reconstructs historical EMI targets after a later payoff and caps the final installment', async () => {
    const fixture = await createFixture('historical-emi');
    const created = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Short loan EMI',
      amount: '400.00',
      dueDay: 15,
      startMonth: previousMonth,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'Short loan',
      liabilityKind: 'LOAN',
      remainingInstallments: 2,
      outstandingBalance: '600.00',
    });
    expect(created.status).toBe(201);
    const planId = created.body.data.id as string;
    const liabilityId = created.body.data.liabilityId as string;

    const previousPayment = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      walletId: fixture.wallet.id,
      scheduleMonth: previousMonth,
      occurredAt: `${previousMonth}-15`,
    });
    expect(previousPayment.status).toBe(201);
    expect(previousPayment.body.data.transaction.amount).toBe('400.00');

    const finalPayment = await recordPlan(fixture, planId, {
      mode: 'FULL',
      walletId: fixture.wallet.id,
      scheduleMonth: month,
      occurredAt: today,
    });
    expect(finalPayment.status).toBe(201);
    expect(finalPayment.body.data.transaction.amount).toBe('200.00');
    expect(finalPayment.body.data.plan).toMatchObject({
      liability: expect.objectContaining({ balance: '0.00' }),
      monthState: {
        month,
        dueOn: expect.any(String),
        status: 'RECORDED',
        recordedAmount: '200.00',
        remainingAmount: '0.00',
        recordedThisMonth: true,
      },
    });
    expect(await liabilityBalance(liabilityId)).toBe('0.00');

    const historical = await request(app)
      .get(`/api/monthly-plans/${planId}`)
      .query({ month: previousMonth })
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(historical.status).toBe(200);
    expect(historical.body.data.monthState).toMatchObject({
      month: previousMonth,
      status: 'RECORDED',
      recordedAmount: '400.00',
      remainingAmount: '0.00',
    });

    const historicalList = await request(app)
      .get('/api/monthly-plans')
      .query({ month: previousMonth })
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(historicalList.status).toBe(200);
    expect(historicalList.body.data.summary).toMatchObject({
      expectedExpense: '400.00',
      remainingExpense: '0.00',
      activeCount: 1,
      recordedCount: 1,
    });

    const currentList = await listPlans(fixture);
    expect(currentList.status).toBe(200);
    expect(currentList.body.data.summary).toMatchObject({
      expectedExpense: '200.00',
      remainingExpense: '0.00',
      activeCount: 1,
      recordedCount: 1,
    });

    const future = await request(app)
      .get(`/api/monthly-plans/${planId}`)
      .query({ month: nextMonth })
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(future.status).toBe(200);
    expect(future.body.data.monthState).toMatchObject({
      month: nextMonth,
      status: 'COMPLETED',
      recordedAmount: '0.00',
      remainingAmount: '0.00',
      recordedThisMonth: false,
    });
    const futureList = await request(app)
      .get('/api/monthly-plans')
      .query({ month: nextMonth })
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(futureList.body.data.summary).toMatchObject({
      expectedExpense: '0.00',
      remainingExpense: '0.00',
      activeCount: 0,
    });
  });

  it('validates plan type, category, ownership, currency, money, dates, and EMI links', async () => {
    const fixture = await createFixture('validation');
    const foreign = await createFixture('validation-foreign');
    const foreignLiability = await AppDataSource.getRepository(Liability).save(
      AppDataSource.getRepository(Liability).create({
        userId: foreign.user.id,
        name: 'Private foreign loan',
        kind: LiabilityKind.LOAN,
        balance: '100.00',
        monthlyPayment: null,
        asOf: today,
        note: null,
      }),
    );

    const validationCases: Array<{ body: Record<string, unknown>; status: number }> = [
      { body: salaryBody(fixture, { type: 'EXPENSE' }), status: 400 },
      { body: expenseBody(fixture, { type: 'INCOME' }), status: 400 },
      {
        body: salaryBody(fixture, { categoryId: fixture.expenseCategory.id }),
        status: 400,
      },
      {
        body: expenseBody(fixture, { categoryId: fixture.incomeCategory.id }),
        status: 400,
      },
      { body: salaryBody(fixture, { amount: '0.00' }), status: 400 },
      { body: salaryBody(fixture, { amount: '1.001' }), status: 400 },
      { body: salaryBody(fixture, { dueDay: 0 }), status: 400 },
      { body: salaryBody(fixture, { dueDay: 32 }), status: 400 },
      { body: salaryBody(fixture, { startMonth: '2026-13' }), status: 400 },
      {
        body: salaryBody(fixture, { startMonth: '2026-10', endMonth: '2026-09' }),
        status: 400,
      },
      {
        body: salaryBody(fixture, { defaultWalletId: foreign.wallet.id }),
        status: 404,
      },
      {
        body: salaryBody(fixture, { defaultWalletId: fixture.wrongCurrencyWallet.id }),
        status: 400,
      },
      {
        body: salaryBody(fixture, { categoryId: foreign.incomeCategory.id }),
        status: 404,
      },
      {
        body: {
          ...expenseBody(fixture),
          kind: 'EMI',
          liabilityMode: 'EXISTING',
          liabilityId: foreignLiability.id,
        },
        status: 404,
      },
      {
        body: {
          ...expenseBody(fixture),
          kind: 'EMI',
          liabilityMode: 'CREATE',
          liabilityName: 'Invalid EMI',
          liabilityKind: 'LOAN',
          remainingInstallments: 0,
        },
        status: 400,
      },
      {
        body: {
          ...expenseBody(fixture),
          type: 'INCOME',
          kind: 'EMI',
          categoryId: fixture.incomeCategory.id,
          liabilityMode: 'CREATE',
          liabilityName: 'Invalid income EMI',
          liabilityKind: 'LOAN',
          remainingInstallments: 2,
        },
        status: 400,
      },
    ];

    for (const testCase of validationCases) {
      const response = await postPlan(fixture, testCase.body);
      expect(response.status).toBe(testCase.status);
      expect(response.body.success).toBe(false);
    }

    const list = await listPlans(fixture);
    expect(list.body.data.plans).toEqual([]);
  });

  it('validates record modes, schedule dates, account access, and FULL eligibility', async () => {
    const fixture = await createFixture('record-validation');
    const foreign = await createFixture('record-validation-foreign');
    const plan = await postPlan(fixture, expenseBody(fixture));
    const planId = plan.body.data.id as string;
    const differentMonth = month.endsWith('-01')
      ? `${Number(month.slice(0, 4)) - 1}-12`
      : `${month.slice(0, 4)}-${String(Number(month.slice(5, 7)) - 1).padStart(2, '0')}`;

    const cases: Array<{ body: Record<string, unknown>; status: number }> = [
      {
        body: {
          mode: 'CUSTOM',
          walletId: fixture.wallet.id,
          scheduleMonth: month,
          occurredAt: today,
        },
        status: 400,
      },
      {
        body: {
          mode: 'SCHEDULED',
          amount: '1.00',
          walletId: fixture.wallet.id,
          scheduleMonth: month,
          occurredAt: today,
        },
        status: 400,
      },
      {
        body: {
          mode: 'FULL',
          walletId: fixture.wallet.id,
          scheduleMonth: month,
          occurredAt: today,
        },
        status: 400,
      },
      {
        body: {
          mode: 'CUSTOM',
          amount: '10.00',
          walletId: fixture.wallet.id,
          scheduleMonth: '2026-13',
          occurredAt: today,
        },
        status: 400,
      },
      {
        body: {
          mode: 'CUSTOM',
          amount: '10.00',
          walletId: fixture.wallet.id,
          scheduleMonth: differentMonth,
          occurredAt: today,
        },
        status: 400,
      },
      {
        body: {
          mode: 'CUSTOM',
          amount: '10.00',
          walletId: foreign.wallet.id,
          scheduleMonth: month,
          occurredAt: today,
        },
        status: 404,
      },
      {
        body: {
          mode: 'CUSTOM',
          amount: '10.00',
          walletId: fixture.wrongCurrencyWallet.id,
          scheduleMonth: month,
          occurredAt: today,
        },
        status: 400,
      },
    ];

    for (const testCase of cases) {
      const response = await recordPlan(fixture, planId, testCase.body);
      expect(response.status).toBe(testCase.status);
      expect(response.body.success).toBe(false);
    }
    expect(await walletBalance(fixture.wallet.id)).toBe('5000.00');
    expect(
      await AppDataSource.getRepository(Transaction).count({ where: { userId: fixture.user.id } }),
    ).toBe(1);
  });

  it('rejects recording an applicable EMI plan for a future schedule month without writes', async () => {
    const fixture = await createFixture('future-record-guard');
    const created = await postPlan(fixture, {
      type: 'EXPENSE',
      kind: 'EMI',
      title: 'Future guarded EMI',
      amount: '300.00',
      dueDay: todayDay,
      startMonth: month,
      endMonth: nextMonth,
      isActive: true,
      defaultWalletId: fixture.wallet.id,
      categoryId: fixture.expenseCategory.id,
      liabilityMode: 'CREATE',
      liabilityName: 'Future guarded loan',
      liabilityKind: 'LOAN',
      remainingInstallments: 4,
    });
    expect(created.status).toBe(201);
    const planId = created.body.data.id as string;
    const liabilityId = created.body.data.liabilityId as string;
    const transactionRepository = AppDataSource.getRepository(Transaction);
    const transactionCountBefore = await transactionRepository.count({
      where: { userId: fixture.user.id },
    });

    const response = await recordPlan(fixture, planId, {
      mode: 'SCHEDULED',
      walletId: fixture.wallet.id,
      scheduleMonth: nextMonth,
      occurredAt: today,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/future scheduleMonth cannot be recorded yet/i);
    expect(await walletBalance(fixture.wallet.id)).toBe('5000.00');
    expect(await liabilityBalance(liabilityId)).toBe('1200.00');
    expect(await transactionRepository.count({ where: { userId: fixture.user.id } })).toBe(
      transactionCountBefore,
    );
  });

  it("hides another owner's plans and treats their ids and resources as missing", async () => {
    const owner = await createFixture('scope-owner');
    const outsider = await createFixture('scope-outsider');
    const created = await postPlan(owner, salaryBody(owner));
    const planId = created.body.data.id as string;

    await request(app).get('/api/monthly-plans').query({ month }).expect(401);

    const outsiderList = await listPlans(outsider);
    expect(outsiderList.status).toBe(200);
    expect(outsiderList.body.data.plans).toEqual([]);

    await request(app)
      .patch(`/api/monthly-plans/${planId}`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ title: 'Stolen plan' })
      .expect(404);
    await request(app)
      .delete(`/api/monthly-plans/${planId}`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .expect(404);
    await request(app)
      .post(`/api/monthly-plans/${planId}/records`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({
        mode: 'SCHEDULED',
        walletId: outsider.wallet.id,
        scheduleMonth: month,
        occurredAt: today,
      })
      .expect(404);

    const ownerList = await listPlans(owner);
    expect(ownerList.body.data.plans).toEqual([
      expect.objectContaining({ id: planId, title: 'Monthly salary' }),
    ]);
    expect(await walletBalance(owner.wallet.id)).toBe('5000.00');
  });

  it('locks a default-wallet plan before deleting its wallet', async () => {
    const fixture = await createFixture('wallet-delete-order', { openingBalance: '0.00' });
    const created = await postPlan(fixture, expenseBody(fixture));
    expect(created.status).toBe(201);
    const planId = created.body.data.id as string;
    const runner = AppDataSource.createQueryRunner();
    await runner.connect();
    let deletion: Promise<unknown | null> | undefined;

    try {
      await runner.startTransaction();
      await runner.manager.findOneOrFail(MonthlyPlan, {
        where: { id: planId },
        lock: { mode: 'pessimistic_write' },
      });
      deletion = walletService.remove(fixture.user.id, fixture.wallet.id).then(
        () => null,
        (error: unknown) => error,
      );
      await waitUntilBlockedBy(runner);

      // This is the decisive ordering probe: deletion must not own Wallet while it waits for Plan.
      await runner.manager.findOneOrFail(Wallet, {
        where: { id: fixture.wallet.id },
        lock: { mode: 'pessimistic_write' },
      });
      await runner.commitTransaction();
      expect(await deletion).toBeNull();
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      if (deletion) await deletion;
    }

    expect(
      await AppDataSource.getRepository(Wallet).findOneBy({ id: fixture.wallet.id }),
    ).toBeNull();
    expect(
      (await AppDataSource.getRepository(MonthlyPlan).findOneByOrFail({ id: planId }))
        .defaultWalletId,
    ).toBeNull();
  });

  it('locks a referencing plan before deleting its custom category', async () => {
    const fixture = await createFixture('category-delete-order', { openingBalance: '0.00' });
    const created = await postPlan(fixture, expenseBody(fixture));
    expect(created.status).toBe(201);
    const planId = created.body.data.id as string;
    const runner = AppDataSource.createQueryRunner();
    await runner.connect();
    let deletion: Promise<unknown | null> | undefined;

    try {
      await runner.startTransaction();
      await runner.manager.findOneOrFail(MonthlyPlan, {
        where: { id: planId },
        lock: { mode: 'pessimistic_write' },
      });
      deletion = categoryService.remove(fixture.user.id, fixture.expenseCategory.id).then(
        () => null,
        (error: unknown) => error,
      );
      await waitUntilBlockedBy(runner);

      // Recording owns Plan before it needs Category, so deletion must follow the same order.
      await runner.manager.findOneOrFail(Category, {
        where: { id: fixture.expenseCategory.id },
        lock: { mode: 'pessimistic_write' },
      });
      await runner.commitTransaction();
      expect(await deletion).toBeNull();
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      if (deletion) await deletion;
    }

    expect(
      await AppDataSource.getRepository(Category).findOneBy({ id: fixture.expenseCategory.id }),
    ).toBeNull();
    expect(
      (await AppDataSource.getRepository(MonthlyPlan).findOneByOrFail({ id: planId })).categoryId,
    ).toBeNull();
  });

  it('locks every referencing plan before an admin deletes a shared system category', async () => {
    const fixture = await createFixture('system-category-delete-order', {
      openingBalance: '0.00',
    });
    const categoryRepository = AppDataSource.getRepository(Category);
    const systemCategory = await categoryRepository.save(
      categoryRepository.create({
        userId: null,
        name: `Monthly plan system ${marker}`,
        kind: CategoryKind.EXPENSE,
      }),
    );
    const created = await postPlan(
      fixture,
      expenseBody(fixture, { categoryId: systemCategory.id }),
    );
    expect(created.status).toBe(201);
    const planId = created.body.data.id as string;

    await expect(
      adminService.updateSystemCategory(systemCategory.id, { kind: CategoryKind.INCOME }),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: 'The kind of an in-use system category cannot be changed.',
    });

    const runner = AppDataSource.createQueryRunner();
    await runner.connect();
    let deletion: Promise<unknown | null> | undefined;

    try {
      await runner.startTransaction();
      await runner.manager.findOneOrFail(MonthlyPlan, {
        where: { id: planId },
        lock: { mode: 'pessimistic_write' },
      });
      deletion = adminService.removeSystemCategory(systemCategory.id).then(
        () => null,
        (error: unknown) => error,
      );
      await waitUntilBlockedBy(runner);

      await runner.manager.findOneOrFail(Category, {
        where: { id: systemCategory.id },
        lock: { mode: 'pessimistic_write' },
      });
      await runner.commitTransaction();
      expect(await deletion).toBeNull();
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      if (deletion) await deletion;
    }

    expect(await categoryRepository.findOneBy({ id: systemCategory.id })).toBeNull();
    expect(
      (await AppDataSource.getRepository(MonthlyPlan).findOneByOrFail({ id: planId })).categoryId,
    ).toBeNull();
  });

  it('serializes duplicate scheduled records so a month affects the wallet only once', async () => {
    const fixture = await createFixture('concurrency');
    const plan = await postPlan(
      fixture,
      expenseBody(fixture, { title: 'Concurrent bill', kind: 'BILL', amount: '100.00' }),
    );
    const planId = plan.body.data.id as string;
    const makeRequest = () =>
      recordPlan(fixture, planId, {
        mode: 'SCHEDULED',
        walletId: fixture.wallet.id,
        scheduleMonth: month,
        occurredAt: today,
      });

    const results = await Promise.all([makeRequest(), makeRequest()]);
    const statuses = results.map(({ status }) => status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.every((status) => [201, 400, 409].includes(status))).toBe(true);
    expect(await walletBalance(fixture.wallet.id)).toBe('4900.00');
    expect(
      await AppDataSource.getRepository(Transaction).count({ where: { userId: fixture.user.id } }),
    ).toBe(2);

    const listed = await listPlans(fixture);
    const persistedPlan = listed.body.data.plans.find(
      (candidate: { id: string }) => candidate.id === planId,
    );
    expect(persistedPlan.monthState).toMatchObject({
      status: 'RECORDED',
      recordedAmount: '100.00',
      remainingAmount: '0.00',
      recordedThisMonth: true,
    });
  });
});

import 'reflect-metadata';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { portfolioToday } from '../src/dto/portfolio.dto';
import { Category, CategoryKind } from '../src/entities/Category';
import { Liability, LiabilityKind } from '../src/entities/Liability';
import { MonthlyPlan } from '../src/entities/MonthlyPlan';
import { Transaction, TransactionType } from '../src/entities/Transaction';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';
import { localStorageService } from '../src/services/localStorage.service';
import * as walletService from '../src/services/wallet.service';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'Test1234';
const today = portfolioToday();
const yesterday = new Date(`${today}T00:00:00Z`);
yesterday.setUTCDate(yesterday.getUTCDate() - 1);
const ledgerSafeDate = yesterday.toISOString().slice(0, 10);
const [todayYear, todayMonth] = today.split('-').map(Number);
const previousMonthDate = new Date(Date.UTC(todayYear, todayMonth - 2, 15))
  .toISOString()
  .slice(0, 10);
const previousMonth = previousMonthDate.slice(0, 7);
const currentMonth = today.slice(0, 7);
const nextMonth = new Date(Date.UTC(todayYear, todayMonth, 1)).toISOString().slice(0, 7);
const createdUserIds: string[] = [];
let passwordHash = '';

interface Fixture {
  user: User;
  token: string;
  wallet: Wallet;
  liability: Liability;
}

function tokenFor(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' });
}

async function createFixture(
  label: string,
  options: {
    role?: UserRole;
    baseCurrency?: string;
    walletCurrency?: string;
    walletBalance?: string;
    liabilityBalance?: string;
    monthlyPayment?: string | null;
  } = {},
): Promise<Fixture> {
  const userRepository = AppDataSource.getRepository(User);
  const user = await userRepository.save(
    userRepository.create({
      email: `liability-payment-${label}-${marker}@test.local`,
      passwordHash,
      fullName: `Liability payment ${label}`,
      role: options.role ?? UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      baseCurrency: options.baseCurrency ?? 'INR',
    }),
  );
  createdUserIds.push(user.id);

  const walletBalance = options.walletBalance ?? '5000.00';
  const walletRepository = AppDataSource.getRepository(Wallet);
  const wallet = await walletRepository.save(
    walletRepository.create({
      userId: user.id,
      name: `${label} wallet`,
      type: WalletType.BANK,
      currency: options.walletCurrency ?? options.baseCurrency ?? 'INR',
      balance: walletBalance,
    }),
  );

  if (walletBalance !== '0.00') {
    const transactionRepository = AppDataSource.getRepository(Transaction);
    await transactionRepository.save(
      transactionRepository.create({
        userId: user.id,
        walletId: wallet.id,
        toWalletId: null,
        categoryId: null,
        liabilityId: null,
        type: TransactionType.ADJUSTMENT,
        amount: walletBalance,
        title: 'Fixture opening balance',
        note: null,
        receiptUrl: null,
        occurredAt: ledgerSafeDate,
      }),
    );
  }

  const liabilityRepository = AppDataSource.getRepository(Liability);
  const liability = await liabilityRepository.save(
    liabilityRepository.create({
      userId: user.id,
      name: `${label} loan`,
      kind: LiabilityKind.LOAN,
      balance: options.liabilityBalance ?? '3000.00',
      monthlyPayment: options.monthlyPayment === undefined ? '1000.00' : options.monthlyPayment,
      asOf: today,
      note: null,
    }),
  );

  return { user, token: tokenFor(user), wallet, liability };
}

function paymentPath(liabilityId: string): string {
  return `/api/portfolio/liabilities/${liabilityId}/payments`;
}

function listPayments(fixture: Fixture, liabilityId: string, month = currentMonth) {
  return request(app)
    .get(paymentPath(liabilityId))
    .query({ month })
    .set('Authorization', `Bearer ${fixture.token}`);
}

async function persistedMoney(fixture: Fixture): Promise<{ wallet: string; liability: string }> {
  const [wallet, liability] = await Promise.all([
    AppDataSource.getRepository(Wallet).findOneByOrFail({ id: fixture.wallet.id }),
    AppDataSource.getRepository(Liability).findOneByOrFail({ id: fixture.liability.id }),
  ]);
  return { wallet: wallet.balance, liability: liability.balance };
}

beforeAll(async () => {
  await AppDataSource.initialize();
  passwordHash = await bcrypt.hash(password, env.bcryptRounds);
});

afterAll(async () => {
  for (const id of createdUserIds) await AppDataSource.getRepository(User).delete({ id });
  await AppDataSource.destroy();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('liability repayment ledger integration', () => {
  it('normalizes, validates, and clears an optional positive monthly payment', async () => {
    const fixture = await createFixture('monthly-field', { monthlyPayment: null });
    const created = await request(app)
      .post('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        name: 'Second loan',
        kind: 'OTHER',
        balance: '250.00',
        monthlyPayment: 25.5,
        asOf: today,
      });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      balance: '250.00',
      monthlyPayment: '25.50',
      paidThisMonth: false,
      paidThisMonthAmount: '0.00',
    });

    for (const monthlyPayment of ['0', '-1', '1.001', '1000000000000.00']) {
      const invalid = await request(app)
        .patch(`/api/portfolio/liabilities/${created.body.data.id}`)
        .set('Authorization', `Bearer ${fixture.token}`)
        .send({ monthlyPayment });
      expect(invalid.status).toBe(400);
    }

    const cleared = await request(app)
      .patch(`/api/portfolio/liabilities/${created.body.data.id}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ monthlyPayment: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.monthlyPayment).toBeNull();
  });

  it('posts a custom expense atomically and leaves net worth unchanged', async () => {
    const fixture = await createFixture('custom');
    const before = await request(app)
      .get('/api/portfolio/summary')
      .set('Authorization', `Bearer ${fixture.token}`);

    const paid = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: 300,
        walletId: fixture.wallet.id,
        occurredAt: today,
        note: '  First part-payment  ',
      });
    expect(paid.status).toBe(201);
    expect(paid.body.data.liability).toMatchObject({
      id: fixture.liability.id,
      balance: '2700.00',
      monthlyPayment: '1000.00',
      paidThisMonth: false,
      paidThisMonthAmount: '300.00',
      asOf: today,
    });
    expect(paid.body.data.transaction).toMatchObject({
      walletId: fixture.wallet.id,
      toWalletId: null,
      categoryId: null,
      liabilityId: fixture.liability.id,
      liability: { id: fixture.liability.id, name: fixture.liability.name },
      type: 'EXPENSE',
      amount: '300.00',
      title: `Liability payment: ${fixture.liability.name}`,
      note: 'First part-payment',
      occurredAt: today,
    });
    expect(await persistedMoney(fixture)).toEqual({ wallet: '4700.00', liability: '2700.00' });
    expect(await walletService.balanceMatchesLedger(fixture.user.id, fixture.wallet.id)).toBe(true);

    const after = await request(app)
      .get('/api/portfolio/summary')
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(after.body.data.netWorth).toBe(before.body.data.netWorth);
  });

  it('applies only the unpaid monthly remainder and then reports the target satisfied', async () => {
    const fixture = await createFixture('monthly-remainder');
    const partial = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '300.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    expect(partial.status).toBe(201);
    expect(partial.body.data.liability.paidThisMonth).toBe(false);

    const monthly = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(monthly.status).toBe(201);
    expect(monthly.body.data.transaction.amount).toBe('700.00');
    expect(monthly.body.data.liability).toMatchObject({
      balance: '2000.00',
      paidThisMonth: true,
      paidThisMonthAmount: '1000.00',
    });

    const repeated = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(repeated.status).toBe(400);
    expect(repeated.body.error.message).toContain('already satisfied');
    expect(await persistedMoney(fixture)).toEqual({ wallet: '4000.00', liability: '2000.00' });
  });

  it('records MONTHLY through the linked EMI plan with its category and schedule provenance', async () => {
    const fixture = await createFixture('monthly-plan-provenance');
    const categoryRepository = AppDataSource.getRepository(Category);
    const category = await categoryRepository.save(
      categoryRepository.create({
        userId: fixture.user.id,
        name: 'Loan instalments',
        kind: CategoryKind.EXPENSE,
      }),
    );

    // Reading the legacy liability creates its compatibility EMI plan before it is customized.
    await request(app)
      .get(`/api/portfolio/liabilities/${fixture.liability.id}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .expect(200);
    const plan = await AppDataSource.getRepository(MonthlyPlan).findOneByOrFail({
      liabilityId: fixture.liability.id,
      userId: fixture.user.id,
    });
    await request(app)
      .patch(`/api/monthly-plans/${plan.id}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ categoryId: category.id })
      .expect(200);

    const paid = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(paid.status).toBe(201);
    expect(paid.body.data).toEqual({
      liability: expect.objectContaining({
        id: fixture.liability.id,
        balance: '2000.00',
        paidThisMonth: true,
        paidThisMonthAmount: '1000.00',
      }),
      transaction: expect.objectContaining({
        amount: '1000.00',
        categoryId: category.id,
        category: expect.objectContaining({ id: category.id, kind: 'EXPENSE' }),
        liabilityId: fixture.liability.id,
        monthlyPlanId: plan.id,
        monthlyPlan: expect.objectContaining({ id: plan.id, kind: 'EMI' }),
        scheduleMonth: currentMonth,
      }),
    });
    expect(await persistedMoney(fixture)).toEqual({ wallet: '4000.00', liability: '2000.00' });

    const reversed = await request(app)
      .delete(`${paymentPath(fixture.liability.id)}/${paid.body.data.transaction.id}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(reversed.status).toBe(200);
    expect(reversed.body.data.liability).toMatchObject({
      balance: '3000.00',
      paidThisMonth: false,
      paidThisMonthAmount: '0.00',
    });
    expect(await persistedMoney(fixture)).toEqual({ wallet: '5000.00', liability: '3000.00' });
  });

  it('lists exact owner-scoped liability payments for current and historical months', async () => {
    const fixture = await createFixture('payment-history');
    const foreign = await createFixture('payment-history-foreign');
    const historical = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '100.00',
        walletId: fixture.wallet.id,
        occurredAt: previousMonthDate,
      });
    const currentCustom = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '200.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    const currentMonthly = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(historical.status).toBe(201);
    expect(currentCustom.status).toBe(201);
    expect(currentMonthly.status).toBe(201);

    await AppDataSource.getRepository(Transaction).update(
      { id: currentCustom.body.data.transaction.id },
      { createdAt: new Date('2020-01-01T00:00:00.000Z') },
    );
    const currentRecords = await listPayments(fixture, fixture.liability.id);
    expect(currentRecords.status).toBe(200);
    expect(currentRecords.body.data.map(({ id }: { id: string }) => id)).toEqual([
      currentMonthly.body.data.transaction.id,
      currentCustom.body.data.transaction.id,
    ]);
    expect(currentRecords.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: currentCustom.body.data.transaction.id,
          amount: '200.00',
          occurredAt: today,
          wallet: { id: fixture.wallet.id, name: fixture.wallet.name },
          monthlyPlanId: null,
          liabilityId: fixture.liability.id,
          scheduleMonth: null,
        }),
        expect.objectContaining({
          id: currentMonthly.body.data.transaction.id,
          amount: '800.00',
          monthlyPlanId: expect.any(String),
          liabilityId: fixture.liability.id,
          scheduleMonth: currentMonth,
        }),
      ]),
    );
    expect(currentRecords.body.data[0]).toHaveProperty('createdAt');
    expect(currentRecords.body.data[0]).not.toHaveProperty('note');

    const historicalRecords = await listPayments(fixture, fixture.liability.id, previousMonth);
    expect(historicalRecords.status).toBe(200);
    expect(historicalRecords.body.data).toEqual([
      expect.objectContaining({
        id: historical.body.data.transaction.id,
        occurredAt: previousMonthDate,
        scheduleMonth: null,
      }),
    ]);

    expect((await listPayments(foreign, fixture.liability.id)).status).toBe(404);
    expect((await listPayments(fixture, fixture.liability.id, '2026-13')).status).toBe(400);
  });

  it('honors the linked EMI plan pause and month range on the legacy MONTHLY endpoint', async () => {
    const fixture = await createFixture('monthly-plan-guards');
    await request(app)
      .get(`/api/portfolio/liabilities/${fixture.liability.id}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .expect(200);
    const plan = await AppDataSource.getRepository(MonthlyPlan).findOneByOrFail({
      liabilityId: fixture.liability.id,
      userId: fixture.user.id,
    });

    await request(app)
      .patch(`/api/monthly-plans/${plan.id}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ isActive: false })
      .expect(200);
    const paused = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(paused.status).toBe(400);
    expect(paused.body.error.message).toContain('paused');

    await request(app)
      .patch(`/api/monthly-plans/${plan.id}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ isActive: true, startMonth: nextMonth })
      .expect(200);
    const outsideRange = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(outsideRange.status).toBe(400);
    expect(outsideRange.body.error.message).toContain('does not apply');

    await request(app)
      .patch(`/api/monthly-plans/${plan.id}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ startMonth: previousMonth, endMonth: previousMonth })
      .expect(200);
    const ended = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(ended.status).toBe(400);
    expect(ended.body.error.message).toContain('does not apply');
    expect(await persistedMoney(fixture)).toEqual({ wallet: '5000.00', liability: '3000.00' });
  });

  it('derives monthly status only from linked payments in the current India month', async () => {
    const fixture = await createFixture('month-boundary');
    const historical = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '300.00',
        walletId: fixture.wallet.id,
        occurredAt: previousMonthDate,
      });
    expect(historical.status).toBe(201);
    expect(historical.body.data.liability).toMatchObject({
      paidThisMonth: false,
      paidThisMonthAmount: '0.00',
    });

    const historicalMonthly = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: previousMonthDate });
    expect(historicalMonthly.status).toBe(400);
    expect(historicalMonthly.body.error.message).toContain('current Asia/Kolkata');

    const currentMonthly = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(currentMonthly.status).toBe(201);
    expect(currentMonthly.body.data.transaction.amount).toBe('1000.00');
    expect(currentMonthly.body.data.liability).toMatchObject({
      paidThisMonth: true,
      paidThisMonthAmount: '1000.00',
    });
  });

  it('pays only the remaining balance in FULL and rejects ambiguous or settled payments', async () => {
    const fixture = await createFixture('full', {
      walletBalance: '1000.00',
      liabilityBalance: '500.00',
    });
    const ambiguous = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'FULL',
        amount: '1.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    expect(ambiguous.status).toBe(400);

    const paid = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'FULL', walletId: fixture.wallet.id, occurredAt: today });
    expect(paid.status).toBe(201);
    expect(paid.body.data.transaction.amount).toBe('500.00');
    expect(paid.body.data.liability).toMatchObject({
      balance: '0.00',
      paidThisMonth: true,
      paidThisMonthAmount: '500.00',
    });

    const settled = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ mode: 'FULL', walletId: fixture.wallet.id, occurredAt: today });
    expect(settled.status).toBe(400);
    expect(await persistedMoney(fixture)).toEqual({ wallet: '500.00', liability: '0.00' });
  });

  it('rejects invalid mode amounts, missing schedules, and future dates without writes', async () => {
    const fixture = await createFixture('validation', { monthlyPayment: null });
    const tomorrow = new Date(`${today}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const cases = [
      { mode: 'CUSTOM', walletId: fixture.wallet.id, occurredAt: today },
      { mode: 'CUSTOM', amount: '0', walletId: fixture.wallet.id, occurredAt: today },
      { mode: 'CUSTOM', amount: '-1', walletId: fixture.wallet.id, occurredAt: today },
      { mode: 'CUSTOM', amount: '1.001', walletId: fixture.wallet.id, occurredAt: today },
      { mode: 'CUSTOM', amount: '3000.01', walletId: fixture.wallet.id, occurredAt: today },
      { mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today },
      { mode: 'OTHER', walletId: fixture.wallet.id, occurredAt: today },
      {
        mode: 'FULL',
        walletId: fixture.wallet.id,
        occurredAt: tomorrow.toISOString().slice(0, 10),
      },
    ];

    for (const body of cases) {
      const response = await request(app)
        .post(paymentPath(fixture.liability.id))
        .set('Authorization', `Bearer ${fixture.token}`)
        .send(body);
      expect(response.status).toBe(400);
    }
    expect(await persistedMoney(fixture)).toEqual({ wallet: '5000.00', liability: '3000.00' });
    expect(
      await AppDataSource.getRepository(Transaction).count({
        where: { liabilityId: fixture.liability.id },
      }),
    ).toBe(0);
  });

  it('enforces authentication, ownership, and base-currency wallet matching', async () => {
    const owner = await createFixture('scope-owner');
    const foreign = await createFixture('scope-foreign', { role: UserRole.ADVISOR });
    const usdWalletRepository = AppDataSource.getRepository(Wallet);
    const usdWallet = await usdWalletRepository.save(
      usdWalletRepository.create({
        userId: owner.user.id,
        name: 'USD account',
        type: WalletType.BANK,
        currency: 'USD',
        balance: '100.00',
      }),
    );

    const body = { mode: 'CUSTOM', amount: '10.00', occurredAt: today };
    expect(
      (
        await request(app)
          .post(paymentPath(owner.liability.id))
          .send({ ...body, walletId: owner.wallet.id })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post(paymentPath(owner.liability.id))
          .set('Authorization', `Bearer ${foreign.token}`)
          .send({ ...body, walletId: foreign.wallet.id })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(paymentPath(owner.liability.id))
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ ...body, walletId: foreign.wallet.id })
      ).status,
    ).toBe(404);

    const wrongCurrency = await request(app)
      .post(paymentPath(owner.liability.id))
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ ...body, walletId: usdWallet.id });
    expect(wrongCurrency.status).toBe(400);
    expect(wrongCurrency.body.error.message).toContain('(INR)');
    expect(await persistedMoney(owner)).toEqual({ wallet: '5000.00', liability: '3000.00' });
  });

  it('strips forged links from normal creates and protects linked rows from generic mutation', async () => {
    const fixture = await createFixture('protected');
    const forged = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        type: 'EXPENSE',
        amount: '10.00',
        title: 'Ordinary expense',
        walletId: fixture.wallet.id,
        liabilityId: fixture.liability.id,
        occurredAt: ledgerSafeDate,
      });
    expect(forged.status).toBe(201);
    expect(forged.body.data.liabilityId).toBeNull();
    expect(forged.body.data.liability).toBeNull();

    const paid = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '500.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    const transactionId = paid.body.data.transaction.id as string;

    const edited = await request(app)
      .patch(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({ amount: '1.00' });
    expect(edited.status).toBe(409);
    expect(edited.body.error.message).toContain('Reverse the payment');

    const removed = await request(app)
      .delete(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(removed.status).toBe(409);
    expect(removed.body.error.message).toContain('Reverse the payment');
    expect(await persistedMoney(fixture)).toEqual({ wallet: '4490.00', liability: '2500.00' });
  });

  it('reverses through the dedicated endpoint and restores both maintained balances', async () => {
    const fixture = await createFixture('reverse');
    const foreign = await createFixture('reverse-foreign');
    const paid = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '400.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    const transactionId = paid.body.data.transaction.id as string;
    const receiptUrl = `/uploads/receipts/liability-reversal-${marker}.webp`;
    await AppDataSource.getRepository(Transaction).update({ id: transactionId }, { receiptUrl });
    const receiptCleanup = jest
      .spyOn(localStorageService, 'removePublicUrl')
      .mockResolvedValue(undefined);

    const foreignAttempt = await request(app)
      .delete(`${paymentPath(fixture.liability.id)}/${transactionId}`)
      .set('Authorization', `Bearer ${foreign.token}`);
    expect(foreignAttempt.status).toBe(404);
    expect(await persistedMoney(fixture)).toEqual({ wallet: '4600.00', liability: '2600.00' });

    const reversed = await request(app)
      .delete(`${paymentPath(fixture.liability.id)}/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(reversed.status).toBe(200);
    expect(receiptCleanup).toHaveBeenCalledTimes(1);
    expect(receiptCleanup).toHaveBeenCalledWith(receiptUrl);
    expect(reversed.body.data).toMatchObject({
      transactionId,
      deleted: true,
      liability: {
        id: fixture.liability.id,
        balance: '3000.00',
        paidThisMonth: false,
        paidThisMonthAmount: '0.00',
        asOf: today,
      },
    });
    expect(await persistedMoney(fixture)).toEqual({ wallet: '5000.00', liability: '3000.00' });
    expect(
      (
        await request(app)
          .get(`/api/transactions/${transactionId}`)
          .set('Authorization', `Bearer ${fixture.token}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`${paymentPath(fixture.liability.id)}/${transactionId}`)
          .set('Authorization', `Bearer ${fixture.token}`)
      ).status,
    ).toBe(404);
  });

  it('retains and detaches ledger history when its liability is deleted', async () => {
    const fixture = await createFixture('detach');
    const paid = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '250.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    const transactionId = paid.body.data.transaction.id as string;

    const deletedLiability = await request(app)
      .delete(`/api/portfolio/liabilities/${fixture.liability.id}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(deletedLiability.status).toBe(200);
    const retained = await request(app)
      .get(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(retained.status).toBe(200);
    expect(retained.body.data).toMatchObject({
      liabilityId: null,
      liability: null,
      amount: '250.00',
    });

    const ordinaryDelete = await request(app)
      .delete(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${fixture.token}`);
    expect(ordinaryDelete.status).toBe(200);
    const wallet = await AppDataSource.getRepository(Wallet).findOneByOrFail({
      id: fixture.wallet.id,
    });
    expect(wallet.balance).toBe('5000.00');
  });

  it('rolls back a saved liability change when the wallet debit overflows', async () => {
    const fixture = await createFixture('rollback', {
      walletBalance: '-999999999999.99',
      liabilityBalance: '10.00',
    });
    const failed = await request(app)
      .post(paymentPath(fixture.liability.id))
      .set('Authorization', `Bearer ${fixture.token}`)
      .send({
        mode: 'CUSTOM',
        amount: '1.00',
        walletId: fixture.wallet.id,
        occurredAt: today,
      });
    expect(failed.status).toBe(400);
    expect(await persistedMoney(fixture)).toEqual({
      wallet: '-999999999999.99',
      liability: '10.00',
    });
    expect(
      await AppDataSource.getRepository(Transaction).count({
        where: { liabilityId: fixture.liability.id },
      }),
    ).toBe(0);
  });

  it('serializes concurrent FULL payments so the balance is never paid twice', async () => {
    const fixture = await createFixture('concurrent-full', {
      walletBalance: '500.00',
      liabilityBalance: '100.00',
    });
    const makeRequest = () =>
      request(app)
        .post(paymentPath(fixture.liability.id))
        .set('Authorization', `Bearer ${fixture.token}`)
        .send({ mode: 'FULL', walletId: fixture.wallet.id, occurredAt: today });
    const results = await Promise.all([makeRequest(), makeRequest()]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 400]);
    expect(await persistedMoney(fixture)).toEqual({ wallet: '400.00', liability: '0.00' });
    expect(
      await AppDataSource.getRepository(Transaction).count({
        where: { liabilityId: fixture.liability.id },
      }),
    ).toBe(1);
  });
});

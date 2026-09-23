import 'reflect-metadata';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { portfolioToday } from '../src/dto/portfolio.dto';
import { Liability } from '../src/entities/Liability';
import { MonthlyPlan } from '../src/entities/MonthlyPlan';
import { Transaction, TransactionType } from '../src/entities/Transaction';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';
import * as walletService from '../src/services/wallet.service';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const today = portfolioToday();
const month = today.slice(0, 7);
// The ordinary ledger validates dates in UTC, while plans use Asia/Kolkata calendar months.
const ledgerDate = new Date().toISOString().slice(0, 10);
const createdUserIds: string[] = [];
let passwordHash = '';

interface Fixture {
  user: User;
  token: string;
  wallet: Wallet;
}

interface FacilityView {
  id: string;
  usedCredit: string;
  availableCredit: string;
  overLimit: string;
  liabilities: Array<{ id: string; name: string; balance: string }>;
}

async function createFixture(label: string): Promise<Fixture> {
  const userRepository = AppDataSource.getRepository(User);
  const user = await userRepository.save(
    userRepository.create({
      email: `credit-integration-${label}-${marker}@test.local`,
      passwordHash,
      fullName: `Credit integration ${label}`,
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      baseCurrency: 'INR',
    }),
  );
  createdUserIds.push(user.id);
  const walletRepository = AppDataSource.getRepository(Wallet);
  const wallet = await walletRepository.save(
    walletRepository.create({
      userId: user.id,
      name: `${label} bank`,
      type: WalletType.BANK,
      currency: 'INR',
      balance: '10000.00',
    }),
  );
  const transactionRepository = AppDataSource.getRepository(Transaction);
  await transactionRepository.save(
    transactionRepository.create({
      userId: user.id,
      walletId: wallet.id,
      type: TransactionType.ADJUSTMENT,
      amount: '10000.00',
      title: 'Fixture opening balance',
      occurredAt: ledgerDate,
    }),
  );
  return {
    user,
    wallet,
    token: jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' }),
  };
}

const creditPath = (id = '') => `/api/credit-facilities${id ? `/${id}` : ''}`;
const liabilityPath = (id: string) => `/api/portfolio/liabilities/${id}`;
const planPath = (id: string) => `/api/monthly-plans/${id}`;
const authorization = (fixture: Fixture) => `Bearer ${fixture.token}`;

async function createFacility(
  fixture: Fixture,
  overrides: Record<string, unknown> = {},
): Promise<FacilityView> {
  const response = await request(app)
    .post(creditPath())
    .set('Authorization', authorization(fixture))
    .send({ name: 'Tracked credit', kind: 'CREDIT_CARD', creditLimit: '5000.00', ...overrides });
  expect(response.status).toBe(201);
  return response.body.data as FacilityView;
}

async function getFacility(fixture: Fixture, id: string): Promise<FacilityView> {
  const response = await request(app)
    .get(creditPath(id))
    .set('Authorization', authorization(fixture));
  expect(response.status).toBe(200);
  return response.body.data as FacilityView;
}

function openingUsage(fixture: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    name: 'Financed laptop',
    amount: '3000.00',
    asOf: today,
    monthlyPayment: '1000.00',
    monthlyPaymentDueDay: 1,
    startMonth: month,
    defaultWalletId: fixture.wallet.id,
    ...overrides,
  };
}

async function planFor(fixture: Fixture, liabilityId: string): Promise<MonthlyPlan> {
  return AppDataSource.getRepository(MonthlyPlan).findOneByOrFail({
    userId: fixture.user.id,
    liabilityId,
  });
}

async function expectBalances(
  fixture: Fixture,
  facilityId: string,
  expected: { usedCredit: string; availableCredit: string; overLimit?: string; wallet: string },
) {
  const facility = await getFacility(fixture, facilityId);
  expect(facility).toMatchObject({
    usedCredit: expected.usedCredit,
    availableCredit: expected.availableCredit,
    overLimit: expected.overLimit ?? '0.00',
  });
  const wallet = await AppDataSource.getRepository(Wallet).findOneByOrFail({
    id: fixture.wallet.id,
  });
  expect(wallet.balance).toBe(expected.wallet);
  expect(await walletService.balanceMatchesLedger(fixture.user.id, wallet.id)).toBe(true);
}

beforeAll(async () => {
  await AppDataSource.initialize();
  passwordHash = await bcrypt.hash('Test1234', env.bcryptRounds);
});

afterAll(async () => {
  if (!AppDataSource.isInitialized) return;
  for (const id of createdUserIds) await AppDataSource.getRepository(User).delete({ id });
  await AppDataSource.destroy();
});

describe('credit facilities across portfolio, monthly plans, and the ledger', () => {
  it('creates one real liability and optional EMI without treating the limit as money or duplicating debt', async () => {
    const fixture = await createFixture('opening');
    const facility = await createFacility(fixture, { openingUsage: openingUsage(fixture) });
    expect(facility.liabilities).toHaveLength(1);
    const liabilityId = facility.liabilities[0].id;
    const liability = await AppDataSource.getRepository(Liability).findOneByOrFail({
      id: liabilityId,
    });
    expect(liability.balance).toBe('3000.00');
    expect(await AppDataSource.getRepository(Liability).countBy({ userId: fixture.user.id })).toBe(
      1,
    );
    const plan = await planFor(fixture, liabilityId);
    expect(plan).toMatchObject({ type: 'EXPENSE', kind: 'EMI', amount: '1000.00', liabilityId });
    const plans = await request(app)
      .get('/api/monthly-plans')
      .query({ month })
      .set('Authorization', authorization(fixture));
    expect(plans.status).toBe(200);
    expect(plans.body.data.plans).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: plan.id, liabilityId })]),
    );
    expect(plans.body.data.summary.expectedExpense).toBe('1000.00');

    const portfolio = await request(app)
      .get('/api/portfolio/summary')
      .set('Authorization', authorization(fixture));
    expect(portfolio.status).toBe(200);
    expect(portfolio.body.data).toMatchObject({
      walletBalance: '10000.00',
      liabilityBalance: '3000.00',
      netWorth: '7000.00',
      liabilityCount: 1,
    });
    expect(
      await AppDataSource.getRepository(Transaction).countBy({ userId: fixture.user.id }),
    ).toBe(1);
    await expectBalances(fixture, facility.id, {
      usedCredit: '3000.00',
      availableCredit: '2000.00',
      wallet: '10000.00',
    });
  });

  it('keeps exact custom/full repayments and reversals consistent without an EMI', async () => {
    const fixture = await createFixture('manual');
    const facility = await createFacility(fixture, {
      openingUsage: { name: 'Pay later purchase', amount: '3000.75', asOf: today },
    });
    const liabilityId = facility.liabilities[0].id;
    const pay = (body: Record<string, unknown>) =>
      request(app)
        .post(`${liabilityPath(liabilityId)}/payments`)
        .set('Authorization', authorization(fixture))
        .send({ walletId: fixture.wallet.id, occurredAt: ledgerDate, ...body });
    const custom = await pay({ mode: 'CUSTOM', amount: '100.25' });
    expect(custom.status).toBe(201);
    expect(custom.body.data.transaction).toMatchObject({
      type: 'EXPENSE',
      amount: '100.25',
      liabilityId,
    });
    await expectBalances(fixture, facility.id, {
      usedCredit: '2900.50',
      availableCredit: '2099.50',
      wallet: '9899.75',
    });
    const full = await pay({ mode: 'FULL' });
    expect(full.status).toBe(201);
    expect(full.body.data.transaction.amount).toBe('2900.50');
    await expectBalances(fixture, facility.id, {
      usedCredit: '0.00',
      availableCredit: '5000.00',
      wallet: '6999.25',
    });
    for (const result of [full, custom]) {
      const undone = await request(app)
        .delete(`${liabilityPath(liabilityId)}/payments/${result.body.data.transaction.id}`)
        .set('Authorization', authorization(fixture));
      expect(undone.status).toBe(200);
    }
    await expectBalances(fixture, facility.id, {
      usedCredit: '3000.75',
      availableCredit: '1999.25',
      wallet: '10000.00',
    });
  });

  it('shares one EMI target between monthly plans and Portfolio and restores it on undo', async () => {
    const fixture = await createFixture('emi');
    const facility = await createFacility(fixture, { openingUsage: openingUsage(fixture) });
    const liabilityId = facility.liabilities[0].id;
    const plan = await planFor(fixture, liabilityId);
    const custom = await request(app)
      .post(`${planPath(plan.id)}/records`)
      .set('Authorization', authorization(fixture))
      .send({ mode: 'CUSTOM', amount: '250.00', scheduleMonth: month, occurredAt: ledgerDate });
    expect(custom.status).toBe(201);
    await expectBalances(fixture, facility.id, {
      usedCredit: '2750.00',
      availableCredit: '2250.00',
      wallet: '9750.00',
    });
    const scheduled = await request(app)
      .post(`${liabilityPath(liabilityId)}/payments`)
      .set('Authorization', authorization(fixture))
      .send({ mode: 'MONTHLY', walletId: fixture.wallet.id, occurredAt: today });
    expect(scheduled.status).toBe(201);
    expect(scheduled.body.data.transaction).toMatchObject({
      amount: '750.00',
      monthlyPlanId: plan.id,
      liabilityId,
    });
    await expectBalances(fixture, facility.id, {
      usedCredit: '2000.00',
      availableCredit: '3000.00',
      wallet: '9000.00',
    });
    const duplicate = await request(app)
      .post(`${planPath(plan.id)}/records`)
      .set('Authorization', authorization(fixture))
      .send({ mode: 'SCHEDULED', scheduleMonth: month, occurredAt: ledgerDate });
    expect(duplicate.status).toBe(400);
    for (const result of [scheduled, custom]) {
      const undone = await request(app)
        .delete(`${planPath(plan.id)}/records/${result.body.data.transaction.id}`)
        .set('Authorization', authorization(fixture));
      expect(undone.status).toBe(200);
    }
    const restored = await request(app)
      .get(planPath(plan.id))
      .query({ month })
      .set('Authorization', authorization(fixture));
    expect(restored.status).toBe(200);
    expect(restored.body.data.monthState.remainingAmount).toBe('1000.00');
    await expectBalances(fixture, facility.id, {
      usedCredit: '3000.00',
      availableCredit: '2000.00',
      wallet: '10000.00',
    });
  });

  it('allows an exact reversal to reveal over-limit debt after released credit was reused', async () => {
    const fixture = await createFixture('over-limit-undo');
    const facility = await createFacility(fixture, {
      creditLimit: '500.00',
      openingUsage: { name: 'First purchase', amount: '500.00', asOf: today },
    });
    const liabilityId = facility.liabilities[0].id;
    const paid = await request(app)
      .post(`${liabilityPath(liabilityId)}/payments`)
      .set('Authorization', authorization(fixture))
      .send({
        mode: 'CUSTOM',
        amount: '200.00',
        walletId: fixture.wallet.id,
        occurredAt: ledgerDate,
      });
    expect(paid.status).toBe(201);
    const reused = await request(app)
      .post(`${creditPath(facility.id)}/usages`)
      .set('Authorization', authorization(fixture))
      .send({ name: 'Second purchase', amount: '200.00', asOf: today });
    expect(reused.status).toBe(201);
    const undone = await request(app)
      .delete(`${liabilityPath(liabilityId)}/payments/${paid.body.data.transaction.id}`)
      .set('Authorization', authorization(fixture));
    expect(undone.status).toBe(200);
    await expectBalances(fixture, facility.id, {
      usedCredit: '700.00',
      availableCredit: '0.00',
      overLimit: '200.00',
      wallet: '10000.00',
    });
    const repeated = await request(app)
      .delete(`${liabilityPath(liabilityId)}/payments/${paid.body.data.transaction.id}`)
      .set('Authorization', authorization(fixture));
    expect(repeated.status).toBe(404);
    expect((await getFacility(fixture, facility.id)).usedCredit).toBe('700.00');
  });

  it('records multiple financed purchases in a reviewed monthly batch and restores each debt independently', async () => {
    const fixture = await createFixture('batch');
    const facility = await createFacility(fixture, { openingUsage: openingUsage(fixture) });
    const added = await request(app)
      .post(`${creditPath(facility.id)}/usages`)
      .set('Authorization', authorization(fixture))
      .send(
        openingUsage(fixture, { name: 'Second EMI', amount: '1200.00', monthlyPayment: '400.00' }),
      );
    expect(added.status).toBe(201);
    const liabilities = (added.body.data as FacilityView).liabilities;
    expect(liabilities).toHaveLength(2);
    const plans = await Promise.all(liabilities.map((liability) => planFor(fixture, liability.id)));
    const recorded = await request(app)
      .post('/api/monthly-plans/records/batch')
      .set('Authorization', authorization(fixture))
      .send({
        scheduleMonth: month,
        occurredAt: ledgerDate,
        items: plans.map((plan) => ({
          planId: plan.id,
          walletId: fixture.wallet.id,
          expectedRemainingAmount: plan.amount,
        })),
      });
    expect(recorded.status).toBe(201);
    expect(recorded.body.data.transactions).toHaveLength(2);
    await expectBalances(fixture, facility.id, {
      usedCredit: '2800.00',
      availableCredit: '2200.00',
      wallet: '8600.00',
    });
    const transactions = recorded.body.data.transactions as Array<{
      id: string;
      monthlyPlanId: string;
    }>;
    for (const transaction of transactions) {
      const undone = await request(app)
        .delete(`${planPath(transaction.monthlyPlanId)}/records/${transaction.id}`)
        .set('Authorization', authorization(fixture));
      expect(undone.status).toBe(200);
    }
    await expectBalances(fixture, facility.id, {
      usedCredit: '4200.00',
      availableCredit: '800.00',
      wallet: '10000.00',
    });
  });

  it.each(['FROZEN', 'CLOSED'])(
    'allows existing EMI repayment and undo for a %s facility',
    async (status) => {
      const fixture = await createFixture(status.toLowerCase());
      const facility = await createFacility(fixture, { openingUsage: openingUsage(fixture) });
      const plan = await planFor(fixture, facility.liabilities[0].id);
      const changed = await request(app)
        .patch(creditPath(facility.id))
        .set('Authorization', authorization(fixture))
        .send({ status });
      expect(changed.status).toBe(200);
      const recorded = await request(app)
        .post(`${planPath(plan.id)}/records`)
        .set('Authorization', authorization(fixture))
        .send({ mode: 'SCHEDULED', scheduleMonth: month, occurredAt: ledgerDate });
      expect(recorded.status).toBe(201);
      expect((await getFacility(fixture, facility.id)).usedCredit).toBe('2000.00');
      const undone = await request(app)
        .delete(`${planPath(plan.id)}/records/${recorded.body.data.transaction.id}`)
        .set('Authorization', authorization(fixture));
      expect(undone.status).toBe(200);
      expect((await getFacility(fixture, facility.id)).usedCredit).toBe('3000.00');
      expect(await walletService.balanceMatchesLedger(fixture.user.id, fixture.wallet.id)).toBe(
        true,
      );
    },
  );

  it('blocks currency changes even for unused facilities until the facility is removed', async () => {
    const fixture = await createFixture('currency');
    const facility = await createFacility(fixture);
    const blocked = await request(app)
      .patch('/api/users/me')
      .set('Authorization', authorization(fixture))
      .send({ baseCurrency: 'USD' });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error.code).toBe('VALIDATION_ERROR');
    expect(blocked.body.error.message).toMatch(/credit/i);
    const removed = await request(app)
      .delete(creditPath(facility.id))
      .set('Authorization', authorization(fixture));
    expect(removed.status).toBe(200);
    const changed = await request(app)
      .patch('/api/users/me')
      .set('Authorization', authorization(fixture))
      .send({ baseCurrency: 'USD' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.baseCurrency).toBe('USD');
  });

  it('protects linked balances but allows metadata edits and unlinking without destroying debt, EMI, or history', async () => {
    const fixture = await createFixture('unlink');
    const facility = await createFacility(fixture, { openingUsage: openingUsage(fixture) });
    const liabilityId = facility.liabilities[0].id;
    const plan = await planFor(fixture, liabilityId);
    const paid = await request(app)
      .post(`${planPath(plan.id)}/records`)
      .set('Authorization', authorization(fixture))
      .send({ mode: 'SCHEDULED', scheduleMonth: month, occurredAt: ledgerDate });
    expect(paid.status).toBe(201);
    const changedBalance = await request(app)
      .patch(liabilityPath(liabilityId))
      .set('Authorization', authorization(fixture))
      .send({ balance: '9000.00' });
    expect(changedBalance.status).toBe(409);
    const deleted = await request(app)
      .delete(liabilityPath(liabilityId))
      .set('Authorization', authorization(fixture));
    expect(deleted.status).toBe(409);
    const renamed = await request(app)
      .patch(liabilityPath(liabilityId))
      .set('Authorization', authorization(fixture))
      .send({ name: 'Renamed financed purchase', balance: '2000.00' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.balance).toBe('2000.00');
    const unlinked = await request(app)
      .delete(`${creditPath(facility.id)}/liabilities/${liabilityId}`)
      .set('Authorization', authorization(fixture));
    expect(unlinked.status).toBe(200);
    expect(unlinked.body.data).toMatchObject({ usedCredit: '0.00', availableCredit: '5000.00' });
    expect((await planFor(fixture, liabilityId)).id).toBe(plan.id);
    const transaction = await AppDataSource.getRepository(Transaction).findOneByOrFail({
      id: paid.body.data.transaction.id,
    });
    expect(transaction).toMatchObject({ liabilityId, monthlyPlanId: plan.id, amount: '1000.00' });
    const liability = await AppDataSource.getRepository(Liability).findOneByOrFail({
      id: liabilityId,
    });
    expect(liability.balance).toBe('2000.00');
    const undone = await request(app)
      .delete(`${planPath(plan.id)}/records/${transaction.id}`)
      .set('Authorization', authorization(fixture));
    expect(undone.status).toBe(200);
    expect((await getFacility(fixture, facility.id)).usedCredit).toBe('0.00');
    expect((await planFor(fixture, liabilityId)).id).toBe(plan.id);
    expect(await walletService.balanceMatchesLedger(fixture.user.id, fixture.wallet.id)).toBe(true);
  });
});

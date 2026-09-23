import 'reflect-metadata';
import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { Budget } from '../src/entities/Budget';
import { Category, CategoryKind } from '../src/entities/Category';
import { Liability, LiabilityKind } from '../src/entities/Liability';
import { MonthlyPlan, MonthlyPlanKind, MonthlyPlanType } from '../src/entities/MonthlyPlan';
import { Notification, NotificationKind } from '../src/entities/Notification';
import { Transaction, TransactionType } from '../src/entities/Transaction';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';
import * as notificationService from '../src/services/notification.service';

const createdUserIds: string[] = [];
// A complete past month avoids UTC/local-midnight and future-date validation boundaries.
const now = new Date();
const occurredAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15))
  .toISOString()
  .slice(0, 10);
const month = occurredAt.slice(0, 7);

async function fixture() {
  const user = await AppDataSource.getRepository(User).save({
    email: `budget-alert-${randomUUID()}@test.local`,
    passwordHash: 'not-used-for-login',
    fullName: 'Budget notification fixture',
    role: UserRole.MEMBER,
    status: UserStatus.ACTIVE,
    baseCurrency: 'INR',
  });
  createdUserIds.push(user.id);
  const token = jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' });
  const wallets = await AppDataSource.getRepository(Wallet).save(
    ['Bank', 'Cash'].map((name) => ({
      userId: user.id,
      name,
      type: WalletType.BANK,
      currency: 'INR',
      balance: '1000.00',
    })),
  );
  const category = await AppDataSource.getRepository(Category).save({
    userId: user.id,
    name: 'Food',
    kind: CategoryKind.EXPENSE,
  });
  return { user, token, wallets, category };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

async function budget(f: Fixture, amountLimit = '100.00', categoryId: string | null = null) {
  const result = await request(app)
    .post('/api/budgets')
    .auth(f.token, { type: 'bearer' })
    .send({ month: `${month}-01`, amountLimit, categoryId });
  expect(result.status).toBe(201);
  return result.body.data as { id: string };
}

function expense(f: Fixture, amount: string, overrides: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/transactions')
    .auth(f.token, { type: 'bearer' })
    .send({
      type: 'EXPENSE',
      amount,
      title: 'Fixture spending',
      walletId: f.wallets[0].id,
      categoryId: f.category.id,
      occurredAt,
      ...overrides,
    });
}

function alerts(f: Fixture) {
  return AppDataSource.getRepository(Notification).findBy({
    userId: f.user.id,
    kind: NotificationKind.BUDGET,
  });
}

async function plan(f: Fixture, liabilityId: string | null = null) {
  return AppDataSource.getRepository(MonthlyPlan).save({
    userId: f.user.id,
    type: MonthlyPlanType.EXPENSE,
    kind: liabilityId ? MonthlyPlanKind.EMI : MonthlyPlanKind.SUBSCRIPTION,
    title: liabilityId ? 'Loan EMI' : 'Subscription',
    amount: '60.00',
    dueDay: 1,
    startMonth: `${month}-01`,
    endMonth: null,
    isActive: true,
    categoryId: f.category.id,
    defaultWalletId: f.wallets[0].id,
    liabilityId,
    note: null,
  });
}

async function loan(f: Fixture) {
  return AppDataSource.getRepository(Liability).save({
    userId: f.user.id,
    name: 'Test loan',
    kind: LiabilityKind.LOAN,
    balance: '200.00',
    monthlyPayment: null,
    asOf: occurredAt,
    note: null,
  });
}

beforeAll(async () => {
  await AppDataSource.initialize();
});

afterEach(() => jest.restoreAllMocks());

afterAll(async () => {
  for (const id of createdUserIds) await AppDataSource.getRepository(User).delete({ id });
  await AppDataSource.destroy();
});

describe('budget notifications follow committed ledger changes', () => {
  it('warns strictly above a limit, scopes owner/category/month, and never repeats after reading', async () => {
    const f = await fixture();
    const other = await fixture();
    await budget(f);
    await budget(f, '100.00', f.category.id);
    await budget(other);
    const unmatchedCategory = await AppDataSource.getRepository(Category).save({
      userId: f.user.id,
      name: 'Travel',
      kind: CategoryKind.EXPENSE,
    });
    await budget(f, '1.00', unmatchedCategory.id);

    expect((await expense(f, '100.00')).status).toBe(201);
    expect(await alerts(f)).toHaveLength(0);
    expect((await expense(f, '0.01')).status).toBe(201);
    const first = await alerts(f);
    expect(first).toHaveLength(2);
    expect(first.every((item) => item.link === '/budgets' && !item.isRead)).toBe(true);
    expect(first.map((item) => item.body).join(' ')).toContain('Food');
    expect(await alerts(other)).toHaveLength(0);

    await request(app).patch('/api/notifications/read-all').auth(f.token, { type: 'bearer' });
    expect((await expense(f, '10')).status).toBe(201);
    await request(app).get('/api/budgets').auth(f.token, { type: 'bearer' });
    await request(app).get('/api/budgets').auth(f.token, { type: 'bearer' });
    expect(await alerts(f)).toHaveLength(2);
    expect((await alerts(f)).every((item) => item.isRead)).toBe(true);
  });

  it('does not count income, transfers, adjustments, or another month as budget spending', async () => {
    const f = await fixture();
    await budget(f, '1.00');
    for (const type of ['INCOME', 'ADJUSTMENT', 'TRANSFER']) {
      const result = await expense(f, '100', {
        type,
        categoryId: null,
        ...(type === 'TRANSFER' ? { toWalletId: f.wallets[1].id } : {}),
      });
      expect(result.status).toBe(201);
    }
    const earlier = new Date(`${occurredAt}T00:00:00Z`);
    earlier.setUTCMonth(earlier.getUTCMonth() - 1);
    expect(
      (await expense(f, '100', { occurredAt: earlier.toISOString().slice(0, 10) })).status,
    ).toBe(201);
    expect(await alerts(f)).toHaveLength(0);
  });

  it('detects a crossing caused by editing an expense or creating/lowering a budget', async () => {
    const edit = await fixture();
    await budget(edit);
    const original = await expense(edit, '40');
    const updated = await request(app)
      .patch(`/api/transactions/${original.body.data.id}`)
      .auth(edit.token, { type: 'bearer' })
      .send({ amount: '101' });
    expect(updated.status).toBe(200);
    expect(await alerts(edit)).toHaveLength(1);

    const existingSpend = await fixture();
    expect((await expense(existingSpend, '120')).status).toBe(201);
    await budget(existingSpend);
    expect(await alerts(existingSpend)).toHaveLength(1);

    const lower = await fixture();
    const b = await budget(lower);
    expect((await expense(lower, '80')).status).toBe(201);
    expect(await alerts(lower)).toHaveLength(0);
    const result = await request(app)
      .patch(`/api/budgets/${b.id}`)
      .auth(lower.token, { type: 'bearer' })
      .send({ amountLimit: '70' });
    expect(result.status).toBe(200);
    expect(await alerts(lower)).toHaveLength(1);
  });

  it('detects concurrent expenses from different accounts without missing or duplicating a warning', async () => {
    const f = await fixture();
    await budget(f);
    const results = await Promise.all([
      expense(f, '60'),
      expense(f, '60', { walletId: f.wallets[1].id }),
    ]);
    expect(results.map((result) => result.status)).toEqual([201, 201]);
    expect(await alerts(f)).toHaveLength(1);
  });

  it('includes EMI recording and preserves the historical warning when that record is reversed', async () => {
    const f = await fixture();
    const liability = await loan(f);
    const monthlyPlan = await plan(f, liability.id);
    await budget(f, '50');
    const result = await request(app)
      .post(`/api/monthly-plans/${monthlyPlan.id}/records`)
      .auth(f.token, { type: 'bearer' })
      .send({ mode: 'SCHEDULED', scheduleMonth: month, occurredAt });
    expect(result.status).toBe(201);
    expect(await alerts(f)).toHaveLength(1);
    const reversed = await request(app)
      .delete(`/api/monthly-plans/${monthlyPlan.id}/records/${result.body.data.transaction.id}`)
      .auth(f.token, { type: 'bearer' });
    expect(reversed.status).toBe(200);
    expect(await alerts(f)).toHaveLength(1);
    const budgetResult = await request(app).get('/api/budgets').auth(f.token, { type: 'bearer' });
    expect(budgetResult.body.data[0].spent).toBe('0.00');
  });

  it('does not lose an alert when a new budget and its first over-limit expense arrive together', async () => {
    const f = await fixture();
    const [, spending] = await Promise.all([budget(f), expense(f, '101')]);
    expect(spending.status).toBe(201);
    expect(await alerts(f)).toHaveLength(1);
  });

  it('checks the final combined spending of a reviewed batch', async () => {
    const f = await fixture();
    const plans = [await plan(f), await plan(f)];
    await budget(f);
    const result = await request(app)
      .post('/api/monthly-plans/records/batch')
      .auth(f.token, { type: 'bearer' })
      .send({
        scheduleMonth: month,
        occurredAt,
        items: plans.map((item) => ({
          planId: item.id,
          walletId: f.wallets[0].id,
          expectedRemainingAmount: '60.00',
        })),
      });
    expect(result.status).toBe(201);
    expect(await alerts(f)).toHaveLength(1);
  });

  it('includes a direct portfolio loan payment', async () => {
    const f = await fixture();
    const liability = await loan(f);
    await budget(f);
    const result = await request(app)
      .post(`/api/portfolio/liabilities/${liability.id}/payments`)
      .auth(f.token, { type: 'bearer' })
      .send({ mode: 'FULL', walletId: f.wallets[0].id, occurredAt });
    expect(result.status).toBe(201);
    expect(await alerts(f)).toHaveLength(1);
    expect(result.body.data.liability.balance).toBe('0.00');
  });

  it('rolls back a newly inserted alert together with its expense if the operation fails', async () => {
    const f = await fixture();
    await budget(f);
    const original = notificationService.notify;
    jest.spyOn(notificationService, 'notify').mockImplementation(async (...args) => {
      await original(...args);
      throw new Error('Simulated failure after notification insertion');
    });
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await expense(f, '101');
    expect(result.status).toBe(500);
    expect(await alerts(f)).toHaveLength(0);
    expect(await AppDataSource.getRepository(Transaction).countBy({ userId: f.user.id })).toBe(0);
    const wallet = await AppDataSource.getRepository(Wallet).findOneByOrFail({
      id: f.wallets[0].id,
    });
    expect(wallet.balance).toBe('1000.00');
  });

  it('keeps budget GETs read-only for pre-existing spending that predates alerts', async () => {
    const f = await fixture();
    await AppDataSource.getRepository(Budget).save({
      userId: f.user.id,
      categoryId: null,
      month: `${month}-01`,
      amountLimit: '1.00',
    });
    await AppDataSource.getRepository(Transaction).save({
      userId: f.user.id,
      walletId: f.wallets[0].id,
      categoryId: f.category.id,
      type: TransactionType.EXPENSE,
      amount: '2.00',
      title: 'Pre-existing ledger row',
      occurredAt,
    });
    const result = await request(app).get('/api/budgets').auth(f.token, { type: 'bearer' });
    expect(result.status).toBe(200);
    expect(result.body.data[0].status).toBe('OVER');
    expect(await alerts(f)).toHaveLength(0);
  });
});

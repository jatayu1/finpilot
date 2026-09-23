import 'reflect-metadata';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { portfolioToday } from '../src/dto/portfolio.dto';
import { Category, CategoryKind } from '../src/entities/Category';
import { CreditFacility } from '../src/entities/CreditFacility';
import { Liability, LiabilityKind } from '../src/entities/Liability';
import { MonthlyPlan } from '../src/entities/MonthlyPlan';
import { Transaction } from '../src/entities/Transaction';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';
import { PublicCreditFacility } from '../src/services/creditFacility.service';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const today = portfolioToday();
const base = '/api/credit-facilities';
const userIds: string[] = [];
let hash = '';

interface Fixture {
  user: User;
  auth: string;
}

async function fixture(label: string, role = UserRole.MEMBER): Promise<Fixture> {
  const repo = AppDataSource.getRepository(User);
  const user = await repo.save(
    repo.create({
      email: `credit-core-${label}-${marker}@test.local`,
      passwordHash: hash,
      fullName: `Credit ${label}`,
      role,
      status: UserStatus.ACTIVE,
      baseCurrency: 'INR',
    }),
  );
  userIds.push(user.id);
  return {
    user,
    auth: `Bearer ${jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' })}`,
  };
}

async function create(
  owner: Fixture,
  overrides: Record<string, unknown> = {},
): Promise<PublicCreditFacility> {
  const response = await request(app)
    .post(base)
    .set('Authorization', owner.auth)
    .send({
      name: 'Everyday credit',
      kind: 'CREDIT_CARD',
      creditLimit: '1000',
      ...overrides,
    });
  expect(response.status).toBe(201);
  return response.body.data as PublicCreditFacility;
}

async function read(owner: Fixture, id: string): Promise<PublicCreditFacility> {
  const response = await request(app).get(`${base}/${id}`).set('Authorization', owner.auth);
  expect(response.status).toBe(200);
  return response.body.data as PublicCreditFacility;
}

async function looseDebt(owner: Fixture, balance = '200.00'): Promise<Liability> {
  const repo = AppDataSource.getRepository(Liability);
  return repo.save(
    repo.create({
      userId: owner.user.id,
      name: 'Existing debt',
      kind: LiabilityKind.LOAN,
      balance,
      monthlyPayment: null,
      asOf: today,
      note: 'Keep this debt',
      kindOptionId: null,
      creditFacilityId: null,
    }),
  );
}

beforeAll(async () => {
  await AppDataSource.initialize();
  hash = await bcrypt.hash('CreditTest1234', 4);
});

afterAll(async () => {
  if (!AppDataSource.isInitialized) return;
  for (const id of userIds) await AppDataSource.getRepository(User).delete({ id });
  await AppDataSource.destroy();
});

describe('Credit facility core', () => {
  it('requires authentication and gives every role its own private facilities', async () => {
    expect((await request(app).get(base)).status).toBe(401);
    for (const role of [UserRole.MEMBER, UserRole.ADVISOR, UserRole.ADMIN]) {
      const owner = await fixture(`role-${role}`, role);
      const card = await create(owner);
      const list = await request(app).get(base).set('Authorization', owner.auth);
      expect(list.status).toBe(200);
      expect(list.body.data.facilities.map((item: { id: string }) => item.id)).toEqual([card.id]);
      expect(list.body.data.summary).toEqual({
        currency: 'INR',
        totalLimit: '1000.00',
        totalUsed: '0.00',
        totalAvailable: '1000.00',
        totalOverLimit: '0.00',
        facilityCount: 1,
        activeCount: 1,
      });
    }
  });

  it('uses safe defaults, normalizes edits, and does not expose or accept owner changes', async () => {
    const owner = await fixture('defaults');
    const stranger = await fixture('forged-owner');
    const card = await create(owner, { name: '  Travel  ', userId: stranger.user.id });
    expect(card).toMatchObject({
      name: 'Travel',
      provider: null,
      status: 'ACTIVE',
      statementDay: null,
      paymentDueDay: null,
      note: null,
      usedCredit: '0.00',
      availableCredit: '1000.00',
      overLimit: '0.00',
      utilizationPercent: '0.00',
      liabilities: [],
    });
    expect(card).not.toHaveProperty('userId');
    const updated = await request(app)
      .patch(`${base}/${card.id}`)
      .set('Authorization', owner.auth)
      .send({
        name: '  Updated travel  ',
        provider: '  Bank  ',
        kind: 'PAY_LATER',
        creditLimit: '2500.1',
        statementDay: '31',
        paymentDueDay: 15,
        note: '  statement details  ',
        userId: stranger.user.id,
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      name: 'Updated travel',
      provider: 'Bank',
      kind: 'PAY_LATER',
      creditLimit: '2500.10',
      statementDay: 31,
      paymentDueDay: 15,
      note: 'statement details',
    });
    const cleared = await request(app)
      .patch(`${base}/${card.id}`)
      .set('Authorization', owner.auth)
      .send({ provider: null, statementDay: null, paymentDueDay: null, note: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data).toMatchObject({
      provider: null,
      statementDay: null,
      paymentDueDay: null,
      note: null,
    });
    expect(
      (await request(app).get(`${base}/${card.id}`).set('Authorization', stranger.auth)).status,
    ).toBe(404);
  });

  it('validates credit amounts, dates, nested usages, enum values, and strict confirmation booleans', async () => {
    const owner = await fixture('validation');
    const invalid = [
      { name: '' },
      { name: null },
      { kind: 'BANK' },
      { creditLimit: '0' },
      { creditLimit: '-1' },
      { creditLimit: '1.001' },
      { creditLimit: '1000000000000' },
      { creditLimit: null },
      { status: null },
      { statementDay: 0 },
      { paymentDueDay: 32 },
      { paymentDueDay: 1.5 },
      { openingUsage: null },
      { openingUsage: [] },
      { openingUsage: { name: 'Missing amount' } },
      { openingUsage: { name: 'Debt', amount: '20', asOf: '2026-02-30' } },
      { openingUsage: { name: 'Debt', amount: '20', asOf: today, allowOverLimit: 'true' } },
    ];
    for (const overrides of invalid) {
      const response = await request(app)
        .post(base)
        .set('Authorization', owner.auth)
        .send({
          name: 'Invalid input',
          kind: 'CREDIT_CARD',
          creditLimit: '1000',
          ...overrides,
        });
      expect({ overrides, status: response.status }).toEqual({ overrides, status: 400 });
    }
    expect(
      await AppDataSource.getRepository(CreditFacility).countBy({ userId: owner.user.id }),
    ).toBe(0);
    expect(
      (await request(app).get(`${base}/invalid`).set('Authorization', owner.auth)).status,
    ).toBe(400);
  });

  it('explains invalid nested opening usage with the complete field path', async () => {
    const owner = await fixture('nested-validation-message');
    const response = await request(app)
      .post(base)
      .set('Authorization', owner.auth)
      .send({
        name: 'Card with invalid opening debt',
        kind: 'CREDIT_CARD',
        creditLimit: '1000',
        openingUsage: { name: 'Purchase', amount: '0', asOf: today },
      });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: expect.stringMatching(/openingUsage\.amount: .*greater than 0/),
      },
    });
    expect(
      await AppDataSource.getRepository(CreditFacility).countBy({ userId: owner.user.id }),
    ).toBe(0);
  });

  it('keeps read, edit, usage, link, correction, and delete scoped to the owner', async () => {
    const owner = await fixture('owner');
    const stranger = await fixture('stranger');
    const card = await create(owner, {
      openingUsage: { name: 'Purchase', amount: '100', asOf: today },
    });
    const id = card.liabilities[0].id;
    const outsiderDebt = await looseDebt(stranger);
    const requests = [
      request(app).get(`${base}/${card.id}`),
      request(app).patch(`${base}/${card.id}`).send({ name: 'Hijack' }),
      request(app).delete(`${base}/${card.id}`),
      request(app)
        .post(`${base}/${card.id}/usages`)
        .send({ name: 'Hijack', amount: '10', asOf: today }),
      request(app).post(`${base}/${card.id}/liabilities`).send({ liabilityId: outsiderDebt.id }),
      request(app).delete(`${base}/${card.id}/liabilities/${id}`),
      request(app)
        .patch(`${base}/${card.id}/liabilities/${id}`)
        .send({ balance: '0', asOf: today }),
    ];
    for (const pending of requests)
      expect((await pending.set('Authorization', stranger.auth)).status).toBe(404);
    const foreignLink = await request(app)
      .post(`${base}/${card.id}/liabilities`)
      .set('Authorization', owner.auth)
      .send({ liabilityId: outsiderDebt.id });
    expect(foreignLink.status).toBe(404);
    expect((await read(owner, card.id)).usedCredit).toBe('100.00');
  });

  it('creates an opening liability and optional EMI atomically, inheriting the payment due day', async () => {
    const owner = await fixture('opening');
    const walletRepo = AppDataSource.getRepository(Wallet);
    const wallet = await walletRepo.save(
      walletRepo.create({
        userId: owner.user.id,
        name: 'Bank',
        type: WalletType.BANK,
        balance: '5000',
        currency: 'INR',
      }),
    );
    const categoryRepo = AppDataSource.getRepository(Category);
    const category = await categoryRepo.save(
      categoryRepo.create({ userId: owner.user.id, name: 'EMIs', kind: CategoryKind.EXPENSE }),
    );
    const card = await create(owner, {
      kind: 'PAY_LATER',
      paymentDueDay: 14,
      openingUsage: {
        name: 'Phone',
        amount: '600',
        asOf: today,
        monthlyPayment: '200',
        startMonth: today.slice(0, 7),
        defaultWalletId: wallet.id,
        categoryId: category.id,
      },
    });
    expect(card.liabilities).toHaveLength(1);
    expect(card.liabilities[0]).toMatchObject({
      creditFacilityId: card.id,
      balance: '600.00',
      kind: 'OTHER',
      monthlyPayment: '200.00',
      monthlyPaymentDueDay: 14,
    });
    const plan = await AppDataSource.getRepository(MonthlyPlan).findOneByOrFail({
      liabilityId: card.liabilities[0].id,
    });
    expect(plan).toMatchObject({
      type: 'EXPENSE',
      kind: 'EMI',
      amount: '200.00',
      dueDay: 14,
      startMonth: `${today.slice(0, 7)}-01`,
      defaultWalletId: wallet.id,
      categoryId: category.id,
    });
    expect(await AppDataSource.getRepository(Transaction).countBy({ userId: owner.user.id })).toBe(
      0,
    );
    expect((await walletRepo.findOneByOrFail({ id: wallet.id })).balance).toBe('5000.00');
  });

  it('rolls back parent, debt, and plan for invalid EMI ownership, currency, and category inputs', async () => {
    const owner = await fixture('rollback');
    const stranger = await fixture('rollback-stranger');
    const wallets = AppDataSource.getRepository(Wallet);
    const foreignWallet = await wallets.save(
      wallets.create({
        userId: stranger.user.id,
        name: 'Foreign',
        type: WalletType.BANK,
        balance: '0',
        currency: 'INR',
      }),
    );
    const usdWallet = await wallets.save(
      wallets.create({
        userId: owner.user.id,
        name: 'USD',
        type: WalletType.BANK,
        balance: '0',
        currency: 'USD',
      }),
    );
    const categories = AppDataSource.getRepository(Category);
    const foreignCategory = await categories.save(
      categories.create({ userId: stranger.user.id, name: 'Foreign', kind: CategoryKind.EXPENSE }),
    );
    const incomeCategory = await categories.save(
      categories.create({ userId: owner.user.id, name: 'Income', kind: CategoryKind.INCOME }),
    );
    const invalid: Array<{ input: Record<string, unknown>; status: number }> = [
      { input: { defaultWalletId: foreignWallet.id }, status: 404 },
      { input: { defaultWalletId: usdWallet.id }, status: 400 },
      { input: { categoryId: foreignCategory.id }, status: 404 },
      { input: { categoryId: incomeCategory.id }, status: 400 },
      { input: { startMonth: '2026-13' }, status: 400 },
      { input: { monthlyPayment: null, monthlyPaymentDueDay: 15 }, status: 400 },
    ];
    for (const { input, status } of invalid) {
      const response = await request(app)
        .post(base)
        .set('Authorization', owner.auth)
        .send({
          name: 'Must roll back',
          kind: 'PAY_LATER',
          creditLimit: '1000',
          openingUsage: {
            name: 'Debt',
            amount: '500',
            asOf: today,
            monthlyPayment: '100',
            ...input,
          },
        });
      expect(response.status).toBe(status);
    }
    expect(
      await AppDataSource.getRepository(CreditFacility).countBy({ userId: owner.user.id }),
    ).toBe(0);
    expect(await AppDataSource.getRepository(Liability).countBy({ userId: owner.user.id })).toBe(0);
    expect(await AppDataSource.getRepository(MonthlyPlan).countBy({ userId: owner.user.id })).toBe(
      0,
    );
  });

  it('uses exact decimals and requires explicit confirmation for usage above the limit', async () => {
    const owner = await fixture('exact');
    const card = await create(owner, {
      creditLimit: '0.30',
      openingUsage: { name: 'First', amount: '0.10', asOf: today },
    });
    const path = `${base}/${card.id}/usages`;
    const second = await request(app)
      .post(path)
      .set('Authorization', owner.auth)
      .send({ name: 'Second', amount: '0.20', asOf: today });
    expect(second.status).toBe(201);
    expect(second.body.data).toMatchObject({
      usedCredit: '0.30',
      availableCredit: '0.00',
      overLimit: '0.00',
      utilizationPercent: '100.00',
    });
    const third = { name: 'Third', amount: '0.01', asOf: today };
    expect(
      (await request(app).post(path).set('Authorization', owner.auth).send(third)).status,
    ).toBe(409);
    expect((await read(owner, card.id)).liabilities).toHaveLength(2);
    const confirmed = await request(app)
      .post(path)
      .set('Authorization', owner.auth)
      .send({ ...third, allowOverLimit: true });
    expect(confirmed.status).toBe(201);
    expect(confirmed.body.data).toMatchObject({
      usedCredit: '0.31',
      availableCredit: '0.00',
      overLimit: '0.01',
      utilizationPercent: '103.33',
    });
  });

  it('serializes concurrent new usages so the same remaining credit cannot be used twice', async () => {
    const owner = await fixture('concurrent');
    const card = await create(owner, { creditLimit: '100' });
    const responses = await Promise.all(
      ['First', 'Second'].map((name) =>
        request(app)
          .post(`${base}/${card.id}/usages`)
          .set('Authorization', owner.auth)
          .send({ name, amount: '75', asOf: today }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const fresh = await read(owner, card.id);
    expect(fresh).toMatchObject({ usedCredit: '75.00', availableCredit: '25.00' });
    expect(fresh.liabilities).toHaveLength(1);
  });

  it('links an existing debt once, never steals a linked debt, and preserves debt on repeated unlink', async () => {
    const owner = await fixture('linking');
    const card = await create(owner);
    const closed = await create(owner, { status: 'CLOSED', creditLimit: '10' });
    const liability = await looseDebt(owner);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const linked = await request(app)
        .post(`${base}/${card.id}/liabilities`)
        .set('Authorization', owner.auth)
        .send({ liabilityId: liability.id });
      expect(linked.status).toBe(200);
      expect(linked.body.data.liabilities).toHaveLength(1);
      expect(linked.body.data.usedCredit).toBe('200.00');
    }
    expect(
      (
        await request(app)
          .post(`${base}/${closed.id}/liabilities`)
          .set('Authorization', owner.auth)
          .send({ liabilityId: liability.id })
      ).status,
    ).toBe(409);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect(
        (
          await request(app)
            .delete(`${base}/${card.id}/liabilities/${liability.id}`)
            .set('Authorization', owner.auth)
        ).status,
      ).toBe(200);
    }
    const preserved = await AppDataSource.getRepository(Liability).findOneByOrFail({
      id: liability.id,
    });
    expect(preserved).toMatchObject({
      creditFacilityId: null,
      balance: '200.00',
      note: 'Keep this debt',
    });
    const relinked = await request(app)
      .post(`${base}/${closed.id}/liabilities`)
      .set('Authorization', owner.auth)
      .send({ liabilityId: liability.id });
    expect(relinked.status).toBe(200);
    expect(relinked.body.data).toMatchObject({
      status: 'CLOSED',
      usedCredit: '200.00',
      overLimit: '190.00',
    });
  });

  it('keeps frozen/closed debt in totals but excludes its unused headroom from available credit', async () => {
    const owner = await fixture('status');
    const active = await create(owner, {
      creditLimit: '1000',
      openingUsage: { name: 'Active', amount: '100', asOf: today },
    });
    const frozen = await create(owner, {
      creditLimit: '500',
      openingUsage: { name: 'Frozen', amount: '200', asOf: today },
    });
    const closed = await create(owner, {
      creditLimit: '800',
      status: 'CLOSED',
      openingUsage: { name: 'Closed', amount: '300', asOf: today },
    });
    for (const [card, status] of [
      [frozen, 'FROZEN'],
      [closed, 'CLOSED'],
    ] as const) {
      expect(
        (
          await request(app)
            .patch(`${base}/${card.id}`)
            .set('Authorization', owner.auth)
            .send({ status })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`${base}/${card.id}/usages`)
            .set('Authorization', owner.auth)
            .send({ name: 'Blocked', amount: '1', asOf: today })
        ).status,
      ).toBe(409);
    }
    const reduced = await request(app)
      .patch(`${base}/${active.id}`)
      .set('Authorization', owner.auth)
      .send({ creditLimit: '50' });
    expect(reduced.status).toBe(200);
    expect(reduced.body.data).toMatchObject({
      usedCredit: '100.00',
      overLimit: '50.00',
      availableCredit: '0.00',
    });
    const list = await request(app).get(base).set('Authorization', owner.auth);
    expect(list.body.data.summary).toEqual({
      currency: 'INR',
      totalLimit: '1350.00',
      totalUsed: '600.00',
      totalAvailable: '0.00',
      totalOverLimit: '50.00',
      facilityCount: 3,
      activeCount: 1,
    });
    expect((await read(owner, frozen.id)).availableCredit).toBe('300.00');
  });

  it('applies deliberate balance corrections without creating money movements', async () => {
    const owner = await fixture('correction');
    const card = await create(owner, {
      openingUsage: { name: 'Debt', amount: '500', asOf: today },
    });
    const path = `${base}/${card.id}/liabilities/${card.liabilities[0].id}`;
    const rejected = await request(app)
      .patch(path)
      .set('Authorization', owner.auth)
      .send({ balance: '1001', asOf: today, note: 'Rejected' });
    expect(rejected.status).toBe(409);
    expect((await read(owner, card.id)).usedCredit).toBe('500.00');
    const corrected = await request(app)
      .patch(path)
      .set('Authorization', owner.auth)
      .send({ balance: '1001', asOf: today, note: 'Late fee', allowOverLimit: true });
    expect(corrected.status).toBe(200);
    expect(corrected.body.data).toMatchObject({ usedCredit: '1001.00', overLimit: '1.00' });
    const refund = await request(app)
      .patch(path)
      .set('Authorization', owner.auth)
      .send({ balance: '0', asOf: today, note: null });
    expect(refund.status).toBe(200);
    expect(refund.body.data.liabilities[0]).toMatchObject({ balance: '0.00', note: null });
    expect(await AppDataSource.getRepository(Transaction).countBy({ userId: owner.user.id })).toBe(
      0,
    );
    expect(
      (
        await request(app)
          .patch(path)
          .set('Authorization', owner.auth)
          .send({ balance: '-1', asOf: today })
      ).status,
    ).toBe(400);
  });

  it('rejects deleting facilities with linked debts, including settled history, but permits deleting an empty one', async () => {
    const owner = await fixture('delete');
    const card = await create(owner);
    const debt = await looseDebt(owner, '0.00');
    await request(app)
      .post(`${base}/${card.id}/liabilities`)
      .set('Authorization', owner.auth)
      .send({ liabilityId: debt.id });
    expect(
      (await request(app).delete(`${base}/${card.id}`).set('Authorization', owner.auth)).status,
    ).toBe(409);
    await request(app)
      .delete(`${base}/${card.id}/liabilities/${debt.id}`)
      .set('Authorization', owner.auth);
    const deleted = await request(app)
      .delete(`${base}/${card.id}`)
      .set('Authorization', owner.auth);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data).toEqual({ id: card.id, deleted: true });
    expect(
      (await request(app).get(`${base}/${card.id}`).set('Authorization', owner.auth)).status,
    ).toBe(404);
    expect(await AppDataSource.getRepository(Liability).existsBy({ id: debt.id })).toBe(true);
  });

  it('supports aggregate totals wider than one numeric column without rounding or overflow', async () => {
    const owner = await fixture('aggregate');
    const max = '999999999999.99';
    const card = await create(owner, {
      creditLimit: max,
      openingUsage: { name: 'First', amount: max, asOf: today },
    });
    const extra = await request(app)
      .post(`${base}/${card.id}/usages`)
      .set('Authorization', owner.auth)
      .send({ name: 'Second', amount: max, asOf: today, allowOverLimit: true });
    expect(extra.status).toBe(201);
    expect(extra.body.data).toMatchObject({
      usedCredit: '1999999999999.98',
      overLimit: max,
      utilizationPercent: '200.00',
    });
    await create(owner, { creditLimit: max });
    const list = await request(app).get(base).set('Authorization', owner.auth);
    expect(list.body.data.summary).toMatchObject({
      totalLimit: '1999999999999.98',
      totalUsed: '1999999999999.98',
      totalAvailable: max,
    });
  });
});

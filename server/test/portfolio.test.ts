import 'reflect-metadata';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { isValidPortfolioAsOfDate, portfolioToday } from '../src/dto/portfolio.dto';
import { Asset, AssetKind } from '../src/entities/Asset';
import { Engagement, EngagementStatus } from '../src/entities/Engagement';
import { Liability, LiabilityKind } from '../src/entities/Liability';
import { MonthlyPlan } from '../src/entities/MonthlyPlan';
import { PortfolioKindOption, PortfolioKindScope } from '../src/entities/PortfolioKind';
import { Service, ServicePricingType } from '../src/entities/Service';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'Test1234';
const today = portfolioToday();
const yesterday = portfolioToday(new Date(Date.now() - 86_400_000));
const tomorrow = portfolioToday(new Date(Date.now() + 86_400_000));

let member!: User;
let outsider!: User;
let advisor!: User;
let unrelatedAdvisor!: User;
let admin!: User;
let memberToken = '';
let outsiderToken = '';
let advisorToken = '';
let unrelatedAdvisorToken = '';
let adminToken = '';
let service!: Service;
let engagement!: Engagement;
let stableAsset!: Asset;
let stableLiability!: Liability;
let foreignAsset!: Asset;
let foreignLiability!: Liability;

function tokenFor(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' });
}

async function createUser(label: string, role: UserRole, baseCurrency = 'INR'): Promise<User> {
  const repository = AppDataSource.getRepository(User);
  return repository.save(
    repository.create({
      email: `portfolio-${label}-${marker}@test.local`,
      passwordHash: await bcrypt.hash(password, env.bcryptRounds),
      fullName: `Portfolio ${label}`,
      role,
      status: UserStatus.ACTIVE,
      baseCurrency,
    }),
  );
}

async function expectValidation(path: string, body: Record<string, unknown>): Promise<void> {
  const response = await request(app)
    .post(path)
    .set('Authorization', `Bearer ${memberToken}`)
    .send(body);
  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({
    success: false,
    error: { code: 'VALIDATION_ERROR' },
  });
}

async function cleanupPortfolioKindUser(user: User): Promise<void> {
  await AppDataSource.getRepository(MonthlyPlan).delete({ userId: user.id });
  await AppDataSource.getRepository(Asset).delete({ userId: user.id });
  await AppDataSource.getRepository(Liability).delete({ userId: user.id });
  await AppDataSource.getRepository(PortfolioKindOption).delete({ userId: user.id });
  await AppDataSource.getRepository(User).delete({ id: user.id });
}

beforeAll(async () => {
  await AppDataSource.initialize();

  [member, outsider, advisor, unrelatedAdvisor, admin] = await Promise.all([
    createUser('member', UserRole.MEMBER),
    createUser('outsider', UserRole.MEMBER),
    createUser('advisor', UserRole.ADVISOR),
    createUser('unrelated-advisor', UserRole.ADVISOR),
    createUser('admin', UserRole.ADMIN),
  ]);
  memberToken = tokenFor(member);
  outsiderToken = tokenFor(outsider);
  advisorToken = tokenFor(advisor);
  unrelatedAdvisorToken = tokenFor(unrelatedAdvisor);
  adminToken = tokenFor(admin);

  const walletRepository = AppDataSource.getRepository(Wallet);
  await walletRepository.save([
    walletRepository.create({
      userId: member.id,
      name: 'Primary INR wallet',
      type: WalletType.BANK,
      balance: '100.10',
      currency: 'INR',
    }),
    walletRepository.create({
      userId: member.id,
      name: 'Overdrawn INR wallet',
      type: WalletType.CARD,
      balance: '-20.05',
      currency: 'INR',
    }),
    walletRepository.create({
      userId: member.id,
      name: 'Excluded USD wallet',
      type: WalletType.DIGITAL,
      balance: '999999.99',
      currency: 'USD',
    }),
    walletRepository.create({
      userId: outsider.id,
      name: 'Foreign INR wallet',
      type: WalletType.CASH,
      balance: '777777.77',
      currency: 'INR',
    }),
  ]);

  const assetRepository = AppDataSource.getRepository(Asset);
  [stableAsset] = await assetRepository.save([
    assetRepository.create({
      userId: member.id,
      name: 'Home',
      kind: AssetKind.PROPERTY,
      value: '125.40',
      asOf: yesterday,
      note: 'Manual valuation',
    }),
    assetRepository.create({
      userId: member.id,
      name: 'Gold',
      kind: AssetKind.INVESTMENT,
      value: '24.60',
      asOf: today,
      note: null,
    }),
  ]);
  foreignAsset = await assetRepository.save(
    assetRepository.create({
      userId: outsider.id,
      name: 'Outsider asset',
      kind: AssetKind.OTHER,
      value: '888888.88',
      asOf: today,
      note: null,
    }),
  );

  const liabilityRepository = AppDataSource.getRepository(Liability);
  [stableLiability] = await liabilityRepository.save([
    liabilityRepository.create({
      userId: member.id,
      name: 'Home loan',
      kind: LiabilityKind.LOAN,
      balance: '40.50',
      asOf: yesterday,
      note: 'Outstanding principal',
    }),
    liabilityRepository.create({
      userId: member.id,
      name: 'Credit card',
      kind: LiabilityKind.CREDIT_CARD,
      balance: '10.05',
      asOf: today,
      note: null,
    }),
  ]);
  foreignLiability = await liabilityRepository.save(
    liabilityRepository.create({
      userId: outsider.id,
      name: 'Outsider liability',
      kind: LiabilityKind.OTHER,
      balance: '666666.66',
      asOf: today,
      note: null,
    }),
  );

  const serviceRepository = AppDataSource.getRepository(Service);
  service = await serviceRepository.save(
    serviceRepository.create({
      advisorId: advisor.id,
      title: 'Portfolio review',
      description: 'Used to verify engagement-scoped portfolio reads.',
      pricingType: ServicePricingType.ONE_TIME,
      amount: '100.00',
      interval: null,
      isActive: true,
    }),
  );
  engagement = await AppDataSource.getRepository(Engagement).save({
    memberId: member.id,
    advisorId: advisor.id,
    serviceId: service.id,
    status: EngagementStatus.ACTIVE,
    startedAt: new Date(),
    endedAt: null,
  });
});

afterAll(async () => {
  if (!AppDataSource.isInitialized) return;

  const userIds = [member.id, outsider.id, advisor.id, unrelatedAdvisor.id, admin.id];
  await AppDataSource.getRepository(Engagement)
    .createQueryBuilder()
    .delete()
    .where('"memberId" IN (:...userIds) OR "advisorId" IN (:...userIds)', { userIds })
    .execute();
  await AppDataSource.getRepository(Service).delete({ advisorId: advisor.id });
  await AppDataSource.getRepository(Asset)
    .createQueryBuilder()
    .delete()
    .where('"userId" IN (:...userIds)', { userIds })
    .execute();
  await AppDataSource.getRepository(Liability)
    .createQueryBuilder()
    .delete()
    .where('"userId" IN (:...userIds)', { userIds })
    .execute();
  await AppDataSource.getRepository(Wallet)
    .createQueryBuilder()
    .delete()
    .where('"userId" IN (:...userIds)', { userIds })
    .execute();
  await AppDataSource.getRepository(User).delete(userIds);
  await AppDataSource.destroy();
});

describe('portfolio assets, liabilities, net worth, and advisor scope', () => {
  it('uses the Asia/Kolkata calendar date at the UTC-evening midnight rollover', () => {
    const justBeforeIndiaMidnight = new Date('2026-09-07T18:29:59.999Z');
    const justAfterIndiaMidnight = new Date('2026-09-07T18:30:00.000Z');

    expect(portfolioToday(justBeforeIndiaMidnight)).toBe('2026-09-07');
    expect(portfolioToday(justAfterIndiaMidnight)).toBe('2026-09-08');
    expect(isValidPortfolioAsOfDate('2026-09-08', justAfterIndiaMidnight)).toBe(true);
    expect(isValidPortfolioAsOfDate('2026-09-09', justAfterIndiaMidnight)).toBe(false);
  });

  it('manages owner-scoped portfolio kinds with normalized uniqueness and protected built-ins', async () => {
    const kindOwner = await createUser('kind-crud-owner', UserRole.MEMBER);
    const otherOwner = await createUser('kind-crud-other', UserRole.MEMBER);
    const ownerToken = tokenFor(kindOwner);
    const otherToken = tokenFor(otherOwner);

    try {
      const created = await request(app)
        .post('/api/portfolio/kinds')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ scope: PortfolioKindScope.ASSET, name: '  Collectible   Holding  ' });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({
        id: expect.any(String),
        scope: PortfolioKindScope.ASSET,
        name: 'Collectible Holding',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(created.body.data).not.toHaveProperty('userId');
      expect(created.body.data).not.toHaveProperty('normalizedName');
      const optionId = created.body.data.id as string;

      const duplicate = await request(app)
        .post('/api/portfolio/kinds')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ scope: PortfolioKindScope.ASSET, name: 'collectible holding' });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('CONFLICT');

      const sameNameOtherScope = await request(app)
        .post('/api/portfolio/kinds')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ scope: PortfolioKindScope.LIABILITY, name: 'COLLECTIBLE HOLDING' });
      expect(sameNameOtherScope.status).toBe(201);

      const sameNameOtherOwner = await request(app)
        .post('/api/portfolio/kinds')
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ scope: PortfolioKindScope.ASSET, name: 'collectible holding' });
      expect(sameNameOtherOwner.status).toBe(201);

      const builtInAlias = await request(app)
        .post('/api/portfolio/kinds')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ scope: PortfolioKindScope.LIABILITY, name: 'Credit-card' });
      expect(builtInAlias.status).toBe(409);
      expect(builtInAlias.body.error.message).toMatch(/built-in/i);

      const assetKinds = await request(app)
        .get('/api/portfolio/kinds?scope=ASSET')
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(assetKinds.status).toBe(200);
      expect(assetKinds.body.data).toEqual([
        expect.objectContaining({ id: optionId, name: 'Collectible Holding', scope: 'ASSET' }),
      ]);

      const isolatedList = await request(app)
        .get('/api/portfolio/kinds?scope=LIABILITY')
        .set('Authorization', `Bearer ${otherToken}`);
      expect(isolatedList.status).toBe(200);
      expect(isolatedList.body.data).toEqual([]);

      await request(app)
        .patch(`/api/portfolio/kinds/${optionId}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ name: 'Stolen kind' })
        .expect(404);
      await request(app)
        .delete(`/api/portfolio/kinds/${optionId}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .expect(404);

      const renamed = await request(app)
        .patch(`/api/portfolio/kinds/${optionId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: '  Rare   collectible ' });
      expect(renamed.status).toBe(200);
      expect(renamed.body.data).toMatchObject({
        id: optionId,
        scope: PortfolioKindScope.ASSET,
        name: 'Rare collectible',
      });

      const removed = await request(app)
        .delete(`/api/portfolio/kinds/${optionId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(removed.status).toBe(200);
      expect(removed.body.data).toEqual({ id: optionId, deleted: true });

      await request(app)
        .get('/api/portfolio/kinds?scope=SOMETHING_ELSE')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);
    } finally {
      await cleanupPortfolioKindUser(kindOwner);
      await cleanupPortfolioKindUser(otherOwner);
    }
  });

  it('validates custom-kind assignment, serializes relations, and protects kinds while in use', async () => {
    const kindOwner = await createUser('kind-relation-owner', UserRole.MEMBER);
    const otherOwner = await createUser('kind-relation-other', UserRole.MEMBER);
    const ownerToken = tokenFor(kindOwner);
    const otherToken = tokenFor(otherOwner);

    try {
      const assetKind = await request(app)
        .post('/api/portfolio/kinds')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ scope: PortfolioKindScope.ASSET, name: 'Collectibles' });
      const liabilityKind = await request(app)
        .post('/api/portfolio/kinds')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ scope: PortfolioKindScope.LIABILITY, name: 'Buy now pay later' });
      const foreignKind = await request(app)
        .post('/api/portfolio/kinds')
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ scope: PortfolioKindScope.ASSET, name: 'Foreign custom asset' });
      expect(assetKind.status).toBe(201);
      expect(liabilityKind.status).toBe(201);
      expect(foreignKind.status).toBe(201);
      const assetKindId = assetKind.body.data.id as string;
      const liabilityKindId = liabilityKind.body.data.id as string;

      const customAsset = await request(app)
        .post('/api/portfolio/assets')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Vintage watch',
          kind: AssetKind.OTHER,
          kindOptionId: assetKindId,
          value: '500.00',
          asOf: today,
        });
      expect(customAsset.status).toBe(201);
      expect(customAsset.body.data).toMatchObject({
        kind: AssetKind.OTHER,
        kindOptionId: assetKindId,
        kindOption: {
          id: assetKindId,
          scope: PortfolioKindScope.ASSET,
          name: 'Collectibles',
        },
      });
      const assetId = customAsset.body.data.id as string;

      const canonicalMismatch = await request(app)
        .post('/api/portfolio/assets')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Invalid custom property',
          kind: AssetKind.PROPERTY,
          kindOptionId: assetKindId,
          value: '1.00',
          asOf: today,
        });
      expect(canonicalMismatch.status).toBe(400);

      const scopeMismatch = await request(app)
        .post('/api/portfolio/liabilities')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Invalid scoped debt',
          kind: LiabilityKind.OTHER,
          kindOptionId: assetKindId,
          balance: '10.00',
          asOf: today,
        });
      expect(scopeMismatch.status).toBe(404);

      const ownershipMismatch = await request(app)
        .post('/api/portfolio/assets')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Invalid foreign custom asset',
          kind: AssetKind.OTHER,
          kindOptionId: foreignKind.body.data.id,
          value: '1.00',
          asOf: today,
        });
      expect(ownershipMismatch.status).toBe(404);

      const blockedDelete = await request(app)
        .delete(`/api/portfolio/kinds/${assetKindId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(blockedDelete.status).toBe(409);
      expect(blockedDelete.body.error.message).toMatch(/used by an existing item/i);

      const renamed = await request(app)
        .patch(`/api/portfolio/kinds/${assetKindId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Rare objects' });
      expect(renamed.status).toBe(200);
      const fetchedAsset = await request(app)
        .get(`/api/portfolio/assets/${assetId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(fetchedAsset.body.data.kindOption.name).toBe('Rare objects');

      const changedToBuiltIn = await request(app)
        .patch(`/api/portfolio/assets/${assetId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ kind: AssetKind.INVESTMENT });
      expect(changedToBuiltIn.status).toBe(200);
      expect(changedToBuiltIn.body.data).toMatchObject({
        kind: AssetKind.INVESTMENT,
        kindOptionId: null,
        kindOption: null,
      });
      await request(app)
        .delete(`/api/portfolio/kinds/${assetKindId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      const directLiability = await request(app)
        .post('/api/portfolio/liabilities')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Pay later balance',
          kind: LiabilityKind.OTHER,
          kindOptionId: liabilityKindId,
          balance: '240.00',
          asOf: today,
        });
      expect(directLiability.status).toBe(201);
      expect(directLiability.body.data).toMatchObject({
        kind: LiabilityKind.OTHER,
        kindOptionId: liabilityKindId,
        kindOption: {
          id: liabilityKindId,
          scope: PortfolioKindScope.LIABILITY,
          name: 'Buy now pay later',
        },
      });

      const monthlyPlan = await request(app)
        .post('/api/monthly-plans')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          type: 'EXPENSE',
          kind: 'EMI',
          title: 'Custom debt instalment',
          amount: '100.00',
          dueDay: 15,
          startMonth: today.slice(0, 7),
          liabilityMode: 'CREATE',
          liabilityName: 'Custom financed purchase',
          liabilityKind: LiabilityKind.OTHER,
          liabilityKindOptionId: liabilityKindId,
          remainingInstallments: 3,
        });
      expect(monthlyPlan.status).toBe(201);
      expect(monthlyPlan.body.data.liability).toMatchObject({
        kind: LiabilityKind.OTHER,
        kindOptionId: liabilityKindId,
        kindOption: {
          id: liabilityKindId,
          scope: PortfolioKindScope.LIABILITY,
          name: 'Buy now pay later',
        },
        balance: '300.00',
      });

      const foreignNestedKind = await request(app)
        .post('/api/monthly-plans')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          type: 'EXPENSE',
          kind: 'EMI',
          title: 'Invalid foreign custom kind',
          amount: '10.00',
          dueDay: 15,
          startMonth: today.slice(0, 7),
          liabilityMode: 'CREATE',
          liabilityName: 'Should roll back',
          liabilityKind: LiabilityKind.OTHER,
          liabilityKindOptionId: foreignKind.body.data.id,
          remainingInstallments: 2,
        });
      expect(foreignNestedKind.status).toBe(404);

      const blockedLiabilityKindDelete = await request(app)
        .delete(`/api/portfolio/kinds/${liabilityKindId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(blockedLiabilityKindDelete.status).toBe(409);
    } finally {
      await cleanupPortfolioKindUser(kindOwner);
      await cleanupPortfolioKindUser(otherOwner);
    }
  });

  it('supports complete owned asset CRUD and keeps userId private', async () => {
    const created = await request(app)
      .post('/api/portfolio/assets')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        name: '  Test vehicle  ',
        kind: AssetKind.VEHICLE,
        value: 0,
        asOf: yesterday,
        note: '  Initial estimate  ',
        userId: outsider.id,
      });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      name: 'Test vehicle',
      kind: AssetKind.VEHICLE,
      value: '0.00',
      asOf: yesterday,
      note: 'Initial estimate',
    });
    expect(created.body.data).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      }),
    );
    expect(created.body.data).not.toHaveProperty('userId');
    const assetId = created.body.data.id as string;

    const fetched = await request(app)
      .get(`/api/portfolio/assets/${assetId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.id).toBe(assetId);

    const listed = await request(app)
      .get('/api/portfolio/assets')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(listed.status).toBe(200);
    expect(listed.body.data.map((item: { id: string }) => item.id)).toContain(assetId);

    const updated = await request(app)
      .patch(`/api/portfolio/assets/${assetId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        name: 'Index fund',
        kind: AssetKind.INVESTMENT,
        value: '12.34',
        asOf: today,
        note: null,
        userId: outsider.id,
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      id: assetId,
      name: 'Index fund',
      kind: AssetKind.INVESTMENT,
      value: '12.34',
      asOf: today,
      note: null,
    });
    expect(updated.body.data).not.toHaveProperty('userId');

    const removed = await request(app)
      .delete(`/api/portfolio/assets/${assetId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data).toEqual({ id: assetId, deleted: true });
    await request(app)
      .get(`/api/portfolio/assets/${assetId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(404);
  });

  it('supports complete owned liability CRUD with normalized decimal responses', async () => {
    const created = await request(app)
      .post('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        name: '  Education balance  ',
        kind: LiabilityKind.OTHER,
        balance: 75.5,
        asOf: yesterday,
        note: '   ',
      });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      name: 'Education balance',
      kind: LiabilityKind.OTHER,
      balance: '75.50',
      asOf: yesterday,
      note: null,
    });
    expect(created.body.data).not.toHaveProperty('userId');
    const liabilityId = created.body.data.id as string;

    const fetched = await request(app)
      .get(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.id).toBe(liabilityId);

    const listed = await request(app)
      .get('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(listed.status).toBe(200);
    expect(listed.body.data.map((item: { id: string }) => item.id)).toContain(liabilityId);

    const updated = await request(app)
      .patch(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        name: 'Education loan',
        kind: LiabilityKind.LOAN,
        balance: '80.01',
        asOf: today,
        note: null,
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      id: liabilityId,
      name: 'Education loan',
      kind: LiabilityKind.LOAN,
      balance: '80.01',
      asOf: today,
      note: null,
    });

    const removed = await request(app)
      .delete(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data).toEqual({ id: liabilityId, deleted: true });
    await request(app)
      .get(`/api/portfolio/liabilities/${liabilityId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(404);
  });

  it('enforces non-negative numeric(14,2), real non-future dates, and kind enums', async () => {
    const validAsset = {
      name: 'Validation asset',
      kind: AssetKind.OTHER,
      value: '1.00',
      asOf: today,
    };
    const validLiability = {
      name: 'Validation liability',
      kind: LiabilityKind.OTHER,
      balance: '1.00',
      asOf: today,
    };

    await expectValidation('/api/portfolio/assets', { ...validAsset, value: '-0.01' });
    await expectValidation('/api/portfolio/assets', { ...validAsset, value: '1.001' });
    await expectValidation('/api/portfolio/assets', {
      ...validAsset,
      value: '1000000000000.00',
    });
    await expectValidation('/api/portfolio/assets', { ...validAsset, asOf: tomorrow });
    await expectValidation('/api/portfolio/assets', { ...validAsset, asOf: '2026-02-30' });
    await expectValidation('/api/portfolio/assets', { ...validAsset, kind: 'STOCK' });

    await expectValidation('/api/portfolio/liabilities', {
      ...validLiability,
      balance: '-0.01',
    });
    await expectValidation('/api/portfolio/liabilities', {
      ...validLiability,
      asOf: tomorrow,
    });
    await expectValidation('/api/portfolio/liabilities', {
      ...validLiability,
      kind: 'MORTGAGE',
    });

    const atNumericBoundary = await request(app)
      .post('/api/portfolio/assets')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ ...validAsset, name: 'Maximum value', value: '999999999999.99' });
    expect(atNumericBoundary.status).toBe(201);
    await request(app)
      .delete(`/api/portfolio/assets/${atNumericBoundary.body.data.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    const invalidPatch = await request(app)
      .patch(`/api/portfolio/assets/${stableAsset.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ value: '-1.00' });
    expect(invalidPatch.status).toBe(400);
    const unchanged = await request(app)
      .get(`/api/portfolio/assets/${stableAsset.id}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(unchanged.body.data.value).toBe('125.40');
  });

  it('isolates lists and every item mutation by authenticated owner', async () => {
    for (const path of [
      `/api/portfolio/assets/${stableAsset.id}`,
      `/api/portfolio/liabilities/${stableLiability.id}`,
    ]) {
      await request(app).get(path).set('Authorization', `Bearer ${outsiderToken}`).expect(404);
      await request(app)
        .patch(path)
        .set('Authorization', `Bearer ${outsiderToken}`)
        .send({ name: 'Stolen row' })
        .expect(404);
      await request(app).delete(path).set('Authorization', `Bearer ${outsiderToken}`).expect(404);
    }

    const outsiderAssets = await request(app)
      .get('/api/portfolio/assets')
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderAssets.status).toBe(200);
    expect(outsiderAssets.body.data.map((item: { id: string }) => item.id)).toEqual([
      foreignAsset.id,
    ]);

    const outsiderLiabilities = await request(app)
      .get('/api/portfolio/liabilities')
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderLiabilities.status).toBe(200);
    expect(outsiderLiabilities.body.data.map((item: { id: string }) => item.id)).toEqual([
      foreignLiability.id,
    ]);

    const forgedOwner = await request(app)
      .post('/api/portfolio/assets')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({
        userId: member.id,
        name: 'Forged owner attempt',
        kind: AssetKind.OTHER,
        value: '1.00',
        asOf: today,
      });
    expect(forgedOwner.status).toBe(201);
    expect(forgedOwner.body.data).not.toHaveProperty('userId');
    await request(app)
      .get(`/api/portfolio/assets/${forgedOwner.body.data.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(404);
    await request(app)
      .delete(`/api/portfolio/assets/${forgedOwner.body.data.id}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(200);
  });

  it('keeps derived totals exact when valid rows sum beyond numeric(14,2)', async () => {
    const aggregateOwner = await createUser('aggregate-overflow', UserRole.MEMBER);
    const aggregateToken = tokenFor(aggregateOwner);
    const maximumStoredMoney = '999999999999.99';

    try {
      const walletRepository = AppDataSource.getRepository(Wallet);
      await walletRepository.save([
        walletRepository.create({
          userId: aggregateOwner.id,
          name: 'Maximum wallet one',
          type: WalletType.BANK,
          balance: maximumStoredMoney,
          currency: 'INR',
        }),
        walletRepository.create({
          userId: aggregateOwner.id,
          name: 'Maximum wallet two',
          type: WalletType.CASH,
          balance: maximumStoredMoney,
          currency: 'INR',
        }),
      ]);

      const assetRepository = AppDataSource.getRepository(Asset);
      await assetRepository.save([
        assetRepository.create({
          userId: aggregateOwner.id,
          name: 'Maximum asset one',
          kind: AssetKind.PROPERTY,
          value: maximumStoredMoney,
          asOf: today,
          note: null,
        }),
        assetRepository.create({
          userId: aggregateOwner.id,
          name: 'Maximum asset two',
          kind: AssetKind.INVESTMENT,
          value: maximumStoredMoney,
          asOf: today,
          note: null,
        }),
      ]);

      const liabilityRepository = AppDataSource.getRepository(Liability);
      await liabilityRepository.save([
        liabilityRepository.create({
          userId: aggregateOwner.id,
          name: 'Maximum liability one',
          kind: LiabilityKind.LOAN,
          balance: maximumStoredMoney,
          asOf: today,
          note: null,
        }),
        liabilityRepository.create({
          userId: aggregateOwner.id,
          name: 'Maximum liability two',
          kind: LiabilityKind.OTHER,
          balance: maximumStoredMoney,
          asOf: today,
          note: null,
        }),
      ]);

      const response = await request(app)
        .get('/api/portfolio/summary')
        .set('Authorization', `Bearer ${aggregateToken}`);

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual({
        currency: 'INR',
        walletBalance: '1999999999999.98',
        assetValue: '1999999999999.98',
        liabilityBalance: '1999999999999.98',
        netWorth: '1999999999999.98',
        assetCount: 2,
        liabilityCount: 2,
        excludedWalletCount: 0,
      });
    } finally {
      await AppDataSource.getRepository(User).delete({ id: aggregateOwner.id });
    }
  });

  it('computes an exact decimal net-worth summary and excludes non-base-currency wallets', async () => {
    const expectedSummary = {
      currency: 'INR',
      walletBalance: '80.05',
      assetValue: '150.00',
      liabilityBalance: '50.55',
      netWorth: '179.50',
      assetCount: 2,
      liabilityCount: 2,
      excludedWalletCount: 1,
    };

    const summary = await request(app)
      .get('/api/portfolio/summary')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data).toEqual(expectedSummary);

    const snapshot = await request(app)
      .get('/api/portfolio')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(snapshot.status).toBe(200);
    expect(snapshot.body.data.summary).toEqual(expectedSummary);
    expect(snapshot.body.data.assets.map((item: { id: string }) => item.id).sort()).toEqual(
      expect.arrayContaining([stableAsset.id]),
    );
    expect(snapshot.body.data.assets).toHaveLength(2);
    expect(snapshot.body.data.liabilities.map((item: { id: string }) => item.id)).toContain(
      stableLiability.id,
    );
    expect(snapshot.body.data.liabilities).toHaveLength(2);
    expect(snapshot.body.data.assets[0]).not.toHaveProperty('userId');
    expect(snapshot.body.data.liabilities[0]).not.toHaveProperty('userId');
  });

  it('allows an active advisor to read the identical snapshot and denies unrelated roles', async () => {
    const ownerSnapshot = await request(app)
      .get('/api/portfolio')
      .set('Authorization', `Bearer ${memberToken}`);

    const advisorRead = await request(app)
      .get(`/api/advisor/members/${member.id}/portfolio`)
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(advisorRead.status).toBe(200);
    expect(advisorRead.body.data).toEqual(ownerSnapshot.body.data);

    const unrelatedRead = await request(app)
      .get(`/api/advisor/members/${member.id}/portfolio`)
      .set('Authorization', `Bearer ${unrelatedAdvisorToken}`);
    expect(unrelatedRead.status).toBe(403);

    const adminRead = await request(app)
      .get(`/api/advisor/members/${member.id}/portfolio`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRead.status).toBe(403);

    const memberRead = await request(app)
      .get(`/api/advisor/members/${member.id}/portfolio`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberRead.status).toBe(403);
  });

  it('revokes advisor portfolio access on the first request after an engagement ends', async () => {
    await request(app)
      .get(`/api/advisor/members/${member.id}/portfolio`)
      .set('Authorization', `Bearer ${advisorToken}`)
      .expect(200);

    const ended = await request(app)
      .patch(`/api/engagements/${engagement.id}/end`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(ended.status).toBe(200);
    expect(ended.body.data.status).toBe(EngagementStatus.ENDED);

    await request(app)
      .get(`/api/advisor/members/${member.id}/portfolio`)
      .set('Authorization', `Bearer ${advisorToken}`)
      .expect(403);
  });
});

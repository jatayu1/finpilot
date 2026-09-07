import 'reflect-metadata';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { Asset, AssetKind } from '../src/entities/Asset';
import { Liability, LiabilityKind } from '../src/entities/Liability';
import { User, UserRole, UserStatus } from '../src/entities/User';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'Test1234';
let owner!: User;
let ownerToken = '';

beforeAll(async () => {
  await AppDataSource.initialize();
  const userRepository = AppDataSource.getRepository(User);
  owner = await userRepository.save(
    userRepository.create({
      email: `profile-currency-${marker}@test.local`,
      passwordHash: await bcrypt.hash(password, env.bcryptRounds),
      fullName: 'Currency guard owner',
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      baseCurrency: 'INR',
    }),
  );
  ownerToken = jwt.sign({ sub: owner.id, role: owner.role }, env.jwtSecret, {
    expiresIn: '1h',
  });
});

afterAll(async () => {
  await AppDataSource.getRepository(User).delete({ id: owner.id });
  await AppDataSource.destroy();
});

describe('profile base-currency portfolio invariant', () => {
  it('blocks a real currency change for either portfolio row type and allows safe updates', async () => {
    const assetRepository = AppDataSource.getRepository(Asset);
    const liabilityRepository = AppDataSource.getRepository(Liability);
    const asset = await assetRepository.save(
      assetRepository.create({
        userId: owner.id,
        name: 'Manual asset',
        kind: AssetKind.OTHER,
        value: '1.00',
        asOf: '2026-09-07',
        note: null,
      }),
    );

    const blockedByAsset = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ fullName: 'Must not persist', baseCurrency: 'USD' });
    expect(blockedByAsset.status).toBe(400);
    expect(blockedByAsset.body).toMatchObject({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message:
          'baseCurrency cannot be changed while portfolio assets or liabilities exist. Delete those records before changing currency.',
      },
    });

    let persistedOwner = await AppDataSource.getRepository(User).findOneByOrFail({ id: owner.id });
    expect(persistedOwner.baseCurrency).toBe('INR');
    expect(persistedOwner.fullName).toBe('Currency guard owner');

    const unchangedCurrency = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ baseCurrency: 'inr' });
    expect(unchangedCurrency.status).toBe(200);
    expect(unchangedCurrency.body.data.baseCurrency).toBe('INR');

    await assetRepository.delete({ id: asset.id });
    const liability = await liabilityRepository.save(
      liabilityRepository.create({
        userId: owner.id,
        name: 'Manual liability',
        kind: LiabilityKind.OTHER,
        balance: '1.00',
        asOf: '2026-09-07',
        note: null,
      }),
    );

    const blockedByLiability = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ baseCurrency: 'USD' });
    expect(blockedByLiability.status).toBe(400);
    expect(blockedByLiability.body.error.code).toBe('VALIDATION_ERROR');

    await liabilityRepository.delete({ id: liability.id });
    const changedAfterCleanup = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ fullName: 'Currency guard updated', baseCurrency: 'usd' });
    expect(changedAfterCleanup.status).toBe(200);
    expect(changedAfterCleanup.body.data).toMatchObject({
      fullName: 'Currency guard updated',
      baseCurrency: 'USD',
    });

    persistedOwner = await AppDataSource.getRepository(User).findOneByOrFail({ id: owner.id });
    expect(persistedOwner.baseCurrency).toBe('USD');
    expect(persistedOwner.fullName).toBe('Currency guard updated');
  });
});

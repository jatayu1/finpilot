import 'reflect-metadata';
import bcrypt from 'bcrypt';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { errorHandler } from '../src/middlewares/errorHandler';
import advisorRoutes from '../src/routes/advisor.routes';
import engagementRoutes from '../src/routes/engagement.routes';
import { AdvisorApplication } from '../src/entities/AdvisorApplication';
import { AdvisorProfile } from '../src/entities/AdvisorProfile';
import { Budget } from '../src/entities/Budget';
import { Category } from '../src/entities/Category';
import { Engagement, EngagementStatus } from '../src/entities/Engagement';
import { Goal } from '../src/entities/Goal';
import { Payment } from '../src/entities/Payment';
import { Recommendation } from '../src/entities/Recommendation';
import { Service, ServicePricingType } from '../src/entities/Service';
import { Transaction, TransactionType } from '../src/entities/Transaction';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';

const testApp = express();
testApp.use(express.json());
testApp.use('/advisor', advisorRoutes);
testApp.use('/engagements', engagementRoutes);
testApp.use(errorHandler);

let member: User;
let advisor: User;
let unrelatedAdvisor: User;
let admin: User;
let engagement: Engagement;
let memberToken = '';
let advisorToken = '';
let unrelatedAdvisorToken = '';
let adminToken = '';

function tokenFor(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret);
}

beforeAll(async () => {
  // This test is usable before the router/data-source integration commit lands. The production
  // data source must register the same classes; the parent integration adds them permanently.
  const configuredEntities = AppDataSource.options.entities as unknown[] | undefined;
  if (!configuredEntities?.includes(AdvisorProfile)) {
    Object.assign(AppDataSource.options, {
      entities: [
        User,
        Category,
        Wallet,
        Transaction,
        Budget,
        Goal,
        AdvisorApplication,
        AdvisorProfile,
        Service,
        Engagement,
        Payment,
        Recommendation,
      ],
    });
  }
  await AppDataSource.initialize();

  const hash = await bcrypt.hash('Test1234', env.bcryptRounds);
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const users = AppDataSource.getRepository(User);
  member = await users.save(
    users.create({
      email: `scope-member-${suffix}@test.local`,
      passwordHash: hash,
      fullName: 'Scope Member',
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
    }),
  );
  advisor = await users.save(
    users.create({
      email: `scope-advisor-${suffix}@test.local`,
      passwordHash: hash,
      fullName: 'Scope Advisor',
      role: UserRole.ADVISOR,
      status: UserStatus.ACTIVE,
    }),
  );
  unrelatedAdvisor = await users.save(
    users.create({
      email: `scope-other-${suffix}@test.local`,
      passwordHash: hash,
      fullName: 'Unrelated Advisor',
      role: UserRole.ADVISOR,
      status: UserStatus.ACTIVE,
    }),
  );
  admin = await users.save(
    users.create({
      email: `scope-admin-${suffix}@test.local`,
      passwordHash: hash,
      fullName: 'Scope Admin',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    }),
  );

  const profiles = AppDataSource.getRepository(AdvisorProfile);
  await profiles.save(profiles.create({ userId: advisor.id }));
  await profiles.save(profiles.create({ userId: unrelatedAdvisor.id }));

  const services = AppDataSource.getRepository(Service);
  const service = await services.save(
    services.create({
      advisorId: advisor.id,
      title: 'Scope test service',
      description: 'Used only to prove engagement-scoped authorization.',
      pricingType: ServicePricingType.ONE_TIME,
      amount: '100.00',
      interval: null,
      isActive: true,
    }),
  );

  const wallet = await AppDataSource.getRepository(Wallet).save({
    userId: member.id,
    name: 'Scope Wallet',
    type: WalletType.BANK,
    balance: '1.00',
    currency: 'INR',
  });
  await AppDataSource.getRepository(Transaction).save({
    userId: member.id,
    walletId: wallet.id,
    toWalletId: null,
    categoryId: null,
    type: TransactionType.INCOME,
    amount: '1.00',
    title: 'Scoped row',
    note: null,
    receiptUrl: null,
    occurredAt: new Date().toISOString().slice(0, 10),
  });

  engagement = await AppDataSource.getRepository(Engagement).save({
    memberId: member.id,
    advisorId: advisor.id,
    serviceId: service.id,
    status: EngagementStatus.ACTIVE,
    startedAt: new Date(),
    endedAt: null,
  });

  memberToken = tokenFor(member);
  advisorToken = tokenFor(advisor);
  unrelatedAdvisorToken = tokenFor(unrelatedAdvisor);
  adminToken = tokenFor(admin);
});

afterAll(async () => {
  if (AppDataSource.isInitialized) {
    await AppDataSource.getRepository(User).delete([
      member.id,
      advisor.id,
      unrelatedAdvisor.id,
      admin.id,
    ]);
    await AppDataSource.destroy();
  }
});

describe('Engagement scope (Layer 3)', () => {
  it('advisor read is 200 while ACTIVE, then 403 immediately after the member ends it', async () => {
    const before = await request(testApp)
      .get(`/advisor/members/${member.id}/transactions`)
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(before.status).toBe(200);
    expect(before.body.data).toHaveLength(1);

    const ended = await request(testApp)
      .patch(`/engagements/${engagement.id}/end`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(ended.status).toBe(200);
    expect(ended.body.data.status).toBe(EngagementStatus.ENDED);

    const after = await request(testApp)
      .get(`/advisor/members/${member.id}/transactions`)
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(after.status).toBe(403);
  });

  it('an advisor with no engagement receives 403', async () => {
    const response = await request(testApp)
      .get(`/advisor/members/${member.id}/transactions`)
      .set('Authorization', `Bearer ${unrelatedAdvisorToken}`);
    expect(response.status).toBe(403);
  });

  it('an Admin is refused the Advisor-only route by the allow-set', async () => {
    const response = await request(testApp)
      .get(`/advisor/members/${member.id}/transactions`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(response.status).toBe(403);
  });
});

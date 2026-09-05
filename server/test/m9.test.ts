import 'reflect-metadata';
import request from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { AdvisorProfile } from '../src/entities/AdvisorProfile';
import { Engagement, EngagementStatus } from '../src/entities/Engagement';
import { Payment, PaymentStatus, PaymentType } from '../src/entities/Payment';
import { Report } from '../src/entities/Report';
import { Review } from '../src/entities/Review';
import { Service, ServicePricingType } from '../src/entities/Service';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Category } from '../src/entities/Category';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const originalPassword = 'Test1234';
const newPassword = 'Changed123';
const createdUserIds: string[] = [];
let member!: User;
let advisor!: User;
let admin!: User;
let reported!: User;
let engagement!: Engagement;
let service!: Service;
let memberToken = '';
let adminToken = '';
let reportedToken = '';
let systemCategoryId: string | undefined;

async function createUser(label: string, role: UserRole): Promise<User> {
  const user = AppDataSource.getRepository(User).create({
    email: `m9-${label}-${marker}@test.local`,
    passwordHash: await bcrypt.hash(originalPassword, env.bcryptRounds),
    fullName: `M9 ${label}`,
    role,
    status: UserStatus.ACTIVE,
  });
  await AppDataSource.getRepository(User).save(user);
  createdUserIds.push(user.id);
  return user;
}

function tokenFor(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' });
}

beforeAll(async () => {
  await AppDataSource.initialize();
  member = await createUser('member', UserRole.MEMBER);
  advisor = await createUser('advisor', UserRole.ADVISOR);
  admin = await createUser('admin', UserRole.ADMIN);
  reported = await createUser('reported', UserRole.MEMBER);
  memberToken = tokenFor(member);
  adminToken = tokenFor(admin);
  reportedToken = tokenFor(reported);

  const profile = AppDataSource.getRepository(AdvisorProfile).create({
    userId: advisor.id,
    headline: 'Test advisor',
    bio: 'Testing reviews',
    expertiseTags: ['budgeting'],
    isOpenForWork: true,
    ratingAvg: '0.00',
    ratingCount: 0,
  });
  await AppDataSource.getRepository(AdvisorProfile).save(profile);

  service = AppDataSource.getRepository(Service).create({
    advisorId: advisor.id,
    title: 'Reviewable service',
    description: 'Created for the M9 integration proof.',
    pricingType: ServicePricingType.ONE_TIME,
    amount: '100.00',
    interval: null,
    isActive: true,
  });
  await AppDataSource.getRepository(Service).save(service);

  engagement = AppDataSource.getRepository(Engagement).create({
    memberId: member.id,
    advisorId: advisor.id,
    serviceId: service.id,
    status: EngagementStatus.ENDED,
    startedAt: new Date(Date.now() - 60_000),
    endedAt: new Date(),
  });
  await AppDataSource.getRepository(Engagement).save(engagement);

  const payment = AppDataSource.getRepository(Payment).create({
    engagementId: engagement.id,
    memberId: member.id,
    advisorId: advisor.id,
    amount: '100.00',
    type: PaymentType.ONE_TIME,
    status: PaymentStatus.SIMULATED_PAID,
    nextChargeAt: null,
    paidAt: new Date(),
  });
  await AppDataSource.getRepository(Payment).save(payment);
});

afterAll(async () => {
  if (systemCategoryId) {
    await AppDataSource.getRepository(Category).delete({ id: systemCategoryId });
  }
  await AppDataSource.getRepository(Review).delete({ engagementId: engagement.id });
  await AppDataSource.getRepository(Report).delete({ reporterId: member.id });
  await AppDataSource.getRepository(Payment).delete({ engagementId: engagement.id });
  await AppDataSource.getRepository(Engagement).delete({ id: engagement.id });
  await AppDataSource.getRepository(Service).delete({ id: service.id });
  await AppDataSource.getRepository(AdvisorProfile).delete({ userId: advisor.id });
  for (const id of createdUserIds) await AppDataSource.getRepository(User).delete({ id });
  await AppDataSource.destroy();
});

describe('M9 trust, profile, moderation, and aggregate-only admin operations', () => {
  it('updates the own profile and changes the password without exposing the hash', async () => {
    const profile = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ fullName: 'Updated Member', baseCurrency: 'usd' });
    expect(profile.status).toBe(200);
    expect(profile.body.data.fullName).toBe('Updated Member');
    expect(profile.body.data.baseCurrency).toBe('USD');
    expect(profile.body.data).not.toHaveProperty('passwordHash');

    const changed = await request(app)
      .patch('/api/users/me/password')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ currentPassword: originalPassword, newPassword });
    expect(changed.status).toBe(200);

    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .send({ email: member.email, password: originalPassword })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .send({ email: member.email, password: newPassword })
      ).status,
    ).toBe(200);
  });

  it('creates one eligible review and atomically updates the advisor average', async () => {
    const review = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ engagementId: engagement.id, rating: 5, comment: 'Excellent guidance.' });
    expect(review.status).toBe(201);
    expect(review.body.data.rating).toBe(5);

    const duplicate = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ engagementId: engagement.id, rating: 4 });
    expect(duplicate.status).toBe(409);

    const profile = await AppDataSource.getRepository(AdvisorProfile).findOneByOrFail({
      userId: advisor.id,
    });
    expect(profile.ratingAvg).toBe('5.00');
    expect(profile.ratingCount).toBe(1);

    const publicList = await request(app)
      .get(`/api/reviews/advisor/${advisor.id}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(publicList.status).toBe(200);
    expect(publicList.body.total).toBe(1);
    expect(publicList.body.data[0].member).not.toHaveProperty('email');

    const publicProfile = await request(app)
      .get(`/api/advisors/${advisor.id}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body.data.reviews).toHaveLength(1);
    expect(publicProfile.body.data.reviews[0].engagementId).toBe(engagement.id);
    expect(publicProfile.body.data.reviews[0].member).not.toHaveProperty('email');
    expect(publicProfile.body.data.reviews[0].member).not.toHaveProperty('passwordHash');
  });

  it('enforces the admin moderation boundary and applies suspension on the next request', async () => {
    const created = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        reportedUserId: reported.id,
        reason: 'OTHER',
        description: 'A moderation integration test.',
      });
    expect(created.status).toBe(201);
    const reportId = created.body.data.id as string;

    const memberQueue = await request(app)
      .get('/api/reports')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberQueue.status).toBe(403);

    const queue = await request(app)
      .get('/api/reports?status=OPEN')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(queue.status).toBe(200);
    expect(queue.body.data.some((item: { id: string }) => item.id === reportId)).toBe(true);

    const resolved = await request(app)
      .patch(`/api/reports/${reportId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'RESOLVED',
        adminNote: 'Confirmed in integration test.',
        suspendUser: true,
      });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe('RESOLVED');
    expect(resolved.body.data.adminNote).toBe('Confirmed in integration test.');

    const afterSuspension = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reportedToken}`);
    expect(afterSuspension.status).toBe(401);

    const terminalRetry = await request(app)
      .patch(`/api/reports/${reportId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DISMISSED' });
    expect(terminalRetry.status).toBe(409);
  });

  it('manages users/system categories and returns aggregates without private finance rows', async () => {
    const users = await request(app)
      .get(`/api/admin/users?q=${encodeURIComponent(reported.email)}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(users.status).toBe(200);
    expect(users.body.data).toHaveLength(1);
    expect(users.body.data[0]).not.toHaveProperty('passwordHash');

    const reactivated = await request(app)
      .patch(`/api/admin/users/${reported.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE' });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.data.status).toBe('ACTIVE');
    expect(
      (await request(app).get('/api/auth/me').set('Authorization', `Bearer ${reportedToken}`))
        .status,
    ).toBe(200);

    const category = await request(app)
      .post('/api/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `M9 System ${marker}`, kind: 'EXPENSE' });
    expect(category.status).toBe(201);
    systemCategoryId = category.body.data.id;

    const renamed = await request(app)
      .patch(`/api/admin/categories/${systemCategoryId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `M9 Renamed ${marker}` });
    expect(renamed.status).toBe(200);

    const insights = await request(app)
      .get('/api/admin/insights')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(insights.status).toBe(200);
    expect(insights.body.data).toEqual(
      expect.objectContaining({
        usersByRole: expect.any(Object),
        activeEngagements: expect.any(Number),
        simulatedGmv: expect.any(String),
        openReports: expect.any(Number),
        ratingDistribution: expect.any(Object),
      }),
    );
    expect(insights.body.data).not.toHaveProperty('transactions');
    expect(insights.body.data).not.toHaveProperty('wallets');

    // There is deliberately no admin god-mode endpoint for a member's raw finances.
    const privateRoute = await request(app)
      .get(`/api/admin/users/${member.id}/transactions`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(privateRoute.status).toBe(404);

    const deleted = await request(app)
      .delete(`/api/admin/categories/${systemCategoryId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleted.status).toBe(200);
    systemCategoryId = undefined;
  });
});

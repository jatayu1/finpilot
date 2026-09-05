import 'reflect-metadata';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { AdvisorApplication } from '../src/entities/AdvisorApplication';
import { AdvisorProfile } from '../src/entities/AdvisorProfile';
import { Engagement, EngagementStatus } from '../src/entities/Engagement';
import { Payment, PaymentStatus } from '../src/entities/Payment';
import { Recommendation, RecommendationStatus } from '../src/entities/Recommendation';
import { Service } from '../src/entities/Service';
import { User, UserRole, UserStatus } from '../src/entities/User';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'Test1234';

let applicant!: User;
let member!: User;
let secondMember!: User;
let admin!: User;
let applicantToken = '';
let memberToken = '';
let secondMemberToken = '';
let adminToken = '';
let applicationId = '';
let serviceId = '';
let engagementId = '';
let recommendationId = '';

async function createUser(label: string, role: UserRole): Promise<User> {
  const repository = AppDataSource.getRepository(User);
  return repository.save(
    repository.create({
      email: `marketplace-${label}-${marker}@test.local`,
      passwordHash: await bcrypt.hash(password, env.bcryptRounds),
      fullName: `Marketplace ${label}`,
      role,
      status: UserStatus.ACTIVE,
    }),
  );
}

function tokenFor(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' });
}

beforeAll(async () => {
  await AppDataSource.initialize();
  applicant = await createUser('applicant', UserRole.MEMBER);
  member = await createUser('member', UserRole.MEMBER);
  secondMember = await createUser('second-member', UserRole.MEMBER);
  admin = await createUser('admin', UserRole.ADMIN);

  applicantToken = tokenFor(applicant);
  memberToken = tokenFor(member);
  secondMemberToken = tokenFor(secondMember);
  adminToken = tokenFor(admin);
});

afterAll(async () => {
  if (!AppDataSource.isInitialized) return;

  const userIds = [applicant.id, member.id, secondMember.id, admin.id];
  await AppDataSource.getRepository(Recommendation)
    .createQueryBuilder()
    .delete()
    .where('"advisorId" IN (:...userIds) OR "memberId" IN (:...userIds)', { userIds })
    .execute();
  await AppDataSource.getRepository(Payment)
    .createQueryBuilder()
    .delete()
    .where('"advisorId" IN (:...userIds) OR "memberId" IN (:...userIds)', { userIds })
    .execute();
  await AppDataSource.getRepository(Engagement)
    .createQueryBuilder()
    .delete()
    .where('"advisorId" IN (:...userIds) OR "memberId" IN (:...userIds)', { userIds })
    .execute();
  await AppDataSource.getRepository(Service).delete({ advisorId: applicant.id });
  await AppDataSource.getRepository(AdvisorProfile).delete({ userId: applicant.id });
  await AppDataSource.getRepository(AdvisorApplication).delete([
    { userId: applicant.id },
    { userId: member.id },
  ]);
  await AppDataSource.getRepository(User).delete(userIds);
  await AppDataSource.destroy();
});

describe('M5-M8 marketplace plan acceptance flow', () => {
  it('applies, prevents a second pending application, and approves atomically', async () => {
    const application = await request(app)
      .post('/api/advisor-applications')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ pitch: 'I provide practical budgeting and cashflow coaching.' });
    expect(application.status).toBe(201);
    expect(application.body.data.status).toBe('PENDING');
    applicationId = application.body.data.id as string;

    const duplicate = await request(app)
      .post('/api/advisor-applications')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ pitch: 'This second pending application must be rejected safely.' });
    expect(duplicate.status).toBe(409);

    const queue = await request(app)
      .get('/api/advisor-applications?status=PENDING')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(queue.status).toBe(200);
    expect(queue.body.data.some((item: { id: string }) => item.id === applicationId)).toBe(true);

    const approved = await request(app)
      .patch(`/api/advisor-applications/${applicationId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED' });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('APPROVED');

    // The original MEMBER token is intentionally reused. authenticate must trust the fresh DB row.
    const refreshed = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.role).toBe('ADVISOR');
    expect(refreshed.body.data.hasAdvisorProfile).toBe(true);
  });

  it('publishes a profile/service and supports combined advisor discovery filters', async () => {
    const profile = await request(app)
      .put('/api/advisor/profile')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({
        headline: 'Cashflow and budgeting coach',
        bio: 'Practical help for monthly budgets and savings goals.',
        expertiseTags: ['budgeting', 'saving'],
      });
    expect(profile.status).toBe(200);

    const availability = await request(app)
      .patch('/api/advisor/profile/availability')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ isOpenForWork: true });
    expect(availability.status).toBe(200);
    expect(availability.body.data.isOpenForWork).toBe(true);

    const service = await request(app)
      .post('/api/advisor/services')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({
        title: 'Budget reset',
        description: 'A one-time review of spending, budgets, and goals.',
        pricingType: 'ONE_TIME',
        amount: '750.00',
      });
    expect(service.status).toBe(201);
    serviceId = service.body.data.id as string;

    const discovery = await request(app)
      .get(
        '/api/advisors?q=cashflow&expertise=budgeting&openForWork=true&minRating=0&sort=rating%3Adesc&page=1&pageSize=5',
      )
      .set('Authorization', `Bearer ${memberToken}`);
    expect(discovery.status).toBe(200);
    expect(
      discovery.body.data.some((item: { userId: string }) => item.userId === applicant.id),
    ).toBe(true);

    const publicProfile = await request(app)
      .get(`/api/advisors/${applicant.id}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body.data.services).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: serviceId, isActive: true })]),
    );

    const unavailable = await request(app)
      .patch('/api/advisor/profile/availability')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ isOpenForWork: false });
    expect(unavailable.status).toBe(200);
    const hidden = await request(app)
      .get('/api/advisors?expertise=budgeting&openForWork=true')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(hidden.status).toBe(200);
    expect(hidden.body.data.some((item: { userId: string }) => item.userId === applicant.id)).toBe(
      false,
    );
    await request(app)
      .patch('/api/advisor/profile/availability')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ isOpenForWork: true })
      .expect(200);

    const edited = await request(app)
      .patch(`/api/advisor/services/${serviceId}`)
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ title: 'Complete budget reset' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.title).toBe('Complete budget reset');

    await request(app)
      .delete(`/api/advisor/services/${serviceId}`)
      .set('Authorization', `Bearer ${applicantToken}`)
      .expect(200);
    const afterRetire = await request(app)
      .get(`/api/advisors/${applicant.id}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(afterRetire.body.data.services).toHaveLength(0);

    // Reactivate the same row so later hire-flow acceptance can purchase it.
    await request(app)
      .patch(`/api/advisor/services/${serviceId}`)
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ isActive: true })
      .expect(200);
  });

  it('rejects an application, permits re-apply, and protects the admin queue', async () => {
    const application = await request(app)
      .post('/api/advisor-applications')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ pitch: 'I am applying so the rejection and re-apply path can be verified.' });
    expect(application.status).toBe(201);

    const forbiddenList = await request(app)
      .get('/api/advisor-applications')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(forbiddenList.status).toBe(403);
    const forbiddenDecision = await request(app)
      .patch(`/api/advisor-applications/${application.body.data.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'REJECTED' });
    expect(forbiddenDecision.status).toBe(403);

    const rejected = await request(app)
      .patch(`/api/advisor-applications/${application.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REJECTED' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe('REJECTED');

    const reapplied = await request(app)
      .post('/api/advisor-applications')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ pitch: 'This is a valid new application after the previous rejection.' });
    expect(reapplied.status).toBe(201);
    expect(reapplied.body.data.status).toBe('PENDING');
  });

  it('hires once, accepts, grants scoped reads, and completes a recommendation', async () => {
    const hired = await request(app)
      .post('/api/engagements')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ advisorId: applicant.id, serviceId });
    expect(hired.status).toBe(201);
    expect(hired.body.data.status).toBe(EngagementStatus.REQUESTED);
    engagementId = hired.body.data.id as string;

    const paymentRows = await AppDataSource.getRepository(Payment).find({
      where: { engagementId },
    });
    expect(paymentRows).toHaveLength(1);
    expect(paymentRows[0].status).toBe(PaymentStatus.SIMULATED_PAID);

    const duplicate = await request(app)
      .post('/api/engagements')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ advisorId: applicant.id, serviceId });
    expect(duplicate.status).toBe(409);

    const accepted = await request(app)
      .patch(`/api/engagements/${engagementId}/accept`)
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.status).toBe(EngagementStatus.ACTIVE);

    const clients = await request(app)
      .get('/api/advisor/members')
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(clients.status).toBe(200);
    expect(
      clients.body.data.some((item: { member: { id: string } }) => item.member.id === member.id),
    ).toBe(true);

    const recommendation = await request(app)
      .post('/api/recommendations')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({
        engagementId,
        title: 'Review discretionary spending',
        body: 'Compare this month with the budget and choose one saving action.',
        topic: 'BUDGET',
      });
    expect(recommendation.status).toBe(201);
    recommendationId = recommendation.body.data.id as string;

    const unrelatedUpdate = await request(app)
      .patch(`/api/recommendations/${recommendationId}`)
      .set('Authorization', `Bearer ${secondMemberToken}`)
      .send({ status: RecommendationStatus.COMPLETED });
    expect([403, 404]).toContain(unrelatedUpdate.status);

    const completed = await request(app)
      .patch(`/api/recommendations/${recommendationId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: RecommendationStatus.COMPLETED });
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe(RecommendationStatus.COMPLETED);

    const received = await request(app)
      .get(`/api/recommendations?engagementId=${engagementId}&direction=RECEIVED`)
      .set('Authorization', `Bearer ${memberToken}`);
    const sent = await request(app)
      .get(`/api/recommendations?engagementId=${engagementId}&direction=SENT`)
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(received.status).toBe(200);
    expect(sent.status).toBe(200);
    expect(received.body.data[0].status).toBe(RecommendationStatus.COMPLETED);
    expect(sent.body.data[0].status).toBe(RecommendationStatus.COMPLETED);
  });

  it('allows one concurrent hire and refunds its one payment when rejected', async () => {
    const attempts = await Promise.all([
      request(app)
        .post('/api/engagements')
        .set('Authorization', `Bearer ${secondMemberToken}`)
        .send({ advisorId: applicant.id, serviceId }),
      request(app)
        .post('/api/engagements')
        .set('Authorization', `Bearer ${secondMemberToken}`)
        .send({ advisorId: applicant.id, serviceId }),
    ]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
    const hired = attempts.find(({ status }) => status === 201)!;
    const rejectedEngagementId = hired.body.data.id as string;

    const beforeReject = await AppDataSource.getRepository(Payment).find({
      where: { engagementId: rejectedEngagementId },
    });
    expect(beforeReject).toHaveLength(1);

    const rejected = await request(app)
      .patch(`/api/engagements/${rejectedEngagementId}/reject`)
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe(EngagementStatus.REJECTED);

    const payments = await AppDataSource.getRepository(Payment).find({
      where: { engagementId: rejectedEngagementId },
    });
    expect(payments).toHaveLength(1);
    expect(payments[0].status).toBe(PaymentStatus.REFUNDED_SIM);

    const recommendation = await request(app)
      .post('/api/recommendations')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({
        engagementId: rejectedEngagementId,
        title: 'Must not be created',
        body: 'A rejected engagement cannot receive a recommendation.',
        topic: 'OTHER',
      });
    expect(recommendation.status).toBe(403);
  });
});

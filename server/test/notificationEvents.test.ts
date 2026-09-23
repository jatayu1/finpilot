import 'reflect-metadata';
import { In } from 'typeorm';
import { AppDataSource } from '../src/config/data-source';
import { AdvisorApplicationStatus } from '../src/entities/AdvisorApplication';
import { AdvisorProfile } from '../src/entities/AdvisorProfile';
import { Engagement, EngagementStatus } from '../src/entities/Engagement';
import { Notification, NotificationKind } from '../src/entities/Notification';
import { Payment, PaymentStatus } from '../src/entities/Payment';
import { Recommendation, RecommendationTopic } from '../src/entities/Recommendation';
import { ReportReason, ReportStatus } from '../src/entities/Report';
import { Service, ServicePricingType } from '../src/entities/Service';
import { User, UserRole, UserStatus } from '../src/entities/User';
import * as applicationService from '../src/services/advisorApplication.service';
import * as engagementService from '../src/services/engagement.service';
import * as notificationService from '../src/services/notification.service';
import * as recommendationService from '../src/services/recommendation.service';
import * as reportService from '../src/services/report.service';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const createdUserIds: string[] = [];
let advisor: User;
let admin: User;
let service: Service;

async function createUser(label: string, role = UserRole.MEMBER): Promise<User> {
  const repository = AppDataSource.getRepository(User);
  const user = await repository.save(
    repository.create({
      email: `notification-events-${label}-${marker}@test.local`,
      passwordHash: 'unused-service-test-password-hash',
      fullName: `Notification events ${label}`,
      role,
      status: UserStatus.ACTIVE,
    }),
  );
  createdUserIds.push(user.id);
  return user;
}

function alertsFor(userId: string, kind: NotificationKind) {
  return AppDataSource.getRepository(Notification).find({
    where: { userId, kind },
    order: { createdAt: 'ASC' },
  });
}

async function requestEngagement(memberId: string) {
  return engagementService.createEngagement(memberId, {
    advisorId: advisor.id,
    serviceId: service.id,
  });
}

beforeAll(async () => {
  await AppDataSource.initialize();
  advisor = await createUser('advisor', UserRole.ADVISOR);
  admin = await createUser('admin', UserRole.ADMIN);
  await AppDataSource.getRepository(AdvisorProfile).save({
    userId: advisor.id,
    headline: 'Notification test advisor',
    bio: 'Disposable notification event test fixture.',
    expertiseTags: ['budgeting'],
    isOpenForWork: true,
    ratingAvg: '0.00',
    ratingCount: 0,
  });
  service = await AppDataSource.getRepository(Service).save({
    advisorId: advisor.id,
    title: 'Notification test service',
    description: 'Disposable event delivery test fixture.',
    pricingType: ServicePricingType.ONE_TIME,
    amount: '100.00',
    interval: null,
    isActive: true,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  if (!AppDataSource.isInitialized) return;
  if (createdUserIds.length) {
    // Remove engagements before users because purchased services have RESTRICT deletion.
    await AppDataSource.getRepository(Engagement).delete({
      advisorId: In(createdUserIds),
    });
    await AppDataSource.getRepository(User).delete(createdUserIds);
  }
  await AppDataSource.destroy();
});

describe('Notifications from committed marketplace actions', () => {
  it('notifies each application applicant once, never the deciding admin', async () => {
    const applicant = await createUser('approved-applicant');
    const rejectedApplicant = await createUser('rejected-applicant');
    const approvedApplication = await applicationService.apply(
      applicant.id,
      'Practical budgeting advice for new clients.',
    );
    const rejectedApplication = await applicationService.apply(
      rejectedApplicant.id,
      'Another disposable application for this test.',
    );
    expect(await alertsFor(applicant.id, NotificationKind.APPLICATION)).toHaveLength(0);

    await applicationService.decide(approvedApplication.id, admin.id, {
      status: AdvisorApplicationStatus.APPROVED,
    });
    await applicationService.decide(rejectedApplication.id, admin.id, {
      status: AdvisorApplicationStatus.REJECTED,
    });
    const approvedAlerts = await alertsFor(applicant.id, NotificationKind.APPLICATION);
    expect(approvedAlerts).toHaveLength(1);
    expect(approvedAlerts[0]).toMatchObject({
      title: 'Advisor application approved',
      link: '/advisor/profile',
      isRead: false,
    });
    const rejectedAlerts = await alertsFor(rejectedApplicant.id, NotificationKind.APPLICATION);
    expect(rejectedAlerts).toHaveLength(1);
    expect(rejectedAlerts[0].link).toBe('/become-advisor');
    expect(await alertsFor(admin.id, NotificationKind.APPLICATION)).toHaveLength(0);

    await expect(
      applicationService.decide(approvedApplication.id, admin.id, {
        status: AdvisorApplicationStatus.APPROVED,
      }),
    ).rejects.toThrow('already been decided');
    expect(await alertsFor(applicant.id, NotificationKind.APPLICATION)).toHaveLength(1);
  });

  it('delivers requests, acceptance, recommendations, and ending to the correct other user', async () => {
    const member = await createUser('engagement-member');
    const outsider = await createUser('engagement-outsider');
    const advisorAlertsBefore = (await alertsFor(advisor.id, NotificationKind.ENGAGEMENT)).length;
    const engagement = await requestEngagement(member.id);
    expect(await alertsFor(member.id, NotificationKind.ENGAGEMENT)).toHaveLength(0);
    const requested = await alertsFor(advisor.id, NotificationKind.ENGAGEMENT);
    expect(requested).toHaveLength(advisorAlertsBefore + 1);
    expect(requested[requested.length - 1].link).toBe('/advisor/requests');

    await expect(requestEngagement(member.id)).rejects.toThrow('already exists');
    await expect(engagementService.acceptEngagement(engagement.id, outsider.id)).rejects.toThrow(
      'not found',
    );
    expect(await alertsFor(advisor.id, NotificationKind.ENGAGEMENT)).toHaveLength(
      advisorAlertsBefore + 1,
    );

    await engagementService.acceptEngagement(engagement.id, advisor.id);
    const accepted = await alertsFor(member.id, NotificationKind.ENGAGEMENT);
    expect(accepted).toHaveLength(1);
    expect(accepted[0]).toMatchObject({
      title: 'Your advisor accepted your request',
      link: '/engagements',
    });
    await expect(engagementService.acceptEngagement(engagement.id, advisor.id)).rejects.toThrow(
      'Only a requested',
    );
    expect(await alertsFor(member.id, NotificationKind.ENGAGEMENT)).toHaveLength(1);

    const recommendation = {
      engagementId: engagement.id,
      title: 'Review your grocery budget',
      body: 'Private detailed advice remains on the recommendation itself.',
      topic: RecommendationTopic.BUDGET,
    };
    await expect(
      recommendationService.createRecommendation(outsider.id, recommendation),
    ).rejects.toThrow('Only this engagement');
    expect(await alertsFor(member.id, NotificationKind.RECOMMENDATION)).toHaveLength(0);
    await recommendationService.createRecommendation(advisor.id, recommendation);
    const recommendationAlerts = await alertsFor(member.id, NotificationKind.RECOMMENDATION);
    expect(recommendationAlerts).toHaveLength(1);
    expect(recommendationAlerts[0]).toMatchObject({
      title: 'New advisor recommendation',
      link: '/engagements',
      isRead: false,
    });
    expect(recommendationAlerts[0].body).toContain(recommendation.title);
    expect(recommendationAlerts[0].body).not.toContain(recommendation.body);
    expect(await alertsFor(outsider.id, NotificationKind.RECOMMENDATION)).toHaveLength(0);

    await engagementService.endEngagement(engagement.id, member.id);
    const ended = await alertsFor(advisor.id, NotificationKind.ENGAGEMENT);
    expect(ended).toHaveLength(advisorAlertsBefore + 2);
    expect(ended[ended.length - 1].title).toBe('Engagement ended');
    expect(await alertsFor(member.id, NotificationKind.ENGAGEMENT)).toHaveLength(1);
  });

  it('notifies declined and cancelled requests without changing simulated refund behavior', async () => {
    const member = await createUser('declined-member');
    const rejectedEngagement = await requestEngagement(member.id);
    await engagementService.rejectEngagement(rejectedEngagement.id, advisor.id);
    let memberAlerts = await alertsFor(member.id, NotificationKind.ENGAGEMENT);
    expect(memberAlerts).toHaveLength(1);
    expect(memberAlerts[0].title).toBe('Your engagement request was declined');
    expect(
      await AppDataSource.getRepository(Payment).findOneByOrFail({
        engagementId: rejectedEngagement.id,
      }),
    ).toMatchObject({ status: PaymentStatus.REFUNDED_SIM });

    const cancelledEngagement = await requestEngagement(member.id);
    await engagementService.endEngagement(cancelledEngagement.id, advisor.id);
    memberAlerts = await alertsFor(member.id, NotificationKind.ENGAGEMENT);
    expect(memberAlerts).toHaveLength(2);
    expect(memberAlerts[1].title).toBe('Engagement request cancelled');
    expect(
      await AppDataSource.getRepository(Payment).findOneByOrFail({
        engagementId: cancelledEngagement.id,
      }),
    ).toMatchObject({ status: PaymentStatus.REFUNDED_SIM });
  });

  it('notifies both report participants only on terminal review without leaking private details', async () => {
    const reporter = await createUser('private-reporter');
    const reported = await createUser('reported-account');
    const description = 'PRIVATE complaint detail that must not be copied to notifications.';
    const adminNote = 'PRIVATE administrator-only investigation note.';
    const report = await reportService.createReport(reporter.id, {
      reportedUserId: reported.id,
      reason: ReportReason.OTHER,
      description,
    });
    await reportService.resolveReport(admin.id, report.id, {
      status: ReportStatus.INVESTIGATING,
      adminNote,
    });
    expect(await alertsFor(reporter.id, NotificationKind.REPORT)).toHaveLength(0);
    expect(await alertsFor(reported.id, NotificationKind.REPORT)).toHaveLength(0);

    await reportService.resolveReport(admin.id, report.id, {
      status: ReportStatus.RESOLVED,
      adminNote,
    });
    const reporterAlerts = await alertsFor(reporter.id, NotificationKind.REPORT);
    const reportedAlerts = await alertsFor(reported.id, NotificationKind.REPORT);
    expect(reporterAlerts).toHaveLength(1);
    expect(reportedAlerts).toHaveLength(1);
    expect(reporterAlerts[0].title).toBe('Your report was resolved');
    for (const alert of [...reporterAlerts, ...reportedAlerts]) {
      expect(alert.link).toBe('/notifications');
      const text = `${alert.title} ${alert.body}`;
      expect(text).not.toContain(description);
      expect(text).not.toContain(adminNote);
      expect(text).not.toContain(reporter.fullName);
      expect(text).not.toContain(reporter.email);
    }
    await expect(
      reportService.resolveReport(admin.id, report.id, { status: ReportStatus.DISMISSED }),
    ).rejects.toThrow('terminal status');
    expect(await alertsFor(reporter.id, NotificationKind.REPORT)).toHaveLength(1);
    expect(await alertsFor(reported.id, NotificationKind.REPORT)).toHaveLength(1);

    const secondReport = await reportService.createReport(reporter.id, {
      reportedUserId: reported.id,
      reason: ReportReason.OTHER,
      description,
    });
    await reportService.resolveReport(admin.id, secondReport.id, {
      status: ReportStatus.DISMISSED,
    });
    expect(await alertsFor(reporter.id, NotificationKind.REPORT)).toHaveLength(2);
    expect(await alertsFor(reported.id, NotificationKind.REPORT)).toHaveLength(2);
  });

  it('resolves opposing reports with suspension concurrently without recipient-lock deadlocks', async () => {
    const firstUser = await createUser('opposing-first');
    const secondUser = await createUser('opposing-second');
    const firstReport = await reportService.createReport(firstUser.id, {
      reportedUserId: secondUser.id,
      reason: ReportReason.OTHER,
      description: 'First disposable opposing report.',
    });
    const secondReport = await reportService.createReport(secondUser.id, {
      reportedUserId: firstUser.id,
      reason: ReportReason.OTHER,
      description: 'Second disposable opposing report.',
    });

    // Hold both commands just before their first notification INSERT. Each has already locked
    // and suspended its reported user, so this deterministically exercises the opposite user's
    // FK KEY SHARE lock rather than relying on lucky timing between two short transactions.
    let releaseNotifications!: () => void;
    const bothReady = new Promise<void>((resolve) => {
      releaseNotifications = resolve;
    });
    const readyRecipients = new Set<string>();
    const originalNotify = notificationService.notify;
    jest.spyOn(notificationService, 'notify').mockImplementation(async (...args) => {
      if (
        args[1] === NotificationKind.REPORT &&
        (args[0] === firstUser.id || args[0] === secondUser.id)
      ) {
        readyRecipients.add(args[0]);
        if (readyRecipients.size === 2) releaseNotifications();
        await bothReady;
      }
      await originalNotify(...args);
    });

    const results = await Promise.allSettled([
      reportService.resolveReport(admin.id, firstReport.id, {
        status: ReportStatus.RESOLVED,
        suspendUser: true,
      }),
      reportService.resolveReport(admin.id, secondReport.id, {
        status: ReportStatus.RESOLVED,
        suspendUser: true,
      }),
    ]);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
    for (const user of [firstUser, secondUser]) {
      expect(
        await AppDataSource.getRepository(User).findOneByOrFail({ id: user.id }),
      ).toMatchObject({ status: UserStatus.SUSPENDED });
      expect(await alertsFor(user.id, NotificationKind.REPORT)).toHaveLength(2);
    }
  });

  it('rolls back the saved recommendation and saved alert together when the transaction fails', async () => {
    const member = await createUser('rollback-member');
    const engagement = await requestEngagement(member.id);
    await engagementService.acceptEngagement(engagement.id, advisor.id);
    const originalNotify = notificationService.notify;
    jest.spyOn(notificationService, 'notify').mockImplementationOnce(async (...args) => {
      await originalNotify(...args);
      throw new Error('Forced failure after notification insertion');
    });
    await expect(
      recommendationService.createRecommendation(advisor.id, {
        engagementId: engagement.id,
        title: 'This recommendation must roll back',
        body: 'No phantom recommendation or notification should remain.',
        topic: RecommendationTopic.OTHER,
      }),
    ).rejects.toThrow('Forced failure');
    expect(await alertsFor(member.id, NotificationKind.RECOMMENDATION)).toHaveLength(0);
    expect(
      await AppDataSource.getRepository(Recommendation).countBy({ engagementId: engagement.id }),
    ).toBe(0);
    expect(
      await AppDataSource.getRepository(Engagement).findOneByOrFail({ id: engagement.id }),
    ).toMatchObject({ status: EngagementStatus.ACTIVE });
  });
});

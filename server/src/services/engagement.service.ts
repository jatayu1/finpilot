import { Brackets, EntityManager, In } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../common/AppError';
import {
  CreateEngagementDto,
  EngagementPerspective,
  ListEngagementsQueryDto,
} from '../dto/engagement.dto';
import { AdvisorProfile } from '../entities/AdvisorProfile';
import { Engagement, EngagementStatus } from '../entities/Engagement';
import { Payment } from '../entities/Payment';
import { Review } from '../entities/Review';
import { Service } from '../entities/Service';
import { User, UserRole, UserStatus } from '../entities/User';
import { NotificationKind } from '../entities/Notification';
import { simulatedPaymentService } from './payment.service';
import { notify } from './notification.service';

const engagementRepo = () => AppDataSource.getRepository(Engagement);

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code === '23505' || candidate.driverError?.code === '23505';
}

/** The one service-level Layer-3 gate for every advisor-to-member operation. */
export async function assertActiveEngagement(
  advisorId: string,
  memberId: string,
  manager?: EntityManager,
): Promise<Engagement> {
  const repository = manager ? manager.getRepository(Engagement) : engagementRepo();
  const engagement = await repository.findOne({
    where: { advisorId, memberId, status: EngagementStatus.ACTIVE },
  });
  if (!engagement) {
    throw new ForbiddenError('An active engagement is required to access this member.');
  }
  return engagement;
}

export interface PublicEngagement {
  id: string;
  memberId: string;
  advisorId: string;
  serviceId: string;
  status: EngagementStatus;
  startedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  perspective: 'CLIENT' | 'PROVIDER';
  member?: { id: string; fullName: string; avatarUrl: string | null };
  advisor?: { id: string; fullName: string; avatarUrl: string | null };
  service?: Service;
  payment?: { id: string; amount: string; status: string; type: string } | null;
  hasReview: boolean;
}

function toPublic(
  engagement: Engagement,
  callerId: string,
  payment?: Payment | null,
  hasReview = false,
): PublicEngagement {
  return {
    id: engagement.id,
    memberId: engagement.memberId,
    advisorId: engagement.advisorId,
    serviceId: engagement.serviceId,
    status: engagement.status,
    startedAt: engagement.startedAt,
    endedAt: engagement.endedAt,
    createdAt: engagement.createdAt,
    updatedAt: engagement.updatedAt,
    perspective: engagement.advisorId === callerId ? 'PROVIDER' : 'CLIENT',
    member: engagement.member
      ? {
          id: engagement.member.id,
          fullName: engagement.member.fullName,
          avatarUrl: engagement.member.avatarUrl,
        }
      : undefined,
    advisor: engagement.advisor
      ? {
          id: engagement.advisor.id,
          fullName: engagement.advisor.fullName,
          avatarUrl: engagement.advisor.avatarUrl,
        }
      : undefined,
    service: engagement.service,
    payment: payment
      ? { id: payment.id, amount: payment.amount, status: payment.status, type: payment.type }
      : null,
    hasReview,
  };
}

export async function createEngagement(
  memberId: string,
  dto: CreateEngagementDto,
): Promise<PublicEngagement> {
  if (memberId === dto.advisorId) throw new ValidationError('You cannot hire yourself.');

  try {
    const engagementId = await AppDataSource.transaction(async (manager) => {
      const advisor = await manager.findOne(User, { where: { id: dto.advisorId } });
      if (!advisor || advisor.role !== UserRole.ADVISOR || advisor.status !== UserStatus.ACTIVE) {
        throw new NotFoundError('Advisor not found.');
      }
      const profile = await manager.findOne(AdvisorProfile, {
        where: { userId: dto.advisorId },
      });
      if (!profile || !profile.isOpenForWork) {
        throw new ConflictError('This advisor is not currently open for work.');
      }
      const service = await manager.findOne(Service, {
        where: { id: dto.serviceId, advisorId: dto.advisorId, isActive: true },
      });
      if (!service) throw new NotFoundError('Active advisor service not found.');

      const existing = await manager.findOne(Engagement, {
        where: {
          memberId,
          advisorId: dto.advisorId,
          status: In([EngagementStatus.REQUESTED, EngagementStatus.ACTIVE]),
        },
      });
      if (existing) throw new ConflictError('An open engagement already exists with this advisor.');

      const engagement = manager.create(Engagement, {
        memberId,
        advisorId: dto.advisorId,
        serviceId: service.id,
        status: EngagementStatus.REQUESTED,
        startedAt: null,
        endedAt: null,
      });
      await manager.save(Engagement, engagement);

      await simulatedPaymentService.charge(manager, {
        memberId,
        advisorId: dto.advisorId,
        engagementId: engagement.id,
        amount: service.amount,
        type: service.pricingType,
      });
      await notify(
        engagement.advisorId,
        NotificationKind.ENGAGEMENT,
        'New engagement request',
        `A client requested "${service.title}". Review the request to accept or decline it.`,
        '/advisor/requests',
        { manager, dedupKey: `engagement:${engagement.id}:${engagement.status}` },
      );
      return engagement.id;
    });
    return getEngagement(engagementId, memberId);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('An open engagement already exists with this advisor.');
    }
    throw error;
  }
}

function participantBuilder() {
  return engagementRepo()
    .createQueryBuilder('engagement')
    .innerJoinAndSelect('engagement.member', 'member')
    .innerJoinAndSelect('engagement.advisor', 'advisor')
    .innerJoinAndSelect('engagement.service', 'service');
}

export async function listEngagements(userId: string, query: ListEngagementsQueryDto) {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  const builder = participantBuilder();

  if (query.perspective === EngagementPerspective.CLIENT) {
    builder.where('engagement.memberId = :userId', { userId });
  } else if (query.perspective === EngagementPerspective.PROVIDER) {
    builder.where('engagement.advisorId = :userId', { userId });
  } else {
    builder.where(
      new Brackets((where) => {
        where
          .where('engagement.memberId = :userId', { userId })
          .orWhere('engagement.advisorId = :userId', { userId });
      }),
    );
  }
  if (query.status) builder.andWhere('engagement.status = :status', { status: query.status });
  builder
    .orderBy('engagement.createdAt', 'DESC')
    .addOrderBy('engagement.id', 'ASC')
    .skip((page - 1) * pageSize)
    .take(pageSize);

  const [engagements, total] = await builder.getManyAndCount();
  const engagementIds = engagements.map((item) => item.id);
  const [paymentRows, reviewRows]: [Payment[], Review[]] = engagementIds.length
    ? await Promise.all([
        AppDataSource.getRepository(Payment).find({
          where: { engagementId: In(engagementIds) },
        }),
        AppDataSource.getRepository(Review).find({
          where: { engagementId: In(engagementIds) },
        }),
      ])
    : [[], []];
  const payments = new Map(paymentRows.map((payment) => [payment.engagementId, payment]));
  const reviewedEngagements = new Set(reviewRows.map((review) => review.engagementId));
  return {
    rows: engagements.map((item) =>
      toPublic(item, userId, payments.get(item.id), reviewedEngagements.has(item.id)),
    ),
    total,
    page,
    pageSize,
  };
}

export async function getEngagement(id: string, userId: string): Promise<PublicEngagement> {
  const engagement = await participantBuilder().where('engagement.id = :id', { id }).getOne();
  if (!engagement) throw new NotFoundError('Engagement not found.');
  if (engagement.memberId !== userId && engagement.advisorId !== userId) {
    throw new NotFoundError('Engagement not found.');
  }
  const payment = await AppDataSource.getRepository(Payment).findOne({
    where: { engagementId: id },
  });
  const hasReview = await AppDataSource.getRepository(Review).exists({
    where: { engagementId: id },
  });
  return toPublic(engagement, userId, payment, hasReview);
}

export async function acceptEngagement(id: string, advisorId: string): Promise<PublicEngagement> {
  await AppDataSource.transaction(async (manager) => {
    const engagement = await manager.findOne(Engagement, {
      where: { id, advisorId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!engagement) throw new NotFoundError('Engagement request not found.');
    if (engagement.status !== EngagementStatus.REQUESTED) {
      throw new ConflictError('Only a requested engagement can be accepted.');
    }
    engagement.status = EngagementStatus.ACTIVE;
    engagement.startedAt = new Date();
    await manager.save(Engagement, engagement);
    await notify(
      engagement.memberId,
      NotificationKind.ENGAGEMENT,
      'Your advisor accepted your request',
      'Your engagement is now active. Your advisor can view the financial information shared through it.',
      '/engagements',
      { manager, dedupKey: `engagement:${engagement.id}:${engagement.status}` },
    );
  });
  return getEngagement(id, advisorId);
}

async function refundForEngagement(manager: EntityManager, engagementId: string): Promise<void> {
  const payment = await manager.findOne(Payment, { where: { engagementId } });
  if (!payment) throw new NotFoundError('Simulated payment not found.');
  await simulatedPaymentService.refund(manager, payment.id);
}

export async function rejectEngagement(id: string, advisorId: string): Promise<PublicEngagement> {
  await AppDataSource.transaction(async (manager) => {
    const engagement = await manager.findOne(Engagement, {
      where: { id, advisorId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!engagement) throw new NotFoundError('Engagement request not found.');
    if (engagement.status !== EngagementStatus.REQUESTED) {
      throw new ConflictError('Only a requested engagement can be rejected.');
    }
    await refundForEngagement(manager, engagement.id);
    engagement.status = EngagementStatus.REJECTED;
    engagement.endedAt = new Date();
    await manager.save(Engagement, engagement);
    await notify(
      engagement.memberId,
      NotificationKind.ENGAGEMENT,
      'Your engagement request was declined',
      'The advisor declined your request. Its simulated payment has been refunded.',
      '/engagements',
      { manager, dedupKey: `engagement:${engagement.id}:${engagement.status}` },
    );
  });
  return getEngagement(id, advisorId);
}

export async function endEngagement(id: string, userId: string): Promise<PublicEngagement> {
  await AppDataSource.transaction(async (manager) => {
    const engagement = await manager.findOne(Engagement, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!engagement) throw new NotFoundError('Engagement not found.');
    if (engagement.memberId !== userId && engagement.advisorId !== userId) {
      throw new ForbiddenError('Only an engagement participant may end it.');
    }
    if (![EngagementStatus.REQUESTED, EngagementStatus.ACTIVE].includes(engagement.status)) {
      throw new ConflictError('This engagement has already ended.');
    }
    const wasRequested = engagement.status === EngagementStatus.REQUESTED;
    if (wasRequested) {
      await refundForEngagement(manager, engagement.id);
    }
    engagement.status = EngagementStatus.ENDED;
    engagement.endedAt = new Date();
    await manager.save(Engagement, engagement);
    await notify(
      userId === engagement.memberId ? engagement.advisorId : engagement.memberId,
      NotificationKind.ENGAGEMENT,
      wasRequested ? 'Engagement request cancelled' : 'Engagement ended',
      wasRequested
        ? 'The other participant cancelled the engagement request. Its simulated payment has been refunded.'
        : 'The other participant ended your engagement. Advisor access through this engagement has stopped.',
      '/engagements',
      { manager, dedupKey: `engagement:${engagement.id}:${engagement.status}` },
    );
  });
  return getEngagement(id, userId);
}

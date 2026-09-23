import { Brackets } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { ConflictError, ForbiddenError, NotFoundError } from '../common/AppError';
import {
  CreateRecommendationDto,
  ListRecommendationsQueryDto,
  RecommendationDirection,
  UpdateRecommendationStatusDto,
} from '../dto/recommendation.dto';
import { Engagement } from '../entities/Engagement';
import { Recommendation, RecommendationStatus } from '../entities/Recommendation';
import { NotificationKind } from '../entities/Notification';
import { assertActiveEngagement } from './engagement.service';
import { notify } from './notification.service';

const recommendationRepo = () => AppDataSource.getRepository(Recommendation);

export async function createRecommendation(
  advisorId: string,
  dto: CreateRecommendationDto,
): Promise<Recommendation> {
  return AppDataSource.transaction(async (manager) => {
    // Locking the engagement serializes this write with endEngagement. It cannot pass an
    // ACTIVE check and then insert after another transaction has already ended the link.
    const engagement = await manager.findOne(Engagement, {
      where: { id: dto.engagementId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!engagement) throw new NotFoundError('Engagement not found.');
    if (engagement.advisorId !== advisorId) {
      throw new ForbiddenError("Only this engagement's advisor may create recommendations.");
    }
    await assertActiveEngagement(advisorId, engagement.memberId, manager);

    const recommendation = manager.create(Recommendation, {
      engagementId: engagement.id,
      advisorId,
      memberId: engagement.memberId,
      title: dto.title.trim(),
      body: dto.body.trim(),
      topic: dto.topic,
      status: RecommendationStatus.OPEN,
    });
    await manager.save(Recommendation, recommendation);
    await notify(
      engagement.memberId,
      NotificationKind.RECOMMENDATION,
      'New advisor recommendation',
      `Your advisor added "${recommendation.title}". Open your engagements to review it.`,
      '/engagements',
      { manager, dedupKey: `recommendation:${recommendation.id}:created` },
    );
    return recommendation;
  });
}

export type DirectedRecommendation = Recommendation & { direction: 'RECEIVED' | 'SENT' };

export async function listRecommendations(
  userId: string,
  query: ListRecommendationsQueryDto,
): Promise<DirectedRecommendation[]> {
  const builder = recommendationRepo().createQueryBuilder('recommendation');
  if (query.direction === RecommendationDirection.RECEIVED) {
    builder.where('recommendation.memberId = :userId', { userId });
  } else if (query.direction === RecommendationDirection.SENT) {
    builder.where('recommendation.advisorId = :userId', { userId });
  } else {
    builder.where(
      new Brackets((where) => {
        where
          .where('recommendation.memberId = :userId', { userId })
          .orWhere('recommendation.advisorId = :userId', { userId });
      }),
    );
  }
  if (query.engagementId) {
    builder.andWhere('recommendation.engagementId = :engagementId', {
      engagementId: query.engagementId,
    });
  }
  if (query.status) builder.andWhere('recommendation.status = :status', { status: query.status });
  const rows = await builder
    .orderBy('recommendation.createdAt', 'DESC')
    .addOrderBy('recommendation.id', 'ASC')
    .getMany();
  return rows.map((row) =>
    Object.assign(row, {
      direction: row.memberId === userId ? ('RECEIVED' as const) : ('SENT' as const),
    }),
  );
}

export async function setStatus(
  memberId: string,
  recommendationId: string,
  dto: UpdateRecommendationStatusDto,
): Promise<Recommendation> {
  return AppDataSource.transaction(async (manager) => {
    const recommendation = await manager.findOne(Recommendation, {
      where: { id: recommendationId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!recommendation) throw new NotFoundError('Recommendation not found.');
    if (recommendation.memberId !== memberId) {
      throw new ForbiddenError('Only the recommendation recipient may update it.');
    }
    if (recommendation.status !== RecommendationStatus.OPEN) {
      throw new ConflictError('This recommendation has already been completed or dismissed.');
    }
    recommendation.status = dto.status;
    return manager.save(Recommendation, recommendation);
  });
}

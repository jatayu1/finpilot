import { AppDataSource } from '../config/data-source';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { CreateReviewDto, ReviewListQueryDto } from '../dto/review.dto';
import { AdvisorProfile } from '../entities/AdvisorProfile';
import { Engagement, EngagementStatus } from '../entities/Engagement';
import { Review } from '../entities/Review';

const reviewRepo = () => AppDataSource.getRepository(Review);

export interface PublicReview {
  id: string;
  engagementId: string;
  memberId: string;
  advisorId: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
  updatedAt: Date;
  member?: { id: string; fullName: string; avatarUrl: string | null };
}

export interface ReviewListResult {
  rows: PublicReview[];
  total: number;
  page: number;
  pageSize: number;
}

export function toPublicReview(review: Review): PublicReview {
  return {
    id: review.id,
    engagementId: review.engagementId,
    memberId: review.memberId,
    advisorId: review.advisorId,
    rating: review.rating,
    comment: review.comment,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
    member: review.member
      ? {
          id: review.member.id,
          fullName: review.member.fullName,
          avatarUrl: review.member.avatarUrl,
        }
      : undefined,
  };
}

function postgresCode(error: unknown): string | undefined {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code ?? candidate.driverError?.code;
}

async function getPublicReview(id: string): Promise<PublicReview> {
  const review = await reviewRepo().findOne({
    where: { id },
    relations: { member: true },
  });
  if (!review) throw new NotFoundError('Review not found.');
  return toPublicReview(review);
}

export async function createReview(memberId: string, dto: CreateReviewDto): Promise<PublicReview> {
  let reviewId: string;
  try {
    reviewId = await AppDataSource.transaction(async (manager) => {
      const engagement = await manager.findOne(Engagement, {
        where: { id: dto.engagementId, memberId },
      });
      // Participant scoping: another member's engagement is indistinguishable from missing.
      if (!engagement) throw new NotFoundError('Engagement not found.');

      const eligibleStatus =
        engagement.status === EngagementStatus.ACTIVE ||
        engagement.status === EngagementStatus.ENDED;
      if (!eligibleStatus || engagement.startedAt === null) {
        throw new ConflictError('This engagement is not eligible for a review.');
      }

      // Serialize all reviews for one advisor through their profile row. This prevents two
      // concurrent reviews from overwriting ratingAvg/ratingCount with stale aggregates.
      const profile = await manager.findOne(AdvisorProfile, {
        where: { userId: engagement.advisorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!profile) throw new NotFoundError('Advisor profile not found.');

      const existing = await manager.findOne(Review, {
        where: { engagementId: engagement.id },
      });
      if (existing) throw new ConflictError('This engagement has already been reviewed.');

      if (!Number.isInteger(dto.rating) || dto.rating < 1 || dto.rating > 5) {
        throw new ValidationError('rating must be an integer between 1 and 5.');
      }
      const review = manager.create(Review, {
        engagementId: engagement.id,
        memberId,
        advisorId: engagement.advisorId,
        rating: dto.rating,
        comment: dto.comment?.trim() || null,
      });
      await manager.save(Review, review);

      const aggregate = await manager
        .getRepository(Review)
        .createQueryBuilder('review')
        .select('COUNT(*)', 'count')
        .addSelect('ROUND(AVG(review.rating)::numeric, 2)', 'average')
        .where('review.advisorId = :advisorId', { advisorId: engagement.advisorId })
        .getRawOne<{ count: string; average: string }>();

      profile.ratingCount = Number(aggregate?.count ?? 0);
      profile.ratingAvg = aggregate?.average ?? '0.00';
      await manager.save(AdvisorProfile, profile);
      return review.id;
    });
  } catch (error) {
    if (postgresCode(error) === '23505') {
      throw new ConflictError('This engagement has already been reviewed.');
    }
    throw error;
  }

  return getPublicReview(reviewId);
}

export async function listAdvisorReviews(
  advisorId: string,
  query: ReviewListQueryDto = new ReviewListQueryDto(),
): Promise<ReviewListResult> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    throw new ValidationError('Invalid pagination values.');
  }

  const profile = await AppDataSource.getRepository(AdvisorProfile).findOne({
    where: { userId: advisorId },
  });
  if (!profile) throw new NotFoundError('Advisor profile not found.');

  const [reviews, total] = await reviewRepo().findAndCount({
    where: { advisorId },
    relations: { member: true },
    order: { createdAt: 'DESC' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { rows: reviews.map(toPublicReview), total, page, pageSize };
}

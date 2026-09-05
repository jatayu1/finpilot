import { EntityManager } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { ConflictError, NotFoundError } from '../common/AppError';
import { AdvisorSort, DiscoverQueryDto, UpdateProfileDto } from '../dto/advisorProfile.dto';
import { AdvisorProfile } from '../entities/AdvisorProfile';
import { Review } from '../entities/Review';
import { Service } from '../entities/Service';
import { UserRole, UserStatus } from '../entities/User';
import { PublicReview, toPublicReview } from './review.service';

const profileRepo = () => AppDataSource.getRepository(AdvisorProfile);

export interface PublicAdvisorProfile {
  id: string;
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  headline: string;
  bio: string;
  expertiseTags: string[];
  isOpenForWork: boolean;
  ratingAvg: string;
  ratingCount: number;
  createdAt: Date;
  updatedAt: Date;
}

function toPublic(profile: AdvisorProfile): PublicAdvisorProfile {
  return {
    id: profile.id,
    userId: profile.userId,
    fullName: profile.user?.fullName ?? '',
    avatarUrl: profile.user?.avatarUrl ?? null,
    headline: profile.headline,
    bio: profile.bio,
    expertiseTags: profile.expertiseTags,
    isOpenForWork: profile.isOpenForWork,
    ratingAvg: profile.ratingAvg,
    ratingCount: profile.ratingCount,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

/** M5 creation seam. Must receive the approval transaction's manager. */
export async function createForUser(
  manager: EntityManager,
  userId: string,
): Promise<AdvisorProfile> {
  const existing = await manager.findOne(AdvisorProfile, { where: { userId } });
  if (existing) throw new ConflictError('This user already has an advisor profile.');

  const profile = manager.create(AdvisorProfile, {
    userId,
    headline: '',
    bio: '',
    expertiseTags: [],
    isOpenForWork: false,
    ratingAvg: '0.00',
    ratingCount: 0,
  });
  return manager.save(AdvisorProfile, profile);
}

async function loadOwn(advisorId: string): Promise<AdvisorProfile> {
  const profile = await profileRepo().findOne({
    where: { userId: advisorId },
    relations: { user: true },
  });
  if (!profile) throw new NotFoundError('Advisor profile not found.');
  return profile;
}

export async function getOwn(advisorId: string): Promise<PublicAdvisorProfile> {
  return toPublic(await loadOwn(advisorId));
}

export async function updateOwn(
  advisorId: string,
  dto: UpdateProfileDto,
): Promise<PublicAdvisorProfile> {
  const result = await profileRepo().update(
    { userId: advisorId },
    {
      headline: dto.headline.trim(),
      bio: dto.bio.trim(),
      expertiseTags: [...new Set(dto.expertiseTags.map((tag) => tag.trim().toLowerCase()))],
    },
  );
  if (result.affected === 0) throw new NotFoundError('Advisor profile not found.');
  return getOwn(advisorId);
}

export async function setAvailability(
  advisorId: string,
  isOpenForWork: boolean,
): Promise<PublicAdvisorProfile> {
  // A column-scoped UPDATE cannot overwrite ratingAvg/ratingCount while a review recomputes them.
  const result = await profileRepo().update({ userId: advisorId }, { isOpenForWork });
  if (result.affected === 0) throw new NotFoundError('Advisor profile not found.');
  return getOwn(advisorId);
}

export interface PublicAdvisorDetail extends PublicAdvisorProfile {
  services: Service[];
  reviews: PublicReview[];
}

export async function getPublic(advisorUserId: string): Promise<PublicAdvisorDetail> {
  const profile = await profileRepo().findOne({
    where: { userId: advisorUserId },
    relations: { user: true },
  });
  if (
    !profile ||
    profile.user.role !== UserRole.ADVISOR ||
    profile.user.status !== UserStatus.ACTIVE
  ) {
    throw new NotFoundError('Advisor not found.');
  }

  const [services, reviews] = await Promise.all([
    AppDataSource.getRepository(Service).find({
      where: { advisorId: advisorUserId, isActive: true },
      order: { createdAt: 'ASC' },
    }),
    AppDataSource.getRepository(Review).find({
      where: { advisorId: advisorUserId },
      relations: { member: true },
      order: { createdAt: 'DESC' },
    }),
  ]);
  return { ...toPublic(profile), services, reviews: reviews.map(toPublicReview) };
}

export interface AdvisorDiscoveryResult {
  rows: PublicAdvisorProfile[];
  total: number;
  page: number;
  pageSize: number;
}

export async function discover(query: DiscoverQueryDto): Promise<AdvisorDiscoveryResult> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  const builder = profileRepo()
    .createQueryBuilder('profile')
    .innerJoinAndSelect('profile.user', 'user')
    .where('user.role = :role', { role: UserRole.ADVISOR })
    .andWhere('user.status = :status', { status: UserStatus.ACTIVE });

  if (query.q) {
    builder.andWhere(
      `(profile.headline ILIKE :q OR profile.bio ILIKE :q OR user.fullName ILIKE :q)`,
      { q: `%${query.q.trim()}%` },
    );
  }
  if (query.expertise) {
    builder.andWhere(':expertise = ANY(profile.expertiseTags)', {
      expertise: query.expertise.trim().toLowerCase(),
    });
  }
  if (query.openForWork !== undefined) {
    builder.andWhere('profile.isOpenForWork = :open', { open: query.openForWork });
  }
  if (query.minRating !== undefined) {
    builder.andWhere('profile.ratingAvg >= :minRating', {
      minRating: query.minRating.toFixed(2),
    });
  }

  switch (query.sort) {
    case AdvisorSort.RATING_ASC:
      builder.orderBy('profile.ratingAvg', 'ASC');
      break;
    case AdvisorSort.NEWEST:
      builder.orderBy('profile.createdAt', 'DESC');
      break;
    case AdvisorSort.RATING_DESC:
    default:
      builder.orderBy('profile.ratingAvg', 'DESC');
      break;
  }
  builder
    .addOrderBy('profile.ratingCount', 'DESC')
    .addOrderBy('profile.id', 'ASC')
    .skip((page - 1) * pageSize)
    .take(pageSize);

  const [profiles, total] = await builder.getManyAndCount();
  return { rows: profiles.map(toPublic), total, page, pageSize };
}

import { AppDataSource } from '../config/data-source';
import { ConflictError, NotFoundError } from '../common/AppError';
import { DecideApplicationDto, ListApplicationsQueryDto } from '../dto/advisorApplication.dto';
import { AdvisorApplication, AdvisorApplicationStatus } from '../entities/AdvisorApplication';
import { AdvisorProfile } from '../entities/AdvisorProfile';
import { User, UserRole } from '../entities/User';
import { NotificationKind } from '../entities/Notification';
import { createForUser } from './advisorProfile.service';
import { notify } from './notification.service';

const applicationRepo = () => AppDataSource.getRepository(AdvisorApplication);

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code === '23505' || candidate.driverError?.code === '23505';
}

export async function apply(userId: string, pitch: string): Promise<AdvisorApplication> {
  const user = await AppDataSource.getRepository(User).findOne({ where: { id: userId } });
  // roleGuard(MEMBER) deliberately expands to all roles; application eligibility does not.
  if (!user || user.role !== UserRole.MEMBER) {
    throw new ConflictError('Only a member who is not already an advisor or admin may apply.');
  }
  if (await AppDataSource.getRepository(AdvisorProfile).findOne({ where: { userId } })) {
    throw new ConflictError('This account already has an advisor profile.');
  }
  if (
    await applicationRepo().findOne({
      where: { userId, status: AdvisorApplicationStatus.PENDING },
    })
  ) {
    throw new ConflictError('You already have a pending advisor application.');
  }

  const application = applicationRepo().create({
    userId,
    pitch: pitch.trim(),
    status: AdvisorApplicationStatus.PENDING,
    reviewedByAdminId: null,
    decidedAt: null,
  });
  try {
    return await applicationRepo().save(application);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('You already have a pending advisor application.');
    }
    throw error;
  }
}

export async function getMine(userId: string): Promise<AdvisorApplication | null> {
  return applicationRepo().findOne({
    where: { userId },
    order: { createdAt: 'DESC' },
  });
}

export async function listForAdmin(query: ListApplicationsQueryDto) {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  const builder = applicationRepo()
    .createQueryBuilder('application')
    .innerJoinAndSelect('application.user', 'user');
  if (query.status) builder.where('application.status = :status', { status: query.status });
  builder
    .orderBy('application.createdAt', 'DESC')
    .addOrderBy('application.id', 'ASC')
    .skip((page - 1) * pageSize)
    .take(pageSize);
  const [rows, total] = await builder.getManyAndCount();
  return {
    rows: rows.map((application) => ({
      id: application.id,
      userId: application.userId,
      pitch: application.pitch,
      status: application.status,
      reviewedByAdminId: application.reviewedByAdminId,
      decidedAt: application.decidedAt,
      createdAt: application.createdAt,
      updatedAt: application.updatedAt,
      applicant: {
        id: application.user.id,
        email: application.user.email,
        fullName: application.user.fullName,
        avatarUrl: application.user.avatarUrl,
        role: application.user.role,
        status: application.user.status,
      },
    })),
    total,
    page,
    pageSize,
  };
}

export async function decide(
  applicationId: string,
  adminId: string,
  dto: DecideApplicationDto,
): Promise<AdvisorApplication> {
  return AppDataSource.transaction(async (manager) => {
    const application = await manager.findOne(AdvisorApplication, {
      where: { id: applicationId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!application) throw new NotFoundError('Advisor application not found.');
    if (application.status !== AdvisorApplicationStatus.PENDING) {
      throw new ConflictError('This advisor application has already been decided.');
    }

    if (dto.status === AdvisorApplicationStatus.APPROVED) {
      const user = await manager.findOne(User, {
        where: { id: application.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundError('Applicant account not found.');
      if (user.role !== UserRole.MEMBER) {
        throw new ConflictError('The applicant is no longer eligible for approval.');
      }

      await createForUser(manager, user.id);
      user.role = UserRole.ADVISOR;
      await manager.save(User, user);
    }

    application.status = dto.status;
    application.reviewedByAdminId = adminId;
    application.decidedAt = new Date();
    await manager.save(AdvisorApplication, application);
    const approved = application.status === AdvisorApplicationStatus.APPROVED;
    await notify(
      application.userId,
      NotificationKind.APPLICATION,
      approved ? 'Advisor application approved' : 'Advisor application not approved',
      approved
        ? 'Your advisor profile is ready. Add your details and services to get started.'
        : 'Your advisor application was not approved. You can review your application and apply again.',
      approved ? '/advisor/profile' : '/become-advisor',
      { manager, dedupKey: `application:${application.id}:${application.status}` },
    );
    return application;
  });
}

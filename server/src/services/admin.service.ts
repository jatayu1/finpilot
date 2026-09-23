import { IsNull } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import {
  CreateSystemCategoryDto,
  ListUsersQueryDto,
  SystemCategoryListQueryDto,
  UpdateSystemCategoryDto,
} from '../dto/admin.dto';
import { Budget } from '../entities/Budget';
import { Category, CategoryKind } from '../entities/Category';
import { Engagement, EngagementStatus } from '../entities/Engagement';
import { MonthlyPlan } from '../entities/MonthlyPlan';
import { Payment, PaymentStatus } from '../entities/Payment';
import { Report, ReportStatus } from '../entities/Report';
import { Review } from '../entities/Review';
import { Transaction } from '../entities/Transaction';
import { User, UserRole, UserStatus } from '../entities/User';

export interface AdminUserSummary {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  baseCurrency: string;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminUserListResult {
  rows: AdminUserSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PublicSystemCategory {
  id: string;
  userId: null;
  name: string;
  kind: CategoryKind;
  isSystem: true;
  createdAt: Date;
  updatedAt: Date;
}

export interface SystemCategoryListResult {
  rows: PublicSystemCategory[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminInsights {
  usersByRole: Record<UserRole, number>;
  activeEngagements: number;
  simulatedGmv: string;
  openReports: number;
  ratingDistribution: Record<string, number>;
}

function toAdminUser(user: User): AdminUserSummary {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: user.status,
    baseCurrency: user.baseCurrency,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function toSystemCategory(category: Category): PublicSystemCategory {
  return {
    id: category.id,
    userId: null,
    name: category.name,
    kind: category.kind,
    isSystem: true,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

function postgresCode(error: unknown): string | undefined {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code ?? candidate.driverError?.code;
}

function assertPagination(page: number, pageSize: number): void {
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    throw new ValidationError('Invalid pagination values.');
  }
}

export async function listUsers(
  query: ListUsersQueryDto = new ListUsersQueryDto(),
): Promise<AdminUserListResult> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  assertPagination(page, pageSize);

  const builder = AppDataSource.getRepository(User).createQueryBuilder('user').where('1 = 1');
  if (query.q?.trim()) {
    builder.andWhere('(user.fullName ILIKE :q OR user.email ILIKE :q)', {
      q: `%${query.q.trim()}%`,
    });
  }
  if (query.role) builder.andWhere('user.role = :role', { role: query.role });
  if (query.status) builder.andWhere('user.status = :status', { status: query.status });

  switch (query.sort) {
    case 'createdAt:asc':
      builder.orderBy('user.createdAt', 'ASC');
      break;
    case 'fullName:asc':
      builder.orderBy('user.fullName', 'ASC');
      break;
    case 'fullName:desc':
      builder.orderBy('user.fullName', 'DESC');
      break;
    default:
      builder.orderBy('user.createdAt', 'DESC');
  }
  builder
    .addOrderBy('user.id', 'ASC')
    .skip((page - 1) * pageSize)
    .take(pageSize);
  const [users, total] = await builder.getManyAndCount();
  return { rows: users.map(toAdminUser), total, page, pageSize };
}

export async function setUserStatus(
  adminId: string,
  userId: string,
  status: UserStatus,
): Promise<AdminUserSummary> {
  if (!Object.values(UserStatus).includes(status)) {
    throw new ValidationError('status must be ACTIVE or SUSPENDED.');
  }
  await AppDataSource.transaction(async (manager) => {
    const user = await manager.findOne(User, {
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) throw new NotFoundError('User not found.');
    if (adminId === userId && status === UserStatus.SUSPENDED) {
      throw new ConflictError('An administrator cannot suspend their own account.');
    }

    if (
      user.role === UserRole.ADMIN &&
      user.status === UserStatus.ACTIVE &&
      status === UserStatus.SUSPENDED
    ) {
      const activeAdmins = await manager.count(User, {
        where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
      });
      if (activeAdmins <= 1) throw new ConflictError('The last active admin cannot be suspended.');
    }

    user.status = status;
    await manager.save(User, user);
  });

  const user = await AppDataSource.getRepository(User).findOne({ where: { id: userId } });
  if (!user) throw new NotFoundError('User not found.');
  return toAdminUser(user);
}

export async function listSystemCategories(
  query: SystemCategoryListQueryDto = new SystemCategoryListQueryDto(),
): Promise<SystemCategoryListResult> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 50;
  assertPagination(page, pageSize);
  const [categories, total] = await AppDataSource.getRepository(Category).findAndCount({
    where: { userId: IsNull() },
    order: { kind: 'ASC', name: 'ASC' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { rows: categories.map(toSystemCategory), total, page, pageSize };
}

async function assertSystemCategoryNameFree(
  name: string,
  kind: CategoryKind,
  exceptId?: string,
): Promise<void> {
  const existing = await AppDataSource.getRepository(Category).findOne({
    where: { userId: IsNull(), name, kind },
  });
  if (existing && existing.id !== exceptId) {
    throw new ConflictError('A system category with this name and kind already exists.');
  }
}

async function loadSystemCategory(id: string): Promise<Category> {
  const category = await AppDataSource.getRepository(Category).findOne({
    where: { id, userId: IsNull() },
  });
  if (!category) throw new NotFoundError('System category not found.');
  return category;
}

export async function createSystemCategory(
  dto: CreateSystemCategoryDto,
): Promise<PublicSystemCategory> {
  const name = dto.name.trim();
  if (!name) throw new ValidationError('Category name is required.');
  await assertSystemCategoryNameFree(name, dto.kind);
  const category = AppDataSource.getRepository(Category).create({
    userId: null,
    name,
    kind: dto.kind,
  });
  try {
    await AppDataSource.getRepository(Category).save(category);
  } catch (error) {
    if (postgresCode(error) === '23505') {
      throw new ConflictError('A system category with this name and kind already exists.');
    }
    throw error;
  }
  return toSystemCategory(category);
}

export async function updateSystemCategory(
  id: string,
  dto: UpdateSystemCategoryDto,
): Promise<PublicSystemCategory> {
  const category = await loadSystemCategory(id);
  const name = dto.name?.trim() ?? category.name;
  const kind = dto.kind ?? category.kind;
  if (!name) throw new ValidationError('Category name cannot be empty.');
  await assertSystemCategoryNameFree(name, kind, category.id);

  if (kind !== category.kind) {
    const [transactionUse, budgetUse, monthlyPlanUse] = await Promise.all([
      AppDataSource.getRepository(Transaction).count({ where: { categoryId: id } }),
      AppDataSource.getRepository(Budget).count({ where: { categoryId: id } }),
      AppDataSource.getRepository(MonthlyPlan).count({ where: { categoryId: id } }),
    ]);
    if (transactionUse > 0 || budgetUse > 0 || monthlyPlanUse > 0) {
      throw new ConflictError('The kind of an in-use system category cannot be changed.');
    }
  }

  category.name = name;
  category.kind = kind;
  try {
    await AppDataSource.getRepository(Category).save(category);
  } catch (error) {
    if (postgresCode(error) === '23505') {
      throw new ConflictError('A system category with this name and kind already exists.');
    }
    throw error;
  }
  return toSystemCategory(category);
}

export async function removeSystemCategory(id: string): Promise<void> {
  // Keep the established not-found response before opening the locking transaction.
  await loadSystemCategory(id);

  await AppDataSource.transaction(async (manager) => {
    // Monthly-plan recording locks Plan before Category. Match that order before the category
    // deletion's SET NULL action touches plans belonging to any member who uses this shared row.
    await manager
      .getRepository(MonthlyPlan)
      .createQueryBuilder('plan')
      .select('plan.id')
      .where('plan.categoryId = :categoryId', { categoryId: id })
      .orderBy('plan.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();

    const category = await manager.findOne(Category, {
      where: { id, userId: IsNull() },
      lock: { mode: 'pessimistic_write' },
    });
    if (!category) throw new NotFoundError('System category not found.');

    const transactionUse = await manager
      .getRepository(Transaction)
      .count({ where: { categoryId: id } });
    const budgetUse = await manager.getRepository(Budget).count({ where: { categoryId: id } });
    if (transactionUse > 0 || budgetUse > 0) {
      throw new ConflictError('This system category is in use and cannot be deleted.');
    }

    try {
      await manager.remove(Category, category);
    } catch (error) {
      if (postgresCode(error) === '23503') {
        throw new ConflictError('This system category is in use and cannot be deleted.');
      }
      throw error;
    }
  });
}

function aggregateMoney(value: string | null | undefined): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value ?? '0');
  if (!match) return '0.00';
  return `${match[1]}.${(match[2] ?? '').padEnd(2, '0').slice(0, 2)}`;
}

/** Aggregate platform operations only. It never selects or returns any member's private ledger rows. */
export async function getInsights(): Promise<AdminInsights> {
  const [roleRows, activeEngagements, gmvRow, openReports, ratingRows] = await Promise.all([
    AppDataSource.getRepository(User)
      .createQueryBuilder('user')
      .select('user.role', 'role')
      .addSelect('COUNT(*)', 'count')
      .groupBy('user.role')
      .getRawMany<{ role: UserRole; count: string }>(),
    AppDataSource.getRepository(Engagement).count({
      where: { status: EngagementStatus.ACTIVE },
    }),
    AppDataSource.getRepository(Payment)
      .createQueryBuilder('payment')
      .select('COALESCE(SUM(payment.amount), 0)', 'total')
      .where('payment.status = :status', { status: PaymentStatus.SIMULATED_PAID })
      .getRawOne<{ total: string }>(),
    AppDataSource.getRepository(Report).count({ where: { status: ReportStatus.OPEN } }),
    AppDataSource.getRepository(Review)
      .createQueryBuilder('review')
      .select('review.rating', 'rating')
      .addSelect('COUNT(*)', 'count')
      .groupBy('review.rating')
      .getRawMany<{ rating: string; count: string }>(),
  ]);

  const usersByRole: Record<UserRole, number> = {
    [UserRole.MEMBER]: 0,
    [UserRole.ADVISOR]: 0,
    [UserRole.ADMIN]: 0,
  };
  for (const row of roleRows) usersByRole[row.role] = Number(row.count);

  const ratingDistribution: Record<string, number> = {
    '1': 0,
    '2': 0,
    '3': 0,
    '4': 0,
    '5': 0,
  };
  for (const row of ratingRows) ratingDistribution[String(row.rating)] = Number(row.count);

  return {
    usersByRole,
    activeEngagements,
    simulatedGmv: aggregateMoney(gmvRow?.total),
    openReports,
    ratingDistribution,
  };
}

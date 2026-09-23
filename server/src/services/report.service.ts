import { AppDataSource } from '../config/data-source';
import { Transaction, TransactionType } from '../entities/Transaction';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { subtract, toStored } from '../utils/money';
import { CreateReportDto, ReportListQueryDto, ResolveReportDto } from '../dto/report.dto';
import { Report, ReportStatus } from '../entities/Report';
import { User, UserStatus } from '../entities/User';
import { NotificationKind } from '../entities/Notification';
import { notify } from './notification.service';

export interface FinanceSummary {
  dateFrom: string;
  dateTo: string;
  income: string;
  expense: string;
  net: string;
}

/** Owner-parameterised so M7 can reuse the exact query after engagement-scope authorization. */
export async function summaryForOwner(
  ownerId: string,
  dateFrom: string,
  dateTo: string,
): Promise<FinanceSummary> {
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!validDate(dateFrom) || !validDate(dateTo)) {
    throw new ValidationError('dateFrom and dateTo must be valid YYYY-MM-DD dates.');
  }
  if (dateFrom > dateTo) throw new ValidationError('dateFrom must be on or before dateTo.');

  const totals = await AppDataSource.getRepository(Transaction)
    .createQueryBuilder('txn')
    .select('txn.type', 'type')
    .addSelect('SUM(txn.amount)', 'total')
    .where('txn.userId = :ownerId', { ownerId })
    .andWhere('txn.occurredAt BETWEEN :dateFrom AND :dateTo', { dateFrom, dateTo })
    .andWhere('txn.type IN (:...types)', {
      types: [TransactionType.INCOME, TransactionType.EXPENSE],
    })
    .groupBy('txn.type')
    .getRawMany<{ type: TransactionType; total: string }>();

  const income = toStored(totals.find((row) => row.type === TransactionType.INCOME)?.total ?? '0');
  const expense = toStored(
    totals.find((row) => row.type === TransactionType.EXPENSE)?.total ?? '0',
  );
  return { dateFrom, dateTo, income, expense, net: subtract(income, expense) };
}

export interface ReportUserSummary {
  id: string;
  fullName: string;
  email?: string;
  role: string;
  status: string;
  avatarUrl: string | null;
}

export interface PublicReport {
  id: string;
  reporterId: string;
  reportedUserId: string;
  reason: string;
  description: string;
  status: ReportStatus;
  handledByAdminId: string | null;
  adminNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  reporter?: ReportUserSummary;
  reportedUser?: ReportUserSummary;
  handledByAdmin?: ReportUserSummary | null;
}

export interface ReportListResult {
  rows: PublicReport[];
  total: number;
  page: number;
  pageSize: number;
}

function userSummary(
  user: User | null | undefined,
  includeEmail: boolean,
): ReportUserSummary | undefined {
  if (!user) return undefined;
  return {
    id: user.id,
    fullName: user.fullName,
    ...(includeEmail ? { email: user.email } : {}),
    role: user.role,
    status: user.status,
    avatarUrl: user.avatarUrl,
  };
}

function toPublicReport(report: Report, includeEmail: boolean): PublicReport {
  return {
    id: report.id,
    reporterId: report.reporterId,
    reportedUserId: report.reportedUserId,
    reason: report.reason,
    description: report.description,
    status: report.status,
    handledByAdminId: report.handledByAdminId,
    adminNote: report.adminNote,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    reporter: userSummary(report.reporter, includeEmail),
    reportedUser: userSummary(report.reportedUser, includeEmail),
    handledByAdmin: report.handledByAdmin
      ? (userSummary(report.handledByAdmin, includeEmail) ?? null)
      : null,
  };
}

async function getModerationReport(id: string, includeEmail: boolean): Promise<PublicReport> {
  const report = await AppDataSource.getRepository(Report).findOne({
    where: { id },
    relations: { reporter: true, reportedUser: true, handledByAdmin: true },
  });
  if (!report) throw new NotFoundError('Report not found.');
  return toPublicReport(report, includeEmail);
}

export async function createReport(
  reporterId: string,
  dto: CreateReportDto,
): Promise<PublicReport> {
  if (reporterId === dto.reportedUserId) {
    throw new ValidationError('You cannot report your own account.');
  }
  const reportedUser = await AppDataSource.getRepository(User).findOne({
    where: { id: dto.reportedUserId },
  });
  if (!reportedUser) throw new NotFoundError('Reported user not found.');
  const description = dto.description.trim();
  if (!description) throw new ValidationError('description is required.');

  const report = AppDataSource.getRepository(Report).create({
    reporterId,
    reportedUserId: reportedUser.id,
    reason: dto.reason,
    description,
    status: ReportStatus.OPEN,
    handledByAdminId: null,
    adminNote: null,
  });
  await AppDataSource.getRepository(Report).save(report);
  // A reporter receives public identity only; email addresses remain moderation-only.
  return getModerationReport(report.id, false);
}

export async function listReports(
  query: ReportListQueryDto = new ReportListQueryDto(),
): Promise<ReportListResult> {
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

  const [reports, total] = await AppDataSource.getRepository(Report).findAndCount({
    where: query.status ? { status: query.status } : {},
    relations: { reporter: true, reportedUser: true, handledByAdmin: true },
    order: { createdAt: 'DESC' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { rows: reports.map((report) => toPublicReport(report, true)), total, page, pageSize };
}

export async function resolveReport(
  adminId: string,
  id: string,
  dto: ResolveReportDto,
): Promise<PublicReport> {
  if (dto.suspendUser && dto.status !== ReportStatus.RESOLVED) {
    throw new ValidationError('A user may be suspended only when resolving a report.');
  }

  await AppDataSource.transaction(async (manager) => {
    const report = await manager.findOne(Report, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!report) throw new NotFoundError('Report not found.');
    if (report.status === ReportStatus.RESOLVED || report.status === ReportStatus.DISMISSED) {
      throw new ConflictError('This report has already reached a terminal status.');
    }

    if (dto.suspendUser && report.reportedUserId === adminId) {
      throw new ConflictError('An administrator cannot suspend their own account.');
    }

    report.status = dto.status;
    report.handledByAdminId = adminId;
    if (Object.prototype.hasOwnProperty.call(dto, 'adminNote')) {
      report.adminNote = dto.adminNote?.trim() || null;
    }

    if (dto.suspendUser) {
      const reportedUser = await manager.findOne(User, {
        where: { id: report.reportedUserId },
        // Only status changes, never the primary key. NO KEY UPDATE still serializes status
        // writes while allowing notification FK KEY SHARE locks. Otherwise two opposing
        // reports resolved together could each hold one user and wait for the other.
        lock: { mode: 'for_no_key_update' },
      });
      if (!reportedUser) throw new NotFoundError('Reported user not found.');
      reportedUser.status = UserStatus.SUSPENDED;
      await manager.save(User, reportedUser);
    }

    await manager.save(Report, report);
    if (report.status === ReportStatus.RESOLVED || report.status === ReportStatus.DISMISSED) {
      // Notifications may be seen outside the moderation screen. Never copy the complaint,
      // the reporter's identity, or the private administrator note into either recipient's alert.
      const resolved = report.status === ReportStatus.RESOLVED;
      const options = { manager, dedupKey: `report:${report.id}:${report.status}` };
      await notify(
        report.reporterId,
        NotificationKind.REPORT,
        resolved ? 'Your report was resolved' : 'Your report was dismissed',
        resolved
          ? 'An administrator has completed the review of a report you submitted.'
          : 'An administrator has reviewed and dismissed a report you submitted.',
        '/notifications',
        options,
      );
      await notify(
        report.reportedUserId,
        NotificationKind.REPORT,
        'Account report review completed',
        resolved
          ? 'An administrator has resolved a report concerning your account.'
          : 'An administrator has dismissed a report concerning your account.',
        '/notifications',
        options,
      );
    }
  });

  return getModerationReport(id, true);
}

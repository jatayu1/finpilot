import { AppDataSource } from '../config/data-source';
import { SummaryQueryDto } from '../dto/report.dto';
import { TransactionQueryDto } from '../dto/transaction.dto';
import { Engagement, EngagementStatus } from '../entities/Engagement';
import * as budgetService from './budget.service';
import { assertActiveEngagement } from './engagement.service';
import * as goalService from './goal.service';
import * as reportService from './report.service';
import * as transactionService from './transaction.service';
import * as portfolioService from './portfolio.service';

export async function listClients(advisorId: string) {
  const engagements = await AppDataSource.getRepository(Engagement).find({
    where: { advisorId, status: EngagementStatus.ACTIVE },
    relations: { member: true, service: true },
    order: { startedAt: 'DESC' },
  });
  return engagements.map((engagement) => ({
    engagementId: engagement.id,
    member: {
      id: engagement.member.id,
      fullName: engagement.member.fullName,
      avatarUrl: engagement.member.avatarUrl,
      baseCurrency: engagement.member.baseCurrency,
    },
    service: {
      id: engagement.service.id,
      title: engagement.service.title,
      pricingType: engagement.service.pricingType,
    },
    startedAt: engagement.startedAt,
  }));
}

export async function getMemberSummary(
  advisorId: string,
  memberId: string,
  query: SummaryQueryDto,
) {
  await assertActiveEngagement(advisorId, memberId);
  return reportService.summaryForOwner(memberId, query.dateFrom, query.dateTo);
}

export async function listMemberTransactions(
  advisorId: string,
  memberId: string,
  query: TransactionQueryDto,
) {
  await assertActiveEngagement(advisorId, memberId);
  return transactionService.listForOwner(memberId, query);
}

export async function listMemberBudgets(advisorId: string, memberId: string) {
  await assertActiveEngagement(advisorId, memberId);
  return budgetService.listForOwner(memberId);
}

export async function listMemberGoals(advisorId: string, memberId: string) {
  await assertActiveEngagement(advisorId, memberId);
  return goalService.listForOwner(memberId);
}

export async function getMemberPortfolio(advisorId: string, memberId: string) {
  await assertActiveEngagement(advisorId, memberId);
  return portfolioService.snapshotForOwner(memberId);
}

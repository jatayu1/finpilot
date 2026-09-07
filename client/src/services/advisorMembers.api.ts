import { compactParams, requestCollection, requestData } from './http';
import type {
  AdvisorClient,
  Budget,
  CollectionResult,
  DateRangeQuery,
  FinanceSummary,
  FinanceTransaction,
  Goal,
  PortfolioSnapshot,
  TransactionQuery,
} from '../types';

export function listAdvisorClients(): Promise<CollectionResult<AdvisorClient>> {
  return requestCollection({ method: 'GET', url: '/advisor/members' });
}

export function getMemberSummary(memberId: string, query: DateRangeQuery): Promise<FinanceSummary> {
  return requestData({
    method: 'GET',
    url: `/advisor/members/${memberId}/summary`,
    params: compactParams(query),
  });
}

export function listMemberTransactions(
  memberId: string,
  query: TransactionQuery = {},
): Promise<CollectionResult<FinanceTransaction>> {
  return requestCollection({
    method: 'GET',
    url: `/advisor/members/${memberId}/transactions`,
    params: compactParams(query),
  });
}

export function listMemberBudgets(memberId: string): Promise<CollectionResult<Budget>> {
  return requestCollection({ method: 'GET', url: `/advisor/members/${memberId}/budgets` });
}

export function listMemberGoals(memberId: string): Promise<CollectionResult<Goal>> {
  return requestCollection({ method: 'GET', url: `/advisor/members/${memberId}/goals` });
}

export function getMemberPortfolio(memberId: string): Promise<PortfolioSnapshot> {
  return requestData({ method: 'GET', url: `/advisor/members/${memberId}/portfolio` });
}

import { compactParams, requestCollection, requestData } from './http';
import type {
  CollectionResult,
  CreateUserReportInput,
  DateRangeQuery,
  FinanceSummary,
  PaginationQuery,
  ResolveUserReportInput,
  UserReport,
  UserReportStatus,
} from '../types';

export function getSummary(query: DateRangeQuery): Promise<FinanceSummary> {
  return requestData({
    method: 'GET',
    url: '/reports/summary',
    params: compactParams(query),
  });
}

export function createUserReport(input: CreateUserReportInput): Promise<UserReport> {
  return requestData({ method: 'POST', url: '/reports', data: input });
}

export interface ModerationReportQuery extends PaginationQuery {
  status?: UserReportStatus;
}

export function listModerationReports(
  query: ModerationReportQuery = {},
): Promise<CollectionResult<UserReport>> {
  return requestCollection({
    method: 'GET',
    url: '/reports',
    params: compactParams(query),
  });
}

export function resolveUserReport(id: string, input: ResolveUserReportInput): Promise<UserReport> {
  return requestData({ method: 'PATCH', url: `/reports/${id}`, data: input });
}

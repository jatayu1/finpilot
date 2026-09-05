import { compactParams, requestCollection, requestData } from './http';
import type {
  AdvisorApplication,
  AdvisorApplicationStatus,
  CollectionResult,
  CreateAdvisorApplicationInput,
  DecideAdvisorApplicationInput,
  PaginationQuery,
} from '../types';

export function apply(input: CreateAdvisorApplicationInput): Promise<AdvisorApplication> {
  return requestData({ method: 'POST', url: '/advisor-applications', data: input });
}

export function getMyApplication(): Promise<AdvisorApplication | null> {
  return requestData({ method: 'GET', url: '/advisor-applications/me' });
}

export interface AdvisorApplicationQuery extends PaginationQuery {
  status?: AdvisorApplicationStatus;
}

export function listApplications(
  query: AdvisorApplicationQuery = {},
): Promise<CollectionResult<AdvisorApplication>> {
  return requestCollection({
    method: 'GET',
    url: '/advisor-applications',
    params: compactParams(query),
  });
}

export function decideApplication(
  id: string,
  input: DecideAdvisorApplicationInput,
): Promise<AdvisorApplication> {
  return requestData({ method: 'PATCH', url: `/advisor-applications/${id}`, data: input });
}

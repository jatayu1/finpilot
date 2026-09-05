import { compactParams, requestCollection, requestData } from './http';
import type {
  CollectionResult,
  CreateEngagementInput,
  Engagement,
  EngagementQuery,
} from '../types';

export function createEngagement(input: CreateEngagementInput): Promise<Engagement> {
  return requestData({ method: 'POST', url: '/engagements', data: input });
}

export function listEngagements(
  query: EngagementQuery = {},
): Promise<CollectionResult<Engagement>> {
  return requestCollection({
    method: 'GET',
    url: '/engagements',
    params: compactParams(query),
  });
}

export function getEngagement(id: string): Promise<Engagement> {
  return requestData({ method: 'GET', url: `/engagements/${id}` });
}

export function acceptEngagement(id: string): Promise<Engagement> {
  return requestData({ method: 'PATCH', url: `/engagements/${id}/accept` });
}

export function rejectEngagement(id: string): Promise<Engagement> {
  return requestData({ method: 'PATCH', url: `/engagements/${id}/reject` });
}

export function endEngagement(id: string): Promise<Engagement> {
  return requestData({ method: 'PATCH', url: `/engagements/${id}/end` });
}

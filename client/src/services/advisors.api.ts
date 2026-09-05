import { compactParams, requestCollection, requestData } from './http';
import type {
  AdvisorDiscoveryQuery,
  AdvisorProfile,
  CollectionResult,
  PublicAdvisorProfile,
} from '../types';

export function discoverAdvisors(
  query: AdvisorDiscoveryQuery = {},
): Promise<CollectionResult<AdvisorProfile>> {
  return requestCollection({
    method: 'GET',
    url: '/advisors',
    params: compactParams(query),
  });
}

export function getPublicAdvisor(id: string): Promise<PublicAdvisorProfile> {
  return requestData({ method: 'GET', url: `/advisors/${id}` });
}

import { compactParams, requestCollection, requestData } from './http';
import type {
  CollectionResult,
  CreateRecommendationInput,
  Recommendation,
  RecommendationQuery,
  UpdateRecommendationStatusInput,
} from '../types';

export function createRecommendation(input: CreateRecommendationInput): Promise<Recommendation> {
  return requestData({ method: 'POST', url: '/recommendations', data: input });
}

export function listRecommendations(
  query: RecommendationQuery = {},
): Promise<CollectionResult<Recommendation>> {
  return requestCollection({
    method: 'GET',
    url: '/recommendations',
    params: compactParams(query),
  });
}

export function updateRecommendationStatus(
  id: string,
  input: UpdateRecommendationStatusInput,
): Promise<Recommendation> {
  return requestData({ method: 'PATCH', url: `/recommendations/${id}`, data: input });
}

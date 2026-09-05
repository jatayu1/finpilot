import { compactParams, requestCollection, requestData } from './http';
import type { CollectionResult, CreateReviewInput, PaginationQuery, Review } from '../types';

export function createReview(input: CreateReviewInput): Promise<Review> {
  return requestData({ method: 'POST', url: '/reviews', data: input });
}

export function listAdvisorReviews(
  advisorId: string,
  query: PaginationQuery = {},
): Promise<CollectionResult<Review>> {
  return requestCollection({
    method: 'GET',
    url: `/reviews/advisor/${advisorId}`,
    params: compactParams(query),
  });
}

import { requestCollection } from './http';
import type { CollectionResult, Payment } from '../types';

export function listPayments(): Promise<CollectionResult<Payment>> {
  return requestCollection({
    method: 'GET',
    url: '/payments',
  });
}

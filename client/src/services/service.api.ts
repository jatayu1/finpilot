import { requestCollection, requestData, requestVoid } from './http';
import type {
  AdvisorService,
  CollectionResult,
  CreateAdvisorServiceInput,
  UpdateAdvisorServiceInput,
} from '../types';

export function listMyServices(): Promise<CollectionResult<AdvisorService>> {
  return requestCollection({ method: 'GET', url: '/advisor/services' });
}

export function createService(input: CreateAdvisorServiceInput): Promise<AdvisorService> {
  return requestData({ method: 'POST', url: '/advisor/services', data: input });
}

export function updateService(
  id: string,
  input: UpdateAdvisorServiceInput,
): Promise<AdvisorService> {
  return requestData({ method: 'PATCH', url: `/advisor/services/${id}`, data: input });
}

export function retireService(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/advisor/services/${id}` });
}

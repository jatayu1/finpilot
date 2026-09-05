import { requestData } from './http';
import type { AdvisorProfile, UpdateAdvisorProfileInput } from '../types';

export function getMyProfile(): Promise<AdvisorProfile> {
  return requestData({ method: 'GET', url: '/advisor/profile' });
}

export function updateMyProfile(input: UpdateAdvisorProfileInput): Promise<AdvisorProfile> {
  return requestData({ method: 'PUT', url: '/advisor/profile', data: input });
}

export function setAvailability(isOpenForWork: boolean): Promise<AdvisorProfile> {
  return requestData({
    method: 'PATCH',
    url: '/advisor/profile/availability',
    data: { isOpenForWork },
  });
}

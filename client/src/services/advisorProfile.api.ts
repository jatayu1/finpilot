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

export function uploadCover(file: File): Promise<AdvisorProfile> {
  const formData = new FormData();
  formData.append('cover', file);

  // Let the browser add the multipart boundary to Content-Type.
  return requestData({
    method: 'POST',
    url: '/advisor/profile/cover',
    data: formData,
  });
}

export function removeCover(): Promise<AdvisorProfile> {
  return requestData({ method: 'DELETE', url: '/advisor/profile/cover' });
}

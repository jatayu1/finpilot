import { requestData } from './http';
import type { ChangePasswordInput, UpdateProfileInput, UserSummary } from '../types';

export function updateMe(input: UpdateProfileInput): Promise<UserSummary> {
  return requestData({ method: 'PATCH', url: '/users/me', data: input });
}

export function changePassword(input: ChangePasswordInput): Promise<void> {
  return requestData({ method: 'PATCH', url: '/users/me/password', data: input });
}

export function uploadAvatar(file: File): Promise<UserSummary> {
  const formData = new FormData();
  formData.append('avatar', file);

  // Let the browser add the multipart boundary to Content-Type.
  return requestData({ method: 'POST', url: '/users/me/avatar', data: formData });
}

export function removeAvatar(): Promise<UserSummary> {
  return requestData({ method: 'DELETE', url: '/users/me/avatar' });
}

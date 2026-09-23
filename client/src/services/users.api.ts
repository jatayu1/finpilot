import { requestData } from './http';
import type {
  AccountUserSummary,
  ChangePasswordInput,
  UpdatePreferencesInput,
  UpdateProfileInput,
} from '../types';

export function updateMe(input: UpdateProfileInput): Promise<AccountUserSummary> {
  return requestData({ method: 'PATCH', url: '/users/me', data: input });
}

export function updatePreferences(input: UpdatePreferencesInput): Promise<AccountUserSummary> {
  return requestData({ method: 'PATCH', url: '/users/me/preferences', data: input });
}

export function changePassword(input: ChangePasswordInput): Promise<void> {
  return requestData({ method: 'PATCH', url: '/users/me/password', data: input });
}

export function uploadAvatar(file: File): Promise<AccountUserSummary> {
  const formData = new FormData();
  formData.append('avatar', file);

  // Let the browser add the multipart boundary to Content-Type.
  return requestData({ method: 'POST', url: '/users/me/avatar', data: formData });
}

export function removeAvatar(): Promise<AccountUserSummary> {
  return requestData({ method: 'DELETE', url: '/users/me/avatar' });
}

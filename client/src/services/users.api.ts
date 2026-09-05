import { requestData } from './http';
import type { ChangePasswordInput, UpdateProfileInput, UserSummary } from '../types';

export function updateMe(input: UpdateProfileInput): Promise<UserSummary> {
  return requestData({ method: 'PATCH', url: '/users/me', data: input });
}

export function changePassword(input: ChangePasswordInput): Promise<void> {
  return requestData({ method: 'PATCH', url: '/users/me/password', data: input });
}

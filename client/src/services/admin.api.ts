import { compactParams, requestCollection, requestData, requestVoid } from './http';
import type {
  AdminInsights,
  Category,
  CollectionResult,
  CreateCategoryInput,
  UpdateCategoryInput,
  UserListQuery,
  UserStatus,
  UserSummary,
} from '../types';

export function listUsers(query: UserListQuery = {}): Promise<CollectionResult<UserSummary>> {
  return requestCollection({
    method: 'GET',
    url: '/admin/users',
    params: compactParams(query),
  });
}

export function setUserStatus(id: string, status: UserStatus): Promise<UserSummary> {
  return requestData({ method: 'PATCH', url: `/admin/users/${id}/status`, data: { status } });
}

export function listSystemCategories(): Promise<CollectionResult<Category>> {
  return requestCollection({ method: 'GET', url: '/admin/categories' });
}

export function createSystemCategory(input: CreateCategoryInput): Promise<Category> {
  return requestData({ method: 'POST', url: '/admin/categories', data: input });
}

export function updateSystemCategory(id: string, input: UpdateCategoryInput): Promise<Category> {
  return requestData({ method: 'PATCH', url: `/admin/categories/${id}`, data: input });
}

export function deleteSystemCategory(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/admin/categories/${id}` });
}

export function getInsights(): Promise<AdminInsights> {
  return requestData({ method: 'GET', url: '/admin/insights' });
}

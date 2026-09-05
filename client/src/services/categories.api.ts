import { requestCollection, requestData, requestVoid } from './http';
import type {
  Category,
  CollectionResult,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '../types';

export function listCategories(): Promise<CollectionResult<Category>> {
  return requestCollection({ method: 'GET', url: '/categories' });
}

export function createCategory(input: CreateCategoryInput): Promise<Category> {
  return requestData({ method: 'POST', url: '/categories', data: input });
}

export function updateCategory(id: string, input: UpdateCategoryInput): Promise<Category> {
  return requestData({ method: 'PATCH', url: `/categories/${id}`, data: input });
}

export function deleteCategory(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/categories/${id}` });
}

import { requestCollection, requestData, requestVoid } from './http';
import type { Budget, CollectionResult, CreateBudgetInput, UpdateBudgetInput } from '../types';

export function listBudgets(): Promise<CollectionResult<Budget>> {
  return requestCollection({ method: 'GET', url: '/budgets' });
}

export function getBudget(id: string): Promise<Budget> {
  return requestData({ method: 'GET', url: `/budgets/${id}` });
}

export function createBudget(input: CreateBudgetInput): Promise<Budget> {
  return requestData({ method: 'POST', url: '/budgets', data: input });
}

export function updateBudget(id: string, input: UpdateBudgetInput): Promise<Budget> {
  return requestData({ method: 'PATCH', url: `/budgets/${id}`, data: input });
}

export function deleteBudget(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/budgets/${id}` });
}

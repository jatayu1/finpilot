import { requestCollection, requestData, requestVoid } from './http';
import type {
  CollectionResult,
  ContributeGoalInput,
  CreateGoalInput,
  Goal,
  UpdateGoalInput,
} from '../types';

export function listGoals(): Promise<CollectionResult<Goal>> {
  return requestCollection({ method: 'GET', url: '/goals' });
}

export function getGoal(id: string): Promise<Goal> {
  return requestData({ method: 'GET', url: `/goals/${id}` });
}

export function createGoal(input: CreateGoalInput): Promise<Goal> {
  return requestData({ method: 'POST', url: '/goals', data: input });
}

export function updateGoal(id: string, input: UpdateGoalInput): Promise<Goal> {
  return requestData({ method: 'PATCH', url: `/goals/${id}`, data: input });
}

export function deleteGoal(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/goals/${id}` });
}

export function contributeGoal(id: string, input: ContributeGoalInput): Promise<Goal> {
  return requestData({ method: 'POST', url: `/goals/${id}/contribute`, data: input });
}

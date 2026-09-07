import { requestData, requestVoid } from './http';
import type {
  CreateMonthlyPlanInput,
  CreateMonthlyPlanRecordInput,
  MonthlyPlan,
  MonthlyPlanRecordResult,
  MonthlyPlanRecordReversalResult,
  MonthlyPlanSnapshot,
  UpdateMonthlyPlanInput,
} from '../types';

export function getMonthlyPlans(month?: string): Promise<MonthlyPlanSnapshot> {
  return requestData({
    method: 'GET',
    url: '/monthly-plans',
    params: month ? { month } : undefined,
  });
}

export function getMonthlyPlan(id: string, month?: string): Promise<MonthlyPlan> {
  return requestData({
    method: 'GET',
    url: `/monthly-plans/${id}`,
    params: month ? { month } : undefined,
  });
}

export function createMonthlyPlan(input: CreateMonthlyPlanInput): Promise<MonthlyPlan> {
  return requestData({ method: 'POST', url: '/monthly-plans', data: input });
}

export function updateMonthlyPlan(id: string, input: UpdateMonthlyPlanInput): Promise<MonthlyPlan> {
  return requestData({ method: 'PATCH', url: `/monthly-plans/${id}`, data: input });
}

export function deleteMonthlyPlan(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/monthly-plans/${id}` });
}

export function recordMonthlyPlan(
  id: string,
  input: CreateMonthlyPlanRecordInput,
): Promise<MonthlyPlanRecordResult> {
  return requestData({
    method: 'POST',
    url: `/monthly-plans/${id}/records`,
    data: input,
  });
}

export function reverseMonthlyPlanRecord(
  planId: string,
  transactionId: string,
): Promise<MonthlyPlanRecordReversalResult> {
  return requestData({
    method: 'DELETE',
    url: `/monthly-plans/${planId}/records/${transactionId}`,
  });
}

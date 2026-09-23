import type {
  CorrectCreditUsageInput,
  CreateCreditFacilityInput,
  CreateCreditUsageInput,
  CreditFacilitiesSnapshot,
  CreditFacility,
  UpdateCreditFacilityInput,
} from '../types';
import { requestData, requestVoid } from './http';

const path = '/credit-facilities';

export function getCreditFacilities(): Promise<CreditFacilitiesSnapshot> {
  return requestData({ method: 'GET', url: path });
}

export function getCreditFacility(id: string): Promise<CreditFacility> {
  return requestData({ method: 'GET', url: `${path}/${id}` });
}

export function createCreditFacility(input: CreateCreditFacilityInput): Promise<CreditFacility> {
  return requestData({ method: 'POST', url: path, data: input });
}

export function updateCreditFacility(
  id: string,
  input: UpdateCreditFacilityInput,
): Promise<CreditFacility> {
  return requestData({ method: 'PATCH', url: `${path}/${id}`, data: input });
}

export function deleteCreditFacility(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `${path}/${id}` });
}

export function recordCreditUsage(
  id: string,
  input: CreateCreditUsageInput,
): Promise<CreditFacility> {
  return requestData({ method: 'POST', url: `${path}/${id}/usages`, data: input });
}

export function linkLiability(id: string, liabilityId: string): Promise<CreditFacility> {
  return requestData({ method: 'POST', url: `${path}/${id}/liabilities`, data: { liabilityId } });
}

export function unlinkLiability(id: string, liabilityId: string): Promise<CreditFacility> {
  return requestData({ method: 'DELETE', url: `${path}/${id}/liabilities/${liabilityId}` });
}

export function correctUsage(
  id: string,
  liabilityId: string,
  input: CorrectCreditUsageInput,
): Promise<CreditFacility> {
  return requestData({
    method: 'PATCH',
    url: `${path}/${id}/liabilities/${liabilityId}`,
    data: input,
  });
}

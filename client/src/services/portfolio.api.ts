import { requestCollection, requestData, requestVoid } from './http';
import type {
  Asset,
  CollectionResult,
  CreateAssetInput,
  CreateLiabilityInput,
  CreateLiabilityPaymentInput,
  FinancialRecordSummary,
  Liability,
  LiabilityPaymentReversalResult,
  LiabilityPaymentResult,
  NetWorthSummary,
  PortfolioSnapshot,
  PortfolioKindOption,
  PortfolioKindScope,
  CreatePortfolioKindOptionInput,
  UpdatePortfolioKindOptionInput,
  UpdateAssetInput,
  UpdateLiabilityInput,
} from '../types';

export function listPortfolioKinds(
  scope: PortfolioKindScope,
): Promise<CollectionResult<PortfolioKindOption>> {
  return requestCollection({ method: 'GET', url: '/portfolio/kinds', params: { scope } });
}

export function createPortfolioKind(
  input: CreatePortfolioKindOptionInput,
): Promise<PortfolioKindOption> {
  return requestData({ method: 'POST', url: '/portfolio/kinds', data: input });
}

export function updatePortfolioKind(
  id: string,
  input: UpdatePortfolioKindOptionInput,
): Promise<PortfolioKindOption> {
  return requestData({ method: 'PATCH', url: `/portfolio/kinds/${id}`, data: input });
}

export function deletePortfolioKind(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/portfolio/kinds/${id}` });
}

export function getPortfolio(): Promise<PortfolioSnapshot> {
  return requestData({ method: 'GET', url: '/portfolio' });
}

export function getNetWorthSummary(): Promise<NetWorthSummary> {
  return requestData({ method: 'GET', url: '/portfolio/summary' });
}

export function listAssets(): Promise<CollectionResult<Asset>> {
  return requestCollection({ method: 'GET', url: '/portfolio/assets' });
}

export function getAsset(id: string): Promise<Asset> {
  return requestData({ method: 'GET', url: `/portfolio/assets/${id}` });
}

export function createAsset(input: CreateAssetInput): Promise<Asset> {
  return requestData({ method: 'POST', url: '/portfolio/assets', data: input });
}

export function updateAsset(id: string, input: UpdateAssetInput): Promise<Asset> {
  return requestData({ method: 'PATCH', url: `/portfolio/assets/${id}`, data: input });
}

export function deleteAsset(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/portfolio/assets/${id}` });
}

export function listLiabilities(): Promise<CollectionResult<Liability>> {
  return requestCollection({ method: 'GET', url: '/portfolio/liabilities' });
}

export function getLiability(id: string): Promise<Liability> {
  return requestData({ method: 'GET', url: `/portfolio/liabilities/${id}` });
}

export function createLiability(input: CreateLiabilityInput): Promise<Liability> {
  return requestData({ method: 'POST', url: '/portfolio/liabilities', data: input });
}

export function updateLiability(id: string, input: UpdateLiabilityInput): Promise<Liability> {
  return requestData({ method: 'PATCH', url: `/portfolio/liabilities/${id}`, data: input });
}

export function deleteLiability(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/portfolio/liabilities/${id}` });
}

export function recordLiabilityPayment(
  id: string,
  input: CreateLiabilityPaymentInput,
): Promise<LiabilityPaymentResult> {
  return requestData({
    method: 'POST',
    url: `/portfolio/liabilities/${id}/payments`,
    data: input,
  });
}

export function listLiabilityPayments(
  liabilityId: string,
  month: string,
): Promise<FinancialRecordSummary[]> {
  return requestData({
    method: 'GET',
    url: `/portfolio/liabilities/${liabilityId}/payments`,
    params: { month },
  });
}

export function reverseLiabilityPayment(
  liabilityId: string,
  transactionId: string,
): Promise<LiabilityPaymentReversalResult> {
  return requestData({
    method: 'DELETE',
    url: `/portfolio/liabilities/${liabilityId}/payments/${transactionId}`,
  });
}

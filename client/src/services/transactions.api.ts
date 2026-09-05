import { compactParams, requestCollection, requestData, requestVoid } from './http';
import api from './api';
import type {
  CollectionResult,
  CreateTransactionInput,
  FinanceTransaction,
  TransactionQuery,
  UpdateTransactionInput,
} from '../types';

export function listTransactions(
  query: TransactionQuery = {},
): Promise<CollectionResult<FinanceTransaction>> {
  return requestCollection({
    method: 'GET',
    url: '/transactions',
    params: compactParams(query),
  });
}

export const searchTransactions = listTransactions;

export function getTransaction(id: string): Promise<FinanceTransaction> {
  return requestData({ method: 'GET', url: `/transactions/${id}` });
}

export function createTransaction(input: CreateTransactionInput): Promise<FinanceTransaction> {
  return requestData({ method: 'POST', url: '/transactions', data: input });
}

export function updateTransaction(
  id: string,
  input: UpdateTransactionInput,
): Promise<FinanceTransaction> {
  return requestData({ method: 'PATCH', url: `/transactions/${id}`, data: input });
}

export function deleteTransaction(id: string): Promise<void> {
  return requestVoid({ method: 'DELETE', url: `/transactions/${id}` });
}

export function uploadReceipt(id: string, file: File): Promise<FinanceTransaction> {
  const formData = new FormData();
  formData.append('receipt', file);

  // Do not set Content-Type manually; Axios/browser must add the multipart boundary.
  return requestData({
    method: 'POST',
    url: `/transactions/${id}/receipt`,
    data: formData,
  });
}

/** Fetch receipt bytes through the authenticated, owner-scoped API route. */
export async function getReceiptImage(id: string): Promise<Blob> {
  const response = await api.get<Blob>(`/transactions/${id}/receipt`, {
    responseType: 'blob',
  });
  return response.data;
}

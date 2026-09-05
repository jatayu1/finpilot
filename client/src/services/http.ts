import axios from 'axios';
import type { AxiosRequestConfig } from 'axios';
import api from './api';
import type {
  ApiErrorBody,
  ApiErrorResponse,
  ApiListResponse,
  ApiSuccessResponse,
  CollectionResult,
} from '../types/api';

type ListEnvelope<T> = ApiListResponse<T> | ApiSuccessResponse<T[]>;

export async function requestData<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await api.request<ApiSuccessResponse<T>>(config);
  return response.data.data;
}

export async function requestCollection<T>(
  config: AxiosRequestConfig,
): Promise<CollectionResult<T>> {
  const response = await api.request<ListEnvelope<T>>(config);
  const envelope = response.data;
  const data = envelope.data;

  if ('page' in envelope) {
    return {
      data,
      page: envelope.page,
      pageSize: envelope.pageSize,
      total: envelope.total,
    };
  }

  return {
    data,
    page: 1,
    pageSize: data.length,
    total: data.length,
  };
}

export async function requestVoid(config: AxiosRequestConfig): Promise<void> {
  await api.request(config);
}

/** Removes undefined/null/blank query values without changing false or zero. */
export function compactParams<T extends object>(
  query?: T,
): Record<string, string | number | boolean> | undefined {
  if (!query) return undefined;

  const params = Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    ),
  ) as Record<string, string | number | boolean>;

  return Object.keys(params).length > 0 ? params : undefined;
}

export function getApiError(error: unknown): ApiErrorBody | null {
  if (!axios.isAxiosError<ApiErrorResponse>(error)) return null;
  const body = error.response?.data;
  return body && body.success === false ? body.error : null;
}

export function getApiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  return getApiError(error)?.message ?? (error instanceof Error ? error.message : fallback);
}

export function getApiErrorCode(error: unknown): string | null {
  return getApiError(error)?.code ?? null;
}

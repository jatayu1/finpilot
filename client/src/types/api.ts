export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiListResponse<T> {
  success: true;
  data: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string | string[]>;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorBody;
}

/** Normalized shape returned by every frontend list function, paginated or not. */
export interface CollectionResult<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface PaginationQuery {
  page?: number;
  pageSize?: number;
}

export interface DateRangeQuery {
  dateFrom: string;
  dateTo: string;
}

export type QueryValue = string | number | boolean | null | undefined;

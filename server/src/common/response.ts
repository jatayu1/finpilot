import { Response } from 'express';

// Success: { success: true, data: ... }
export function ok(res: Response, data: unknown, status = 200) {
  return res.status(status).json({ success: true, data });
}

// Paginated list: { success: true, data: [...], page, pageSize, total }
export function list(
  res: Response,
  data: unknown[],
  page: number,
  pageSize: number,
  total: number,
) {
  return res.status(200).json({ success: true, data, page, pageSize, total });
}

// Error: { success: false, error: { code, message } }
export function fail(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ success: false, error: { code, message } });
}

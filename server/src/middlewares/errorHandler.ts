import { Request, Response, NextFunction } from 'express';
import { AppError } from '../common/AppError';
import { fail } from '../common/response';

// Runs whenever a route/service throws. Express knows this is an ERROR handler
// because it has 4 parameters (err, req, res, next). It must be registered LAST.
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  // Errors I threw on purpose → use their status + code.
  if (err instanceof AppError) {
    return fail(res, err.statusCode, err.code, err.message);
  }

  // Anything unexpected (a real bug) → log it server-side, return a generic 500.
  // Never leak internal details/stack traces to the client.
  console.error('Unexpected error:', err);
  return fail(res, 500, 'INTERNAL', 'Something went wrong');
}

// Runs when no route matched the request → 404.
export function notFoundHandler(_req: Request, res: Response) {
  return fail(res, 404, 'NOT_FOUND', 'Route not found');
}

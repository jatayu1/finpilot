import { Request, Response, NextFunction } from 'express';
import { ok } from '../common/response';
import { UnauthenticatedError } from '../common/AppError';
import * as authService from '../services/auth.service';

// Controllers are the thin bridge between HTTP and the service: read the already-validated
// request (req.body from validate(...), or the user id from authenticate), call the matching
// service function, and send the result via ok(). No business logic lives here — and
// passwordHash never appears, because the service returns users through toPublicUser().

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.register(req.body);
    ok(res, result, 201); // 201 Created
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.login(req.body);
    ok(res, result);
  } catch (err) {
    next(err);
  }
}

export function logout(_req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, authService.logout());
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction) {
  try {
    // req.user is populated by the authenticate middleware (which guards this route).
    const userId = req.user?.id;
    if (!userId) {
      throw new UnauthenticatedError();
    }
    const result = await authService.me(userId);
    ok(res, result);
  } catch (err) {
    next(err);
  }
}

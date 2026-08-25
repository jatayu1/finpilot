import { Request, Response, NextFunction } from 'express';
import { UserRole } from '../entities/User';
import { ForbiddenError, UnauthenticatedError } from '../common/AppError';

// Layer 2 (rule #1): an ALLOW-SET, not a rank. Runs AFTER authenticate (it reads req.user.role).
//
//   roleGuard(UserRole.MEMBER)  → { MEMBER, ADVISOR, ADMIN }  (everyone — all roles are members at base)
//   roleGuard(UserRole.ADVISOR) → { ADVISOR } only            (an ADMIN is deliberately NOT an advisor)
//   roleGuard(UserRole.ADMIN)   → { ADMIN } only
//
// Why an allow-set and not "rank >= X": with a rank (admin > advisor > member) an admin would
// slip into /advisor/* routes and silently gain advisor powers over clients. The allow-set stops that.
export function roleGuard(...allowed: UserRole[]) {
  // Build the effective set. Only MEMBER expands (it's the base role everyone shares);
  // ADVISOR and ADMIN stay literal, so they never leak into each other.
  const allowedSet = new Set<UserRole>();
  for (const role of allowed) {
    if (role === UserRole.MEMBER) {
      allowedSet.add(UserRole.MEMBER);
      allowedSet.add(UserRole.ADVISOR);
      allowedSet.add(UserRole.ADMIN);
    } else {
      allowedSet.add(role);
    }
  }

  return (req: Request, _res: Response, next: NextFunction) => {
    // authenticate must run first and set req.user. Defensive: reject if it didn't.
    if (!req.user) {
      return next(new UnauthenticatedError());
    }
    if (!allowedSet.has(req.user.role)) {
      return next(new ForbiddenError('You do not have permission to do this.'));
    }
    next();
  };
}

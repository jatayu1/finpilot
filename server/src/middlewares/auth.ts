import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AppDataSource } from '../config/data-source';
import { User, UserStatus } from '../entities/User';
import { env } from '../config/env';
import { UnauthenticatedError } from '../common/AppError';

const userRepo = () => AppDataSource.getRepository(User);

// Layer 1 (rule #6): prove WHO the caller is — from a FRESH DB read, never the token's stale
// claims. Runs before roleGuard on every protected route. Any failure throws
// UnauthenticatedError (401) via next(err) → the central errorHandler.
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    // 1. Read the Bearer token from the Authorization header.
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthenticatedError('Missing or malformed Authorization header.');
    }

    // 2. Verify signature + expiry. jwt.verify throws if either fails.
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, env.jwtSecret) as jwt.JwtPayload;
    } catch {
      throw new UnauthenticatedError('Invalid or expired token.');
    }

    const userId = payload.sub;
    if (!userId) {
      throw new UnauthenticatedError('Invalid token.');
    }

    // 3. Reload the FRESH user from the DB by id (the token's `sub`). This is the heart of
    //    rule #6: a just-approved advisor gets their new role with no re-login, and a
    //    just-suspended user is blocked here — because we trust the DB, not the token.
    const user = await userRepo().findOne({ where: { id: userId } });
    if (!user) {
      throw new UnauthenticatedError('Account no longer exists.');
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new UnauthenticatedError('Account is suspended.');
    }

    // 4. Attach a slim identity — role/status come from the DB (current), NOT the token.
    req.user = { id: user.id, role: user.role, status: user.status };

    next();
  } catch (err) {
    next(err);
  }
}

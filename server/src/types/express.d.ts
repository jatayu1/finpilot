import { UserRole, UserStatus } from '../entities/User';

// Teach TypeScript that Express's Request can carry `user`. It is POPULATED by the
// authenticate middleware (rule #6 — the fresh user reloaded from the DB). Optional because
// only routes that run authenticate have it set. Kept slim on purpose (see middlewares/auth.ts).
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: UserRole;
        status: UserStatus;
      };
    }
  }
}

export {};

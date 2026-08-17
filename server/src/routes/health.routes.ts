import { Router, Request, Response } from 'express';
import { ok } from '../common/response';

const router = Router();

// Relative path '/'. This router is mounted at '/health' in routes/index.ts
// (which is mounted at '/api' in app.ts), so this handler answers GET /api/health.
router.get('/', (_req: Request, res: Response) => {
  ok(res, { status: 'up', time: new Date().toISOString() });
});

export default router;

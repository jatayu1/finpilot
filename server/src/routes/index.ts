import { Router } from 'express';
import healthRoutes from './health.routes';
import authRoutes from './auth.routes';

// The single place that lists every API router.
// app.ts mounts this once at '/api', so each router below lives under /api/<prefix>.
// To add a new feature API: create its <feature>.routes.ts, then add ONE line here —
// no need to touch app.ts.
const router = Router();

router.use('/health', healthRoutes); // → /api/health
router.use('/auth', authRoutes); // → /api/auth/*

export default router;
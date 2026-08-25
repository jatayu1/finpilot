import { Router } from 'express';
import { validate } from '../middlewares/validate';
import { LoginDto, RegisterDto } from '../dto/auth.dto';
import * as authController from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth';

// Auth endpoints. Relative paths — routes/index.ts mounts this at '/auth', so these live
// under /api/auth (e.g. POST /api/auth/register).
const router = Router();

// Public. validate(RegisterDto) runs FIRST — it checks + normalizes the body (lowercases
// email, drops any client-sent `role`, 400 on bad input) — then the controller runs.
router.post('/register', validate(RegisterDto), authController.register);
router.post('/login', validate(LoginDto), authController.login);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);


export default router;

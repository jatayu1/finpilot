import { Router } from 'express';
import * as controller from '../controllers/payment.controller';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));
router.get('/', controller.list);

export default router;

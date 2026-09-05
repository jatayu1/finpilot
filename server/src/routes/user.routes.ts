import { Router } from 'express';
import * as controller from '../controllers/user.controller';
import { ChangePasswordDto, UpdateMeDto } from '../dto/user.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.patch('/me', validate(UpdateMeDto), controller.updateMe);
router.patch('/me/password', validate(ChangePasswordDto), controller.changePassword);

export default router;

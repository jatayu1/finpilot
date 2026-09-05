import { Router } from 'express';
import * as controller from '../controllers/user.controller';
import { ChangePasswordDto, UpdateMeDto } from '../dto/user.dto';
import { authenticate } from '../middlewares/auth';
import { avatarUpload } from '../middlewares/upload';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate);

router.patch('/me', validate(UpdateMeDto), controller.updateMe);
router.patch('/me/password', validate(ChangePasswordDto), controller.changePassword);
router.post('/me/avatar', avatarUpload, controller.uploadAvatar);
router.delete('/me/avatar', controller.removeAvatar);

export default router;

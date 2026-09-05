import { Router } from 'express';
import * as controller from '../controllers/advisorApplication.controller';
import {
  CreateApplicationDto,
  DecideApplicationDto,
  ListApplicationsQueryDto,
} from '../dto/advisorApplication.dto';
import { ResourceIdDto } from '../dto/common.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate);

router.post('/', roleGuard(UserRole.MEMBER), validate(CreateApplicationDto), controller.apply);
router.get('/me', controller.getMine);
router.get(
  '/',
  roleGuard(UserRole.ADMIN),
  validate(ListApplicationsQueryDto, 'query'),
  controller.listForAdmin,
);
router.patch(
  '/:id',
  roleGuard(UserRole.ADMIN),
  validate(ResourceIdDto, 'params'),
  validate(DecideApplicationDto),
  controller.decide,
);

export default router;

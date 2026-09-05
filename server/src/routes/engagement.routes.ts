import { Router } from 'express';
import * as controller from '../controllers/engagement.controller';
import { ResourceIdDto } from '../dto/common.dto';
import { CreateEngagementDto, ListEngagementsQueryDto } from '../dto/engagement.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate);

router.post('/', roleGuard(UserRole.MEMBER), validate(CreateEngagementDto), controller.create);
router.get(
  '/',
  roleGuard(UserRole.MEMBER),
  validate(ListEngagementsQueryDto, 'query'),
  controller.listMine,
);
router.get('/:id', roleGuard(UserRole.MEMBER), validate(ResourceIdDto, 'params'), controller.get);
router.patch(
  '/:id/accept',
  roleGuard(UserRole.ADVISOR),
  validate(ResourceIdDto, 'params'),
  controller.accept,
);
router.patch(
  '/:id/reject',
  roleGuard(UserRole.ADVISOR),
  validate(ResourceIdDto, 'params'),
  controller.reject,
);
router.patch(
  '/:id/end',
  roleGuard(UserRole.MEMBER),
  validate(ResourceIdDto, 'params'),
  controller.end,
);

export default router;

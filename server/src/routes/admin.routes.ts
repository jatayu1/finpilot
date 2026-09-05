import { Router } from 'express';
import * as controller from '../controllers/admin.controller';
import {
  CreateSystemCategoryDto,
  ListUsersQueryDto,
  SystemCategoryListQueryDto,
  UpdateSystemCategoryDto,
  UpdateUserStatusDto,
} from '../dto/admin.dto';
import { ResourceIdDto } from '../dto/common.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.ADMIN));

router.get('/users', validate(ListUsersQueryDto, 'query'), controller.listUsers);
router.patch(
  '/users/:id/status',
  validate(ResourceIdDto, 'params'),
  validate(UpdateUserStatusDto),
  controller.setUserStatus,
);

router.get(
  '/categories',
  validate(SystemCategoryListQueryDto, 'query'),
  controller.listSystemCategories,
);
router.post('/categories', validate(CreateSystemCategoryDto), controller.createSystemCategory);
router.patch(
  '/categories/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateSystemCategoryDto),
  controller.updateSystemCategory,
);
router.delete(
  '/categories/:id',
  validate(ResourceIdDto, 'params'),
  controller.removeSystemCategory,
);

router.get('/insights', controller.insights);

export default router;

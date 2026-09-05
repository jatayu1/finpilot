import { Router } from 'express';
import * as controller from '../controllers/category.controller';
import { CreateCategoryDto, UpdateCategoryDto } from '../dto/category.dto';
import { ResourceIdDto } from '../dto/common.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', controller.list);
router.post('/', validate(CreateCategoryDto), controller.create);
router.patch(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateCategoryDto),
  controller.update,
);
router.delete('/:id', validate(ResourceIdDto, 'params'), controller.remove);

export default router;

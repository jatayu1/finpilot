import { Router } from 'express';
import { UserRole } from '../entities/User';
import { CreateBudgetDto, UpdateBudgetDto } from '../dto/budget.dto';
import { ResourceIdDto } from '../dto/common.dto';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';
import * as budgetController from '../controllers/budget.controller';

const router = Router();

router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', budgetController.list);
router.post('/', validate(CreateBudgetDto), budgetController.create);
router.get('/:id', validate(ResourceIdDto, 'params'), budgetController.get);
router.patch(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateBudgetDto),
  budgetController.update,
);
router.delete('/:id', validate(ResourceIdDto, 'params'), budgetController.remove);

export default router;

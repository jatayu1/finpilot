import { Router } from 'express';
import { UserRole } from '../entities/User';
import { ContributeGoalDto, CreateGoalDto, UpdateGoalDto } from '../dto/goal.dto';
import { ResourceIdDto } from '../dto/common.dto';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';
import * as goalController from '../controllers/goal.controller';

const router = Router();

router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', goalController.list);
router.post('/', validate(CreateGoalDto), goalController.create);
router.get('/:id', validate(ResourceIdDto, 'params'), goalController.get);
router.patch(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateGoalDto),
  goalController.update,
);
router.delete('/:id', validate(ResourceIdDto, 'params'), goalController.remove);
router.post(
  '/:id/contribute',
  validate(ResourceIdDto, 'params'),
  validate(ContributeGoalDto),
  goalController.contribute,
);

export default router;

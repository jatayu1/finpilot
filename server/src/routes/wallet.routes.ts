import { Router } from 'express';
import * as controller from '../controllers/wallet.controller';
import { ResourceIdDto } from '../dto/common.dto';
import { AdjustWalletDto, CreateWalletDto, UpdateWalletDto } from '../dto/wallet.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', controller.list);
router.post('/', validate(CreateWalletDto), controller.create);
router.post(
  '/:id/adjust',
  validate(ResourceIdDto, 'params'),
  validate(AdjustWalletDto),
  controller.adjust,
);
router.get('/:id', validate(ResourceIdDto, 'params'), controller.get);
router.patch(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateWalletDto),
  controller.update,
);
router.delete('/:id', validate(ResourceIdDto, 'params'), controller.remove);

export default router;

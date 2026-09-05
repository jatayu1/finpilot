import { Router } from 'express';
import * as controller from '../controllers/transaction.controller';
import { ResourceIdDto } from '../dto/common.dto';
import {
  CreateTransactionDto,
  TransactionQueryDto,
  UpdateTransactionDto,
} from '../dto/transaction.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { receiptUpload } from '../middlewares/upload';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', validate(TransactionQueryDto, 'query'), controller.list);
router.post('/', validate(CreateTransactionDto), controller.create);
router.get('/:id/receipt', validate(ResourceIdDto, 'params'), controller.getReceipt);
router.post(
  '/:id/receipt',
  validate(ResourceIdDto, 'params'),
  receiptUpload,
  controller.uploadReceipt,
);
router.get('/:id', validate(ResourceIdDto, 'params'), controller.get);
router.patch(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateTransactionDto),
  controller.update,
);
router.delete('/:id', validate(ResourceIdDto, 'params'), controller.remove);

export default router;

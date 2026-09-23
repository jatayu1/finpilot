import { Router } from 'express';
import * as controller from '../controllers/monthlyPlan.controller';
import { ResourceIdDto } from '../dto/common.dto';
import {
  CreateMonthlyPlanDto,
  MonthlyPlanBatchRecordDto,
  MonthlyPlanQueryDto,
  MonthlyPlanRecordDto,
  MonthlyPlanRecordParamsDto,
  UpdateMonthlyPlanDto,
} from '../dto/monthlyPlan.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', validate(MonthlyPlanQueryDto, 'query'), controller.list);
router.post('/', validate(CreateMonthlyPlanDto), controller.create);
router.post('/records/batch', validate(MonthlyPlanBatchRecordDto), controller.recordBatch);
router.post(
  '/:id/records',
  validate(ResourceIdDto, 'params'),
  validate(MonthlyPlanRecordDto),
  controller.record,
);
router.get(
  '/:id/records',
  validate(ResourceIdDto, 'params'),
  validate(MonthlyPlanQueryDto, 'query'),
  controller.listRecords,
);
router.delete(
  '/:id/records/:transactionId',
  validate(MonthlyPlanRecordParamsDto, 'params'),
  controller.reverseRecord,
);
router.get(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(MonthlyPlanQueryDto, 'query'),
  controller.get,
);
router.patch(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateMonthlyPlanDto),
  controller.update,
);
router.delete('/:id', validate(ResourceIdDto, 'params'), controller.remove);

export default router;

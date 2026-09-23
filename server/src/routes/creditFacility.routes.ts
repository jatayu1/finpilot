import { Router } from 'express';
import * as controller from '../controllers/creditFacility.controller';
import { ResourceIdDto } from '../dto/common.dto';
import {
  CorrectCreditLiabilityDto,
  CreateCreditFacilityDto,
  CreditLiabilityParamsDto,
  CreditUsageDto,
  LinkCreditLiabilityDto,
  UpdateCreditFacilityDto,
} from '../dto/creditFacility.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', controller.snapshot);
router.post('/', validate(CreateCreditFacilityDto), controller.create);
router.get('/:id', validate(ResourceIdDto, 'params'), controller.get);
router.patch(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateCreditFacilityDto),
  controller.update,
);
router.delete('/:id', validate(ResourceIdDto, 'params'), controller.remove);
router.post(
  '/:id/usages',
  validate(ResourceIdDto, 'params'),
  validate(CreditUsageDto),
  controller.addUsage,
);
router.post(
  '/:id/liabilities',
  validate(ResourceIdDto, 'params'),
  validate(LinkCreditLiabilityDto),
  controller.linkLiability,
);
router.delete(
  '/:id/liabilities/:liabilityId',
  validate(CreditLiabilityParamsDto, 'params'),
  controller.unlinkLiability,
);
router.patch(
  '/:id/liabilities/:liabilityId',
  validate(CreditLiabilityParamsDto, 'params'),
  validate(CorrectCreditLiabilityDto),
  controller.correctLiability,
);

export default router;

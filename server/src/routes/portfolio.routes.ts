import { Router } from 'express';
import * as portfolioController from '../controllers/portfolio.controller';
import { ResourceIdDto } from '../dto/common.dto';
import {
  CreateAssetDto,
  CreateLiabilityDto,
  LiabilityPaymentDto,
  LiabilityPaymentParamsDto,
  UpdateAssetDto,
  UpdateLiabilityDto,
} from '../dto/portfolio.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', portfolioController.snapshot);
router.get('/summary', portfolioController.summary);

router.get('/assets', portfolioController.listAssets);
router.post('/assets', validate(CreateAssetDto), portfolioController.createAsset);
router.get('/assets/:id', validate(ResourceIdDto, 'params'), portfolioController.getAsset);
router.patch(
  '/assets/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateAssetDto),
  portfolioController.updateAsset,
);
router.delete('/assets/:id', validate(ResourceIdDto, 'params'), portfolioController.removeAsset);

router.get('/liabilities', portfolioController.listLiabilities);
router.post('/liabilities', validate(CreateLiabilityDto), portfolioController.createLiability);
router.post(
  '/liabilities/:id/payments',
  validate(ResourceIdDto, 'params'),
  validate(LiabilityPaymentDto),
  portfolioController.createLiabilityPayment,
);
router.delete(
  '/liabilities/:id/payments/:transactionId',
  validate(LiabilityPaymentParamsDto, 'params'),
  portfolioController.reverseLiabilityPayment,
);
router.get('/liabilities/:id', validate(ResourceIdDto, 'params'), portfolioController.getLiability);
router.patch(
  '/liabilities/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateLiabilityDto),
  portfolioController.updateLiability,
);
router.delete(
  '/liabilities/:id',
  validate(ResourceIdDto, 'params'),
  portfolioController.removeLiability,
);

export default router;

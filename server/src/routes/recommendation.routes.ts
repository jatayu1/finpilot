import { Router } from 'express';
import * as controller from '../controllers/recommendation.controller';
import { ResourceIdDto } from '../dto/common.dto';
import {
  CreateRecommendationDto,
  ListRecommendationsQueryDto,
  UpdateRecommendationStatusDto,
} from '../dto/recommendation.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate);

router.post('/', roleGuard(UserRole.ADVISOR), validate(CreateRecommendationDto), controller.create);
router.get(
  '/',
  roleGuard(UserRole.MEMBER),
  validate(ListRecommendationsQueryDto, 'query'),
  controller.list,
);
router.patch(
  '/:id',
  roleGuard(UserRole.MEMBER),
  validate(ResourceIdDto, 'params'),
  validate(UpdateRecommendationStatusDto),
  controller.updateStatus,
);

export default router;

import { Router } from 'express';
import * as controller from '../controllers/review.controller';
import { AdvisorReviewParamsDto, CreateReviewDto, ReviewListQueryDto } from '../dto/review.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.post('/', validate(CreateReviewDto), controller.create);
router.get(
  '/advisor/:advisorId',
  validate(AdvisorReviewParamsDto, 'params'),
  validate(ReviewListQueryDto, 'query'),
  controller.listAdvisorReviews,
);

export default router;

import { Router } from 'express';
import * as controller from '../controllers/advisors.controller';
import { AdvisorIdDto, DiscoverQueryDto } from '../dto/advisorProfile.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/', validate(DiscoverQueryDto, 'query'), controller.discover);
router.get('/:id', validate(AdvisorIdDto, 'params'), controller.getPublicProfile);

export default router;

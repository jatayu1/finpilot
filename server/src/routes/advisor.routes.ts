import { Router } from 'express';
import * as advisorMembersController from '../controllers/advisorMembers.controller';
import * as profileController from '../controllers/advisorProfile.controller';
import * as serviceController from '../controllers/service.controller';
import { AvailabilityDto, UpdateProfileDto } from '../dto/advisorProfile.dto';
import { MemberIdDto } from '../dto/engagement.dto';
import { ResourceIdDto } from '../dto/common.dto';
import { SummaryQueryDto } from '../dto/report.dto';
import { CreateServiceDto, UpdateServiceDto } from '../dto/service.dto';
import { TransactionQueryDto } from '../dto/transaction.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { advisorCoverUpload } from '../middlewares/upload';
import { validate } from '../middlewares/validate';

const router = Router();
// Explicit ADVISOR allow-set: an Admin is deliberately refused every provider/client route.
router.use(authenticate, roleGuard(UserRole.ADVISOR));

router.get('/profile', profileController.getOwn);
router.put('/profile', validate(UpdateProfileDto), profileController.updateOwn);
router.patch('/profile/availability', validate(AvailabilityDto), profileController.setAvailability);
router.post('/profile/cover', advisorCoverUpload, profileController.uploadCover);
router.delete('/profile/cover', profileController.removeCover);

router.get('/services', serviceController.listOwn);
router.post('/services', validate(CreateServiceDto), serviceController.create);
router.patch(
  '/services/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateServiceDto),
  serviceController.update,
);
router.delete('/services/:id', validate(ResourceIdDto, 'params'), serviceController.retire);

// These are the only cross-user finance routes. Every handler calls assertActiveEngagement,
// then reuses an ownerId-parameterized member read (including the portfolio snapshot). There are
// intentionally no advisor write routes.
router.get('/members', advisorMembersController.listClients);
router.get(
  '/members/:memberId/summary',
  validate(MemberIdDto, 'params'),
  validate(SummaryQueryDto, 'query'),
  advisorMembersController.memberSummary,
);
router.get(
  '/members/:memberId/transactions',
  validate(MemberIdDto, 'params'),
  validate(TransactionQueryDto, 'query'),
  advisorMembersController.memberTransactions,
);
router.get(
  '/members/:memberId/budgets',
  validate(MemberIdDto, 'params'),
  advisorMembersController.memberBudgets,
);
router.get(
  '/members/:memberId/goals',
  validate(MemberIdDto, 'params'),
  advisorMembersController.memberGoals,
);
router.get(
  '/members/:memberId/portfolio',
  validate(MemberIdDto, 'params'),
  advisorMembersController.memberPortfolio,
);

export default router;

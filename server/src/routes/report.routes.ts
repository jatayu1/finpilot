import { Router } from 'express';
import * as controller from '../controllers/report.controller';
import { ResourceIdDto } from '../dto/common.dto';
import {
  CreateReportDto,
  ReportListQueryDto,
  ResolveReportDto,
  SummaryQueryDto,
} from '../dto/report.dto';
import { UserRole } from '../entities/User';
import { authenticate } from '../middlewares/auth';
import { roleGuard } from '../middlewares/roleGuard';
import { validate } from '../middlewares/validate';

const router = Router();
router.use(authenticate, roleGuard(UserRole.MEMBER));

router.get('/summary', validate(SummaryQueryDto, 'query'), controller.summary);
router.post('/', validate(CreateReportDto), controller.create);
router.get(
  '/',
  roleGuard(UserRole.ADMIN),
  validate(ReportListQueryDto, 'query'),
  controller.listModeration,
);
router.patch(
  '/:id',
  roleGuard(UserRole.ADMIN),
  validate(ResourceIdDto, 'params'),
  validate(ResolveReportDto),
  controller.resolve,
);

export default router;

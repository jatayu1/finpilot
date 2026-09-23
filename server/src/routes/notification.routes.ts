import { Router } from 'express';
import * as controller from '../controllers/notification.controller';
import { ResourceIdDto } from '../dto/common.dto';
import { NotificationQueryDto, UpdateNotificationDto } from '../dto/notification.dto';
import { authenticate } from '../middlewares/auth';
import { validate } from '../middlewares/validate';

const router = Router();
// All signed-in roles own an inbox. There is deliberately no client-facing create endpoint.
router.use(authenticate);
router.get('/', validate(NotificationQueryDto, 'query'), controller.list);
router.get('/unread-count', controller.unreadCount);
router.patch('/read-all', controller.markAllRead);
router.patch(
  '/:id',
  validate(ResourceIdDto, 'params'),
  validate(UpdateNotificationDto),
  controller.update,
);

export default router;

import { NextFunction, Request, Response } from 'express';
import { list as listResponse, ok } from '../common/response';
import { NotificationQueryDto } from '../dto/notification.dto';
import * as notificationService from '../services/notification.service';

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await notificationService.listForOwner(
      req.user!.id,
      req.query as unknown as NotificationQueryDto,
    );
    listResponse(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function unreadCount(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await notificationService.unreadCount(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function markAllRead(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await notificationService.markAllRead(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await notificationService.setRead(req.user!.id, req.params.id as string, req.body.isRead),
    );
  } catch (error) {
    next(error);
  }
}

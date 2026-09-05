import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import * as userService from '../services/user.service';

export async function updateMe(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await userService.updateMe(req.user!.id, req.body));
  } catch (error) {
    next(error);
  }
}

export async function changePassword(req: Request, res: Response, next: NextFunction) {
  try {
    await userService.changePassword(req.user!.id, req.body);
    ok(res, { message: 'Password changed.' });
  } catch (error) {
    next(error);
  }
}

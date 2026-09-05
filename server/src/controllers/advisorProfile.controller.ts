import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import * as profileService from '../services/advisorProfile.service';

export async function getOwn(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await profileService.getOwn(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function updateOwn(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await profileService.updateOwn(req.user!.id, req.body));
  } catch (error) {
    next(error);
  }
}

export async function setAvailability(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await profileService.setAvailability(req.user!.id, req.body.isOpenForWork));
  } catch (error) {
    next(error);
  }
}

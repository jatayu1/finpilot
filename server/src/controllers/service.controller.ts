import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import * as serviceService from '../services/service.service';

export async function listOwn(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await serviceService.listOwn(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await serviceService.create(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await serviceService.update(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function retire(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await serviceService.retire(req.user!.id, req.params.id as string));
  } catch (error) {
    next(error);
  }
}

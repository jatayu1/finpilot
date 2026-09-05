import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import * as categoryService from '../services/category.service';

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await categoryService.listForOwner(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await categoryService.create(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await categoryService.update(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    await categoryService.remove(req.user!.id, req.params.id as string);
    ok(res, { id: req.params.id, deleted: true });
  } catch (error) {
    next(error);
  }
}

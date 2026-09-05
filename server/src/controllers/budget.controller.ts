import { Request, Response, NextFunction } from 'express';
import { UnauthenticatedError, ValidationError } from '../common/AppError';
import { ok } from '../common/response';
import * as budgetService from '../services/budget.service';

function ownerId(req: Request): string {
  if (!req.user) throw new UnauthenticatedError();
  return req.user.id;
}

function resourceId(req: Request): string {
  const id = req.params.id;
  if (typeof id !== 'string') throw new ValidationError('id must be a valid UUID.');
  return id;
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await budgetService.listForOwner(ownerId(req)));
  } catch (error) {
    next(error);
  }
}

export async function get(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await budgetService.getForOwner(ownerId(req), resourceId(req)));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await budgetService.create(ownerId(req), req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await budgetService.update(ownerId(req), resourceId(req), req.body));
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    await budgetService.remove(ownerId(req), resourceId(req));
    ok(res, { message: 'Budget deleted.' });
  } catch (error) {
    next(error);
  }
}

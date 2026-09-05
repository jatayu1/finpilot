import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import { listPayments } from '../services/payment.service';

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await listPayments(req.user!.id));
  } catch (error) {
    next(error);
  }
}

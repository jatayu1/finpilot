import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import * as walletService from '../services/wallet.service';

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await walletService.listForOwner(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function get(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await walletService.getForOwner(req.user!.id, req.params.id as string));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await walletService.create(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await walletService.update(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    await walletService.remove(req.user!.id, req.params.id as string);
    ok(res, { id: req.params.id, deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function adjust(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await walletService.adjust(req.user!.id, req.params.id as string, req.body.targetBalance),
    );
  } catch (error) {
    next(error);
  }
}

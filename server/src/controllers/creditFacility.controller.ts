import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import * as creditFacilityService from '../services/creditFacility.service';

export async function snapshot(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await creditFacilityService.snapshotForOwner(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function get(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await creditFacilityService.getForOwner(req.user!.id, req.params.id as string));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await creditFacilityService.create(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await creditFacilityService.update(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id as string;
    await creditFacilityService.remove(req.user!.id, id);
    ok(res, { id, deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function addUsage(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await creditFacilityService.addUsage(req.user!.id, req.params.id as string, req.body),
      201,
    );
  } catch (error) {
    next(error);
  }
}

export async function linkLiability(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await creditFacilityService.linkLiability(
        req.user!.id,
        req.params.id as string,
        req.body.liabilityId,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function unlinkLiability(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await creditFacilityService.unlinkLiability(
        req.user!.id,
        req.params.id as string,
        req.params.liabilityId as string,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function correctLiability(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await creditFacilityService.correctLiability(
        req.user!.id,
        req.params.id as string,
        req.params.liabilityId as string,
        req.body,
      ),
    );
  } catch (error) {
    next(error);
  }
}

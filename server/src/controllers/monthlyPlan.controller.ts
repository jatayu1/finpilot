import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import { MonthlyPlanQueryDto } from '../dto/monthlyPlan.dto';
import * as monthlyPlanService from '../services/monthlyPlan.service';

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const query = req.query as unknown as MonthlyPlanQueryDto;
    ok(res, await monthlyPlanService.listForOwner(req.user!.id, query.month));
  } catch (error) {
    next(error);
  }
}

export async function get(req: Request, res: Response, next: NextFunction) {
  try {
    const query = req.query as unknown as MonthlyPlanQueryDto;
    ok(
      res,
      await monthlyPlanService.getForOwner(req.user!.id, req.params.id as string, query.month),
    );
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await monthlyPlanService.create(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await monthlyPlanService.update(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id as string;
    await monthlyPlanService.remove(req.user!.id, id);
    ok(res, { id, deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function record(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await monthlyPlanService.record(req.user!.id, req.params.id as string, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function recordBatch(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await monthlyPlanService.recordBatch(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function listRecords(req: Request, res: Response, next: NextFunction) {
  try {
    const query = req.query as unknown as MonthlyPlanQueryDto;
    ok(
      res,
      await monthlyPlanService.listRecordsForOwner(
        req.user!.id,
        req.params.id as string,
        query.month,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function reverseRecord(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await monthlyPlanService.reverseRecord(
        req.user!.id,
        req.params.id as string,
        req.params.transactionId as string,
      ),
    );
  } catch (error) {
    next(error);
  }
}

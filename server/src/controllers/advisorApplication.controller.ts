import { NextFunction, Request, Response } from 'express';
import { list, ok } from '../common/response';
import { ListApplicationsQueryDto } from '../dto/advisorApplication.dto';
import * as applicationService from '../services/advisorApplication.service';

export async function apply(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await applicationService.apply(req.user!.id, req.body.pitch), 201);
  } catch (error) {
    next(error);
  }
}

export async function getMine(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await applicationService.getMine(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function listForAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await applicationService.listForAdmin(
      req.query as unknown as ListApplicationsQueryDto,
    );
    list(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function decide(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await applicationService.decide(req.params.id as string, req.user!.id, req.body));
  } catch (error) {
    next(error);
  }
}

import { NextFunction, Request, Response } from 'express';
import { list, ok } from '../common/response';
import { ListEngagementsQueryDto } from '../dto/engagement.dto';
import * as engagementService from '../services/engagement.service';

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await engagementService.createEngagement(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function listMine(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await engagementService.listEngagements(
      req.user!.id,
      req.query as unknown as ListEngagementsQueryDto,
    );
    list(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function get(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await engagementService.getEngagement(req.params.id as string, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function accept(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await engagementService.acceptEngagement(req.params.id as string, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function reject(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await engagementService.rejectEngagement(req.params.id as string, req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function end(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await engagementService.endEngagement(req.params.id as string, req.user!.id));
  } catch (error) {
    next(error);
  }
}

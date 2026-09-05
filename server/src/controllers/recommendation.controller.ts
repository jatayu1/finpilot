import { NextFunction, Request, Response } from 'express';
import { ok } from '../common/response';
import { ListRecommendationsQueryDto } from '../dto/recommendation.dto';
import * as recommendationService from '../services/recommendation.service';

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await recommendationService.createRecommendation(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await recommendationService.listRecommendations(
        req.user!.id,
        req.query as unknown as ListRecommendationsQueryDto,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function updateStatus(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await recommendationService.setStatus(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

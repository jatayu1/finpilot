import { NextFunction, Request, Response } from 'express';
import { list as listResponse, ok } from '../common/response';
import { ReviewListQueryDto } from '../dto/review.dto';
import * as reviewService from '../services/review.service';

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await reviewService.createReview(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function listAdvisorReviews(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await reviewService.listAdvisorReviews(
      req.params.advisorId as string,
      req.query as unknown as ReviewListQueryDto,
    );
    listResponse(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

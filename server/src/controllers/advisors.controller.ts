import { NextFunction, Request, Response } from 'express';
import { list, ok } from '../common/response';
import { DiscoverQueryDto } from '../dto/advisorProfile.dto';
import * as profileService from '../services/advisorProfile.service';

export async function discover(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await profileService.discover(req.query as unknown as DiscoverQueryDto);
    list(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function getPublicProfile(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await profileService.getPublic(req.params.id as string));
  } catch (error) {
    next(error);
  }
}

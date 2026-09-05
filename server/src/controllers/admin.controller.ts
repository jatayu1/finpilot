import { NextFunction, Request, Response } from 'express';
import { list as listResponse, ok } from '../common/response';
import { ListUsersQueryDto, SystemCategoryListQueryDto } from '../dto/admin.dto';
import * as adminService from '../services/admin.service';

export async function listUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await adminService.listUsers(req.query as unknown as ListUsersQueryDto);
    listResponse(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function setUserStatus(req: Request, res: Response, next: NextFunction) {
  try {
    ok(
      res,
      await adminService.setUserStatus(req.user!.id, req.params.id as string, req.body.status),
    );
  } catch (error) {
    next(error);
  }
}

export async function listSystemCategories(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await adminService.listSystemCategories(
      req.query as unknown as SystemCategoryListQueryDto,
    );
    listResponse(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function createSystemCategory(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await adminService.createSystemCategory(req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function updateSystemCategory(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await adminService.updateSystemCategory(req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}

export async function removeSystemCategory(req: Request, res: Response, next: NextFunction) {
  try {
    await adminService.removeSystemCategory(req.params.id as string);
    ok(res, { id: req.params.id, deleted: true });
  } catch (error) {
    next(error);
  }
}

export async function insights(_req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await adminService.getInsights());
  } catch (error) {
    next(error);
  }
}

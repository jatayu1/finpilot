import { NextFunction, Request, Response } from 'express';
import { list as listResponse, ok } from '../common/response';
import { ReportListQueryDto, SummaryQueryDto } from '../dto/report.dto';
import * as reportService from '../services/report.service';

export async function summary(req: Request, res: Response, next: NextFunction) {
  try {
    const query = req.query as unknown as SummaryQueryDto;
    ok(res, await reportService.summaryForOwner(req.user!.id, query.dateFrom, query.dateTo));
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await reportService.createReport(req.user!.id, req.body), 201);
  } catch (error) {
    next(error);
  }
}

export async function listModeration(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await reportService.listReports(req.query as unknown as ReportListQueryDto);
    listResponse(res, result.rows, result.page, result.pageSize, result.total);
  } catch (error) {
    next(error);
  }
}

export async function resolve(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await reportService.resolveReport(req.user!.id, req.params.id as string, req.body));
  } catch (error) {
    next(error);
  }
}
